# Connecting channels

Every channel is connected in the app, by the owner: "Add a channel" under
Settings, Connections, or the "+" in the side bar. As many accounts as you like, of
each: an account that has a neighbour on its platform gets a small coloured label,
which you can change by pressing it.

WhatsApp can be connected in two ways:

| | [Scan a QR code](#whatsapp-by-qr-code) | [Through Meta](#whatsapp-through-meta) |
|---|---|---|
| Takes | a minute, and your phone | an app at Meta, an hour or so |
| Chats, files, reactions, the AI | yes | yes |
| Contacts, places, voice messages | yes | yes |
| [Calls](#calls), by you or the AI | yes, experimental | yes |
| Also | groups, polls, editing and deleting what you sent | reply buttons, campaigns |
| Answering | any time | within 24 hours of the customer's last message |
| Campaigns and templates | no | yes |
| Official | no: WhatsApp can block the number | yes |

The other channels, and WhatsApp through Meta, ask for the keys of an app of your own
there. Each field links to the very page its value is on. What you paste is checked
with the platform, stored encrypted, and works at once: nothing restarts.

The platforms deliver messages to this server, so it needs a public HTTPS address
first: see [The address](self-hosting.md#the-address). Below,
`https://inbox.example.com` stands for it.

### Trying it on your own computer

A tunnel gives it a public address for as long as it runs, for example with
[cloudflared](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/):

```sh
cloudflared tunnel --url http://localhost
```

Open the `https://` address it prints and sign in: from then on that is where platforms
deliver. The next tunnel has another address, so open that one the same way. WhatsApp
is told by itself; Instagram and the marketplaces have to be given it again (Settings,
Domain lists them).

## WhatsApp by QR code

The way WhatsApp Web works: scan the code with the phone the number is on, under
Linked devices, or type a code there instead. Messages sent and read on the phone show
up here too. So do its groups, which can be switched off for each number; the AI does not
answer in them. Status updates are left out.

- **It is not Meta's official way.** WhatsApp blocks numbers that write to many people
  who never wrote to them. Answering customers is what it is for; Palaloe sends no
  campaigns through it.
- **Open WhatsApp on the phone** at least every two weeks, or WhatsApp signs the linked
  devices out. Connections then says so: scan again, and the chats go on.
- **It needs no public address,** so it works on your own computer as it is.

Behind it runs [GOWA](https://github.com/aldinokemal/go-whatsapp-web-multidevice), a
small program next to the API that starts with the first number and stops with the
last. It keeps the sessions in the same database, in the schema `whatsapp_web`: whoever
can read that can use the number, so look after your backups. The Docker image builds it
from source, with [calls in it](../apps/api/engine/README.md). Without Docker,
`bun run whatsapp:install` once (or `bun run whatsapp:build`, for calls), and ffmpeg for
sending videos.

## WhatsApp through Meta

Through Meta's WhatsApp Cloud API, with a number that is not in use on the
WhatsApp app.

| Asked for | Where it is |
|---|---|
| App ID | [Your apps](https://developers.facebook.com/apps/). None yet? [Create one](https://developers.facebook.com/apps/create/), "Connect with customers through WhatsApp" |
| App secret | The app, App settings, Basic |
| Messaging account ID | The app, WhatsApp, API Setup. It used to be called WhatsApp Business Account ID |
| Access token | [Business settings](https://business.facebook.com/latest/settings), System users: add one, assign it the app and the WhatsApp account, and generate a token with `whatsapp_business_messaging` and `whatsapp_business_management` |

Palaloe does the rest:

- **The number.** With several in the account, it asks which one. The next one needs no
  keys pasted again: "On the same app as". One that was
  never used with the API is switched on, for which Meta wants a six-digit PIN:
  the one the number has, or a new one you make up and keep. Palaloe does not
  store it.
- **The webhook.** It is set to `https://inbox.example.com/crm/webhooks/meta` with
  the `messages` field. If the app already delivers to another address, that is
  left alone, and the page says where it goes and how to change it.

Send the number a message from your own phone: it shows up in the inbox within
a second or two. If it does not, publish the app: until then Meta may only
deliver its own test messages. Publishing asks for a privacy policy, which you
have once Appearance says who runs the install.

WhatsApp lets you reply freely for 24 hours after the customer's last message.
After that, only approved templates get through, so Palaloe closes the reply box
and points to campaigns.

## Calls

Customers can call a WhatsApp number that is connected, and you can call them from their
chat. Who picks up is set for each number, under Connections:

- **Nobody.** On a number linked by QR code the phone rings as always, and a missed call
  shows up in the chat.
- **Your team.** It rings for everyone who has the app open. The browser asks for the
  microphone, which takes an `https://` address.
- **The AI.** It answers after a few seconds, says that it is an AI, and looks things up in
  your knowledge base and your store. What is said is in the chat as text, live. Anyone on
  the team can take over in the middle of it. It can place a call too: tell it what about.

The AI speaks with OpenAI's or Gemini's voice models, on the key you connected. They are
billed by the minute, and cost a good deal more than a chat.

- **Through Meta,** WhatsApp wants a customer to agree before you call them. The phone
  button asks them, once a day at most; someone who called you has agreed for a week.
  Palaloe turns calls on for the number and adds the `calls` field to the webhook itself.
- **By QR code** it is experimental, and not WhatsApp's official way: a number can be
  blocked for calling people who do not know it. One call at a time, by voice. Try it with a
  number you can miss.
- **The server** has to be able to send UDP out. Nothing has to be opened for it to come in.

## Email

A mailbox of your own: customers write to it, and you and the AI answer from the inbox.
"Add a channel", Email, then the address and its password. Gmail, Yahoo, iCloud, Zoho and
Fastmail want an app password, which each field links to. The servers are found by the
address; when they are not, it asks.

- **Each customer is one chat.** An answer goes out under the mail it answers, to the same
  people. Another subject starts a new thread.
- **What you answer elsewhere,** in Gmail itself say, shows up here within minutes, and what
  you answer here is in the mailbox's folder of sent mail.
- **Newsletters and notifications** are left out, unless you switch them on for the mailbox.
  The AI never answers them.
- **Outlook, Hotmail and Microsoft 365** let no app in with a password any more. Forward the
  address to another mailbox, and connect that one.

### Not landing in spam

Answers are sent by the mailbox's own server, the one your mail program uses. They are as
trusted as any other mail from that address. For an address at your own domain, the page
of the mailbox reads what the domain says and shows what to add:

| Record | Says |
|---|---|
| SPF | which servers may send for the domain |
| DKIM | that a mail was signed by it. Switched on at your mail provider |
| DMARC | what others should do with mail that fails both |

If mail still lands in spam, or your provider allows only a few a day, let another service
carry the answers: Resend, Mailtrap, Brevo or any SMTP server, under "Answers go out
through". Verify your domain there first. Reading stays with the mailbox.

## Instagram

Through the Instagram API with Instagram Login, for a professional account. Add
Instagram to an app at Meta, then "API setup with Instagram login".

| Asked for | Where it is |
|---|---|
| App ID, App secret | As for WhatsApp; it can be the same app |
| Instagram app secret | The app, Instagram, API setup, at the top |
| Access token | On the same page: add the account, then Generate token |

Meta lets nobody but you set this webhook: under "Configure webhooks" on that
same page, paste the callback URL and the verify token Palaloe shows. The step
ticks itself off once Meta has come by.

Instagram's tokens last 60 days. Palaloe renews yours a month ahead, and
Connections says so if Meta ever refuses. The 24-hour rule applies here too,
without templates.

### Answering comments

Under Instagram, Comments: someone writes "price?" under a post, and gets a message with
the answer, and a reply under the comment if you like. For one post or all of them, for
certain words or any. It turns up in the inbox over the comment it answers, and the team
or the AI goes on from there.

Instagram allows one message for each comment, within a week of it, and no second one until
they write back. The token needs `instagram_business_manage_comments` ticked when it is
generated; an older one may lack it, which the page says.

## Shopee and TikTok Shop

Both need an app of your own there first, and then a seller who signs in for each
shop. "Add a channel" has the redirect and webhook URLs to give the app, and the
sign-in.

| | Shopee | TikTok Shop |
|---|---|---|
| Where | [open.shopee.com](https://open.shopee.com), a "Seller In House System" app with the Chat API approved | [partner.tiktokshop.com](https://partner.tiktokshop.com), an app with the customer service scope |
| Asked for | Partner ID and key | Service ID, app key and app secret |
| Redirect URL | `https://inbox.example.com/accounts/connect/shopee` | `https://inbox.example.com/accounts/connect/tiktok-shop` |
| Webhook | `https://inbox.example.com/crm/webhooks/shopee` | `https://inbox.example.com/crm/webhooks/tiktok-shop` |
| Replies from Palaloe | not yet | yes |
| Answers by the AI | never: Shopee's terms forbid it | yes, labelled as automatic |

TikTok Shop cannot say whether its keys are right until a seller signs in.

## On the server instead

For an install set up by a script, every key can be a variable of the API: see
[`apps/api/.env.example`](../apps/api/.env.example). Keys pasted in the app win over
them, a whole service at a time. Meta's webhook then has to be set by hand, and an
Instagram token replaced before its 60 days are over.
