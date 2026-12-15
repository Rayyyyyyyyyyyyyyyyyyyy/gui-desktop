## Why

WebStorm recalls recent commit messages and labels the toggle "Amend".

## What Changes

- Commit Message History: ⌥⌘↓ in the message box lists recent messages (yours from `git log` plus ones committed this session). Picking one fills the box.
- The amend checkbox already reads "Amend" (`public/index.html`), so no rename is needed. Add the alias `Vcs.ToggleAmendCommitMode → Amend` to `tools/parity.py` so the ledger counts it.
- The feature reaches the message box only through `app.getMessage`, `app.setMessage` and `bindKey('message', 'Alt+Meta+ArrowDown', fn)` from `core-hooks`. No core file changes except the `tools/parity.py` alias.

## Capabilities

### New Capabilities
- `commit-message-history`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/commit-message-history/**`, plus `tools/parity.py`. Depends on: `feature-modules`, `core-hooks`.
