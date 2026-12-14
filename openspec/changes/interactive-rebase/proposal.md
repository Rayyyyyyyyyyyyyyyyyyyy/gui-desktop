## Why

WebStorm's log menu has Fixup…, Squash Into…, Drop Commits, Squash Commits…, Interactively Rebase from Here… and Edit Commit Message… for any commit. These are all missing here.

## What Changes

- **Interactively Rebase from Here…**: a dialog like WebStorm's. It has a commit table, drag or ⌥↑/⌥↓ to reorder, and a per-row action (pick, edit, reword, squash, fixup, drop) with an editable message for reword and squash. Start runs `git rebase -i` with `GIT_SEQUENCE_EDITOR` writing the planned todo and `GIT_EDITOR` supplying messages. There is no interactive terminal.
- Log items: Fixup…, Squash Into…, Drop Commits, Squash Commits… (multi-select) and Edit Commit Message… for non-HEAD commits. Each is a preset plan through the same engine.
- Items are disabled for merge commits in range and for commits not on the current branch, as WebStorm does.
- Stops for edit or conflict hand over to the conflict-resolution banner. This change only needs `git status` to show the rebase is in progress.

## Capabilities

### New Capabilities
- `interactive-rebase`: plan model (ordered rows of action, hash, message), todo generation, and the log actions built on it.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits only `features/interactive-rebase/**`.
