## 1. Server ops

- [x] 1.1 `features/stash/server.js`: the stash ref validator, `stashList` with subject parsing
- [x] 1.2 `stashPush` with the before/after `refs/stash` check
- [x] 1.3 `stashUnstash` (apply, pop, `--index`, branch), `stashDrop`, `stashClear`
- [x] 1.4 `stashFiles` and `stashDiff`, including untracked files from `^3`
- [x] 1.5 API tests for 1.1 to 1.4 pass; commit

## 2. Client

- [x] 2.1 `features/stash/client.js`: the Uncommitted Changes ▸ submenu after `New Tag…` with Show Git Stash, Stash Changes…, Unstash Changes…
- [x] 2.2 Stash and Unstash dialogs through `app.dialog`, including `There are no stashes`
- [x] 2.3 `Stash` tab: list, `No stashes`, refresh hook, selection opens `app.showChanges`
- [x] 2.4 Tab menu Pop, Apply, Unstash…, Drop, Clear through `app.openMenu`; ⌫ on the list; Drop and Clear confirms
- [x] 2.5 `style.css` under `.stash-*`; `npm test` passes; commit

## 3. Verification

- [x] 3.1 API tests `features/stash/test/stash.test.js` cover every op family: list (two, none), push (message, keep index, untracked only gives nothing to save), unstash (apply, pop, branch, conflict keeps the stash, local changes block), drop, clear, files and diff (tracked and untracked), and each validator's 400
- [x] 3.2 E2E `features/stash/test/stash.e2e.js`: modify `f.txt`; Git ▸ Uncommitted Changes ▸ `Stash Changes…` with message `wip`; the Changes tree no longer lists `f.txt`; `Show Git Stash` lists `wip`; right-click ▸ `Pop` brings `f.txt` back. At most 2 screenshots (Stash dialog, Stash tab with its menu)
- [x] 3.3 `python3 -I tools/parity.py` shows Show Git Stash, Stash Changes… and Unstash Changes… as done
- [x] 3.4 `npm test` and `npm run e2e` pass; commit
