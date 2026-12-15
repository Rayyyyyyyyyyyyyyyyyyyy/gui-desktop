# merge-viewer Specification

## Purpose
TBD - created by archiving change merge-viewer. Update Purpose after archive.
## Requirements
### Requirement: Load the three versions
The `mergeVersions` op SHALL take `{ path }` and return `{ base, yours, theirs, yoursHunks, theirsHunks }`. The texts SHALL come from the index stages (1 base, 2 and 3 for the sides, swapped during a rebase as in `conflict-list`). A missing base (both added) SHALL be the empty text. Each hunk list SHALL hold `[baseStart, baseCount, sideStart, sideCount]` from `git diff -U0` between the base blob and that side's blob. The op SHALL fail when the path is not unmerged, when a side is deleted, when any version contains a NUL byte, or when a stage's mode is not a regular file.

#### Scenario: Both modified
- **WHEN** `f.txt` conflicts after `git merge other` and `mergeVersions { path: 'f.txt' }` runs
- **THEN** `yours` equals `git show main:f.txt`, `theirs` equals `git show other:f.txt`, `base` equals the merge base's version, and each hunk list is non-empty

#### Scenario: Both added
- **WHEN** both branches added `n.txt` with different content
- **THEN** `base` is `''` and each side has one hunk starting at base line 0

#### Scenario: Refused inputs
- **WHEN** `mergeVersions` is called for a path that is not unmerged, a modify/delete conflict, a binary file, and `../x`
- **THEN** the API answers 400 with `not in conflict: <path>`, `cannot merge: <path> was deleted on one side`, `cannot merge binary file: <path>` and `invalid path: ../x`

### Requirement: Chunk model
The client SHALL compute chunks from the two hunk lists with a pure function. Hunks of both sides whose base ranges overlap or touch SHALL form one chunk. A chunk SHALL be a conflict when both sides change it and their new lines differ. A change made identically on both sides SHALL be a single non-conflicting change. The status line SHALL read WebStorm's `<n> changes. <m> conflicts.` (with `No changes` / `1 change` / `No conflicts` / `1 conflict` forms) for the unprocessed chunks.

#### Scenario: One side only
- **WHEN** yours changes base line 3 and theirs changes base line 20
- **THEN** there are two non-conflicting chunks and the status line reads `2 changes. No conflicts.`

#### Scenario: Overlap is a conflict
- **WHEN** both sides change base line 3 to different text
- **THEN** there is one conflicting chunk and the status line reads `No changes. 1 conflict.`

#### Scenario: Same change on both sides
- **WHEN** both sides change base line 3 to the same text
- **THEN** there is one non-conflicting chunk

### Requirement: Three-pane viewer
Merge… SHALL open a modal titled `Merge Revisions for <path>` with `Your version` on the left, an editable `Result` in the middle that starts as the base text, and `Their version` on the right. Each unprocessed chunk SHALL show an apply arrow pointing at the result (» in the left pane, « in the right pane) and × (ignore) on the side it comes from, with the side panes and the result aligned by chunk. Conflicting chunks SHALL use the `--removed` colour and the others the `--modified` or `--added` colour. The toolbar SHALL have `Apply All Non-Conflicting Changes`. The bottom SHALL have `Apply` and `Cancel`.

#### Scenario: Open from the Conflicts dialog
- **WHEN** `f.txt` conflicts and the user selects it in the `Conflicts` dialog and clicks `Merge…`
- **THEN** a modal titled `Merge Revisions for f.txt` shows three panes and a status line

#### Scenario: Merge… enabled in the Changes menu
- **WHEN** the user right-clicks the both-modified `f.txt` in the Changes tree
- **THEN** `Merge…` is enabled

### Requirement: Apply and ignore chunks
The apply arrow on a side SHALL replace that chunk's region in the result with the side's lines. For a conflict where the other side was already applied, the arrow SHALL append this side's lines after them. × SHALL mark that side of the chunk processed without changing the result. A chunk SHALL stop showing buttons once both of its changed sides are processed. Text the user typed elsewhere in the result SHALL be kept. `Apply All Non-Conflicting Changes` SHALL apply every unprocessed non-conflicting chunk.

#### Scenario: Apply theirs on a conflict
- **WHEN** base line 3 is `b`, yours has `Y`, theirs has `T`, and the user clicks « in the right pane on that chunk
- **THEN** line 3 of the result reads `T`

#### Scenario: Apply both sides of a conflict
- **WHEN** the user clicks » in the left pane and then « in the right pane on the same conflict
- **THEN** the result holds `Y` followed by `T` and the chunk shows no buttons

#### Scenario: Ignore keeps the base
- **WHEN** the user clicks × on both sides of a conflict
- **THEN** the chunk's region of the result still reads `b` and the status line counts one conflict fewer

#### Scenario: Apply all non-conflicting keeps typing
- **WHEN** the user types `x` on line 1 of the result and clicks `Apply All Non-Conflicting Changes`
- **THEN** line 1 still reads `x`, every non-conflicting chunk is applied, and the conflicts still show buttons

### Requirement: Save the result
`Apply` SHALL call `mergeSave { path, text }`, which checks the path is still unmerged, writes `text` to the file and runs `git add -- path`, then close the viewer and refresh. When chunks are unprocessed, `Apply` SHALL first confirm with WebStorm's message `There are <n> changes and <m> conflicts left unprocessed. Save changes and mark the conflict resolved anyway?`. `Cancel` SHALL leave the file untouched. When the result was changed, `Cancel` SHALL first confirm with `Are you sure you want to exit without applying changes?`.

#### Scenario: Apply resolves the file
- **WHEN** the user applies theirs on every chunk and clicks `Apply`
- **THEN** `f.txt` on disk equals `git show other:f.txt`, `git ls-files -u` is empty, and the Conflicts dialog no longer lists `f.txt`

#### Scenario: Apply with unprocessed conflicts asks first
- **WHEN** one conflict is unprocessed and the user clicks `Apply`, then `Cancel` in the confirm
- **THEN** the viewer stays open and `f.txt` is still unmerged

#### Scenario: Cancel leaves the file
- **WHEN** the user applies a chunk, clicks `Cancel` and confirms
- **THEN** `f.txt` on disk still contains the conflict markers git wrote and is still unmerged

#### Scenario: File resolved elsewhere
- **WHEN** `f.txt` was resolved in a terminal while the viewer was open and the user clicks `Apply`
- **THEN** the error bar shows `not in conflict: f.txt` and the file on disk is unchanged

