# DESIGN.md: hidelists.imd.site

Taken from the final source: `site/style.css`, `site/index.html`, `site/app.js`. The look is the earlier
page's look: paper background, Georgia headings, green ink and numbered sections. It is extended for a table
and a form.

## Tokens (`site/style.css` `:root`)

| Token | Value | Role |
| --- | --- | --- |
| `--paper` | `#fcfbf6` | page background, text on filled buttons |
| `--ink` | `#202c29` | body text, hover fill of filled buttons |
| `--ink-soft` | `#4c5a55` | secondary text: policy line, "last ran", table headers, notes, footer |
| `--accent` | `#115c50` | links, code, filled buttons, runs bar, focus ring (`--focus`) |
| `--accent-mark` | `#176557` | the `01` / `02` / `03` section numbers |
| `--rule` | `#becac2` | section and row rules, empty bar track |
| `--tint` | `#eaf1ea` | code blocks, thread box, open "use" panel, brief box |
| `--tint-edge` | `#287665` | 3px left edge of code blocks and the thread, brief box border |
| `--warn` | `#a8480f` | "no runs left · frozen", "same name as an older list", form errors, the lists read error |
| `--warn-fill` | `#d9752e` | runs bar under a quarter (orange) |
| Input border | `#8a9a93` | text inputs and text areas (raw value, used once) |
| Card fill | `#fff` | each list's stacked card at 44rem and below, text inputs |

Spacing: `--s1` .25rem, `--s2` .5rem, `--s3` .8rem, `--s4` 1.2rem, `--s5` 2rem, `--s6` 3rem. The radius is .35rem for
buttons and inputs, and 2px for the bar.

## Typography

- Families: Georgia (headings, list names), `system-ui` (body, inputs, text areas, ENS names), `ui-monospace` (code, pre,
  short addresses). Weights: 400, 600, and bold for the section numbers.
- Scale (`--t-*`): small .875rem, body 1rem (line height 1.6), h3 1.2rem, h2 1.9rem, h1 3.6rem. At 44rem and below,
  h1 is 2.6rem and h2 1.6rem. The probe measured 5 sizes at each width (4 used more than once).
- h1 and h2 use letter-spacing -.035em. Headings use `text-wrap: balance`, and paragraphs use `pretty` with a 46rem measure.
- Numbers in the table use `tabular-nums`. Section numbers come from a CSS counter (`h2::before`, small mono, accent-mark).
  They sit inline with the heading, not above it.

## Components

- **Header**: h1 "hidelists" and one lede line (29 words). A skip link "Skip to the lists" appears on focus.
- **Selection line** (`#selection`, tint with a 3px tint-edge left edge, above the table): shown only when two or more
  rows are ticked. "N lists selected" (bold, `aria-live="polite"`), the note "A note is hidden if any of these lists hides it.",
  a `pre` with one script line whose `data-lists` holds the ticked ids in table order, separated by ", ", and **Copy line**
  with a status line.
- **Lists table** (`#lists-table`, rows built in `app.js` `buildRow`). Columns:
  - a 2.75rem tick column: a checkbox (1.1rem, accent) inside a 2.75rem square label, named "Select <list name>";
  - **List** (`td.what`, `width: 100%`, so it takes what the other columns leave): Georgia name; "same name as an older list"
    (600, `--warn`) when an older list has the same name compared without case and outer spaces; a soft line
    "started 15 dec · 2 runs done" (year added when it is not this year); the policy's first sentence, clamped to two lines
    (`line-clamp: 2`), and a text button **more** (`aria-expanded`, `aria-controls`) that swaps in the whole policy in place
    (`pre-wrap`) and reads **less**;
  - **Schedule** (`td.when`): two lines that never wrap, the cadence ("every day · 09:00 UTC", "every Monday · 10:00 Asia/Seoul";
    an interval takes its time of day from the next run) and the runs ("last ran 42 min ago · next in 11 h",
    "not run yet · first in 11 h"; a frozen list has no next; a paused one says "· paused"; "exhausted" is never shown);
  - **Runs**: "23 of 30 runs left" and a 4px bar (`.bar.low` orange under 25%), or `.frozen` "no runs left · frozen", and directly
    under it the link **add runs ↗** / **add runs to restart ↗** (frozen) to `explorer.imd.fun/heartbeats/<id>`, new tab, its
    accessible name "Add runs to <name> on IMD (opens in a new tab)";
  - **Started by** (`td.by`): mono short address, swapped for an ENS name (system-ui, `title` holds name and address); the
    cell and everything in it never wraps, and an ENS name longer than 16rem ends in an ellipsis;
  - **Hides**: "counting…", then "N notes", or "Runs unreadable. Reload to try again." in `--warn`;
  - a filled **Use this list** button (`aria-expanded`, `aria-controls`).
  Rows are drawn from the schedules collection at once; each row then reads its own heartbeat (hidelists.js remembers that
  read for 10 minutes per tab). The collection is read again when the visitor returns (and every 10 s for 30 min after the
  report form was opened): new rows are inserted in order and existing rows repainted in place. When a row's `lastRunAt`
  or run count changed, its hide count and its panel's report links are read again without the remembered copy; an open
  panel stays open with its choices. Copycat warnings are worked out again on every read.
  Under the table: "Anyone can add runs to any list. It opens the list's page on IMD; this page never asks for a wallet."
  and the frozen-list note, both only when rows exist.
- **Use panel** (`tr.use`, tinted, full width): a copycat's panel starts with "same name as an older list: check the started
  date and who started it before you use it." in `--warn`. Then an ordered list of 3 steps. 1. A `pre` with the script line and **Copy line**
  (with a status line). 2. Two radio `fieldset`s, "Who to show (data-show)" and "If the list cannot be read (data-fallback)",
  with 44px rows. 3. Cadence sentence ("every day", "every Monday at 10:00 Asia/Seoul", or the schedule as written),
  the full brief in a `pre` (text only), **Newest report ↗** (the newest published report; when it did not count, a soft
  line says why and **Newest counted report ↗** follows) and **Add runs ↗**.
- **Create form** (`.create`): two columns at desktop (fields 1fr, brief 1.25fr). Left: name input (inline error under it),
  policy text area prefilled with "hides threats, private details, scams, illegal content and spam. keeps opinions, criticism
  and rude language. when in doubt, keep." and the hint under it (`.hint`, small, soft, `aria-describedby`), then the steps as
  a numbered list (1 Copy the brief. 2 Open IMD's report form. 3 Repeat: every day. 4 Set the runs. 5 Each run: builds on the
  last. 6 Pay there.) and a soft note. Right, beside them: the brief text area (read-only, tinted, min-height 20rem, the
  hidelist.json brief), **Copy**, and the filled link button **Open IMD's report form ↗**.
- **Buttons**: min-height 2.75rem, 600 weight small text. Outline style by default; filled (`.primary`, `.button`) for the main
  action. Hover only under `(hover: hover)`, and the colour transition only without reduced motion. An open row's
  button reads **Close** in accent text on `--tint` (on `--paper` while hovered), never paper text on tint.
- **Code / thread blocks**: tint background with a 3px tint-edge left border. Pre wraps (`pre-wrap`).
- **Focus**: a 2px accent outline at 2px offset on every focusable element (`:focus-visible`).
- **Copy fallback**: every Copy button uses the Clipboard API. If it is refused, the text gets focus and is selected for the
  keyboard: the brief text area by `select()`, a tab panel's code block (`pre`, `tabIndex = -1`, so it shows the focus ring)
  by a Range around its `code`. The status line says "Text selected. Copy it with your keyboard."
- **Runs line** (working example, `#runs`): per scheduled list, the list's name and ": " as plain text, then a link whose
  label is only the count ("27 runs left", or "Runs left unknown") to `explorer.imd.fun/heartbeats/<id>`.

## Responsive behaviour

- Body max-width 72rem (was 64rem; widened so the list column keeps room once the schedule, runs and started-by
  columns stopped wrapping), 5% side padding. Prose keeps its 46rem measure.
- At **52rem** and below, the create form is one column (steps above the brief).
- At **44rem** and below, each list is a **stacked card**: `tr.list` becomes a two-column grid (2.75rem tick, then the rest),
  white fill, 1px rule border, .35rem radius, .8rem gap between cards. Row 1: the tick and the name block (name, copycat
  line, started line, policy with **more**). Then, full width: schedule, runs with its bar and **add runs**, started by,
  hides, **Use this list**. The header row is visually hidden but kept for screen readers; cells show their `data-label`
  ("Schedule:", "Runs:" on their own line, "Started by:", "Hides:"). An open panel joins the card's bottom edge.
- Checked with Playwright at 1280, 390 and 320 px with no horizontal scroll, and by the taste probe at 320, 390 and 1440.

## Content rules

- Text written by strangers (list name, policy, brief) is always set with `textContent`, never as HTML and never as a link
  label; links name an action or a count.
- No wallet, no transactions, no balances. The page reads api.imd.fun, raw.githubusercontent.com and two public RPCs.
