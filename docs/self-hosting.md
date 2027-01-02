# Self-hosting

Palaloe is a web app, an API, a Postgres database and a small proxy in front.
`compose.yaml` runs all four. They sit at about 200 MB of memory
together while nothing happens; 1 GB is comfortable to run them, and 2 GB to build
them there too. The first build takes a while, most of it for the WhatsApp engine.

## On a server of its own

1. `curl -fsSL https://palaloe.kejaa.id/install.sh | sh`
2. Open the link it ends with, and create your account.
3. Settings, Domain: type the name you want, such as `inbox.example.com`. The page
   shows the one DNS record to add, watches for it, and gets the certificate.

The [script](../install.sh) makes the folder `palaloe` with `compose.yaml` and a `.env` full
of new passwords, downloads the images of the newest release, and starts them. It says at
its top what can be changed: the folder, the version, the ports. Run once more in the same
place, it copies the database and brings the newest version. It also starts the
[updater](#new-versions), whose container may talk to Docker; `PALALOE_UPDATER=no` leaves
that out.

### By hand

```sh
git clone https://github.com/zeative/palaloe.git && cd palaloe
cp .env.example .env            # fill in POSTGRES_PASSWORD
docker compose up -d            # with --build, from the source instead of the images
docker compose logs api         # has the link to create your account
```

The link has a code in it: open it with your server's number,
`http://203.0.113.7/setup#code=…`.

### The images

Every release is on GitHub's registry, for amd64 and arm64, and anyone may pull it:

| | |
|---|---|
| `ghcr.io/zeative/palaloe-api` | The API |
| `ghcr.io/zeative/palaloe-web` | The web app |
| `ghcr.io/zeative/palaloe-proxy` | Caddy with our settings: the one way in |
| `ghcr.io/zeative/palaloe-updater` | The button under Settings, Updates |

The same are on Docker Hub, as `docker.io/zeative/palaloe-…`.
`0.5.2` stays what it is; `latest` is the newest. `PALALOE_IMAGES` in `.env` names another
registry, such as a mirror of your own.

Ports 80 and 443 have to be free and open. The certificate renews itself, and a domain
behind Cloudflare works with its proxy on or off.

## On Dokploy, Coolify or another panel

A panel has ports 80 and 443 itself, and gives apps their domains.

On Dokploy, [`deploy/dokploy`](../deploy/dokploy) is a template: a compose file made of the
images, and the passwords it makes up. Open your domain once it runs: the setup code it
asks for is `SETUP_CODE`, among the environment variables. `COMPOSE_PROFILES=updates` there
makes a [new version](#new-versions) one press in the app; its container may talk to Docker,
so take the line out if you would rather not have it.

Anywhere else:

1. Make a compose app from the repository, with `compose.yaml` as its file.
2. Among its environment variables, set `POSTGRES_PASSWORD`, letters and digits only, and
   `SETUP_CODE`, a code you make up of 8 letters or digits, or more.
3. Give the service `proxy` your domain, with port `80` and HTTPS on.
4. Deploy, open your domain, and create your account with that code.

That is all of it. `proxy` leads to the web app and to the API, so nothing else needs a
domain or a port.

## The address

Emails, and the services that deliver messages, have to know where the install is. You
do not have to say: opening it over HTTPS as the owner is enough. Settings, Domain shows
the address it found, and whether messages can get in there.

When it changes, open the new one, as the owner: nobody else sets it. WhatsApp is told by itself; Instagram and the
marketplaces have to be given it by hand, which the same page lists.

### Behind a proxy of your own

When something else has ports 80 and 443 already (nginx, Traefik, another Caddy), let
Palaloe listen on this machine only and pass a hostname on to it:

```sh
# .env
HTTP_BIND=127.0.0.1:8080
HTTPS_BIND=127.0.0.1:8443
TRUSTED_PROXIES=private_ranges
PROXY_HOST=
```

```
inbox.example.com {
  reverse_proxy 127.0.0.1:8080
}
```

The proxy has to send `X-Forwarded-Proto` and `X-Forwarded-Host`, and to let WebSockets
through; Caddy and Traefik do. `TRUSTED_PROXIES` is whose word is taken for who is
calling. Without it everyone would share one sign-in limit; with someone's address in it
who should not be, they could dodge theirs. An empty `PROXY_HOST` says that the
certificates are not ours to get.

The API applies its database migrations when it starts, each one whole or not at all.

### The first account

A new install has nobody to sign in as, so its first page creates the owner. It
asks for a setup code, so whoever finds your address before you do cannot take the
install. That is `SETUP_CODE` in `.env`, or among a panel's environment variables.

Without one, a code is made up and written to the API's log, in a link that fills it in;
the installer shows you that link. A restart makes a new one, and with `LOG_LEVEL=error`
or `silent` the log does not show it. No code works once there is an owner.

To skip the page, for an install set up by a script, put `OWNER_EMAIL` and `OWNER_PASSWORD` in
`.env`: they create the owner once, while the database has nobody in it.

Add the rest of the team under Settings, Team, each with a [role](#roles). Get started, in the side bar, has
what is left to set up.

### Roles

A role says how much of each part someone gets: nothing, to look at it, or to change it.
There are seven to begin with, under Settings, Roles:

| | |
|---|---|
| **Owner** | Everything. This one stays as it is |
| **Admin** | The whole shop, without the keys, the team and how the app looks |
| **Manager** | The day's work and the team |
| **Agent** | Chats, calls, contacts and snippets |
| **Marketing** | Campaigns, automations and contacts |
| **AI trainer** | The AI, its voice and what it knows |
| **Viewer** | Looks at most of it, changes nothing |

The owner changes them, copies one, or makes a new one, and it counts at once for whoever
has it. Someone who may change the team stays within their own role: they cannot add a
person, or change the account of one, who may do more than they can.

### Channels and chats for a role

Someone can work in some of the channels only: one WhatsApp number, or that and the Instagram.
Choose them for everyone with a role under Settings, Roles. For one person who needs others,
duplicate their role and give them the copy. What is in the others is not there for them: chats, calls,
campaigns, templates and the numbers on the dashboard, and the contacts, deals and tasks that go
with them. They do see whoever they look after themselves, wherever those wrote. The same goes for
an [AI app](mcp.md) they let in. The owner always has every channel.

**A part of Discord** can be closed to a role as well: a server, a category, a single channel, or
the bot's private chats. Unfold the bot on the page of the role, and switch off what is not for
them. What is closed takes along what is in it, its threads and posts too. Anything new on Discord
is open until you close it, unless it is made in a category or a server that is closed.

**Single chats** can be closed to a role on every other channel. Unfold the account on the page of the
role, look for the chat by name or number, and switch it off. On a WhatsApp number linked by its QR
code you can switch off all groups, or all private chats, as well: that goes for those to come too.
Any other chat with someone new is open until you close it.

What somebody was answering and cannot open any more goes back to everyone who can.

Automations, the AI and what it knows, and the keys under Connections are the whole shop's: a
role that opens those opens them for every channel.

### Signing in

Everyone sets up their own under Settings, Sign-in:

- **A passkey** signs in with a finger, a face or the device's PIN, and needs neither the
  password nor a code. It belongs to the name in the address bar, so it needs a domain with
  HTTPS, and one made before you changed domains no longer opens anything.
- **Two-step** asks for a code from an app (Google Authenticator, 1Password, any of them)
  after the password. Ten recovery codes stand in for a lost phone, once each.
- **Signed in on** lists the devices, and signs them out.

What a stranger at an open laptop could keep an account with (its email, a passkey, the
team, roles) asks for the password or a passkey again, ten minutes after the last time.

Settings, Activity has who did what for the last year: sign-ins and the ones refused, the
team, contacts downloaded or deleted, accounts and keys connected. Nobody can change or
delete an entry in the app, and nothing a customer wrote is in it.

### Locked out

Someone on the team who lost their phone and the codes: whoever runs the team turns off
their two-step from the menu beside their name.

When that is you, or the password is gone and there is no email to reset it with, ask the
server:

```sh
docker compose exec api bun index.js rescue owner@example.com
```

It turns off two-step for that account and prints a link to choose a new password, good for
30 minutes. Without an email it lists the accounts there are.

### The sample shop

Get started offers a made-up shop while the inbox has no chats. Its replies are
kept and never sent, its contacts are in no campaign, and the AI never uses its
answers for a real customer. "Remove it" takes out everything it added.

## Settings

What stays in `.env` is what the servers themselves run on: the database, and the
proxies in front. Everything else is the owner's to set in the app, and
works without a restart:

| To have | In the app |
|---|---|
| WhatsApp, Instagram, Facebook, Threads, Discord, Shopee, TikTok Shop | "Add a channel": see [Connecting channels](channels.md) |
| AI answers, drafts, knowledge base | AI, "Models": see [The AI](#the-ai) |
| Another address | Settings, Domain: see [The address](#the-address) |
| Attachments in a bucket instead of on the server | Settings, Connections, "Photos and files": see [Attachments](#attachments) |
| Products and orders | Settings, Connections, "Your store": see [Connecting your store](store-connection.md) |
| Password reset by email | nothing, once a mailbox is connected as a channel; or Settings, Connections, "Password resets": Gmail, Resend, Mailtrap, Brevo or any SMTP server |
| Its name, logo, colours, language, shared link and privacy policy | Settings, Appearance |

### The keys

A key pasted in the app is checked with its service first, and one that does not
work is not kept. It is stored encrypted in the database, never sent back to a
browser (only its last four characters are), and only a role that may change
the connections sees that much.

It is locked with `SECRETS_KEY` when that is set (`openssl rand -base64 32`), and
otherwise with a key made from the database password. Change either one, and the
keys have to be pasted again.

All of them can be set on the server instead, for an install made by a script:
[`apps/api/.env.example`](../apps/api/.env.example) has the names. Half a set stops
the API at start with the name of what is missing (`docker compose logs api`).

### The AI

Runs on a provider of your choice, with your own key. The owner pastes it in the
app, under AI, "Models": OpenAI, Claude, Gemini, OpenRouter, Qwen,
DeepSeek, Mistral, Groq, Grok, or a server of your own that speaks OpenAI's API,
such as Ollama. Several can be connected at once, and each agent can use a model
of its own. The models offered are the ones your key can use, as the provider
lists them.

- **The key** is kept like [the others](#the-keys).
- **A server of your own** has to be reachable from the API's container. For
  Ollama on the same machine that is `http://host.docker.internal:11434/v1`, not
  `localhost`; on Linux, add `extra_hosts: ["host.docker.internal:host-gateway"]`
  to the `api` service.
- **The knowledge base** is searched with a model of its own, whichever one answers:
  [What the AI knows](knowledge.md).
- **On the phone** it speaks with a voice of its own: [Its voice](channels.md#its-voice).
- **On the server instead:** `OPENAI_API_KEY` in `.env` still works.

### Its own name and colours

The owner makes the install theirs under Settings, Appearance, and sees it as it is
picked. The layout stays as it is.

- **Logo:** one for each theme, and an icon for the browser's tab and a phone's home
  screen. Without a dark one the logo is used in both, without an icon the logo is.
- **Colours:** an accent, and a mood from the list or from any colour.
- **Language:** each person has their own, under Profile. Whoever has not chosen reads it in the
  one set here, or in what their browser asks for.
- **Shared link:** the picture, title and description a chat shows with the link. A
  picture is cut to 1200 × 630. Without one, your name and logo are drawn on it. Chats keep
  what they showed for a while: WhatsApp asks again for an address it has not seen, such as
  `https://chat.example.com/?1`.
- **Sign-in page:** a picture behind the form.
- **GitHub links:** the star and "Source code" in the menu can go. If you changed Palaloe
  for yourself, the AGPL asks you to offer your source to whoever uses it, so keep them or
  link to yours.

The name is also in the emails about passwords, and in WhatsApp's list of linked devices.

### Attachments

Files you send, and the pictures on templates, are kept on the server, in the volume
`files`. Nothing has to be set up. WhatsApp is handed the file itself; Instagram
fetches it, by a link that ends after a day.

A bucket takes over once one is connected under Settings, Connections: Cloudflare R2,
AWS S3, or any other that speaks S3. That saves a small test file, opens it at the
public address, and deletes it again. Files from before stay where they are.

- The bucket is read publicly over HTTPS, because WhatsApp and Instagram download
  the files from there. File names are random.
- Browsers upload to it directly, so its CORS policy must allow `PUT` with the
  `Content-Type` header from the web app's address. The page has it ready to copy.

Files customers send are not kept: WhatsApp holds them, and they are fetched when someone
opens them. Before that each is fetched once and [looked at](files.md), in memory. What
comes with an email is kept in `files`. Customers' profile pictures are, small, in the database.

### The privacy policy

Once Settings, Appearance says who runs the install, `/privacy-policy` describes what Palaloe does with
customers' data, in your name, and Meta's app review can read it. It is a
starting point, not legal advice: have it checked for your country and for how
you really work.

## Looking after it

- **Update:** Settings, Updates says when there is a new version and what is in it: see
  [New versions](#new-versions).
- **Back up:** `docker compose exec db pg_dump -U palaloe palaloe | gzip > palaloe.sql.gz`.
  Attachments are in the volume `files`:
  `docker compose cp api:/data ./files`. Keep `.env` as well: the keys pasted in the app are encrypted with its
  `SECRETS_KEY` or, without one, its `POSTGRES_PASSWORD`.
- **Bring it back,** on a new install with the same `.env` and nobody in it yet. The first line makes
  the user the WhatsApp engine has in the database, which a copy does not bring along:

  ```sh
  docker compose stop api
  docker compose exec -T db psql -U palaloe -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public; CREATE ROLE palaloe_whatsapp'
  gunzip -c palaloe.sql.gz | docker compose exec -T db psql -q -v ON_ERROR_STOP=1 -U palaloe palaloe
  docker compose cp ./files/. api:/data && docker compose start api
  ```
- **Health:** `GET /health` on the API answers 200 when it can reach the
  database.
- **Logs:** one JSON line per event on standard output. A line carries the
  request's id, which the response has as `x-request-id`. Message texts are not
  logged.
- **One API container.** Live connections and the sign-in limit are kept in its
  memory, so a second one would only see half of them.
- **Limits.** `compose.yaml` caps the memory of each part and the size of the logs, and
  takes away every right the containers do not need.
- **What it asks from outside:** the services and the AI provider you connect;
  api.github.com every few hours, for the number of stars in the corner; and the
  changelog and the newest release on GitHub, every hour and when somebody opens the app,
  unless "Look for them" is off under Settings, Updates. Nothing about your install is
  sent along. Whoever you turn on under Settings, Security is asked about customers' links
  and files: [Files and links](files.md).

### New versions

By hand it is `git pull && docker compose up -d --build`, after a back-up.

With one line in `.env` it is a button in the app, and if you like it happens by
itself at three in the morning:

```sh
COMPOSE_PROFILES=updates
```

`docker compose up -d` then starts a fifth container, the updater. Asked for a new
version, it downloads the finished images, copies the database, and starts them. When
they do not come up healthy it puts the version from before back, and the page says so.

- **It may talk to Docker,** which is as good as being root on the server. That is why
  it is off until you turn it on. It has no port and listens to nobody: it asks the API
  whether there is something to do, with a token made from the database password.
- **The copies** are in the volume `backups`, the last five. To go back to one, stop
  `api`, then
  `docker compose exec updater sh -c 'gzip -dc /backups/<file>' | docker compose exec -T db psql -U palaloe palaloe`
  into an empty database.
- **`compose.yaml` itself** is not touched. When a version needs a change in it, the
  changelog says so, and `git pull` brings it.
- **On Dokploy** the line goes under Environment, and the template comes with it. When a
  deploy there starts the version its own file names, the updater puts the newer one back
  two minutes later. To stay on an older one, take the line out and deploy.
- **On another panel** update there: it owns the containers.
