# feature-modules Specification

## Purpose
TBD - created by archiving change feature-modules. Update Purpose after archive.
## Requirements
### Requirement: Feature discovery
The server SHALL load every directory under `features/` at startup. If it has `server.js`, the server SHALL merge that module's exported `ops` into the API. A duplicate op name SHALL abort startup with an error that names both features.

#### Scenario: Feature op is callable
- **WHEN** `features/demo/server.js` exports `ops.demoPing` and the server starts
- **THEN** `POST /api/demoPing` with a valid token returns that op's result

#### Scenario: Duplicate op name
- **WHEN** two features export the same op name
- **THEN** `start()` rejects with an error that names the op and both features

### Requirement: Feature ops get validated helpers
A feature op SHALL receive `(ctx, body)`. `ctx` holds `cwd`, `git(args, opts)`, `exec(cmd, args, opts)`, `fail(msg)`, `worktreeDiff(path)`, `splitDiff(text)` and the validators `ref`, `hash`, `relPath`, `paths`, `message`. Ops SHALL run behind the same token check and repo resolution as core ops.

#### Scenario: Invalid input is rejected at the boundary
- **WHEN** a feature op calls `ctx.hash('-x')`
- **THEN** the API responds 400 with `invalid hash`

### Requirement: Feature client loading
The server SHALL serve `GET /features.json` as `[{ name, client, css }]`. It SHALL serve only `features/<name>/client.js`, `features/<name>/style.css` and `features/<name>/ui/**`. The page SHALL import each client and call its `install(api)` once, after core UI init and before the first refresh.

#### Scenario: Server source is not served
- **WHEN** the page requests `/features/demo/server.js`
- **THEN** the server responds 404

#### Scenario: A failing feature does not break the app
- **WHEN** a feature's `install` throws
- **THEN** the error bar names the feature and every other feature still loads

### Requirement: Menu contributions
`api.contribute(menuId, items, position)` SHALL insert items into the menu `change`, `commit`, `branch`, `changesBrowser` or `main`. `position` is `{ anchor: 'first'|'last'|'before'|'after', relativeTo?: label }` and defaults to last. Items use the existing menu item shape. Separators SHALL still collapse after contributions.

#### Scenario: Insert after an existing item
- **WHEN** a feature contributes `Stash Changes…` to `main` after `Update Project`
- **THEN** right after `Update Project`, the Git menu shows `Stash Changes…`

### Requirement: Git main menu
The toolbar SHALL have a **Git** button that opens the `main` menu. Core SHALL contribute, in WebStorm order: Commit… ⌘K, Push… ⌘⇧K, Update Project ⌘T, Fetch, then a separator, New Branch…, New Tag….

#### Scenario: Open the Git menu
- **WHEN** the user clicks the Git toolbar button
- **THEN** a menu lists Commit…, Push…, Update Project, Fetch, New Branch…, New Tag… with their shortcuts

### Requirement: Tool window tabs
`api.addTab(window, { id, title, closable, render(el) })` SHALL add a tab to `commit` (the left tool window) or `git` (the bottom tool window). Core tabs are `Commit` and `Log`. `api.showTab(window, id)` SHALL activate a tab. Closing a closable tab SHALL remove it.

#### Scenario: Feature adds a tab
- **WHEN** a feature adds a `Stash` tab to `commit`
- **THEN** the left tool window shows `Commit` and `Stash` tabs, and clicking `Stash` renders the feature's element

### Requirement: Changes browser context menu
Right-clicking files in the commit-details file list SHALL open the `changesBrowser` menu with ctx `{ commit, files }`. Core SHALL contribute `Show Diff ⌘D`.

#### Scenario: Right-click a file in commit details
- **WHEN** the user right-clicks a file of the selected commit
- **THEN** a menu with `Show Diff` opens

### Requirement: Multi-select
The Changes tree and the log SHALL support ⌘-click to toggle a row and ⇧-click to select a range. A right-click on a selected row SHALL pass every selected item (`ctx.files` or `ctx.commits`). A right-click on an unselected row SHALL select only that row.

#### Scenario: Rollback two selected files
- **WHEN** the user ⌘-clicks two files and right-clicks one of them
- **THEN** `Rollback…` acts on both files

### Requirement: Shortcut bindings
While the Changes tree has focus, ⌘D SHALL show the diff, ⌘↓ SHALL Jump to Source, ⌫ SHALL Delete and ⌥⌘A SHALL Add to VCS, all on the selected files. `api.bindKey(scope, combo, fn)` SHALL let features bind keys in `changes`, `log` or `global` scope.

#### Scenario: Delete key
- **WHEN** an unversioned file is selected in the focused Changes tree and the user presses ⌫
- **THEN** the Delete confirm dialog opens for that file

### Requirement: Feature tests run without config edits
`npm test` SHALL run `test/*.test.js` and `features/*/test/*.test.js`. `npm run e2e` SHALL run `test/*.e2e.js` and `features/*/test/*.e2e.js`. `test/helpers.js` SHALL export `tempRepo(setup)`, `startServer()`, `openApp(page, repo)` and `git(repo, ...args)`.

#### Scenario: New feature test is picked up
- **WHEN** a file `features/demo/test/demo.test.js` is added
- **THEN** `npm test` runs it with no change to `package.json`

