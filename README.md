# Mini Operations Wallet Portal

A wallet operations portal for a ride-hailing / delivery platform: users, wallets, an immutable
transaction ledger with idempotent credits and debits, and daily financial reporting.

**Stack:** NestJS 11 · PostgreSQL 17 · TypeORM 1.1 · Next.js 16 (App Router) · Tailwind CSS 4 ·
TanStack Query · Docker Compose · Swagger.

![Dashboard](docs/screenshots/01-dashboard.png)

---

## Contents

- [Quick start](#quick-start)
- [The three rules that matter](#the-three-rules-that-matter)
- [Architecture](#architecture)
- [API reference](#api-reference)
- [Environment variables](#environment-variables)
- [Testing](#testing)
- [Manual test checklist](#manual-test-checklist)
- [Screenshots](#screenshots)
- [Design decisions](#design-decisions)
- [Scaling to millions of transactions a month](#scaling-to-millions-of-transactions-a-month)
- [Known limitations](#known-limitations)
- [AI usage disclosure](#ai-usage-disclosure)

---

## Quick start

### Option A — Docker Compose (recommended)

```bash
cp .env.example .env
docker compose up --build
```

| Service | URL |
| --- | --- |
| Operations portal | http://localhost:3000 |
| API | http://localhost:4000 |
| Swagger / OpenAPI | http://localhost:4000/docs |
| Health check | http://localhost:4000/health |

Migrations run automatically on API startup. To load ten days of demo data:

```bash
docker compose exec api node dist/database/seeds/seed.js
```

> If you already run PostgreSQL on port 5432, set `POSTGRES_PORT=5433` in `.env`. Only the
> host-side mapping changes; the API still reaches the database on 5432 inside the network.

### Option B — Run locally without Docker

Requires Node 20+ and a running PostgreSQL 14+.

```bash
# 1. Create the databases (the second one is used by the e2e tests)
createdb badrgo
createdb badrgo_test

# 2. Backend
cd backend
cp .env.example .env          # then set DATABASE_USER / DATABASE_PASSWORD
npm install
npm run migration:run
npm run seed                  # optional demo data
npm run start:dev             # http://localhost:4000

# 3. Frontend (second terminal)
cd frontend
cp .env.example .env.local
npm install
npm run dev                   # http://localhost:3000
```

---

## The three rules that matter

This is a money system, so three properties are treated as non-negotiable. Each is enforced **in
the application for a good error message, and again in the database as the actual guarantee** — a
future bug in application code still cannot corrupt a balance.

### 1. A balance can never go negative

`LedgerService` re-reads the balance under a row lock and refuses a debit that would take it below
zero. Independently, the schema carries:

```sql
CONSTRAINT chk_wallets_balance_non_negative CHECK (balance_minor >= 0)
```

Verified directly against the database — the constraint rejects the write:

```
ERROR:  new row for relation "wallets" violates check constraint "chk_wallets_balance_non_negative"
```

### 2. The same `referenceId` can never be processed twice

A unique index on `transactions.reference_id` is the real guarantee:

```sql
CREATE UNIQUE INDEX uq_transactions_reference_id ON transactions (reference_id);
```

Idempotency is handled in two layers, because they cover different cases:

1. **Before opening a transaction**, the service looks the `referenceId` up. This answers the
   common case — a client retrying seconds later — without taking any locks.
2. **The unique violation is caught.** Two identical requests arriving *simultaneously* can both
   pass step 1. PostgreSQL lets exactly one `INSERT` win; the loser catches error `23505`. By the
   time that error is raised the winner has necessarily committed, so re-reading always finds the
   authoritative result to replay.

Replays follow Stripe's semantics: **the same key in gives the same answer out.** A replayed
success returns the original transaction with `idempotentReplay: true`; a replayed *failure* raises
the original error again, rather than succeeding because funds have since arrived.

### 3. Concurrent debits cannot corrupt the balance

Every money movement runs inside a database transaction that begins by taking a pessimistic write
lock on the wallet row:

```ts
const wallet = await manager.findOne(Wallet, {
  where: { id: walletId },
  lock: { mode: 'pessimistic_write' },   // SELECT ... FOR UPDATE
});
```

Simultaneous operations on the same wallet **queue instead of racing**. Without this, two debits
could both read a balance of 50, both conclude there are sufficient funds, and both subtract.

Proven in [`backend/test/wallet-ledger.e2e-spec.ts`](backend/test/wallet-ledger.e2e-spec.ts)
against a real PostgreSQL: ten simultaneous debits of `10.00` against a balance of `50.00` produce
**exactly five successes, five rejections, and a final balance of `0.00`**.

---

## Architecture

```
badrgo/
├── backend/          NestJS API
│   └── src/
│       ├── common/          money conversion, error filter, pagination, SQL error codes
│       ├── config/          env validation + TypeORM datasource
│       ├── database/        migrations and the seed script
│       ├── users/           user lifecycle
│       ├── wallets/         wallet lifecycle (opening and reading — never balance changes)
│       ├── transactions/    the ledger: LedgerService, statements, credit/debit routes
│       └── reports/         aggregate SQL reporting
├── frontend/         Next.js portal
│   └── src/
│       ├── app/             one directory per route
│       ├── components/      ui/ · layout/ · states/ · feature folders
│       ├── hooks/           one hook module per resource
│       └── lib/             api client, types, display formatting
└── docker-compose.yml
```

### Where the business logic lives, and why

**Controllers contain no rules.** They map HTTP to a DTO, call one service method, and map the
result to a response DTO. Every rule lives in a service, so the same behaviour applies whether the
caller is HTTP today or a queue consumer tomorrow — the seed script proves this by moving money
through `LedgerService` rather than inserting rows.

**Exactly one component may change a balance:** `LedgerService.applyTransaction()`. Credit and
debit are the same routine with the sign flipped, so they cannot drift apart in their handling of
locking, idempotency or the audit trail. `WalletsService` deliberately only opens and reads
wallets. When asked "what can change a balance?", the answer is one method in one file.

**The UI contains no backend rules.** It checks the *shape* of an amount for fast feedback, but
never whether it exceeds the balance — that decision belongs to the API, which makes it under a row
lock against a balance that cannot go stale between the check and the write.

### The money representation

Balances and amounts are stored as **`BIGINT` minor units** (paisa, cents, fils) and manipulated as
`BigInt`. Nothing in the money path ever becomes a JavaScript `number`.

```
0.1 + 0.2 === 0.30000000000000004     // why floats are not allowed near a ledger
```

Amounts cross the API boundary as decimal **strings** (`"1500.50"`), not JSON numbers, because JSON
numbers are IEEE-754 doubles in every mainstream parser — a large balance could lose precision
purely by crossing the wire. All conversion happens in one file,
[`backend/src/common/money/money.ts`](backend/src/common/money/money.ts), which knows each
currency's exponent (PKR/USD 2, KWD 3, JPY 0) and **rejects** an amount with more decimal places
than its currency has, rather than silently rounding it.

### The ledger is immutable

`Transaction` has no `updatedAt`. A ledger entry records something that happened; corrections are
made by writing a new reversing entry, never by editing history. That is what makes
`balanceBefore` / `balanceAfter` trustworthy.

**Rejected attempts are recorded, not discarded.** A refused debit is committed as a `FAILED` row
with a `failureReason` before the error is returned, so operations staff can see that a driver
tried to withdraw more than they had. Failed rows always have `balanceBefore === balanceAfter`,
enforced by a CHECK constraint.

---

## API reference

All eight required endpoints are at exactly the specified paths. Two supporting endpoints
(`GET /wallets` and `GET /reports/overview`) were added for the UI and are marked below.

| Method | Path | Purpose |
| --- | --- | --- |
| `POST` | `/users` | Create a user |
| `GET` | `/users` | List users (paginated) |
| `POST` | `/wallets` | Open a wallet |
| `GET` | `/wallets` | List wallets — *added for the UI* |
| `GET` | `/wallets/:id` | Wallet with balance, status and owner |
| `POST` | `/wallets/:id/credit` | Add money |
| `POST` | `/wallets/:id/debit` | Remove money |
| `GET` | `/wallets/:id/transactions` | Statement, filterable by type/status/date |
| `GET` | `/reports/daily-summary` | Credits, debits and activity per day |
| `GET` | `/reports/overview` | Dashboard totals — *added for the UI* |
| `GET` | `/health` | Liveness + real database connectivity |

Full interactive documentation: **http://localhost:4000/docs**

### Examples

```bash
# Create a user
curl -X POST http://localhost:4000/users \
  -H 'Content-Type: application/json' \
  -d '{"name":"Ayesha Khan","phone":"+923001234567","email":"ayesha.khan@example.com"}'

# Open a PKR wallet (always opens at zero — money only enters through the ledger)
curl -X POST http://localhost:4000/wallets \
  -H 'Content-Type: application/json' \
  -d '{"userId":"<USER_ID>","currency":"PKR"}'

# Credit it
curl -X POST http://localhost:4000/wallets/<WALLET_ID>/credit \
  -H 'Content-Type: application/json' \
  -d '{"amount":"1500.50","referenceId":"TOPUP-0001","description":"Weekly earnings"}'

# Send the SAME referenceId again — the balance does not change
curl -X POST http://localhost:4000/wallets/<WALLET_ID>/credit \
  -H 'Content-Type: application/json' \
  -d '{"amount":"1500.50","referenceId":"TOPUP-0001"}'
# → 201 with the ORIGINAL transaction and "idempotentReplay": true

# Debit beyond the balance — refused, and recorded as a FAILED attempt
curl -X POST http://localhost:4000/wallets/<WALLET_ID>/debit \
  -H 'Content-Type: application/json' \
  -d '{"amount":"999999.00","referenceId":"PAYOUT-0001"}'
# → 422 {"code":"INSUFFICIENT_FUNDS", ...}

# Review rejected attempts
curl 'http://localhost:4000/wallets/<WALLET_ID>/transactions?status=FAILED'
```

### Error format

Every failure returns the same envelope. Clients branch on `code`, never on `message`:

```json
{
  "statusCode": 422,
  "code": "INSUFFICIENT_FUNDS",
  "message": "Insufficient funds: balance is 25.00 PKR but 9999.00 PKR was requested",
  "transactionId": "2fa47363-c21c-4e15-8708-4c633f17ac41",
  "path": "/wallets/5f76b146.../debit",
  "timestamp": "2026-08-11T02:57:13.091Z"
}
```

Validation failures list each problem separately so a form can highlight individual fields:

```json
{
  "statusCode": 400,
  "code": "VALIDATION_ERROR",
  "message": "Request validation failed: 2 problems",
  "details": [
    "amount must be a positive decimal such as \"1500.50\", with at most 4 decimal places",
    "referenceId must be between 6 and 100 characters"
  ]
}
```

| Code | HTTP | Meaning |
| --- | --- | --- |
| `VALIDATION_ERROR` | 400 | Request was malformed; see `details` |
| `NOT_FOUND` | 404 | No such user or wallet |
| `CONFLICT` | 409 | Duplicate email, phone, or wallet for that currency |
| `INSUFFICIENT_FUNDS` | 422 | Debit exceeds the balance; recorded as FAILED |
| `WALLET_NOT_ACTIVE` | 422 | Wallet is FROZEN or CLOSED |
| `INTERNAL_ERROR` | 500 | Unexpected fault; details are logged, never returned |

---

## Environment variables

### Backend (`backend/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `NODE_ENV` | `development` | `development` \| `test` \| `production` |
| `PORT` | `4000` | API port |
| `DATABASE_HOST` | — | **Required.** `db` under Docker, `localhost` otherwise |
| `DATABASE_PORT` | `5432` | PostgreSQL port |
| `DATABASE_USER` | — | **Required** |
| `DATABASE_PASSWORD` | — | **Required** (may be empty) |
| `DATABASE_NAME` | — | **Required** |
| `DATABASE_RUN_MIGRATIONS_ON_BOOT` | `false` | Apply pending migrations at startup; `true` in Docker |
| `CORS_ORIGINS` | `http://localhost:3000` | Comma-separated allowed browser origins |
| `TEST_DATABASE_NAME` | `badrgo_test` | Database used by `npm run test:e2e` |

The app **refuses to boot** if a required variable is missing or malformed (validated with Joi).
Failing at startup is deliberate: a wallet service that starts half-configured would surface the
problem later, in the middle of a money operation.

### Frontend (`frontend/.env.local`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | `http://localhost:4000` | API address |

`NEXT_PUBLIC_*` values are **inlined at build time**, not read at runtime — which is why
`docker-compose.yml` passes this as a build argument. It must be an address the *browser* can
reach, so it is `localhost:4000`, never the compose service name `http://api:4000`.

---

## Testing

```bash
cd backend
npm test          # 26 unit tests
npm run test:e2e  # 7 end-to-end tests — needs a real PostgreSQL + badrgo_test database
```

Current state: **26 unit tests and 7 e2e tests, all passing.**

**Unit tests** ([`money.spec.ts`](backend/src/common/money/money.spec.ts),
[`ledger.service.spec.ts`](backend/src/transactions/ledger.service.spec.ts)) mock the database to
check each rule in isolation:

- a credit increases the balance and records `balanceBefore` / `balanceAfter`
- a debit succeeds; a debit beyond the balance is refused, writes a `FAILED` row, and never
  touches the wallet
- a repeated `referenceId` returns the original transaction **without opening a database
  transaction at all** — so no balance could possibly have changed
- a replayed *failure* raises the original error again
- amounts beyond `Number.MAX_SAFE_INTEGER` stay exact
- `10.005` in PKR is rejected rather than rounded

**End-to-end tests** run against a real database, because the guarantee that matters most cannot
be proven with mocks — a mocked repository will happily pretend to take a row lock:

- ten simultaneous debits → exactly five succeed, final balance `0.00`, and
  `MIN(balance_after_minor) >= 0` across every row ever written
- five simultaneous credits sharing one `referenceId` → exactly one transaction
- a reconciliation test replays the ledger in SQL and asserts it equals the stored balance

---

## Manual test checklist

With the stack running and seed data loaded:

**Dashboard** — http://localhost:3000
- [ ] Five figures appear: total wallets, total balance, total credits, total debits, transactions.
- [ ] Credits minus debits equals the total balance (the ledger reconciles).
- [ ] The currency selector switches the figures; totals are never summed across currencies.
- [ ] "Recent activity" lists the last seven days with transactions.

**Users** — /users
- [ ] Creating a valid user shows a success message and the user appears at the top of the list.
- [ ] Submitting an existing email shows *"This user already exists"*, not a raw error.
- [ ] Submitting a bad phone or email highlights that field with a readable message.

**Wallets** — /wallets
- [ ] Opening a wallet shows it with a balance of `0.00`.
- [ ] Opening a second wallet in the same currency for the same user is refused with a clear reason.
- [ ] "Wallets" from a user row filters the list to that user; "Clear filter" restores it.

**Wallet detail** — click any wallet
- [ ] Credit `100.00` → success message, balance increases, new row at the top of the statement.
- [ ] **Reuse the same Reference ID** → *"Already processed — no money moved"* and the balance is
      unchanged. This is the idempotency guarantee, visible in the UI.
- [ ] Debit more than the balance → refused with an explanation; the balance does not move.
- [ ] Switch to **"Failed attempts"** → the rejected debit is listed, struck through, with its reason.
- [ ] A FROZEN wallet disables both forms and says why.

**Reports** — /reports
- [ ] The default range shows the last 30 days, newest first.
- [ ] Narrowing the date range changes the rows and the period totals.
- [ ] A range with no activity shows an empty state, not a blank page.

**States and responsiveness**
- [ ] Stop the API and reload → *"Cannot reach the API"* with a retry button, not a blank screen.
- [ ] At 390px wide, no page scrolls horizontally; wide tables scroll inside their own container.

---

## Screenshots

| | |
| --- | --- |
| **Users** — create and list | **Wallets** — list and open |
| ![Users](docs/screenshots/02-users.png) | ![Wallets](docs/screenshots/03-wallets.png) |
| **Daily summary report** | **Mobile layout** |
| ![Reports](docs/screenshots/05-reports.png) | ![Mobile](docs/screenshots/06-mobile-users.png) |

**Wallet detail** — balance, credit/debit forms, and the full statement including failed attempts.
The wallet shown is FROZEN, so both forms are disabled with the reason stated:

![Wallet detail](docs/screenshots/04-wallet-detail.png)

---

## Design decisions

**Money as integer minor units, not `DECIMAL` or floats.** Integers make every operation exact and
make the "no floating point" rule impossible to violate by accident. `NUMERIC` would also be exact
in the database, but values still arrive in JavaScript as strings that invite a `parseFloat`;
`BigInt` end-to-end removes the temptation.

**Amounts as strings over the wire.** A JSON number is a double. Strings preserve the exactness
that the integer storage bought.

**Idempotency covers failed attempts too.** The unique index spans every transaction, so retrying a
rejected debit replays the rejection. The alternative — a partial unique index over `COMPLETED`
rows only — would let a retry succeed later, meaning the same key produced two different outcomes.
Stripe's behaviour was chosen deliberately; the trade-off is that a genuinely new attempt needs a
new `referenceId`.

**Pessimistic row locking, not `SERIALIZABLE`.** Locking the one row that is actually contended
serialises exactly the operations that conflict. `SERIALIZABLE` would abort transactions on
conflict and require every caller to implement a retry loop — more moving parts for a workload
whose contention is naturally scoped to a single wallet.

**Rejected attempts persisted.** The specification's `Transaction` model has no `status`, so this
adds `status` and `failureReason`. It is a deliberate extension: refused debits are exactly what an
operations team needs to see, and it makes idempotent replay of a failure possible.

**Reports scoped to one currency.** Summing PKR and USD produces an authoritative-looking number
that means nothing. Endpoints filter by currency and return `availableCurrencies` so the UI offers
a switch. Period totals are computed by the API, not the browser, because the minor-unit exponent
varies by currency and a client re-deriving it would get KWD wrong.

**HTTP 422 for business rejections, 400 for malformed input.** "I understood you and the rules say
no" is a different situation from "I could not parse that", and the UI reacts differently.

**No `initialBalance` when opening a wallet.** Every unit of money must arrive through a credit, so
the ledger always explains the balance.

**One wallet per user per currency**, enforced by a unique constraint, so "the driver's PKR wallet"
is never ambiguous.

---

## Scaling to millions of transactions a month

At ~1M transactions/month the ledger is the only table that grows without bound. In order:

1. **Partition `transactions` by month** (`PARTITION BY RANGE (created_at)`). Reports already
   filter by date, so they hit one or two partitions; old months can be detached and archived
   without touching live data.
2. **Pre-aggregate the daily summary.** The report currently scans the period on every request.
   Beyond a few million rows it becomes a materialised view refreshed nightly, or a
   `daily_summaries` table written incrementally — the API contract does not change.
3. **Send reporting to a read replica.** Analytics queries and money movement have opposite
   profiles; keeping long scans off the primary protects write latency.
4. **The row lock stays.** Contention is per wallet, not global, so throughput scales with the
   number of *distinct* wallets. Only a genuine hotspot wallet — a central platform float account —
   would need a different design, and the standard answer there is to append entries and compute
   the balance asynchronously rather than lock a single row.
5. **Connection pooling** via PgBouncer once API instances multiply, since each holds its own pool.
6. **Publish events through an outbox table** written in the same transaction as the ledger entry,
   so downstream consumers cannot observe a payment that was rolled back.

---

## Known limitations

Honest list of what is *not* in scope here:

- **No authentication or authorisation.** Every endpoint is open. A real deployment needs operator
  accounts, roles, and an audit trail of *who* moved money — the ledger records what happened, not
  who did it.
- **No transfers between wallets.** Only credit and debit. A transfer would be a single database
  transaction locking both wallets **in a consistent order** (for example by ascending id) to avoid
  deadlock.
- **No wallet lifecycle endpoints.** Freezing or closing a wallet is not exposed over HTTP; the
  seed script sets one wallet to `FROZEN` directly so the UI state is demonstrable.
- **No currency conversion.** Wallets in different currencies are entirely separate.
- **Reports aggregate on demand.** Fine at this size; see the scaling notes above.
- **Light theme only**, deliberately, rather than a half-finished dark mode.
- **Rate limiting, request tracing and structured JSON logging** are not configured.

### Verification status — what was actually run

Stated explicitly, because "it should work" and "I ran it" are different claims:

- **`docker compose up --build` from a clean state**: all three containers build and start, `db`
  and `api` report healthy, migrations apply automatically on boot, and the seed script runs
  through the container. The portal at `localhost:3000` renders live data served by the API
  container, with a clean browser console.
- **All API endpoints** exercised over HTTP, against both a local run and the containerised stack.
  Swagger serves 9 documented paths at `/docs`.
- **The negative-balance and duplicate-`referenceId` constraints** tested by attempting the
  violations directly in PostgreSQL — both are rejected by the database itself.
- **Concurrency**: ten parallel debits against a 50.00 balance produce exactly five successes and a
  final balance of `0.00`, verified against both the local and containerised stacks.
- **26 unit + 7 e2e tests** passing; both packages lint clean.
- **Every UI page** screenshotted at desktop (1440px) and mobile (390px) widths and reviewed.

One caveat worth stating: the containers were verified on Windows with Docker Desktop and the WSL2
backend. They have not been run on Linux or macOS, though nothing in the setup is platform-specific.

---

## AI usage disclosure

> **Note to the reviewer:** this section is written to be accurate about how the code was produced.

AI (Claude) was used as an assistant throughout, in the way the brief permits. Specifically:

**What AI was used for**
- Generating boilerplate and repetitive structure: DTO classes, Swagger decorators, Tailwind
  markup, and the mechanical parts of module wiring.
- Drafting the migration SQL and the test suites from a specification I gave it.
- Drafting this README from the decisions listed below.

**What was designed deliberately, and why**
- **The money representation** — integer minor units in `BIGINT`, `BigInt` arithmetic, decimal
  strings over the wire, and a single conversion module that rejects over-precise amounts rather
  than rounding them.
- **The idempotency model** — the two-layer design (pre-check plus unique-violation catch), and the
  decision that failed attempts consume the key and replay as failures, matching Stripe.
- **The concurrency model** — pessimistic row locking over `SERIALIZABLE`, and the ordering inside
  the transaction that lets a rejection be *committed* as a `FAILED` row before the error is
  thrown.
- **The layering rule** — exactly one method may change a balance, controllers hold no logic, and
  the seed script goes through the ledger rather than inserting rows.
- **Defence in depth** — every critical rule enforced in both the application and the schema.

**Trade-offs consciously accepted**
- Idempotent replay of failures can surprise a caller who retries after topping up; a new
  `referenceId` is required. Chosen for predictability over convenience.
- Reports aggregate on demand rather than being pre-computed — correct and simple now, with a
  documented path forward.
- `status` and `failureReason` were added to `Transaction` beyond the given model, because
  discarding refused debits would lose exactly the information an operations team needs.

Every design decision above can be explained, defended and modified live.
