## Why

WebStorm's Push… shows exactly what will be pushed before it goes. Here Push runs blind.

## What Changes

- **Push…** dialog: outgoing commits per branch, their files on selection, target branch editable, Push Tags option.
- Force Push lives in the Push button's dropdown, as in WebStorm. It uses `--force-with-lease` and asks for confirmation.
- ⌘⇧K, the toolbar Push, Commit and Push, and the Git menu Push… all open it.

## Capabilities

### New Capabilities
- `push-dialog`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/push-dialog/**` only. Depends on: `feature-modules`, `core-hooks`.
