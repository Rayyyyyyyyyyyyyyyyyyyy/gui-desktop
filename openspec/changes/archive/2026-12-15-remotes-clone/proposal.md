## Why

Managing remotes and cloning need a terminal here.

## What Changes

- Manage Remotes… (list, add, edit URL, remove), Clone… (URL plus directory, then open it), Unshallow Repository (only when shallow).
- Push Tag submenu (`Push to <remote>` per remote) in the branch menu when its ref is a tag. WebStorm's label is `Push Tag` (`action.Git.Push.Tag.text`), not "Push Tags".

## Capabilities

### New Capabilities
- `remotes-clone`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/remotes-clone/**` only. Depends on: `feature-modules`, `core-hooks`.
