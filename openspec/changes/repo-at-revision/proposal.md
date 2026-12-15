## Why

WebStorm can browse the whole repository as it was at a commit.

## What Changes

- **Show Repository at Revision**: closable tab with a read-only file tree at the commit (`git ls-tree`) and a file content view.
- **Open Repository Version** in the changes-browser menu opens one file at that commit.

## Capabilities

### New Capabilities
- `repo-at-revision`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/repo-at-revision/**` only. Depends on: `feature-modules`, `core-hooks`.
