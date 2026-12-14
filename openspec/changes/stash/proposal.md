## Why

WebStorm has Stash Changes…, Unstash Changes… and a Stash tab. Here, stashing needs a terminal.

## What Changes

- **Stash Changes…** dialog (message, Keep index, Include untracked).
- **Unstash Changes…** dialog (pick stash, Pop, Reinstate index, As new branch).
- **Show Git Stash**: `Stash` tab in the Commit tool window. Each stash shows its files and diff. Its menu has Apply, Pop, Drop, Unstash As…, and Clear with a confirm.

## Capabilities

### New Capabilities
- `stash`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/stash/**` only. Depends on: `feature-modules` only.
