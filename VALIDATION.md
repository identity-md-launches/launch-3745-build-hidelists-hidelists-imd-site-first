# Validation: hidelists.imd.site

The worker's own record for this job. It is not an independent certification.

## 1. Scope and assumptions

- **This job:** replace the four `site/` files with the finished files from the goal's final report.
  Each sha-256 was checked before writing. Then update the pins, apply the report's `tests.patch`,
  and make `scripts/verify-list.mjs` try PublicNode, then dRPC. Then build. Nothing else was asked.
- **Reviewed:** the one-page export in `dist/` (`index.html`, `hidelists.js`, `lists/example.json`,
  `policy/general.txt`).
- **Design authority:** the brief requires the four files "unchanged" with the given hashes. So
  the review records findings in them but edits none of them. The build stops on any byte change
  (`scripts/build.mjs`, `scripts/pinned.mjs`).
- **Machine limits:** the sandbox refuses `listen()` on a loopback port (`EPERM`). Chromium headless
  shell 1259 aborts at launch: `FATAL … bootstrap_check_in … MachPortRendezvousServer: Permission
  denied (1100)`. WebKit 2405 timed out at launch after 180 s. As a result, `tests/browser.mjs`,
  the design probe `taste.mjs` and every rendered Better Interface check did **not** run in this
  job. This holds even through a scratch harness that served `dist/` by request interception
  instead of a port. No screenshot was taken.
- **RPC:** the brief names `https://ethereum-rpc.publicnode.com` and `https://eth.drpc.org`. Live
  reads in this job were answered by another Ethereum mainnet endpoint that this machine provides for
  chain 1. The page's request bodies were forwarded unchanged.

## 2. Coverage (Better Interface, six domains)

Every domain below was checked **without a browser** (source and static analysis of `dist/`). Every
"with a browser" subcheck is **Not performed** in this job.

| Domain | Status | Evidence (this job) | Not performed |
| --- | --- | --- | --- |
| Accessibility | Checked (source) | `lang="en"`. One `h1`, five `h2` and one `h3`, in order. The one interactive element is a native link (`site/index.html:38`). `#thread` is `aria-live="polite"` (line 39). Notes get `dir="auto"` and `textContent` (lines 168–169). The CSS has no motion, so it needs no reduced-motion guard. There is no custom focus rule, so focus uses the browser default. | Tab walk, visible focus ring, screen reader, forced colours, 200% zoom |
| Layout | Checked (source) | One column: `max-width: 46rem`, padding `3rem 5% 5rem`, no media queries (line 9). `overflow-wrap: anywhere` covers long refs. DOM order matches reading order: thread first. Physical `padding-left`, `border-left` and `margin-right` are used (L1). | Rendered widths 320/390/1280/1440, overflow, first-screen position, RTL |
| Writing | Checked (source) | Headings name tasks. The read error states its recovery ("Could not read the thread. Reload to try again.", line 174). The empty state is "No notes yet." The new setup copy (lines 48 and 59) tells readers to load the script before `sidenotes.js`, and when to pass the emitter. Its terms match the report. | none needed (source is enough) |
| Typography | Checked (source) | Declared sizes: 14.4, 16, 30.4 and 57.6 px, plus the browser's default `h3` (1.17em, 18.72 px). That is 5 sizes, under the limit of 6. Families: Georgia, system-ui, monospace. Tracking is `-.035em` on `h1`/`h2` only, within the ±0.04em bar. No `text-transform`. | Rendered wrapping, widows and computed sizes |
| Colors | Checked (computed from declared hex, not measured) | `#202c29` on `#fcfbf6` 13.94:1, on `#eaf1ea` 12.57:1. `#115c50` on `#fcfbf6` 7.59:1, on `#eaf1ea` 6.84:1. `#176557` on `#fcfbf6` 6.68:1. Rule `#287665` on `#eaf1ea` 4.72:1. Dividers `#becac2` 1.63:1 are decorative. Counts are words, never colour alone. | Rendered contrast measurement |
| UI | Checked (source) | Flat: no shadow, no radius, no `transition` or `animation`. Thread states from source: loading "Reading notes…", loaded (`hidelists.line()`), empty, RPC down, list skipped. The runs line `#runs` (line 42) is empty for an unscheduled list. Loaded, both RPC-down states and the fallback were exercised live (section 4). | Visual check of each state |

## 3. Findings and fixes

| # | Severity | Source | Finding | Action |
| --- | --- | --- | --- | --- |
| S1 | Medium | `site/index.html:6-7` | Share card missing: no `description`, `og:title` or `og:image`, and the favicon is the empty `data:,`. Static check: `{"description":false,"ogTitle":false,"ogImage":false,"favicon":"data:,"}`. | **Not fixed.** The brief requires the report's file unchanged with hash `5b901a14…0c18`. Adding these needs a new pin from the requester. |
| W1 | Low | `site/index.html:6` | The `<title>` uses an em dash. There is none in the body text. | Not fixed (pinned). |
| A1 | Low | `site/index.html:14-15` | `h2::before` puts a generated counter ("01") before each heading. Some screen readers read it as part of the heading. | Not fixed (pinned). It is short and decorative. |
| L1 | Low | `site/index.html:15,21,26` | Physical `margin-right`, `border-left` and `padding-left` instead of logical properties. The page is English-only, and notes get `dir="auto"`. | Not fixed (pinned). |
| T1 | Info | `tests/hidelists.test.mjs:124-131` | This project's test still expected a `sidenotes` source to review a `tx` ref (chain-only approval). The finished script requires a source of the same kind (`site/hidelists.js:86-90`). The report found and patched the same assumption in the goal suite. | **Fixed in the test.** It now asserts that a `tx` ref waits under a sidenotes source, and that an `events` source reviews it up to `checked`. 12/12 pass. |
| T2 | Info | goal `test/index.js` | The goal's CommonJS runner cannot load in this `"type": "module"` package (`ReferenceError: require is not defined`), and `package.json` is out of bounds. | Runner left out. The suite runs as `node --test test/*.test.mjs`: 49/49. |

No high finding is confirmed from source. The first-screen rule (product and main action visible at
390 wide) was **not re-observed** in this job, because no browser could run. Rendering evidence for
it comes only from the previous job's Chromium run: the thread started 409 px from the top at
390×844. In this job's files, the style block (lines 8–28) and everything above `#thread` are
byte-identical to that run. The new lines are all below the counts line.

## 4. Verification (final source, final export)

Node 24.18.0, npm 11.16.0, `npm ci` from the unchanged lockfile (TypeScript 5.9, Playwright 1.66.0).

| Command | Result |
| --- | --- |
| report extraction (report sha-256 `e78d961c…ed1`) | the four files matched `5b901a14…`, `e1f163c1…`, `67d6a61a…` and `58ebab2e…` |
| `patch --dry-run -p1 < tests.patch`, then `patch -p1` | clean: 3 files patched (`test/hidelists.test.mjs`, `test/page.test.mjs`, `test/wrap.test.mjs`) |
| `npm run build` | exit 0. Pins match. `dist/` has 4 files, 29,425 bytes, with the hashes above |
| `npm run typecheck` | exit 0 |
| `npm test` | 12 tests, 12 passed (1 failed before T1's update) |
| `node --test test/*.test.mjs` | 49 tests, 49 passed, 0 failed |
| `node scripts/verify-list.mjs --rpc <chain-1 endpoint>` | exit 0: "head 26636295, checked 26633040, thread events 6, kind 0 notes 4 / newest matching note: 0x7a64…0ff9 (block 26632066) / list matches the chain" |
| `verify-list.mjs` fallback scenarios, run with a scratch `fetch` stub (`test/scratch/rpc-mock.mjs`) | Both RPCs healthy: 8 calls, all to PublicNode, exit 0. PublicNode throws / 503 / JSON-RPC error: each of 8 calls went to PublicNode first, then dRPC; exit 0, "list matches the chain". PublicNode returns `0x` and `[]`: dRPC used, exit 0. Both fail: exit 1, "eth_blockNumber: every RPC failed", both URLs named. `--rpc X`: only X called. |
| The page reader, live (`test/scratch/live-page.mjs`: `dist/hidelists.js` and the inline script of `dist/index.html` in one VM, same-origin files from `dist/`) | Normal: counts "1 note hidden: spam", notes `["writing from appcaster","hi"]`, policy loaded, `#runs` empty. PublicNode down, then PublicNode empty: same result, through dRPC. Both down: "Could not read the thread. Reload to try again." The first RPC called is always PublicNode. |
| `node tests/browser.mjs` (Chromium, then `--engines webkit`) | **Did not run.** Chromium aborted at launch (Mach port permission denied). WebKit launch timed out after 180 s. |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | **Did not run.** It needs a loopback server (`EPERM` here) and Chromium. Its no-browser checks were done by hand: S1 above (share fails); 5 type sizes; tracking, casing, motion and chrome are clean; no em dash in body text. |

Interactions covered by the suites:
- **The goal's suite** (49 tests):
  - settings, hides from any list, review up to `checked`, and the three `data-show` modes
  - token minima and decimals failures, holder transfers and RPC recovery, and hung `balanceOf`
    attempts expiring
  - receipt-exact event review, schedule status and the runs-left link
  - the page reader: target-word validation, retrying empty logs at linked blocks, author removals
    and literal list names
  - the real sidenotes.js 1.1 wrapper, including masking and a late attach
- **This project's suite** (12 tests): the same API through `dist/hidelists.js`, plus no HTML
  injection and no wallet calls.

## 5. Completion

**Incomplete for the rendered review, complete for the brief's changes.** The four finished files
are in `site/` and `dist/`, unchanged and pinned. `tests.patch` is applied and its suite passes
49/49. `verify-list.mjs` falls back PublicNode → dRPC. The build, typecheck, both suites and live
chain checks pass. Two gaps remain:
1. No browser, screenshot or taste probe ran on this machine (section 1). The first screen at 390
   was not re-observed.
2. The share-card criterion (S1) is not met. It needs the requester to re-pin `index.html`.

Hosting is not done by this job. The publisher serves the committed `dist/` at `hidelists.imd.site`
after the job.
