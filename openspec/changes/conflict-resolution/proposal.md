## Why

WebStorm lets you finish or abandon a merge, rebase, cherry-pick or revert and resolve conflicts without a terminal. Here, any conflict forces the user out of the app, and the commit guard refuses to commit.

## What Changes

- A banner while a merge, rebase, cherry-pick or revert is in progress. It names the operation and carries its actions: Abort Merge, Abort Rebase, Continue Rebase, Skip Commit, Abort Cherry-Pick, Abort Revert.
- A **Resolve Conflicts…** dialog listing the conflicted files with Accept Yours, Accept Theirs and Merge….
- A 3-way merge viewer, like WebStorm's: yours on the left, the editable result in the middle, theirs on the right. Each chunk has apply (») and ignore (×) controls, plus "Apply all non-conflicting changes". Apply marks the file resolved (`git add`).
- A Conflicts group at the top of the Changes menu for conflicted files.
- Committing a resolved merge must keep MERGE_HEAD: the commit op learns a merge mode that skips the index rebuild. This is the only core edit, it goes in `server.js` commit, and it needs a test.

## Capabilities

### New Capabilities
- `conflict-resolution`: in-progress state detection, abort/continue/skip, conflict list, accept yours/theirs, 3-way merge, committing a merge.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits only `features/conflict-resolution/**`, plus the one commit-op change in `server.js`.
