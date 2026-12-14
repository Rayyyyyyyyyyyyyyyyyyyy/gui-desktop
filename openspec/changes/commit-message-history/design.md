## Context

WebStorm's commit toolbar (`ChangesView.CommitToolbar`) has `Commit Message History` (⌥⌘↓ in the message editor) and the `Amend` toggle. Here the message box (`#message`), the `Amend` checkbox and the commit function live in core: markup in `public/index.html`, behaviour in `public/changes.js`. `docs/features.md` forbids features from touching core elements, so the message-box part of this change goes into `public/changes.js`, which the proposal names. The `Amend` checkbox already reads `Amend` in `public/index.html`; only the ledger is behind.

## Goals / Non-Goals

**Goals:**
- A message history popup from ⌥⌘↓ and a button, filled from this session's commits and the author's past commits.
- The ledger counts the `Amend` toggle as done.

**Non-Goals:**
- Persisting typed-but-uncommitted drafts. WebStorm stores messages on commit; so does this.
- Searching or deleting history entries.
- Any change to the `Amend` checkbox itself.

## Decisions

1. **Data shape.** Session list: `string[]` in `public/changes.js`, newest first, pushed after a successful `commit` op and before the box is cleared. Server list: `{ messages: string[] }`. The popup shows `[...session, ...server]` deduplicated by exact text, first 25.

2. **Ops** (`features/commit-message-history/server.js`):

   | Op | Body | git |
   |---|---|---|
   | `commitMessageHistory` | `{}` | `git rev-parse -q --verify HEAD` (empty → `{ messages: [] }`); `git var GIT_AUTHOR_IDENT` (ok 0 or 128; failure → `[]`), email between `<` and `>`; `git log -n 200 --format=%ae%x1f%B%x1e HEAD --`; keep records whose email matches case-insensitively; trim; dedupe; first 25 |

   Matching the email in JavaScript avoids `--author`, which takes a regex. `git var GIT_AUTHOR_IDENT` honours both config and the `GIT_AUTHOR_*` env that `test/helpers.js` uses, so it names the same author that the commit op would.

3. **Core edits** (`public/changes.js`, allowed by the proposal):
   - A button with text `History`, `title` and `aria-label` `Commit Message History (⌥⌘↓)`, inserted after the `Amend` label when the module loads.
   - A keydown on `#message` for `Alt+Meta+ArrowDown`, next to the existing ⌘↩ handler.
   - `showMessageHistory()`: `api('commitMessageHistory')`, merge, then `openMenu(resolve(items, ctx()), x, y)` at the box's bottom-left. Empty → one item `{ label: 'No messages', enabled: false }`. Picking sets `$('message').value` and focuses it.
   - `commit()` records the message in the session list right after `api('commit', …)` resolves.

4. **Ledger** (`tools/parity.py`): an `ALIASES = { 'Vcs.ToggleAmendCommitMode': 'Amend' }` table consulted before the label match. One line of data plus one lookup.

## Risks / Trade-offs

- [Core calls a feature op] → `public/changes.js` depends on `features/commit-message-history/server.js`. Without the feature folder, the popup fails with `unknown operation: commitMessageHistory` in the error bar. A core op in `server.js` would avoid this, but `server.js` is not in this change's files and `conflict-list` edits it in the same wave.
- [`Amend` is a short alias] → it also matches other strings such as `Amend Commit and Push…`. The ledger only needs the toggle's label present.

## Open Questions

- WebStorm's stored-message limit is assumed to be 25; the real constant was not found in the bundles.
- The empty-state item `No messages` and the button text `History` are ours. WebStorm uses an icon.
