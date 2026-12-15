## 1. Patch builder

- [x] 1.1 `git.js`: add `selectLines(hunk, include)` per design decision 4
- [x] 1.2 `features/diff-line-selection/test/patch.test.js`: an excluded `+` is dropped; an excluded `-` becomes context; the header's new count is recomputed; an excluded last `+` drops its `\ No newline` line; `git apply --cached --check` accepts two partial hunks of one file in a temp repo
- [x] 1.3 `npm test` passes; commit

## 2. Server commit op

- [ ] 2.1 `server.js` `commit`: accept `{ hunk, lines }` items, validate them (`invalid line selection: <path>`), keep the stale check, and build the patch with `selectLines` in diff order
- [ ] 2.2 `npm test` passes, including the existing hunk-subset and stale-hunk API tests unchanged; commit

## 3. Selection model

- [ ] 3.1 `public/diffmodel.js`: `changedIdx`, `setLine`, `setHunk`, `resetFile`, `prune`, `hunkState`, `commitHunks`
- [ ] 3.2 `features/diff-line-selection/test/selection.test.js`: the invariant holds after every helper (no hunk in both fields, no empty or full `lines` set); excluding all lines moves the hunk to `excluded`; `commitHunks` returns null for a fully included file and the `{ hunk, lines }` form for a partial hunk
- [ ] 3.3 `public/changes.js`: grep `excluded` in `public/` and `features/` and route every write through the helpers (Changes tree click, hunk listener, `showLocalDiff` pruning, refresh hook, `app.commitOnly`); `fileState` uses `hunkState`; `commit()` sends `commitHunks`
- [ ] 3.4 Commit

## 4. Viewer

- [ ] 4.1 `public/diff.js`: the `lineChecked` option, the three-state `checked`, and the labels `Include removed line <n>` / `Include added line <n>` in both viewers
- [ ] 4.2 `public/changes.js`: the `#diffBody` `change` listener handles `[data-line]`
- [ ] 4.3 `docs/features.md`: update the `state.sel` row and the `renderDiff` row
- [ ] 4.4 `npm test` and `npm run e2e` pass; commit

## 5. Verification

- [ ] 5.1 API tests `features/diff-line-selection/test/commit.test.js`: commit one of two added lines (`git show HEAD:a.txt` and `git diff`); keep a removed line; two partial hunks in one file; no-newline file; `invalid line selection: a.txt` for a context index, for `lines: []`, and for a non-integer; stale hunk → `a.txt: file changed, refresh` with `git log -1` unchanged
- [ ] 5.2 e2e `features/diff-line-selection/test/lines.e2e.js`: select `a.txt`, uncheck `Include added line 3`, see the hunk checkbox and the Changes checkbox indeterminate, commit with ⌘↩, and assert `git show HEAD:a.txt` and that `a.txt` is still in Changes. Repeat the uncheck in `Unified viewer`. Screenshots (≤2): side-by-side with a partial hunk, unified with a partial hunk
- [ ] 5.3 `python3 -I tools/parity.py` runs and the done count does not drop (this change has no ledger action)
- [ ] 5.4 `npm test` and `npm run e2e` pass; commit
