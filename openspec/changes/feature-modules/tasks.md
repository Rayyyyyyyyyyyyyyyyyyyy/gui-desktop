## 1. Split the client (pure move)

- [x] 1.1 Move `public/app.js` into `core.js`, `components.js`, `changes.js`, `diff.js`, `log.js`, `branches.js`, keeping `app.js` as boot; `index.html` loads `app.js` only
- [x] 1.2 `npm test` and `npm run e2e` pass with no test edits; commit

## 2. Test infrastructure

- [x] 2.1 Add `test/helpers.js` (`tempRepo`, `startServer`, `openApp`, `git`); point existing tests at it
- [x] 2.2 Rename e2e to `test/app.e2e.js`; switch `package.json` scripts to globs covering `features/*/test/`
- [x] 2.3 Both suites pass; commit

## 3. Server feature loading

- [x] 3.1 Discover `features/*/server.js`, merge `ops` with duplicate detection, pass the ctx helpers
- [x] 3.2 Serve `/features.json`, `features/<name>/{client.js,style.css,ui/**}` only
- [x] 3.3 API tests with a fixture feature under `test/fixtures/features/` (start() takes an optional `featuresDir`): op callable, duplicate rejected, server.js not served, validator 400; commit

## 4. Client extension API

- [x] 4.1 Load features from `/features.json`, call `install(api)` with isolation of failures
- [x] 4.2 `contribute` with anchors; unit test resolves every repo contribution's anchor
- [x] 4.3 Git toolbar menu (`main`) with core items; `changesBrowser` menu on commit-details files with `Show Diff`
- [x] 4.4 Tool-window tabs (`addTab`, `showTab`) for `commit` and `git`
- [x] 4.5 `bindKey`, `onRefresh`, `banner(id, html | null)`, `renderDiff`, `showChanges({ title, files, diffFor })`, exposed on `api`
- [x] 4.6 Commit

## 5. Multi-select and shortcuts

- [x] 5.1 ⌘/⇧ selection in Changes tree and log; menus receive all selected
- [x] 5.2 Bind ⌘D, ⌘↓, ⌫, ⌥⌘A in the Changes tree
- [x] 5.3 e2e: Git menu items, multi-select rollback, ⌫ opens Delete confirm, a fixture feature tab renders; commit

## 6. Docs and ledger

- [x] 6.1 `tools/parity.py` scans `public/` and `features/`
- [x] 6.2 Write `docs/features.md`: the folder convention and the full `api` and `ctx` reference with one example feature. Parallel agents read this file
- [x] 6.3 Commit
