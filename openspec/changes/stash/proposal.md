## Why

WebStorm has Stash Changes…, Unstash Changes… and a Stash tab. Here, stashing needs a terminal.

## What Changes

- All three entries live in Git ▸ Uncommitted Changes ▸, a submenu this feature owns.
- **Stash Changes…** dialog (message, Keep index), as in WebStorm 2024.3.
- **Unstash Changes…** dialog (pick stash, Pop, Reinstate index, As new branch).
- **Show Git Stash**: `Stash` tab in the Commit tool window. Each stash shows its files and diff. Its menu has WebStorm's Pop, Apply, Unstash…, Drop and Clear, in that order. Drop and Clear confirm.

## Capabilities

### New Capabilities
- `stash`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/stash/**` only. Depends on: `feature-modules`, `core-hooks`.
