## 1. Server op

- [x] 1.1 `features/annotate/server.js`: export the pure `parseBlame(out)` and `ops.annotateFile` with the git args from design.md and `ctx.relPath`/`ctx.hash` on the body
- [x] 1.2 Unit test `parseBlame` on a fixed porcelain output with a repeated commit (headers printed once) and an uncommitted line; commit

## 2. Annotate tab

- [x] 2.1 `features/annotate/ui/age.js`: pure `ageBuckets(annotation)` (rank → `floor(5r/n)`), with a unit test for 1, 2 and 6 commits
- [x] 2.2 `features/annotate/client.js`: `openAnnotate(path, hash?)` creates or re-shows the tab, renders gutter + line number + escaped text, sets `data-age`, shows `Not Committed Yet` for zero hashes
- [x] 2.3 Gutter click: `app.showTab('git', 'log')` + `app.selectCommit(hash)`, or the `is not in the log` error; zero-hash lines get no handler
- [x] 2.4 Gutter hover: `title` from core `commitDetails`, cached per hash
- [x] 2.5 `app.onRefresh` re-renders working-tree tabs only
- [x] 2.6 `features/annotate/style.css`: `.annotate-*` classes, 5 `data-age` tints of `--accent`; commit

## 3. Entry points

- [x] 3.1 `change` menu: `Annotate` before `Refresh`, enabled for exactly one file of kind `M`
- [x] 3.2 `changesBrowser` menu: `Annotate` last, enabled for exactly one file whose kind is not `D`, annotates at `ctx.commit.hash`; commit

## 4. Tests and ledger

- [x] 4.1 API tests `features/annotate/test/annotate.test.js` with `callOp`: two authors, uncommitted line, at a revision, untracked file gives 400 naming it, `/etc/passwd` gives 400 `invalid path: /etc/passwd`
- [x] 4.2 E2E `features/annotate/test/annotate.e2e.js`: repo with C1 (Alice) and C2 (Bob, body `Longer reason`), `a.txt` modified locally; right-click ▸ `Annotate` opens `Annotate: a.txt`; assert gutters, `data-age` order, `Not Committed Yet`; hover title contains `Longer reason`; click C1's hash selects C1 in the log; at most 2 screenshots
- [x] 4.3 `python3 -I tools/parity.py` shows `Annotate` as done
- [x] 4.4 `npm test` and `npm run e2e` pass; commit
