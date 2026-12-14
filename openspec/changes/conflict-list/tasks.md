## 1. Decisions before code

- [ ] 1.1 Get the user's choice for the Merge Conflicts group (design Open Questions, option a or b) and record it in design.md

## 2. Core commit during a merge

- [ ] 2.1 API test first in `features/conflict-list/test/commit-merge.test.js`: a resolved merge commits with two parents; unresolved, hunks, amend and a resolved cherry-pick are refused with the spec's messages, and `MERGE_HEAD` survives each refusal
- [ ] 2.2 `server.js` `commit`: the merge path of Decision 3. The existing `test/api.test.js` passes unchanged; commit

## 3. Server ops

- [ ] 3.1 `features/conflict-list/server.js`: `conflictList` with the rebase swap
- [ ] 3.2 `conflictAccept` with the `side`, path and `not in conflict` checks, checkout+add or rm per path
- [ ] 3.3 API tests for 3.1 and 3.2 pass; commit

## 4. Client

- [ ] 4.1 `ui/merge-tool.js` exporting `mergeTool = { open: null }`
- [ ] 4.2 `client.js`: `app.onRefresh` keeps the conflict set; `change` menu group first; `main` menu `Resolve Conflicts…` after Fetch
- [ ] 4.3 `ui/dialog.js`: the `Conflicts` modal with Name / Yours / Theirs, multi-select, Accept Yours, Accept Theirs, Merge… (hook-enabled), Close, auto-close when empty
- [ ] 4.4 The Merge Conflicts group, as decided in 1.1
- [ ] 4.5 `style.css` under `.conflict-*`; `npm test` passes; commit

## 5. Verification

- [ ] 5.1 API tests `features/conflict-list/test/*.test.js` cover every op family: `conflictList` (both modified, deleted by them, rebase swap, empty), `conflictAccept` (yours, theirs, deleting side, rebase swap, each 400), and the core commit merge path
- [ ] 5.2 E2E `features/conflict-list/test/conflict-list.e2e.js`: a conflicting merge; right-click `f.txt` shows `Accept Theirs`; Git ▸ `Resolve Conflicts…`, Accept Theirs closes the dialog; commit → the top log row is the merge commit with two parents. At most 2 screenshots (Conflicts dialog, Changes menu)
- [ ] 5.3 `python3 -I tools/parity.py` shows Resolve Conflicts…, Accept Theirs and Accept Yours as done
- [ ] 5.4 `npm test` and `npm run e2e` pass; commit
