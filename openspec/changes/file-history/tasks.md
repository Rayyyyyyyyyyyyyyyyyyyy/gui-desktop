## 1. Server op

- [ ] 1.1 `features/file-history/server.js`: export the pure `parseHistory(out)` and `ops.fileHistoryList`, with the git args from design.md and `ctx.relPath`/`ctx.hash` on the body
- [ ] 1.2 Unit test `parseHistory` on a fixed `git log --follow --name-status -z` output that contains a rename (`R100`) and a root commit; commit

## 2. History tab

- [ ] 2.1 `features/file-history/client.js`: `openHistory(path, hash?)` creates or re-shows the `History: <file name>` tab (id per design.md), lists the rows, selects the newest one and draws its diff with `app.renderDiff` from core `commitDiff`
- [ ] 2.2 Row click selects the row and redraws the diff; empty result shows `No history for <path>`
- [ ] 2.3 `app.onRefresh` re-renders connected History panels and keeps the selected hash
- [ ] 2.4 `features/file-history/style.css`: `.history-*` classes on the theme variables (`--panel`, `--line`, `--accent` for the selected row); commit

## 3. Entry points

- [ ] 3.1 `change` menu: `Show History` before `Refresh`, enabled for exactly one non-unversioned file
- [ ] 3.2 `main` menu: `Show History` last, through the `File path:` dialog; Cancel does nothing
- [ ] 3.3 `changesBrowser` menu: `History Up to Here`, enabled for exactly one file, opens the history from `ctx.commit.hash`
- [ ] 3.4 Row right-click opens the `changesBrowser` menu with the row as `ctx.commit` (see Open Questions in design.md); commit

## 4. Tests and ledger

- [ ] 4.1 API tests `features/file-history/test/history.test.js` with `callOp`: rename followed, start at a commit, unknown path gives `[]`, `../x` gives 400 `invalid path: ../x`, unknown hash gives 400 naming it
- [ ] 4.2 E2E `features/file-history/test/history.e2e.js`: repo with `add a`, `edit a`, `rename`, then `b.txt` modified locally; right-click `b.txt` ▸ `Show History` shows `History: b.txt` with 3 rows; click `edit a` and assert its hunk; Git ▸ `Show History` with `../x` shows the error bar; at most 2 screenshots
- [ ] 4.3 `python3 -I tools/parity.py` shows `Show History` and `History Up to Here` as done
- [ ] 4.4 `npm test` and `npm run e2e` pass; commit
