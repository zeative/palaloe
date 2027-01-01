# The API

For a company's own systems: to keep contacts in step, turn orders into deals, write to a
customer. The other way around, Palaloe [tells you what happens](custom-logic.md#webhooks).

Make a key under **Settings, API**. It has a level for contacts, deals, tasks and the inbox,
and is shown once. It never does more than whoever made it may, and is over once they are off the
team, so make those of a system that has to go on with an account that stays.

```sh
curl https://inbox.example.com/v1/me -H "Authorization: Bearer plk_…"
```

Every path, field and answer is in the OpenAPI file at `/v1/openapi.json` of your install. Give
it to Postman, Insomnia or a generator, and you have a client.

A key also opens the [MCP server](mcp.md) at `/mcp`, for an AI app that cannot sign in.

- **Names, not IDs.** A stage, a field or a company goes by what the shop calls it, whatever the
  case; someone on the team by their email. `GET /v1/options` has all of them.
- **Your own ID.** Give contacts and deals an `externalId`, and never store one of ours.
- **Left out stays, `null` empties.**
- What a key changes is in the contact's line of time under the key's name, and sets off
  automations and webhooks like anything else.

## Contacts

```sh
curl https://inbox.example.com/v1/contacts \
  -H "Authorization: Bearer plk_…" -H "Content-Type: application/json" \
  -d '{
    "externalId": "A-102",
    "phone": "0812-3456-7890",
    "name": "Sari",
    "stage": "Customer",
    "addTags": ["batch-12"],
    "fields": { "Member until": "2027-03-01" }
  }'
```

`POST /v1/contacts` saves: whoever has this `externalId` is changed, or else whoever has this
phone, Instagram or email, and someone new is added (`201`). So sending the same thing twice is
fine, and so is a customer who wrote to you before your system knew them.

`addTags` and `removeTags` leave the other tags alone; `tags` replaces all of them. A tag is
also how a campaign reaches a group: tag a class, then send to that tag.

`POST /v1/contacts/batch` takes up to 200 as `{ "contacts": [ … ] }` and answers each with its
`id` or its `error`, in the order they came.

## Deals

```sh
curl https://inbox.example.com/v1/deals \
  -H "Authorization: Bearer plk_…" -H "Content-Type: application/json" \
  -d '{
    "externalId": "INV-2041",
    "name": "Linen shirt",
    "amount": 289000,
    "contact": { "phone": "6281234567890" },
    "stage": "Offer sent"
  }'
```

Sent again with `"status": "won"` it is the same deal, and won. From 0.7.1 on the `externalId`
and what is new are enough: `{ "externalId": "INV-2041", "status": "won" }`. `contact` is anyone
who is here already, by one of `id`, `externalId`, `phone`, `email`, `instagram` or `discord`.

## Messages

```sh
curl https://inbox.example.com/v1/messages \
  -H "Authorization: Bearer plk_…" -H "Content-Type: application/json" \
  -H "Idempotency-Key: shipped-INV-2041" \
  -d '{
    "to": { "phone": "6281234567890" },
    "template": { "name": "order_shipped", "variables": { "order": "INV-2041" } }
  }'
```

`text` instead of `template` goes where the platform allows it: on WhatsApp through Meta and on
Instagram for 24 hours after the customer last wrote, and any time by email or on a number
linked by its QR code. A template reaches anyone; Meta has to have approved it, except on a number
linked by its QR code. `to` someone never goes out on Threads, where everyone would read it; a
`chatId` of a chat there does.

What is sent shows in the chat as "Automation", and leaves whoever is answering there in
charge. `GET /v1/chats/{id}/messages` reads a chat, the newest first, and
`GET /v1/messages/{id}/file` gets a photo or a file. `PATCH /v1/chats/{id}` with
`{ "status": "ai" }`, `"team"` or `"ended"` says who answers.

## Lists

`{ "entries": [ … ], "next": "01KD…" }`. Give `next` as `after` for the page that follows; `null`
says that was all. They come in the order things were made, so what is new is at the end.
`updatedSince` on contacts and deals finds what changed; someone who wrote counts as changed.

## When it says no

`{ "error": "There is no stage \"Gold\". There is: New lead, Customer", "fields": [ … ] }`

| | |
|---|---|
| `400` | Something in the request does not fit; `fields` says where |
| `401`, `403` | There is no such key, or it may not do this |
| `404` | It is not here |
| `409` | Someone else has that already, or the same request is still being done |
| `422` | It fits, and still cannot be done; `error` says why |
| `429` | More than 300 requests in a minute: wait as many seconds as `Retry-After` says |

**An answer that got lost.** Send a `POST` with an `Idempotency-Key` of your own, a different one
for each thing to do. Sent again within a day, it is answered the same and done once.

Within `v1` things are added, and nothing is renamed or taken away. Do not mind a field you do
not know.
