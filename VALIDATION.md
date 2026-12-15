# VALIDATION: heartbeat redesign of hidelists.imd.site

## Scope and assumptions

- Reviewed: the one page (`dist/index.html` with `style.css` and `app.js`) and `dist/hidelists.js`, as a production export served under `/preview/`.
- States covered: lists present (fixture heartbeats: running, low on runs, frozen, and one non-list), no lists (the live state on
  2026-12-15), lists read error (source), the use panel open, the create form empty and filled, and a stalled list file.
- Assumptions:
  - "unfinished" means the run's manifest does not exist yet.
  - The report path is `files/<artifact path>`.
  - "last fenced json block" means the last ```` ```json ```` fence.
  - The holder choices insert the IMD token as an example `data-tokens`.
  - ENS names come from the ENS Universal Resolver `reverse(bytes,uint256)` (`0xeEeE…EeEe`), read through the two public RPCs.

## Commands and results (final export)

| Command | Result |
| --- | --- |
| `npm run build` | passed. 8 files in `dist/`, 100,385 bytes; example list pins match; all `src`/`href` relative and present |
| `npm run typecheck` | passed, exit 0 |
| `npm test` (`tests/hidelists.test.mjs` + `tests/heartbeat.test.mjs`) | 27 of 27 passed |
| `node --test test/*.test.mjs` | 49 of 49 passed |
| `node tests/browser.mjs --executable <chromium headless shell 1248> --rpc <mainnet endpoint>` | all passed (results below) |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 15 of 16 passed |

The machine's Playwright wanted browser build 1259, and only 1248 was installed. The browser check and probe ran on
headless shell 1248. For the probe this went through a shim in `test/scratch/`, set with `IMD_PLAYWRIGHT`, that passes
`executablePath`. The `--rpc` option answered the page's two public RPC calls from a mainnet endpoint.

### What the tests prove

`tests/heartbeat.test.mjs` uses `tests/fixtures/heartbeat.json`: one heartbeat, "calm notes", with three runs. The
newest run's report does not match its manifest hash.
- Union: entries from runs 1 and 2 (`11` spam, `22` scam). Run 3's `33` threat is not used.
- Checked: 200, the highest valid run. Run 3's 300 is not trusted.
- sha-256: the fixture proves run 3 mismatches, and the script marks it `invalid`.
- Skip: a run with no manifest is `missing` and skipped. A heartbeat whose first line is not `hidelist:` is skipped as a list.
- Only the 7 newest of 9 valid runs count.
- The last json block wins over a quoted earlier block.
- Mixed `data-lists` (file URL and heartbeat id) works with `holders-first` review.
- Fallback show: a schedule or report fetch that never answers is skipped after the deadline (fake `AbortSignal.timeout`),
  the other list still applies, and the line says "list skipped: <id>".
- Fallback hold: every note returns `{action:"hide", reason:"list unreadable"}`, and `line()` returns "Notes are held because a
  list could not be read. Reload to try again." With every list readable, hold behaves like show. A 404 file is unreadable too.
- Page helpers: the brief's 8 lines, with the name JSON-escaped in the block. The brief reads back through `heartbeatInfo`.
  The script line follows the choices. Cadence and "last ran 6 h ago" wording. No `innerHTML` or wallet calls, and only allowed hosts.

### Browser check (Chromium, 1280 / 390 / 320)

At every width:
- Only list heartbeats are shown, running first. The policy line `<img src=x onerror=…>` is shown as text and no `img` exists.
- Rows show the frozen text, the orange bar for 5 of 30, and "27 of 30 runs left". Hides is "3 notes": the live tested job
  `0acfbb02` (fetched from GitHub, sha-256 checked) plus fixture runs 1 and 2. The fixture's run 3 is skipped.
- The owner resolved to `vitalik.eth`.
- The use panel opens under its row with the id in `data-lists`. Choosing "Holders only" and "Hold notes and say so" updates the line.
  The **Add runs ↗** href is right, and **Newest report ↗** appears. The brief is plain text.
- Create form: **Copy** with no name shows "Name the list first…" and focuses the name. Filling name and policy fills the brief.
- The live example thread settled on "1 note hidden: spam" with 2 notes drawn.
- No horizontal scroll, no console errors. Hosts were only 127.0.0.1, api.imd.fun, raw.githubusercontent.com and publicnode.

Other states:
- Empty: "No lists yet.", the create link, and the working example still there.
- Stalled `lists/example.json` in a real browser: after 12 s the line reads "list skipped: lists/example.json" and 3 notes show.
  This fixes the earlier "Reading notes…" forever.

Screenshots were viewed for the first screen at 390 and 1280, the open panel at 390, the probe's 390 first screen, and `og.png`.
They were saved under `test/scratch/` and are not committed.

### Design probe (taste@1)

Passed: render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes (5 per width), type-faces (3 families,
3 weights), glyphs, slogans, repetition, chrome, motion, share.

Failed: **copy-budget**, 62 words at 390 against a bar of 60, and 97 at 1440 against 90. The 29-word lede is the only
prose before the first section. The rest is the create form's prefilled policy text area (33 words), which the brief requires,
and which the probe counts as prose because the live state has no list rows. Left as is.

## Better Interface review (six domains)

| Domain | Coverage | Notes |
| --- | --- | --- |
| Accessibility | Checked | Native table, buttons, radios in fieldsets with legends, and labels on every input. Skip link, `:focus-visible` ring, `aria-expanded`/`aria-controls`, and `role=status` for list status and copy results. Errors are in text, focus moves to the field, and the submit button is never disabled. Hover is gated by `(hover: hover)`. Unperformed: screen-reader session, forced colours, native 200% zoom. |
| Layout | Checked | Order follows the task: lists, then create, then reference. The table stacks below 44rem and the form stacks below 52rem (breakpoints where content stopped fitting). No horizontal scroll at 320/390/1280/1440. |
| Writing | Checked | Labels are actions ("Use this list", "Copy line", "Add runs ↗"). Plain errors with recovery ("Reload to try again", "Name the list first"). The brief's own wording is kept. |
| Typography | Checked | 5 sizes per width, 3 families, `tabular-nums` in the table, balanced headings, 46rem measure. |
| Colors | Checked | Role tokens. The probe measured all text at 4.5:1 or better. State is not shown by colour alone (frozen and low runs also have text). The bar is `aria-hidden`, and its value is in the text. |
| UI | Checked | One surface style (tint + edge), no shadows, no cards in cards, one restrained colour transition, nothing under reduced motion. |

### Findings and fixes

| # | Sev | Where | Finding | Fix / recheck |
| --- | --- | --- | --- | --- |
| 1 | High | `scripts/serve.mjs:8` | The preview server sent `.css`/`.svg`/`.png` as octet-stream, so the stylesheet never applied in the browser check (the table laid out 31 to 899 px wide). | Added the types. Recheck: styles apply and there is no overflow. Production hosting serves real types. |
| 2 | High | `site/style.css:18` | On mobile, `tr { display:block }` would override the `hidden` attribute on use rows. | `[hidden] { display:none !important }`. Recheck: rows stay closed until opened. |
| 3 | Medium | `site/hidelists.js` `load()` | Earlier review: a stalled list left "Reading notes…" forever. | 12 s `AbortSignal.timeout` per list, plus `data-fallback`. Rechecked in a VM and a real browser. |
| 4 | Medium | `site/index.html` (old #policy block) | Probe `repetition`: the example policy appeared twice (the form and section 03). | Removed the copy in section 03 and kept the link to `policy/general.txt`. The reader guards `if (policy)` (`site/index.html:110`). |
| 5 | Medium | `site/style.css:96` | Probe `type-faces`: monospace prose in the policy text area. | Text areas use system-ui. Recheck passed. |
| 6 | Low | `site/index.html` (How it works) | Probe `eyebrows`: inline `element.__sidenotes` code sat just above the "List format" heading. | Moved the hook sentence before the `check()` paragraph. Recheck passed. |
| 7 | Low | `site/index.html:40`, `site/app.js:260` | First-screen copy over budget in the empty state. | The frozen note shows only with rows, and the empty-state line is now two links. 86 → 62 words. The rest is noted above. |
| 8 | Low | `site/style.css:70-71` | At 1280, "Use this list" and "27 of 30 runs left" wrapped onto two lines. | `nowrap`. Viewed on the 1280 screenshot. |
| 9 | Low | `site/index.html` head | Earlier review (low): no favicon, description or preview card. | Added `favicon.svg`, a description, og:title/description/image (`og.png`, 1200×630, viewed) and a twitter card. The probe's `share` check passed. |

## Completion

Complete for the stated scope, with these limits:
- No hidelist heartbeat exists live yet, so the table's filled state was verified with fixtures plus one real job.
- The copy-budget probe miss is explained above.
- No screen reader, native zoom, WebKit/Firefox or device checks were done.
- Hosting at hidelists.imd.site (the "Hosted" row) is done by the IMD publisher after this job. This job does not publish.
