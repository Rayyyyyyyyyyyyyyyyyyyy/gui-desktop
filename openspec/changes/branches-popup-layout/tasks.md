## 1. Pure popup model

- [x] 1.1 Create `public/branchmodel.js` (no imports, no DOM) with `speedMatch`, `groupByPrefix`, `popupRows` per design decisions 1–2
- [x] 1.2 `features/branches-popup-layout/test/branchmodel.test.js`: `speedMatch('ma', 'feature/many')` is the contiguous pair; `speedMatch('fb', 'feature/b')` is `[0, 8]`; no match returns null; `popupRows` gives the section order of the spec, hides empty sections, collapses groups except the current branch's, expands matching groups while a query is set, and filters actions by label
- [x] 1.3 `npm test` passes; commit

## 2. Server ops

- [x] 2.1 `features/branches-popup-layout/server.js`: `branchPopupRefs` and `branchPopupCheckout` per the ops table
- [x] 2.2 Commit

## 3. Popup in `public/branches.js`

- [ ] 3.1 Render from `popupRows`: headers, ▸/▾ group rows, indented children, `<mark class="bp-match">` highlights, and the unchanged `＋ New branch '<typed>'` row; minimal popup CSS goes in `features/branches-popup-layout/style.css`
- [ ] 3.2 Add `app.branchPopupRefs` (default empty) and `app.checkoutRevision = null`; fetch refs each time the popup opens
- [ ] 3.3 Keyboard in `#branchSearch`: ↑/↓ active row, ↩, →, ← per the spec. Click on a group toggles it. Branch and Recent rows keep today's `Git.Branch` submenu; tag rows open the tag menu
- [ ] 3.4 `New Branch…` runs the `main` menu's item; `Checkout Tag or Revision…` calls `app.checkoutRevision()`
- [ ] 3.5 `npm test` and `npm run e2e` pass (core e2e: popup still opens with Local and Remote); commit

## 4. Feature client

- [ ] 4.1 `features/branches-popup-layout/client.js`: `install(app)` assigns `app.branchPopupRefs` (`app.api('branchPopupRefs')`) and `app.checkoutRevision` (dialog, `branchPopupCheckout`, refresh in `finally`), and contributes `Checkout Tag or Revision…` to `main` after `New Branch…`. No other work at install
- [ ] 4.2 Commit

## 5. Verification

- [ ] 5.1 API tests `features/branches-popup-layout/test/refs.test.js`: `recent` lists checked-out branches newest first, without duplicates and without detached-hash entries; `tags` newest first; an unborn repo gives empty lists; `branchPopupCheckout` checks out a tag detached and a hash detached; `nope` → 400 `fatal: invalid reference: nope`; `--orphan` → 400 `invalid ref: --orphan`; conflicting local changes → 400 with HEAD unchanged
- [ ] 5.2 e2e `features/branches-popup-layout/test/popup.e2e.js`: on the spec's repo, open the popup and assert the row order; click `feature` to expand; type `fb` and assert the `bp-match` marks; press ↓ to `dev` and → to open its submenu with `Checkout`; Esc; open `Checkout Tag or Revision…`, enter `v1`, and assert the toolbar reads `detached HEAD`. Screenshots (≤2): the sectioned popup, the search with highlights
- [ ] 5.3 `python3 -I tools/parity.py` shows `GitCheckoutFromInputAction` (`Checkout Tag or Revision…`) as done
- [ ] 5.4 `npm test` and `npm run e2e` pass; commit
