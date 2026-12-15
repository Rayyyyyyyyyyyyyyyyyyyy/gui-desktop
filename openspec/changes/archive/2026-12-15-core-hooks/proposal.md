## Why

The 23 parity specs found gaps in the feature API. Without them, five changes would edit core files in parallel worktrees (`public/changes.js`, `public/menu.js`, `main.js`), and two would invent private core functions. This change adds the missing hooks once, before the parity wave starts, so every parity change stays inside `features/<name>/`.

## What Changes

- `app.openMenuById(menuId, extra, x, y)`: opens a contributed menu (with every feature's items) for a ctx built like core's. file-history and stash need it for their own lists.
- `app.addChangesGroup({ id, title, order, match, checkable })`: a feature-owned group in the Changes tree. conflict-list's "Merge Conflicts" group uses it.
- `app.getMessage()`, `app.setMessage(text)`, key scope `'message'`, and `app.addMessageAction(...)` (icon buttons on the message box, like WebStorm's message toolbar). rebase-log-actions (fixup!/squash!) and commit-message-history (⌥⌘↓) use them.
- `contribute` anchor `'replace'`: a feature replaces a core item by label, at most once per label. rebase-log-actions takes over Edit Commit Message… for non-HEAD commits.
- `app.settings.get(key)` / `app.settings.set(key, value)`: global settings shared by every repo, as in WebStorm. They are stored in the Electron userData folder. diff-display-modes uses them.
- `app.openRepo(path)` plus `main.js` tracking of in-window navigation, so Open Recent and window reuse follow a repo opened by Clone.
- `app.provide(name, value)` / `app.use(name)`: a tiny registry for one feature to call another when present (Rebase… `--interactive` → rebase-engine, conflict-list → merge-viewer).
- docs/features.md documents all of them.

## Capabilities

### New Capabilities
- `core-hooks`: the extension points listed above.

## Impact

Edits `public/core.js`, `public/components.js`, `public/menu.js`, `public/changes.js`, `server.js`, `main.js`, `docs/features.md` and tests. Every parity change depends on this change. There is no user-visible change apart from settings persisting globally.
