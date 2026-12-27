# The site

The page that sells Palaloe. One static page: plain files, no server, nothing
fetched from anyone else.

```sh
bun run --cwd apps/site dev      # http://localhost:3012
bun run --cwd apps/site build    # writes apps/site/out
```

It is at [palaloe.kejaa.id](https://palaloe.kejaa.id), on Cloudflare (`wrangler.jsonc`):

```sh
SITE_URL=https://palaloe.kejaa.id bun run --cwd apps/site build
cd apps/site && bunx wrangler deploy
```

Two variables, read when it is built:

| Variable | Is |
|---|---|
| `SITE_URL` | the site it will be on, such as `https://example.com`: for the link preview, the canonical address, `sitemap.xml` and `robots.txt` |
| `BASE_PATH` | a path it is under, such as `/palaloe` on GitHub Pages |

## The screenshots

`public/shots` is the app itself, taken by `scripts/shots.mjs` from an install
with the sample shop. After the app changed:

```sh
bun run db:demo                                        # the sample shop
DATABASE_URL=postgres://… bun apps/site/scripts/sample.ts   # a busier week in it
node apps/site/scripts/store.mjs                       # its orders, next to a chat
WEB_URL=http://127.0.0.1:3002 node apps/site/scripts/shots.mjs   # or names: … dashboard orders
SITE_URL=http://127.0.0.1:3012 node apps/site/scripts/og.mjs     # the link preview
```

- For the store's orders, start the API with `STORE_API_URL=http://127.0.0.1:58020`
  and `STORE_API_KEY=sample-store`. Templates and campaigns only show with
  WhatsApp connected, and the AI's pages carry a notice until a provider is.
- The scripts sign in with `OWNER_EMAIL` and `OWNER_PASSWORD`, by default the
  sample owner's.
- Playwright is not a dependency: `PLAYWRIGHT_FROM` is a folder with
  `playwright-core` in its `node_modules`, `CHROME` a browser to use.
- A shot is one line in `SHOTS`, and its words are in
  `src/components/screens.tsx`. A screen whose picture is not there is left out
  of the page.

## Its parts

| Where | What |
|---|---|
| `src/components/inbox` | the inbox at the top; what is said in it is `chats.ts` |
| `src/styles/globals.css` | the app's tokens, copied: change both |
| `src/components/brand.tsx` | the logo, copied from the web app: change both |
| `scripts/icons.mjs` | collects a new icon: `bun scripts/icons.mjs` |

What the page may claim is in [PRODUCT.md](../../PRODUCT.md). What each channel
can do is `src/components/channels.tsx`, from [docs/channels.md](../../docs/channels.md):
change them together.
