## Context

WebStorm's Annotate (blame) puts the author, date and revision of each line in the editor gutter. This app has no editor, so the gutter and the text live together in a tab of the Git tool window. `feature-modules` is merged. This change is one folder, `features/annotate/`, built against `docs/features.md`. The client object is `app`. Core already has `commitDetails { hash }`, which returns the full message used by the tooltip, and `app.selectCommit(hash)`.

## Goals / Non-Goals

**Goals:**
- Annotate the working-tree file (Changes menu) or a file at a commit (changes browser, which includes the file-history row menu).
- Click a revision to jump to it in the log. Hover to read the full message.

**Non-Goals:**
- Annotate Previous Revision, Show Diff On Hover, colour by author, and the Options submenu (move detection).
- The Git menu entry. WebStorm's `Annotate` there acts on the editor's file, and this app has none.
- Inline editing of the annotated text.

## Decisions

1. **Data shape.** `Annotation = { lines: { hash, text }[], commits: Record<hash, { author, time, summary }> }`. Porcelain output prints each commit's headers once, so the commit fields are stored once per commit and not once per line. The uncommitted hash is git's 40 zeros.
2. **Ops.**

   | Op | git |
   |---|---|
   | `annotateFile { path, hash? }` | `git blame --porcelain [<hash>] -- <path>` |
   | core `commitDetails { hash }` | reused for the hover tooltip, cached per hash in the tab |

   The pure parser `parseBlame(out)` is exported from `server.js`. It reads each `<hash> <orig> <final> [<count>]` header, the `author`, `author-time` and `summary` lines, and the tab-prefixed text line.
3. **Age colour.** Rank the distinct commits by `time`, newest first. A line gets `data-age = floor(5 * rank / n)`. CSS tints the gutter with `--accent` at 5 decreasing alphas. The colour rule lives in CSS, the rank in one pure function, `ageBuckets(annotation)`, which is unit-tested.
4. **Tab.** `app.addTab('git', { id, title, closable: true, render })`, then `app.showTab('git', id)`. `id` is `annotate:<path>` or `annotate:<path>@<hash>`. The tab is created when it opens, and if its panel is still connected the feature only calls `showTab`. All repo text goes through `app.esc`. Handlers go through `app.run`.
5. **Gutter click.** If `app.state.commits` holds the hash, call `app.showTab('git', 'log')` and `app.selectCommit(hash)`. Otherwise fail with `commit <short> is not in the log`.
6. **Menu contributions.**

   | Menu | Items | Position |
   |---|---|---|
   | `change` | `Annotate`, `'-'` | `{ anchor: 'before', relativeTo: 'Refresh' }` |
   | `changesBrowser` | `Annotate` | last |

   WebStorm's label for both is `Annotate` (`Annotate` in Git.MainMenu, `Vcs.Log.AnnotateRevisionAction` in the file-history menu). Features load in name order, so `annotate` items come before those of `compare-*`, `file-history` and `repo-at-revision` in the same slot.
7. **Refresh.** `app.onRefresh` re-renders connected working-tree Annotate panels only.

## Risks / Trade-offs

- [Large files render one DOM row per line] → Acceptable for a personal tool. Add a `shortcut:` comment naming virtualization as the upgrade.
- [Blame on a binary file prints unreadable text] → git's own output, shown as text. The menu does not check for binaries.
- [The working-tree annotation goes stale between refreshes] → onRefresh reloads it, the same as the Changes tree.

## Open Questions

- WebStorm's exact age palette is not extracted. This design uses 5 `--accent` tints.
- WebStorm puts `Annotate` in the file-history menu, not in the commit-details changes browser. The proposal asks for the changes browser, and that also covers the file-history tab, because that tab reuses the same menu (see file-history Open Questions for the core hook it needs).
