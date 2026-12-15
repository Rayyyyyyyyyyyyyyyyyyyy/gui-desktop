## Context

Core's commit model (`docs/spec.md`) keeps `state.sel: Map<path, { on, excluded: Set<hunkText> }>`. `public/changes.js` owns every write to it: the Changes tree checkboxes, the hunk checkbox `change` listener on `#diffBody`, `showLocalDiff`'s pruning, the refresh hook, and `app.commitOnly`. `public/diff.js` renders hunk checkboxes through `renderDiff(el, diff, { checked })`. The server's `commit` op resets the index, `git add`s whole files and `git apply --cached`s the chosen hunks of partial files. `diff-display-modes` has already added `public/diffmodel.js` with `rows(hunk)`, whose `idx` numbers the hunk's body lines.

## Goals / Non-Goals

**Goals:**
- Include or exclude single `+`/`-` lines, in both viewers, with IntelliJ's three-state hunk and file checkboxes.
- A pure, unit-tested line patch builder, and server-side validation of every line index.
- `state.sel` stays backward compatible for features that read it.

**Non-Goals:**
- ⇧-click line ranges, and selecting lines by dragging over the gutter.
- Line selection for files of kind `A`, `D`, `?`, for conflicted files, and in changes-browser diffs.
- Line-level Rollback (Rollback stays file-level).

## Decisions

1. **Data shape.** `state.sel` entries become `{ on, excluded: Set<hunkText>, lines: Map<hunkText, Set<idx>> }`. `excluded` keeps its meaning (whole hunks left out), so readers that know only `excluded` stay correct for whole hunks. `lines` holds the excluded line indexes of hunks that are partly included. Invariant: a hunk is in at most one of the two, a `lines` set is never empty, and it never covers every changed line (that hunk moves to `excluded`). Alternative: replace `excluded` with `Map<hunk, Set<idx>>`. Rejected because `excluded.has(h)` would start meaning "partly excluded" for existing readers.
2. **Pure helpers in `public/diffmodel.js`**, the only code that writes the two fields: `changedIdx(hunk) → idx[]`, `setLine(s, hunk, idx, on)`, `setHunk(s, hunk, on)`, `resetFile(s, on)`, `prune(s, hunks)`, `hunkState(s, hunk) → 'on' | 'off' | 'partial'`, and `commitHunks(s, hunks) → null | (string | { hunk, lines })[]`, where null means the whole file. `changes.js` replaces each `Object.assign(s, { on, excluded: new Set() })` with `resetFile`, so `lines` can never go stale.
3. **Wire format.** `files: [{ path, hunks?: (string | { hunk: string, lines: number[] })[] }]`. A string hunk is sent whole, as today. `lines` lists the included indexes.
4. **Patch builder in `git.js`.** `selectLines(hunk, include: Set<idx>) → hunk`: an included line stays as it is. An excluded `-` becomes a context line (` ` + text). An excluded `+` is dropped together with the `\ No newline at end of file` line that follows it. An excluded `-` that is the old last line with no newline, followed by included `+` lines, stays `-` and is re-added as `+`, because context cannot gain a newline. The header keeps the old start and count and recomputes the new count. The commit op builds `buildPatch(header, hunks.map(...))` in the diff's hunk order. `git apply` locates hunks by the old side, so shifted new starts are harmless (the existing hunk-subset test already relies on this).
5. **Ops.** No new op. The core `commit` op (`server.js`) changes as follows:

   | Step | git |
   |---|---|
   | validate `{ hunk, lines }` | each `lines[i]` an integer in `changedIdx(hunk)`, else fail `invalid line selection: <path>` |
   | stale check | `git diff --no-color --no-ext-diff --no-renames … HEAD -- <path>` (`worktreeDiff`): each hunk text must be present, else `<path>: file changed, refresh` |
   | stage | `git apply --cached -` with input `buildPatch(header, chosen)`, after the existing `git reset -q` |

6. **UI contribution points.** `renderDiff(el, diff, { checked, lineChecked })`: `checked(hunk)` may now return `'partial'`, which sets `indeterminate`. The new `lineChecked(hunk, idx) → bool` adds a checkbox with `data-line="<idx>"` in the line-number cell of every `del`/`add` row. `renderDiffPane` passes both for kind `M` local diffs. The `#diffBody` `change` listener in `changes.js` routes `[data-line]` to `setLine` and hunk boxes to `setHunk`. `docs/features.md` gets the new `state.sel` shape and the `lineChecked` option.

## Risks / Trade-offs

- [An excluded `-` line that carries `\ No newline at end of file`, kept as context while later `+` lines are included, is a patch git applies by gluing the next added line onto it (measured: `b` + `c` became `bc`)] → `selectLines` re-adds that line with a newline instead. A patch git does reject (for example under `apply.whitespace=error`) surfaces git's error and commits nothing. Unit and API tests pin the no-newline cases.
- [`diff-display-modes`' whitespace modes render some pairs uncoloured] → their checkboxes stay, because they are still changes.
- [Hunk text is the selection key, as before] → any edit inside a hunk drops that hunk's line choices on refresh. This is the same rule core already applies to hunks.

## Open Questions

- `public/core.js` has a comment describing `state.sel`'s old shape. The proposal does not list `core.js`, so it stays stale unless the user allows a one-line comment edit there.
- `conflict-list` changes the commit op for in-progress merges. Should line selection be refused for every file while a merge is in progress? This design leaves that to `conflict-list`'s rule.
