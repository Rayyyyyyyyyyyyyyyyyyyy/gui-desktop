# core-hooks Specification

## Purpose
TBD - created by archiving change core-hooks. Update Purpose after archive.
## Requirements
### Requirement: Open a contributed menu by id
`app.openMenuById(menuId, extra, x, y)` SHALL build the same ctx core builds for that menu, merged with `extra`, resolve the menu with every contribution, and open it at viewport `x, y`. An unknown `menuId` SHALL throw.

#### Scenario: Feature list opens changesBrowser with contributions
- **WHEN** a feature calls `openMenuById('changesBrowser', { commit, files }, 10, 10)` and another feature contributed `Annotate` to `changesBrowser`
- **THEN** the opened menu shows `Show Diff` and `Annotate`, and running `Annotate` receives `ctx.commit` and `ctx.files` from `extra` and `ctx.app`

### Requirement: Feature groups in the Changes tree
`app.addChangesGroup({ id, title, order: 'first' | 'last', match: (change) => bool, checkable })` SHALL add a group to the Changes tree. A change matched by a feature group SHALL appear only there and not in Changes or Unversioned Files. With `checkable: false` its files SHALL have no checkbox and SHALL never be sent to commit. Right-clicking its files SHALL open the `change` menu with `ctx.files` and `ctx.group = id`.

#### Scenario: Conflicted files move to their own group
- **WHEN** a feature adds group `conflicts` titled `Merge Conflicts` with `order: 'first'`, `checkable: false`, matching kind `U`, and status has one `U` file and one `M` file
- **THEN** the tree shows `Merge Conflicts 1 file` first without checkboxes, then `Changes 1 file`

### Requirement: Commit message access
`app.getMessage()` SHALL return the commit message box text, and `app.setMessage(text)` SHALL replace it and move the caret to the end. `bindKey('message', combo, fn)` SHALL bind keys while the message box has focus.

#### Scenario: Fill the message
- **WHEN** a feature calls `app.setMessage('fixup! Add login')`
- **THEN** the message box shows `fixup! Add login` and `app.getMessage()` returns it

### Requirement: Replace a core menu item
`contribute(menuId, [item], { anchor: 'replace', relativeTo: label })` SHALL put the item in place of the core item with that label. A second replace of the same label SHALL throw at install, naming both features.

#### Scenario: Edit Commit Message replaced
- **WHEN** a feature replaces `Edit Commit Message…` in `commit`
- **THEN** the commit menu shows the feature's item in that position, and the core item is gone

### Requirement: Global settings
`app.settings.get(key)` SHALL resolve to the stored value or undefined, and `app.settings.set(key, value)` SHALL persist JSON-serialisable values. Values are shared by every repo and window and survive restarts. The server SHALL keep them in `<stateDir>/settings.json`, where `stateDir` is a `start()` option (Electron passes `app.getPath('userData')`, tests pass a temp dir). Writes SHALL be atomic (temp file + rename). A corrupt file SHALL read as empty and SHALL NOT be overwritten until the next successful `set`. The settings ops SHALL require the token but no `repo`.

#### Scenario: Persist across restarts
- **WHEN** `set('diff.mode', 'unified')` runs, and the server restarts with the same `stateDir`
- **THEN** `get('diff.mode')` resolves to `'unified'` in any repo

### Requirement: Open a repo in the current window
`app.openRepo(path)` SHALL navigate the window to that repo. `main.js` SHALL record a repo opened by in-window navigation in Open Recent and as that window's repo, so opening it again from Open Recent focuses that window.

#### Scenario: Clone then Open Recent
- **WHEN** a feature calls `app.openRepo('/tmp/cloned')`
- **THEN** the window shows `/tmp/cloned`, and File ▸ Open Recent lists it first

### Requirement: Feature-to-feature services
`app.provide(name, value)` SHALL register a service, and `app.use(name)` SHALL return it or undefined when no feature provides it. Providing a name twice SHALL throw, naming both features. Consumers SHALL check for undefined at call time, not at install time, since install order is by name.

#### Scenario: Optional service
- **WHEN** rebase-engine provides `rebase.interactive` and pull-merge-rebase-dialogs calls `app.use('rebase.interactive')` when the user checks `--interactive`
- **THEN** it gets the function. With rebase-engine absent it gets undefined, and the dialog omits that option

### Requirement: Commit message actions
`app.addMessageAction({ id, title, icon, run })` SHALL add an icon button to the commit message box's toolbar, the way WebStorm's `Vcs.MessageActionGroup` does. Hovering shows `title`, and clicking calls `run()`. Adding an id twice SHALL replace the earlier button.

#### Scenario: History button
- **WHEN** a feature adds `{ id: 'history', title: 'Commit Message History', icon: '⏱' }`
- **THEN** the message box toolbar shows that button, and clicking it calls the feature's `run`

