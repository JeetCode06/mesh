# Deployment

This guide covers deploying the Mesh backend to a server environment. It assumes
familiarity with the [README](README.md) for local setup.

## Overview

The application is a stateless NestJS service. It depends on:

- **PostgreSQL** — primary data store
- **Redis** — BullMQ job queues (emails, reminders, certificates)

It can be run directly with Node (`npm run start:prod`) or as a container using
the provided multi-stage [Dockerfile](Dockerfile). The container entrypoint runs
pending migrations before starting the server.

## Prerequisites

- A provisioned PostgreSQL 15+ instance and Redis 7+ instance
- All required environment variables (see [Configuration](#configuration))
- For payments: a Razorpay account with API keys and a configured webhook secret
- For uploads: an S3 bucket and IAM credentials
- For push notifications: a Firebase service account

## Configuration

Environment variables are documented in [`.env.example`](.env.example). Copy it
and fill in real values for the target environment:

```bash
cp .env.example .env
```

Minimum required for the service to boot:

| Variable                              | Notes                                      |
| ------------------------------------- | ------------------------------------------ |
| `NODE_ENV`                            | `production` in prod                       |
| `PORT`                                | Defaults to 3000                           |
| `DB_HOST` / `DB_PORT` / `DB_USERNAME` / `DB_PASSWORD` / `DB_NAME` | PostgreSQL connection |
| `JWT_SECRET` / `JWT_REFRESH_SECRET`   | 32+ random chars each; `openssl rand -hex 32` |
| `REDIS_HOST` / `REDIS_PORT`           | Redis connection                           |
| `ALLOWED_ORIGINS`                     | Comma-separated allowed CORS origins       |

Feature-specific variables (Razorpay, AWS, SMTP, Firebase, Sentry) are required
only if those features are used; see `.env.example` for the full list.

> **Never commit a real `.env`.** It is gitignored. Provide secrets through your
> hosting platform's secret manager or environment configuration.

## Build

```bash
npm ci
npm run build      # compiles to dist/
```

A production build can be verified locally with `npm run start:prod`.

## Database migrations

Migrations are **not** run automatically when starting via `npm run start:prod`.
Run them as a deploy step:

```bash
npm run migration:show    # list pending migrations
npm run migration:run     # apply them
```

When deploying with the provided Dockerfile, migrations run automatically on
container start before the server boots.

Always take a database backup before applying migrations in production.

## Running with Docker

```bash
# Build the image
docker build -t mesh-backend .

# Run (supply env vars via --env-file or your orchestrator)
docker run --env-file .env -p 3000:3000 mesh-backend
```

The container runs `migration:run` then `node dist/main`.

## Health checks

The service exposes a health endpoint suitable for load balancer / orchestrator
probes:

```
GET /api/v1/health
```

It reports database and Redis connectivity. Point readiness/liveness probes at
this endpoint.

## Post-deploy verification

After deploying, confirm:

1. `GET /api/v1/health` returns `200`.
2. The service connects to Postgres and Redis (check logs on startup).
3. A basic auth flow (signup → verify → login) succeeds.
4. Background workers are processing jobs (check the queue dashboard / logs).

In non-production environments, Swagger docs at `/docs` are a quick way to
exercise endpoints.

## Rollback

The service itself is stateless, so rolling back is a matter of redeploying the
previous build/image. If a migration must be undone:

```bash
npm run migration:revert   # reverts the most recent migration
```

Only revert migrations you are certain are safe to undo, and restore from backup
if a migration caused data loss.

## Monitoring

- **Error tracking:** set `SENTRY_DSN` to forward unhandled exceptions to Sentry.
- **Logs:** structured JSON logs via `nestjs-pino` (pretty-printed in dev).
- Suggested metrics to watch: error rate, p95 latency, DB connection count,
  Redis availability, and queue depth/failure counts.

## Troubleshooting

| Symptom                         | Check                                                |
| ------------------------------- | ---------------------------------------------------- |
| Service exits on boot           | Missing/short `JWT_SECRET` or unreachable DB/Redis   |
| `database does not exist`       | `DB_NAME` mismatch with the actual database          |
| Migrations don't apply          | `npm run migration:show`; verify DB credentials      |
| Webhooks rejected               | `RAZORPAY_WEBHOOK_SECRET` / allowed webhook IPs       |
| Uploads fail                    | AWS credentials, bucket name, and region             |
| CORS errors from the client     | Add the client origin to `ALLOWED_ORIGINS`           |
