## 1. Chunk model

- [ ] 1.1 `features/merge-viewer/ui/chunks.js` (pure): hunks → chunks, segments, apply / ignore / apply-all, result text, status line text
- [ ] 1.2 Unit tests `features/merge-viewer/test/chunks.test.js` for every Chunk model and Apply and ignore scenario, including CRLF lines and typed text surviving apply-all; commit

## 2. Server ops

- [ ] 2.1 `features/merge-viewer/server.js`: `mergeVersions` (stages, rebase swap, empty base, `-U0` header parse, refusal checks)
- [ ] 2.2 `mergeSave` with the unmerged re-check, then write and `git add`
- [ ] 2.3 API tests for 2.1 and 2.2 pass; commit

## 3. Client

- [ ] 3.1 `client.js`: register `mergeTool.open` from `../conflict-list/ui/merge-tool.js`
- [ ] 3.2 `ui/viewer.js`: the three-pane modal, aligned rows, »/«/× per chunk, editable result segments, status line, Apply All Non-Conflicting Changes
- [ ] 3.3 Apply (unprocessed confirm, `mergeSave`, close, refresh) and Cancel (dirty confirm)
- [ ] 3.4 `style.css` under `.merge-*`; `npm test` passes; commit

## 4. Verification

- [ ] 4.1 API tests `features/merge-viewer/test/*.test.js` cover every op family: `mergeVersions` (both modified, both added, rebase swap, each refusal 400) and `mergeSave` (writes and stages, `not in conflict`, `invalid path`)
- [ ] 4.2 E2E `features/merge-viewer/test/merge-viewer.e2e.js`: a conflicting merge; Git ▸ `Resolve Conflicts…`, select `f.txt`, `Merge…`; click `Apply All Non-Conflicting Changes`, then « in the right pane on the conflict; `Apply`; assert `f.txt` on disk and that `git ls-files -u` is empty. At most 2 screenshots (viewer before and after resolving)
- [ ] 4.3 `python3 -I tools/parity.py`: this change adds no ledger action (Merge… is already counted), so check that the ledger shows no regression
- [ ] 4.4 `npm test` and `npm run e2e` pass; commit
