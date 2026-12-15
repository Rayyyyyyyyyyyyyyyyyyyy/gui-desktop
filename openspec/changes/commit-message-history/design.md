## Context

WebStorm's commit toolbar (`ChangesView.CommitToolbar`) has `Commit Message History` (⌥⌘↓ in the message editor) and the `Amend` toggle. Here the message box (`#message`), the `Amend` checkbox and the commit function live in core: markup in `public/index.html`, behaviour in `public/changes.js`. `docs/features.md` forbids features from touching core elements, so this feature uses the message hooks from `core-hooks` (`app.getMessage`, `app.setMessage`, key scope `'message'`) and edits no core file except `tools/parity.py`. The `Amend` checkbox already reads `Amend` in `public/index.html`; only the ledger is behind.

## Goals / Non-Goals

**Goals:**
- A message history popup from ⌥⌘↓, filled from this session's commits and the author's past commits.
- The ledger counts the `Amend` toggle as done.

**Non-Goals:**
- Persisting typed-but-uncommitted drafts. WebStorm stores messages on commit; so does this.
- Searching or deleting history entries.
- Any change to the `Amend` checkbox itself.
- A toolbar button. WebStorm shows an icon next to `Amend`, but `app` has no way to add a button to the commit toolbar, so ⌥⌘↓ is the only entry.

## Decisions

1. **Data shape.** Session list: `string[]` in `features/commit-message-history/client.js`, newest first. An `app.onRefresh` hook keeps the last seen `app.state.head`. When HEAD moves to a commit whose first parent is that previous head, it adds the new commit's full message (core `commitDetails`). Server list: `{ messages: string[] }`. The popup shows `[...session, ...server]` deduplicated by exact text, first 25.

2. **Ops** (`features/commit-message-history/server.js`):

   | Op | Body | git |
   |---|---|---|
   | `commitMessageHistory` | `{}` | `git rev-parse -q --verify HEAD` (empty → `{ messages: [] }`); `git var GIT_AUTHOR_IDENT` (ok 0 or 128; failure → `[]`), email between `<` and `>`; `git log -n 200 --format=%ae%x1f%B%x1e HEAD --`; keep records whose email matches case-insensitively; trim; dedupe; first 25 |

   Matching the email in JavaScript avoids `--author`, which takes a regex. `git var GIT_AUTHOR_IDENT` honours both config and the `GIT_AUTHOR_*` env that `test/helpers.js` uses, so it names the same author that the commit op would.

3. **Client** (`features/commit-message-history/client.js`, no core edits):
   - `app.bindKey('message', 'Alt+Meta+ArrowDown', showMessageHistory)` in `install`.
   - `showMessageHistory(event)`: `app.api('commitMessageHistory')`, merge with the session list, then `app.openMenu(app.resolve(items, {}), x, y)` at the bottom-left of `event.target` (the message box). Empty → one item `{ label: 'No messages', enabled: false }`. Picking calls `app.setMessage(message)`, then `app.focusMessage()`.
   - The `app.onRefresh` hook from Decision 1 fills the session list.

4. **Ledger** (`tools/parity.py`): an `ALIASES = { 'Vcs.ToggleAmendCommitMode': 'Amend' }` table consulted before the label match. One line of data plus one lookup.

## Risks / Trade-offs

- [The session list watches HEAD, not the Commit button] → a commit made in a terminal while the window is open also enters the list. It is the author's own message in practice, and the list is a convenience.
- [`Amend` is a short alias] → it also matches other strings such as `Amend Commit and Push…`. The ledger only needs the toggle's label present.

## Open Questions

- WebStorm's stored-message limit is assumed to be 25; the real constant was not found in the bundles.
- The empty-state item `No messages` is ours.
