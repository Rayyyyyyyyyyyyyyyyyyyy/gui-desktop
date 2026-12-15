## Why

WebStorm commits single lines of a change. Here the smallest unit is a hunk.

## What Changes

- Per-line checkboxes in local diffs. The selection model extends from hunks to lines. Hunk checkboxes become three-state.
- Line-level patch builder in `git.js` (unit-tested), used by the commit op.

## Capabilities

### New Capabilities
- `diff-line-selection`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/diff-line-selection/**` (tests only), plus `public/diff.js` (checkbox rendering), `public/changes.js` (the hunk checkbox listeners and the selection state live here), `public/diffmodel.js` (pure selection helpers, created by `diff-display-modes`), `git.js`, `server.js`, and the `state.sel` and `renderDiff` rows of `docs/features.md`. Depends on: `diff-display-modes`, `conflict-list`, `commit-message-history`, `core-hooks`.
