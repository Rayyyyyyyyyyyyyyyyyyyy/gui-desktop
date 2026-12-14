## Why

The user wants full WebStorm Git parity. `tools/parity.py` lists 46 missing actions. They will be built as 8 changes in parallel git worktrees. Today every feature edits the same three files (`public/app.js`, `public/menu.js`, `server.js`), so parallel branches would conflict on every merge. This change makes a feature a self-contained folder that plugs into extension points, the way IntelliJ plugins add actions with `add-to-group`. After it lands, each parallel change only adds files under its own `features/<name>/`.

## What Changes

- A `features/<name>/` convention: `server.js` (ops), `client.js` (UI install), `style.css`, `test/*.test.js` (node:test unit/API), `test/*.e2e.js` (Playwright).
- Server: discovers features at startup, merges their ops into the API, and rejects duplicate op names. It serves `features/<name>/client.js`, `style.css` and `ui/*`, and lists features at `GET /features.json`.
- Client extension API passed to each feature's `install(api)`: menu contributions with WebStorm-style anchors, tool-window tabs, banners, key bindings, refresh hooks, and access to the shared dialog, menu, diff and changes-browser components.
- New contribution points: a toolbar **Git** main menu (WebStorm's `Git.MainMenu`) and a context menu on the commit-details file list (WebStorm's `Vcs.Log.ChangesBrowser.Popup`).
- Multi-select (⌘-click, ⇧-click) in the Changes tree and the log. Menus receive every selected item.
- Bind the shortcuts the Changes menu already shows: ⌘D, ⌘↓, ⌫, ⌥⌘A.
- Split `public/app.js` into modules by area (changes, diff, log, branches, components), so the parallel changes that touch the diff viewer or the branch popup edit different files.
- Test globs pick up feature tests with no edits to `package.json` later. Shared test helpers live in `test/helpers.js`.
- `tools/parity.py` also scans `features/`.

## Capabilities

### New Capabilities
- `feature-modules`: how a feature folder is discovered, loaded, served and tested, and the client and server extension APIs it may use.

### Modified Capabilities
(none: `openspec/specs/` is empty. The v1 behavior lives in `docs/spec.md` and stays unchanged.)

## Impact

- `server.js`, `public/app.js` (split into `public/*.js` modules), `public/menu.js`, `public/index.html`, `public/style.css`, `package.json` scripts, `test/*`, `tools/parity.py`.
- No user-visible behavior change except the new Git menu button, multi-select, and the four shortcut bindings. Existing tests must still pass unchanged, apart from imports that move to `test/helpers.js`.
