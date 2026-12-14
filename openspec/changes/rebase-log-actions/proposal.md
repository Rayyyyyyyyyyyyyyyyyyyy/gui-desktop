## Why

WebStorm's log offers one-click history edits built on the rebase engine.

## What Changes

- Log menu: Fixup…, Squash Into…, Drop Commits, Squash Commits… (multi-select), Edit Commit Message… for non-HEAD commits.
- Drop Commits, Squash Commits… and Edit Commit Message… build a preset plan for `rebase-engine`. Fixup… and Squash Into… do not rebase: as in WebStorm, they put `fixup! <subject>` or `squash! <subject>` into the commit message.
- Enabled and disabled exactly as WebStorm decides.

## Capabilities

### New Capabilities
- `rebase-log-actions`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/rebase-log-actions/**` only. Depends on: `rebase-engine`.
