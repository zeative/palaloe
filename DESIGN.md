# Palaloe design

How Palaloe looks and why. Read it before you style a screen; `/design-system`
in the running app shows every token and component below, rendered by the
code, in both themes. Who the product is for is in [PRODUCT.md](PRODUCT.md).

Where things live, under `apps/web/`:

| What | Where |
|---|---|
| Tokens (colour, type, radius, shadow, motion) | `src/styles/globals.css`, the only source of their values |
| Components | `src/components/ui` (shadcn/ui, restyled) |
| Inbox | `src/components/inbox`, one set for every channel |
| Rail, side panel, app shell | `src/app/(protected)/_components`, pages listed in `_constants/nav.ts` |
| Logo in the app | `src/components/brand.tsx`: `Logo`, `BrandMark`, `AppIcon` |
| Logo files | `public/brand/` |
| Favicons, app icons, link previews | `src/app/` (`icon.svg`, `favicon.ico`, `apple-icon.png`, `opengraph-image.png`, `twitter-image.png`, `manifest.ts`) |
| Their sources and generator | `design/brand/` |
| Light and dark | `src/components/theme.tsx` |

## Principles

1. **Calm, compact, quick to answer.** Agents keep the inbox open all day.
   The chrome recedes, the conversation is the brightest thing on screen, and
   a 13px interface fits more chats without feeling cramped.
2. **Saffron means "look here".** The brand colour marks three things only:
   chats waiting on you, the AI, and the logo. When everything is quiet, the screen
   is almost colourless.
3. **Actions are ink.** Primary buttons are near-black in light mode and
   near-white in dark. They never compete with saffron for attention.
4. **Same work, every channel.** WhatsApp, Instagram, Shopee and Tokopedia &
   Shop are told apart by a small coloured dot or logo; layout and controls
   do not change between them.
5. **The AI is visible.** Anything the AI wrote carries its name, its saffron
   tile and an "AI" tag, and one switch says whether it is answering.

## Logo

A lowercase **p** whose bowl is a speech bubble and whose stem is the
bubble's tail, beside the name set in Figtree ExtraBold, tracked −3.5% and
outlined. The mark sits at 1.15× the type size, centred on the word.

| File | Use |
|---|---|
| `palaloe-logo.svg` | Logo on light backgrounds (ink) |
| `palaloe-logo-inverse.svg` | Logo on dark backgrounds (saffron mark, light word) |
| `palaloe-logo-white.svg` | One-colour white, on photos or a coloured fill |
| `palaloe-wordmark.svg` | The name alone, where the mark already appears nearby |
| `palaloe-mark.svg`, `palaloe-mark-saffron.svg` | The mark alone |
| `palaloe-app-icon.svg`, `palaloe-app-icon-dark.svg` | Ink mark on a saffron tile; saffron mark on night |

- **Clear space:** the height of the mark's bowl on every side.
- **Smallest size:** the logo at 80px wide. Below that, use the mark alone,
  never under 16px.
- **Colours:** ink `#1A1A18`, saffron `#F5BE2E`, night `#141416`, white.
  Only the pairs in the files above.
- **Never:** recolour the mark (other than ink, saffron or white), add an
  outline, shadow or gradient, stretch it, set the name in another typeface,
  or place the saffron mark on a light background.

In the app, use the components rather than `<img>`: they draw in
`currentColor`, need no request, and stay sharp at any size.

```tsx
<Logo height={22} className="text-foreground" />                  // sidebar
<Logo height={22} className="text-[#ededef]" markClassName="text-brand" />
<AppIcon size={48} />                                             // sign-in
<BrandMark size={16} className="text-foreground" />
```

### Changing the brand files

The logo lockups in `public/brand/palaloe-logo*.svg` and
`palaloe-wordmark.svg` and the link preview `design/brand/og-image.svg` are
outlined vector sources: edit them in a vector tool (Figtree is OFL, from
Google Fonts). Everything else is generated:

```sh
bun design/brand/build.mjs
```

It writes the mark SVGs, app icons, favicons (SVG and a 16/32/48 ICO, where
the mark grows at 16px so its counter stays open), the Apple touch icon, the
install icons (192, 512, maskable) and the 1200×630 link previews. The mark
is defined twice, in that script and in `src/components/brand.tsx`; change
both.

## Colour

Light is warm white with a touch of stone; dark is graphite, each surface a
step lighter toward the content. Every value is a CSS variable in
`globals.css` and a Tailwind colour of the same name (`bg-brand-soft`,
`text-subtle-foreground`).

### Surfaces and text

| Token | Light | Dark | Use |
|---|---|---|---|
| `rail` | `#F2F2EF` | `#0E0E10` | The far-left icon rail |
| `sidebar` | `#F8F8F6` | `#141416` | Side panel, conversation list |
| `background` | `#FFFFFF` | `#19191C` | Content |
| `card` | `#FFFFFF` | `#1E1E22` | Cards, the composer |
| `muted` | `#F2F2EF` | `#222226` | Segmented controls, wells |
| `accent` | `#F0F0ED` | `#26262B` | Hover |
| `border` | `#EAEAE6` | `#2A2A30` | Dividers, card edges |
| `input` | `#DCDCD6` | `#36363D` | Field borders |
| `foreground` | `#1A1A18` | `#EDEDEF` | Text, primary buttons |
| `muted-foreground` | `#62625B` | `#A1A1A9` | Secondary text |
| `subtle-foreground` | `#72726A` | `#8A8A93` | Placeholders, timestamps, labels |
| `ring` | `#8A6200` | `#F5BE2E` | Focus |

### Brand

| Token | Light | Dark | Use |
|---|---|---|---|
| `brand` | `#F5BE2E` | `#F5BE2E` | Unread counts, AI switch, app icon tile |
| `brand-foreground` | `#2A1F00` | `#221A00` | Text on `brand` |
| `brand-soft` | `#FDF3D4` | saffron at 13% | AI tint, "Draft with AI" |
| `brand-text` | `#8A6200` | `#F3C85E` | AI labels, how long a chat has waited |

Saffron is not a button colour, a link colour, or a decoration. If a screen
needs a second accent, it does not.

### Status

Each status has a solid value (for text and icons) and a soft one (for the
fill behind it). Pair them: `bg-success-soft text-success`, as the `Badge`
variants do. Colour never carries meaning alone; the words say it too.

| Status | Light | Dark | Meaning |
|---|---|---|---|
| `success` | `#187A47` | `#3DBF7A` | Delivered, connected, done |
| `warning` | `#9A5B00` | `#F0A830` | Expiring, needs a look |
| `info` | `#3451B2` | `#7C9CFF` | Read receipts, neutral notes |
| `destructive` | `#C42F33` | `#EF5B60` | Failed, delete, escalated |

On a solid status fill, text is the matching `*-foreground` (white in light;
near-black in dark, where the solid colours are light).

### Channels and charts

- **Channels** (`whatsapp`, `instagram`, `shopee`, `tiktok`): identity only,
  as a dot or a small logo. Never a large fill or a button.
- **Charts:** a colour stands for who, on every chart: `chart-customers`
  (blue), `chart-ai` (saffron, darkened to be read as a line) and `chart-team`
  (green). They keep 3:1 against the card and stay apart for colour-blind
  readers in both themes; check a new one the same way before adding it.
  Comparing amounts, such as chats per channel, takes bars in one neutral
  colour with the logo and the name beside them, never a pie.

### Contrast

Checked against WCAG 2.2 AA (4.5:1 for text): body text 17.4:1 light,
15.0:1 dark; `muted-foreground` 6.1:1 / 6.8:1; `subtle-foreground` 4.9:1 on
white and 4.6:1 on the sidebar; `brand-text` 5.5:1 on white and 4.9:1 on its
soft fill; every status colour at least 4.8:1 on its soft fill. Check any new pair before using it.

## Type

- **Inter** sets the interface. **Figtree**, the wordmark's typeface, sets
  page titles and display text, never anything smaller than a title. Both are
  self-hosted with their OFL licences in `src/styles/fonts/`.
- The interface reads at **13px** (`text-sm`). Tailwind's `text-sm` is
  redefined to 13/20 and a `text-2xs` (11/16) is added.
- **Sentence case** everywhere: titles, buttons, menu items, labels. No
  uppercase with wide tracking.
- Numbers that change or line up (counts, times, money) use
  `tabular-nums`.

| Style | Class | Spec |
|---|---|---|
| Display | `font-display text-display font-extrabold` | Figtree 800, 36/40, −3% |
| Title 1 (page) | `font-display text-h1 font-bold` | Figtree 700, 24/29, −2% |
| Title 2 (dialog, section) | `text-h2 font-semibold` | Inter 600, 18/23, −1% |
| Title 3 (card) | `text-h3 font-semibold` | Inter 600, 15/20 |
| Body | `text-sm` | Inter 400, 13/20 |
| Small | `text-xs` | Inter 400, 12/16 |
| Tiny (times, counts) | `text-2xs` | Inter 500, 11/16 |

## Space, shape, depth

- **Spacing** is Tailwind's 4px scale. Rows in lists are 8px apart
  vertically inside, panels pad 12 to 20px, pages 24 to 48px.
- **Control heights:** 36px by default (`Button`, `Input`, `Select`), 32px
  small and in toolbars, 28px for icon buttons inside dense rows.
- **Radius** (8px base): 4 badges, 6 controls, 8 menus and list rows, 12
  cards, dialogs and the composer; avatars and pills are round.
- **Elevation:** `shadow-card` for anything resting (cards, fields, primary
  buttons), `shadow-lift` for the selected segment of a control,
  `shadow-elevated` for anything floating (menus, popovers, dialogs, sheets).
  Floating surfaces get no border: the shadow carries its own hairline.

## Components

The primitives are shadcn/ui, restyled to the tokens. Rules for using them:

- **Button.** One `default` (ink) per view, for the main action. `outline`
  and `secondary` for the rest, `ghost` in toolbars and rows. `brand` only
  for AI actions ("Draft with AI"). `destructive` only to confirm a delete,
  inside the dialog that asks; the first button that opens it is `outline`.
- **Badge.** `success`, `warning`, `info`, `danger`, `brand` are soft fills
  for status; `secondary` and `outline` for neutral tags such as contact
  labels.
- **Fields.** Label above, help or error below, in words that say how to fix
  it. Focus shows a ring-coloured border and a soft halo.
- **Tabs** are a segmented control, for switching views of one thing
  (Mine / Unassigned / AI / All). Settings that apply at once use `Switch`.
- **Tooltips** are small inverted labels: the name of an icon button or a
  shortcut, not paragraphs. A paragraph belongs in a `Popover`.
- **Dialogs** have a Title 2, one sentence of body, and buttons bottom
  right with the main action last.

## Getting around

- **The rail** (52px, `rail`) is on every page: the logo, the inbox of every
  channel, one icon per channel, the workspace (dashboard, AI and knowledge, snippets), then
  notifications, settings and your account. Every icon has a tooltip. The
  open area sits on `background` with an ink bar at the window's edge.
- **A count** on the inbox or a channel is one number: red for escalated
  chats, or saffron for unread ones when none are escalated. Nothing else gets
  a count on the rail.
- **The side panel** (`sidebar`) lists an area's pages. An area with one page
  has no panel, and in an inbox the conversation list takes its place; the
  channel's other pages are under its name at the top of the list.
- **On a phone** the rail and the panel open together from the button at the
  top left.
- A new page is one entry in `_constants/nav.ts`.

## Inbox patterns

There is one inbox. `/inbox` shows every channel, and a channel's own page is
the same inbox filtered to it. What differs per channel (whether replies can
quote, the files it takes, when replies are closed) is data in
`src/components/inbox/channels.tsx`; no channel draws its own list or thread.

- **Three columns:** conversation list (296px), thread, customer details
  (288px, from 1280px up; a sheet below that). Under 1024px the list and the
  thread take turns.
- **Conversation row:** avatar (a picture, or initials on a pastel of a stable
  hue), name, last message, time, lifecycle, and the channel's logo before the
  name when the list holds more than one. The corner of the avatar says who
  is answering: saffron sparkles for the AI, red for escalated, a tick for
  ended, nothing for a person.
- **Unread** is a saffron count of what the customer wrote since anyone on the
  team opened the chat or the AI answered it. It is the team's, not each
  person's: once one of you has read it, it is read.
- **Waiting on you** means the customer wrote last and the AI is not
  answering. The name goes to 600 and the time becomes how long they have
  waited, in `brand-text`. Nothing else changes.
- **Selected row:** `sidebar-accent`, no border, no accent bar.
- **Messages are flat:** avatar, name, time, text. No bubbles and no sides.
  Messages by the same sender within five minutes drop the avatar and name;
  their time shows in the gutter on hover. Actions float over the row on
  hover, and a right-click or long press opens the same menu.
- **Delivery** is a tick after the text. A failure is a line of words under
  the message, never only an icon.
- **Names:** your own replies say "You", a colleague's say their name, and
  ones sent outside Palaloe say "The team".
- **The AI** signs as "Palaloe AI" with the app icon and an "AI" tag. Under an
  answer, "Based on" lists the FAQs, documents and lookups it used, each a
  link. "Correct answer" shows on hover and always on touch; once used, it
  turns into a green "Corrected".
- **Draft with AI** fills the reply box and never sends. While the text is the
  AI's, a line under it says so, with its sources and an "Undo". What it did
  not know is left in [square brackets].
- **Hand-off:** where the AI stopped, an outlined note says so and gives its
  reason, which also opens the details panel, marked as written by the AI.
- **Who answers** is one switch in the composer, "AI replies". The header
  holds the one next step: "Take over" while someone else or the AI has the
  chat, "End chat" while you have it, "Reopen" once it has ended. Ending keeps
  the messages and offers an undo; deleting them is in the menu, in red, and
  asks first.
- **Closed replies** say why above the reply box and what to do instead. The
  box stays, disabled.
- **Escalated** is red, not saffron: it is a problem, not news.
- **Drafts** stay with their chat when you open another.

## Icons

- **Lucide**, through Iconify (`<Icon icon="lucide:inbox" />`), as drawn: no
  custom strokes or fills.
- 16px in buttons, menus and fields; 18px on the rail; 14px inside
  badges and dense rows.
- Icon-only buttons always have an `aria-label` and a tooltip.
- **On the rail** the channels are thin glyphs (Tabler for the brands, drawn on
  the same 24px grid as Lucide), so that colour there always means something.
- **Channel logos** are the platforms' own marks (`logos:whatsapp-icon`,
  and `brand:instagram`, `brand:shopee`, `brand:tokopedia-shop` drawn in
  `src/components/brand/brand-icons.ts`), used only to name the channel.
  They are their owners' trademarks: never alter them or use them as
  Palaloe's.

## Motion

- `--duration-fast` (120ms) for hover, press and toggles, `--duration-base`
  (180ms) for things that appear (menus, popovers), `--duration-slow` (280ms)
  for panels and sheets.
- Ease out (`--ease-out`) for things arriving; nothing bounces.
- Motion explains a change; it never decorates. With
  `prefers-reduced-motion`, `globals.css` makes every change instant.

## Light and dark

`.dark` on `<html>` switches every token. `ThemeScript` in the root layout
sets it before the first paint from the stored choice (light, dark, or match
system), so nothing flashes. People choose from their picture at the foot of
the rail, "Appearance".

**Light stays the default** until every screen has been checked in dark mode:
some screens still carry colours of their own (see below).

## Copy

- Plain, warm, short. Say what happened and what to do next: "Can't reach
  the server. Check your connection and try again."
- Sentence case, no exclamation marks in the interface, no jokes about the
  name. The pun is in the name only.
- Sample data in screenshots and marketing is labelled as sample data.

## Rebranding a self-hosted install

1. `APP_NAME`, `APP_TAGLINE` and `REPOSITORY` in `src/constants/brand.ts`.
   Whose privacy policy it is comes from the environment: `OPERATOR_NAME` and
   `OPERATOR_EMAIL`.
2. `--brand`, `--brand-soft`, `--brand-text`, `--brand-foreground` and
   `--ring` in `globals.css` (light and dark); check contrast.
3. Replace the logo files in `public/brand/`, the paths in
   `src/components/brand.tsx`, and `design/brand/og-image.svg`; then run
   `bun design/brand/build.mjs`.

## On purpose

- **Template previews** (WhatsApp and Instagram) keep the platforms' own
  colours: they show what the customer will see.
- **Times** outside the inbox are in WIB (UTC+7), and say so. The inbox uses
  the reader's own time zone.
