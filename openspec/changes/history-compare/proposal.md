## Why

WebStorm can show file history, annotate (blame), and compare any two versions, branches or the working tree. Here, only single-commit diffs exist.

## What Changes

- **Show History** for a file, from the Changes menu, the changes-browser menu and the Git menu (with a path prompt). It opens a closable `History: <file>` tab in the Git window: commits that touched the file, and the diff of the file per commit. **History Up to Here** starts it at a commit.
- **Annotate**: a closable `Annotate: <file>` tab with `git blame --porcelain` gutter (short hash, author, date, colored by age) next to the file text. Clicking a hash selects the commit in the log.
- **Compare**: Compare Versions (2 selected commits), Compare with Local, Compare Before with Local, Compare with the Same Repository Version, Compare with Revision…, Compare with Branch or Tag…, Compare with '<branch>' (branch menu: commits on each side plus files), and Show Diff with Working Tree. Each shows a files-plus-diff view through `api.showChanges`.
- **Show Changes to Parents** for merge commits (a toggle in the details pane).
- **Show Repository at Revision** and **Open Repository Version**: a read-only file tree at a commit, with file content view.

## Capabilities

### New Capabilities
- `history-compare`: file history, annotate, and every compare action in the ledger.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits only `features/history-compare/**`.
