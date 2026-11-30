# Tests

`npm test` runs both fast layers in Vitest. `npm run lint` runs the landmines rules. Nothing here starts a browser,
and the Chromium scenes are not part of this run.

**Numbers on 30 Nov 2026, against build016c (0.16.0):**
- 1253 tests in 38 files: 25 unit, 13 dom.
- 3.4 to 3.7 s for the whole run, at a load average of 3 to 7.
- 1251 pass and 2 are expected fails (`test.fails`, see "Known gaps" below); `npm test` exits 0.
- `npm run lint` exits 0.

| Layer | Where | Runs in | What it is for |
| --- | --- | --- | --- |
| unit | `test/unit/` | Node | lib/ and ui/ modules, and the real upload and delete paths |
| dom | `test/dom/` | jsdom | app.html with app.js, and the dialogs, driven the way a person uses them |

## How the tests reach Google

- **The network goes only through MSW** (`onUnhandledRequest: 'error'`, so an unexpected request fails the test):
  - Google Photos (`test/support/photos-site.mjs`);
  - the YouTube Data API and the resumable upload (`youtube-api.mjs`, `delete-world.mjs`, `upload-world.mjs`);
  - sign-in and revoke.
- **One stand-in for `chrome.*`** (`test/support/chrome.mjs`, `chrome-page.mjs`), because Node and jsdom have no extension APIs:
  - storage keeps Chrome's rules (structured clone, get/set/remove);
  - `scripting.executeScript` runs the app's own page function in a jsdom Google Photos tab, whose fetch MSW answers;
  - that tab has Node's `AbortController`, as a real tab has one set that its fetch accepts.
- **`delete-world.mjs` and `upload-world.mjs`** wire the real `photos.js`, `youtube.js`, `transfer.js` and `records.js` together, as app.js does.
  - The delete and upload tests run that real code, not hand-built stand-ins.
  - An upload's last part can be held open, so a test can end uploads in the order it wants, or press Stop while two are half sent.
- **Page scenes** (`test/dom/scenes/`) open app.html on one state of Google Photos, YouTube and storage. Each test file is one page:
  - `page-upload.mjs`: uploads that really go, with the bytes compared at YouTube;
  - `two-tabs.mjs`: two Google Photos tabs, one of them signed out or another account (`/u/1/`).

## The safety guards

`test/unit/safety.test.mjs` holds what must never change:
- **The album list is read one way only:** `Z5xsfc`, read-only, with its exact arguments, page by page, 10 pages at most. This runs through the real `photos.js`.
- **Nowhere in the shipped files** (this reads the source, because the point is that such a thing is nowhere at all):
  - no call that removes from an album, touches the locked folder, or sends an HTTP DELETE;
  - no call that makes, fills or reads the contents of an album;
  - `Z5xsfc` once, and the trash call `XwAOJf` once;
  - no banned words: "Safe to delete", "Delete without a copy".

## Landmines

[landmines](https://github.com/interfere-inc/landmines) (`@interfere/landmines` 0.4.0, Oxlint) is used as it ships, as in pdkef.
Config: `.oxlintrc.json`, with Oxlint's own categories off.

**On:** every rule of the recommended set, plus `package-exports` and `no-github-scripts`.

**`no-silent-catch`** reads `extension/` with an `allow` map of today's counts, so nothing in the shipped code was edited:

| File | Count |
| --- | --- |
| `app.js` | 11 |
| `transfer.js` | 2 |
| `move.js` | 1 |

Lower an entry when a catch goes; never raise one.

**Off:**
- `no-comments` and the style and layout rules: comments carry the reasons and the owner's decisions.
- `colocated-tests` and `test-dir-only-cross-functional`: tests cannot live in `extension/`, which ships and is the live folder.

**Why Vitest:** the rules cannot see `node:test`. A planted `mock.fn(impl)`, an `assert` in a branch and a wall-clock bound all passed unseen. Under Vitest, `expect` is checked.

**Forced lines:** one double stays, on its own line with a `-- Forced:` reason (`test/support/dom-setup.mjs`: jsdom has no layout, so nothing scrolls).

## Rules for a new test

- Run the real module. Network through MSW, Chrome through the stand-in. No `vi.fn(impl)` or `mock*`. The only source read is the safety guard above.
- Await a signal, never a sleep or a poll. A held step resolves a promise when it starts.
- One behaviour per test. Expected values sit in the case table, written out, never computed from the case.
- Prove it can fail: remove the product guard it is about, in a throwaway copy, and see it go red.
  - Run each such try under a hard kill (`timeout -s KILL 60`, Vitest with `--pool=threads`). A removed guard can livelock the page, and then no test timeout fires.
  - A run where no test ran is broken, not green.
  - This was done on 30 Nov 2026 for every test file. A guard that cannot be reached through the real modules is a double guard, and is named as one.

## Known gaps

- **w2, second check, an expected fail (`test.fails`), for 0.16.1.** With another account's tab (`/u/1/`) opened first, the app still reads from it ("the app still reads the first signed-in tab"). From build016b his choices are kept (w2's first check passes). The expected fail turns red the day the reads are fixed; take the mark off then.
- **w4, an expected fail (`test.fails`), for 0.16.1** (owner, 30 Nov 2026: "Yes, fix in 0.16.1"). The app is opened from his own tab (`?tab=`), which is signed out, while another account's tab is signed in. The other account's empty library erases his choices: "a signed-out own tab plus a signed-in other account still erases choices; the fix is to recognise his account". The expected fail turns red the day it is fixed; take the mark off then.
- **Latent, for 0.16.1:** `visName('constructor')` and `visWho('constructor')` in `gate.js` return a function, not null: the lookup reaches `Object.prototype`. Only values from `VIS` are passed today, so nothing reaches it. No test pins it, so the suite stays green.
- **Not on the page:**
  - the start screen: it calls `matchMedia`, which jsdom has not got, and a second forced double is not allowed;
  - the slow-processing note (`SLOW_NOTE`): it needs a video still processing on YouTube after an hour.
