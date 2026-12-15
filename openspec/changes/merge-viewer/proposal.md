## Why

WebStorm's 3-way merge tool resolves conflicts chunk by chunk without leaving the IDE.

## What Changes

- 3-way viewer: yours on the left, the editable result in the middle, theirs on the right. Each chunk has an apply arrow pointing at the result (» on the left, « on the right) and × (ignore). Also "Apply All Non-Conflicting Changes".
- Apply saves the result, then `git add`s it. Cancel leaves the file untouched.
- Enable Merge… in the Resolve Conflicts dialog and the Changes menu.

## Capabilities

### New Capabilities
- `merge-viewer`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/merge-viewer/**` only. Depends on: `conflict-list`, `core-hooks`.
