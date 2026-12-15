## Why

A merge, rebase, cherry-pick or revert left in progress can only be finished or abandoned from a terminal.

## What Changes

- Detect the in-progress operation (MERGE_HEAD, rebase-merge/, rebase-apply/, CHERRY_PICK_HEAD, REVERT_HEAD) on every refresh.
- Show a banner naming it, with Abort Merge / Abort Rebase / Continue Rebase / Skip Commit / Abort Cherry-Pick / Abort Revert as applicable.
- Add the same actions to the Git main menu in WebStorm order (Merge and Rebase submenus).

## Capabilities

### New Capabilities
- `repo-state-banner`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/repo-state-banner/**` only. Depends on: `feature-modules`, `core-hooks`.
