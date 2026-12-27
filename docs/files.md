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
- It does not look at links in messages, or at what your own team sends.
- Nothing is sent anywhere to be checked. Files stay on your server, in memory, for as long
  as it takes to read them.

A blocked file is not deleted. It is where it was, on the phone, in the mailbox or with
WhatsApp, for whoever knows what it is and needs it.

The rules are in [`apps/api/src/pkg/scan`](../apps/api/src/pkg/scan), and a file that is
judged wrongly is a bug: please [open an issue](https://github.com/zeative/palaloe/issues),
without the file.
