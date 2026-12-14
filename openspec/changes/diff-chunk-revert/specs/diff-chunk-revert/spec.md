## ADDED Requirements

### Requirement: Revert button on local hunks
In the local diff of a file of kind `M` that exists in HEAD, each hunk header row SHALL show a `»` button labelled `Revert`, in both viewers. Changes-browser diffs and files of kind `A`, `D` or `?` SHALL have no `»`. Without this feature installed, core SHALL show no `»`.

#### Scenario: Button shown
- **WHEN** `a.txt` is modified in two hunks and the user selects it
- **THEN** each of the two hunk header rows has a button named `Revert`

#### Scenario: No button for an added file
- **WHEN** the user selects a file that `Add to VCS` turned into kind `A`
- **THEN** its hunk header has no `Revert` button

### Requirement: Revert a chunk after confirmation
Clicking `»` SHALL open a confirm dialog titled `Revert Chunk?` whose message names the file and the hunk's new-side line range, for example `Lines 4–10 of a.txt will be restored from HEAD. Local changes in them will be lost.`, with a `Revert` button. On `Revert`, the server SHALL reverse-apply exactly that hunk to the working tree and leave the index and the other hunks untouched, and the app SHALL refresh. Cancel or Esc SHALL change nothing.

#### Scenario: Revert the first of two hunks
- **WHEN** `a.txt` has changes at lines 5 and 35, and the user clicks `»` on the first hunk and confirms
- **THEN** the worktree `a.txt` has line 5 as in HEAD and still has the line-35 change, and the diff shows one hunk

#### Scenario: Cancel
- **WHEN** the user clicks `»` and presses Esc in the dialog
- **THEN** `git diff -- a.txt` is unchanged

#### Scenario: Hunk changed since the diff was shown
- **WHEN** the file changes on disk inside that hunk after the diff loaded, and the user confirms the revert
- **THEN** the error bar shows `a.txt: file changed, refresh` and the file on disk is unchanged

#### Scenario: Server refuses an added file
- **WHEN** `chunkRevert` is called for a path whose diff is against `/dev/null`
- **THEN** the API answers 400 `cannot revert a chunk of an added or deleted file: <path>` and the file is unchanged

### Requirement: Undo for 10 seconds
After a successful revert, a banner SHALL show `Reverted a chunk of <path>` with an `Undo` button for 10 seconds, then disappear. `Undo` SHALL re-apply the saved patch to the working tree, remove the banner and refresh. If the patch no longer applies, the error bar SHALL show git's message and the file SHALL stay as it is. A newer revert SHALL replace the banner, so only the latest revert can be undone.

#### Scenario: Undo restores the change
- **WHEN** the user reverts the first hunk of `a.txt` and clicks `Undo` within 10 s
- **THEN** `git diff -- a.txt` equals what it was before the revert and the banner is gone

#### Scenario: Banner expires
- **WHEN** 10 s pass after a revert without a click
- **THEN** the banner is gone

#### Scenario: Undo after a conflicting edit
- **WHEN** after the revert the user edits the same lines in another editor, then clicks `Undo`
- **THEN** the error bar shows git's `patch does not apply` message and the file keeps the user's edit

#### Scenario: Undo patch for another file is refused
- **WHEN** `chunkRevertUndo` is called with `path: 'a.txt'` and a patch whose header names `b.txt`
- **THEN** the API answers 400 `invalid patch` and no file changes
