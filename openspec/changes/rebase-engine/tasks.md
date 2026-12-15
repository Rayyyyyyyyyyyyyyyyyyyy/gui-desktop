## 1. Plan model

- [x] 1.1 `features/rebase-engine/ui/plan.js` (pure): `todo`, `validate`, `messages`, `rewritten`, `linearRange`
- [x] 1.2 Unit tests `features/rebase-engine/test/plan.test.js` for every Plan model scenario plus `rewritten` and `linearRange` (merge in the chain, missing commit, filtered log); commit

## 2. Server ops

- [x] 2.1 `features/rebase-engine/server.js`: `rebasePlan` for `{ hash }` and `{ onto }`, with the refusals, `pushed` and `moved`
- [x] 2.2 `rebaseRun`: validation, range equality, the message folder, the temp todo, both editors through `ctx.git(..., { env })`, `stopped`
- [x] 2.3 API tests for 2.1 and 2.2 pass, including continue after a conflict through `repoStateContinue` when `repo-state-banner` is present (skip the test otherwise); commit

## 3. Dialog

- [x] 3.1 `client.js`: the commit menu item before `Push All up to Here…` with the `linearRange` enablement, and `app.provide('rebase.interactive', (onto) => openRebaseDialog(app, { onto }))`
- [x] 3.2 `ui/dialog.js`: `Rebasing Commits` modal, newest on top, toolbar actions, drag and ⌥↑/⌥↓, inline message editor (⌘↩ / Esc), Squash/Fixup disabled on the oldest row, Reset, Cancel, Start Rebasing
- [x] 3.3 `ui/run.js`: `runPlan` with the Drop Commits and Rebasing Published Commit confirms, refresh in `finally`
- [x] 3.4 `style.css` under `.rebase-*`; `npm test` passes; commit

## 4. Verification

- [ ] 4.1 API tests `features/rebase-engine/test/*.test.js` cover every op family: `rebasePlan` (linear, onto, pushed, each refusal) and `rebaseRun` (reorder, reword, squash plus fixup, drop, edit stop, conflict, unchanged, dirty, stale, invalid action and hash)
- [ ] 4.2 E2E `features/rebase-engine/test/rebase-engine.e2e.js`: right-click `c2` ▸ `Interactively Rebase from Here…`; select `c3`, ⌥↓, set `c2` to Reword with message `better`, ⌘↩, `Start Rebasing`; the log's top two subjects are `better` and `c3`. At most 2 screenshots (dialog with the inline editor, log after)
- [ ] 4.3 `python3 -I tools/parity.py` shows Interactively Rebase from Here… as done
- [ ] 4.4 `npm test` and `npm run e2e` pass; commit
