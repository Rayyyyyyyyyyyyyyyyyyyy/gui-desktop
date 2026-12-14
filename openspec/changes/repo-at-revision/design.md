## Context

WebStorm can browse the whole repository as it was at a commit and open one file from a commit's change list. `feature-modules` is merged. This change is one folder, `features/repo-at-revision/`, built against `docs/features.md`. The client object is `app`. Nothing here writes to the repo or the disk.

## Goals / Non-Goals

**Goals:**
- A read-only tree and content view of any commit, and single files from the changes browser, in tabs of the Git tool window.

**Non-Goals:**
- Editing, saving, or checking out a file from the tree (that is `Get`, excluded in the ledger).
- Syntax highlighting, search in the tree, and diff from the tree.
- Lazy per-folder loading. The whole tree loads at once.

## Decisions

1. **Data shape.** `TreeEntry = { path, type: 'blob' | 'commit', object }`. Folders are derived on the client from path prefixes, so the server returns a flat list. `FileAtRevision = { text, binary }`.
2. **Ops.**

   | Op | git |
   |---|---|
   | `repoAtRevisionTree { hash }` | `git ls-tree -r -z <hash>`, parsed from `<mode> <type> <object>\t<path>\0` |
   | `repoAtRevisionFile { hash, path }` | `git cat-file blob <hash>:<path>` |

   `hash` goes through `ctx.hash` and `path` through `ctx.relPath` before the `<hash>:<path>` argument is built. A validated hash cannot start with `-`, so the argument is never read as an option. `cat-file blob` prints the stored bytes with no textconv or filters, which is the true repository version. The NUL check runs on the first 8000 characters of stdout. The pure parser `parseTree(out)` is exported and unit-tested.
3. **Tree tab.** `app.addTab('git', { id: 'repo:<hash>', title: 'Repository at <short>', closable: true, render })`, then `app.showTab`. The tab is created on open. When its panel is still connected, the feature only calls `showTab`. The content view is one function, `renderFile(el, file)`, that writes line numbers and text through `app.esc`. Open Repository Version reuses it. Handlers go through `app.run`.
4. **Open Repository Version tabs.** One closable tab per selected file, id `rev:<hash>:<path>`, title `<file name> (<short>)`. The last one opened is shown.
5. **Menu contributions.**

   | Menu | Item | Position |
   |---|---|---|
   | `commit` | `Show Repository at Revision` | `{ anchor: 'after', relativeTo: 'Checkout' }` |
   | `changesBrowser` | `Open Repository Version` | last |

   WebStorm's `Git.Log.ContextMenu.CheckoutBrowse` group puts `Show Repository at Revision` right after Checkout. compare-commits also anchors after `Checkout`. Features load in name order and this one loads later, so it lands directly after Checkout, ahead of `Compare Versions`, which is WebStorm's order.
6. **No refresh hook.** A commit's content never changes, so the tabs do not reload.

## Risks / Trade-offs

- [`ls-tree -r` on a very large repo returns a big list at once] → Acceptable for a personal tool. Add a `shortcut:` comment naming per-folder `ls-tree <hash> -- <dir>/` as the upgrade.
- [A large text file renders one DOM row per line] → Same trade-off as the diff viewer. No cap.
- [Text that is not UTF-8 is decoded as UTF-8 by `ctx.git`] → Shown with replacement characters. Not worth a binary transport here.

## Open Questions

- WebStorm's title for the repository-at-revision view is not extracted. This design uses `Repository at <short hash>`.
- WebStorm opens a repository version in an editor tab. This app has no editor, so it uses a Git tool-window tab with the title `<file name> (<short hash>)`.
- In WebStorm's changes browser, `Open Repository Version` comes before `History Up to Here` and `Show Changes to Parents`. With `last` and name-order loading it comes after them here. Fixing that needs anchors on other features' labels, which fail when those features are absent.
