# hidelists

Source and static export for **hidelists.imd.site**: public lists of onchain messages to hide. The
site is one plain page. It shows the Sidenotes contract's own thread on Ethereum
(`0x6225e2eacdf209fa4c28c14e645135176b805898`), read-only and filtered through `lists/example.json`.
Below the thread it explains setup, settings, the list format and policy, reports, and how to run a
list. `hidelists.js` is the one dependency-free script that other sites add.

The page, the script and the policy are the requester's pinned files, kept byte for byte. This
assignment changed only the snapshot list and added the build, the checks and the documentation.

## Layout

| Path | What it is |
| --- | --- |
| `site/` | Source. `index.html`, `hidelists.js` and `policy/general.txt` are the pinned files, unchanged. `lists/example.json` is the updated snapshot. |
| `dist/` | The static export, committed. A copy of `site/`. All URLs inside it are relative, so it works at a gateway subpath or an ENS name. |
| `scripts/build.mjs` | Checks the pinned sha256 values and the list format, then copies `site/` to `dist/` and prints each file's hash. |
| `scripts/pinned.mjs` | Pinned hashes, plus the list format check shared by the build and the tests. |
| `scripts/verify-list.mjs` | Reads the thread from Ethereum and confirms that the list hides the right note. |
| `scripts/serve.mjs` | A small static preview server. |
| `tests/hidelists.test.mjs` | Interaction tests for `hidelists.js` in a VM with a fake document and fetch. |
| `tests/browser.mjs` | Playwright check of the served export at 390, 1280 and 320 px. |
| `DESIGN.md` | Tokens, type, components and responsive behaviour of the page as built. |
| `VALIDATION.md` | Better Interface review, the design probe and every check result. |

## Install, preview, rebuild

Requires Node 20 or newer (checked on Node 24.21.0, npm 11.19.0).

```sh
npm install            # dev tools only: typescript, @types/node, playwright
npm run build          # verify pins and the list, then write dist/
npm run preview        # serve dist/ at http://127.0.0.1:4173/ (PORT=... to change)
npm run typecheck      # tsc --noEmit over scripts, tests and site/hidelists.js
npm test               # hidelists.js interaction tests (no network)
npm run verify:list    # recheck lists/example.json against Ethereum (public RPC by default)
npx playwright install chromium && npm run test:browser   # browser check of dist/
```

`npm run verify:list -- --rpc <url>` and `npm run test:browser -- --rpc <url>` use another Ethereum
mainnet RPC. The browser test then answers the page's calls to the two public RPCs from that
endpoint, so a run is not at the mercy of their free-tier rate limits. Without `--rpc` it uses
`https://ethereum-rpc.publicnode.com` and `https://eth.drpc.org`, as the page does.

To change the site, edit `site/` and run `npm run build`. The build refuses to run if a pinned file
no longer matches its hash. Commit `site/` and `dist/` together. Publishing serves the committed
`dist/` and does not rebuild it.

## The snapshot list

`site/lists/example.json` differs from the pinned snapshot in three values, as the brief requires:

| Field | Pinned | Now |
| --- | --- | --- |
| `made` | `2026-12-15T01:28:52.402Z` | `2026-12-15T03:34:47.000Z` |
| `sources[0].checked` | `26632410` | `26633040` |
| `entries[0].run` | `null` | `0028e655-59ba-4a4a-a3e8-84d6bbc94ee5` |

The verified ref is kept:
`eip155:1:0x6225e2eacdf209fa4c28c14e645135176b805898/0x7a6427f32cecb174c18efcad0848b33bc6f00283b4cd1c3ff844ad88aab90ff9`,
reason `spam`. `schedule` stays `null`. I read the thread from Ethereum mainnet on 2026-12-15 (head
26633094; source named: `https://ethereum-rpc.publicnode.com`). The walk followed `target().last`
back through every block. It found 6 events: 4 kind 0 notes, 1 like and 1 author hide. Up to block
26633040, the newest kind 0 note starting "test note for hidelists" is
`0x7a64…0ff9` at block 26632066, so it is the only entry. The list contains no message text.

## Hashes

Pinned at commit `d1d7df7c9cadcea536787e125aca4ec9dd7f6aec`. All four downloads matched before use.

| File in `dist/` | sha256 | Status |
| --- | --- | --- |
| `index.html` | `d8656d4ea041c9190ba7ec0938bb66b2fe5de9fa518f0f8e53ab61ce69a53d63` | pinned, unchanged |
| `hidelists.js` | `ca696c52ddbe200229579cda4c2edb4ef0e2774dd4b6c3310763e47650c48e67` | pinned, unchanged |
| `policy/general.txt` | `58ebab2ed60d56ce2a4a81904562c38ec7d126e4a8c299fb74039a217b3fa4f3` | pinned, unchanged |
| `lists/example.json` | `67d6a61a2b1d24125e6c9d07f1a921da911d439b59fe2e459ed9c4ad84032d76` | changed as above (pinned snapshot was `880f09fc…c977`) |

## Checks run (final export)

The full record, with output, is in `VALIDATION.md`.

| Check | Result |
| --- | --- |
| `npm run build` | passed: pins match, list valid, `dist/` is 23,226 bytes in 4 files |
| `npm run typecheck` | passed, exit 0 |
| `npm test` | 12 of 12 passed |
| `npm run verify:list` against the public RPC | passed: "list matches the chain" |
| `npm run test:browser` (Chromium) | all checks passed at 390, 1280 and 320 px, plus a live `sidenotes.js` thread and the RPC-down and list-missing states |
| Design probe `taste.mjs` | 15 of 16 passed. `share` failed: see below |
| WebKit | not run: its browser would not start on this machine (missing system libraries, no root) |

## URL

No URL was assigned in this run. The intended address is `hidelists.imd.site`. Hosting happens after
the job, from the committed `dist/`. Nothing was published from here.

## Omissions and limits

- **No share card or description.** The pinned `index.html` has a title but no `description`,
  `og:title` or `og:image`, and its favicon is an empty `data:,` URL. The brief pins that file by
  sha256 and says to change only the snapshot JSON, so I did not add them. This is the one failed
  probe check. To add them, update the pin.
- **No runs-left line on this page.** The example list's `schedule` is `null`, as the brief
  requires, so `hidelists.js` has no schedule to show and no explorer link appears. The runs-left
  line and its `https://explorer.imd.fun/heartbeats/<schedule id>` link are covered by a unit test
  with a stand-in schedule ID that never ships. No real schedule exists to link to.
- **No swarm job here.** The page describes the scheduled job (read since `checked`, apply the
  policy, rewrite the list, republish its own site). This repository does not create or run one.
  `scripts/verify-list.mjs` is the read-and-check half of that job, for this one list.
- **The `sidenotes.js` hook is undocumented.** `hidelists.js` filters threads through
  `element.__sidenotes`, which sidenotes.js 1.1 sets today. If it changes, the script prints a plain
  "not filtered" line, and a unit test covers that case.
- **Holder checks** (`data-tokens`, `holders-first`, `holders-only`) are tested with stubbed
  `balanceOf` and `decimals` answers. No real token balances were read.
- **Not done:** WebKit, a real screen-reader session, native 200% zoom, RTL and physical devices.

## Path budget

Committed by this work: `.gitignore` (ignores `node_modules/` only), `package.json`,
`package-lock.json`, `tsconfig.json`, `site/`, `dist/`, `scripts/`, `tests/`, `README.md`,
`DESIGN.md` and `VALIDATION.md`. Together they are about 110 KB, well under the 8 MiB limit.
`node_modules/`, browser downloads and screenshots are not committed.
