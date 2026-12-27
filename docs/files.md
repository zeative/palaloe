# Files customers send

Anyone can write to a shop, and so anyone can send it a file. The ones to worry about are
rarely a new virus. They are a program with another name: an "invitation" that is an app, a
delivery note in a zip that ends in `.exe`, an invoice that starts something when it opens.

Palaloe looks at each file as it comes in, on every channel, before anyone on the team can
open it.

| | What it is | In the chat |
| --- | --- | --- |
| Nothing found | a document, a picture, a zip of those | opens as ever |
| Odd | macros, a password, a script in a PDF, a page that asks for a password, a scam link in a document, a RAR or 7z, more than 48 MB | asks before it opens, and says why |
| Dangerous | a program, an app or a disk image, under its own name or another, also inside an archive, a document, a mail or a note | marked as malware and blocked, for everyone |

A photo, a video or a voice message is only shown, never run, so it is not held up. One
that comes with a name of its own, as in an email, is looked at too.

A file from before you had this, or from before the scanner learned something new, is looked
at when someone opens it. One that cannot be fetched to be looked at does not open.

It is on from the start. Turn it off under Settings, Security: files then open without a
look, and marks that were given are gone.

## How it looks

By how things are wrapped, which is how they get here:

- **Names:** `Invoice.pdf.exe`, letters that turn the name around, a hundred endings that
  start something when they are pressed.
- **First bytes,** whatever the name says.
- **Archives,** three deep: zip, RAR, tar and gz by the names in them, a zip and a gz also by
  what is in them. Two zips glued together, a list that says something else than the files, a
  path that leads out of the folder.
- **Documents:** macros, old and new, fields and links that start a program, templates and
  pictures fetched from elsewhere, the formulas that are attacked, programs packed in Word,
  OneNote and mail.
- **PDFs,** the packed parts too: what they would do when they open, and what they carry.
- **Pages:** a form that asks for a password, one that sends you on, a program put together
  out of letters.
- **Links in all of these,** by the same rules as [links in a chat](#links).

It runs in a process of its own, with the file and nothing else: no key and no database. One
that is made to keep it busy is ended after twelve seconds, and is odd.

## Others who have a list

Palaloe knows tricks and no names. Settings, Security has three who know
names, each off until you turn it on. What they find is added; what Palaloe found stays.

| | What it is told | |
| --- | --- | --- |
| **ClamAV** | nothing: it runs on your server | 3.6 million known ones. It takes a gigabyte of memory, two while it updates: put `COMPOSE_PROFILES=antivirus` in `.env`, start again, and give it ten minutes |
| **CIRCL** | a fingerprint (SHA-256) | the public list of Luxembourg's response team, for free |
| **VirusTotal** | a fingerprint | what seventy scanners said of it. Its free key is not for a business |

A fingerprint says nothing of what is in a file: they can only look up whether they have seen
that very one. Most of what is sent to shops is made fresh, so the first look is the one that
counts.

## What it does not do

- It marks every program, also one that somebody sent in good faith.
- A clever file in a format that looks fine passes, so keep the antivirus on your computers.
  Not being marked is not the same as being safe, and nothing here says so.
- It does not read QR codes, and does not look into a 7z.
- It does not look at what your own team sends.
- Without one of the three above nothing is sent anywhere to be checked. Files stay on your
  server, in memory, for as long as it takes to read them.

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
- letters that only look like others (`sh0pee.com`, `instagrarn.com`), or a name written
  before an `@`;
- almost such a name, together with a prize or a sign-in (`tokopedla.com/promo`);
- a download that is a program (`Undangan.apk`).

A link wrapped in one of Facebook, Instagram, Google, YouTube or Outlook is judged by what is
inside.

Amber is what some use honestly: a short link that hides where it goes, an address of digits,
a prize or a sign-in on a free or a very cheap address. Either asks before it opens, says why,
and shows where it really goes. In "Original", an email as it was laid out, such a link has no
way out, with its real address beside it.

### Others who can be asked

They are under Settings, Security. They know sites, where Palaloe knows tricks, and each
of them is off until you turn it on, because each is told something:

| | What it is told | |
| --- | --- | --- |
| **Follow short links** | the shortener learns that someone looked | bit.ly and some thirty like it are asked where a link goes; the page after it is not opened |
| **Cloudflare** | the domain | what its [1.1.1.2](https://developers.cloudflare.com/1.1.1.1/setup/#1111-for-families) keeps people away from |
| **PhishDestroy** | the domain | lists of phishing sites |
| **PhishTank** | the whole link | reported by people and confirmed by others |
| **Google Web Risk** | the whole link | what Chrome warns of, with a key of your own; Google charges for it past a number a month |

A whole link can be private: one to reset a password, say. A trap Palaloe sees by itself, and
an address that is really a bank's or a marketplace's, are told to nobody. What one of them
said is kept for half an hour. When one does not answer, the rest go on, and Security says so.

None of them ever says that a link is safe, and neither does Palaloe: it is not marked, and
that is all.

### Where it is wrong

It knows the tricks and not the sites, so it can be wrong both ways: a new kind passes, and a
partner of a marketplace can be marked. The names and their real addresses are in
[`links.ts`](../packages/contracts/src/links.ts); one that is missing is a good first pull
request.

**Who an email is from** is taken from the mailbox's own check (`Authentication-Results`:
SPF, DKIM, DMARC). When that failed the email says "Sender not confirmed", and neither the AI
nor an automation answers it. A mail server that does not check says nothing here either.

Settings, Security turns the warnings about links off.
