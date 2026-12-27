<h1>
  <img src="apps/web/public/brand/palaloe-logo.svg" alt="Palaloe" height="36">
</h1>

One inbox for WhatsApp, Instagram, email and marketplace buyer chats (Shopee,
Tokopedia & TikTok Shop), with an AI that answers from your own knowledge base
and hands over to your team when it should.

- **Every channel in one list**, with what is yours, what nobody has taken, and
  what the AI is answering.
- **An AI you can check.** Each answer shows what it was based on, and
  correcting one teaches it for next time. It can also draft a reply for you to
  edit.
- **Your own AI key**, pasted in the app: OpenAI, Claude, Gemini, OpenRouter,
  DeepSeek, Mistral, Groq, Grok, or your own server. Pick any model it has.
- **Your store's orders beside the chat**, and in the AI's answers, once your
  shop serves [two small endpoints](docs/store-connection.md).
- **Calls in the browser.** Pick up a WhatsApp call, or let the AI do it, and take over
  from it mid-sentence.
- **Email as a channel,** answered in its own thread, with a check that it does not land in
  spam.
- **Instagram comments answered by DM,** by the words in them.
- **Campaigns and templates** for WhatsApp and Instagram.
- **Set up in the browser.** WhatsApp by scanning a QR code, or through Meta for
  campaigns too. Where a service wants keys, each field links to the page its value
  is on. Your own domain is one DNS record; the certificate comes by itself.
- **What WhatsApp itself can do:** groups, voice messages, contacts, places, polls,
  reactions, editing and taking back, in the form customers know.
- **Your contacts**, from a file or straight off the phone, and out again as a file.
- **As many numbers and accounts as you have**, side by side, each with its own label.
- **Light.** About 200 MB of memory for all of it at rest, on a machine you already
  have.
- **Yours to run**, under the AGPL, with your own name, logo and colours.

## Try it

With [Docker](https://docs.docker.com/get-docker/):

```sh
cp .env.example .env          # fill in POSTGRES_PASSWORD
docker compose up -d --build
docker compose logs api       # has the code to create your account
```

Then open http://localhost.

Palaloe opens with a guide to the rest: connecting a channel, the AI
and your team. To look around first, open the sample shop from there: six
made-up chats you can answer, with nothing sent to anyone.

To put it on a server, read [Self-hosting](docs/self-hosting.md); to receive
real messages, [Connecting channels](docs/channels.md).

## Work on it

Needs [Bun](https://bun.sh) 1.5, [Node](https://nodejs.org) 22 or newer (Next.js
does not build on Bun) and a Postgres.

```sh
bun install
cp apps/api/.env.example apps/api/.env          # set DATABASE_URL
cp apps/web/.env.example apps/web/.env.local
bun run db:generate && bun run db:migrate
bun run db:demo                                  # the sample shop, and an owner for it
bun run dev                                      # web on :3002, API on :8000
```

Leave out `db:demo` to see what a new install sees; the API then prints the
link to create the first account.

| Command | Does |
|---|---|
| `bun run dev` | both apps, reloading on save |
| `bun run check` | lint, types, unit tests and the web build |
| `bun run test:integration` | the API on a real Postgres; empties the database it is given |
| `bun run db:migrate` | writes and applies a migration after `schema.prisma` changed |
| `bun run whatsapp:build` | the WhatsApp engine with calls, using Docker |
| `bun run format` | formats everything |

| Where | What |
|---|---|
| `apps/web` | the web app: Next.js, Tailwind, shadcn/ui |
| `apps/api` | the API: Bun, Hono, Prisma, Postgres |
| `packages/contracts` | every route, request and response the two share |

[CONTRIBUTING.md](CONTRIBUTING.md) has the conventions, and
[DESIGN.md](DESIGN.md) the design system, live at `/design-system`.

## What it does not do yet

- **One business per install**, with as many numbers and accounts as it has.
- **Shopee replies.** Buyer chats arrive, but Shopee shows its chat API only to
  approved apps, so answers still go through Seller Centre.
- **More than one API process.** The live inbox keeps its connections in
  memory.

## License

[GNU Affero General Public License v3.0](LICENSE). If you change Palaloe and
let others use it over a network, you owe them the source of your version:
point `REPOSITORY` in `apps/web/src/constants/brand.ts` at it.

The icons are [Solar](https://www.figma.com/community/file/1166831539721848736)
by [480 Design](https://www.figma.com/@480design), under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/); the channels' glyphs on
the side bar are [Tabler Icons](https://tabler.io/icons) (MIT), with thinner lines.
Inter and Figtree are under the SIL Open Font License
([Inter](apps/web/src/styles/fonts/OFL-Inter.txt),
[Figtree](apps/web/src/styles/fonts/OFL-Figtree.txt)). The parts in
`apps/web/src/components/ui` start from [shadcn/ui](https://ui.shadcn.com) (MIT).
The AI providers' marks are from [Simple Icons](https://simpleicons.org) (CC0) and
[Boxicons](https://boxicons.com) (MIT). Those and the channel logos belong to
their owners.
