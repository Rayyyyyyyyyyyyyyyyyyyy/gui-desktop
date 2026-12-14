## 1. Split the client (pure move)

- [x] 1.1 Move `public/app.js` into `core.js`, `components.js`, `changes.js`, `diff.js`, `log.js`, `branches.js`, keeping `app.js` as boot; `index.html` loads `app.js` only
- [x] 1.2 `npm test` and `npm run e2e` pass with no test edits; commit

## 2. Test infrastructure

- [x] 2.1 Add `test/helpers.js` (`tempRepo`, `startServer`, `openApp`, `git`); point existing tests at it
- [x] 2.2 Rename e2e to `test/app.e2e.js`; switch `package.json` scripts to globs covering `features/*/test/`
- [x] 2.3 Both suites pass; commit

## 3. Server feature loading

- [ ] 3.1 Discover `features/*/server.js`, merge `ops` with duplicate detection, pass the ctx helpers
- [ ] 3.2 Serve `/features.json`, `features/<name>/{client.js,style.css,ui/**}` only
- [ ] 3.3 API tests with a fixture feature under `test/fixtures/features/` (start() takes an optional `featuresDir`): op callable, duplicate rejected, server.js not served, validator 400; commit

## 4. Client extension API

- [ ] 4.1 Load features from `/features.json`, call `install(api)` with isolation of failures
- [ ] 4.2 `contribute` with anchors; unit test resolves every repo contribution's anchor
- [ ] 4.3 Git toolbar menu (`main`) with core items; `changesBrowser` menu on commit-details files with `Show Diff`
- [ ] 4.4 Tool-window tabs (`addTab`, `showTab`) for `commit` and `git`
- [ ] 4.5 `bindKey`, `onRefresh`, `banner(id, html | null)`, `renderDiff`, `showChanges({ title, files, diffFor })`, exposed on `api`
- [ ] 4.6 Commit

## 5. Multi-select and shortcuts

- [ ] 5.1 ⌘/⇧ selection in Changes tree and log; menus receive all selected
- [ ] 5.2 Bind ⌘D, ⌘↓, ⌫, ⌥⌘A in the Changes tree
- [ ] 5.3 e2e: Git menu items, multi-select rollback, ⌫ opens Delete confirm, a fixture feature tab renders; commit

## 6. Docs and ledger

- [ ] 6.1 `tools/parity.py` scans `public/` and `features/`
- [ ] 6.2 Write `docs/features.md`: the folder convention and the full `api` and `ctx` reference with one example feature. Parallel agents read this file
- [ ] 6.3 Commit
