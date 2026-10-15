# Adding a module

Most of Mesh is a set of feature modules: recruitment, polls, volunteers,
paperwork, funds, the template library and so on. Each one is a NestJS module
in `backend/src/<name>/` with a matching set of pages and components in `web/`.
This guide walks through adding one end to end. Read `CLAUDE.md` first for the
product rules (no admin role, nothing waits on an approval queue, no chat).

Contributions go upstream. Mesh is one shared instance per college, so a feature
built for one club becomes something every club can switch on.

## 1. Decide who can do what

Authority comes from club membership, never from an account-wide role:

- `lead`, `core`, `volunteer`, `member` on `club_memberships`. `CORE_ROLES` is
  lead plus core and covers "organisers". `SCANNER_ROLES` adds volunteers.
- For anything about an event, use `isEventOrganiser(manager, event, userId)`
  from `events/event-organisers.ts`. It includes clubs co-hosting the event.
  Don't check `event.club_id` yourself, or co-hosts will be locked out.
- Money is the exception: only the host club's leads and members with
  `can_manage_funds` handle it.
- Instance operators (`MESH_OPERATORS`) can verify clubs, act on reports and
  revoke sessions. Don't give them anything else.

## 2. Make it switchable, if clubs might not want it

Add the module to `ClubModule` and `DEFAULT_MODULES` in
`backend/src/clubs/club-settings.ts`, and to the list on the club settings page
(`web/src/app/manage/clubs/[id]/settings/page.tsx`). Refuse new work when it's
off:

```ts
assertModuleEnabled(club.settings, ClubModule.MY_MODULE);
```

Reading existing data usually stays allowed, so switching a module off doesn't
hide history.

## 3. Schema

- Entities live in `<name>/entities/`, with snake_case columns. The web types in
  `web/src/lib/api/types.ts` mirror them.
- Write the migration by hand in `backend/src/migrations/`, named
  `<timestamp>-<WhatItDoes>.ts`, with an honest `down()`. `synchronize` stays
  off; don't use `migration:generate` output without reading every line.
- Add a foreign key for every reference, with `ON DELETE CASCADE` for things
  that belong to a club or event, and `SET NULL` for "who did this".
- Money is stored as integer paise (`bigint` plus the `paise` transformer in
  `funds/entities/money.ts`).

## 4. Service and controller

- Put the rules in the service. Controllers only parse input and pass the
  signed-in user's id.
- Validate input with `class-validator` DTOs. For free-form JSON (forms, kits),
  validate in a pure function and test it (see `common/forms/form.ts` and
  `paperwork/paperwork-kit.ts`).
- Return only what the screen needs. Never return user entities as they are:
  pick the fields (`id`, `name`, `avatar_url`, and email only where organisers
  need it).
- Links people attach must be uploads to this Mesh: use `ownPrivateFile()` from
  `upload/upload.service.ts`. URLs Mesh fetches go through
  `validateBeforeFetch()`.
- Tell people what happened through the inbox, `InboxService.notify()`, with a
  link to where they can act. It never throws; don't wait for it. Each note is
  also pushed to browsers where the person turned notifications on, so keep
  titles short and meaningful on their own.
- If clubs' own systems would care, emit a webhook with
  `IntegrationsService.emit(clubId, type, data)` and document the event in
  `docs/api.md`.
- Recurring work goes in the service with `@Cron`. Make it idempotent and safe
  to run on more than one server.

Register the module in `backend/src/app.module.ts`.

## 5. Tests

Every service gets a `*.spec.ts` beside it. Test behaviour and permissions, not
mocks:

- who may and may not do each thing;
- what changes in the database, and what people are told;
- the edge cases that matter (full, twice, after the deadline, switched off).

Services that call `isEventOrganiser` can mock it with
`events/event-organisers.testing.ts` (see the comment at the top of that file).

Then try it against a running API. The scripts used during development call the
real endpoints as two demo users and check each step; do the same for anything
that moves money, seats or permissions.

## 6. Web

- An API module in `web/src/lib/api/<name>.ts` with typed functions.
- Pages under `web/src/app/`: club-level tools in `manage/clubs/[id]/<name>/`,
  event-level tools as a tab component in `components/console/` added to the
  organiser console (`app/manage/events/[id]/page.tsx`), and anything members
  need on the club or event page.
- Follow the existing look: cards are
  `rounded-2xl bg-surface-card shadow-[0px_0px_24px_rgba(0,0,0,0.05)]`, colours
  come from the Tailwind tokens, toasts for results, and the inbox for anything
  someone needs to come back to.
- Private files open through `PrivateFileLink`, never a plain `<a href>`.

## 7. Before opening a pull request

```bash
cd backend && npm run lint && npm run build && npm test
cd web && npm run lint && npx tsc --noEmit && npm run build
```

Keep each pull request to one feature or fix, described in plain language,
with how you tested it.
