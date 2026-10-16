# Mesh

Mesh is an open-source platform that college clubs use to run themselves:
events, registrations and check-in, members and roles, recruitment,
certificates, activity points, club funds, and the paperwork that has to be
signed before anything happens.

There is no admin console and no approval queue. Clubs set themselves up,
leads run their club, and students find events and join clubs. The one job
Mesh cannot do for you, getting a faculty signature, it organises: what needs
signing, by whom, by when, with the letter already written.

Mesh is growing into one network for colleges across India: students sign in
with their college email, and clubs can open events to other colleges and run
them together. Where it's headed is in [docs/vision.md](docs/vision.md).
One Mesh can hold many colleges: the first student from a college adds it
when they sign in, and everyone else with an email there joins it. A college
can also be set up from a config file with its venues, rules and paperwork
kits.

> **Status:** under active development. The feature list below is the target
> for the first release; see the issue tracker for what is done.

## What clubs get

- **Events** — a guided creation flow, custom registration forms, venues with
  clash detection, teams, waitlists, QR tickets and a check-in scanner that
  volunteers can use.
- **Members** — roles (lead, core, volunteer, member) and custom positions,
  recruitment drives with application forms and a review board.
- **Paperwork tracker** — per-event checklists of what needs signing and by
  whom, generated letters, signed-scan uploads and reminders.
- **Funds** — UPI collection confirmed by transaction reference, a club
  ledger, budgets and reimbursements. No payment-gateway business account
  needed.
- **Certificates** — design once over your artwork, issue to everyone who
  attended, verifiable by anyone with the code.
- **Activity points** — earned from attendance and confirmed membership, with
  a ready-to-sign report for each student.
- **Collaboration** — co-hosted events, a shared calendar, and a library of
  forms, paperwork kits and certificate designs any club can reuse.
- **Extensibility** — a public API, per-club API keys and webhooks, so a club
  can build its own site or bot on top of Mesh.

## Repository layout

```
backend/   NestJS API (PostgreSQL, Redis/BullMQ, S3-compatible storage)
web/       Next.js web app (TypeScript, Tailwind)
config/    College configuration
deploy/    Docker Compose deployment
docs/      Self-hosting, the public API and webhooks, adding a module
```

## Documentation

- [Where Mesh is going](docs/vision.md): the plan, and what Mesh will never do
- [Who can do what](docs/roles.md): members, club roles and operators
- [Self-hosting](docs/self-hosting.md): running Mesh for your college
- [Public API and webhooks](docs/api.md): building a club's own site or tools on Mesh
- [Adding a module](docs/modules.md): contributing a feature

## Running it

**Full deployment** (one command, see [docs/self-hosting.md](docs/self-hosting.md)):

```bash
cp deploy/.env.example deploy/.env       # fill in secrets
docker compose -f deploy/docker-compose.yml up -d --build
# → http://localhost
```

**Development** (requires Node.js 22+ and Docker):

```bash
# API
cd backend
cp .env.example .env          # defaults match the dev services below
docker compose up -d          # Postgres, Redis, file storage
npm install
npm run migration:run
npm run start:dev             # http://localhost:3000/api/v1, docs at /docs

# Web app
cd ../web
cp .env.example .env.local
npm install
npm run dev                   # http://localhost:3001
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Mesh is free software under the [GNU Affero General Public License v3.0](LICENSE).
If you run a modified version of Mesh for other people, you must offer them
the source of your version.
