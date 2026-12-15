## 1. Server ops

- [x] 1.1 `features/compare-commits/server.js`: `compareCommitsFiles` and `compareCommitsDiff` with the git args from design.md, `ctx.ref` on `from`/`to`, `ctx.paths`/`ctx.relPath` on paths, `parseNameStatus` from `../../git.js`
- [x] 1.2 `compareCommitsRevisions { path }` with `-n 50`; commit

## 2. Client actions

- [ ] 2.1 `features/compare-commits/client.js`: one `compare({ title, from, to, paths, commit })` helper that calls `compareCommitsFiles` and `app.showChanges`
- [ ] 2.2 Commit menu after `Checkout`: `Compare Versions` (two selected, older → newer) and `Compare with Local` (at most one selected)
- [ ] 2.3 `changesBrowser`: `Compare with Local` and `Compare Before with Local` after `Show Diff`, `Show Changes to Parents` last and visible only for merges; guard on `ctx.commit`
- [ ] 2.4 `change` menu before `Refresh`: `Compare with the Same Repository Version` (core `diff`) and `Compare with Revision…` (radio dialog from `compareCommitsRevisions`); commit

## 3. Tests and ledger

- [ ] 3.1 API tests `features/compare-commits/test/compare.test.js` with `callOp`: two commits, working tree, one-file diff, revisions order, `-x` gives 400 `invalid ref: -x`, `nope` gives 400 naming it, `../x` path gives 400
- [ ] 3.2 E2E `features/compare-commits/test/compare.e2e.js`: repo C1..C3 with `a.txt` modified locally; select C3, ⌘-click C1, `Compare Versions` lists `a.txt` and `b.txt`; right-click C1 ▸ `Compare with Local` and click `a.txt` shows `L`; merge repo ▸ `Show Changes to Parents` opens two tabs; at most 2 screenshots
- [ ] 3.3 `python3 -I tools/parity.py` shows `Compare Versions`, `Compare with Local`, `Compare Before with Local`, `Show Changes to Parents`, `Compare with the Same Repository Version` and `Compare with Revision…` as done
- [ ] 3.4 `npm test` and `npm run e2e` pass; commit
