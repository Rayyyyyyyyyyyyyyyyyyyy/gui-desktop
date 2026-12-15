## 1. Pure model

- [x] 1.1 `public/branchmodel.js`: `parseTrack`, `refName`, `isFavorite`, and favorites ordering in `popupRows` and a tree row builder that reuses `groupByPrefix`
- [x] 1.2 `features/branch-favorites-tracking/test/model.test.js`: `parseTrack('[ahead 1, behind 2]')` gives `{ incoming: 2, outgoing: 1 }`; `[ahead 3]`, `[behind 1]`, `[gone]` and `''`; favorites come first with `main`/`master` leading; a favorite inside `feature/` leaves the group; a stale favorite is ignored
- [x] 1.3 `npm test` passes; commit

## 2. Server ops

- [x] 2.1 `features/branch-favorites-tracking/server.js`: `branchFavoritesGet` and `branchFavoritesSet` per the ops table
- [x] 2.2 Commit

## 3. `public/branches.js`

- [x] 3.1 `app.branchFavorites = null`; load favorites in the refresh hook when set
- [x] 3.2 Popup rows: star button, favorites ordering, ↙/↗ spans instead of raw `track`
- [x] 3.3 Toolbar button: name plus the current branch's counts
- [x] 3.4 Log branch tree: prefix groups (collapsible, session state), stars, favorites first; branch rows keep click, double-click and context menu
- [x] 3.5 `npm test` and `npm run e2e` pass (core e2e: no stars without the feature); commit

## 4. Feature client

- [x] 4.1 `features/branch-favorites-tracking/client.js`: `install(app)` assigns `app.branchFavorites`. No other work at install
- [x] 4.2 `features/branch-favorites-tracking/style.css`: `.bf-star`, `.bf-in`, `.bf-out`
- [x] 4.3 Commit

## 5. Verification

- [x] 5.1 API tests `features/branch-favorites-tracking/test/favorites.test.js`: Get gives the defaults with no file; Set adds and removes and returns the list; unstarring `main` persists; `refs/tags/v1`, `dev` and a non-boolean `on` → 400 `invalid favorite`; bad JSON → 400 and the file is unchanged; the `otherFeature` key is kept; the file lands in the common dir from a linked worktree
- [x] 5.2 e2e `features/branch-favorites-tracking/test/favorites.e2e.js`: a repo cloned from a bare remote with `main` 1 ahead and 2 behind after fetch. Assert the toolbar reads `main ↙2 ↗1` and the popup row shows `↙2 ↗1`; star `dev` and see it listed first after `main` while the popup stays open; restart the server, reopen, and `dev` is still starred; in the branch tree, expand `feature` and click `a` to filter the log. Screenshots (≤2): the popup with stars and counts, the grouped branch tree
- [x] 5.3 `python3 -I tools/parity.py` runs and the done count does not drop (this change has no ledger action)
- [x] 5.4 `npm test` and `npm run e2e` pass; commit
  - `features/branches-popup-layout/test/popup.e2e.js` asserts `Local: dev, ▸ feature, main`, which the default favorite `main` changes. Its `specRepo` needs `write('.git/gui-desktop.json', '{"favorites":[]}');` (outside this change's scope). With that line, `npm run e2e` passes 22/22
