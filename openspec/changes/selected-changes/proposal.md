## Why

WebStorm can cherry-pick or revert only some files of a commit.

## What Changes

- Changes-browser menu: Cherry-Pick Selected Changes and Revert Selected Changes. Each applies or reverse-applies the chosen files of the commit to the working tree.

## Capabilities

### New Capabilities
- `selected-changes`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/selected-changes/**` only. Depends on: `feature-modules`, `core-hooks`.
