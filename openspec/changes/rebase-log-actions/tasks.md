## 1. Decisions before code

- [ ] 1.1 Get the user's choices for the two core-edit Open Questions (non-HEAD Edit Commit Message…, commit message setter) and record them in design.md and proposal.md Impact

## 2. Presets and menu

- [ ] 2.1 `features/rebase-log-actions/ui/presets.js` (pure): `drop`, `squash`, `reword`
- [ ] 2.2 Unit tests `features/rebase-log-actions/test/presets.test.js`: drop two, squash adjacent, squash non-adjacent (order of unselected rows kept), reword
- [ ] 2.3 `client.js`: the four items after `Edit Commit Message…` with the enablement rules and the `Drop Commit` / `Drop Commits` label
- [ ] 2.4 Drop Commits and Squash Commits… (dialog, then `runPlan`); `npm test` passes; commit

## 3. Items gated on 1.1

- [ ] 3.1 Edit Commit Message… for non-HEAD commits as decided (`commitDetails`, dialog, `reword` preset, `runPlan`)
- [ ] 3.2 Fixup… and Squash Into… as decided (`fixup! <subject>` / `squash! <subject>`, focus the message)
- [ ] 3.3 `npm test` passes; commit

## 4. Verification

- [ ] 4.1 API tests `features/rebase-log-actions/test/*.test.js` drive each op family this change uses with preset plans: `rebasePlan` plus `rebaseRun` for drop, squash adjacent, squash non-adjacent, reword below HEAD, empty message 400, and `Cannot rebase during merge`
- [ ] 4.2 E2E `features/rebase-log-actions/test/rebase-log-actions.e2e.js`: ⌘-click `c3` and `c4`, right-click ▸ `Squash Commits…`, submit `three+four`; the log's top subject is `three+four` and the next is `c2`. At most 2 screenshots (menu with the items, squash message dialog)
- [ ] 4.3 `python3 -I tools/parity.py` shows Fixup…, Squash Into…, Drop Commits and Squash Commits… as done
- [ ] 4.4 `npm test` and `npm run e2e` pass; commit
