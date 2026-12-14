## 1. Server ops

- [ ] 1.1 `features/diff-chunk-revert/server.js`: `chunkRevert` and `chunkRevertUndo` per the ops table
- [ ] 1.2 `npm test` passes; commit

## 2. Viewer hook

- [ ] 2.1 `public/diff.js`: `app.revertChunk = null`; render the `»` `Revert` button per design decision 2 in both viewers; click calls the hook with `(path, hunk, range)`
- [ ] 2.2 `npm test` and `npm run e2e` pass (core e2e: no `»` without the feature); commit

## 3. Feature client

- [ ] 3.1 `features/diff-chunk-revert/client.js`: `install(app)` assigns `app.revertChunk`, which confirms with `app.dialog` (`Revert Chunk?`, the `Lines a–b of <path> …` message, `Revert`), calls `chunkRevert`, refreshes, and shows the Undo banner with a 10 s timer. Undo calls `chunkRevertUndo`, removes the banner and refreshes, also on failure
- [ ] 3.2 `features/diff-chunk-revert/style.css`: `.chunk-revert` as a small borderless button in `--accent`
- [ ] 3.3 Commit

## 4. Verification

- [ ] 4.1 API tests `features/diff-chunk-revert/test/revert.test.js`: reverting the first of two hunks restores line 5 and keeps line 35, and `git diff --cached` stays empty; the undo patch restores the diff byte for byte; a stale hunk → `a.txt: file changed, refresh`; a `/dev/null` diff → `cannot revert a chunk of an added or deleted file: new.txt`; undo with a `b.txt` patch → `invalid patch`; undo after a conflicting edit → 400 with `patch does not apply`; `invalid path: ../x` for both ops
- [ ] 4.2 e2e `features/diff-chunk-revert/test/revert.e2e.js`: select `a.txt` with two hunks, click the first `Revert`, check the dialog message names `a.txt`, confirm, see one hunk left and the `Reverted a chunk of a.txt` banner, click `Undo`, see two hunks again. Screenshots (≤2): the confirm dialog, the banner after revert
- [ ] 4.3 `python3 -I tools/parity.py` runs and the done count does not drop (this change has no ledger action)
- [ ] 4.4 `npm test` and `npm run e2e` pass; commit
