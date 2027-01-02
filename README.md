<div align="center">

<a href="https://github.com/zeative/palaloe">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/brand/palaloe-logo-inverse.svg">
    <img src="apps/web/public/brand/palaloe-logo.svg" alt="Palaloe" height="56">
  </picture>
</a>

### The open-source CRM for shops that sell in chat

WhatsApp, Instagram, Facebook, Threads, TikTok, Discord, email and marketplace chats in one place, and the<br>
deals that come out of them, with an AI you can check and automations that are yours.

[![CI](https://github.com/zeative/palaloe/actions/workflows/ci.yaml/badge.svg)](https://github.com/zeative/palaloe/actions/workflows/ci.yaml)
[![License: AGPL-3.0](https://img.shields.io/badge/license-AGPL--3.0-f5be2e?labelColor=1a1a18)](LICENSE)
[![Self-hosted](https://img.shields.io/badge/self--hosted-docker%20compose-f5be2e?labelColor=1a1a18)](docs/self-hosting.md)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-f5be2e?labelColor=1a1a18)](CONTRIBUTING.md)

[Website](https://palaloe.kejaa.id) · [Quick start](#quick-start) · [Features](#features) · [Channels](#channels) · [Custom logic](docs/custom-logic.md) · [Self-hosting](docs/self-hosting.md) · [Contributing](#contributing)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/inbox-dark.webp">
  <img src="docs/images/inbox-light.webp" alt="One inbox: a WhatsApp chat the AI answered and handed over, with the customer's orders beside it" width="100%">
</picture>

<sub>Every picture here is of the sample shop. The people in it are made up.</sub>

</div>

## Why Palaloe

- **All of it in one list.** Marketplace buyers from Shopee and TikTok Shop sit next to
  WhatsApp, Instagram, Facebook, Threads, TikTok, Discord and email, on as many numbers and accounts as you have.
- **From chat to sale.** Deals on a board, tasks that remind you, and one page per customer
  with everything that happened.
- **An AI that shows its work.** Each answer says what it was based on. Correct one, and
  it knows for next time. When it should not answer, a person does.
- **Yours.** Your server, your data, your AI key, your name and colours on it.
- **Light.** About 200 MB of memory for everything at rest. One `docker compose up`.

## Quick start

On a computer or server with [Docker](https://docs.docker.com/get-docker/):

```sh
curl -fsSL https://palaloe.kejaa.id/install.sh | sh
```

It downloads the images, makes up the passwords, and prints the link to create your account
([what it does](install.sh)). Open that link, and Palaloe walks you through the rest. To look around first, open the
sample shop from there: six made-up chats you can answer, with nothing sent to anyone.

By hand, on a server with a domain, or on Dokploy or Coolify:
[Self-hosting](docs/self-hosting.md).

## Features

<table>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/ai-dark.webp">
  <img src="docs/images/ai-light.webp" alt="An AI answer with the FAQ it was based on under it">
</picture>

### An AI you can check

Answers from your FAQs, [documents, photos, price lists and web pages](docs/knowledge.md) and store, with
its source under each one. It drafts for you, answers by itself like someone at the shop
would, sends the poster along, or picks up the phone.

</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/automations-dark.webp">
  <img src="docs/images/automations-light.webp" alt="Automations, each as what happens and what follows">
</picture>

### When, if, then

Someone comments "price?" and gets a DM. A message comes in after closing. A call is
missed. Say once what should happen.

</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/deals-dark.webp">
  <img src="docs/images/deals-light.webp" alt="Deals on a board, stage by stage">
</picture>

### Deals on a board

From the first question to the money. Stages of your own, what comes next on every card, and
the AI writes down who wants to buy.

</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/contact-dark.webp">
  <img src="docs/images/contact-light.webp" alt="The page of one contact: notes, chats and deals in one line of time">
</picture>

### One page per customer

Chats, notes, tasks and deals in one line of time, with what you know of them beside it.

</td>
</tr>
<tr>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/contacts-dark.webp">
  <img src="docs/images/contacts-light.webp" alt="Contacts with their stage and tags">
</picture>

### Contacts, sorted your way

Stages, tags and fields in your own words. In from a file or straight off the phone, and out
again as a file.

</td>
<td width="50%" valign="top">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dashboard-dark.webp">
  <img src="docs/images/dashboard-light.webp" alt="The dashboard: a week of messages, and who answered">
</picture>

### The week at a glance

Who wrote, who answered, who is still waiting, and what was sold.

</td>
</tr>
</table>

### Your own rules, without a fork

What only your company knows stays in a service of yours, and Palaloe talks to it over HTTP.
Update it whenever you like, and Palaloe with one press.

| | |
|---|---|
| **Tools for the AI** | "Am I a member?" It asks your system, and knows who is asking |
| **MCP servers** | The same with tools that exist already: paste the address, choose which it may use |
| **A check on every reply** | Your system lets an answer go, changes it, or keeps it back for a person |
| **Webhooks** | Contacts, messages, chats, calls, deals and tasks, signed and tried again |
| **An API** | Keep members in step, turn orders into deals, send "your parcel is on its way" |

How: [Custom logic](docs/custom-logic.md), [the API](docs/api.md), and
[a service to start from](examples/custom-logic/server.mjs).

### A bot for your group

> **Rizky:** za, ambilin video ini dong
> **Za:** Nih, versi HD tanpa watermark. *video.mp4*

The AI answers in the WhatsApp groups you choose, by a tag, a reply or a word of your own. It uses
your tools, sends the files they find, reads your documentation from its web address every hour,
remembers what people tell it if you let it, and starts over at `/rst`. Everyone has a limit of
their own. How: [The AI as a bot](docs/bot.md).

### Ask Claude or ChatGPT instead

> **You:** Who still waits for an answer?
> **Claude:** Two. Sari since 19:18: she got the wrong colour and needs it before Saturday. Here is
> a reply; shall I send it?

Palaloe is an MCP server. Paste its address into Claude, ChatGPT, Claude Code or Cursor, sign in,
and it finds chats, writes replies, moves deals, sets reminders and teaches your own AI, as you and
never with more than your role. View only, if you like. How: [AI apps](docs/mcp.md).

### At home on a phone

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/phone-dark.webp">
  <img src="docs/images/phone-light.webp" alt="Palaloe on three phones: the inbox, a chat, and a contact opened from the bottom of the screen" width="100%">
</picture>

A tab bar, sheets that pull down, a swipe to answer. In the browser, with nothing to
install.

### Not everyone who writes is a customer

- **Files are looked at first.** The "wedding invitation.apk", the program in a zip in a zip,
  the invoice that starts something: blocked before anyone on your team can open them.
- **Scam links are marked,** by the address itself: `sh0pee.com`, `tokopedia-gift.com`, a
  download that is an app. Forged emails too, and the AI leaves those to a person.
- **It happens on your server.** Nothing is sent anywhere to be checked, unless you ask
  Cloudflare, Google Web Risk, VirusTotal and others as well.
- **Passkeys, two-step sign-in, roles,** and a list of who did what. Keys are encrypted.

What it looks for, and what it misses: [Files and links](docs/files.md). It is all in the
open: [the file scanner](apps/api/src/pkg/scan), [the link rules](packages/contracts/src/links.ts).

**And also**

- **Tasks** with a reminder, for whoever has them, and **companies** with their people.
- **Calls** on WhatsApp, in the browser. The AI can take them, in a voice from ElevenLabs,
  Cartesia, Deepgram, Inworld, OpenAI or Gemini, and you can take over from it mid-sentence.
- **Voice messages** you can read, and the AI can answer.
- **Campaigns and templates** for WhatsApp and Instagram.
- **What WhatsApp itself can do:** groups, where the AI answers when it is called, voice
  messages, polls, places, contacts, reactions, editing and taking back.
- **Your store's orders** beside the chat and in the AI's answers, through
  [two small endpoints](docs/store-connection.md).
- **Any model:** OpenAI, Claude, Gemini, OpenRouter, Qwen, DeepSeek, Mistral, Groq, Grok, or a
  server of your own.
- **Set up in the browser.** Every key says which page it is on, and is checked before it is
  kept. A domain is one DNS record; the certificate comes by itself.
- **Roles** for the team: seven to begin with, and your own, down to each part of the app. And
  channels: a role can work in one WhatsApp number without some of its groups and chats, or in a
  Discord server without some of its channels, and see nothing of the rest.
- **English and Bahasa Indonesia,** each person in their own. [Another language](CONTRIBUTING.md#words)
  is a folder of words.
- **Your brand:** name, logo, icon, colours, light and dark, the sign-in page, and what a shared link shows.

## Channels

| | Chats | AI answers | Also |
|---|:---:|:---:|---|
| **WhatsApp**, by QR code | ✓ | ✓ | Groups, polls, campaigns, calls (experimental). Not Meta's official way |
| **WhatsApp**, through Meta | ✓ | ✓ | Campaigns, templates, reply buttons, calls |
| **Instagram** | ✓ | ✓ | Comments answered by DM, campaigns |
| **Facebook** | ✓ | ✓ | Messenger, and comments on your Page answered there |
| **Threads** | ✓ | ✓ | Replies to your posts and mentions, answered in public |
| **TikTok** | ✓ | ✓ | Comments answered, by DM where TikTok allows it |
| **Discord** | ✓ | ✓ | Direct messages, and the channels and threads of your server |
| **Email** | ✓ | ✓ | Gmail, any IMAP mailbox, or Resend and Mailtrap with a key |
| **TikTok Shop** | ✓ | ✓ | |
| **Shopee** | Read only | | Shopee opens its chat API to approved apps only |

How to connect each of them, and what each platform allows:
[Connecting channels](docs/channels.md).

<img src="docs/images/coming.webp" alt="Everywhere else is next. Coming soon: Tokopedia, Lazada, Blibli, Telegram, LINE, WeChat, Zalo, KakaoTalk, Viber, X, Amazon, eBay, Shopify, and chat on your own website" width="100%">

## Contributing

**Palaloe is open to contributions.** Code, a translation, better words, a channel your shop
needs, or a bug you ran into: a first pull request is as welcome as a hundredth.

1. Look through the [issues](https://github.com/zeative/palaloe/issues), or
   [open one](https://github.com/zeative/palaloe/issues/new/choose) with your idea.
2. Set it up as below. The sample shop gives you chats to work with, without an account
   anywhere.
3. Read [CONTRIBUTING.md](CONTRIBUTING.md), which is short, and send a pull request.

### Work on it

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
| `bun run check` | lint, types, unit tests and the builds |
| `bun run test:integration` | the API on a real Postgres; empties the database it is given |
| `bun run db:migrate` | writes and applies a migration after `schema.prisma` changed |
| `bun run whatsapp:build` | the WhatsApp engine with calls, using Docker |
| `bun run format` | formats everything |

| Where | What |
|---|---|
| `apps/web` | the web app: Next.js, Tailwind, shadcn/ui |
| `apps/api` | the API: Bun, Hono, Prisma, Postgres |
| `apps/site` | the landing page, as static files |
| `packages/contracts` | every route, request and response the apps share |

Screens follow [DESIGN.md](DESIGN.md), live at `/design-system`. Found a hole? See
[SECURITY.md](SECURITY.md).

## What it does not do yet

- **One business per install**, with as many numbers and accounts as it has.
- **Shopee replies.** Buyer chats arrive, and are answered in Seller Centre.
- **More than one API process.** The live inbox keeps its connections in memory.

## Palaloe Enterprise

<a href="https://palaloe.kejaa.id/#enterprise">
  <img src="docs/images/enterprise.webp" alt="Palaloe Enterprise. For shops the size of a city. Coming soon." width="100%">
</a>

## License

[GNU Affero General Public License v3.0](LICENSE). If you change Palaloe and
let others use it over a network, you owe them the source of your version:
point `REPOSITORY` in `apps/web/src/constants/brand.ts` at it.

<details>
<summary>Credits</summary>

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
their owners. The programs that come along in the API's image are in
[THIRD-PARTY.md](THIRD-PARTY.md).

</details>

<div align="center"><sub>Made in Indonesia 🇮🇩</sub></div>
