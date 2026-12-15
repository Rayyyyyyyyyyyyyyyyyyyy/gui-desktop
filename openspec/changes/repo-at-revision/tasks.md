## 1. Server ops

- [x] 1.1 `features/repo-at-revision/server.js`: export the pure `parseTree(out)` and `ops.repoAtRevisionTree` (`ls-tree -r -z`) with `ctx.hash`
- [x] 1.2 `ops.repoAtRevisionFile` (`cat-file blob <hash>:<path>`) with `ctx.hash`/`ctx.relPath` and the NUL check on the first 8000 characters
- [x] 1.3 Unit test `parseTree` on a fixed output with a blob in a folder and a submodule (`160000 commit`); commit

## 2. Client

- [ ] 2.1 `features/repo-at-revision/ui/tree.js`: pure `buildTree(entries)` that turns flat paths into folders-first, name-sorted nodes, with a unit test
- [ ] 2.2 `features/repo-at-revision/client.js`: `renderFile(el, file)` (line numbers, `app.esc`, `Binary file`, `Submodule at <short>`)
- [ ] 2.3 Tree tab `Repository at <short>`: create or re-show, collapsible folders, file click loads `repoAtRevisionFile` into the content view
- [ ] 2.4 `commit` menu: `Show Repository at Revision` after `Checkout`
- [ ] 2.5 `changesBrowser` menu: `Open Repository Version` last, disabled when a selected file has kind `D`; one tab per file
- [ ] 2.6 `features/repo-at-revision/style.css`: `.repo-*` classes on the theme variables; commit

## 3. Tests and ledger

- [ ] 3.1 API tests `features/repo-at-revision/test/repo.test.js` with `callOp`: tree at C1 excludes `c.txt`, file at C1, binary file, missing file gives 400 naming it, `HEAD` gives 400 `invalid hash: HEAD`, `../x` gives 400 `invalid path: ../x`
- [ ] 3.2 E2E `features/repo-at-revision/test/repo.e2e.js`: repo C1 (`a.txt`, `src/b.js`, a `<script>` file), C2; right-click C1 ▸ `Show Repository at Revision`, expand `src`, click `a.txt` shows `one`, the `<script>` file shows as text; C2 file list ▸ `Open Repository Version` shows `two`; at most 2 screenshots
- [ ] 3.3 `python3 -I tools/parity.py` shows `Show Repository at Revision` and `Open Repository Version` as done
- [ ] 3.4 `npm test` and `npm run e2e` pass; commit
