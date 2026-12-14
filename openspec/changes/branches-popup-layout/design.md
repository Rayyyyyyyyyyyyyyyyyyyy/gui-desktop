## Context

`public/branches.js` renders the toolbar popup (`#branchPopup`: `#branchSearch`, `#branchList`) as a flat Local/Remote list filtered by substring. A click or ↩ on a row opens that branch's `MENUS.branch` (`Git.Branch`) submenu with `openMenu`. The global `Escape` binding closes the popup. Core already has the `branch` op and the Git menu's `New Branch…` item (`Create New Branch` dialog). There is no op for reflog, tags, or checking out an arbitrary ref (`checkout` runs `git switch`, which refuses tags). The core e2e runs without features and takes a screenshot of the branch popup.

## Goals / Non-Goals

**Goals:**
- WebStorm's popup structure (`group.Git.*.Branch.title`: `Recent`, `Local`, `Remote`, `Tags`), prefix groups, subsequence speed search with highlights, and full keyboard use.
- `Checkout Tag or Revision…` from `Git.Branches.List` becomes done in the ledger.

**Non-Goals:**
- Favorites and incoming/outgoing counts (`branch-favorites-tracking`).
- The popup's other WebStorm actions (Update, Commit…, Push…), a "Group By" toggle, nested prefix groups, and multi-repo sections.
- Tag menu items beyond `Checkout` and `New Branch from '<tag>'…` (Merge, Delete Tag, Push Tag).

## Decisions

1. **Data shape.** `PopupData = { branches: Branch[], current, recent: string[], tags: string[] }`. The pure row model is `Row = { type: 'action' | 'head' | 'group' | 'branch' | 'tag', key, label, match?: number[], depth: 0 | 1, open?: boolean, disabled?: boolean }`, built by `popupRows(data, query, expanded: Set<groupKey>)` in display order. Rendering and ↑/↓ both walk this one list, so keyboard order always equals visual order (Model the Domain).
2. **Pure logic in a new `public/branchmodel.js`**: `speedMatch(query, text) → number[] | null` (contiguous `indexOf` first, then greedy subsequence, case-insensitive), `groupByPrefix(names) → [{ prefix, items }]` (first `/` segment), and `popupRows`. No DOM, tested in node. Alternative: `features/branches-popup-layout/ui/`. Rejected: core `branches.js` would import a feature file, which 404s in the core e2e.
3. **Core default, feature replaces.** `branches.js` adds two `app` members:
   - `app.branchPopupRefs() → Promise<{ recent, tags }>`, default `{ recent: [], tags: [] }`.
   - `app.checkoutRevision(ref?)`, default `null`, which hides `Checkout Tag or Revision…` and the tag `Checkout` item.

   The feature's `install` assigns both. `checkoutRevision()` with no argument opens `app.dialog({ title: 'Checkout Tag or Revision', fields: [{ name: 'ref', type: 'text', label: 'Tag or revision:' }], ok: 'Checkout' })`. With a ref it checks out directly. Either way it ends with `app.refresh()`, also on failure. Without the feature, core shows the actions it can run, Local and Remote.
4. **Ops** (`features/branches-popup-layout/server.js`):

   | Op | Body | git |
   |---|---|---|
   | `branchPopupRefs` | — | `git rev-parse -q --verify HEAD` (exit 1 → `{ recent: [], tags: [] }`); `git reflog -n 200 --format=%gs`, keeping `to <name>` from `checkout: moving from … to …` lines, deduplicated in order; `git for-each-ref --sort=-creatordate --format=%(refname:short) refs/tags` |
   | `branchPopupCheckout` | `{ ref }` | `ctx.ref(ref)`; `git checkout <ref> --` |

   The client keeps `recent` names that are current local branches, minus the current one, first 5.
5. **UI contribution points.** All in `#branchPopup` (owned by `branches.js`). `New Branch…` runs `resolve(MENUS.main, ctx())`'s `New Branch…` item, so the dialog and its enabled rule stay one action. A tag row opens `openMenu` with `Checkout` and the `New Branch from '<tag>'…` item from `resolve(MENUS.branch, ctx({ branch: { name: tag, remote: false, current: false } }))`. Group expand state is a module-level `Set`, so it lasts for the app session. Highlights are `<mark class="bp-match">` around matched characters, with every segment passed through `esc`.

## Risks / Trade-offs

- [The reflog holds only checkouts done since it was created, and expires (90 days)] → `Recent` can be short or empty. WebStorm tracks recent branches itself, so its list may differ.
- [`git checkout <ref> --` with local changes that conflict] → git refuses, the error bar shows its message, and HEAD stays. Nothing is forced.
- [A popup with thousands of branches] → `popupRows` is linear and rendering reuses one `innerHTML` write, as today.

## Open Questions

- `pull-merge-rebase-dialogs` also lists `Checkout Tag or Revision… (ref input with completion)`. This design owns the popup entry and the `branchPopupCheckout` op. Should the other change drop the item, or only add completion and a Git-menu entry that calls `app.checkoutRevision`?
- Does WebStorm's `Recent` include the current branch, and do prefix groups start collapsed? This design excludes the current branch and starts groups collapsed except the one holding the current branch. Check both in the installed app.
- `app.branchPopupRefs` and `app.checkoutRevision` are new `app` members owned by `branches.js`. Should they be documented in `docs/features.md`? The proposal does not list that file.
