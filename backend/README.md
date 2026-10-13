# Mesh Backend

REST API for Mesh, the open-source platform college clubs use to run their
events, members, recruitment and paperwork. See the [root README](../README.md)
for the project overview.

Built with [NestJS](https://nestjs.com/) 11 and TypeScript.

## Tech stack

| Concern            | Choice                                                   |
| ------------------ | -------------------------------------------------------- |
| Framework          | NestJS 11 (Express)                                      |
| Database           | PostgreSQL via TypeORM (migrations only, no `synchronize`) |
| Background jobs    | BullMQ on Redis                                          |
| Auth               | JWT access + refresh tokens, email OTP, optional TOTP 2FA |
| File storage       | Any S3-compatible store (SeaweedFS locally, AWS S3, R2…) |
| Email              | Nodemailer over SMTP, Handlebars templates               |
| Push notifications | Firebase Cloud Messaging and Web Push (both optional)    |
| Realtime           | Socket.IO (live poll results)                            |
| Payments           | Razorpay (optional)                                      |
| API docs           | Swagger / OpenAPI at `/docs` outside production          |

## Getting started

Requirements: Node.js 20+ and Docker.

```bash
cp .env.example .env          # defaults match docker-compose.yml
docker compose up -d          # Postgres, Redis, file storage
npm install
npm run migration:run
npm run start:dev             # http://localhost:3000/api/v1
```

Demo data (development only):

```bash
curl -H "x-seed-secret: local_seed_secret_change_me" http://localhost:3000/api/v1/seed
```

This creates a club with a lead and a member on your college's email domain;
the response lists the accounts and their password.

## Configuration

- **Environment variables**: see [`.env.example`](.env.example). The app
  refuses to boot if a required secret is missing.
- **College config**: `COLLEGE_CONFIG` points at a YAML file in
  [`../config`](../config) describing the college: email domains,
  departments, event categories, activity-point rules. It is validated on boot
  and mirrored into the database. `GET /api/v1/meta` serves its public part.

## Who can do what

Mesh has no administrator roles.

- **Accounts** are `STUDENT` (anyone signed in with a college address, by
  Google or password) or
  `GUEST` (external event attendees).
- **Club roles** carry the authority: `lead`, `core` (the core team), `volunteer`
  and `member`. Anyone can start a club and becomes its lead. Leads manage
  roles, events, recruitment and the club feed. A lead can make others leads
  and step down, but cannot demote another lead, and a club always keeps one.
- **Instance operators** are listed by email in `MESH_OPERATORS`. They can
  only verify clubs, act on reports, revoke a user's sessions and see the job
  queues.
- **Activity points**: checking in at an event earns the college's attendance
  rule; claims tied to a club are confirmed or rejected by its lead; other
  claims are self-declared. Students download a report
  (`GET /activity-points/report`) for their faculty advisor to sign.

## Common scripts

| Script                       | Description                              |
| ---------------------------- | ---------------------------------------- |
| `npm run start:dev`          | Run with hot reload                      |
| `npm run build`              | Compile to `dist/`                       |
| `npm run lint`               | ESLint                                   |
| `npm test`                   | Unit tests (Jest)                        |
| `npm run test:integration`   | Integration tests (need Postgres, Redis) |
| `npm run migration:generate` | Generate a migration from entity changes |
| `npm run migration:run`      | Apply pending migrations                 |
| `npm run migration:revert`   | Revert the last migration                |

## Database and migrations

Schema changes go through TypeORM migrations in
[`src/migrations`](src/migrations). The migrations, not the entities, are the
source of truth for indexes and constraints, so review generated migrations
carefully: `migration:generate` also proposes dropping indexes that exist
only in hand-written migrations.

## Project structure

```
src/
├── main.ts             Bootstrap (security middleware, CORS, Swagger)
├── app.module.ts       Root module
├── college-config/     College YAML config, /meta
├── operators/          Instance operators
├── auth/ users/        Accounts, sign-in, 2FA, profiles
├── clubs/              Clubs, memberships, roles, follows
├── events/ series/     Events and recurring series
├── registrations/      Registration, waitlist, QR tickets
├── scan/ volunteers/   Check-in and volunteer stations
├── recruitment/        Application periods and reviews
├── activity-points/    Rules, claims, totals, the advisor report
├── certificates/       Templates and PDF generation
├── announcements/      Club feeds
├── notifications/      Email and push
└── ...                 polls, photos, feedback, guests, teams, payments
```

## License

AGPL-3.0-only. See [LICENSE](../LICENSE).
