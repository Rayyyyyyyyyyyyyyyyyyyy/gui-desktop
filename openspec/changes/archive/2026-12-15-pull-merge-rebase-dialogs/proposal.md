## Why

WebStorm's Pull…, Merge…, Rebase… and Reset HEAD… take options. Here they are missing or run without options.

## What Changes

- Pull… (remote, branch, --rebase / --ff-only / --no-ff / --squash), Merge… (branch, --no-ff / --ff-only / --squash / message), Rebase… (onto, branch, --interactive). `--interactive` calls `app.use('rebase.interactive')` (provided by `rebase-engine`) and is left out of the dialog when no feature provides it.
- Reset HEAD… (ref plus the 4 modes).

## Capabilities

### New Capabilities
- `pull-merge-rebase-dialogs`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/pull-merge-rebase-dialogs/**` only. Depends on: `feature-modules`, `core-hooks`.
