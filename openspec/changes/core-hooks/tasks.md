## 1. Menus and message

- [ ] 1.1 `openMenuById(menuId, extra, x, y)` reusing core ctx building; unit test with a fixture contribution
- [ ] 1.2 `contribute` anchor `'replace'` with collision error; unit test
- [ ] 1.3 `getMessage`, `setMessage`, `bindKey` scope `'message'`, `addMessageAction` toolbar
- [ ] 1.4 Commit

## 2. Changes groups

- [ ] 2.1 `addChangesGroup` with `order`, `match`, `checkable`; `ctx.group` in the `change` menu
- [ ] 2.2 e2e with a fixture feature: `U` file in its own first group without checkbox, `M` file in Changes; commit sends only the `M` file
- [ ] 2.3 Commit

## 3. Settings and repo navigation

- [ ] 3.1 Server `stateDir` option, `settingsGet`/`settingsSet` ops without repo, atomic write, corrupt-file handling, size limits; API tests
- [ ] 3.2 `app.settings` client wrapper
- [ ] 3.3 `app.openRepo(path)`; `main.js` passes `stateDir: app.getPath('userData')` and tracks `did-navigate` into `repoOf` and Open Recent (`node --check main.js`)
- [ ] 3.4 Commit

## 4. Services and docs

- [ ] 4.1 `provide`/`use` with duplicate error; unit test
- [ ] 4.2 docs/features.md: document every hook above in the existing tables
- [ ] 4.3 `npm test` and `npm run e2e` pass; commit
