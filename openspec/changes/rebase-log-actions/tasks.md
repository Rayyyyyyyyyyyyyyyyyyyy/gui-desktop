## 1. Presets and menu

- [x] 1.1 `features/rebase-log-actions/ui/presets.js` (pure): `drop`, `squash`, `reword`
- [x] 1.2 Unit tests `features/rebase-log-actions/test/presets.test.js`: drop two, squash adjacent, squash non-adjacent (order of unselected rows kept), reword
- [x] 1.3 `client.js`: the four items after `Edit Commit Message…` with the enablement rules and the `Drop Commit` / `Drop Commits` label
- [x] 1.4 Drop Commits and Squash Commits… (dialog, then `runPlan`); `npm test` passes; commit

## 2. Message items

- [x] 2.1 Edit Commit Message… through `contribute('commit', [item], { anchor: 'replace', relativeTo: 'Edit Commit Message…' })`: HEAD runs core's `headMessage` and `reword` ops, older commits use `commitDetails`, the dialog, the `reword` preset and `runPlan`
- [x] 2.2 Fixup… and Squash Into…: `app.setMessage('fixup! <subject>')` / `'squash! <subject>'`, then `app.focusMessage()`
- [x] 2.3 `npm test` passes; commit

## 3. Verification

- [x] 3.1 API tests `features/rebase-log-actions/test/*.test.js` drive each op family this change uses with preset plans: `rebasePlan` plus `rebaseRun` for drop, squash adjacent, squash non-adjacent, reword below HEAD, empty message 400, and `Cannot rebase during merge`
- [x] 3.2 E2E `features/rebase-log-actions/test/rebase-log-actions.e2e.js`: ⌘-click `c3` and `c4`, right-click ▸ `Squash Commits…`, submit `three+four`; the log's top subject is `three+four` and the next is `c2`. Then right-click `c2` ▸ `Fixup…` and assert the message box reads `fixup! two`. At most 2 screenshots (menu with the items, squash message dialog)
- [x] 3.3 `python3 -I tools/parity.py` shows Fixup…, Squash Into…, Drop Commits and Squash Commits… as done
- [x] 3.4 `npm test` and `npm run e2e` pass; commit
