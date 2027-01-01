# Custom logic

Every company has rules nobody else has: who is a member, what may not be promised, which
system has to hear of a sale. They do not go into Palaloe. They stay in a service of your
own, and Palaloe talks to it over HTTP, so you can change them any day and still update
Palaloe with one press.

There are five doors:

| | What for | Where |
|---|---|---|
| [Tools for the AI](#tools-for-the-ai) | The AI asks your system something, or has it do something | AI, Tools |
| [MCP servers](#mcp-servers) | The same, with tools somebody has made already | AI, Tools |
| [A check on every reply](#a-check-on-every-reply) | Your system sees each answer of the AI before the customer does | AI, Chats |
| [Webhooks](#webhooks) | Your system hears what happens | Settings, Webhooks |
| [The API](api.md) | Your system reads and changes what is in Palaloe | Settings, API |

And for an AI of your own, such as Claude or ChatGPT, that works in Palaloe: [AI apps](mcp.md).

A service with the first three, whole and with nothing to install, is in
[examples/custom-logic/server.mjs](../examples/custom-logic/server.mjs). Without a server of
your own, a flow in n8n, Make or Zapier that starts with a webhook does as well.

Setting any of them up takes a role that may edit **Connections**. That is the owner until
you say otherwise: customers' details go to the addresses entered there.

## What every request has in common

Palaloe sends a `POST` with JSON. The address has to be `https://`, except inside your own
network (`localhost`, `192.168.…`, a container's name). Redirects are not followed.

**Two ways to know that it is us.** Use either, or both:

- **A signature**, the way of [Standard Webhooks](https://www.standardwebhooks.com), which has
  libraries for most languages. The key is under Settings, Webhooks, and is the same for
  tools, the reply check and webhooks. By hand it is
  `base64(hmac_sha256(key, "{webhook-id}.{webhook-timestamp}.{body}"))`, where `key` is what
  comes after `whsec_`, decoded from base64. Compare it with what follows `v1,` in
  `webhook-signature`, and refuse a timestamp more than five minutes off.
- **A key of yours**, sent as `Authorization: Bearer …`. For whatever cannot check a signature,
  such as the "Header Auth" of a webhook in n8n. It is kept encrypted, and is thrown away when
  the address moves to another host.

```js
import { Webhook } from "standardwebhooks";
const event = new Webhook(process.env.SIGNING_KEY).verify(body, headers); // throws when it is not us
```

## Tools for the AI

A tool has a name, a sentence that says when to use it, an address, and what the AI has to
find out first. The AI reads the sentence and decides by itself, in chats and on calls.

> **Check membership**, when "the customer asks whether they are a member, or until when".
> Asks for: Member number, like A-102.

What arrives:

```json
{
  "id": "req_01KD…",
  "type": "tool",
  "at": "2026-12-28T07:00:00.000Z",
  "tool": "check_membership",
  "arguments": { "member_number": "A-102" },
  "customer": {
    "id": "01KD…", "externalId": "A-102", "name": "Sari", "channel": "whatsapp",
    "phone": "6281234567890", "email": null, "instagram": null,
    "discord": null, "threads": null,
    "stage": "Customer", "tags": ["member"], "company": null, "owner": null,
    "fields": { "Batch": "12" }, "createdAt": "…", "updatedAt": "…"
  },
  "chat": {
    "id": "01KD…", "channel": "whatsapp", "account": { "id": "…", "name": "Toko Kopi" },
    "from": "6281234567890", "isCall": false, "isGroup": false
  },
  "isTest": false
}
```

Answer within 8 seconds, with any JSON or text. The AI reads it and tells the customer in its
own words, so name things clearly: `{ "plan": "Gold", "until": "2027-03-01" }`.

- **`chat.from` is who is writing**, as the platform itself says: a number on WhatsApp, a
  username on Instagram, Discord or Threads, an address by email. `arguments` is what someone typed. Decide by the
  first what they may know, or a customer reads another one's data by guessing a number.
  An email is only as sure as your mailbox is of it: what it calls forged never gets here, and
  the answer goes to that address alone, but ask twice before you cancel or pay by it.
- **`"handOver": "why"`** in your answer gives the chat to a person, who sees why.
- **"It changes something there"** is for tools that book, cancel or pay. The AI does not use
  them for a draft, which someone may never send. It may still ask twice: let `id`, or what is
  being booked, tell you.
- **Files.** An address of a file in your answer can go out as that file: `{ "invoice": {
  "pdf": "https://…/INV-2041.pdf" } }`. [How it finds them](bot.md#what-it-can-do).
- An answer other than 2xx, or none, is told to the AI as "it failed". The tool's line on the
  page says why.
- `isTest` is true when it comes from "Try it", or from the sample shop.
- **On Threads** everyone reads the answer, so the AI uses only the tools with "In groups too" on there.
- **In a WhatsApp group or a Discord channel** it uses only those as well. There
  `chat.isGroup` is true, `chat.from` is whoever asked, or null when WhatsApp hides their
  number, and `customer` is null. Everyone in the group reads what it makes of your answer.
  `handOver` takes the AI out of the whole group until a person gives it back.

## MCP servers

Many services come with an [MCP](https://modelcontextprotocol.io) server: a box of tools, each
with a description for an AI. Enter its address, and a key if it wants one, and choose which of
them your AI may use, in chats and on calls.

- **What only looks up or adds is on from the start.** What changes or deletes is off, and so is
  what does not say: a customer may talk the AI into it. The server says which is which, so
  switch on only what you would let any customer do.
- **The key** is sent as `Authorization: Bearer …` and kept encrypted. Signing in to a server with an
  account is not possible yet.
- **Tell it who is writing** sends who it is, as the platform says, in `_meta` of each call:
  `io.github.zeative.palaloe/customer`, `/chat` and `/isTest`, in the shapes above. What the AI
  passes as arguments is only what someone typed.
- **In groups too** is off, as everyone there reads the answer.
- Up to 10 servers, with 40 tools on at each. Fewer is better: the model reads all of them before
  every answer. What a server has is looked up again twice a day, and a new tool starts out off.
- A server whose tools your model cannot read is switched off, and its line says why.
- It takes servers over "Streamable HTTP", of the versions with and without a session. One that runs
  as a program on a computer needs a bridge.

## A check on every reply

For whoever may not promise a profit, name a dose, or quote a price that is not final. Every
answer the AI writes goes to your service first:

```json
{
  "id": "req_01KD…",
  "type": "reply",
  "at": "2026-12-28T07:00:00.000Z",
  "reply": "You will surely make 10% a month!",
  "question": "Is it a good investment?",
  "agent": "Maya",
  "basedOn": [{ "type": "faq", "name": "What does it cost?" }],
  "files": [{ "name": "INV-2041.pdf", "type": "application/pdf" }],
  "history": [{ "from": "customer", "text": "Is it a good investment?", "at": "…" }],
  "customer": { "…": "as above" },
  "chat": { "…": "as above" },
  "isTest": false
}
```

Answer within 8 seconds with one of these:

| Answer | What happens |
|---|---|
| `{ "send": true }` | It goes out as it is |
| `{ "send": true, "reply": "Nobody can promise a return." }` | This goes out instead |
| `{ "send": false, "reason": "Promises a profit" }` | It does not, and a person takes the chat and reads why |

When there is no answer, or one that is none of these, a person takes the chat. You can choose
to have it sent anyway. In a group nobody takes over: what may not go out is left unsaid.

Not checked: what a person writes or sends, a draft, the fixed texts of an agent and of
automations, and what the AI **says on a call**, which is spoken as it is thought of. Leave AI
calls off where every word has to be looked at.

## Webhooks

| Event | When |
|---|---|
| `contact.created`, `contact.updated`, `contact.deleted` | `changed` says what: `["tags", "stage"]` |
| `message.received`, `message.sent`, `message.failed` | Customers' messages, and ours |
| `chat.updated` | Another one answers there: the AI, the team, someone on it, or it ended |
| `call.ended` | With what was said, when the AI was on it |
| `deal.created`, `deal.updated`, `deal.won`, `deal.lost`, `deal.deleted` | A deal that is won is not told as changed as well |
| `task.created`, `task.done` | |

```json
{
  "id": "evt_01KD…",
  "type": "deal.won",
  "at": "2026-12-28T07:00:00.000Z",
  "by": { "type": "team", "name": "budi@shop.com" },
  "data": { "deal": { "…": "" }, "contact": { "…": "" } }
}
```

What is in `data` has the same shape as in [the API](api.md). `by.type` is `customer`, `team`,
`ai`, `automation` or `api`; the last one is how you know your own changes, and do not answer
them with another change.

- **Answer with 2xx within 10 seconds**, and do the work after that.
- **One that does not arrive is sent again**: after 10 seconds, a minute, 5 and 30 minutes, 2, 6,
  12 and 24 hours. Then it is given up. The webhook's page has the last ones, with what was
  sent and what came back, and sends any of them again.
- **The same one may come twice**, and not always in order. `id` stays the same, and `at` says
  when it happened.
- **`410 Gone`** turns the webhook off.
- The last week is kept. The sample shop's events are not sent, and neither are messages older
  than a day, such as those of a mailbox that was just connected.
