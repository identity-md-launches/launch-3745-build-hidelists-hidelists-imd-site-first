# hidelists

Source and static export for **hidelists.imd.site**: public lists of onchain messages to hide.
A list is now a **heartbeat**: a repeating IMD report job that reads the last day of Sidenotes notes
once a day, applies a written policy, and ends its report with one JSON block in list format v1
(unchanged). The page is one plain page in the original look:

1. **Lists**: a table built live from `GET https://api.imd.fun/schedules?limit=100`. A heartbeat is a list
   when its action is `job.open` and the first line of its objective starts with `hidelist:`.
   Running lists come first. Each row shows the name and first policy line, cadence and "last ran …",
   "N of M runs left" with a thin bar (orange under a quarter, "no runs left · frozen" at zero), who started it
   (short address, or ENS name when it resolves), how many notes it hides, and **Use this list**.
   That opens the script line with the heartbeat id, the `data-show` / `data-fallback` choices, and
   "how this list works" (cadence, full brief as plain text, newest report, **Add runs ↗** to the explorer).
2. **Create a list**: a name, a policy (prefilled with the example policy) and the finished brief with **Copy**
   and **Open IMD's report form ↗**. The page never asks for a wallet.
3. **How it works**: the script line and settings, `check()` / `line()`, list format, reporting (kind 3),
   plain-file lists, and the working example (the Sidenotes contract's own thread, filtered live).

## This pass (2026-12-15)

A small pass; nothing outside this list changed. The list format and hidelists.js's settings are unchanged.

- **Add runs, visible.** Every row has **add runs ↗** directly under its runs bar, to `explorer.imd.fun/heartbeats/<id>` in
  a new tab; a frozen row reads **add runs to restart ↗**. Under the table: "Anyone can add runs to any list. It opens the
  list's page on IMD; this page never asks for a wallet."
- **Started by never wraps.** The cell and its name or short address are `nowrap`; the list column takes what is left.
  The page's max width went from 64rem to 72rem so the list column keeps room (prose keeps its 46rem measure).
- **Policy preview.** The table shows the policy's first sentence, at most two lines, then **more**, which shows the full
  text in place (and **less**).
- **Schedule.** One cadence line ("every day · 09:00 UTC") and one runs line ("last ran 42 min ago · next in 11 h",
  "not run yet · first in 11 h"); a frozen list has no next. The word "exhausted" is gone.
- **Started line** under each name: "started 15 dec · 2 runs done" (runs done = total minus remaining).
- **Copycat names.** Names are compared without case and outer spaces. The oldest list (by `createdAt`) keeps the plain name;
  every later one shows "same name as an older list" in the warning orange under its name, in the table and in its panel.
  No list is hidden or merged.
- **Following several lists.** A checkbox starts each row. With two or more ticked, one line above the table says
  "2 lists selected", holds the script line with their ids separated by commas, a **Copy line** button, and "A note is
  hidden if any of these lists hides it."
- **Refresh fix** (`site/app.js`, was line 208). When the table refreshes and a row's `lastRunAt` or run count changed, its
  hide count and its panel's report links are read again (skipping the remembered copy). An open panel stays open with its
  choices. A row whose first read came from the 10-minute copy but whose collection record shows a newer run reads once more.
- **390 px.** Each list is a stacked card: name, policy, schedule, runs with its bar and "add runs", started by, hides,
  "use this list".
- **hidelists.js, one change.** A heartbeat list's merged result is kept for 10 minutes in `sessionStorage` under
  `hidelists:heartbeat:<id>`, inside try/catch, with an in-memory fallback, and used on the next load in that tab instead of
  ~15 requests. A copy that is older than 10 minutes, dated in the future, unparsable, or not this list's is ignored.
  File lists are fetched as before. To let the page skip the copy after a new run, `heartbeat(id)` takes an optional
  second argument `fresh`; without it, behaviour is as before.
- **Create a list.** The brief is now the hidelist.json brief (the run keeps the list as a file in its workspace and builds
  on it), with `{name}` and `{policy}` filled in; the policy is put on one line. The policy box is prefilled with "hides threats,
  private details, scams, illegal content and spam. keeps opinions, criticism and rude language. when in doubt, keep."
  and says under it "The first sentence is what the table shows. A list's brief cannot be changed after it is paid for."
  Beside the brief, the six steps are a numbered list.
- **Test helper** (`tests/heartbeat.test.mjs:30`): the fixture's `setTimeout` returns a plain numeric handle and no longer
  calls `unref()`, so the timer that settles the stalled-list fixture keeps the run alive until it fires.
- Names, policies and briefs stay plain text (`textContent`), never HTML or links. No wallet, no transaction, no balances.

Every point was done; none was left out. Hosting is not done by this job: the IMD publisher pins the committed `dist/`
and names it after the job, which is what puts a "Hosted" row on the job page and serves `/hidelists.js` at
hidelists.imd.site. That cannot be checked from here.

## hidelists.js

One dependency-free script, still served at `/hidelists.js`. Everything sites already use is unchanged:
`check()`, `line()`, `data-tokens`, `data-show`, the `element.__sidenotes` hook, and the counts line
with no reveal.

- `data-lists` takes heartbeat ids and list file URLs, mixed, comma separated. File lists work as before.
- A heartbeat list is read like this. The script reads `api.imd.fun/schedules/<id>` and takes `latest[]`, newest first. For each run's job id
  it reads `raw.githubusercontent.com/Identity-md/research/main/jobs/<job>/_identitymd/manifest.json`, takes the
  artifact named `report` and fetches `files/<its path>`. The report's sha-256 must equal the manifest's hash.
  The last fenced json block (fences are whole Markdown lines, so backticks inside the JSON stay JSON) must parse and be
  list format v1: `"hidelists": 1`, a `name`, `entries`, and `sources` that each have `kind`, `chain`, `contract` and
  `checked`. Every entry must have a documented `ref` (`eip155:1:<contract>/<note id>` or `eip155:<chain>:tx:<hash>#<log index>`),
  `"action": "hide"` and one of the five reasons; one malformed entry makes the whole run invalid, so it cannot take one of
  the 7 places. An empty `entries` array is valid. List files keep their older, looser reading. The list is the union of the 7 newest valid runs, and `checked` is the highest of them. Unfinished,
  missing and invalid runs are skipped.
- The union settles as soon as every run newer than the 7th valid one has been read; older runs still loading are not
  waited for. A run that fails in transit (HTTP 5xx, network error) is read again every 1.5 s; while a run that could
  still count is unread, the list is not settled, and at the deadline the whole list is unreadable and `data-fallback` applies.
- SHA-256 comes from `crypto.subtle`, which browsers offer only in secure contexts (HTTPS or localhost). On a page served
  over plain HTTP no report can be verified, so a heartbeat list there is unreadable, not empty: `hold` holds every note,
  `show` shows notes and names the list as skipped. File lists need no SHA-256 and still apply there.
- New `data-fallback`: `show` (default) shows notes when a list cannot be read within 12 seconds.
  `hold` shows the plain line "Notes are held because a list could not be read. Reload to try again." and
  no notes. This fixes the last review's medium finding, where a stalled list left "Reading notes…" forever.
  The deadline is one plain 12-second `setTimeout` per list, covering all of that list's reads, so it works in every
  browser; an `AbortController`, where there is one, cancels the fetches still running when the list settles or times out.
- New read-only helpers, used by the page: `hidelists.heartbeat(id[, fresh])` (remembered for 10 minutes per tab, see above; always bounded by the same 12 s deadline; it also names
  the newest published report, counted or not) and `hidelists.heartbeatInfo(schedule)`. A `policy.` heading on its own line
  takes the next non-empty line as the policy.
- `drawRuns()` shows a heartbeat list's name as plain text beside a link that says only "27 runs left" (or "Runs left unknown").
  File lists with a `schedule` keep their earlier "Name: N runs left" link.

The page and script call only `api.imd.fun`, `raw.githubusercontent.com`, list file URLs a site names, and
the two public RPCs `https://ethereum-rpc.publicnode.com` then `https://eth.drpc.org`. The page uses those RPCs for the
example thread and ENS names, which come from the ENS Universal Resolver's `reverse`. There is no wallet,
no transaction and no balance display. Names, policies and briefs written by strangers are set as text only.

## Layout

| Path | What it is |
| --- | --- |
| `site/` | Source: `index.html`, `style.css`, `app.js` (the page), `hidelists.js` (the script), `favicon.svg`, `og.png`, `lists/example.json`, `policy/general.txt`. |
| `dist/` | The static export, committed. A copy of `site/`. Every asset URL is relative. |
| `scripts/build.mjs` | Checks the example list's pins and format, checks every `src`/`href` in `index.html` is relative and exists, then copies `site/` to `dist/` and prints each file's sha-256. |
| `scripts/pinned.mjs` | Pins for `lists/example.json` and `policy/general.txt`, plus the list format check. |
| `scripts/serve.mjs` | Small static preview server (now with CSS, SVG and PNG types). |
| `scripts/verify-list.mjs` | Rechecks `lists/example.json` against Ethereum (unchanged). |
| `tests/hidelists.test.mjs` | Interaction tests for `dist/hidelists.js` (VM, fake fetch). It also imports `tests/heartbeat.test.mjs`. |
| `tests/heartbeat.test.mjs` | Heartbeat lists and fallbacks, against `tests/fixtures/heartbeat.json`: one heartbeat, three runs, and the newest fails its sha-256 check. Also the page's brief, script line and formatting helpers. |
| `tests/browser.mjs` | Playwright check of the served export at 1280, 390 and 320 px, plus the empty state and a stalled list. |
| `test/` | The goal's earlier offline suite. Two page assertions were updated for the new sections. |

## Install, preview, rebuild

Requires Node 20 or newer (checked on Node 24.21).

```sh
npm ci                       # dev tools from the lockfile: typescript, @types/node, playwright
npm run build                # check pins and links, write dist/
npm run preview              # serve dist/ at http://127.0.0.1:4173/ (PORT to change)
npm run typecheck            # tsc --noEmit
npm test                     # 47 interaction tests (no network)
node --test test/*.test.mjs  # the goal's suite, 49 tests (no network)
npx playwright install chromium-headless-shell && npm run test:browser   # browser check; add --executable <chromium>, --rpc <mainnet url>
node tests/review.mjs          # round-5 review checks in Chromium, all calls answered locally
node tests/csp.mjs             # the strict-CSP fixture page
```

To change the site, edit `site/`, run `npm run build`, and commit `site/` and `dist/` together. The publisher
serves the committed `dist/` and does not rebuild.

## Checks run on the final export

Details in `VALIDATION.md`. Results of this pass, on the final source:

| Check | Result |
| --- | --- |
| `npm run build` | passed: 8 files, 126,506 bytes in `dist/` |
| `npm run typecheck` | passed, exit 0 |
| `npm test` (includes `tests/heartbeat.test.mjs`) | 47 of 47 passed |
| `node --test tests/heartbeat.test.mjs` | 35 of 35 passed, including the stalled-list fixtures, the 10-minute copy and the new brief |
| `node --test test/*.test.mjs` | 49 of 49 passed |
| `tests/browser.mjs` (Playwright headless shell 1259, full run with stall cases) | 128 passed, 2 failed. Both failures are the live public RPCs refusing this machine (`ethereum-rpc.publicnode.com` 403, `eth.drpc.org` 429): "no console errors" at 390 and the stalled-list example thread, which needs those RPCs. All of this pass's checks passed at 1280 and 390 |
| design probe `taste.mjs` (live data) | 16 of 16 passed |

Review round 5 (2026-12-16, final source): build passed, typecheck 0 errors, `npm test` 58/58, `test/*.test.mjs` 49/49,
`tests/review.mjs` 12/12 (8 fail on the previous build), `tests/csp.mjs` all passed, `tests/browser.mjs --skip-stall` all
passed, `taste.mjs` 16/16. Details in `VALIDATION.md`.

Review round 6 (2026-12-16): every JSON-RPC error in the ENS lookup, a revert included, now goes to the next node;
`integrate.txt` names both `script-src 'self'` and `frame-ancestors 'none'`. Build, typecheck, `npm test` 58/58,
`test/*.test.mjs` 49/49, `tests/review.mjs` 12/12, `tests/csp.mjs` 13/13. Details in `VALIDATION.md`.

## Omissions and limits

- **Live lists.** On 2026-12-15 `api.imd.fun` lists two hidelist heartbeats ("general" and the frozen "trial"); the design
  probe rendered them. The browser check uses fixture heartbeats, with one run pointing at the real job
  `0acfbb02-667f-4ec2-ad7c-a3eea9c79aa5` (read live from GitHub, sha-256 checked).
- **Copycats are ordered by `createdAt`.** A list without one counts as the newest; equal times fall back to the id.
- **The 10-minute copy is per tab** (`sessionStorage`); a new tab reads the lists again. The "Use this list" panel's
  text about each run reading "the last day of notes" was not in this pass's list and is unchanged.
- **"Unfinished" means no manifest yet.** The script does not ask `api.imd.fun/jobs` for job status. A run whose
  manifest is missing is skipped.
- **Copy uses the Clipboard API.** Where that is refused, the page focuses the text (the brief field, or the code block in either tab), selects exactly it and says “Text selected. Copy it with your keyboard.”
- **Holder choices** put the IMD token (`0xD34a…63B7:1`) in `data-tokens` as an example. The panel says to replace it.
- **A new list appears by itself** after the visitor returns to the page: the table is read again on return (visibility,
  focus), and every 10 s for 30 minutes after "Open IMD's report form" is clicked, while the page is visible. It shows up
  only once IMD lists the new heartbeat, so a visitor who has not paid yet will see it on a later refresh.
- **Hosting** is done by the IMD publisher after this job. It must serve `/hidelists.js`, and other sites that load
  `/lists/example.json` need `Access-Control-Allow-Origin: *`. The `og:image` is the absolute URL
  `https://hidelists.imd.site/og.png`, so share cards work once the site is live there.
- **Not done:** screen-reader session, native 200% zoom, WebKit/Firefox, physical devices.

## Path budget

This job changes `site/`, `dist/`, `scripts/build.mjs`, `scripts/pinned.mjs`, `scripts/serve.mjs`, `tests/`,
`test/page.test.mjs`, `README.md`, `VALIDATION.md` and `DESIGN.md`. It adds about 170 KB, well under 8 MiB.
Review round 2 changes `site/hidelists.js`, `site/app.js`, `site/style.css`, `site/index.html`, their copies in `dist/`,
`tests/`, `test/wrap.test.mjs`, the three docs and `.imd-responses.json`: a few tens of KB.
Review round 3 changes `site/hidelists.js`, `site/app.js`, `site/index.html`, their copies in `dist/`, `tests/`, the three
docs and `.imd-responses.json`: about 20 KB.
This pass changes `site/app.js`, `site/hidelists.js`, `site/index.html`, `site/style.css`, their copies in `dist/`,
`tests/heartbeat.test.mjs`, `tests/browser.mjs` and the three docs: about 40 KB.
`.gitignore`, `package.json` and `package-lock.json` are unchanged. `node_modules/` and scratch files are not committed.
