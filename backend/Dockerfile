# syntax=docker/dockerfile:1

# ---- Build stage -----------------------------------------------------------
# Dev dependencies (TypeScript, the Nest CLI) are needed to compile but must not
# reach the running image, so the build happens in a stage that is thrown away.
FROM node:24-alpine AS builder

WORKDIR /app

# Copied before the source so this layer is cached and dependencies are only
# reinstalled when the manifests actually change.
COPY package.json package-lock.json ./
RUN npm ci

COPY tsconfig*.json nest-cli.json ./
COPY src ./src
RUN npm run build

# ---- Runtime stage ---------------------------------------------------------
FROM node:24-alpine AS runner

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --from=builder /app/dist ./dist

# Run as the unprivileged user the base image already provides, so a compromise
# of the process does not mean root inside the container.
USER node

EXPOSE 4000

# The health endpoint issues a real query, so a container is only healthy once
# it can actually reach PostgreSQL — not merely once the process is up.
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget --quiet --tries=1 --spider http://127.0.0.1:4000/health || exit 1

CMD ["node", "dist/main.js"]
