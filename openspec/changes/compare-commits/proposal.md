## Why

WebStorm compares any two versions of the repository or a file. Here only one commit at a time is visible.

## What Changes

- Compare Versions (2 selected commits), Compare with Local, Compare Before with Local, Show Changes to Parents (merge commits).
- Compare with the Same Repository Version and Compare with Revision… for a changed file.
- Results open through `api.showChanges` (files plus diff).

## Capabilities

### New Capabilities
- `compare-commits`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/compare-commits/**` only. Depends on: `feature-modules`, `core-hooks`.
