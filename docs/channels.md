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
| Also | groups, polls, editing and deleting what you sent | reply buttons |
| Answering | any time | within 24 hours of the customer's last message |
| [Campaigns and templates](#campaigns-from-a-number-by-qr-code) | yes, slowly, and at your own risk | yes, once Meta approved the template |
| Official | no: WhatsApp can block the number | yes |

The other channels, and WhatsApp through Meta, ask for the keys of an app of your own
there. Each field links to the very page its value is on. What you paste is checked
with the platform, stored encrypted, and works at once: nothing restarts.

The platforms deliver messages to this server, so it needs a public HTTPS address
first: see [The address](self-hosting.md#the-address). Below,
`https://inbox.example.com` stands for it. A QR code, a mailbox, Discord and Threads go
without.

### Trying it on your own computer

A tunnel gives it a public address for as long as it runs, for example with
[cloudflared](https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/):

```sh
cloudflared tunnel --url http://localhost
```

Open the `https://` address it prints and sign in: from then on that is where platforms
deliver. The next tunnel has another address, so open that one the same way. WhatsApp,
Instagram and Facebook are told by themselves; the marketplaces, and Instagram in an
[older app](#instagram), have to be given it again (Settings, Domain lists them).

## WhatsApp by QR code

The way WhatsApp Web works: scan the code with the phone the number is on, under
Linked devices, or type a code there instead. Messages sent and read on the phone show
up here too. So do its groups, which can be switched off for each number. Status updates
are left out.

**The AI in groups** is off until you switch on "Groups" for that number, under AI,
Chats, where you also choose which. It answers whoever tags the number, replies to what
the AI wrote or starts with [a word you chose](bot.md#whom-it-answers), and quotes
them; the rest is people talking to each other. It tells nobody's orders there and hands
nothing over: where it has no answer it says so, or nothing. Your team can write in
between. "Take over" keeps it out of that one group, and the switch in the chat lets it
back in.

- **It is not Meta's official way.** WhatsApp blocks numbers that write to many people
  who never wrote to them. Answering customers is what it is for.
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

### Campaigns from a number by QR code

A template for such a number is ready as soon as it is saved: nobody reviews it. It goes out as an
ordinary message, with the title in bold, the footer in italics and the picture, video or document
above it. There are no buttons.

WhatsApp can block a number for this, so Palaloe is careful with it:

- **Only people who wrote to that number before,** unless you switch that off. The page then says how
  many never did.
- **Slowly:** one every 6 seconds to people who wrote before, every 20 to others. 500 people take
  about 50 minutes, or about 3 hours.
- **It pauses by itself** when WhatsApp complains about the number, keeps it from starting new chats,
  or five messages in a row do not go out. The campaign says why.

Sending to thousands of people who do not know you is what the way through Meta is for.

## WhatsApp through Meta

Through Meta's WhatsApp Cloud API, with a number that is not in use on the
WhatsApp app.

| Asked for | Where it is |
|---|---|
| App ID | [Your apps](https://developers.facebook.com/apps/). None yet? [Create one](https://developers.facebook.com/apps/create/), "Connect with customers through WhatsApp" |
| App secret | The app, App settings, Basic |
| Messaging account ID | The app, WhatsApp, API Setup. It used to be called WhatsApp Business Account ID |
| Access token | [Business settings](https://business.facebook.com/latest/settings), System users: add an Employee, assign it the app, the WhatsApp account and the Messaging account (an Admin opens every account of the business), and generate a token with `whatsapp_business_messaging` and `whatsapp_business_management` |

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

Calls are billed by the minute, and cost a good deal more than a chat.

### Its voice

AI, "Calls", Voice has the voices of everyone you connected. Listen to one
before you choose it.

| | Hears and speaks | Thinks |
|---|---|---|
| **ElevenLabs, Cartesia, Deepgram, Inworld** | they do, also in a voice you made there | the model that answers your chats, Claude for one |
| **OpenAI, Gemini** | one model of theirs does all of it | |

With "Automatic" the first of these that is connected speaks. A voice that grew up in your
language sounds best in it; the list has those on top, and says what each was recorded for.
Take one made for conversation: one from an advert sounds like an advert on the phone, too.

ElevenLabs' v4 models act out what they say, at a pace of their own, so they have no "Speed" and
no "Style". They stay on the line for the whole call, which is what makes one sentence carry on
from the last.

### How long they wait

Under the voice is "Conversation". **Time an answer** asks your AI something out loud, as a
customer would, and says how long it took to hear, to think and to speak. Change one thing and
press it again:

| | What it does to the wait |
|---|---|
| **Answers with** | The most. A small, quick model is the one for calls; chats keep theirs |
| **Thinks before it speaks** | "No" is the quickest. A model that cannot do without thinks as little as it can |
| **Waits when they pause** | How long it is quiet before it answers. "Short" interrupts people who think out loud |
| **Can be interrupted** | "Normal" takes some words that mean something, or one like "stop" or "tunggu". An "iya", a cough, a radio and its own voice from their speaker do not stop it. After a single word it finishes its sentence and answers. Gemini goes by the sound alone |
| **Starts before they finish** | It thinks when they seem done and speaks once they are. An answer in vain costs its tokens. ElevenLabs, Cartesia and Deepgram |
| **Speaks with**, **Hears with** | The ones marked "Fast" are made for this. Who hears need not be who speaks |
| **First words** | Written by you, they are said at once, with no model in between |

While something takes long it says "hmm" and then that it takes a moment. When nobody says
anything for eight seconds it asks whether they are still there, and hangs up with a goodbye when
nothing comes after that. Someone who asked it to wait gets longer.

What a shop wrote down in documents and FAQs is known by heart on a call, up to about
fifteen pages. Beyond that the AI looks things up while they wait, which takes another second.

**Language** on "Automatic" goes by the agent and by where the number is from. When everyone
who calls speaks the same one, choose it: an ear that need not guess hears better.

### Voice messages

"Show as text" under a customer's voice message writes out what they say. In a chat the AI
answers it does so by itself, and answers what was said. ElevenLabs, Deepgram, Inworld,
OpenAI, Groq, Mistral and Gemini can.

### What carries it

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

- **Each customer is one chat.** An answer goes out under the mail it answers. Another subject
  starts a new thread. Whoever was in Cc stays there when your mailbox confirmed who wrote, and
  the composer shows them before you send. The AI answers the customer alone.
- **A form on your website** writes as itself and asks to answer whoever filled it in. It lands
  in that customer's chat with "Sent by" under it, for a person: anyone can fill in somebody
  else's address.
- **"Sender not confirmed"** is under a mail your mailbox could not tie to the address it comes
  from. Those are for a person too, and the AI goes by nothing in them.
- **What you answer elsewhere,** in Gmail itself say, shows up here within minutes, and what
  you answer here is in the mailbox's folder of sent mail.
- **Newsletters and notifications** are left out, unless you switch them on for the mailbox.
  The AI never answers them.
- **Outlook, Hotmail and Microsoft 365** let no app in with a password any more. Forward the
  address to another mailbox, and connect that one.

### Not landing in spam

### Without a mailbox: Resend or Mailtrap

If your domain is at [Resend](https://resend.com) or [Mailtrap](https://mailtrap.io),
there is no password to give: pick it instead of Gmail, and paste a key. Answers go out
through it, and what customers write comes in through it as well.

| | Key | For mail to come in |
|---|---|---|
| Resend | With full access: one that can only send cannot read | One MX record at your domain, which the page shows. Palaloe switches receiving on |
| Mailtrap | A token with admin access to the account | The same, once "Inbound domain receiving" is on there. Without it you get an address to forward yours to |

When the domain's mail already goes somewhere, to Google say, leave its MX records alone.
Use a subdomain, such as `hello@support.example.com`, or have that mailbox forward to an
address at the service.

New mail is asked for every twenty seconds, so this works on your own computer too.

### Not landing in spam

Answers are sent by the mailbox's own server, the one your mail program uses. They are as
trusted as any other mail from that address. For an address at your own domain, the page
of the mailbox reads what the domain says and shows what to add:

| Record | Says |
|---|---|
| SPF | which servers may send for the domain |
| DKIM | that a mail was signed by it. Switched on at your mail provider |
| DMARC | what others should do with mail that fails both |

If mail still lands in spam, or your provider allows only a few a day, use Resend or
Mailtrap for the address, as above.

## Instagram

For a professional account. Add Instagram to an app at Meta, open "API setup with
Unified login", then "Create new configuration" and "Use this configuration". The
permissions for ads that come with it can be taken out: Palaloe needs
`instagram_basic` and `instagram_manage_messages`, and `instagram_manage_comments` for
[comments](#comments).

| Asked for | Where it is |
|---|---|
| App ID, App secret | As for WhatsApp; it can be the same app |
| Access token | "Generate access tokens" on that page: Add account, accept the invitation on Instagram's website (Settings, Website permissions, Apps and websites, Tester invites), then Generate token |

Palaloe sets the webhook itself, unless the app already sends Instagram's messages
somewhere else. When Meta refuses, it shows the callback URL and the verify token to paste
under "Configure webhooks".

The token lasts as long as the configuration says, which is for ever unless you choose
otherwise.

**An older app** may have "API setup with Instagram login" instead, which Meta no longer
gives to new ones. It goes on working. Its token begins with `IG`: Palaloe sees that, and
asks for the Instagram app secret at the top of that page as well. There the webhook is
only yours to set, under "Configure webhooks". Such a token lasts 60 days; Palaloe renews
it a month ahead, and Connections says so if Meta ever refuses.

The 24-hour rule applies here too, without templates.

Comments can be [answered with a message](#comments): Instagram allows one for each,
within a week of it, and no second one until they write back. The token needs
`instagram_manage_comments` (`instagram_business_manage_comments` with Instagram login);
one without it says so on the page.

## Facebook

What people write to your Page in Messenger, and the comments under its posts.

1. Make an app at Meta with "Engage with customers on Messenger from Meta", or add that to the
   one you have under **Use cases**.
2. In that use case open **API Setup**. Under "Generate access tokens" connect your Page, then
   press **Generate**.
3. Paste the app's ID, its secret and that token under "Add a channel", Facebook.

Palaloe sets the webhook itself, unless the app already sends a Page's messages somewhere else, and
has your Page send its messages to the app. The token is the Page's own, which does not run out. One of
yourself or of a system user works as well: with several Pages behind it, it asks which.

- **Customers only get through once Meta has reviewed the app.** Until `pages_messaging` has
  *Advanced Access*, Meta delivers nothing but what people with a role in your app write. Try it
  with your own account first, then ask for the review in the app's dashboard. The app has to be
  published too.
- **24 hours,** as on Instagram: you can answer that long after their last message.
- **Names and pictures** are only told to an app with "Business Asset User Profile Access". Without
  it someone is a "Facebook user", unless they commented, which says their name.
- **Comments** can be [answered with a message](#comments), one for each, within a week, and under the
  comment. The token needs `pages_read_engagement` and `pages_manage_engagement` for that.
- What you answer in Messenger itself or in Meta Business Suite is in the chat here as well.

## Threads

What people reply under your posts, and where they mention you. Threads has no private messages for
apps, so **everything here is public, your answers too.** It needs no public address.

1. Make an app at Meta with "Access the Threads API", or add that to the one you have.
2. In that use case, under **Permissions**, add `threads_read_replies`, `threads_manage_replies` and
   `threads_content_publish`. Add `threads_manage_mentions` for mentions, and `threads_delete` to take
   back what you said.
3. Under **App roles**, add your profile as a **Threads Tester**, and say yes in Threads: Settings,
   Account, Website permissions.
4. Back in the use case, under **Settings**, "User token generator" makes the token. Paste it under
   "Add a channel", Threads.

- **Each person is one chat.** Over their reply stands what it answers, and "Open in Threads" in its menu
  leads there. Your answer goes under the message you picked, or else under their last one.
- **It is asked for once a minute.** Your ten newest posts with replies every time, older ones every
  quarter of an hour. Replies from the three days before you connected are there to read, without a sound.
- **What people say to each other** under your post is there too. It counts as read, and the AI stays out
  of it.
- **The AI answers in public** when it is on for the profile. It is told so, never looks up orders there,
  and uses only [your tools](custom-logic.md) that are allowed in groups.
- **Automations** answer what someone wrote to you. One about a stage, a deal or a tag writes nothing on
  Threads, and nobody can be told of something there.
- **Mentions** by anyone but testers of your app only come once Meta has reviewed
  `threads_manage_mentions`. Replies under your own posts do not wait for that.
- **500 characters,** a picture or a video, and no reactions. Someone with a private profile cannot be
  seen.
- The token lasts 60 days; Palaloe renews it a month ahead.

## TikTok

The messages to a TikTok Business Account, and the comments under its videos. TikTok Shop's
buyer chat is [another thing](#shopee-and-tiktok-shop), with an app of its own.

1. On [TikTok for Business](https://business-api.tiktok.com/portal/apps), make an app with
   *TikTok Accounts* and *Business Messaging*. TikTok reviews the second one, which can
   take a while.
2. Paste its App ID and secret in Palaloe.
3. Give the app the redirect URL shown there:
   `https://inbox.example.com/accounts/connect/tiktok`.
4. Sign in with the account. Palaloe sets the webhook itself.

In the TikTok app, let everyone send the account messages, or each new one waits for your
yes there first.

TikTok has rules of its own, which nobody can get around:

- **Customers go first.** You can answer a first message ten times within 48 hours, and as
  often as you like once they write again. After 48 hours of silence, three times more.
- **A comment can be answered with a message** only when TikTok itself finds whoever left it
  eager to buy, within 48 hours, and by accounts in Indonesia, Vietnam and Thailand. A
  public reply under it always goes out.
- **A text or a picture,** never both in one message: Palaloe sends two.
- **Not in the EEA, Switzerland and the UK.** There TikTok lets no app near messages.

## Discord

A bot of yours. People write to it directly, or in the channels of a server it was added to,
and you and the AI answer from the inbox. It needs no public address: Palaloe holds the
connection open itself.

1. On Discord's [Developer Portal](https://discord.com/developers/applications), make an app. Its
   page **Bot** has **Reset Token**: paste that token under "Add a channel", Discord.
2. Press **Choose a server**, and pick yours. You need "Manage Server" there.
3. The channels it can see come in as well. **Channels of the server**, on the same page, switches
   them off, and then only direct messages do.

- **It has to be allowed to read.** That is **Message Content Intent**, on the same page. Palaloe
  switches it on by itself; an app in more than 100 servers has to ask Discord for it.
- **It looks the way Discord does.** Under the bot are its servers with their categories, channels,
  forums and threads, as far as the bot may see them, and its private chats beside them. Opening a
  channel fetches the last 50 messages of it. One the bot may not write in says so.
- **What the bot says by way of another program is in the chat too,** under the bot's own name: a
  report, an answer to a slash command, cards and buttons as they are. Nothing of it is counted as
  unread. When the AI here answers as well, people get two answers: leave it off for that bot.
- **Other programs** (GitHub, a webhook) are shown in the channels that have a chat here, marked
  "BOT". They call nobody, and the AI does not answer them.
- **Tagging.** "@" lists people, programs and roles, "#" channels, and ":" the server's own emojis.
  Only who was picked is told: a name that just stands in a text, or an "@everyone" a customer or the
  AI wrote, tells nobody. Roles and @everyone are offered where the bot may tag them.
- **Threads and posts.** "Start a thread" is in the menu of a message, "New post" on the page of a
  forum. A bot added before 0.18 may need "Create Public Threads" for it, in its role on Discord.
- **A channel is a chat with many people,** like a group: the AI only answers whoever tags it or
  replies to it, or begins with [a word of yours](bot.md#whom-it-answers), in the channels you
  choose. A thread or a post in a forum is a chat of its own. It starts out like the channel it is
  in when that one has a chat here, and like **New ones** when not.
- **Not for everyone on your team?** Close a server, a category or a channel to
  [a role](self-hosting.md#channels-for-a-role-or-for-one-person).
- **A private channel** is only seen once the bot was added to it.
- **Files up to 10 MB** go out, and what is larger as a link, which works for a day when the file is
  on this server. A message has 2000 characters at most; a longer answer of the AI goes out in several.
- **What came in while Palaloe was off** is fetched as it comes back, in the chats that were here
  already, up to 500 messages of each. The AI answers in a server only what is not older than
  fifteen minutes.
- Someone gets a direct message only after they wrote to the bot first.
- Palaloe has no slash commands of its own, and a button another program made is pressed on Discord:
  whoever wants something of the AI just asks.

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

## Automations

Things that go the same way every time: *when* something happens, *if* it is the right one,
*then* do this. Under Automations; the ones about comments are on a channel's own Comments
page as well.

| When | If (all of them, each can be turned around) | Then |
|---|---|---|
| A new comment, on Instagram, Facebook or TikTok | words, post, account, time, stage, tag | send a message, reply under it, move to a stage, add or remove tags |
| The first message, any message | words, account, time, stage, tag | send a message, move, tag, assign, hand over to the team or the AI |
| A missed call | account, time, stage, tag | the same |
| Someone on the team moves a contact, or gives them a tag | stage, tag, account | the same |
| A deal comes to a stage, is won or is lost | deal stage, stage, tag, account | the same |

Each of them can also [tell someone else](#telling-someone-else).

- **Several can fit.** All of them do their part, but only one writes: the one that says most
  about what happened. Where two disagree about a stage, that one wins.
- **It does not go on about it.** One that answers any message writes to the same person once
  in twelve hours. One that waits for certain words answers each time.
- **The AI stays out** of a message that was answered this way, and takes the next one.
- **They set off nothing else.** A stage an automation gives does not start another one.
- **`{name}`** in a message is their first name. There are [more](#variables).

### Comments

Someone writes "price?" under a post, and gets a message with the answer. It turns up in the
inbox over the comment it answers, and the team or the AI goes on from there.

### Telling someone else

"Tell someone" sends a message to a contact you choose, on a channel you choose: the owner when a
deal is won, the warehouse when a tag is given. What is filled in is of the customer or the deal it
is about, not of who gets it. They have to be a contact with a chat, or reachable first: on a number
linked by its QR code, or by email. Through Meta and on Instagram it only arrives within 24 hours of
their last message, so the QR code or email is the better way here.

### Variables

In snippets and in what automations send. Press "Variable" under the message:

| | |
|---|---|
| The customer | `{name}` (the first), `{full_name}`, `{phone}`, `{email}`, `{username}`, `{company}`, `{stage}`, `{owner}` |
| The deal | `{deal}`, `{deal_amount}`, `{deal_stage}` |
| Right now | `{greeting}`, `{date}`, `{day}`, `{time}` |
| Us | `{me}`, `{shop}`, `{account}` |
| Your own | Your fields of contacts and deals by their name, and words of your own: Snippets, Variables |

- `{name|there}` says "there" when nobody knows the name. Without it, the gap closes by itself.
- In Indonesian they are `{nama}`, `{nama lengkap}`, `{salam}`, `{tanggal}` and so on. Both work.
- Anything else in braces, like `{total}`, is for whoever uses the snippet to fill in: it is marked
  right away, and Tab goes to the next.
- Under a comment, for everyone to read, nothing of a customer is filled in but their name.

## Stages and tags

Where a contact is on the way to buying, and whatever else you want to find them by. Both are
your own, under Settings: name them, colour them, drag the stages in order. A new contact
starts at the first. A tag that is renamed is renamed everywhere, and given the name of
another it becomes one with it.

## On the server instead

For an install set up by a script, every key can be a variable of the API: see
[`apps/api/.env.example`](../apps/api/.env.example). Keys pasted in the app win over
them, a whole service at a time. Meta's webhook then has to be set by hand, and an
Instagram token replaced before its 60 days are over. Facebook, Threads, Discord and
mailboxes are connected in the app alone.
