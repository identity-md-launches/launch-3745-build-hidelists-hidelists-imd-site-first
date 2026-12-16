# VALIDATION: hidelists.imd.site

## This pass (2026-12-15): add runs, schedule lines, copycats, several lists, the 10-minute copy, the hidelist.json brief

Scope is the requester's list only (see README "This pass"). Every point was implemented; none was left out.
The stack stays plain HTML/CSS/JS copied to `dist/` by `scripts/build.mjs` (the existing project's stack; no Vite).

### Commands and results (final source, then `npm run build`)

| Command | Result |
| --- | --- |
| `npm ci` | installed from the lockfile |
| `npm run build` | passed: 8 files, 126,506 bytes; pins and relative links checked |
| `npm run typecheck` (`tsc --noEmit -p .`, covers `site/hidelists.js`, `scripts/`, `tests/`) | exit 0 |
| `npm test` | 47 of 47 passed (12 in `tests/hidelists.test.mjs` + the 35 it imports from `tests/heartbeat.test.mjs`) |
| `node --test tests/heartbeat.test.mjs` | 35 of 35 passed (31 earlier + 4 new) |
| `node --test test/*.test.mjs` | 49 of 49 passed |
| `node tests/browser.mjs --out test/scratch/shots` (Chromium headless shell 1259, full run including the stall cases) | 128 passed, 2 failed, see below |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 16 of 16 passed (against live api.imd.fun data) |

New unit tests (`tests/heartbeat.test.mjs`):
- the merged heartbeat result is stored under `hidelists:heartbeat:<id>` and the next load makes **no** heartbeat request,
  gives the same hides and `checked`, and `check()` answers as before; file lists are not stored and are fetched as before;
- a copy older than 10 minutes, dated in the future, unparsable, or for another id is ignored; `heartbeat(id, true)` reads
  again; a `sessionStorage` that throws on every call, and no `sessionStorage` at all, still read the list;
- the create form's brief equals the requested text word for word, for a sample name and policy;
- the table lines: "every day · 09:00 UTC", "every Monday · 10:00 Asia/Seoul", "last ran 42 min ago · next in 11 h",
  "not run yet · first in 11 h", a frozen list with no next and no "exhausted", "started 15 dec · 2 runs done", first sentence.
- The fixture timer (`tests/heartbeat.test.mjs:30`) now returns `Number(setTimeout(...))` and has no `unref()`; the stalled-list
  tests (deadline at 70 ms) all ran and passed.

New browser checks (`tests/browser.mjs`, block "This job", at 1280 and 390, fixture lists incl. a copycat " Calm Notes " and a
long one-line "trial"-style policy), all passed at both widths:
every row has "add runs ↗" to `explorer.imd.fun/heartbeats/<id>` with `target=_blank`, the frozen row reads "add runs to restart ↗",
the link sits directly under the bar (< 12 px), the line under the table; each schedule cell is two lines of one rendered line
each; no "exhausted" and no "next" on the frozen row; the started line; the copycat line only on the later list, colour
`rgb(168, 72, 15)`, and in its panel; the long policy renders at 45 px (two lines) and "more" opens it in place (470 px at 1280,
224 px at 390); "started by" spans (including the live-resolved `vitalik.eth`) are one line; one tick shows nothing, two show
"2 lists selected" with `data-lists="<id1>, <id3>"` and the note; Copy line reported "Copied." and the clipboard held the line;
at 390 the card's parts are stacked in the requested order with no horizontal scroll; after the collection reports a new
`lastRunAt`, the row's hides went "3 notes" → "1 note", the open panel's "Newest report" link moved to the new run, and the
panel stayed open with "Holders only" still checked; no page errors.
Earlier assertions were updated for the new structure (policy first sentence + "more", "every Monday · 10:00 Asia/Seoul",
`td.hides`) and console errors now carry their URL.

The two failures are not this page's: `ethereum-rpc.publicnode.com` answered 403 and `eth.drpc.org` 429 to this machine.
That fails "390: no console errors" and the "stalled list" case, which needs the live example thread from those RPCs
("Could not read the thread. Reload to try again."). An earlier run of the same suite had passed that console check at 390.

### Better Interface review of this pass (six domains)

Coverage: the guide's without-a-browser checks were run on the changed source, and rendered checks were done with Playwright
screenshots at 1280 and 390 (`test/scratch/shots/`, `test/scratch/taste/shots/`), which I looked at. No screen reader session,
no native 200% zoom, no WebKit/Firefox.

| Domain | Finding (file:line) | Fix / state |
| --- | --- | --- |
| Accessibility | Several identical "add runs ↗" links would be indistinguishable in a links list (`site/app.js:256`) | each has an accessible name that starts with its visible text: "Add runs to <name> on IMD (opens in a new tab)" |
| Accessibility | Row checkboxes need names (`site/app.js:215`); "more" needs state (`site/app.js:229`) | "Select <name>"; `aria-expanded` + `aria-controls`, text flips to "less" |
| Accessibility | The selection line appears silently (`site/index.html:32`) | `aria-live="polite"` on the count line; copy result in a `role=status` span |
| Accessibility | Copycat warning must not rely on colour | it is words ("same name as an older list"), colour is extra |
| Layout | First 1280 render squeezed the list column to ~140 px once schedule/runs/by stopped wrapping (`site/style.css:19`) | page max width 64rem → 72rem; `td.what { width: 100% }` (`site/style.css:79`) |
| Layout | At 390 the frozen row put "add runs to restart ↗" beside "no runs left · frozen" (`site/style.css:91`) | the link is `display: block; width: fit-content`, always under the bar/text |
| Writing | The steps were a run-on sentence | numbered list of six steps (`site/index.html:67`); hint under the policy box (`site/index.html:65`) |
| Typography | No new sizes: new text uses `--t-small`/`--t-body`; probe: 4 sizes used more than once at 390 and 1440 | none needed |
| Colors | Warning text uses `--warn` `#a8480f`, not the lighter bar orange `--warn-fill` (`site/style.css:84`) | probe: all measured text meets 4.5:1 |
| UI | "more" is a text button (`site/style.css:89`, 28 px tall), checkbox inside a 44 px label (`site/style.css:82`) | probe `targets`: all controls ≥ 24 px or spaced; 6 under the comfortable 44 px (text buttons/links), reported only |

Remaining limitations: the two-line clamp uses `line-clamp` (with the `-webkit-` form), so the cut sentence ends in an ellipsis;
"more" is shown when the first sentence is shorter than the policy or longer than 40 characters (a sentence of 40 characters
fits on two lines of the narrowest card, about 28 characters a line at 320 px), so a sentence the clamp cuts always has "more".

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
| `npm run build` | passed. 8 files in `dist/`, 112,190 bytes; example list pins match; all `src`/`href` relative and present |
| `npm run typecheck` | passed, exit 0 |
| `npm test` (`tests/hidelists.test.mjs` + `tests/heartbeat.test.mjs`) | 43 of 43 passed (round 3) |
| `node --test test/*.test.mjs` | 49 of 49 passed (round 3) |
| `node tests/browser.mjs --rpc https://ethereum-rpc.publicnode.com` (headless shell 1259) | round 3: 86 of 89 passed; the 3 misses are console 403s from publicnode (see round 3 below). Round 2: 80 of 80 with another `--rpc` endpoint |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | 15 of 16 passed |

The browser check ran on headless shell 1248 via `--executable`. For the probe (round 2) Playwright's own headless
shell 1259 was installed outside the repository (`PLAYWRIGHT_BROWSERS_PATH` in a temp dir). The `--rpc` option answered
the page's two public RPC calls from a mainnet endpoint; without it, publicnode answered 403 from this machine, which the
page survives (it falls through to drpc) but the console logs as a failed resource.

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
- Fallback show: a schedule or report fetch that never answers is skipped after the deadline (a fake `setTimeout` turns 12 s into 70 ms),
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

Passed (round 2, final export): render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes (5 per width),
type-faces (3 families, 3 weights), glyphs, slogans, repetition, chrome, motion, share. The 390 first screen was viewed:
title, lede, 01 Lists ("No lists yet." live) and the create form.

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

## Review round 2 (reopened findings)

Each finding was first reproduced as a test against the previously accepted `dist/` (copied to `test/scratch/old/`):
11 of the new tests failed there (the three earlier fallback tests and the new deadline test hang, because the old
deadline needed `AbortSignal.timeout`), and all pass on the new build.

| Finding | Where | Fix | Proof |
| --- | --- | --- | --- |
| Stalled/unreadable reports distort the 7-run union (high) | `site/hidelists.js:176` `newestValid` | Settles once every run newer than the 7th valid one is read; older pending runs are ignored and cancelled. A transport error is retried every 1.5 s; while a run that could still count is unread, the list stays unsettled and the deadline makes it unreadable. | `tests/heartbeat.test.mjs`: 8 runs with seq 1 stalled hides seq 8's spam under show and hold, no "list skipped"; seq 2 manifest always 503 → hold holds every note, show skips the list; one 503 then success → read again and counted. |
| Backticks in the JSON end the fence (high) | `site/hidelists.js:111` `lastJsonBlock` | Fences are whole Markdown lines (``` or ~~~, closed by the same character at least as long); the body of the last `json` fence is parsed. | name `Calm ``` notes` run is valid and hides its ref; a json fence nested inside a ```` fence is not taken. |
| Incomplete block displaces a valid run (high) | `site/hidelists.js:132` `isV1` | Heartbeat runs must be v1 as documented (name, entries, sources with kind/chain/contract/checked) before `normList`. File lists keep the old reading. | seq 8 `{"hidelists":1,"entries":[]}` is invalid; seq 7–1 used; seq 1's spam hidden. Three bad-source shapes rejected. |
| Deadline disappears without `AbortSignal.timeout` (high) | `site/hidelists.js:85` `deadline` | One plain 12 s `setTimeout` per list (and per heartbeat read), `AbortController` cancels fetches where present, timer cleared on settle. `runsLeft` uses it too. | VM with `AbortSignal.timeout` undefined: hold gives the retry line, show gives "list skipped: stalled.json"; a 12000 ms timer was set. |
| One stalled schedule hides the table (high) | `site/app.js:281`, `:147`, `:186` | Rows are drawn from the collection at once; each row makes one bounded `hidelists.heartbeat` read for count, runs refresh and report link; on failure the row and panel say "Runs unreadable. Reload to try again." | Browser: with one heartbeat record never answering, 3 rows and 3 buttons in ~15 ms; that row reads "Runs unreadable…" after 12 s; its panel opens and says so; other rows counted. |
| Policy heading on its own line (high) | `site/hidelists.js:77` | A bare `policy.` takes the next non-empty line. | VM test and browser: row shows "Hide scams only.". |
| Weekly cadence (high) | `site/app.js:38` `cadence` | Weekly cron (0–7 or sun–sat) → "every Monday at 10:00 Asia/Seoul"; other schedules are shown as written with their time zone. | `cadence` unit test; browser: frozen fixture row with `0 10 * * 1` Asia/Seoul. |
| Heartbeat name inside a link (high) | `site/hidelists.js:513` `drawRuns` | Heartbeat lists: name as a text node, then a link "27 runs left" / "Runs left unknown". File lists keep their label. | VM test with inspectable nodes: `["calm notes: ", <a>27 runs left]`; goal suite's file-list label tests still pass. |
| "Newest report" points to an older run (medium) | `site/hidelists.js:205`, `site/app.js:253` | `heartbeat()` also returns `newest` (newest published report, counted or not, with why). The panel links it as "Newest report ↗", says "It did not count: its sha-256 does not match the manifest." and adds "Newest counted report ↗". | Fixture: newest = seq 3 (`cccccccc…`), counted false; Hides still 2 notes. |
| Kind 3 report promise (medium) | `site/index.html:93` | Second sentence removed. The paragraph now says "parent field" in plain text, because the `parent` code element became the probe's eyebrow above "Working example". | Probe eyebrows passes. |
| Close label 1.11:1 (medium) | `site/style.css:60-63` | Expanded `.primary`: accent text on tint, and on paper while hovered. | Browser at 1280/390/320, pointer away: color rgb(17,92,80) on rgb(234,241,234), about 6.8:1 by the WCAG formula. |
| Desktop columns split mid-word (medium) | `site/style.css:76` | Headers, short `.mono` owners and the count span don't wrap; ENS names and policy text still wrap. | Browser at 1280: every header, owner and count on one line; no horizontal scroll at 1280/390/320. |

Harness changes: `tests/heartbeat.test.mjs` fakes `setTimeout` (12 s → 70 ms) instead of `AbortSignal.timeout`;
`tests/hidelists.test.mjs` and `test/wrap.test.mjs` let the 12 s deadline run as a real, unref'd timer, because the manual
timer queue in two `test/wrap.test.mjs` tests assumed the scan retry was the only timer.

## Review round 3 (reopened findings)

Each finding was reproduced first. The new VM tests were run against the previously accepted `dist/` (copied to
`test/scratch/old/`): all 4 failed there and pass on the new build. The browser scenarios follow the reviewer's steps.

| Finding | Where | Fix | Proof |
| --- | --- | --- | --- |
| A malformed entry displaces a valid run (high) | `site/hidelists.js:142` `isEntry`, `:146` `isV1` | A heartbeat run is v1 only when every entry is an object with a documented ref (`eip155:1:<contract>/<0x 64 hex>` or `eip155:<chain>:tx:<hash>#<index>`), `action` "hide" and one of the five reasons. Empty `entries` stays valid. File lists keep the permissive reader. | `tests/heartbeat.test.mjs`: 8 runs, seq 1 hides `…1111` spam, seq 2–7 `entries: []`, seq 8 `entries: [bad]` for 10 bad shapes including `null`. Seq 8 is invalid, seq 7–1 are used, and `check(ref, owner, 100)` returns `{hide, spam}`. Both ref forms and an empty array are valid. A list file with a `null` entry still applies. On the old build, seq 8 counted and the answer was `show`. |
| Hold shows listed notes on HTTP embeds (high) | `site/hidelists.js:109` `canVerify`, `:221`, `:166` | Without `crypto.subtle.digest`, `heartbeat()` rejects at once ("sha-256 unavailable"), so the list is unreadable and `data-fallback` applies. `readRun` also treats a missing digest as a transport error, not invalid. | VM with `crypto` lacking `subtle`: hold returns `{hide, "list unreadable"}` and the retry line, with 0 report-body requests. Show shows and returns "list skipped: <id>". The example file list still applies. Browser: `http://fixture-review.test/embed` at 390×844, where `isSecureContext` is false and `crypto.subtle` is undefined. Hold gives `{hide, list unreadable}` and "Notes are held because a list could not be read. Reload to try again."; show gives "list skipped". 0 bodies read. |
| New list invisible until reload (high) | `site/app.js:277–350` `loadLists`, `watchReturn`; `:150` `buildRow(…, before)` | The collection is read again on `visibilitychange`, `focus` and `pageshow` (at most every 5 s). After the report-form link is clicked, it is also read every 10 s for 30 min while the page is visible, because headless Chromium reports no visibility change on return. New rows are inserted in order before the next shown row. Existing rows are repainted in place (`update`). A failed refresh leaves drawn rows alone. Empty-state links are hidden once a row exists. | Browser at 390×844: empty collection, then "No lists yet.". Fill the name, click "Open IMD's report form ↗", switch the collection to the fixture, close the popup. One row and "1 list on IMD." appear after 10.3 s (2 collection reads), and the name field keeps "calm notes". After opening "Use this list" and choosing "Holders only", two more refreshes keep one row and the open panel with its choice. |
| Page reads need `AbortSignal.timeout` (medium, advisory) | `site/index.html:126` example `rpc`, `site/app.js:30` `timed` | A plain timer plus optional `AbortController`, with the same deadlines: 12 s per example RPC (the body read is bounded too) and per ENS read, and 15 s for the collection. Globals are read through `globalThis`, so the goal's VM suite still runs the example unchanged. | VM: the example with `AbortSignal.timeout` undefined and a stalled first RPC falls through to the second, ending "No notes yet."; a 12000 ms timer was set. `timed()` rejects a stalled read at its 15000 ms timer and aborts it, and works with no `AbortController`. Browser with `AbortSignal.timeout = undefined`: a stalled collection says "Could not read the lists from IMD. Reload to try again." at 15 s. The example made 7 RPC calls and read "1 note hidden: spam" with 2 notes drawn. |

Browser run (round 3, `--rpc https://ethereum-rpc.publicnode.com`): 86 of 89. The 3 misses are "no console errors" at
1280/390/320: one "403 (Forbidden)" each, from publicnode refusing some calls from this machine, which the page survives.
With `--rpc https://eth.drpc.org` drpc answered 429, which also failed ENS and one example read. Without `--rpc`, the live RPCs gave
403/429 the same way. All functional checks passed in the publicnode run. Design probe (round 3): 15 of 16 again, with the
same copy-budget miss as above (62 words at 390). The visual design did not change this round. The six Better Interface
domains were rechecked only for the changed behaviour. Writing: the existing status lines are reused and no new copy was added
except the README and VALIDATION text. UI: the open panel and form state survive a refresh. Accessibility: rows are
inserted, never re-created, so focus is not lost.

## Review round 5 (reopened findings, 2026-12-16)

The previous attempt was rejected as `clone_failed` ("No space left on device" on the verifier's disk while cloning); that
was not a defect in the work, and this tree is the last accepted one. Each finding below was reproduced first with the new
`tests/review.mjs` (Chromium headless shell, all calls answered locally, 390×844 and 1280×844): run against the previously
accepted `dist/app.js` and `dist/hidelists.js` it failed 8 checks (all three findings); on the new build all 12 pass.

| Finding | Where | Fix | Proof |
| --- | --- | --- | --- |
| A JSON-RPC refusal stops the owner (ENS) lookup (high) | `site/app.js:295` `ensName` | A JSON-RPC error now sends the call to the next node at once. Only a revert (`code` 3 or a message containing "revert") still means "no primary name" and ends the lookup, so a name-less owner does not cost four calls. A missing or non-object reply also moves on. | MEV Blocker answers HTTP 200 `{"error":{"code":-32005,"message":"rate limit"}}`, Flashbots an ABI-encoded `vitalik.eth`: "Started by" shows vitalik.eth after ~100 ms, nodes asked `[mevblocker, flashbots]`. A revert from MEV Blocker: "0xd8da…6045", one node asked. |
| A scheduled file list's name is inside the link (high) | `site/hidelists.js:588` `drawRuns` | Same as the heartbeat branch: the name and ": " are a text node, the link's label is only "N runs left" / "Runs left unknown". | `/lists/example.json` served with name "Quiet notes" and schedule `5f1c2a3b-…`, runs.remaining 27: `#runs` children are `#text "Quiet notes: "` then `A "27 runs left"` to `explorer.imd.fun/heartbeats/5f1c2a3b-…`. The four VM tests that asserted the old label (`test/hidelists.test.mjs`, `test/page.test.mjs`, `test/wrap.test.mjs`, `tests/hidelists.test.mjs`) now assert the text node and the count label, including for a `<b>Mods</b>` / `<img onerror>` name. |
| Refused copy leaves keyboard users nothing selected (medium) | `site/app.js:226`, `:264` `copy` | The code block's `pre` gets `tabIndex = -1`. On a refused `clipboard.writeText` the handler focuses the active `pre` (the existing `:focus-visible` ring shows) and selects exactly its `code` with a Range; the brief textarea still uses `select()`. Status: "Text selected. Copy it with your keyboard." | `navigator.clipboard.writeText` rejects with `NotAllowedError`; Tab to Copy, Enter: in both tabs `getSelection()` equals the code text, `document.activeElement` is the `pre`, the third line keeps its `.mine` highlight. |

Commands on the final source (Node 24.21, Playwright 1.66):

| Command | Result |
| --- | --- |
| `npm run build` | passed; `dist/hidelists.js.sha256` = `sha256sum dist/hidelists.js` (`f2f6120c…1827`) |
| `npm run typecheck` | passed, 0 errors |
| `npm test` | 58 of 58 |
| `node --test test/*.test.mjs` | 49 of 49 |
| `node --test tests/builders.test.mjs tests/heartbeat.test.mjs` | 11 of 11, 35 of 35 |
| `node tests/review.mjs --executable <headless shell>` | 12 of 12 (8 fail on the previous build) |
| `node tests/csp.mjs --executable <headless shell>` | all passed (CSP fixture loads ./sidenotes.js and ./hidelists.js, hides the listed note, no violations) |
| `node tests/browser.mjs --rpc <mainnet endpoint> --skip-stall` | all passed at 1280, 390 and 320 |
| `taste.mjs --out test/scratch/taste` | 16 of 16 passed (render, layout, targets, contrast, casing, tracking, eyebrows, type-sizes, type-faces, glyphs, slogans, repetition, copy-budget, chrome, motion, share) |

Better Interface, for the changed behaviour only: accessibility (the refused-copy path is now keyboard-complete; focus moves
to the text it selected and the status line announces it), writing (one new status line, imperative and plain), UI (names stay
text, links name an action). Layout, typography and colors did not change. Not done: screen reader, WebKit/Firefox, devices.

## Completion

Complete for the stated scope, with these limits:
- No hidelist heartbeat exists live yet, so the table's filled state was verified with fixtures plus one real job.
- The copy-budget probe miss is explained above.
- No screen reader, native zoom, WebKit/Firefox or device checks were done.
- Hosting at hidelists.imd.site (the "Hosted" row) is done by the IMD publisher after this job. This job does not publish.

## Review round 6 (2026-12-16)

The previous attempt was rejected as `clone_failed` ("No space left on device" on the verifier's disk); not a defect in
the work. Both findings were checked first.

| Finding | Where | Reproduced | Fix | Proof |
| --- | --- | --- | --- | --- |
| An ENS execution error still stops RPC fallback (high) | `site/app.js:295` `ensName` | yes: the error branch returned "" on `code` 3 or a message containing "revert" | The error branch is now `if (j.error) continue;`: every JSON-RPC error, a revert included, sends the call to the next node at once. Only a `result` settles the name. A name-less owner now asks all four nodes. | `tests/review.mjs` case 1b now has MEV Blocker answer `{"error":{"code":3,"message":"execution reverted","data":"0x"}}` and Flashbots the ABI-encoded `vitalik.eth`: at 390 and 1280 "Started by" shows vitalik.eth and the nodes asked are `[rpc.mevblocker.io, rpc.flashbots.net]`. |
| The builder guide leaves the iframe restriction unexplained (medium) | `site/integrate.txt:10` | yes: the reason line named only `script-src 'self'` | The reason line is now "imd's content security policy blocks scripts from other sites with script-src 'self' and prevents embedding imd pages in iframes with frame-ancestors 'none'." (2,838 characters in all, under 4,000) | `tests/builders.test.mjs` now also requires `frame-ancestors 'none'`. |

Commands on the final source (Node 22.23, Playwright 1.66, Chromium headless shell 1259 with its missing system
libraries unpacked from Ubuntu packages into the scratch directory):

| Command | Result |
| --- | --- |
| `npm run build` | passed, `dist/` 138,856 bytes, `dist/hidelists.js.sha256` written |
| `npm run typecheck` | passed, 0 errors |
| `npm test` | 58 of 58 |
| `node --test tests/builders.test.mjs` | 11 of 11 |
| `node --test test/*.test.mjs` | 49 of 49 |
| `node tests/review.mjs` | 12 of 12 |
| `node tests/csp.mjs` | 13 of 13 |

Not rerun in this round: `tests/browser.mjs` and the design probe `taste.mjs`. This round changes no markup, style or
layout, only the ENS fallback branch and one line of `integrate.txt`.

