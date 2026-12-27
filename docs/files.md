# Files customers send

Anyone can write to a shop, and so anyone can send it a file. The ones to worry about are
rarely a new virus. They are a program with another name: an "invitation" that is an app, a
delivery note in a zip that ends in `.exe`, an invoice that starts something when it opens.

Palaloe looks at each file as it comes in, on every channel, before anyone on the team can
open it.

| | What it is | In the chat |
| --- | --- | --- |
| Nothing found | a document, a picture, a zip of those | opens as ever |
| Odd | macros, a password, an archive it cannot look into (RAR, 7z), a PDF that runs something, more than 48 MB | asks before it opens |
| Dangerous | a program, an app or a disk image, under its own name or another, also inside a zip or a document | marked as malware and blocked, for everyone |

A photo, a video or a voice message is only shown, never run, so it is not held up. One
that comes with a name of its own, as in an email, is looked at too.

A file from before you had this is looked at when someone opens it. One that cannot be
fetched to be looked at does not open.

It is on from the start. Turn it off under Settings, Security: files then open without a
look, and marks that were given are gone.

## What it does not do

- It marks every program, also one that somebody sent in good faith.
- It is no antivirus with a list of known viruses. It reads names, first bytes, what an
  archive lists and what a document would do by itself. A clever file in a format that
  looks fine passes, so keep the antivirus on your computers.
- It does not look at what your own team sends. Links are [another matter](#links).
- Nothing is sent anywhere to be checked. Files stay on your server, in memory, for as long
  as it takes to read them.

A blocked file is not deleted. It is where it was, on the phone, in the mailbox or with
WhatsApp, for whoever knows what it is and needs it.

The rules are in [`apps/api/src/pkg/scan`](../apps/api/src/pkg/scan), and a file that is
judged wrongly is a bug: please [open an issue](https://github.com/zeative/palaloe/issues),
without the file.

## Links

A link in a customer's message is looked at too, by nothing but its address. Nobody is asked
and nothing is opened, so nothing leaves the server. Red are tricks without an honest use:

- another address that carries the name of a bank, a marketplace, a courier or an app
  customers here know (`tokopedia-hadiah.com`);
- letters that only look like others, or a name written before an `@`;
- a download that is a program (`Undangan.apk`).

Amber is what some use honestly: a short link that hides where it goes, an address of digits,
a prize or a sign-in on a free or a very cheap address. Either asks before it opens, says why,
and shows where it really goes. In "Original", an email as it was laid out, such a link has no
way out, with its real address beside it.

It knows the tricks and not the sites, so it can be wrong both ways: a new kind passes, and a
partner of a marketplace can be marked. The names and their real addresses are in
[`links.ts`](../packages/contracts/src/links.ts); one that is missing is a good first pull
request.

**Who an email is from** is taken from the mailbox's own check (`Authentication-Results`:
SPF, DKIM, DMARC). When that failed the email says "Sender not confirmed", and neither the AI
nor an automation answers it. A mail server that does not check says nothing here either.

Settings, Security turns the warnings about links off.
