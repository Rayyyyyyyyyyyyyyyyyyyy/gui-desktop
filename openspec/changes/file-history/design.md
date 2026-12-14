## Context

The app has no per-file history. `feature-modules` is merged, so this change is one folder, `features/file-history/`, built against `docs/features.md`. The client object is `app` (the proposal says `api`). Core already has `commitDiff { hash, path }`, which returns a file's diff in a commit (root commits included), so the feature needs only one new op.

## Goals / Non-Goals

**Goals:**
- `Show History` from the Changes menu and the Git menu, and `History Up to Here` from the changes browser, all opening one tab kind.
- Renames are followed, as in WebStorm.
- History rows reuse the `changesBrowser` menu, so Annotate, Compare with Local and Open Repository Version from other features work on them with no extra code.

**Non-Goals:**
- Show History for Selection… (excluded in the ledger), Show All Affected Files, Select in Log, the history toolbar and View Options.
- Directory history. `--follow` takes one file.
- Paging past 1000 commits.

## Decisions

1. **Data shape.** `HistoryRow = { hash, parents, author, email, time, refs, subject, path, kind }`: a core commit row plus the file's path and kind in that commit. `kind` is `A`, `M` or `D`. Renames and copies map to `M`, the same rule as core `parseNameStatus`. A row carries `parents`, so it can stand in for `ctx.commit` in the `changesBrowser` menu.
2. **Ops.** One op, prefixed with the feature name as `docs/features.md` asks.

   | Op | git |
   |---|---|
   | `fileHistoryList { path, hash? }` | `git log --follow -n 1000 --format=%x1e<LOG_FORMAT fields> --name-status -z [<hash>] -- <path>` |
   | core `commitDiff { hash, path }` | reused for the row diff, with `path` set to the row's path |

   `path` goes through `ctx.relPath`, `hash` through `ctx.hash`. The pure parser `parseHistory(out)` is exported from `server.js` and unit-tested on a rename fixture. Alternative considered: `--name-only`. Rejected because the row needs `kind` for the changes-browser ctx.
3. **Tab.** `app.addTab('git', { id, title: 'History: <file name>', closable: true, render })`, then `app.showTab('git', id)`. `id` is `history:<path>` for full history and `history:<path>@<hash>` for History Up to Here. The tab is created when it opens, not in `install`. If the panel for that id is still connected, the feature calls `showTab` only, so a reopen never duplicates. The tab has a row list on top and a read-only diff below, drawn with `app.renderDiff(el, diff)`. Repo strings go through `app.esc`. Handlers go through `app.run`.
4. **Menu contributions.**

   | Menu | Items | Position |
   |---|---|---|
   | `change` | `Show History`, `'-'` | `{ anchor: 'before', relativeTo: 'Refresh' }` |
   | `main` | `'-'`, `Show History` | last |
   | `changesBrowser` | `History Up to Here` | last |

   The Git menu item opens `app.dialog({ title: 'Show History', fields: [{ name: 'path', type: 'text', label: 'File path:', value: '' }], ok: 'Show' })`. The typed path goes to the server unchanged, so `ctx.relPath` is the only check and its message reaches the error bar.
   WebStorm puts Show History in Git ▸ Current File and in the editor's Git submenu. Here it sits flat in the Changes menu, because a submenu belongs to one feature (`docs/features.md` Limits) and annotate and compare-commits add file items too.
5. **Row context menu.** A right-click on a row builds `{ ...the core ctx fields, commit: row, files: [{ path: row.path, kind: row.kind }] }` and opens the `changesBrowser` items with `app.openMenu(app.resolve(items, ctx), x, y)`.
6. **Refresh.** `app.onRefresh` re-runs `render` for connected History panels. The selected row is kept by hash.

## Risks / Trade-offs

- [A rename commit's diff shows the file as added, because core `commitDiff` uses `--no-renames`] → Accepted. The row still shows the right path and the change is visible.
- [`--follow` can jump to an unrelated file with similar content] → git's own heuristic, the same one WebStorm uses. No mitigation.
- [1000-row cap] → Matches the core log cap. Add a `shortcut:` comment.

## Open Questions

- `docs/features.md` gives `openMenu(resolvedItems, x, y)` and `resolve(items, ctx)`, but no way to get the `changesBrowser` item list with its contributions, or to build the full core ctx (`branches`, `current`, `headHash`, `showFile`…) outside core. Decision 5 needs one of these from core: `app.menuItems('changesBrowser')` plus `app.menuCtx(extra)`, or `app.openMenuById(menuId, extra, x, y)`. Until one exists, the row menu can only offer this feature's own items.
- WebStorm's tab title for History Up to Here is not confirmed. This design uses `History: <file name>` for both kinds of tab.
