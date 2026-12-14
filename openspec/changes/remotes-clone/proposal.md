## Why

Managing remotes and cloning need a terminal here.

## What Changes

- Manage Remotes… (list, add, edit URL, remove), Clone… (URL plus directory, then open it), Unshallow Repository (only when shallow).
- Push Tags submenu in the branch menu.

## Capabilities

### New Capabilities
- `remotes-clone`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/remotes-clone/**` only. Depends on: `feature-modules` only.
