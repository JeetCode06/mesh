# Mesh Backend

REST API for Mesh, the open-source platform college clubs use to run their
events, members, recruitment and paperwork. See the [root README](../README.md)
for the project overview.

Built with [NestJS](https://nestjs.com/) (v11) and TypeScript.

## Tech stack

| Concern            | Choice                                          |
| ------------------ | ----------------------------------------------- |
| Framework          | NestJS 11 (Express platform)                    |
| Language           | TypeScript                                      |
| Database           | PostgreSQL via TypeORM (migrations, no `synchronize`) |
| Background jobs    | BullMQ on Redis                                 |
| Auth               | JWT access + refresh tokens, optional TOTP 2FA  |
| Payments           | Razorpay (subscriptions + UPI registration flow) |
| File storage       | AWS S3 (presigned uploads, magic-byte validation) |
| Push notifications | Firebase Cloud Messaging                        |
| Email              | Nodemailer / SMTP (Handlebars templates)        |
| Realtime           | Socket.IO (live poll results)                   |
| Error tracking     | Sentry (optional)                               |
| API docs           | Swagger / OpenAPI                               |

## Requirements

- Node.js 20+
- PostgreSQL 15+
- Redis 7+

A `docker-compose.yml` is provided that starts Postgres and Redis for local
development.

## Getting started

```bash
# 1. Install dependencies
npm install

# 2. Start Postgres + Redis
docker compose up -d

# 3. Create your environment file
cp .env.example .env
#    Then fill in the values. For the bundled docker-compose, set:
#      DB_PASSWORD=postgres
#      DB_NAME=mesh

# 4. Run database migrations
npm run migration:run

# 5. Start the API in watch mode
npm run start:dev
```

The API is served under the `/api/v1` prefix, e.g. `http://localhost:3000/api/v1`.

In non-production environments, interactive API docs are available at
`http://localhost:3000/docs`.

## Configuration

All configuration is supplied through environment variables. See
[`.env.example`](.env.example) for the full list with descriptions. The
application validates required variables on boot and will refuse to start if a
critical secret (e.g. `JWT_SECRET`) is missing or too short.

## Common scripts

| Script                       | Description                                  |
| ---------------------------- | -------------------------------------------- |
| `npm run start:dev`          | Run with hot reload                          |
| `npm run build`              | Compile to `dist/`                           |
| `npm run start:prod`         | Run the compiled build                       |
| `npm run lint`               | ESLint (with `--fix`)                         |
| `npm run format`             | Prettier                                     |
| `npm test`                   | Unit tests (Jest)                            |
| `npm run test:cov`           | Unit tests with coverage                     |
| `npm run test:integration`   | Integration tests                            |
| `npm run test:e2e`           | End-to-end tests                             |
| `npm run migration:generate` | Generate a migration from entity changes     |
| `npm run migration:run`      | Apply pending migrations                     |
| `npm run migration:revert`   | Revert the last migration                    |

> Note: the unit test suite is a work in progress — see [Testing](#testing).

## Database & migrations

Schema changes are managed exclusively through TypeORM migrations in
[`src/migrations`](src/migrations); `synchronize` is disabled in all
environments. The data source used by the CLI is defined in
[`src/data-source.ts`](src/data-source.ts).

After changing an entity:

```bash
npm run migration:generate -- src/migrations/DescriptiveName
npm run migration:run
```

## Project structure

```
src/
├── main.ts            # App bootstrap (security middleware, CORS, Swagger)
├── app.module.ts      # Root module
├── data-source.ts     # TypeORM CLI data source
├── common/            # Cross-cutting: guards, filters, interceptors, utils
├── migrations/        # TypeORM migrations
│
├── auth/              # Login, signup, JWT, refresh tokens, TOTP 2FA
├── users/             # User accounts and profiles
├── colleges/          # Tenants
├── billing/           # Subscriptions, plans, feature flags
├── clubs/             # Clubs and memberships
├── events/            # Events, series, categories
├── registrations/     # Event registration, waitlist, UPI payment flow
├── teams/             # Team-based event entries
├── payments/          # Razorpay integration
├── certificates/      # Certificate template + PDF generation
├── notifications/     # Email + push dispatch
├── ...                # plus polls, scan, recruitment, photos, feedback, etc.
```

Each feature module is self-contained (controller, service, DTOs, entities) and
follows standard NestJS conventions.

## Authentication & authorization

- Stateless JWT access tokens with rotating refresh tokens (refresh token stored
  in an httpOnly cookie). Token versioning supports immediate session
  revocation.
- Optional TOTP-based 2FA; enforced for `ADMIN` and `SUPERADMIN` roles once
  enrolled.
- Role-based access control: `SUPERADMIN`, `ADMIN`, `FACULTY_ADVISOR`,
  `STUDENT`. All tenant-scoped data is isolated by `college_id`.

## Testing

The project uses Jest. Unit specs live alongside source files (`*.spec.ts`),
with separate integration, e2e, and k6 load-test suites under [`test/`](test).

The unit suite currently passes roughly **286 of 318 tests (65 of 71 suites)**.
The remaining failures are in test fixtures that have drifted from current
service/controller signatures — stale mocks and a few renamed methods — rather
than in application code. Bringing these back to green is a known piece of
outstanding work. Integration and e2e suites require a running Postgres and
Redis.

## Deployment

See [DEPLOYMENT.md](DEPLOYMENT.md) for environment setup, container build, and
production rollout details. A multi-stage [Dockerfile](Dockerfile) builds a
production image that runs pending migrations on startup before launching the
server.

## License

AGPL-3.0-only. See [LICENSE](../LICENSE).
