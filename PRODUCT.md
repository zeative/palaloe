# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Online sellers and brands that sell through marketplaces (Shopee, Tokopedia,
TikTok Shop) and talk to buyers on WhatsApp and Instagram: shops with a small
customer-service team of one to twenty people, in Southeast Asia and other
emerging markets first. The people at the screen are the CS agents and the
owner who watches them. Their job is to answer every buyer quickly, from one
place, without losing a chat between apps.

Everyone on the team can work the inbox and its settings; an owner also decides
who is on it.

## Product Purpose

One inbox for every buyer conversation, and the CRM behind it: WhatsApp, Instagram,
TikTok, email and marketplace buyer chats, side by side, and the deals, tasks and records
that come out of them. AI agents answer from the shop's own
knowledge base, in chats and on calls; automations do what is the same every time;
broadcasts and templates reach customers in bulk, and contacts, companies, deals and
tasks, with stages, tags and fields of the shop's own, keep the team on top of it. Success is a shop that answers
faster, misses no chat, and hands routine questions to the AI.

## Positioning

What a neighbour like Chatwoot, respond.io or Trengo cannot truthfully claim
all at once:

- Marketplace buyer chats (Shopee, Tokopedia & TikTok Shop) in the same inbox
  as WhatsApp, Instagram, TikTok and email.
- AI agents grounded in the shop's own knowledge base, which also pick up WhatsApp
  calls and can be taken over in the middle of one.
- Comments on Instagram and TikTok answered with a message, by rules of the shop's own.
- Open source under AGPL-3.0 and self-hostable, also sold as a hosted SaaS.
- Broadcast campaigns and message templates from the same tool.

## Operating Context

Agents keep the inbox open for a full working day on a laptop or desktop,
switching between conversations, contacts, templates and AI settings. Owners
check dashboards and insights. Meta's app review reads the public privacy
policy page.

## Capabilities and Constraints

- One repository: a Next.js web app, an API on Bun and Postgres, and the
  contract between them.
- Areas: one inbox for WhatsApp, Instagram, TikTok, email, Shopee and TikTok Shop,
  contacts and companies with stages, tags and own fields, deals, tasks, automations, calls, campaigns, templates, AI agents and
  configuration, knowledge base, snippets, dashboard, accounts, team.
- It leaves out what is an ERP's: quotes, invoices, stock, HR.
- The AI answers from the knowledge base and from the shop's own store, through
  two endpoints the shop serves. It shows its sources and can be corrected.
- What only one company needs stays out of Palaloe: its own service answers the AI's
  tools, looks at replies, hears webhooks and uses the open API (docs/custom-logic.md).
- A new install starts with its owner's account and a guide, Get started, whose
  steps tick themselves off. A sample shop can be opened in an empty inbox; it
  is acted out, and never reaches a customer.
- In English and Indonesian, each person in their own. What the API says stays English and is
  translated where it is shown.
- One shop per install, set up by whoever runs the server. A hosted SaaS needs
  many shops in one install, and channels connected from the app.
- Someone's own AI app (Claude, ChatGPT) works in Palaloe as them, over MCP, with their role and
  never more. It deletes nothing (docs/mcp.md).
- Screens for a calendar and insights exist, turned off: no API serves them.
- Undecided: the hosted SaaS's pricing, plans and marketing site.

## Brand Commitments

- Name: **Palaloe**, a pun on the Indonesian "pala lu". The joke lives in the
  name only; the product itself is professional and warm, with light wit at
  most. Targets an international audience.
- Product name comes from `APP_NAME` in `apps/web/src/constants/brand.ts`; a
  self-hosted deployment names itself with `OPERATOR_NAME`.
- Licence: AGPL-3.0-only. Fonts must carry an open licence (OFL) shipped in
  the repo.
- No third-party brand assets beyond the channel logos that name a channel.

## Evidence on Hand

No customers, testimonials, metrics or pricing exist yet: do not invent them.
Demonstration data in brand or marketing material is labelled as sample data.

## Product Principles

1. Every buyer answered: nothing about the interface may hide an unread chat.
2. One place, many channels: channels are told apart at a glance, but the
   work feels the same in each.
3. The AI is a teammate the shop can see and correct, never a black box.
4. Yours to run: self-hosting and rebranding are first-class, not an
   afterthought.
