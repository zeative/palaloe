# Contributing

Setting up is in the [README](README.md#work-on-it). Before a larger change,
open an issue, so nobody builds something that cannot be merged.

## Conventions

- **What crosses the wire lives in `packages/contracts`**: paths, request
  schemas (Zod) and response types. The API validates with them and the web app
  builds requests from them. A shape written down twice drifts apart.
- **The API** answers through `send` and `refuse` in `src/lib/http.ts`. Services
  return a `Result`: a failure is a value with a sentence for the person using
  the app, not an exception. Routes come after `signedIn`; only webhooks and
  sign-in are public.
- **Never log** message texts, tokens or request bodies.
- **The web app** never holds a token. The browser calls `/api/proxy`, which
  adds the session from an httpOnly cookie.
- **Screens** follow [DESIGN.md](DESIGN.md): its components and tokens, no
  colours of their own, and both themes.
- **Text in the app** is plain English, in sentence case, and says what to do
  next.
- **A changed `schema.prisma`** comes with its migration (`bun run db:migrate`).

## Before you open a pull request

```sh
bun run check
bun run test:integration
```

New behaviour comes with a test. `apps/api/tests/integration` runs the real app
on a real Postgres, with the outside world answered by `stubFetch`.

Commits follow [Conventional Commits](https://www.conventionalcommits.org) with
the feature as the scope: `fix(inbox): keep the draft when a send fails`.

## Licence of your work

What you contribute is licensed under the AGPL-3.0, like the rest.
