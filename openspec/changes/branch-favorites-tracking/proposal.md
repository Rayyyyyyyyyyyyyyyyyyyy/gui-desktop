## Why

WebStorm stars favourite branches and shows incoming and outgoing commit counts.

## What Changes

- ★ favorites persisted per repo in `.git/gui-desktop.json`. `main`/`master` are favorites by default and shown first.
- Incoming ↙n and outgoing ↗n per local branch with upstream. The toolbar branch widget shows them for the current branch.
- The log branch tree gets the same grouping and stars.

## Capabilities

### New Capabilities
- `branch-favorites-tracking`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/branch-favorites-tracking/**`, plus `public/branches.js`, `public/log.js`. Depends on: `branches-popup-layout`.
