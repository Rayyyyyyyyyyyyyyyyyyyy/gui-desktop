## Why

WebStorm creates and applies patch files. Here only "Copy as Patch to Clipboard" exists.

## What Changes

- Create Patch from Local Changes… (selected or checked files) and Create Patch… (selected commits): saved through the download flow.
- Apply Patch… (file picker) and Apply Patch from Clipboard…: preview the files, then `git apply --3way`.
- Git menu Patch submenu in WebStorm order.

## Capabilities

### New Capabilities
- `patches`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/patches/**` only. Depends on: `feature-modules`, `core-hooks`.
