# Contributing to Mesh

Thanks for helping. Mesh is used by real clubs, so changes should leave the
app working at every commit.

## Getting set up

Follow "Running locally" in the [README](README.md). Then enable the repository
hooks once:

```bash
git config core.hooksPath .githooks
```

## Making a change

1. Branch from `main`.
2. Keep the change focused: one feature or fix per pull request.
3. Before pushing, run the checks for the part you touched:

   ```bash
   # backend
   cd backend && npm run lint && npm run build && npm test

   # web
   cd web && npm run lint && npx tsc --noEmit && npm run build
   ```

4. Open a pull request describing what changed and how you tested it.

## Conventions

- **Backend.** One NestJS module per feature (controller, service, DTOs,
  entities, specs) under `backend/src/<feature>/`. Schema changes go through
  TypeORM migrations only; `synchronize` is off everywhere. Responses are
  wrapped by the global response interceptor, and entity fields are
  snake_case.
- **Web.** One route folder per screen under `web/src/app/`, API calls in
  `web/src/lib/api/<feature>.ts`, shared UI in `web/src/components/`. Use the
  Tailwind tokens defined in `web/src/app/globals.css`.
- **College-specific behaviour** belongs in `config/college.*.yaml`, never in
  code.
- **Tests.** New backend services get a `*.spec.ts` next to them.

## Commit messages

Use a short conventional prefix: `feat:`, `fix:`, `refactor:`, `docs:`,
`test:`, `chore:`.
