<h1>
  <img src="apps/web/public/brand/palaloe-logo.svg" alt="Palaloe" height="36">
</h1>

One inbox for WhatsApp, Instagram and marketplace buyer chats (Shopee,
Tokopedia & TikTok Shop), with an AI that answers from your own knowledge base
and hands over to your team when it should.

- **Every channel in one list**, with what is yours, what nobody has taken, and
  what the AI is answering.
- **An AI you can check.** Each answer shows what it was based on, and
  correcting one teaches it for next time. It can also draft a reply for you to
  edit.
- **Your store's orders beside the chat**, and in the AI's answers, once your
  shop serves [two small endpoints](docs/store-connection.md).
- **Campaigns and templates** for WhatsApp and Instagram.
- **Yours to run**, under the AGPL.

## Try it

With [Docker](https://docs.docker.com/get-docker/):

```sh
cp .env.example .env          # fill in the first four values
docker compose up -d --build
```

Open <http://localhost:3002> and sign in with your `OWNER_EMAIL`. To put it on
a server, read [Self-hosting](docs/self-hosting.md); to receive real messages,
[Connecting channels](docs/channels.md).

## Work on it

Needs [Bun](https://bun.sh) 1.3.8, [Node](https://nodejs.org) 22 or newer (Next.js
does not build on Bun) and a Postgres.

```sh
bun install
cp apps/api/.env.example apps/api/.env          # set DATABASE_URL
cp apps/web/.env.example apps/web/.env.local
bun run db:generate && bun run db:migrate
bun run db:demo                                  # a made-up shop to click around in
bun run dev                                      # web on :3002, API on :8000
```

| Command | Does |
|---|---|
| `bun run dev` | both apps, reloading on save |
| `bun run check` | lint, types, unit tests and the web build |
| `bun run test:integration` | the API on a real Postgres; empties the database it is given |
| `bun run db:migrate` | writes and applies a migration after `schema.prisma` changed |
| `bun run format` | formats everything |

| Where | What |
|---|---|
| `apps/web` | the web app: Next.js, Tailwind, shadcn/ui |
| `apps/api` | the API: Bun, Hono, Prisma, Postgres |
| `packages/contracts` | every route, request and response the two share |

[CONTRIBUTING.md](CONTRIBUTING.md) has the conventions, and
[DESIGN.md](DESIGN.md) the design system, live at `/design-system`.

## What it does not do yet

- **One shop per install**: one WhatsApp number and one Instagram account, set
  on the server. Marketplace shops can be several.
- **Shopee replies.** Buyer chats arrive, but Shopee shows its chat API only to
  approved apps, so answers still go through Seller Centre.
- **More than one API process.** The live inbox keeps its connections in
  memory.

## License

[GNU Affero General Public License v3.0](LICENSE). If you change Palaloe and
let others use it over a network, you owe them the source of your version:
point `REPOSITORY` in `apps/web/src/constants/brand.ts` at it.

Inter and Figtree are under the SIL Open Font License
([Inter](apps/web/src/styles/fonts/OFL-Inter.txt),
[Figtree](apps/web/src/styles/fonts/OFL-Figtree.txt)). The parts in
`apps/web/src/components/ui` start from [shadcn/ui](https://ui.shadcn.com) (MIT).
The channel logos belong to their owners.
