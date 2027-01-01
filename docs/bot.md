# The AI as a bot

In a community group, or for a product of your own, the AI is less a shop assistant and more a
bot: it is called, looks something up, sends a file, and forgets it all when it is told to. None
of that needs a program of your own.

| | Where |
|---|---|
| [Whom it answers](#whom-it-answers) | AI, Chats: the button beside each account |
| [What it can do](#what-it-can-do) | AI, Tools |
| [What it reads](#what-it-reads) | AI, Documents |
| [What it remembers](#what-it-remembers) | AI, Chats, Replies |
| [Limits](#limits) | AI, Chats, Replies at most |

## Whom it answers

**Private chats** are for everyone, or for **your team**: then the AI only takes the chats of
the people listed under **Your team**, and all others land with you as if it were off. You can
still give it any chat by hand.

**In groups**, on a number linked by its QR code, and **in the channels of a
[Discord](channels.md#discord) server**, it answers whoever tags it or replies to what it wrote.
Add a word it is **also called by**, and `ko ada promo?` is a question to it as well. The word has
to come first, so "kopi" does not wake up "ko".

Switch each group or channel on or off, and **New ones** for those it is added to later. One
stays the way you left it when the AI is turned off for the account and on again.

**Your team** takes numbers, email addresses, and usernames on Instagram, TikTok, Discord or Threads: each for the
place it is on, as the same name elsewhere may be anybody's. Someone is on it by what the platform
itself says of them, never by what they write. An email counts once your
mailbox has confirmed who sent it.

**Only about your shop**, on the agent's page, is on. Off, it helps with other things too.

## What it can do

Connect an [MCP server](custom-logic.md#mcp-servers) or a [tool of your own](custom-logic.md#tools-for-the-ai).

**Files in an answer can go out as files.** When a tool answers with the address of an
invoice, a photo or a video, the AI can send it: "ambilin video ini dong", and the video is in the
chat. Palaloe finds them by itself:

- in JSON, an address that ends like a file (`.pdf`, `.jpg`, `.mp4`), or whose name says so:
  `download`, `video.hd`, `invoice.url`
- in plain text, one that ends like a file
- pictures and sounds an MCP server sends along

What it is, is decided by what is in it. JPG, PNG, MP4, MP3, M4A, OGG, PDF, Word, Excel, CSV and
text go out as files, as far as the channel takes them and up to WhatsApp's sizes (a photo 5 MB, a
video 16 MB, a document 25 MB; on Discord never more than 10 MB). Another picture or video, or a larger one, goes out as its link.

Each is looked at first. A program, an archive, or a document with macros goes out neither way, and
the AI says that it could not send it. The address has to be on the internet: nothing is fetched from
inside your network. A tool in there can be an MCP server, which hands the file over itself.

## What it reads

A document can be a **web address**: your documentation, your price list. It is read again every
hour, and only what changed there is learned anew. See
[pages on the web](knowledge.md#pages-on-the-web).

## What it remembers

**Remembers people** is off until you switch it on. Then it writes down what someone tells about
themselves that helps the next time: what to call them, their size, the language they code in. Not
what they ask or order, and no passwords, numbers of cards or documents, health or faith.

- It is on the contact's page, under **The AI remembers**, where you can take any of it out. Someone
  who only writes in a group has no page: **Forget**, beside the switch, clears it for everyone.
- "Lupain ya" works too. Forty things a person at most; the oldest go first.
- What was said in a private chat is not brought up in a group.
- It goes with the contact when you delete them.

**A word to start over**, such as `/rst`: whoever writes it starts afresh, and the AI knows nothing
of what was said before in that chat. Your team still reads all of it. Someone on your team can
write `/rst all` to do that in every chat at once. What it remembers of people stays.

## Limits

In a group each person has the limits of a customer, so one of them cannot use them up for the rest,
and the group as a whole has one as well; on Discord that is every channel and every thread. Past any
of them the AI says nothing there; in a private chat a person takes over. Your team has none, but for
the one to everyone: that is what your bill can be at most.
