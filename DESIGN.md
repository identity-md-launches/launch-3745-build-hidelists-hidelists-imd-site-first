# DESIGN.md: hidelists.imd.site

The source of truth is `site/index.html` (inline `<style>`, lines 8 to 28). It is the goal's final
report's file, pinned by sha-256 `5b901a14…0c18`, so the values here describe the shipped page
exactly. There is no framework, token file or web
font. Copy the values below for a page that belongs with this one.

## Overview

hidelists is read by site builders and list maintainers who want to filter onchain messages. The
page reads like a short technical note: one narrow column, a serif display face for headings and a
system sans for prose. Code, refs and the live thread sit in pale green tinted blocks with a dark
green rule on their left edge. The product comes first: after a one-line intro, section 01 is the
live, filtered thread. Setup and reference sections follow in task order. The page uses no images,
no icons and no motion.

## Colors

All colors are hex literals in `site/index.html`. There are no custom properties.

| Role | Value | Where |
| --- | --- | --- |
| Page background | `#fcfbf6` | `body` (line 9) |
| Text | `#202c29` | `body` (line 10) |
| Accent: links, code, counts line | `#115c50` | `a, code, #counts` (line 18) |
| Section numbers | `#176557` | `h2::before` (line 15) |
| Tinted block surface | `#eaf1ea` | `pre, #thread, #policy` (line 21) |
| Tinted block rule | `#287665`, 3px | `border-left` (line 21) |
| Dividers | `#becac2`, 1px | `section` top border (line 17), between notes (line 24) |

I computed WCAG contrast from these hex values (`test/scratch/static-review.mjs`); these are not
browser measurements. `#202c29` on `#fcfbf6` is 13.94:1, and on `#eaf1ea` 12.57:1. `#115c50` on
`#fcfbf6` is 7.59:1, and on `#eaf1ea` 6.84:1. `#176557` on `#fcfbf6` is 6.68:1. The block rule
`#287665` on `#eaf1ea` is 4.72:1. The dividers (`#becac2`, 1.63:1) are decorative only. No browser
ran in this job, so rendered contrast was not measured. There is no dark theme and no status colour.
Errors use the same accent counts line.

## Typography

| Role | Family | Size | Weight | Line height | Tracking |
| --- | --- | --- | --- | --- | --- |
| Page title `h1` | `Georgia, serif` | 3.6rem (57.6px) | bold (UA) | 1.15 | -0.035em |
| Section `h2` | `Georgia, serif` | 1.9rem (30.4px) | bold (UA) | 1.15 | -0.035em |
| `h3` (Example policy) | system-ui (UA h3 styles) | 1.17em (UA) | bold | 1.6 | normal |
| Body, list items, notes | `system-ui, sans-serif` | 1rem | 400 | 1.6 | normal |
| Code, refs, `pre` | `monospace` | 0.9rem | 400 | 1.6 | normal |
| Counts line `#counts` | system-ui | 0.9rem | 600 | 1.6 | normal |
| Section number `h2::before` | `monospace` | 0.9rem | bold | | normal |

The source declares 5 sizes (14.4, 16, 18.72 for the browser's default `h3`, 30.4 and 57.6px), 3
families and 3 weights (400, 600, bold). The previous job's probe counted the same 5 rendered
sizes.
Monospace is only for code and refs. `body` sets `overflow-wrap: anywhere`, so long hex refs and
addresses wrap inside the column instead of scrolling sideways. Notes and the policy use
`white-space: pre-wrap` (line 22). Notes get `dir="auto"`. No font files ship: Georgia, system-ui
and monospace come from the reader's system, so the exact faces vary by platform.

## Layout

- One column: `body { margin: auto; max-width: 46rem; padding: 3rem 5% 5rem }` (line 9). There are
  no breakpoints. The column fills the viewport up to 46rem (736px) and is centred above that.
- Sections are separated by a 1px top rule, `margin-top: 2rem` and `padding-top: 1.6rem` (line 17).
  `main { counter-reset: section }` numbers the `h2`s 01 to 05.
- Lists: `padding-left: 1.25rem`, items `margin: .55rem 0` (lines 26 and 27).
- The previous job measured this style block in Chromium, with the same content above the thread.
  There was no horizontal scroll at 320, 390 or 1280 px. The live thread started 409px from the top
  at 390x844, 358px at 1280x800 and 470px at 320, so it was on the first screen at all three widths.
  This job's changes all sit below the counts line. No browser could run here, so these figures were
  not re-measured.
- The layout uses physical properties (`padding-left`, `border-left`) and has no RTL mirror.

## Elevation & Depth

Flat. The page has no shadows. Depth comes only from the tinted surface `#eaf1ea` with its 3px left
rule, and from 1px dividers. No element has both a border box and a shadow.

## Shapes

The page uses no border radius. The repeated shapes are the left rule on tinted blocks and the
full-width top rule on sections.

## Components

These are patterns in `site/index.html`, not a component library.

- **Tinted block** (`pre`, `#thread`, `#policy`, line 21): `padding: 1rem`, `#eaf1ea` background,
  3px `#287665` left rule. Use it for code, quoted policy text and the live thread.
- **Live thread** (`#thread`, lines 39 to 43): `aria-live="polite"`. Notes are `<p>` elements in
  `#notes`, set with `textContent` and `dir="auto"` (lines 166 to 170), separated by 1px rules. The
  counts line `#counts` (0.9rem, 600, accent) follows. Below it, `#runs` (line 42) is filled by
  `hidelists.drawRuns()` (line 89). For a scheduled list it shows "N runs left" and links to
  `https://explorer.imd.fun/heartbeats/<schedule id>`. For the unscheduled example it stays empty
  and takes no space (`#thread p { margin: 0 }`). The reader tries PublicNode, then dRPC, with a
  12-second limit per call, and rejects malformed `target()` words and empty logs at linked blocks
  (lines 104 to 129). The thread has these states:
  - Loading: "Reading notes…"
  - Loaded: the notes, then `hidelists.line()` output such as "1 note hidden: spam"
  - Empty: "No notes yet."
  - Both RPCs down or invalid: "Could not read the thread. Reload to try again."
  - List missing: "list skipped: lists/example.json"
- **Numbered section** (`section > h2`, lines 14, 15 and 17): the counter prefix is set in CSS, so
  headings stay plain text in the source.
- **Links** (lines 18 and 19): the accent colour, underlined with `text-underline-offset: .18em`.
  Focus uses the browser's default outline; Chromium computes it as `outline: auto 1px`.
- **hidelists.js line** (`.hl-line`, inserted by `site/hidelists.js` into sidenotes.js threads): it
  is unstyled, so it inherits the host page's styles. It holds one `<p>` of counts and one `<p>` of
  runs-left links when a list has a schedule. While a thread waits for the filter, the script sets
  `hidden` on it. After about five seconds with no hook, it shows the thread again with a plain
  "unfiltered" warning.
- **Setup snippet** (`pre`, lines 49 to 52): uses root paths (`/hidelists.js`,
  `/lists/example.json`) for a site that serves these files itself. The copy above it (line 48)
  says to use full HTTPS URLs and cross-origin reads for files hosted elsewhere.

## Do's and Don'ts

- Start a new page from the same `body` column and `section` rhythm. Number sections with the
  existing counter. Do not add kicker labels.
- Use the tinted block for anything machine-shaped: code, refs, policy, live data. Keep prose
  outside it.
- Set every list name, reason and note as text (`textContent`), never as HTML.
- Keep to the five sizes above and to Georgia, system-ui and monospace. Add no web fonts.
- State results as one plain counts line. Never reveal hidden note text.
- To add a page: copy the `<head>` and style block from `site/index.html`, keep one `h1`, use
  `section` and `h2` for each task, and put it in `site/`. Then run `npm run build`. The build only
  checks the four pinned files' hashes, so a new file is copied as is. A change to a pinned file
  needs its hash updated in `scripts/pinned.mjs`.
