# patches Specification

## Purpose
TBD - created by archiving change patches. Update Purpose after archive.
## Requirements
### Requirement: Create Patch from Local Changes
The Changes menu (`change`) SHALL show `Create Patch from Local Changes…` right before `Copy as Patch to Clipboard`. It SHALL act on `ctx.files`. The Git menu `Patch` submenu SHALL show the same label and act on the checked files (`state.sel` entries with `on`). The patch SHALL be a `git diff --binary` style text: tracked files diff against HEAD, files not in HEAD diff against `/dev/null`. Whole files are included; excluded hunks are ignored. The page SHALL save it through a browser download named `local-changes.patch`.

#### Scenario: Modified and untracked files
- **WHEN** `a.txt` is modified, `b.txt` is untracked, both are selected in the Changes tree, and the user picks `Create Patch from Local Changes…`
- **THEN** a download named `local-changes.patch` arrives, and in a clone at the same HEAD `git apply --check` accepts it and `git apply` modifies `a.txt` and creates `b.txt`

#### Scenario: Binary file survives
- **WHEN** a tracked `img.png` is modified and the user creates a patch from it
- **THEN** the patch contains `GIT binary patch` and applying it in a clone at HEAD reproduces the new bytes

#### Scenario: Git menu uses checked files
- **WHEN** `a.txt` is checked and `c.txt` is unchecked and the user picks Git ▸ Patch ▸ `Create Patch from Local Changes…`
- **THEN** the patch mentions `a/a.txt` and not `c.txt`

#### Scenario: Nothing checked
- **WHEN** no file is checked and the user opens Git ▸ Patch
- **THEN** `Create Patch from Local Changes…` is disabled

### Requirement: Create Patch from commits
The commit menu (`commit`) SHALL show `Create Patch…` right after `Copy Revision Number`. It SHALL act on `ctx.selectedCommits`. Each commit contributes its diff against its first parent (a root commit against the empty tree), with `--binary` and no renames. Several commits SHALL be concatenated oldest first. The download SHALL be named `<first 8 hex of the newest hash>.patch`.

#### Scenario: One commit
- **WHEN** the user right-clicks commit `C` and picks `Create Patch…`
- **THEN** the downloaded file equals `git diff --binary --no-renames C^ C` with `a/` and `b/` prefixes, and `git apply --check` accepts it at `C^`

#### Scenario: Two commits
- **WHEN** commits `C1` then `C2` (C2 newer, both changing `f`) are selected and the user picks `Create Patch…`
- **THEN** applying the patch at `C1^` with `git apply` yields the tree of `C2` for `f`

#### Scenario: Root commit
- **WHEN** the user creates a patch from the first commit of the repo
- **THEN** the patch creates every file of that commit from `/dev/null`

### Requirement: Apply Patch preview
`Apply Patch…` SHALL open a file picker for `.patch` and `.diff` files. `Apply Patch from Clipboard…` SHALL read the clipboard text. Both SHALL first ask the server for the file list and show a dialog titled `Apply Patch` that lists each file with its added and removed line counts. OK applies the patch. Cancel changes nothing.

#### Scenario: Preview lists the files
- **WHEN** the user picks a patch that changes `f` (+1 −1) and creates `g`
- **THEN** an `Apply Patch` dialog lists `f +1 −1` and `g +1 −0`, and no file on disk has changed yet

#### Scenario: Cancel
- **WHEN** the user presses Esc in the `Apply Patch` dialog
- **THEN** `git status --porcelain` is unchanged

#### Scenario: Not a patch
- **WHEN** the clipboard holds `hello` and the user picks `Apply Patch from Clipboard…`
- **THEN** the error bar shows `No valid patches in input (allow with "--allow-empty")` and no dialog opens

#### Scenario: Path outside the repo
- **WHEN** the patch creates `../evil`
- **THEN** the error bar shows `invalid path: ../evil`, no dialog opens, and nothing is written

#### Scenario: Path inside .git
- **WHEN** the patch creates `.git/hooks/x` and the user confirms the preview
- **THEN** the error bar shows `invalid path '.git/hooks/x'` and `.git/hooks/x` does not exist

### Requirement: Apply with three-way fallback
Applying SHALL make the index match the working tree for the tracked files the patch touches, then run `git apply --3way`. A patch whose context no longer matches SHALL merge through the blobs it records. A conflict SHALL leave conflict markers in the file, show git's message in the error bar, and refresh.

#### Scenario: Unrelated local edit near the hunk
- **WHEN** `f` has a local change on line 5 and the patch changes line 2 with line 5 as context
- **THEN** applying succeeds, `f` holds both changes, and the Changes tree shows `f` as modified

#### Scenario: Conflict
- **WHEN** `f` has a local change on line 2 and the patch also changes line 2
- **THEN** the error bar shows `Applied patch to 'f' with conflicts.`, `f` contains `<<<<<<< ours`, and `git status --porcelain` shows `UU f`

#### Scenario: New file
- **WHEN** the patch creates `g`
- **THEN** after applying, `g` exists and the Changes tree lists it under Changes as added

### Requirement: Patch submenu in the Git menu
The Git menu (`main`) SHALL show a `Patch` submenu after `New Tag…`, preceded by a separator, holding in this order `Create Patch from Local Changes…`, `Apply Patch…`, `Apply Patch from Clipboard…`.

#### Scenario: Submenu order
- **WHEN** the user clicks the Git toolbar button and hovers `Patch`
- **THEN** the submenu lists `Create Patch from Local Changes…`, `Apply Patch…`, `Apply Patch from Clipboard…` in that order

### Requirement: Op input validation
The patch ops SHALL validate paths with `ctx.paths`, hashes with `ctx.hash`, and SHALL reject a patch body that is not a non-empty string.

#### Scenario: Bad hash
- **WHEN** `patchCommits` is called with `hashes: ['-x']`
- **THEN** the API answers 400 with `invalid hash: -x`

#### Scenario: Empty patch text
- **WHEN** `patchCheck` is called with `patch: ''`
- **THEN** the API answers 400 with `patch is empty`

