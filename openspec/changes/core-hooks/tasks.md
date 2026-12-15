## 1. Menus and message

- [x] 1.1 `openMenuById(menuId, extra, x, y)` reusing core ctx building; unit test with a fixture contribution
- [x] 1.2 `contribute` anchor `'replace'` with collision error; unit test
- [x] 1.3 `getMessage`, `setMessage`, `bindKey` scope `'message'`, `addMessageAction` toolbar
- [x] 1.4 Commit

## 2. Changes groups

- [x] 2.1 `addChangesGroup` with `order`, `match`, `checkable`; `ctx.group` in the `change` menu
- [x] 2.2 e2e with a fixture feature: `U` file in its own first group without checkbox, `M` file in Changes; commit sends only the `M` file
- [x] 2.3 Commit

## 3. Settings and repo navigation

- [x] 3.1 Server `stateDir` option, `settingsGet`/`settingsSet` ops without repo, atomic write, corrupt-file handling, size limits; API tests
- [x] 3.2 `app.settings` client wrapper
- [x] 3.3 `app.openRepo(path)`; `main.js` passes `stateDir: app.getPath('userData')` and tracks `did-navigate` into `repoOf` and Open Recent (`node --check main.js`)
- [x] 3.4 Commit

## 4. Services and docs

- [x] 4.1 `provide`/`use` with duplicate error; unit test
- [x] 4.2 docs/features.md: document every hook above in the existing tables
- [x] 4.3 `npm test` and `npm run e2e` pass; commit
