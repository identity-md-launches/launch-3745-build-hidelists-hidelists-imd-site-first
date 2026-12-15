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
| `--warn` | `#a8480f` | "no runs left · frozen", form errors, the lists read error |
| `--warn-fill` | `#d9752e` | runs bar under a quarter (orange) |
| Input border | `#8a9a93` | text inputs and text areas (raw value, used once) |

Spacing: `--s1` .25rem, `--s2` .5rem, `--s3` .8rem, `--s4` 1.2rem, `--s5` 2rem, `--s6` 3rem. The radius is .35rem for
buttons and inputs, and 2px for the bar.

## Typography

- Families: Georgia (headings, list names), `system-ui` (body, inputs, text areas), `ui-monospace` (code, pre,
  short addresses). Weights: 400, 600, and bold for the section numbers.
- Scale (`--t-*`): small .875rem, body 1rem (line height 1.6), h3 1.2rem, h2 1.9rem, h1 3.6rem. At 44rem and below,
  h1 is 2.6rem and h2 1.6rem. The probe measured 5 sizes at each width.
- h1 and h2 use letter-spacing -.035em. Headings use `text-wrap: balance`, and paragraphs use `pretty` with a 46rem measure.
- Numbers in the table use `tabular-nums`. Section numbers come from a CSS counter (`h2::before`, small mono, accent-mark).
  They sit inline with the heading, not above it.

## Components

- **Header**: h1 "hidelists" and one lede line (29 words). A skip link "Skip to the lists" appears on focus.
- **Lists table** (`#lists-table`, rows built in `app.js` `buildRow`). Columns: List (Georgia name + soft policy line),
  Schedule (cadence + "last ran 6 h ago", plus the status when not active), Runs ("23 of 30 runs left" + a 4px bar, `.bar.low`
  orange under 25%, or `.frozen` text at zero), Started by (mono short address, swapped for an ENS name when it resolves),
  Hides ("counting…", then "N notes", or "Runs unreadable. Reload to try again." in `--warn` when that heartbeat's
  bounded read fails), and a filled **Use this list** button (`aria-expanded`, `aria-controls`). Rows are drawn from the
  schedules collection at once; each row then reads its own heartbeat once. The collection is read again when the
  visitor returns to the page (and every 10 s for 30 min, while visible, after the report form was opened): new rows are
  inserted in order, existing rows are repainted in place, so an open panel and the create form keep their state. At table widths the column headers, short
  owner addresses and note counts never wrap (`white-space: nowrap`); ENS names and policy text do.
  The status line above it is a `role=status` line ("Reading heartbeats…", "N lists on IMD.", "No lists yet.", read error in `--warn`).
  The frozen-list note under the table shows only when rows exist.
- **Use panel** (`tr.use`, tinted, full width): an ordered list of 3 steps. 1. A `pre` with the script line and **Copy line**
  (with a status line). 2. Two radio `fieldset`s, "Who to show (data-show)" and "If the list cannot be read (data-fallback)",
  with 44px rows. 3. Cadence sentence ("every day", "every Monday at 10:00 Asia/Seoul", or the schedule as written),
  the full brief in a `pre` (text only), **Newest report ↗** (the newest published report; when it did not count, a soft
  line says why and **Newest counted report ↗** follows) and **Add runs ↗**.
- **Create form** (`.create`): two columns at desktop (fields 1fr, brief 1.25fr). Name input (inline error under it),
  policy text area (prefilled), brief text area (read-only, tinted), **Copy**, a filled link button **Open IMD's report form ↗**,
  and the paste instructions.
- **Buttons**: min-height 2.75rem, 600 weight small text. Outline style by default; filled (`.primary`, `.button`) for the main
  action. Hover only under `(hover: hover)`, and the colour transition only without reduced motion. An open row's
  button reads **Close** in accent text on `--tint` (on `--paper` while hovered), never paper text on tint.
- **Code / thread blocks**: tint background with a 3px tint-edge left border. Pre wraps (`pre-wrap`).
- **Focus**: a 2px accent outline at 2px offset on every focusable element (`:focus-visible`).

## Responsive behaviour

- Body max-width 64rem, 5% side padding.
- At **52rem** and below, the create form is one column.
- At **44rem** and below, the table becomes stacked blocks. The header row is visually hidden but kept for screen
  readers, each cell shows its label from `data-label` ("Schedule:", "Runs:", …), and the button sits under the row.
  The top padding shrinks to 2rem.
- Checked with Playwright at 1280, 390 and 320 px, with no horizontal scroll, and by the taste probe at 320, 390 and 1440.

## Content rules

- Text written by strangers (list name, policy, brief) is always set with `textContent`, never as HTML and never as a link.
- No wallet, no transactions, no balances. The page reads api.imd.fun, raw.githubusercontent.com and two public RPCs.
