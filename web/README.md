# Mesh Web

The Mesh web app: Next.js (App Router), React, TypeScript and Tailwind CSS v4.
See the [root README](../README.md) for the project overview.

## Development

```bash
cp .env.example .env.local   # NEXT_PUBLIC_API_URL points at the API
npm install
npm run dev                  # http://localhost:3001
```

## Checks

```bash
npm run lint
npx tsc --noEmit
npm run build
```

## Layout

```
src/app/          One folder per route
src/components/   Shared UI
src/lib/api/      API client and one module per backend feature
src/lib/auth/     Session state
```

## License

AGPL-3.0-only. See [LICENSE](../LICENSE).
