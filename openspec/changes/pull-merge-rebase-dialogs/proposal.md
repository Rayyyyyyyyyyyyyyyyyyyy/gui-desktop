## Why

WebStorm's Pull…, Merge…, Rebase…, Reset HEAD… and Checkout Tag or Revision… take options. Here they are missing or run without options.

## What Changes

- Pull… (remote, branch, --rebase / --ff-only / --no-ff / --squash), Merge… (branch, --no-ff / --ff-only / --squash / message), Rebase… (onto, branch, --interactive hands off to `rebase-engine` when present).
- Reset HEAD… (ref plus the 4 modes) and Checkout Tag or Revision… (ref input with completion).

## Capabilities

### New Capabilities
- `pull-merge-rebase-dialogs`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/pull-merge-rebase-dialogs/**` only. Depends on: `feature-modules` only.
