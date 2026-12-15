## 1. Server ops

- [x] 1.1 `features/pull-merge-rebase-dialogs/server.js`: `dialogPull` and `dialogMerge` with enum validation (`invalid pull mode: <x>`, `invalid merge mode: <x>`), `Specify branch` on empty input, `ctx.ref` on names
- [x] 1.2 `dialogReset` resolving `<ref>^{commit}` first, then `git reset --<mode> <hash>`

## 2. Client

- [ ] 2.1 `features/pull-merge-rebase-dialogs/client.js`: the three `main` contributions with the anchors from design.md
- [ ] 2.2 Pull…, Merge…, Rebase… dialogs through `app.dialog` with defaults from `app.state`; refresh in `finally`; Rebase… `--interactive` through `app.use('rebase.interactive')`, left out when undefined
- [ ] 2.3 Reset HEAD… dialog plus the `Hard` confirm naming the target

## 3. Tests and verification

- [ ] 3.1 API tests `features/pull-merge-rebase-dialogs/test/pull-merge-rebase-dialogs.test.js` with a bare remote: pull `ff-only` success and diverged failure, pull `rebase`, pull conflict leaves `MERGE_HEAD`; merge `no-ff` with message, `squash`, conflict, unknown branch; core `rebase` of current and of another branch; reset `mixed` to `HEAD~1`, `hard`, unknown commit; 400s for `invalid ref: --orphan`, `invalid merge mode: octopus`, `Specify branch`
- [ ] 3.2 E2E `features/pull-merge-rebase-dialogs/test/pull-merge-rebase-dialogs.e2e.js`: Git ▸ `Merge…`, type `side`, pick `--no-ff`, message `Merge side`, OK; assert the log's top row reads `Merge side`. Then Git ▸ `Reset HEAD…` to `HEAD~1` with `Hard`, confirm, assert the top row is the previous commit. At most 2 screenshots (Merge dialog, Reset Head dialog)
- [ ] 3.3 `python3 -I tools/parity.py` shows `Git.Reset` as done, and `Git.Pull`, `Git.Merge`, `Git.Rebase` still done
- [ ] 3.4 `npm test` and `npm run e2e` pass
