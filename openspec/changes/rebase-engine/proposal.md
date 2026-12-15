## Why

Every WebStorm history-rewrite action is an interactive rebase with a prepared plan. That engine and its dialog come first.

## What Changes

- Plan model: ordered rows of { action: pick|edit|reword|squash|fixup|drop, hash, message }. Pure, unit-tested todo generation.
- Run `git rebase -i` with `GIT_SEQUENCE_EDITOR` writing the planned todo and `GIT_EDITOR` supplying reword and squash messages. No interactive terminal.
- **Interactively Rebase from Here…** dialog: commit table, drag or ⌥↑/⌥↓ reorder, per-row action, editable message.
- Disabled for ranges containing merges or commits not on the current branch.
- Provides the dialog as the `rebase.interactive` service (`app.provide`, from `core-hooks`), so Rebase… `--interactive` in `pull-merge-rebase-dialogs` opens it for `<onto>..HEAD`.

## Capabilities

### New Capabilities
- `rebase-engine`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/rebase-engine/**` only. Depends on: `feature-modules`, `core-hooks`.
