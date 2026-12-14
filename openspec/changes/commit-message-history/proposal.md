## Why

WebStorm recalls recent commit messages and labels the toggle "Amend".

## What Changes

- Commit Message History: ⌥⌘↓ in the message box or a toolbar button lists recent messages (yours from `git log` plus ones typed this session). Picking one fills the box.
- The amend checkbox already reads "Amend" (`public/index.html`), so no rename is needed. Add the alias `Vcs.ToggleAmendCommitMode → Amend` to `tools/parity.py` so the ledger counts it.
- `public/changes.js` holds the message box wiring (button, ⌥⌘↓, session list), because features may not touch core elements (`docs/features.md`).

## Capabilities

### New Capabilities
- `commit-message-history`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/commit-message-history/**`, plus `public/changes.js`, `tools/parity.py`. Depends on: `feature-modules` only.
