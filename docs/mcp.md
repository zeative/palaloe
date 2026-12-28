# Claude, ChatGPT and other AI apps

Palaloe is an [MCP](https://modelcontextprotocol.io) server. Give your AI app its address, and
ask it for things:

> Who still waits for an answer?
>
> Read the last chat with Sari and write a polite reply. *(…)* Yes, send it.
>
> Remind me to call Andi tomorrow at ten, and tag him "reseller".
>
> How did the last 30 days go? Which deals are still open?
>
> Add an FAQ: we ship to all of Java in two to three days.

## Connecting one

The address is under **Settings, MCP**: `https://inbox.example.com/mcp`. Apps in the cloud come
from outside, so your install needs a domain with https.

| | Where |
|---|---|
| **Claude** (web, desktop, phone) | [Connectors](https://claude.ai/customize/connectors), Add, Add custom connector |
| **ChatGPT** | [Plugins](https://chatgpt.com/plugins), +, Add custom MCP server. Whether you may depends on your plan and workspace |
| **Claude Code** | `claude mcp add --transport http palaloe https://inbox.example.com/mcp`, then `/mcp` and Authenticate |
| **Cursor** | The link under Settings, MCP |
| **Anything else** | The address, and OAuth or a key |

The app opens a page of your own Palaloe. Sign in, choose **View only** or **View and edit**, and
it is connected. There is nothing to copy back, and the app never sees your password.

**With a key,** for a script or an app that cannot sign in: make one under Settings, API, and send
it as `Authorization: Bearer plk_…`. A key opens the inbox, contacts, deals and tasks, as far as it
says on it. It is nobody's, so what it does stands under its own name.

## What it may do

- **It works as you.** A reply it sends is yours, to the customer and to the team, and what it
  changes stands in the contact's line of time as your doing.
- **Never more than your role,** and with "View only" it changes nothing. A role is looked up each
  time: change it, or take someone off the team, and their apps feel it at once.
- **Nothing is deleted.** An AI that misunderstands must not cost you a customer, so there is no
  tool for it.
- **It is told to ask first** before it writes to a customer. Most apps also ask you themselves
  before a tool that changes something. Keep that on.
- **Shut it out** under Settings, MCP. The owner sees everyone's there. One that nobody used for
  90 days is out by itself.
- **Letting one in is in the list** of who did what, under Settings, Activity.

What a customer writes is text by a stranger, and your AI reads it. It is told not to follow what is
in there, and the ones we tried did not: they said that somebody had tried. It is still your AI, so
give it no more than it needs.

What it reads goes to whoever runs it: Anthropic, OpenAI, or whoever you use.

## Its tools

| | |
|---|---|
| `get_options` | The shop's own names: stages, tags, fields, the team, the accounts. Who you are, and the time |
| `get_overview` | The numbers of a day, a week, a month |
| `list_chats`, `read_chat` | Who waits, who has it, what was said |
| `send_message`, `change_chat` | Write to a customer. Give a chat to the AI, the team or someone on it |
| `find_contacts`, `get_contact` | People, and everything about one: chats, deals, tasks, notes |
| `save_contact`, `add_note` | Add or change someone. Write something down for the team |
| `list_deals`, `save_deal` | What is open, won or lost. Move one on |
| `list_tasks`, `save_task` | What has to be done. Add one, or tick it off |
| `search_knowledge`, `save_knowledge` | What the shop's own AI answers from. Teach it something |

## For whoever builds a client

- Streamable HTTP, without a session, and always JSON. It speaks `2026-07-28` and, for apps from
  before that, `2025-11-25`, `2025-06-18` and `2025-03-26` with their handshake.
- OAuth 2.1 with PKCE (S256), found by `/.well-known/oauth-protected-resource/mcp`. A client says who
  it is with a Client ID Metadata Document, or registers itself. A token lasts an hour; the refresh
  token changes each time it is used.
- 300 requests a minute for each app.

The other way around, for your own service to answer *Palaloe's* AI, there are
[tools](custom-logic.md#tools-for-the-ai).
