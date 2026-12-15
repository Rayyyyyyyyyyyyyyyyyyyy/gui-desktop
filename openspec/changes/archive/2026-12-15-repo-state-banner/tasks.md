## 1. Server ops

- [x] 1.1 `features/repo-state-banner/server.js`: the state table (Decision 1) and `repoState` (git-path probes in table order, `head-name`, `REBASE_HEAD` subject, detached fallback)
- [x] 1.2 `repoStateAbort { op }` with the op validator and the `no <op> in progress` check
- [x] 1.3 `repoStateContinue` with the substituting `GIT_EDITOR` passed through `ctx.git(..., { env })`, and `repoStateSkip`
- [x] 1.4 API tests for 1.1 to 1.3 pass (`node --test features/repo-state-banner/test/*.test.js`); commit

## 2. Client

- [x] 2.1 `features/repo-state-banner/client.js`: `app.onRefresh` hook that stores the state and calls `app.banner('repo-state', …)` with the text and buttons of the table, escaping repo data with `app.esc`
- [x] 2.2 Confirms through `app.dialog` for the four aborts and Skip Commit. Every action refreshes in `finally`
- [x] 2.3 `app.contribute('main', …)`: Merge ▸ and Rebase ▸ after `Fetch`, Abort Revert and Abort Cherry-Pick last, all with `visible` from the stored state
- [x] 2.4 `style.css` scoped under `.repo-state-*`; `npm test` passes (menu anchor check, stub install); commit

## 3. Verification

- [x] 3.1 API tests in `features/repo-state-banner/test/repo-state.test.js` for every op family: `repoState` (clean, merge, rebase with `stopped`, cherry-pick, revert, linked worktree), `repoStateAbort` (all four ops, `invalid operation`, `no merge in progress`), `repoStateContinue` (finishes after `git add`, 400 while unmerged, substitutes a message file under `gui-rebase-messages/`), `repoStateSkip`
- [x] 3.2 E2E `features/repo-state-banner/test/repo-state.e2e.js`: a conflicting merge shows the `Merging main` banner, Abort Merge then `Abort` removes the banner and `MERGE_HEAD`; Git ▸ Rebase ▸ lists the three rebase items during a stopped rebase. At most 2 screenshots (banner, Rebase submenu)
- [x] 3.3 `python3 -I tools/parity.py` shows Abort Merge, Abort Rebase, Continue Rebase, Skip Commit, Abort Revert and Abort Cherry-Pick as done
- [x] 3.4 `npm test` and `npm run e2e` pass; commit
