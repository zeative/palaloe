# Self-hosting

Palaloe is a web app, an API and a Postgres database. `compose.yaml` runs all
three on one machine; 2 GB of memory is enough to build and run them.

## On a server

You need two hostnames pointing at the machine, for example
`inbox.example.com` for the web app and `api.example.com` for the API. The API
has to be public: Meta and the marketplaces send messages to it, and browsers
open the live connection on it.

1. Put a reverse proxy in front, for HTTPS. With [Caddy](https://caddyserver.com):

   ```
   inbox.example.com {
     reverse_proxy 127.0.0.1:3002
   }
   api.example.com {
     reverse_proxy 127.0.0.1:8000
   }
   ```

2. In `.env`, next to the first four values:

   ```sh
   INSECURE_COOKIES=
   WEB_URL=https://inbox.example.com
   API_PUBLIC_URL=https://api.example.com
   TRUST_PROXY_HOPS=1
   OPERATOR_NAME="Your shop"
   OPERATOR_EMAIL=privacy@example.com
   ```

   `TRUST_PROXY_HOPS` is how many proxies stand in front: 1 for Caddy alone, 2
   with Cloudflare before it. Too low, and everyone shares one sign-in limit;
   too high, and an attacker can dodge it.

3. `docker compose up -d --build`

The API applies database migrations when it starts. `OWNER_EMAIL` and
`OWNER_PASSWORD` create the first account, once, while the database has nobody
in it. Add the rest of the team under Settings, Team.

## Settings

Any variable from [`apps/api/.env.example`](../apps/api/.env.example) can go in
`.env`. A feature is off until its variables are set, and half a set stops the
API at start with the name of what is missing (`docker compose logs api`).

| To have | Set |
|---|---|
| WhatsApp, Instagram, Shopee, TikTok Shop | see [Connecting channels](channels.md) |
| AI answers, drafts, knowledge base | `OPENAI_API_KEY` |
| Attachments in replies and template headers | `S3_*` |
| Products and orders | `STORE_*`, see [Connecting your store](store-connection.md) |
| Password reset by email | `MAIL_HOST`, `MAIL_FROM` and your SMTP login |
| The privacy policy page | `OPERATOR_NAME`, `OPERATOR_EMAIL` |

### Attachments

Any S3-compatible bucket works: Cloudflare R2, AWS S3, or your own server.

- The bucket is read publicly at `S3_PUBLIC_URL`, over HTTPS, because WhatsApp
  and Instagram download the files from there. File names are random.
- Browsers upload to it directly, so its CORS rules must allow `PUT` with the
  `Content-Type` header from `WEB_URL`.

### The privacy policy

With an operator set, `/privacy-policy` describes what Palaloe does with
customers' data, in your name, and Meta's app review can read it. It is a
starting point, not legal advice: have it checked for your country and for how
you really work.

## Looking after it

- **Update:** `git pull && docker compose up -d --build`. Back up first.
- **Back up:** `docker compose exec db pg_dump -U palaloe palaloe | gzip > palaloe.sql.gz`.
  Keep `.env` as well: marketplace connections are encrypted with its
  `SECRETS_KEY`.
- **Health:** `GET /health` on the API answers 200 when it can reach the
  database.
- **Logs:** one JSON line per event on standard output. A line carries the
  request's id, which the response has as `x-request-id`. Message texts are not
  logged.
- **One API container.** Live connections and the sign-in limit are kept in its
  memory, so a second one would only see half of them.
