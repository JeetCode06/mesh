# Mesh

Open-source (AGPL-3.0) platform college clubs use to run themselves. One college
per deployment; college-specific values live in `config/college.*.yaml`.

## Layout

- `backend/` — NestJS 11, TypeORM over PostgreSQL, BullMQ on Redis, S3-compatible
  storage. API prefix `/api/v1`, Swagger at `/docs` outside production.
- `web/` — Next.js 16 App Router, React 19, TypeScript, Tailwind v4, axios.
- `deploy/` — Docker Compose stack. `docs/` — architecture and guides.
- `scripts/name-guard.sh` — repository hygiene check (see below).

## Commands

```bash
cd backend && npm run lint && npm run build && npm test     # backend checks
cd backend && npm run migration:generate -- src/migrations/Name && npm run migration:run
cd web && npm run lint && npx tsc --noEmit && npm run build # web checks
```

## Product rules

- There is **no admin, super-admin or faculty role** in the product. Users are
  students (or guests). Authority comes from club membership roles
  (`lead`, `core`, `volunteer`, `member`). Instance operators, listed in config,
  can only verify clubs, act on reports and revoke sessions.
- Nothing waits on an approval queue. Faculty sign-off happens offline and is
  tracked by the paperwork module; it never blocks publishing.
- No chat features. People connect, and a connection reveals email (and phone
  only if the user allows it).

## Code rules

- Schema changes only through migrations; `synchronize` stays off.
- Responses are wrapped by the global response interceptor; entity fields are
  snake_case and the web types in `web/src/lib/api/types.ts` mirror them.
- College-specific behaviour goes in config, not code.

## Repository hygiene

- Build every feature fresh in this codebase's idioms. Do not copy code, file
  names, strings or naming from any other project.
- Never reference any predecessor project, or any person other than the
  repository owner, in files, identifiers, comments, docs, commit messages or
  commit metadata. Never add co-author trailers.
- The forbidden-terms list is kept outside the repository (`.name-guard`,
  git-ignored; `NAME_GUARD_PATTERN` secret in CI). Hooks in `.githooks/` run
  `scripts/name-guard.sh`; enable them with `git config core.hooksPath .githooks`.
- The GitHub repository is private until launch. Do not make it public.
