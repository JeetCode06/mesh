# Contributing to Mesh

Thanks for helping. Mesh is used by real clubs, so changes should leave the
app working at every commit.

## Getting set up

Follow "Running it" in the [README](README.md). To add a feature, read
[docs/modules.md](docs/modules.md) first.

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

   If you changed the API's behaviour, also run the HTTP test suites. They
   start their own copy of the API on port 3100 with a throwaway database
   (`mesh_api_test`) and Redis database 15, so your local data is untouched:

   ```bash
   cd backend && docker compose up -d && npm run test:api
   # options: --no-build, --keep (keep the test database), or suite names:
   npm run test:api -- --no-build funds paperwork
   ```

   Suites live in `backend/test/api/suites/`; add one for a new feature. CI
   runs them on every pull request.

4. Open a pull request describing what changed and how you tested it. On
   your first one, a bot asks you to agree to the
   [Contributor Licence Agreement](CLA.md) by posting a comment; you keep the
   copyright to your work.

For anything bigger than a fix, open an issue first; see
[GOVERNANCE.md](GOVERNANCE.md) for how decisions are made.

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
