## Why

WebStorm creates and applies patches and cherry-picks or reverts single files from a commit. These are missing here.

## What Changes

- **Create Patch from Local Changes…** (selected or checked files) and **Create Patch…** (selected commits): save through the download flow (Electron shows a save dialog). Also Copy to Clipboard.
- **Apply Patch…** (file picker) and **Apply Patch from Clipboard…**: preview the files, then `git apply --3way`. Rejects show git's message.
- Changes-browser menu: **Cherry-Pick Selected Changes** and **Revert Selected Changes**. Each applies or reverse-applies only the chosen files of a commit to the working tree.
- Main-menu Patch submenu in WebStorm order.

## Capabilities

### New Capabilities
- `patches`: create, apply, and per-file cherry-pick or revert from commits.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits only `features/patches/**`.
