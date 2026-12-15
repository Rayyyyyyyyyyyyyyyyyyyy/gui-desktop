## 1. Server ops

- [ ] 1.1 `features/push-dialog/server.js`: `pushPreview` (branch, unborn, remotes, upstream split, `isNew`, outgoing commits via `parseLog`) with the three failure messages
- [ ] 1.2 `pushRun` with `ctx.ref` on `remote` and `target`, `tags` in `none|all|current` (`invalid tags mode: <x>`), boolean `force`, `-u` when no upstream

## 2. Dialog

- [ ] 2.1 `features/push-dialog/ui/dialog.js`: modal with branch row, remote select, target input, `New` marker, commit list, files list, diff pane via `app.renderDiff`
- [ ] 2.2 Commit selection loads `commitDetails`; file click loads `commitDiff`; target edits refetch `pushPreview`
- [ ] 2.3 `Push tags` checkbox with `All` / `Current Branch`; `Push` with a ▾ dropdown holding `Force Push` (confirm through `app.dialog`), `Cancel`; Esc and ⌘↩; key propagation stopped
- [ ] 2.4 `features/push-dialog/client.js`: `install(app)` sets `app.push`; no top-level DOM access, so `test/menu.test.js` still passes

## 3. Tests and verification

- [ ] 3.1 API tests `features/push-dialog/test/push-dialog.test.js` against a bare remote in a temp dir: preview with upstream (2 ahead), new branch without upstream, edited target, detached, unborn, no remote; run with `-u`, edited target, `--tags`, rejected non-fast-forward, force with lease after amend, stale lease rejected; 400s for `invalid ref: --delete` and `invalid tags mode: some`
- [ ] 3.2 E2E `features/push-dialog/test/push-dialog.e2e.js`: clone of a bare remote with one new commit, press ⌘⇧K, assert the dialog lists the subject, click the commit and see its file, click `Push`, assert the bare repo's `main` equals local HEAD. At most 2 screenshots (dialog with files and diff)
- [ ] 3.3 `python3 -I tools/parity.py` still shows `Vcs.Push` as done
- [ ] 3.4 `npm test` and `npm run e2e` pass
