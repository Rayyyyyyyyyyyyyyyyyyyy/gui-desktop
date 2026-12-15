## 1. Server ops

- [x] 1.1 `features/compare-branches/server.js`: `compareBranchesCommits`, `compareBranchesFiles`, `compareBranchesDiff` with the git args from design.md, `ctx.ref` on `from`/`to`, `ctx.relPath` on `path`, parsers from `../../git.js`; commit

## 2. Compare tab

- [ ] 2.1 `features/compare-branches/client.js`: `openCompare(branch, current)` builds the `BranchCompare`, creates or re-shows the `Compare: <branch> and <current>` tab, renders the two commit sections (with the `contains all commits` empty text) and `Files`
- [ ] 2.2 File click draws `compareBranchesDiff { from: current, to: branch }` with `app.renderDiff` in the tab
- [ ] 2.3 `app.onRefresh` rebuilds connected compare panels; errors go to `app.showError` and keep the old content
- [ ] 2.4 `features/compare-branches/style.css`: `.cmpbr-*` classes on the theme variables; commit

## 3. Entry points

- [ ] 3.1 `branch` menu before `Update`: `Compare with '<current>'` (hidden when detached or on current) and `Show Diff with Working Tree` (hidden on current), then `'-'`
- [ ] 3.2 `Show Diff with Working Tree` → `compareBranchesFiles { from }` + `app.showChanges` titled `Compare <ref> with Local`
- [ ] 3.3 `main` menu last: `Compare with Branch or Tag…` with the `Branch or tag:` dialog, reusing 3.2; Cancel does nothing; commit

## 4. Tests and ledger

- [x] 4.1 API tests `features/compare-branches/test/compare-branches.test.js` with `callOp`: one-sided commits, tip-to-tip files, working-tree files, `--all` gives 400 `invalid ref: --all`, `nope` gives 400 naming it, `../x` path gives 400
- [ ] 4.2 E2E `features/compare-branches/test/compare-branches.e2e.js`: repo with `main` (M1, M2) and `feature` (F1, F2); right-click `feature` ▸ `Compare with 'main'` shows both sections and `Files`; click `f.txt` shows the diff; Git ▸ `Compare with Branch or Tag…` with `nope` shows the error bar; at most 2 screenshots
- [ ] 4.3 `python3 -I tools/parity.py` shows `Compare with`, `Show Diff with Working Tree` and `Compare with Branch or Tag…` as done
- [ ] 4.4 `npm test` and `npm run e2e` pass; commit
