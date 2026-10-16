# Mesh

Open-source (AGPL-3.0) platform college clubs use to run themselves, growing
into one network of colleges across India (`docs/vision.md`). One Mesh holds
many colleges (`backend/src/colleges/`): students join by email domain, and a
college can be imported from `config/college.*.yaml`. College-specific values
are per-college data; ask `CollegesService` which college applies.

## Layout

- `backend/` — NestJS 11, TypeORM over PostgreSQL, BullMQ on Redis, S3-compatible
  storage. API prefix `/api/v1`, Swagger at `/docs` outside production.
- `web/` — Next.js 16 App Router, React 19, TypeScript, Tailwind v4, axios.
- `deploy/` — Docker Compose stack. `docs/` — architecture and guides.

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
  `docs/roles.md` is the full who-can-do-what; the web menus follow it.
- Nothing waits on an approval queue. Faculty sign-off happens offline and is
  tracked by the paperwork module; it never blocks publishing.
- No chat features. People connect, and a connection reveals email (and phone
  only if the user allows it).

## Code rules

- Schema changes only through migrations; `synchronize` stays off.
- Responses are wrapped by the global response interceptor; entity fields are
  snake_case and the web types in `web/src/lib/api/types.ts` mirror them.
- College-specific behaviour goes in config, not code.

## Contributing

- Build features in this codebase's idioms; `docs/modules.md` walks through
  adding a module end to end, and `CONTRIBUTING.md` covers the workflow.
