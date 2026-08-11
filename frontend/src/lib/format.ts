/**
 * Display formatting only.
 *
 * These helpers never do arithmetic on money. The API is the single source of
 * truth for every balance and total: it computes them in integer minor units
 * and sends exact decimal strings, and this file only inserts thousands
 * separators for readability. Recomputing a balance in the browser would create
 * a second, less accurate answer to a question the backend has already
 * answered — the classic way two screens end up disagreeing.
 */

/** "15250.75" → "15,250.75". Operates on the string, so no precision is lost. */
export function formatAmount(amount: string): string {
  const [wholePart, fractionPart] = amount.split('.');
  const isNegative = wholePart.startsWith('-');
  const digits = isNegative ? wholePart.slice(1) : wholePart;

  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const sign = isNegative ? '-' : '';

  return fractionPart ? `${sign}${grouped}.${fractionPart}` : `${sign}${grouped}`;
}

/** "15250.75" + "PKR" → "PKR 15,250.75" */
export function formatMoney(amount: string, currency: string): string {
  return `${currency} ${formatAmount(amount)}`;
}

export function formatDateTime(isoString: string): string {
  return new Date(isoString).toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatDate(isoDate: string): string {
  return new Date(isoDate).toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/** Turns an API failure code into wording an operations user can act on. */
export function describeFailureReason(failureReason: string | null): string {
  switch (failureReason) {
    case 'INSUFFICIENT_FUNDS':
      return 'Insufficient funds';
    case 'WALLET_NOT_ACTIVE':
      return 'Wallet not active';
    case null:
      return '';
    default:
      return failureReason;
  }
}

/**
 * Suggests a unique idempotency key for a new operation.
 *
 * The API requires the caller to supply one, so the form pre-fills a suggestion
 * rather than generating it silently at submit time — the operator can see and
 * replace it, which is the point of an idempotency key being caller-owned.
 */
export function suggestReferenceId(prefix: string): string {
  const now = new Date();
  const datePart = now.toISOString().slice(0, 10).replace(/-/g, '');
  const randomPart = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}-${datePart}-${randomPart}`;
}
