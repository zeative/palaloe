# Changelog

What changed for whoever runs or uses Palaloe. The app shows it under Settings, Updates.

## 0.22.0 - 2027-01-02

**A side bar that stays short, however many accounts you have.**

### Changed

- **One logo for each platform.** Three WhatsApp numbers are one logo now, with a 3 in its corner. Hold the
  mouse over it for the list, with what waits in each; press it for the one you had open last. On a tablet,
  tap it.
- **Settings and your picture are always there.** In a low window the icons move closer together first. What
  still does not fit scrolls between them and the logo.
- **Notifications, Get started and the source code** are in the menu on your picture.

### Fixed

- **Discord:** with something unread far down the list of channels, the whole page could be scrolled and left
  an empty strip at the bottom of the window.

## 0.21.1 - 2027-01-02

**Long names stay inside their dialog.**

### Fixed

- **Import contacts:** with long names or many tags in the file, the preview and the Import button ran out of
  the dialog. They stay inside now, in every dialog.
- A name or an address that is one very long word goes on to the next line when a dialog asks to delete it.

## 0.21.0 - 2027-01-02

**Choose which chats a role may open, on every channel.**

### New

- **Chats of a role.** Under Settings, Roles, unfold a WhatsApp number, an Instagram account, a mailbox or
  any other channel, and switch off the chats that are not for them. On a number linked by its QR code you can
  also switch off all groups, or all private chats. Whoever has that role sees nothing of it: not in the
  inbox, the search, the contacts, the numbers or the live updates, and it does not ring for them either.

### Changed

- **Channels are chosen for a role only,** no longer for one person under Settings, Team. For someone who
  needs others, duplicate their role and give them the copy.

### Good to know

- Everyone keeps the channels they had. Where people with the same role had different ones, the update
  makes a copy of that role for them, named after its channels: "Agent: Shop".
- A chat with someone new is open until you close it, unless all groups or all private chats are closed.

## 0.20.0 - 2027-01-01

**Choose what of Discord a role may open.**

### New

- **Channels of a role.** Under Settings, Roles, choose which accounts everyone with it works in. For one
  person you still choose under Settings, Team, out of those of their role.
- **Parts of a Discord server.** Unfold the bot there and switch off a server, a category, a single
  channel or its private chats. Whoever has that role sees nothing of it: not in the inbox, the
  search, the numbers or the live updates, and an AI app they let in does not either.

### Good to know

- Nothing changes until you close something. What is new on Discord is open, unless it is made in a
  category or a server that is closed.
- After the update the chats that are here already are sorted into their channels, as soon as the bot is
  connected again.

## 0.19.0 - 2027-01-01

**Two more channels: Facebook and Threads.**

### New

- **Facebook.** What people write to your Page in Messenger is in the inbox, with pictures, reactions,
  quotes and what they change afterwards. What you answer in Messenger itself is there as well.
- **Comments on your Page** set off automations, like those on Instagram: answer with a message, or under
  the comment.
- **Threads.** Replies to your posts and posts that mention you, one chat for each person, over what they
  answer. Your answer goes out as a reply, for everyone to read. "Open in Threads" leads to it.
- **The AI on Threads** knows that everyone reads along: it asks for nothing personal there, and looks up
  no orders.

### Better

- **Categories of a Discord server** are small labels with a line now. They looked just like the channels
  under them.

### Good to know

- Meta lets customers through to a new app on Facebook only after a review. Until then you can try it with
  people who have a role in the app. [How to connect them](docs/channels.md#facebook).

### Fixed

- `{name}` in the answer to a comment was empty when nobody had met them before.

## 0.18.1 - 2027-01-01

### Better

- **One Discord server at a time.** A bot in many servers made one endless list. The name of the server is
  now the switch to the others: it says what is unread in them, and has a search once there are eight.
  Searching for a channel still looks in every server.

## 0.18.0 - 2027-01-01

**Discord is here the way you know it:** servers, categories, channels, forums and threads, and
everything the bot says, whoever had it say that.

### New

- **The whole server at the left,** as far as the bot may see it, also channels nobody wrote in yet.
  Opening one fetches what was said before. Private chats are beside it, under "DMs".
- **Forums and threads.** A forum lists its posts with their tags, the older ones as well. Write a new
  post, or start a thread on a message.
- **What your bot says from another system is in the chat too:** reports, answers to slash commands,
  messages it sends first. Cards show as cards, with their fields and buttons.
- **Other bots and webhooks** show in the channels you have open, marked "BOT". They make no sound and do
  not count as unread.
- **Tag people, bots, roles and channels.** Type @ or #, pick one, and it is a real tag on Discord. The
  server's own emojis are there too. An @everyone that a customer or the AI writes still calls nobody.
- **Texts look as they do there:** headings, lists, quotes, links under words, hidden words.

### Better

- Writing in a channel of a server no longer assigns it to you.

### Fixed

- Opening a chat right after the page loaded could mix in the chats of your other accounts there.
- In the dark, an account that is not connected was brighter than the ones that are.

## 0.17.1 - 2027-01-01

### Better

- **Channels have their own logos at the left again,** in soft colours. As outlines they were hard to tell
  apart with an account's letters on them. The one that is open is in full colour, one that is not connected
  is grey.
- WhatsApp by QR code has the ordinary WhatsApp logo everywhere. Through Meta it keeps Meta's mark.
- **What starts an automation is named after what happens:** "Stage changed", "Tag added", "Deal moved". One
  that waits for a tag but asks for a stage never ran for whoever moved a contact there; the editor says so
  now, with the button that puts it right.

## 0.17.0 - 2027-01-01

**What you write often fills itself in now,** and an automation can tell someone else.

### New

- **Variables in snippets and automations.** `{name}`, `{phone}`, `{deal}`, `{greeting}`, `{date}` and a dozen
  more, your own fields by their name, and words of your own, like a bank account. Press "Variable" under
  the message. `{name|there}` says what stands there when nobody knows it. In Indonesian they are
  `{nama}`, `{salam}` and so on; both work.
- **What nobody knows is asked for.** A snippet with `{total}` in it goes to that spot when you use it, and
  Tab goes to the next one. Nothing leaves with an empty gap by accident.
- **"Tell someone" in an automation.** A deal is won, and the owner has a WhatsApp of it: any contact, up to
  five, on the channel you choose, with the same variables. Where a channel only takes messages within 24
  hours, that counts here too, and the automation says so.

### Better

- The ticks of what was read are a brighter blue.

## 0.16.0 - 2027-01-01

**Campaigns and templates work on a number linked by its QR code now,** and everyone on the team can
have channels of their own.

### New

- **Campaigns from a QR number.** A template for it is ready as soon as it is saved, and goes out as an
  ordinary message with its picture, video or document. It goes to people who wrote to the number before,
  one every few seconds, and pauses by itself when WhatsApp complains. To write to others as well is a
  switch; WhatsApp can block the number for it. How:
  [Campaigns by QR code](https://github.com/zeative/palaloe/blob/main/docs/channels.md#campaigns-from-a-number-by-qr-code).
- **Channels for each person.** Under Settings, Team, choose where someone works: one WhatsApp number, two
  and the Instagram, or all of them. The rest is not there for them: its chats, its people, its deals,
  tasks, calls and numbers, nor in an AI app they connect. Everyone there is now has all of them, as before.
- **Choose many at once.** Press the picture of a contact or a chat, or hold Shift for a row of them. Then
  stages, tags, an owner, who answers, mark as read, end or delete, for up to 2,000 contacts. On a phone,
  hold a chat, or take "Select" from the menu of Contacts. Automations stay quiet for it.

### Better

- A campaign that paused or stopped by itself says why.
- Several campaigns go out next to each other, one for each account.

### Fixed

- The ticks in the list of chats keep up with those in the chat.
- A photo with words under it was squeezed to a strip in the grid of chats.

## 0.15.1 - 2027-01-01

### Fixed

- **On a number linked by its QR code you could call someone who heard you, and hear nothing back.** To
  save data a phone may send its sound in longer pieces, and those were played as silence. They are
  heard now, by you and by the AI.
- **A call you answer there** is less likely to stay silent: WhatsApp is told which way our sound goes.
- The log says after each call how much of it was heard, and when a phone sends sound that we cannot play.

## 0.15.0 - 2026-12-30

**Palaloe speaks Bahasa Indonesia now,** next to English: every page, every error, the emails about
your password, and the sample shop.

### New

- **Everyone reads it in their own language.** Choose it from your picture at the bottom left, or
  under Settings, Profile. It is on your account, so your phone has it too.
- **Until you choose, it is what your browser asks for,** or what the owner set for everyone
  under Settings, Appearance. The sign-in page can be switched as well.
- **Numbers and dates are written as you know them:** 1.204 and 24 Des, or 1,204 and 24 Dec.
- **A new install starts in the language of its owner,** with its stages and roles.
- **Another language** is a folder of words. Yours is missing?
  [This is how](https://github.com/zeative/palaloe/blob/main/CONTRIBUTING.md#words).

### Better

- Settings are found by an Indonesian word and shown under their Indonesian name.

## 0.14.0 - 2026-12-29

**Discord is a channel now:** direct messages to a bot of yours, and the channels and threads of your
server, next to WhatsApp and the rest. How:
[Discord](https://github.com/zeative/palaloe/blob/main/docs/channels.md#discord).

### New

- **Paste a bot's token, and choose a server.** That is all of it: no address to give Discord, and
  what the bot has to be allowed to read is switched on by itself.
- **The AI answers there as it does in WhatsApp groups:** whoever tags it, replies to it, or uses its
  word, in the channels you choose. A thread starts out like the channel it is in.
- **With all it can do elsewhere:** its tools, files, memory, limits, and private messages for your team only.
- **Write, answer, edit, take back and react** from the inbox. Files up to 10 MB go out as files, and
  larger ones as a link.
- **What was written while Palaloe was off** is there once it is back.
- **Apps and tools** find `discord`, a contact's username, beside `instagram`.

### Better

- Code in a message is a block of its own, on WhatsApp too, and nothing in it is taken for a link or a star.
  The AI sends it in one piece, whatever empty lines are in it.
- An export of contacts has their usernames on TikTok and Discord.
- A mailbox opens its own page once it is connected, with the switch for newsletters.
- Chats are found by a TikTok username as well.

## 0.13.0 - 2026-12-29

**The AI can be a bot of your own now:** in the groups you choose, with the tools you give it, and
without a program beside Palaloe. How: [The AI as a bot](https://github.com/zeative/palaloe/blob/main/docs/bot.md).

### New

- **MCP servers** under AI, Tools. Paste the address of one, choose which of its tools your AI may
  use, and it does so in chats and on calls.
- **It sends files its tools come up with:** the invoice, the photo, the video someone asked for.
  What a chat does not take as a file goes out as a link.
- **Which groups, and a word that calls it.** `ko ada promo?` works as well as a tag, and each group
  is on or off, also after you turned the AI off and on again.
- **Private chats for your team only,** if you like. The others land with you.
- **A document can be a web address.** It is read again every hour, so the AI never tells what was
  changed there since.
- **It remembers people,** once you switch it on: what to call them, their size, where they live. It is on
  their page, to be taken out. What was said in private is not brought up in a group.
- **A word to start over,** such as `/rst`.
- **Limits for an hour, for each person in a group, and for a group as a whole.** Your team has none.
- **"Only about your shop"** can be switched off for an agent that helps with other things too.

### Better

- A page or a document where one line changed is read again for that line, not from the start.
- Examples of code in a document are kept together.
- The reply check hears which files go out behind a reply.

## 0.12.1 - 2026-12-29

### Fixed

- **On a phone, whatever asks "are you sure?" stood half outside the screen**: signing out,
  deleting, sending a campaign. It comes up from the bottom again, as wide as the screen.

## 0.12.0 - 2026-12-29

**The AI on the phone talks like someone, not like an announcement.** We called it over and over,
with real models and real voices, and took out what made it sound like a machine, go silent, or
hang up.

### New

- **It talks instead of reading out.** It reacts first, says one thing at a time, and uses the
  words people use on the phone. In Indonesian it says "nggak" and "udah", and "sembilan puluh lima
  ribu" for Rp95.000.
- **One melody for the whole answer.** ElevenLabs' v4 voices stay on the line for the call, so a
  sentence carries on from the one before. They can chuckle and sigh where it fits.
- **It is there when it picks up.** Its first words are ready while the phone still rings, and a
  "halo?" at the start is heard.
- **It knows that you wait.** A "hmm", then "one second", when something takes long. When nobody says
  anything it asks whether they are still there, and then says goodbye.
- **OpenAI's voice does not stop for a cough any more,** and "Can be interrupted" is there for it and
  Gemini as well.

### Better

- **Spoken over, it knows to the word how far it got,** and does not take the rest for said.
- An "iya", "nggak apa-apa" or "wkwk" lets it go on; "cukup" or "loh kok mahal" stops it. A phone
  number said in parts is waited for.
- What a customer adds while it looks something up is answered with it. Nothing is looked up, or
  handed over, twice.
- Every voice is as loud as the next, and nothing clicks when it is cut off.
- Voices made for conversation come first in the list, and each says what it was recorded for.
- Claude Sonnet 5.6 starts to speak sooner.

### Fixed

- **Calls that went silent and then ended.** An ear that stops writing down what it hears is replaced
  in the middle of the call, and hears again what was said meanwhile. The same when a line breaks.
- **OpenAI greeted in English** and without the shop's name, unless "First words" were filled in.
- Claude could refuse to go on after it was spoken over, and the call ended.
- A model that is busy or does not answer is asked again, and then the one from your chats. When
  nothing helps the customer hears that a colleague will write, instead of a dead line.
- A bad connection through Meta no longer swallows parts of words.
- Speed and Style are hidden for voices that do not listen to them.

## 0.11.1 - 2026-12-29

**Update now if a mailbox is connected, and soon if none is.** We went through Palaloe looking for
ways to misuse it. Nobody got in without an account, but an email from a stranger could do more
than it should. All of it is closed here.

### Security

- **Email.** A stranger could write in a customer's name and get a copy of the answer, or send one
  mail that stopped Palaloe for a while. Now a mail that asks to answer someone else says who sent
  it and waits for a person, the AI goes by nothing that may not be from the customer, and it
  answers the customer alone. Long and odd mails are read in no time, and one that cannot be taken
  in does not hold up the others.
- **Only the owner sets the domain,** since every link in an email leads there.
- **An API key is over once whoever made it is off the team,** and never does more than they may.
- A tool of the AI that is switched off stays off, whatever the AI tries.
- **The limits of a day count everything the AI was asked:** answers that were held back or came
  too late, and each minute on the phone. Past them it lets the phone ring for your team, and it
  ends a call after half an hour.
- A role without the inbox no longer finds chats by way of "Fill in" or the dashboard, and what is
  due is only told to who may see tasks.
- A mailbox's password has to be typed again before it goes to another server.
- Files whose name hides what they are behind marks nobody sees are recognised.
- Links in the original of an email are checked in drawings as well, and lead where they say.
- What the dashboard last showed is gone from the browser once you sign out.
- `install.sh` and the updater keep copies of the database for themselves alone. The next update
  closes those from before.

### Good to know

- What comes in from a form on your website is now for a person, not for the AI: anyone can fill in
  somebody else's address. A chat the AI has is handed over when one arrives.
- Who is in Cc only stays there by itself when your mailbox confirmed who wrote, which it was not
  asked for mails from before this version. You can always add them.
- Emails from a domain that neither names its servers nor signs its mail are marked "Sender not
  confirmed".

### For your own systems

- A message has `isDoubtful`: an email that may not be from the customer.
- `examples/custom-logic/server.mjs` does not start without its key. Look at yours, if you began
  with that one: an empty `SIGNING_KEY` lets anyone sign.

### Fixed

- A chat opens again when a product in it has a currency that does not exist.
- A message with characters the database refuses comes in without them.

## 0.11.0 - 2026-12-28

### New

- **Claude, ChatGPT and other AI apps work in Palaloe.** Paste the address under Settings, MCP into
  yours, sign in, and ask: who still waits for an answer, read this chat and write a reply, remind
  me tomorrow at ten, how did the month go, add this to the FAQs. Also for Claude Code, Cursor and
  whatever else speaks MCP.
- **It works as you,** with your role and never more. Let it only look, if you like. It deletes
  nothing, and is told to show you a message before it goes to a customer.
- Settings, MCP has the apps that are in, when they were last used, and shuts them out.

### For your own systems

- An API key opens the MCP server at `/mcp` as well.

## 0.10.0 - 2026-12-28

### New

- **The AI answers in WhatsApp groups,** where you let it: AI, Chats, "In groups", for a number
  linked by its QR code. It answers who tags the number or replies to it, and quotes them. It
  leaves the rest of the talk alone, and shares nobody's details or orders there.
- **Your own tools work there too,** each once you switch on "In groups too". Someone asks for a
  feature in the group, and it is filed in your system.
- **One message or several:** "Splits long replies", in how an agent speaks. Off, it writes
  everything in one message, with the first hello in front.

### For your own service

- What it is sent has `chat.isGroup`. In a group `customer` is null, and `chat.from` is who asked.

## 0.9.0 - 2026-12-28

### New

- **The AI sends photos and files.** Put them on a FAQ or a document, under "The AI can send", and
  say what each one is. It sends the webinar's poster with what it says of the webinar, and when
  someone asks to see it. WhatsApp, email and Instagram take photos, videos, sound and PDFs; TikTok
  and TikTok Shop photos.

### Better

- **The AI writes like someone at the shop.** It answers first and briefly, goes along with how the
  customer writes, reacts to a problem before it solves it, and leaves out what makes a reply sound
  like a form letter.
- Two things to say are two messages, with "typing…" in between, on Instagram too.
- **It remembers what you are talking about.** "What time does it start?" or "can I see it?" is
  looked up with what was said before.
- It hands a chat over once it has asked what your team needs to know, and answers what someone only
  wants to know by itself.
- An email no longer gets the greeting as a mail of its own.
- Switching GitHub off under Settings, Appearance takes "Source code" out of the menus as well.

## 0.8.0 - 2026-12-28

### New

All of it under Settings, Appearance:

- **What a shared link shows is yours:** its picture, title and description. Until you bring a
  picture it has your own name, logo and colours on it, no longer Palaloe's.
- A logo for the dark theme, and an icon of its own for the browser's tab and a phone's home screen.
- A picture behind the sign-in form.
- A mood from any colour you like.
- The GitHub button can go. The source code stays in the menu.

And for the AI:

- **An agent can answer in the customer's language:** set its Language to Auto. New agents start
  with it, and those you have stay as they are. What you wrote under Says goes out as you wrote it.

### Better

- Your name instead of Palaloe's in the emails about passwords, in the privacy policy, in the
  activity log, and where a phone lists its linked devices (numbers you link from now on).

## 0.7.4 - 2026-12-28

### Better

- **An inbox says whose it is:** the number on WhatsApp, the username on Instagram and TikTok, the
  address of a mailbox, the name of a shop.

### Fixed

- **What you send on Instagram is in the chat once.** With a new Meta app it showed twice, though
  your customer got one: Meta tells of a message under another ID than the one it gave when
  sending it. Those that are there twice become one with this update.
- Reacting to what a customer wrote on Instagram works, and so does quoting your own message.
- Connecting WhatsApp says all that its token has to be given, the Messaging account too, and
  tells when you pasted the ID of the number instead of the account's.
- A channel with several accounts, opened from a bookmark, shows the chats of the one that is lit.

## 0.7.3 - 2026-12-28

### Fixed

- **OpenAI's newer models answer chats.** GPT-6.1 Terra, GPT-6 Luna and those like them use tools,
  such as looking up an order, only over OpenAI's newer API. Palaloe asked over the old one, so
  they passed the test and then handed every chat to your team.
- The test of a model now gives it a tool as well, as a chat does.
- OpenAI is asked not to store what is sent to it.
- Models made for calls alone, such as `gpt-live`, are off the list for chats.
- With `OPENAI_API_KEY` on the server and no model chosen, Palaloe uses `gpt-6-luna`: OpenAI turns
  `gpt-4.1-mini` off on 14 January 2027.

## 0.7.2 - 2026-12-28

### Better

- **Message asks from which account** when someone can be reached from several: the chats they
  have on any platform, your mailboxes, and your numbers linked by QR code. With one there is
  nothing to choose.
- The letters on an icon, which tell two accounts on one platform apart, are large enough to
  read.

### Fixed

- **Instagram connects with a new Meta app.** Meta gives new apps only its "Unified
  login", and Palaloe still asked for the Instagram app secret of the old way, which such an app
  does not have. It now takes the App ID, the App secret and an access token, and sets the
  webhook itself. What is connected the old way goes on working.

## 0.7.1 - 2026-12-28

### Better

- New versions show up by themselves: every hour, and as soon as you open Palaloe. "Look now" is
  gone, unless you turn "Look for them" off.
- A new version is told once it can be downloaded, not some minutes before.
- The API changes a deal by its `externalId` and what is new alone, such as
  `"status": "won"`; the name need not come along.

### Fixed

- Two things done at the same moment, such as a new tag and a new owner, could stand the wrong
  way round on a contact's page and in the activity log.

## 0.7.0 - 2026-12-28

### New

- **Your own rules, without changing Palaloe.** What only your company knows stays in a service
  of your own, and Palaloe talks to it in the four ways below. There is a guide, and a service
  to start from.
- **Tools for the AI.** It asks your system whether someone is a member, looks up a payment, or
  books a meeting, in chats and on calls. You say when to use it and what to ask for first, and
  try it before it is saved. Your system is told who is really writing. Under AI, Tools.
- **A check on every reply.** Your system sees each answer of the AI before the customer does,
  and lets it go, changes it, or keeps it back for a person. Calls are not checked. Under AI,
  Chats.
- **Webhooks.** Contacts, messages, chats, calls, deals and tasks, told as they happen. Each is
  signed, and sent again for almost two days when your side is down. Under Settings, Webhooks.
- **An API.** Keep your members in step, turn orders into deals, send "your parcel is on its
  way" as an approved WhatsApp template. A key has a level for each part. Under Settings, API.
- **Automations know who follows whom on Instagram,** so friends of the shop can go straight to
  the team and never hear from the AI.

### Better

- What the AI can do has a page of its own, AI, Tools, and is turned on and off at once. It was
  at the foot of AI, Chats.
- A code and a name no longer run into each other in a dropdown, such as the currencies.

## 0.6.0 - 2026-12-28

### New

- **Palaloe is a CRM now.** Beside the inbox there are deals, tasks, companies, and a page
  for every contact.
- **A page for each contact.** Everything that happened with them in one line of time: chats,
  notes, tasks, deals, campaigns, who changed what. Notes take files. What is known of them is
  beside it, and is changed where it stands.
- **Deals on a board.** Drag one from stage to stage, or onto Won or Lost. The stages and the
  currency are yours, under Settings, Deal stages. What was sold and what may be is on the
  dashboard.
- **Tasks with a reminder.** For someone, with a day or a time. When it is due, whoever has it
  gets a banner and a sound; what is late or for today shows on the side.
- **Companies,** with their people and their deals.
- **Fields of your own** for contacts, companies and deals: text, number, date, choice, yes or
  no. Under Settings, Fields. They come along in an import and an export, and so does the
  company.
- **The AI fills it in.** "Fill in" reads the chat and shows what nobody wrote down yet: email,
  company, your own fields, a deal, what was promised. You keep what is right. While it answers
  a customer, it writes down who wants to buy, and reminds the team of what was promised. Under
  AI, Chats, each of the two can be turned off.
- **Automations know deals.** When a deal reaches a stage, is won or lost; and they can add a
  deal or a task.

### Better

- On a phone, Deals and Tasks are in the bar at the foot. Automations and the dashboard are in
  the menu.
- Every role that may see or change contacts may do so with deals and tasks. Change it under
  Settings, Roles.
- Deleting a contact says what goes with them: their chats, notes and tasks. Before, it said
  the chats would stay, and they never did.

## 0.5.2 - 2026-12-28

### Better

- **One press to update on Dokploy too.** Settings, Updates puts a new version in place by
  itself, with a copy of the database first and the old version back if the new one does not
  start. The template comes with it. Installed before? Add `COMPOSE_PROFILES=updates` under
  Environment and deploy once.

## 0.5.1 - 2026-12-28

### Better

- **A setup code of your own.** Put `SETUP_CODE` among the environment variables, and that is
  what the first page asks for, instead of a code you have to find in the log. The Dokploy
  template comes with one, and no longer with an account for an address that is not yours.
- **Connections line up.** What each one is, how it is doing and what can be done have a
  column now, on a phone too, and a number without a name is not said twice.

## 0.5.0 - 2026-12-28

### New

- **Palaloe has a sound of its own.** Three notes on an instrument made for it, and every
  sound is a part of them: a message, a chat the AI hands over, a call that comes in with a
  tune of its own.
- **Notifications have a page.** For calls, chats the AI hands over and new messages, a
  banner and a sound each, whose chats, and how loud, with every sound to hear. What you had
  chosen is kept. Without a choice, new messages in your chats and in those nobody has are
  heard now.
- **Right-click menus.** On a chat in the list: take it over, give it to the AI or a
  colleague, its stage, copy the number, end it. On a phone, hold it. Rows everywhere else
  and the icons on the side have theirs.
- **Scam link warnings.** A customer's link that pretends to be a bank or a marketplace,
  downloads an app or hides where it goes is marked, and asks before it opens. In an email
  as it was laid out, such a link does not open at all. Settings, Security turns it off.
- **A deeper look into files.** Inside RAR, tar and gz, inside documents in a zip, into the
  packed parts of a PDF, OneNote and mail; pages that ask for a password, scam links in a
  document, and archives that show one thing to you and another to your computer. Files that
  came before are looked at again when someone opens them.
- **Known malware, from those who list it.** ClamAV on your own server, or CIRCL and
  VirusTotal by a file's fingerprint. Off until you turn them on under Settings, Security.
- **Others can check links too.** Cloudflare, PhishDestroy, PhishTank and Google Web Risk
  know harmful sites, and short links can be followed to where they lead. All of it is off
  until you turn it on under Settings, Security, which says what each of them gets to see.
- **Forged senders.** An email the mailbox could not confirm says so, and the AI leaves it to
  a person.
- **A limit on what the AI answers:** 50 replies to one customer and 1,000 to everyone in 24
  hours, then a person takes over. Under AI, Chats, "At most, a day"; empty is no limit.

### Better

- **The AI is much quicker on the phone.** It no longer thinks before its first word, begins
  to answer when they seem done, says the first half of a sentence while it writes the
  second, and knows a small shop's documents and FAQs by heart instead of looking them up.
- **Find a setting.** Ctrl or ⌘ and K, or the magnifier: type what you would call it, in
  English or Indonesian, and it leads to the very part of the page.
- **"Provider and model" is three pages,** each by the name you would look for: Models with
  the keys, Calls with the voice, and Chats with where the AI answers, how much and from what.
- Accounts are under Settings, Connections, and no longer among the pages of each channel.
- **On a call the AI no longer stops for nothing.** An "iya", a cough, a radio or its own
  voice from the caller's speaker does not make it stop and think again. Someone who means it
  is heard at once, and what turns out to be nothing only makes it pause.
- **Everything about calls can be chosen,** under AI, Calls: the model that answers, who
  hears and who speaks and with which of their models, the language, how long it waits, the
  speed and the tone, and its first words. "Time an answer" measures the wait.

### Fixed

- **Security: a small file could stop the app for many seconds.** Anyone who could write to
  you could send one. Files are now looked at in a process of their own, with a time limit.
  Please update from 0.3.0 and 0.4.0.
- A PDF named after a shop, "Penawaran toko.com", was taken for a program.
- On a call the AI heard Indonesian as another language, and greeted in English. It goes by
  where the number is from now.
- Deepgram did not hear Indonesian at all.
- The first filter over a list was cut off on its left.

## 0.4.0 - 2026-12-27

### New

- **Passkeys.** Sign in with a finger, a face or the PIN of your device, and no password.
  Under Settings, Sign-in. They need a domain with HTTPS.
- **Two-step sign-in.** A code from an app after the password, with ten recovery codes for
  when the phone is gone. Whoever runs the team can turn it off for someone who lost both.
- **Signed in on.** Every device your account is open on, and a button that signs it out.
- **Activity.** Who came in, who changed the team, who downloaded the contacts and what was
  connected, for the owner, and kept for a year. Under Settings, Activity.

### Better

- **"Confirm it's you."** A new email, a passkey, two-step, the team and its roles ask for
  your password or passkey again, unless you gave it in the last ten minutes. A laptop left
  open no longer gives the account away.
- When your email is changed, the old address hears of it, where email is connected.
- Accounts that are not connected are no longer offered where one is chosen: automations,
  campaigns, and where the AI answers. One that was chosen before is faded, to take it out.
- The knowledge search can run on another provider than your answers, Claude for one having
  no model for it. "Change" now names the ones to connect.
- A phone shows a dot on Menu when a new version is out, as the side bar does.
- Locked out of everything? One command on the server lets you back in:
  [Self-hosting](https://github.com/zeative/palaloe/blob/main/docs/self-hosting.md#locked-out).

## 0.3.0 - 2026-12-27

### New

- **Malware detection.** Files from customers are looked at before they open. A program, an
  app or a disk image is marked and blocked, under whatever name it comes and inside a zip
  too. What is only odd, such as macros or a password, asks first. Nothing leaves your
  server for it. Settings, Security turns it off.

### Better

- An account that is not connected is faded on the side, and its inbox says so, with the
  button that connects it again.
- A number without a name is tagged with its last two digits.

### Fixed

- The AI configuration page scrolled on into an empty strip.

## 0.2.0 - 2026-12-27

### New

- **Automations.** When something happens, if it fits, then something follows: a comment
  gets a DM, a message after closing gets an answer, a missed call gets a sorry.
- **TikTok.** Direct messages in the inbox, and comments answered.
- **A layout for phones.** A tab bar, sheets that pull down, a swipe to answer.
- **Stages and tags of your own,** with a colour and an order.
- **An embedding model of its own** for the knowledge search, and Qwen as a provider.
- **Documents from Word, Excel, photos and scans.** "Try a question" shows what the AI
  would find.
- **A voice of your choice** for the AI on the phone: ElevenLabs, Cartesia, Deepgram,
  Inworld, OpenAI or Gemini, to hear before you choose it. Whatever model answers your
  chats does the thinking.
- **Voice messages as text,** and the AI answers what is said in them.
- **Roles.** Seven to begin with, and as many of your own as you like: for each part of
  Palaloe nothing, looking or changing.
- **Updates.** What is new, one press to have it, or by itself at night.

### Better

- The knowledge search finds the right answer more often, and knows headings and tables.
- Email through Resend or Mailtrap needs only their API key.
- What you know about a customer, and their orders, is in one tidy column beside the chat.
- PDFs keep their headings, paragraphs and tables.

- Each WhatsApp number has a logo of its own in the side bar, with its tag in the corner, and
  is called what its phone says.
- The numbers over the chats are those of the account that is open.

### Fixed

- Dark mode stays dark on a phone.
- The ticks on a photo turn blue once it was seen.

## 0.1.0 - 2026-12-24

### New

- **One inbox** for WhatsApp, by QR code or through Meta, Instagram, Shopee, TikTok Shop
  and email.
- **An AI that shows its work,** with its sources under each answer.
- **Calls** on WhatsApp in the browser, which the AI can take.
- **Campaigns and templates.**
