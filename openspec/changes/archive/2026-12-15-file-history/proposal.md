## Why

WebStorm shows the history of one file. Here there is none.

## What Changes

- **Show History**: closable `History: <file>` tab in the Git window listing the commits that touched the file (`git log --follow`), with the per-commit file diff.
- Reached from the Changes menu, the changes-browser menu and the Git menu (path prompt). **History Up to Here** starts at a commit.
- Right-clicking a history row opens the changes-browser menu for that commit and file, so items other features add there (Annotate, Compare with Local, Open Repository Version) also work in the history tab.

## Capabilities

### New Capabilities
- `file-history`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/file-history/**` only. Depends on: `feature-modules`, `core-hooks`.
