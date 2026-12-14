## Why

WebStorm commits single lines of a change. Here the smallest unit is a hunk.

## What Changes

- Per-line checkboxes in local diffs. The selection model extends from hunks to lines.
- Line-level patch builder in `git.js` (unit-tested), used by the commit op.

## Capabilities

### New Capabilities
- `diff-line-selection`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/diff-line-selection/**`, plus `public/diff.js`, `public/changes.js`, `git.js`, `server.js`. Depends on: `diff-display-modes`, `conflict-list`, `commit-message-history`.
