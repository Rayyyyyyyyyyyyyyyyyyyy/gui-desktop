## 1. Server ops

- [ ] 1.1 `features/pull-merge-rebase-dialogs/server.js`: `dialogPull` and `dialogMerge` with enum validation (`invalid pull mode: <x>`, `invalid merge mode: <x>`), `Specify branch` on empty input, `ctx.ref` on names
- [ ] 1.2 `dialogReset` resolving `<ref>^{commit}` first, then `git reset --<mode> <hash>`
- [ ] 1.3 `dialogCheckout` (`git checkout <ref> --`, `Specify reference` on empty input) and `dialogRefs`

## 2. Client

- [ ] 2.1 `features/pull-merge-rebase-dialogs/client.js`: the four `main` contributions with the anchors from design.md
- [ ] 2.2 Pull…, Merge…, Rebase… dialogs through `app.dialog` with defaults from `app.state`; refresh in `finally`
- [ ] 2.3 Reset HEAD… dialog plus the `Hard` confirm naming the target
- [ ] 2.4 `ui/refDialog.js`: input with `<datalist>` from `dialogRefs` for Checkout Tag or Revision…

## 3. Tests and verification

- [ ] 3.1 API tests `features/pull-merge-rebase-dialogs/test/pull-merge-rebase-dialogs.test.js` with a bare remote: pull `ff-only` success and diverged failure, pull `rebase`, pull conflict leaves `MERGE_HEAD`; merge `no-ff` with message, `squash`, conflict, unknown branch; core `rebase` of current and of another branch; reset `mixed` to `HEAD~1`, `hard`, unknown commit; checkout tag detaches, checkout blocked by local change; `dialogRefs` lists branches, remote branches and tags without `origin/HEAD`; 400s for `invalid ref: --orphan`, `invalid merge mode: octopus`, `Specify branch`
- [ ] 3.2 E2E `features/pull-merge-rebase-dialogs/test/pull-merge-rebase-dialogs.e2e.js`: Git ▸ `Merge…`, type `side`, pick `--no-ff`, message `Merge side`, OK; assert the log's top row reads `Merge side`. Then Git ▸ `Reset HEAD…` to `HEAD~1` with `Hard`, confirm, assert the top row is the previous commit. At most 2 screenshots (Merge dialog, Reset Head dialog)
- [ ] 3.3 `python3 -I tools/parity.py` shows `Git.Reset` and `GitCheckoutFromInputAction` as done, and `Git.Pull`, `Git.Merge`, `Git.Rebase` still done
- [ ] 3.4 `npm test` and `npm run e2e` pass
