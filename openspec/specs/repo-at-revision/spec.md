# repo-at-revision Specification

## Purpose
TBD - created by archiving change repo-at-revision. Update Purpose after archive.
## Requirements
### Requirement: Revision tree and file ops
The server SHALL expose `repoAtRevisionTree {hash}`, which returns every entry of the commit's tree as `{ path, type: 'blob' | 'commit', object }[]` (`commit` is a submodule), and `repoAtRevisionFile {hash, path}`, which returns `{ text, binary }` for one file at that commit. A file SHALL count as binary when its first 8000 bytes contain a NUL byte, and then `text` SHALL be empty. `hash` SHALL pass `ctx.hash` and `path` SHALL pass `ctx.relPath`.

#### Scenario: Tree at an older commit
- **WHEN** C1 adds `a.txt` and `src/b.js`, C2 adds `c.txt`, and the client posts `repoAtRevisionTree {hash: C1}`
- **THEN** the response lists `a.txt` and `src/b.js` as `blob` and does not list `c.txt`

#### Scenario: File content at a commit
- **WHEN** C1 has `a.txt` with `one`, C2 changes it to `two`, and the client posts `repoAtRevisionFile {hash: C1, path: 'a.txt'}`
- **THEN** the response is `{ text: 'one\n', binary: false }`

#### Scenario: Binary file
- **WHEN** C1 has `img.bin` with a NUL byte and the client posts `repoAtRevisionFile {hash: C1, path: 'img.bin'}`
- **THEN** the response is `{ text: '', binary: true }`

#### Scenario: File missing at that commit
- **WHEN** the client posts `repoAtRevisionFile {hash: C1, path: 'c.txt'}`
- **THEN** the API responds 400 with git's stderr, which contains `c.txt`

#### Scenario: Invalid hash is rejected
- **WHEN** the client posts `repoAtRevisionTree {hash: 'HEAD'}`
- **THEN** the API responds 400 with `invalid hash: HEAD`

### Requirement: Show Repository at Revision
The commit menu SHALL offer `Show Repository at Revision` for the clicked commit. It SHALL open a closable tab in the `git` tool window titled `Repository at <short hash>` with a read-only file tree on the left and a content view on the right. The tree SHALL list folders before files, each sorted by name, with folders collapsed until clicked. Clicking a file SHALL show its content at that commit with line numbers, as plain text. A binary file SHALL show `Binary file`. A submodule SHALL show `Submodule at <short object hash>`. Showing the same commit again SHALL activate the existing tab.

#### Scenario: Browse an older commit
- **WHEN** HEAD is C2 and the user right-clicks C1 in the log and chooses `Show Repository at Revision`
- **THEN** a tab `Repository at <C1 short hash>` is active, its tree shows folder `src` and file `a.txt`, and no `c.txt`

#### Scenario: Open a file in the tree
- **WHEN** the user clicks `a.txt` in that tab
- **THEN** the content view shows line 1 `one`

#### Scenario: Expand a folder
- **WHEN** the user clicks folder `src`
- **THEN** `b.js` appears under it

#### Scenario: File text is not interpreted as HTML
- **WHEN** a file at that commit contains `<script>alert(1)</script>` and the user clicks it
- **THEN** the content view shows that literal text and no script runs

#### Scenario: Binary file in the tree
- **WHEN** the user clicks `img.bin`
- **THEN** the content view shows `Binary file`

#### Scenario: Reopen activates the existing tab
- **WHEN** `Repository at <C1 short hash>` is open and the user chooses `Show Repository at Revision` on C1 again
- **THEN** exactly one such tab exists and it is active

### Requirement: Open Repository Version
The `changesBrowser` menu SHALL offer `Open Repository Version`, enabled only when at least one file is selected and none has kind `D`. For each selected file it SHALL open a closable tab in the `git` tool window titled `<file name> (<short hash>)`, showing that file's content at the menu's commit in the same read-only content view. A git failure SHALL show in the error bar and open no tab for that file.

#### Scenario: Open one file at a commit
- **WHEN** `a.txt` is `L` in the working tree, the user selects C2 in the log, right-clicks `a.txt` in its file list and chooses `Open Repository Version`
- **THEN** a tab `a.txt (<C2 short hash>)` is active and shows `two`

#### Scenario: Deleted file
- **WHEN** a commit deletes `a.txt` and the user right-clicks `a.txt` in that commit's file list
- **THEN** `Open Repository Version` is shown disabled

