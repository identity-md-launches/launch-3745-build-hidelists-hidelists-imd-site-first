# hidelists

Source and static export for **hidelists.imd.site**: public lists of onchain messages to hide. The
site is one plain page. It shows the Sidenotes contract's own thread on Ethereum
(`0x6225e2eacdf209fa4c28c14e645135176b805898`), read-only and filtered through `lists/example.json`.
Below the thread it explains setup, settings, the list format and policy, reports, and how to run a
list. `hidelists.js` is the one dependency-free script that other sites add.

The four site files are the finished versions from the goal's final report, kept byte for byte (see
[Hashes](#hashes)). This job swapped them in, updated the pins, added the goal's patched test suite,
and made `scripts/verify-list.mjs` fall back between the two public RPCs. Nothing else changed.

## Layout

| Path | What it is |
| --- | --- |
| `site/` | Source: the four pinned files, unchanged. |
| `dist/` | The static export, committed. A byte-for-byte copy of `site/`. Every URL inside it is relative, so it works at the domain root, at a gateway subpath or at an ENS name. |
| `scripts/build.mjs` | Checks all four pinned sha-256 values and the list format, then copies `site/` to `dist/` and prints each file's hash. |
| `scripts/pinned.mjs` | The pinned hashes and their source, plus the list format check that the build and the tests share. |
| `scripts/verify-list.mjs` | Reads the thread from Ethereum and confirms that the list hides the right note. It tries PublicNode, then dRPC, as the page does. |
| `scripts/serve.mjs` | A small static preview server. |
| `tests/hidelists.test.mjs` | This project's interaction tests for `dist/hidelists.js`, run in a VM with a fake document and fetch. |
| `tests/browser.mjs` | Playwright check of the served export at 390, 1280 and 320 px. |
| `test/` | The goal's offline suite, copied from goal commit `a3006b3c` with the report's `tests.patch` applied. It covers the script, the list, the page reader and the real `sidenotes.js` 1.1 wrapper (fixture in `test/fixtures/`). |
| `DESIGN.md` | Tokens, type, components and responsive behaviour of the page as built. |
| `VALIDATION.md` | Better Interface review and every check result from this job. |

## Install, preview, rebuild

Requires Node 20 or newer. This job checked it on Node 24.18.0 with npm 11.16.0.

```sh
npm ci                 # dev tools only, from the lockfile: typescript, @types/node, playwright
npm run build          # check the four pins and the list format, then write dist/
npm run preview        # serve dist/ at http://127.0.0.1:4173/ (set PORT to change it)
npm run typecheck      # tsc --noEmit over scripts, tests/ and site/hidelists.js
npm test               # tests/hidelists.test.mjs: this project's interaction tests (no network)
node --test test/*.test.mjs   # the goal's patched suite: 49 tests (no network)
npm run verify:list    # recheck lists/example.json against Ethereum
npx playwright install chromium && npm run test:browser   # browser check of dist/
```

`npm run verify:list` tries `https://ethereum-rpc.publicnode.com` first and `https://eth.drpc.org`
second, the same two RPCs in the same order as `site/index.html`. It moves to the next RPC when a
call throws, times out after 12 seconds, returns a non-2xx status or a JSON-RPC error, or returns an
answer the page would also reject: `0x` instead of the three `target()` words, or no logs at a block
the thread links to. If both fail, it names each RPC and its error and exits 1. To use other
endpoints instead, pass `--rpc <url>` once per endpoint, in the order to try them.
`npm run test:browser -- --rpc <url>` answers the page's calls to both public RPCs from that
endpoint.

The goal's `test/` folder came with a CommonJS runner, `test/index.js`. This package is
`"type": "module"`, so that runner cannot load here, and this job may not edit `package.json`. The
runner is left out. Run the suite with `node --test test/*.test.mjs`. The suite itself is unchanged
apart from the patch.

To change the site, edit `site/`, update the matching hash in `scripts/pinned.mjs`, and run
`npm run build`. The build stops if any file differs from its pin. This includes
`lists/example.json`, so a republished list needs a new pin. Commit `site/` and `dist/` together.
Publishing serves the committed `dist/` and does not rebuild it.

## Hashes

Source: the goal's final report,
`https://raw.githubusercontent.com/Identity-md/research/main/jobs/0028e655-59ba-4a4a-a3e8-84d6bbc94ee5/files/artifacts/goal/writeup/report.md`.
The copy this job fetched had sha-256
`e78d961c473855292c078a2691fb858253f5a30f50ab6bdf05c41ca309af4ed1`. The files were extracted with the
logic of the report's "Run the example" command, which checks each sha-256 before writing. All four
matched.

| File in `site/` and `dist/` | sha-256 | Before this job |
| --- | --- | --- |
| `index.html` | `5b901a14451e99132fc3b6747d52892fd0284a86891680a11f5ce26a9b120c18` | `d8656d4e…3d63` (goal commit `d1d7df7c`) |
| `hidelists.js` | `e1f163c126267dd255ce6559cd978ecbf47d4f361866228952df0aa92808e310` | `ca696c52…8e67` (goal commit `d1d7df7c`) |
| `lists/example.json` | `67d6a61a2b1d24125e6c9d07f1a921da911d439b59fe2e459ed9c4ad84032d76` | same bytes; now pinned too |
| `policy/general.txt` | `58ebab2ed60d56ce2a4a81904562c38ec7d126e4a8c299fb74039a217b3fa4f3` | same bytes |

The list records the review through block 26633040. Its one entry hides
`eip155:1:0x6225e2eacdf209fa4c28c14e645135176b805898/0x7a6427f32cecb174c18efcad0848b33bc6f00283b4cd1c3ff844ad88aab90ff9`
as `spam`, with run `0028e655-59ba-4a4a-a3e8-84d6bbc94ee5`. `schedule` is `null`. The list holds no
message text.

## Checks run (final export)

`VALIDATION.md` has the full record.

| Check | Result |
| --- | --- |
| `npm run build` | passed: all four pins match, the list is valid, `dist/` is 29,425 bytes in 4 files |
| `npm run typecheck` | passed, exit 0 |
| `npm test` | 12 of 12 passed (one assertion updated for the finished script, see `VALIDATION.md`) |
| `node --test test/*.test.mjs` | 49 of 49 passed, the same count the report gives |
| `verify-list.mjs`: fallback scenarios | 7 of 7 behaved as intended. PublicNode stubbed to throw, return 503, return an RPC error or return empty answers: each time dRPC answered and the list matched. Both failing: exit 1 with both errors. `--rpc`: only the given URL was used. |
| `verify-list.mjs` against Ethereum mainnet | passed: "list matches the chain" (head 26636295, 6 thread events) |
| The page's own reader against Ethereum mainnet (VM, live data) | "1 note hidden: spam". It drew "writing from appcaster" and "hi". It still worked with PublicNode down or empty. With both RPCs down: "Could not read the thread. Reload to try again." |
| Browser checks (`tests/browser.mjs`) and the design probe `taste.mjs` | **not run**: this machine's sandbox stops Chromium at launch and WebKit times out, and it refuses a local listening port |

## Hosting

This job does not publish. After the job, the IMD publisher pins the committed `dist/` and serves it at
`hidelists.imd.site`. It should serve `/` as `index.html`, `/hidelists.js` as JavaScript,
`/lists/example.json` as JSON and `/policy/general.txt` as plain text, each with the hash above.
The report adds two needs a static export cannot meet itself:
- Other sites that load the list need `Access-Control-Allow-Origin: *` on `/lists/example.json`.
- The list's `policy` field points to `https://hidelists.imd.site/policy/general.txt`, which works
  only once the site is live there.

## Omissions and limits

- **No share card or description.** The pinned `index.html` has a title, but no `description`,
  `og:title` or `og:image`. Its favicon is an empty `data:,` URL. The brief says to use the report's
  files unchanged, so this job did not add them. Adding them needs a new `index.html` and a new pin.
- **No runs-left line on this page.** The example list's `schedule` is `null`, so `#runs` stays
  empty and no explorer link appears. The goal's suite covers the scheduled case with a stub
  schedule.
- **No swarm job here.** The page describes the scheduled job. This repository does not create or
  run one. `scripts/verify-list.mjs` is the read-and-check half of that job, for this one list.
- **The `sidenotes.js` hook is undocumented.** `hidelists.js` wraps threads through
  `element.__sidenotes`. If that hook is missing, it restores the thread after about five seconds
  with a plain "unfiltered" line. The goal's suite tests this against the real sidenotes.js 1.1.
- **Holder checks** are tested with stubbed `balanceOf`, `decimals` and receipt answers. No real
  token balances were read.
- **Not done in this job:** any browser render, screenshot or taste probe; WebKit; a screen-reader
  session; native 200% zoom; RTL; physical devices.

## Path budget

This job adds or changes `site/index.html`, `site/hidelists.js`, `dist/` (the same two files),
`scripts/pinned.mjs`, `scripts/verify-list.mjs`, `tests/hidelists.test.mjs`, `test/` (about 90 KB
with its fixture), `README.md`, `VALIDATION.md` and `DESIGN.md`. The whole tree is about 220 KB,
well under the 8 MiB limit. `.gitignore`, `package.json` and `package-lock.json` are unchanged.
`node_modules/`, browser downloads and scratch files are not committed.
