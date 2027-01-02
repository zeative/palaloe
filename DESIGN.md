# Palaloe design

How Palaloe looks and why. Read it before you style a screen; `/design-system`
in the running app shows every token and component below, rendered by the
code, in both themes. Who the product is for is in [PRODUCT.md](PRODUCT.md).

Where things live, under `apps/web/`:

| What                                          | Where                                                                                                                            |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Tokens (colour, type, radius, shadow, motion) | `src/styles/globals.css`, the only source of their values                                                                        |
| Components                                    | `src/components/ui` (shadcn/ui, restyled)                                                                                        |
| The frame of a page                           | `src/components/page.tsx`: `Page`, `Section`, `Notice`                                                                           |
| Shared pieces of pages                        | `src/components/list.tsx`, `filters.tsx`, `status.tsx`, `time.tsx`                                                               |
| An agent's face                               | `src/components/agent-face.tsx`                                                                                                  |
| Choosing a model, provider marks              | `src/components/model-picker.tsx`, `provider-logo.tsx`                                                                           |
| Inbox                                         | `src/components/inbox`, one set for every channel                                                                                |
| Adding a channel                              | `src/components/onboarding/add-channel.tsx`: the choice and its steps, open from anywhere                                        |
| Keys of outside services                      | `src/components/connections`, and where each value is found in `src/constants/connections.ts`                                    |
| Automations                                   | `src/components/automations`: how each part looks is in `parts.tsx`, one editor for all of them                                  |
| Stages and tags, shown and picked             | `src/components/labels.tsx`; their colours, and those of accounts, in `src/utils/colours.ts`                                     |
| Contacts, companies, deals, tasks             | `src/components/records`: their page, the line of time, what is edited where it stands                                           |
| A company's own service                       | `src/components/service.tsx`: its address and key, and what came back when it was tried                                          |
| Lists of the shop's own words                 | `src/components/word-list.tsx`: stages, tags, fields, changed and ordered where they stand                                       |
| Rail, side panel, app shell                   | `src/app/(protected)/_components`, pages listed in `_constants/nav.ts`                                                           |
| Logo in the app                               | `src/components/app-mark.tsx` (`AppMark`: the install's own, or ours), `brand.tsx`: `Logo`, `BrandMark`, `AppIcon`               |
| What an owner can change                      | `src/utils/palette.ts`, `src/stores/site.tsx`, `src/utils/picture-file.ts`, the Appearance page                                  |
| Logo files                                    | `public/brand/`                                                                                                                  |
| Favicons, app icons, manifest                 | `public/favicon.ico`, `public/brand/` (`icon.svg`, `apple-icon.png`, `icon-*.png`), named in `src/app/layout.tsx`, `manifest.ts` |
| Link previews                                 | `src/components/link-card.tsx` (theirs, drawn by `src/server/link-card.ts`), `public/brand/link-preview.png` (ours)              |
| Their sources and generator                   | `design/brand/`                                                                                                                  |
| Light and dark                                | `src/components/theme.tsx`                                                                                                       |

## Principles

1. **Calm, compact, quick to answer.** Agents keep the inbox open all day.
   The chrome recedes, the conversation is the brightest thing on screen, and
   a 13px interface fits more chats without feeling cramped.
2. **Clean before clever.** One ground, one white sheet, hairlines, and nothing
   that has to be looked past: no grain, no gloss, no badge that says what the
   row already says.
3. **Saffron means "look here".** The brand colour marks three things only:
   chats waiting on you, the AI, and the logo. When everything is quiet, the screen
   is almost colourless. Its palest wash (`brand-soft`)
   is the exception: what the shop wrote lies on it.
4. **Actions are ink.** Primary buttons are near-black in light mode and
   near-white in dark. They never compete with saffron for attention.
5. **Same work, every channel.** WhatsApp, Instagram, TikTok, email, Shopee and
   TikTok Shop are told apart by a small coloured dot or logo; layout and
   controls do not change between them.
6. **Only what is yours.** A channel shows once someone has added it. Until
   then it is nowhere but in "Add a channel".
7. **The AI is visible.** Anything the AI wrote carries its name and its saffron
   sparkles, and one switch says whether it is answering.
8. **Say it once, and only if it has to be said.** A page's name is in its bar
   and nowhere else. No sentence explains what the screen already shows: see
   [Copy](#copy), which every new screen is held to.
9. **Everything in its own shape.** A template looks like the message a customer
   gets, an FAQ like the exchange it is, a document like a sheet of paper. A
   table of "name, status, date" is what is left when nobody asked what the
   thing is.

## Logo

A lowercase **p** whose bowl is a speech bubble and whose stem is the
bubble's tail, beside the name set in Figtree ExtraBold, tracked −3.5% and
outlined. The mark sits at 1.15× the type size, centred on the word.

| File                                                | Use                                                   |
| --------------------------------------------------- | ----------------------------------------------------- |
| `palaloe-logo.svg`                                  | Logo on light backgrounds (ink)                       |
| `palaloe-logo-inverse.svg`                          | Logo on dark backgrounds (saffron mark, light word)   |
| `palaloe-logo-white.svg`                            | One-colour white, on photos or a coloured fill        |
| `palaloe-wordmark.svg`                              | The name alone, where the mark already appears nearby |
| `palaloe-mark.svg`, `palaloe-mark-saffron.svg`      | The mark alone                                        |
| `palaloe-app-icon.svg`, `palaloe-app-icon-dark.svg` | Ink mark on a saffron tile; saffron mark on night     |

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
install icons (192, 512, maskable) and the 1200×630 link preview. The mark
is defined twice, in that script and in `src/components/brand.tsx`; change
both.

## Colour

Light is a white sheet on a ground just off white; dark is graphite, the sheet a
step lighter than its ground. Every value is a CSS variable in
`globals.css` and a Tailwind colour of the same name (`bg-brand-soft`,
`text-subtle-foreground`).

### Surfaces and text

| Token               | Light     | Dark      | Use                                             |
| ------------------- | --------- | --------- | ----------------------------------------------- |
| `rail`, `sidebar`   | `#F7F7F5` | `#101012` | The ground: rail, side panel, conversation list |
| `background`        | `#FFFFFF` | `#18181B` | The page, a sheet on it                         |
| `card`              | `#FFFFFF` | `#1D1D20` | The composer                                    |
| `muted`             | `#F3F3F1` | `#232327` | Segmented controls, bars                        |
| `accent`            | `#F3F3F1` | `#232327` | Hover                                           |
| `sidebar-accent`    | `#EBEBE8` | `#212125` | Hover on the ground                             |
| `border`            | `#EDEDEA` | `#27272B` | Dividers                                        |
| `input`             | `#DEDEDA` | `#35353B` | Field borders                                   |
| `foreground`        | `#1A1A19` | `#EDEDEF` | Text, primary buttons, focus                    |
| `muted-foreground`  | `#5F5F5A` | `#A1A1A9` | Secondary text                                  |
| `subtle-foreground` | `#71716B` | `#8A8A93` | Placeholders, timestamps, labels                |

### Brand

| Token              | Light     | Dark           | Use                                       |
| ------------------ | --------- | -------------- | ----------------------------------------- |
| `brand`            | `#F5BE2E` | `#F5BE2E`      | Unread counts, AI switch, app icon tile   |
| `brand-foreground` | `#2A1F00` | `#221A00`      | Text on `brand`                           |
| `brand-soft`       | `#FDF3D4` | saffron at 13% | AI tint, "Draft with AI", our own bubbles |
| `brand-text`       | `#8A6200` | `#F3C85E`      | AI labels, how long a chat has waited     |

Saffron is not a button colour, a link colour, or a decoration. If a screen
needs a second accent, it does not.

### Status

Each status has a solid value (for text and icons) and a soft one (for the
fill behind it). Pair them: `bg-success-soft text-success`, as the `Badge`
variants do. Colour never carries meaning alone; the words say it too.

| Status        | Light     | Dark      | Meaning                                |
| ------------- | --------- | --------- | -------------------------------------- |
| `success`     | `#187A47` | `#3DBF7A` | Delivered, connected, done             |
| `warning`     | `#9A5B00` | `#F0A830` | Expiring, needs a look                 |
| `info`        | `#3451B2` | `#7C9CFF` | Neutral notes                          |
| `read`        | `#0A8FE8` | `#53BDEB` | The ticks of what was read: never text |
| `destructive` | `#C42F33` | `#EF5B60` | Failed, delete, escalated              |

On a solid status fill, text is the matching `*-foreground` (white in light;
near-black in dark, where the solid colours are light).

### Channels and charts

- **Channels** (`whatsapp`, `instagram`, `shopee`, `tiktok`): identity only,
  as a dot or a small logo. Never a large fill or a button.
- **Charts:** a colour stands for who, on every chart: `chart-customers`
  (stone), `chart-ai` (the accent) and `chart-team` (ink). They are told apart by
  lightness alone, so colour blindness changes nothing, and each has its name
  and number beside it. Amounts are ink; a pie is never the answer.

### Contrast

Checked against WCAG 2.2 AA (4.5:1 for text): body text 17.4:1 light,
15.0:1 dark; `muted-foreground` 6.4:1 / 6.9:1; `subtle-foreground` 4.9:1 on
white and 4.6:1 on the ground; `brand-text` 5.5:1 on white and 4.9:1 on its
soft fill; every status colour at least 4.8:1 on its soft fill. Check any new pair before using it.

## Type

- **Inter** sets the interface. **Figtree**, the wordmark's typeface, sets
  page titles, figures and display text. Both are self-hosted with their OFL
  licences in `src/styles/fonts/`.
- The interface reads at **13px** (`text-sm`), and at 15px in the hand. Tailwind's
  `text-sm` is redefined to 13/20 and a `text-2xs` (11/16) is added; under a finger
  they are 15/22 and 12/16, and `text-xs` 13/18.
- **Sentence case** everywhere: titles, buttons, menu items, labels. No
  uppercase with wide tracking.
- Numbers that change or line up (counts, times, money) use
  `tabular-nums`.
- `text-rendering: geometricPrecision` is set for everything, form controls
  too: without it Linux puts letters on whole pixels and 13px text looks
  unevenly spaced.

| Style                     | Class                                      | Spec                      |
| ------------------------- | ------------------------------------------ | ------------------------- |
| Display                   | `font-display text-display font-extrabold` | Figtree 800, 36/40, −3%   |
| The one number of a page  | dashboard, a campaign                      | Figtree 700, 60/56, −4.5% |
| Name of a thing           | an agent, a document                       | Figtree 700, 26/36, −3%   |
| Page title (in the bar)   | set by `Page`                              | Figtree 700, 19/28, −2%   |
| Name in a list of things  | an agent, a campaign, an account           | Figtree 700, 17/24, −2%   |
| Title 2 (dialog, section) | `text-h2 font-semibold`                    | Inter 600, 18/23, −1%     |
| Title 3 (card)            | `text-h3 font-semibold`                    | Inter 600, 15/20          |
| Body                      | `text-sm`                                  | Inter 400, 13/20          |
| Small                     | `text-xs`                                  | Inter 400, 12/16          |
| Tiny (times, counts)      | `text-2xs`                                 | Inter 500, 11/16          |

## Space, shape, depth

- **Spacing** is Tailwind's 4px scale. A page's bar, filters and rows all start
  at `--gutter` (24px, 16px on a phone), so everything lines up on one edge.
- **Control heights:** 36px in forms (`Button`, `Input`, `Select`), 32px in a
  bar or a dialog's foot, 28px inside rows. Under a finger 44, 40 and 36 to 40
  ([On a phone](#on-a-phone)).
- **Radius** (10px base): 5 badges, 8 controls, 10 menus and list rows, 14 the
  sheet and the drawers, 18 dialogs; avatars and pills are round.
- **Elevation:** `shadow-key` and `shadow-ink` for what can be pressed, a hair
  off the page; `shadow-lift` for what is selected; `shadow-panel` for the
  sheet; `shadow-elevated` for anything floating (menus, popovers, dialogs,
  drawers). Floating surfaces get no border: the shadow carries its own hairline.
- **Surfaces are flat.** No grain, gradient or hatching on them. The one pattern
  is `texture-dots`, a drafting sheet: behind an empty state, where a file can be
  dropped, and under a message that is only shown.

## The frame

The rail and the side panel lie on one ground, with no line between them, and the
page is a white sheet on it with 8px of ground around. From a tablet up the sheet
scrolls, not the window (`AppShell`); going back finds the place you left.
`--sheet-height` is the room a page has. A phone has another frame:
[On a phone](#on-a-phone).

In an inbox the conversation list lies on the ground and the open chat is the
sheet. What is selected on the ground is white with `shadow-lift`, and its icon
is filled.

## Pages

Every page outside the inbox is a `Page`: one bar, then the thing itself.

- **The bar** (56px, sticky) has the page's name once, then what narrows it
  (search, a filter, a period), then what you can do, the main action last. On a
  narrow window the middle part goes under it. Its hairline comes only once
  something has scrolled behind it. A page about one thing starts with the list
  it belongs to: "Campaigns / December sale".
- **A page of several things** shows them as what they are:

  | Things                  | Drawn as                                                                |
  | ----------------------- | ----------------------------------------------------------------------- |
  | Agents                  | faces, with how they say hello (`AgentFace`)                            |
  | Documents               | sheets of paper with their own words on them                            |
  | FAQs                    | a chat: the question comes in, the answer goes out                      |
  | Snippets                | what you type, and what comes out of it                                 |
  | Templates               | messages on a drafting board, variables marked                          |
  | Campaigns               | one dot for every person (`PeopleDots`), as dark as the message got far |
  | Connections, team       | a logo or a face, a name, where it stands                               |
  | Activity                | a sentence each, "Budi downloaded 1,204 contacts", under its day        |
  | Automations             | what happens: this on the left, an arrow, that on the right             |
  | Stages, tags and fields | their name and colour, changed where they stand                         |
  | Deals                   | slips on a board, stage by stage                                        |
  | Tasks                   | what to do with a ring to tick, under the day it is due                 |
  | Contacts, recipients    | rows: there are hundreds, and people compare them                       |

  A thing is opened by any part of it; what else can be done shows in its corner
  under the mouse (`RowMenu`), and the same menu opens under a right click anywhere on
  it (`group/row`). A chat in the list has one too (`ChatMenu`), held on a phone, and an
  icon on the rail lists its pages. Nothing is only in a right click. What is switched off is paler, never hidden.

- **A page about one thing** is a page to read and write on, not a form in a
  drawer: its name large, its text without a box until you are in it, and the
  facts about it in an aside without a line between. New ones are made on the
  same page.
- **Forms and settings** are `Section`s in one column in the middle (`narrow`). No
  wizard for what fits on one page. A form that makes a message shows it in the
  aside as it is written.
- **Saving** is in the bar for something new, and a `SaveBar` that comes up when
  something changed for what is there already. Switches say it at once.
- **No cards.** Nothing gets a border, a radius and a shadow to stand apart; space
  does it. The sheets of the documents page are paper, not cards. An automation has a
  border and no shadow: it holds two sides together that would drift apart without.

### Automations

One sentence in three parts, _when, if, then_, and the same three wherever it is seen.

- **On the page** the left side is the trigger with its conditions, the right what
  follows, in order. Each is drawn as itself: a word as the bubble it comes in, a post
  as its picture, an account with its logo, a message as the bubble it will be. Under
  it: how often it ran, or why it last failed, and its switch.
- **The editor** is one sheet with its name and "Save" always in sight. The nine triggers
  are all there to press. A condition or an action is added from a menu that only has what
  goes with the trigger, and taken off with its ×.
- **A condition is turned around** by pressing the word after its name: "any of" becomes
  "none of", "during" becomes "outside". No second kind of condition for "not".
- **Nothing is explained,** but for what looks like a fault: TikTok holds a message back, and
  "Tag added, if the stage is Lost" never runs for whoever moves someone to Lost. That one has
  the button that makes it what was meant.
- **A trigger is named as something that happens** ("Stage changed"), a condition as what is so
  ("Stage"): the same word for both made people pick the wrong one.
- **The same list, filtered,** is a channel's Comments page. There is no second editor.

### The company's own service

Tools, the reply check and webhooks all ask for the same thing in the same two fields
(`ServiceFields`): where it is, and a key it may want to see.

- **Tried where it is set up.** "Try it" shows what came back as it came, with its status and
  how long it took (`Tried`). Whoever wrote the service reads it like their own log.
- **How it goes is on its line:** how often it was used, or the red cross and why it failed. A
  webhook's page has the last ones sent, each with its text and "Send again".
- **A developer's word stands beside a person's:** "Won", and `deal.won` at the end of the line.
- **A key is shown once,** in a dialog a slip outside does not close.

### AI apps

- **Where one is let in** (`/connect`) looks like the sign-in page it often follows: the two marks
  with a dashed line between them, the app's name, and under it where it goes back to, which it
  cannot make up. Its mark goes by that address, never by the name it gives itself.
- **Two choices, and what they open.** The tiles are a role's: dark is to change, light to look at.
  One line only, for what cannot be taken back: that it can write to customers.
- **How to connect** is in the other app's own words, as a path: Connectors › Add › Add custom
  connector.

### Contacts, companies and deals

Each has a page, and all three are the same one (`RecordColumns`).

- **What happened is in the middle, what is known is down the side.** A narrow window shows
  one of the two at a time.
- **Nothing is a form.** A value is text until it is pressed (`InlineText`, `InlineNumber`, the
  pickers), Enter or leaving it keeps it, Escape does not, and what is empty says "Add". There
  is no "Edit" and no "Save".
- **The line of time** (`Timeline`) has one line for each thing, under its day: a sign, a
  sentence that begins with who did it, the clock. A chat is one line a day with its last
  words, and leads there. A note is the one thing in it with a ground of its own: someone
  wrote it to be read.
- **Names are as they were.** A stage that was renamed since is called what it was called then.
- **The board** has what is open. While a slip is carried, "Won" and "Lost" come up from the
  bottom; a finger picks one up by resting on it. What dragging does is in the slip's menu too.
- **A card says what comes next,** not how long it has been there: the next task's day, red
  once it is late.
- **What the AI or an automation made** has the sparkles.
- **"Fill in"** shows what the AI found as a list to keep or leave. It never writes over what
  someone entered, and leaves out what is known already.
- **A face is only shown where there are several:** on a team of one nothing says whose it is.

### The dashboard

One look, from top to bottom: how much came in, the conversation as a wave
(customers above the line, answers below it, a dot where it was quiet), then who
is waiting, where they write and when. It reads the same with twelve messages as
with twelve thousand. The numbers beside the wave are its legend. No boxes with
one number each.

### Status

`Status` is a Solar glyph and a word in the text's own colour. The shape says it
as much as the colour: a dashed ring has not started, a clock waits, a turning
ring is under way, two bars are paused, a full circle is done, a cross failed, a
struck ring is off. No coloured pills in lists.

### Numbers and dates

`src/utils/format.ts` and `<Time>`, nowhere else: "1,204", "3h ago", "24 Dec"
(the year only when it is another one), and the whole of it on hover, in WIB.

## Components

The primitives are shadcn/ui, restyled to the tokens. Rules for using them:

- **Button.** One `default` (ink) per view, for the main action. `outline`
  and `secondary` for the rest, `ghost` in toolbars and rows. `brand` only
  for AI actions ("Draft with AI"). `destructive` only to confirm a delete,
  inside the dialog that asks; the first button that opens it is `outline`.
- **Badge.** `outline` and `secondary` for tags; the soft fills only in the
  inbox, for who is answering. Elsewhere a status is a `Status`.
- **Stages and tags** are the shop's own words in its own colours. A stage is a dot and
  its name (`StageBadge`), a tag an outline with its name (`TagBadge`). Wherever one is
  shown on a contact it can be changed: `StagePicker`, `TagPicker`. The picker makes a new
  tag as it is typed, and its last line leads to where all of them are.
- **Fields.** Label above, error below, in words that say how to fix it. Help
  only for what people get wrong. Not "(required)" but "optional", on the few
  that are. Focus shows a darker border and a soft halo, never a colour.
- **Tabs** switch views of one thing (Mine / Unassigned / AI / All);
  `Segmented` picks one of a few in a form. Settings that apply at once use
  `Switch`.
- **Tooltips** are small inverted labels: the name of an icon button or a
  shortcut, not paragraphs. A paragraph belongs in a `Popover`.
- **Dialogs** have a Title 2, a sentence only when the title does not say what
  will happen, and buttons bottom right with the main action last.
  `ConfirmDialog` asks every "are you sure".
- **Toasts** are for what cannot be seen: not for a switch that has moved or a
  row that has gone.

## Sound

One phrase of three notes says the name: _pa_, _la_, _loe_. High, low, and up past where
it began (E, B, F sharp). It is played on an instrument of its own: a soft mallet on a
small wooden bar over a bronze kettle, every note a pair a few hertz apart that drift in
and out of each other, as in a gamelan, and the last note comes up from below like a
bubble. Every sound is a part of that phrase, so the app is known by ear.

| Sound       | What is played                          | When                                           |
| ----------- | --------------------------------------- | ---------------------------------------------- |
| `handover`  | the whole name                          | The AI gives a chat to a person                |
| `message`   | _la-loe_                                | Someone wrote, for whoever wants to hear of it |
| `ring`      | a tune of four bars, opened by the name | A customer calls                               |
| `ringback`  | two low notes, every four seconds       | Their phone rings                              |
| `connected` | three notes up                          | They pick up, or an account is linked          |
| `ended`     | two notes down                          | The call is over                               |
| `sent`      | the bubble alone                        | Your message is on its way                     |
| `delivered` | two taps on the wood                    | It is on their phone                           |
| `trouble`   | two dull knocks                         | It did not go out                              |

- **What comes often is quiet.** `delivered` is some 18 dB under `handover`.
- **Never for what is on the screen.** A message in the chat you have open is silent, and
  five messages in a row are heard once.
- **A new one is a part of the phrase, on the same instrument.** They are made by
  `apps/web/design/sound/build.ts`, which says how, and played by
  `components/notifications/audio.ts`.
- **What and how are two questions.** On the Notifications page each thing that happens has a
  banner and a sound of its own, in two columns, and every sound a button to hear it.

## Getting around

- **The rail** (56px) is on every page: the logo, the inbox of every channel,
  one logo for each platform someone added and a "+" to add another, the workspace
  (contacts, deals, tasks, automations, dashboard, AI, snippets), then find, settings
  and your picture. Every icon has a tooltip. Where you are is white, with its
  icon filled. What is opened once in a while (notifications, the guide, the source on
  GitHub) is in the menu on your picture, not an icon more.
- **It fits.** The logo and the foot of the rail stay where they are; the middle gets lower and
  closer in a low window (`low`), and only then scrolls, fading where there is more
  (`fade-edges`). With seven platforms all of it is there from 650px up: count again when
  something is added.
- **What waits** is one number, on the inbox: red for escalated chats, or saffron
  for unread ones when none are escalated. A channel gets a dot of the same
  colour, and its tooltip the numbers. On the tasks red is late, and saffron is for today.
- **The side panel** (`sidebar`) is a tree, like the channels of a server
  (`panel-tree.tsx`): an area's pages, each a row with its icon, and under it the
  latest things on it, seven at most. "+" makes a new one, and what stands at the
  end of a line is a few characters. In an inbox the conversation list takes its
  place, with the channel's other pages in a row of icons over it: nothing is found
  only behind a menu. An area with one page has no panel, and neither have two lists that are
  one press apart beside their name (people and companies, `isOnePage`). Pages of several kinds stand in segments
  with a small name over each, as in Settings and under AI.
- **Open source, in sight.** `GithubStar` is in the corner of the dashboard and of
  the sign-in page, with the stars when GitHub says how many.
- **On a phone** there is no rail and no panel, but a tab bar and a menu:
  [On a phone](#on-a-phone).
- **Pages are named after what someone looks for,** not after what they are made of: whoever
  wants another voice on the phone guesses "Calls". One subject to a page.
- **Find a setting** (`components/find.tsx`, Ctrl or ⌘ and K, first in a phone's menu) leads
  to a page or a part of one by any name for it. The names are in `constants/find.ts`, in
  English and Indonesian; a part is the `id` of its `Section`. A new setting gets a line there,
  with a wrong guess or two.
- A new page is one entry in `_constants/nav.ts`, with its icon in both weights and the
  `feature` a role has to open for it.

## Who may what

A role gives each part of the app one of three levels: none, view, edit (contracts,
`roles.ts`). It shows by what is there, never by a sentence about it.

- **None:** it is not in the navigation. Opened by its address, it says so and leads back.
- **View:** everything to read, nothing to press that would change it. `useCanEdit()` is
  false on such a page; `Page` leaves out its actions, `AddButton`, `RowMenu` and `SaveBar`
  are gone, a `Switch` stands still. A page asks for it itself only for controls of its own.
- **Across pages** ask `useMay()("contacts", "edit")`: the inbox lets you sort a contact.
- The API decides (`lib/access.ts`; each path of the CRM in `crm.access.ts`). What the web
  hides is a courtesy.
- **"Confirm it's you"** (`ProofDialog`) comes by itself over whatever is open when the API
  answers 428, and what was asked is then done after all (`utils/api.ts`). A page does
  nothing for it. On the API it is `proven` after `signedIn`, on what a stranger at an open
  laptop could keep an account with.
- **`AccessStrip`** is a role at a glance: a dark tile is to change, a light one to look at.
- **Which channels** a role works in stands above what it may do there, and is chosen nowhere
  else. Each account is one folded row (`PlacesOf`) with its servers (`DiscordPlaces`) or its
  groups and chats (`ChatPlaces`): hundreds of them stay out of the way until someone looks for
  one. It comes unfolded where something is closed, with that first. What is closed is struck through, and what is in it stands
  still with it.

## On a phone

A phone gets a layout of its own, not the desktop's made smaller. The same pages and
the same words, put where a hand expects them. Under 768px (`max-md:`):

- **A tab bar** at the foot (`tab-bar.tsx`, 56px and the phone's own margin): Inbox,
  Contacts, Deals, Tasks, Menu. It steps aside in a chat and while something is
  typed.
- **The menu** (`/menu`) is a page with everything else by name, in groups like a phone's
  own settings: you, the channels, the AI, settings, theme, sign out.
- **A page's name is large** on a tab. Everything under a tab has an arrow back in its
  place (`phoneBack` in `nav.ts`), and only the name in the bar: search and filters lie
  under it and go by with the page. Filters are a row to swipe along.
- **What makes a new one is a round plus** at the top right (`AddButton`). What saves is
  in the same place, by its word. There is no "Cancel": that is the arrow, or the pull
  down.
- **Whatever opens comes up from the bottom**, as wide as the screen: dialogs, sheets,
  menus, pickers, the menu of a message that is held. It has a grip, and is pulled down
  again, or tapped away, or left with the back button. The parts in
  `components/ui` do this by themselves (`data-rises`), so never build another.
- **Rows, not tables.** A face, a name, one line under it, and one thing at the end.
  What else can be done with it is in what opens.
- **A chat is the whole screen.** Its name opens the details. The reply box is one line:
  a plus with everything there is to send, what is written, and send. A swipe to the
  right answers a message.
- **It does not zoom.** The viewport says so and `touch-action` keeps to it. That is
  only fair while nothing has to be zoomed: text at 15px, fields at 16px (an iPhone
  zooms in on anything smaller), and pictures that grow when they are tapped.
- **The keyboard** takes its room from the chat, not from the reply box
  (`--view-height`), and does not come up before a field is tapped.

Two variants, and they are not the same. `max-md:` is the layout of a phone. `touch:` is
size, for any finger, a wide tablet's too: controls at least 40px, or `tap` on a small
one, which makes it easier to hit without drawing it larger. What shows on hover is
always there where nothing hovers. What a phone expects and a browser does not do is in
`components/touch.tsx`.

Check a new screen at 360px and at 390px, with a finger.

## Channels

- **Added, not offered.** `useAddedChannels` is the list everything reads: the
  rail, the filters, on a phone the picker over the conversation list. A channel nobody
  added is not shown greyed out or "not connected"; it is not shown.
- **One way in.** `useAddChannel().pick()` opens "Add a channel" wherever you
  are, and `setUp(channel)` goes straight to the steps of one.
- **No choice of one.** What can be kept to WhatsApp or Instagram (a snippet, a
  contact) asks which only when both are added (`useMetaChoice`).
- **Several of one.** An account with a neighbour on its platform has a tag, two or three
  letters on a bright colour (`AccountTag`), right after the logo: in the list of every
  channel, over a chat, wherever accounts are picked. On the rail they are behind one logo
  with their number in its corner (`RailPlatform`), so ten of them make it no longer: the
  list opens beside it under the mouse, and a press goes to the one that was open last. One
  on its own has no tag, and neither has a list of only one. The app picks letters and
  colour and never the same twice; pressing it in Connections changes them. These eight
  colours are the only bright fills there are, on accounts, stages and tags alike, and none
  of them is saffron.
- **Off is pale, and says so once.** An account nothing goes through (`canSend`) has its
  logo and tag faded, colour only just there. Its inbox says it isn't connected, with the
  button that puts it right, in one place at a time: beside the list, over the list where
  nothing is beside it, and in a chat where the reply would be written
  (`disconnected.tsx`).
- **Two WhatsApps, two logos** (`logoOf`). With Meta's blue mark it goes through Meta; without
  it is linked by its QR code, and can do less.
- **Discord looks like Discord** (`inbox/discord`). Its list is one server at a time: its name on top is
  the switch to the others (`ServerSwitch`), with what is unread in them. Under it the categories, each a small
  label with a hairline and room above it, so that it is never taken for a channel; each channel in
  darker letters with the sign Discord has for it, its threads on a line under it; private chats are a tab
  beside it. A search, and "Only unread", look in every server. New things make a name bold, with the count at the end. A forum opens as a list of its
  posts where a chat would be. A channel is everyone's, so nobody takes it or ends it. A program's
  card keeps the line in its own colour: the one colour in a bubble that is not ours.
- **Where everyone reads along, the reply box says so** ("Reply for everyone to read…", Threads), and a
  message leads to where it stands ("Open in Threads").
- **The sample shop's do not count.** Its chats are in the inbox; nobody added
  its accounts.

## Keys

Whoever connects a service may never have seen an API. Nothing asks them to open a
file, a terminal or a manual.

- **Every value says where it is.** On the right of a field's label stands the
  other site's own name for the place ("App settings, Basic"), and it links to that
  very page, inside their app once its ID is filled in. In `constants/connections.ts`,
  from the site's own documentation; never a guessed address.
- **Another way in is another tab,** not another field: an email address is at Gmail, at
  Resend, at Mailtrap or elsewhere, and each asks for its own two or three things. Whoever
  has a key is never asked for a password.
- **Ask only what cannot be found out.** The number, its name, whose account it is and
  the webhook come from the service. A question that only some have to answer (which
  number, a PIN) appears when it does.
- **Checked before it is kept,** and a mistake is told at its own field, in words that
  say what to do: "Generate the token again with … ticked".
- **Steps tick themselves off** and lose their words when they do. Once a service works,
  its keys fold away behind "Change the keys".
- **A secret is seen once,** by the one who pastes it. After that it is eight dots and
  its last four characters.

## Inbox patterns

There is one inbox. `/inbox` shows every channel, and a channel's own page is
the same inbox filtered to it. What differs per channel (whether replies can
quote, the files it takes, when replies are closed) is data in
`src/components/inbox/channels.tsx`; no channel draws its own list or thread.

- **Three columns:** conversation list (328px), thread, customer details
  (288px, from 1280px up; a sheet below that) with their deals and tasks. Under 1024px the list and the
  thread take turns, and on a phone the back button goes from one to the other.
- **What matters stays put.** Lists and chats go by behind what holds them
  together: whom the chat is with, the day, the face of who is speaking in a group,
  the reply box, "Today" and "Yesterday" in the list. Bars over content are a blur of
  the ground, with a hairline only once something is behind them; the reply box floats
  (`shadow-float`).
- **Conversation row:** avatar (a picture, or initials on a pastel of a stable
  hue), name, last message, time. The corner of the avatar is the channel, when
  the list holds more than one. A red mark says it was escalated, a tick that it
  has ended, and an ended chat is grey. Ticks before the message say it was ours.
  Stage, tags and who is answering are in the chat, not in the list, and are changed
  there, in the details beside it.
- **Unread** is a saffron count of what the customer wrote since anyone on the
  team opened the chat or the AI answered it. It is the team's, not each
  person's: once one of you has read it, it is read. In the chat a line marks where
  the new ones begin.
- **Waiting on you** means the customer wrote last and the AI is not
  answering. The name goes to 600 and the time becomes how long they have
  waited, in `brand-text`. A group never waits: people there talk to each other.
- **Selected row:** white on the ground, no accent bar.
- **Messages have sides,** the way everyone knows them from their phone: customers left
  on `muted`, the shop right on `brand-soft`, a wash of the install's own colour. No
  borders and no shadows. Messages in a row from one person hang together: the corners
  between them are nearly square, and only the last says when. The text is 14px, 15 on a
  phone, in a column no wider than it reads (47rem).
- **A file says one thing under its name:** "Open file", what is odd about it, or
  "Malware". An amber shield asks before it opens, a red one stays shut, and what was found
  is behind its info mark (`attachment-card.tsx`, `SCAN_REASONS`). While all is well nobody
  is told that it was checked.
- **A link that looks like a trap** has the same two shields and colours in the text, and
  asks first with the reason and its real address (`chat-link.tsx`, `lookAtLink`).
- **Actions** appear beside a message on hover; a right-click or long press opens the
  same menu. What cannot be done any more, such as editing after 15 minutes, is not
  in it.
- **Not text?** A contact, place, poll, order or voice message has a shape of its own
  (`native-card.tsx`, `voice-note.tsx`), and is sent as the platform's own kind of
  message, never as a picture or a line about it. What a channel has none of is not
  offered on it.
- **An email** is a message like any other, without what it quotes: that is in the chat
  already. Its subject is a line over it, where another one begins. "Original" shows how
  it was laid out, in a frame that runs nothing and loads no pictures unasked. In its
  reply box Enter starts a new line, and Ctrl with it sends.
- **A call** is on top of whatever page you are on, as a card that is as small as it can be:
  who, how long, mute, hang up. Red only hangs up or declines, and green only answers.
  Afterwards it is a message in the chat, with what the AI and the customer said folded
  into it.
- **Pictures of people** come from the platform and are kept small in our database, so
  they do not come and go. Whoever has none keeps their initials.
- **Delivery** is a tick after the text. A failure is a line of words under
  the message, never only an icon.
- **Names:** your own replies need none; a colleague's say their name, ones sent
  outside Palaloe say "The team", and what nobody typed says "Automation". In a group everyone has theirs, in the colour of
  their avatar.
- **The AI** signs with the install's name, "Palaloe AI", and saffron sparkles. Under an answer,
  "Based on" lists the FAQs, documents and lookups it used, each a link.
  "Correct answer" is with the other actions of the message; once used, a green
  "Corrected" stays under it.
- **Draft with AI** fills the reply box and never sends. While the text is the
  AI's, a line under it says so, with its sources and an "Undo". What it did
  not know is left in [square brackets].
- **Hand-off:** where the AI stopped, a quiet note says so and gives its
  reason, which also opens the details panel, marked as written by the AI.
- **Who answers** is one switch in the composer, "AI replies". The header
  holds the one next step: "Take over" while someone else or the AI has the
  chat, "End chat" while you have it, "Reopen" once it has ended. On a phone
  both are over the reply box, under the thumb. Ending keeps
  the messages and offers an undo; deleting them is in the menu, in red, and
  asks first.
- **Closed replies** say why above the reply box and what to do instead. The
  box stays, disabled. An account that was signed out or lost its token closes its chats
  by itself, with "Scan again" or "Connect again" for who may, and opens them when it
  is back. Someone who may only read has no box at all.
- **Escalated** is red, not saffron: it is a problem, not news.
- **Drafts** stay with their chat when you open another.

## First run

Someone who just installed Palaloe has no account, no channel and no chats.

- **One step at a time.** The first page makes the owner, then Get started opens
  the first step that is not done. Steps read the real state and tick
  themselves off: there is no box to tick, and nothing to click "Done" on.
- **Optional steps say "optional".** The menu on your picture has the guide until every
  step is done; Settings always has it.
- **Look before you connect.** The sample shop is offered wherever an empty
  inbox is explained. While it is open, a strip above every page says so.
- **Setting up a channel** is one drawer, `ChannelSetupSheet`, wherever it opens:
  numbered steps, lines to copy with what can be filled in filled in, and only
  the variables this server is still missing.

## Empty states

`EmptyState` is a Bold Duotone icon on dots, a few words, and the one thing to do. The sentence under
the title is for what the title and the button leave open; most need none. First
find out which kind of empty it is:

| Empty because                     | Say                      | Offer                                                      |
| --------------------------------- | ------------------------ | ---------------------------------------------------------- |
| Nothing can arrive yet            | That no channel is added | "Add a channel", or the setup of that one (`ConnectFirst`) |
| Nothing has arrived yet           | Where it will come from  | A way to try it, such as writing to yourself               |
| Nobody has made one yet           | What it is good for      | "New …", and examples to start from (`Starters`)           |
| The search or filter fits nothing | That it is the filter    | "Clear filters"                                            |
| The work is done                  | "All caught up"          | Nothing                                                    |

- **Never offer a dead end.** A button that leads to a form that cannot be
  finished is replaced by what is missing, in the page's header too.
- **No wall of zeros.** Before the first chat, the dashboard is one line.
- **Off is not empty.** While the AI has no model, `AiOffNotice` says so above
  its pages and leads to where one is connected.
- **Examples hold no facts.** What only the shop knows is left in [square
  brackets].

## Icons

- **[Solar](https://www.figma.com/community/file/1166831539721848736)** by 480
  Design, by name (`<Icon icon="solar:inbox-linear" />` from
  `@/components/icon`), as drawn. Three weights, each with one job:
  - **Linear** everywhere.
  - **Bold** for where you are (the filled icon on the rail and in the panel),
    for what is settled (done, failed, escalated) and for "…".
  - **Bold Duotone** where there is room for one: empty pages, errors, notices.
- It is CC BY 4.0: keep the credit in the README.
- AI providers' marks are Simple Icons and Boxicons, in ink, all of them.
- They are in the app, not fetched from Iconify's servers, so none pops in and
  no install calls out. After using a new one, run `bun design/icons.mjs`; a
  test fails until you do.
- 16px in buttons, menus and fields; 18px in the side panel; 20px on the rail;
  14px inside badges and dense rows; 40px on an empty page.
- Icon-only buttons always have an `aria-label` and a tooltip.
- **On the rail** the channels are their own logos, never an outline in ink: an outline
  cannot be told from the next. They are softened
  (`SOFT_LOGO`), and in full colour under the mouse and where you are, so a column of them
  stays calm. One that is off is grey.
- **Channel logos** are the platforms' own marks (`logos:whatsapp-icon`,
  and `brand:instagram`, `brand:tiktok`, `brand:shopee`, `brand:tiktok-shop` drawn in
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
the rail, "Theme"; until they do, they see what the owner chose.

**Light is the default.** Check every screen in both.

## Copy

- Plain, warm, short. Say what happened and what to do next: "Can't reach
  the server. Check your connection and try again."
- **Cut first.** If the screen still works without a sentence, it goes. Two lines
  of help are a sign that the control needs another name.
- **No descriptions** under a page's title, a section's or an empty page's. A label, an
  example in the field, or the thing itself drawn small says it.
- **A sentence stays only where leaving it out costs someone** money, data, an account or an
  hour of looking: "WhatsApp can block a number that writes to many strangers", what a
  delete takes along, what a refusal means and where to fix it. Then it is one, and short.
- **Before a screen is done, read every word on it** and take out each one that the
  control, the icon or the line next to it already says.
- Sentence case, no exclamation marks in the interface, no jokes about the
  name. The pun is in the name only.
- **Every word is there in each language** (`src/i18n`, and [Words](CONTRIBUTING.md#words)). A
  sentence is a third longer in some: give a label room to grow, let a button's text keep to one
  line, and look at the screen in Indonesian too, at the width of a phone.
- **In Indonesian** the reader is "Anda", and only where a sentence needs someone. What the trade
  says in English stays so: chat, inbox, deal, template, key, domain. Buttons are the bare verb:
  Simpan, Hapus, Sambungkan.
- Sample data in screenshots and marketing is labelled as sample data.

## What an owner can change

Under Settings, Appearance, without touching the code: the name, the logo, the
accent, the mood (the tint of everything around the page), the corners, and the
theme and the language people start in. Whatever they pick:

- **The layout stays.** Nothing moves, grows or goes away.
- **Text stays readable.** `src/utils/palette.ts` works the other shades out from
  the accent until each has its contrast (`tests/palette.test.ts`). A new token
  that follows the accent or the mood is added there, in both themes.
- **Saffron in this file means the accent.** Use the tokens (`brand`,
  `brand-soft`, `brand-text`), never the hex.
- **A logo** is redrawn by the browser as a small PNG, whatever was uploaded.

For a fork: `APP_NAME`, its tagline and `REPOSITORY` in `src/constants/brand.ts`,
the paths in `src/components/brand.tsx`, the files in `public/brand/` and
`design/brand/og-image.svg`; then run `bun design/brand/build.mjs`. Whose privacy
policy it is comes from the environment: `OPERATOR_NAME` and `OPERATOR_EMAIL`.

## On purpose

- **The message in a preview** (WhatsApp and Instagram) keeps the platform's own
  colours: it shows what the customer will see. What it lies on is ours.
- **Times** outside the inbox are in WIB (UTC+7), and say so. The inbox and when a task
  is due use the reader's own time zone.
