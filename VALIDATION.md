# Validation: hidelists.imd.site

The worker's own record. It is not an independent certification.

## 1. Scope and assumptions

- **Reviewed:** the one-page export in `dist/` (`index.html`, `hidelists.js`, `lists/example.json`
  and `policy/general.txt`), served under `/preview/` so that relative URLs are exercised. Also the
  `hidelists.js` filter on a real `sidenotes.js` thread.
- **Design authority:** the brief pins `index.html`, `hidelists.js` and `policy/general.txt` by
  sha256 and says "Change only the snapshot JSON". So the review records findings in those files but
  does not edit them. The build stops if any of them changes (`scripts/build.mjs`).
- **Data:** the live thread is read from Ethereum mainnet by the page through
  `https://ethereum-rpc.publicnode.com`, then `https://eth.drpc.org`. Both rate-limited repeated
  test runs (HTTP 403 and 429). So the final browser run used `--rpc`, which answers the page's RPC
  calls from another Ethereum mainnet endpoint with identical JSON-RPC results. Earlier runs against
  the public RPCs passed whenever one of them answered.

## 2. Coverage (Better Interface, six domains)

| Domain | Status | Evidence |
| --- | --- | --- |
| Accessibility | Checked | `lang="en"`; one `h1`, five `h2` and one `h3` in order; native links only; `#thread` has `aria-live="polite"` (`site/index.html:39`); notes use `dir="auto"` and `textContent`. Keyboard: the first Tab stop at 390 is the "example list" link, with Chromium's computed `outline: auto 1px`; I looked at it in the screenshot `chromium-390-focus.png`; Enter opens the JSON. Probe: targets pass, no motion. **Not verified:** a screen-reader session, forced colours and native 200% zoom. |
| Layout | Checked | One 46rem column. No horizontal scroll at 320, 390, 1280 (`tests/browser.mjs`) or 1440 (probe). Long refs wrap through `overflow-wrap: anywhere`. The live thread is on the first screen at 390x844 (top 409px), 1280x800 (358px) and 320 (470px). **Not verified:** RTL mirror. |
| Writing | Checked (source) | Headings name tasks ("How to add it", "How to report", "How to run a list"). The error says how to recover ("Could not read the thread. Reload to try again."). The empty state is "No notes yet." Findings W1 and W2 are below. |
| Typography | Checked | Probe: 5 sizes, 3 families, 3 weights; no tracking or casing issues. Monospace is used only for code and refs. |
| Colors | Checked | Probe: all rendered text meets 4.5:1 (3:1 for large text). Ratios computed from source hex values are listed in `DESIGN.md` and are not browser measurements. Meaning never relies on colour alone: counts are text. |
| UI | Checked | Flat surfaces: no border plus shadow, no nested cards, no `transition: all`, no animation. Thread states seen in Chromium: loaded, RPC down and list missing. Loading ("Reading notes…") shows before data arrives. Empty ("No notes yet.") is source-only, since the live thread has notes. |

## 3. Findings and fixes

| # | Severity | Source | Finding | Action |
| --- | --- | --- | --- | --- |
| S1 | Medium | `site/index.html:6-7` | Share card missing: no `description`, `og:title` or `og:image`; the favicon is an empty `data:,`. Probe `share` failed: "missing or default: og:title, og:image, description". | **Not fixed**: the file is pinned by sha256 and the brief allows changing only the snapshot JSON. Named in the README's omissions. |
| W1 | Low | `site/index.html:6` | The `<title>` uses an em dash ("hidelists — public lists…"). The probe's `glyphs` check passed because it reads body text only. | Not fixed (pinned). |
| A1 | Low | `site/index.html:14-15` | `h2::before` puts a generated counter ("01") in front of each heading, which some screen readers announce as part of the heading. | Not fixed (pinned). It is decorative and short, and the probe's eyebrow check passed. |
| L1 | Low | `site/index.html:21,26` | Physical `padding-left` and `border-left` are used, not logical properties. The page is English-only; notes still get `dir="auto"`. | Not fixed (pinned). |
| T1 | Info | `tests/browser.mjs` | The first version of the browser test counted the RPC's 403 console error as a site error. | Fixed in the test: RPC 403 and 429 answers are reported as notes, and only other HTTP errors fail. |

No high finding: the product (the live filtered thread) and its main link are on the first screen at
390, and I saw this on `test/scratch/taste/shots/390.png` and `chromium-390-first.png`.

## 4. Verification (final source, final export)

Run on Node 24.21.0 with Playwright 1.66.0 and Chromium headless shell 1259. Some Chromium system
libraries were missing; I extracted them from Ubuntu packages into a temporary folder outside the
repository. Commands:

| Command | Result |
| --- | --- |
| `npm run build` | exit 0. Pins match; `dist/` has 4 files, 23,226 bytes (hashes in the README) |
| `npm run typecheck` (`tsc --noEmit -p .`) | exit 0 |
| `npm test` | 12 tests, 12 passed, exit 0 |
| `npm run verify:list` (public RPC) | exit 0: "head 26633121, checked 26633040, thread events 6, kind 0 notes 4 / newest matching note: 0x7a64…0ff9 (block 26632066) / list matches the chain" |
| `node tests/browser.mjs --engines chromium --rpc <mainnet RPC>` | exit 0: 33 checks passed, 0 failed |
| `node .imd/reads/skills/design-critic/scripts/taste.mjs --out test/scratch/taste` | exit 0: 15 of 16 passed; `share` failed (S1) |
| WebKit (`--engines webkit`) | **Not run.** WebKit would not start: system libraries are missing, `pw_run.sh` resets `LD_LIBRARY_PATH`, and there is no root to install them |

Interactions covered:

- **Unit tests** (`tests/hidelists.test.mjs`):
  - Any hide from any `data-lists` URL wins, even for holders.
  - `show=all` displays notes at once.
  - `holders-first` makes others wait until a list's `checked` reaches their block.
  - Any matching list counts as review; another contract does not; `tx` refs are reviewed per chain.
  - `holders-only` excludes others.
  - `data-tokens` minimums count whole tokens using `decimals()`.
  - An unknown `data-show` falls back to `all`.
  - `line()` gives one line of counts, with no note text, and names skipped lists.
  - On a sidenotes thread, hidden notes are not drawn, the thread's notes are restored, and the
    runs-left link goes to `https://explorer.imd.fun/heartbeats/<id>`.
  - The no-hook line appears when a thread has no hook.
  - The source sets no HTML, asks no wallet, sends no transaction and contacts only four hosts.
- **Browser** (`tests/browser.mjs`), at 390x844, 1280x800 and 320x844:
  - The counts line reads "1 note hidden: spam".
  - The notes drawn are "writing from appcaster" and "hi". The listed note and the note its author
    hid are absent.
  - The policy text loads.
  - No horizontal scroll, no console errors and no failed requests.
  - The only hosts contacted are the page itself and the public RPCs.
  - Tab and Enter on the example list link open the JSON.
  - A real `https://sidenotes.imd.site/sidenotes.js` thread loaded with the exported
    `hidelists.js` shows "1 note hidden: spam" and does not draw the listed note.
  - With the RPC down, the counts line reads "Could not read the thread. Reload to try again."
  - With the list returning 404, it reads "list skipped: lists/example.json".
- **Screenshots** (scratch only, not delivered):
  - `test/scratch/shots/chromium-{390,1280}-{first,full}.png`, `chromium-390-focus.png` and
    `chromium-sidenotes-thread.png`
  - `test/scratch/taste/shots/{390,1440}{,-full}.png`

## 5. Completion

**Incomplete:** the work is useful and checked in Chromium, but two parts are missing:

1. The share-card criterion (`description`, `og:title`, `og:image`, a real favicon) is not met. The
   pinned `index.html` lacks them, and the brief forbids changing it. Meeting it needs a new pin.
2. WebKit was not run on this machine.

Everything else stated in the brief is delivered and checked as above.
