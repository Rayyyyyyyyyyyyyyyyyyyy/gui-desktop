## Why

WebStorm has Stash Changes…, Unstash Changes… and a Stash tab in the Commit tool window. Here, stashing needs a terminal.

## What Changes

- **Stash Changes…** dialog: message field and "Keep index" checkbox, then `git stash push`. Untracked files are included when the user checks "Include untracked".
- **Unstash Changes…** dialog: stash list, plus "Pop stash", "Reinstate index" and "As new branch" fields. It runs `git stash apply|pop` or `git stash branch`.
- **Show Git Stash**: a `Stash` tab in the Commit tool window. It lists stashes, and selecting one shows its files and diff through the shared changes browser. Its context menu has Apply, Pop, Drop and Unstash As….
- Clear stashes, with a confirm.
- Main-menu items under Uncommitted Changes, in WebStorm order.

## Capabilities

### New Capabilities
- `stash`: create, list, inspect, apply, pop, drop, clear and branch from stashes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits only `features/stash/**`.
