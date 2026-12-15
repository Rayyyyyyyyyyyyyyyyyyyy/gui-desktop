## Why

WebStorm's branch menu compares branches and shows the diff of a branch against the working tree.

## What Changes

- Compare with '<current>' (branch menu): a tab with commits only in each side and the files diff.
- Show Diff with Working Tree (branch menu) and Compare with Branch or Tag… (Git menu, ref prompt).

## Capabilities

### New Capabilities
- `compare-branches`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/compare-branches/**` only. Depends on: `feature-modules`, `core-hooks`.
