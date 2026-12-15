## 1. Pure diff model

- [x] 1.1 Create `public/diffmodel.js` (no imports, no DOM) with `rows`, `pairs`, `wordRanges`, `sameIgnoring`, `fragments`, `paint` per design decisions 1–3, including the `shortcut:` comment on the word-diff cap
- [x] 1.2 `features/diff-display-modes/test/diffmodel.test.js`: rows and `idx` for a hunk with `\ No newline at end of file`; pairing of uneven runs; `wordRanges` marks only `1`/`2` in `const total = 1;`→`2;`; `sameIgnoring` for trim and all; `fragments` gives 1 / 23 / 2 for the 40-line fixture and omits the trailing fragment when the length is null; `paint` escapes `<` and nests overlapping ranges
- [x] 1.3 `npm test` passes; commit

## 2. Viewer in `public/diff.js`

- [x] 2.1 Render side-by-side and unified from `rows`/`pairs`, keeping the `tr.hunk` header rows and `renderDiff`'s `checked` option unchanged
- [x] 2.2 Apply word marks (`Highlight words`) and `ws-same` (whitespace modes) through `paint`
- [x] 2.3 Fold rows `tr.fold` from `fragments`. Expand on click when text is known; render expanded when collapse is off
- [x] 2.4 Add `app.diffView`, `app.setDiffView(partial)` and `app.diffText(path)` (default resolves null). Fetch the text once per shown local diff
- [x] 2.5 Toolbar `#diffToolbar`: three dropdown buttons that show the current label and open `openMenu` with the options, plus the `Collapse Unchanged Fragments` toggle button (`aria-pressed`). All call `app.setDiffView`. Hidden with no diff. No new core CSS: buttons reuse core `button` styles
- [x] 2.6 `npm test` and `npm run e2e` pass unchanged (core e2e runs without the feature); commit

## 3. Feature folder

- [x] 3.1 `features/diff-display-modes/server.js`: `diffDisplayText` per the ops table
- [x] 3.2 `features/diff-display-modes/client.js`: wrap `app.setDiffView` to persist with `app.settings.set('diffDisplay', …)`, replace `app.diffText`, load and parse `app.settings.get('diffDisplay')` in the first `app.onRefresh` hook. No top-level DOM access
- [x] 3.3 `features/diff-display-modes/style.css`: `.word` mark and `.ws-same` colours from the theme variables (word mark: stronger `--removed`/`--added` tint)
- [x] 3.4 Commit

## 4. Verification

- [x] 4.1 Unit test: the stored-value parser keeps legal fields and defaults the rest (`{ viewer: 'tabs', collapse: false }` → default viewer, collapse off). API tests `features/diff-display-modes/test/text.test.js`: `diffDisplayText` returns the text of a file, `{ text: null }` for a symlink and for a path through a symlinked directory, and 400 `invalid path: ../x`
- [x] 4.2 e2e `features/diff-display-modes/test/display.e2e.js` on the 40-line fixture: fold rows read `1 unchanged line`, `23 unchanged lines`, `2 unchanged lines`; click the middle fold and see line 20; F7 twice puts hunk 2 at the top; pick `Unified viewer` and `Ignore whitespaces`, restart the server with the same `stateDir`, open a different repo, and the toolbar keeps both. Screenshots (≤2): collapsed side-by-side with word marks, unified expanded
- [x] 4.3 `python3 -I tools/parity.py` runs and the done count does not drop (this change has no ledger action)
- [x] 4.4 `npm test` and `npm run e2e` pass; commit
