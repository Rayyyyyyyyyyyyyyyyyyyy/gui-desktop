## 1. Core commit during a merge

- [x] 1.1 API test first in `features/conflict-list/test/commit-merge.test.js`: a resolved merge commits with two parents; unresolved, hunks, amend and a resolved cherry-pick are refused with the spec's messages, and `MERGE_HEAD` survives each refusal
- [x] 1.2 `server.js` `commit`: the merge path of Decision 3. The existing `test/api.test.js` passes unchanged; commit

## 2. Server ops

- [x] 2.1 `features/conflict-list/server.js`: `conflictList` with the rebase swap
- [x] 2.2 `conflictAccept` with the `side`, path and `not in conflict` checks, checkout+add or rm per path
- [x] 2.3 API tests for 2.1 and 2.2 pass; commit

## 3. Client

- [ ] 3.1 `client.js`: `app.onRefresh` keeps the conflict set; `change` menu group first; `main` menu `Resolve Conflicts…` after Fetch
- [ ] 3.2 `ui/dialog.js`: the `Conflicts` modal with Name / Yours / Theirs, multi-select, Accept Yours, Accept Theirs, Merge… (enabled when `app.use('merge.tool')` is defined), Close, auto-close when empty
- [ ] 3.3 The Merge Conflicts group through `app.addChangesGroup` (design Decision 4)
- [ ] 3.4 `style.css` under `.conflict-*`; `npm test` passes; commit

## 4. Verification

- [ ] 4.1 API tests `features/conflict-list/test/*.test.js` cover every op family: `conflictList` (both modified, deleted by them, rebase swap, empty), `conflictAccept` (yours, theirs, deleting side, rebase swap, each 400), and the core commit merge path
- [ ] 4.2 E2E `features/conflict-list/test/conflict-list.e2e.js`: a conflicting merge; the Changes tree shows `Merge Conflicts` first with `f.txt` and no checkbox; right-click `f.txt` shows `Accept Theirs`; Git ▸ `Resolve Conflicts…`, Accept Theirs closes the dialog; commit → the top log row is the merge commit with two parents. At most 2 screenshots (Conflicts dialog, Changes menu)
- [ ] 4.3 `python3 -I tools/parity.py` shows Resolve Conflicts…, Accept Theirs and Accept Yours as done
- [ ] 4.4 `npm test` and `npm run e2e` pass; commit
