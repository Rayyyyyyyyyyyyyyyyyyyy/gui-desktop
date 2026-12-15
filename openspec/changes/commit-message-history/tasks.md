## 1. Server op

- [x] 0.1 Add the `Commit Message History` button via `app.addMessageAction`, opening the same popup as ⌥⌘↓

- [x] 1.1 `features/commit-message-history/server.js`: `commitMessageHistory` per design.md (unborn → `[]`, identity from `git var GIT_AUTHOR_IDENT`, email match in JS, dedupe, 25 max)

## 2. Client

- [x] 2.1 `features/commit-message-history/client.js`: `app.onRefresh` session list (HEAD moved onto the previous head → add its message)
- [x] 2.2 `bindKey('message', 'Alt+Meta+ArrowDown', …)`: popup through `app.openMenu`, `No messages` when empty, pick calls `app.setMessage` and `app.focusMessage()`

## 3. Ledger alias

- [x] 3.1 `tools/parity.py`: `ALIASES` with `Vcs.ToggleAmendCommitMode → Amend`; rerun and check `docs/parity.md`

## 4. Tests and verification

- [x] 4.1 API tests `features/commit-message-history/test/commit-message-history.test.js`: newest first, other authors skipped, duplicates once, multi-line body kept, unborn → `[]`, no identity → `[]` (`GIT_AUTHOR_EMAIL` unset and `user.useConfigOnly=true`)
- [x] 4.2 E2E `features/commit-message-history/test/commit-message-history.e2e.js`: commit `wip: try` through the UI, run `Undo Commit…` from the log, focus the message box, press ⌥⌘↓, assert `wip: try` is the first item, pick it, assert the box value. Also Esc keeps the box. At most 2 screenshots (popup open)
- [x] 4.3 `python3 -I tools/parity.py` shows `Vcs.ShowMessageHistory` and `Vcs.ToggleAmendCommitMode` as done
- [x] 4.4 `npm test` and `npm run e2e` pass
