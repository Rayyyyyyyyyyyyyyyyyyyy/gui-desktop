## Context

`conflict-list` resolves a conflict only by taking a whole side. WebStorm's merge tool resolves it chunk by chunk. This change adds that tool as `features/merge-viewer/` and plugs it into `conflict-list`'s Merge… buttons through the `mergeTool` hook that `conflict-list` exports.

## Goals / Non-Goals

**Goals:**
- A 3-way viewer for text conflicts with », ×, Apply All Non-Conflicting Changes, Apply and Cancel.

**Non-Goals:**
- Binary, symlink and modify/delete conflicts. They stay on Accept Yours / Accept Theirs.
- Word-level highlighting, Resolve Simple Conflicts (magic resolve), external merge tools.
- Syntax highlighting (that is `diff-syntax`).

## Decisions

1. **Data shape.**
   - Server: `Versions = { base, yours, theirs: string, yoursHunks, theirsHunks: [baseStart, baseCount, sideStart, sideCount][] }`.
   - Client, pure in `ui/chunks.js`: `Chunk = { baseStart, baseEnd, yours?: string[], theirs?: string[], conflict: bool }`, built by sweeping both hunk lists in base order and merging overlapping or touching ranges. The view model is `Segment[]`, where `Segment = { text: string } | { chunk: number, text: string, yours: 'pending' | 'applied' | 'ignored', theirs: … }`. The result is `segments.map((s) => s.text).join('')`.
   - Per-segment text is what keeps typing safe. » and × rewrite one chunk segment and never touch the others. Alternative: one textarea plus line offsets. Rejected because a keystroke would shift every later chunk's offsets.

2. **Ops** (`features/merge-viewer/server.js`):

   | op | body | git / fs |
   |---|---|---|
   | `mergeVersions` | `{ path }` | `ls-files -u -z -- <path>` (stages, modes, blob ids; swap 2/3 during a rebase); `cat-file blob <id>` per stage; empty base: `hash-object -w -t blob --stdin` with empty input; `diff -U0 --no-color --no-ext-diff <baseBlob> <sideBlob>` per side, parsing only the `@@ -a,b +c,d @@` headers |
   | `mergeSave` | `{ path, text }` | `ctx.relPath`, `text` must be a string; `ls-files -u -- <path>` must be non-empty; `fs.writeFile(join(cwd, path), text)`; `add -- <path>` |

   A mode other than `100644`/`100755` fails `cannot merge: <path> is not a regular file`, so `mergeSave` never writes through a symlink. Binary is a NUL byte in any version.

3. **UI contribution points.**
   - `install(app)` imports `mergeTool` from `../conflict-list/ui/merge-tool.js` and sets `mergeTool.open = (path) => openViewer(app, path)`. That alone enables Merge… in `conflict-list`'s dialog and Changes menu. This feature contributes no menu items.
   - The viewer is a feature-owned full-window modal (`.modal` plus `.merge-*` classes): three columns that scroll together, a toolbar with `Apply All Non-Conflicting Changes` and the status line, and buttons `Cancel` / `Apply` (`button.primary`). Confirms use `app.dialog`. Errors go through `app.run`.
   - Colours: conflict `--removed`, one-sided change `--modified` (`--added` for pure insertions), from `public/style.css`.

4. **Arrows point at the result**, as in WebStorm: » in the left pane, « in the right pane.

5. **Result starts as base.** Matches WebStorm with "Automatically apply non-conflicting changes" off, its default. The user gets one click to apply them all.

## Risks / Trade-offs

- [Large files render slowly as one DOM row per line] → acceptable for a personal tool. `shortcut:` comment with a 5000-line cap message if it bites.
- [CRLF files would be rewritten with LF if lines are split on `\n` only] → split with `/(?<=\n)/` so each line keeps its own ending, and join without adding any.
- [`git diff` between blobs honours `diff.algorithm` config] → pass `--diff-algorithm=myers` so the chunks are stable across machines.

## Open Questions

- WebStorm titles the side panes `Your version, branch <name>` and `Changes from branch <name>`. This design uses `Your version` and `Their version`, since getting the branch name needs `MERGE_MSG` parsing for each operation type. Is the exact title wanted?
- The hook is defined by `conflict-list`, not by core. If `docs/features.md` later gains a cross-feature registry, migrate both features to it in one change.
