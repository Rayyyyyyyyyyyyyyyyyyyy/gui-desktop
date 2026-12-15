## Why

WebStorm stars favourite branches and shows incoming and outgoing commit counts.

## What Changes

- ★ favorites persisted per repo in `.git/gui-desktop.json` (the git common dir). `main`/`master` are favorites by default and shown first.
- Incoming ↙n and outgoing ↗n per local branch with upstream, from the counts `git for-each-ref` already returns (`%(upstream:track)`). The toolbar branch widget shows them for the current branch.
- The log branch tree gets the same grouping and stars.

## Capabilities

### New Capabilities
- `branch-favorites-tracking`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/branch-favorites-tracking/**`, plus `public/branches.js` (it holds the popup, the toolbar branch widget and the log branch tree) and `public/branchmodel.js` (created by `branches-popup-layout`). `public/log.js` is not touched: the branch tree is not in it. Depends on: `branches-popup-layout`, `core-hooks`.
