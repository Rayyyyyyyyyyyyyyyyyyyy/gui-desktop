## Why

With conflicts, WebStorm lists the conflicted files and resolves them with Accept Yours or Accept Theirs. Here the files show only as modified.

## What Changes

- Mark conflicted files (status `UU`, `AA`, `DU`…) in the Changes tree as a "Merge Conflicts" group, added with `app.addChangesGroup`.
- **Resolve Conflicts…** dialog: the conflicted files with Accept Yours, Accept Theirs, Merge… (Merge… calls `app.use('merge.tool')` and is disabled while no feature provides it).
- Conflicts group at the top of the Changes menu, in WebStorm order: Merge… (disabled while `app.use('merge.tool')` is undefined), Accept Theirs, Accept Yours.
- Commit during a merge keeps MERGE_HEAD. The commit op skips the index rebuild when a merge is in progress and every conflict is resolved. This is the only core edit, it is in `server.js`, and it needs a test.

## Capabilities

### New Capabilities
- `conflict-list`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/conflict-list/**`, plus `server.js`. Depends on: `feature-modules`, `core-hooks`.
