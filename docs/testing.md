# Tests

`npm test` runs both fast layers in Vitest, in a few seconds (2.6 s, 332 tests, 30 Nov 2026). `npm run lint` runs the
landmines rules. Nothing here starts a browser. The Chromium scenes are not part of this run.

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
  - `scripting.executeScript` runs the app's own page function in a jsdom Google Photos tab, whose fetch MSW answers.
- **`delete-world.mjs` and `upload-world.mjs`** wire the real `photos.js`, `youtube.js`, `transfer.js` and `records.js` together, as app.js does.
  - The delete and upload tests run that real code, not hand-built stand-ins.
  - An upload's last part can be held open, so a test can end uploads in the order it wants.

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

The counts are from build016. Lower an entry when a catch goes; never raise one.

**Off:**
- `no-comments` and the style and layout rules: comments carry the reasons and the owner's decisions.
- `colocated-tests` and `test-dir-only-cross-functional`: tests cannot live in `extension/`, which ships and is the live folder.

**Why Vitest:** the rules cannot see `node:test`. A planted `mock.fn(impl)`, an `assert` in a branch and a wall-clock bound all passed unseen. Under Vitest, `expect` is checked.

**Forced lines:** one double stays, on its own line with a `-- Forced:` reason (`test/support/dom-setup.mjs`: jsdom has no layout, so nothing scrolls).

## Rules for a new test

- Run the real module. Network through MSW, Chrome through the stand-in. No `vi.fn(impl)` or `mock*`.
- Await a signal, never a sleep or a poll. A held step resolves a promise when it starts.
- One behaviour per test. Expected values sit in the case table, never computed from the case.
- Prove it can fail: remove the product guard it is about, in a throwaway copy, and see it go red.
  - The delete guards in `trash.js` and `gate.js` and the upload guards in `queue.js` were all checked this way on 30 Nov 2026.
  - Guards that cannot be reached through the real modules are double guards (listed in the commit).
