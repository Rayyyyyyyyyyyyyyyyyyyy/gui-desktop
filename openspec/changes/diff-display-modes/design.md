## Context

`public/diff.js` renders `{ hunks, binary }` side by side with `renderDiff(el, diff, { checked? })` and owns the diff pane (`renderDiffPane`, `jumpHunk`). F7/⇧F7 are core global bindings that call `jumpHunk`, which scrolls to the next `tr.hunk`. Hunk checkbox listeners live in `public/changes.js`. The server listens on a random port, so the page's `localStorage` origin changes on every launch and cannot hold settings. `test/app.e2e.js` runs core with no features (`featuresDir` is a fixture), so core must work when this feature is absent.

## Goals / Non-Goals

**Goals:**
- The four WebStorm view settings with WebStorm's labels, applied to local and changes-browser diffs.
- Settings that survive a restart.
- Hunk identity, hunk checkboxes and the commit op stay unchanged.

**Non-Goals:**
- `Ignore whitespaces and empty lines`, `Highlight split changes`, `Highlight symbols`, `Do not highlight`, and the context-lines setting.
- Expanding fragments of changes-browser diffs (no file text is available for them).
- A global (all-repos) settings store.

## Decisions

1. **Data shape.** `DiffView = { viewer: 'side-by-side' | 'unified', whitespace: 'none' | 'trim' | 'all', highlight: 'words' | 'lines', collapse: boolean }`, default `{ 'side-by-side', 'none', 'words', true }`. A hunk parses to `Row[]`: `{ kind: 'ctx' | 'del' | 'add', old?: number, new?: number, text, idx }`, where `idx` is the line's index in the hunk body (`diff-line-selection` reuses it). Side-by-side pairs a run of `del` rows with the following run of `add` rows (today's rule). A fragment is `{ before: hunkIndex | hunks.length, newStart, count }`. A paint range is `{ start, end, cls }`; `paint(text, ranges)` escapes the text and wraps overlapping ranges by splitting at every boundary, so `diff-syntax` can add token ranges later.
2. **Pure logic in a new `public/diffmodel.js`**: `rows(hunk)`, `pairs(rows)`, `wordRanges(a, b, whitespace)`, `sameIgnoring(a, b, whitespace)`, `fragments(hunks, totalLines | null)`, `paint(text, ranges)`. No DOM, imported by `diff.js` and by node tests. Alternative: put them in `features/diff-display-modes/ui/`. Rejected: core would import a feature file, and core e2e runs without features, so the import would 404 and break the page. Alternative: keep them inside `diff.js`. Rejected: `diff.js` imports `core.js`, which touches the DOM at load, so node cannot test it.
3. **Word diff** is an LCS over tokens `/\w+|\s+|[^\w\s]/g`. With `trim` or `all`, whitespace tokens never get the mark. `shortcut:` when tokensA × tokensB > 250 000, mark whole lines; upgrade to Myers' diff if long minified lines matter.
4. **Whitespace is display-only.** A pair equal under `sameIgnoring` renders with class `ws-same` (no colour). git is not re-run with `-w`, because a different diff would have different hunk texts and break the selection model (`state.sel` keys are hunk texts).
5. **Core default, feature replaces** (the `app.push` pattern from `docs/features.md`). `diff.js` adds three `app` members:
   - `app.diffView`: the current `DiffView`, read-only for features.
   - `app.setDiffView(partial)`: merges, re-renders the pane. The toolbar calls it through `app`.
   - `app.diffText(path) → Promise<string | null>`: new-side text of a local file; the core default resolves `null`.

   The feature's `client.js` wraps `app.setDiffView` to also call `app.api('diffDisplaySet', { settings: partial })`, replaces `app.diffText` with `app.api('diffDisplayText', { path })`, and loads saved settings in its first `app.onRefresh` hook (install itself makes no call, so `test/menu.test.js`'s stub `app` passes). Without the feature, core shows the toolbar with defaults, fold rows with counts, and nothing persists.
6. **Ops** (`features/diff-display-modes/server.js`; the settings file is `path.resolve(ctx.cwd, <git rev-parse --git-common-dir>, 'gui-desktop.json')`, shared by linked worktrees):

   | Op | Body | Does |
   |---|---|---|
   | `diffDisplayGet` | — | `git rev-parse --git-common-dir`; read the file; return `diffDisplay` merged over the defaults. Missing file → defaults. Bad JSON → fail `gui-desktop.json is not valid JSON` |
   | `diffDisplaySet` | `{ settings }` | Validate every key and value against `DiffView`, else fail `invalid diff setting: <name>`. Read, set `diffDisplay`, write to `gui-desktop.json.tmp`, `rename` over the file. No `await` between the read and the write, so two ops in one process cannot interleave |
   | `diffDisplayText` | `{ path }` | `ctx.relPath(path)`; `realpath(cwd/path)` must stay under `realpath(cwd)` and be a regular file, else `{ text: null }`; else `{ text }` (utf8). No git call |

7. **UI contribution points.** A toolbar row `#diffToolbar` that `diff.js` renders between `#diffTitle` and `#diffBody`, hidden when `state.current` is null. Its dropdowns are core `button`s that open `openMenu` lists, as WebStorm's diff toolbar does, so core needs no new CSS. The `.word`, `.ws-same`, `.fold` and pressed-toggle rules live in the feature's `style.css`. Fold rows are `tr.fold[data-fragment]`, never `tr.hunk`, so `jumpHunk` skips them unchanged. Selecting a file fetches `app.diffText(path)` once (only for `source: 'local'` with more than zero hunks) and caches it on `state.current` until the next refresh.

## Risks / Trade-offs

- [Another feature (`branch-favorites-tracking`) also writes `gui-desktop.json`] → each op owns one top-level key and does read-modify-write with synchronous fs calls in the one server process. Bad JSON aborts instead of overwriting.
- [Fragment counts come from hunk headers. The trailing fragment needs the file length, which is known only for local diffs.] → changes-browser diffs show no trailing fold row.
- [The default changes core's look: word marks and fold rows appear without the feature] → that is the intended WebStorm default. Core e2e selectors use `tr.hunk` and checkbox labels, which are unchanged.
- [Without the feature, word marks and fold rows have no styling] → core stays functional, which is all core e2e checks; the feature always ships with the app.
- [Settings are per repository, while WebStorm's are global] → accepted until core has an app-level settings store.

## Open Questions

- `docs/features.md` has no API to persist settings or to add controls to the diff pane. This design adds `app.diffView`, `app.setDiffView` and `app.diffText` in `diff.js` (the file this change owns). They are not documented in `docs/features.md`, because two unordered wave-1 changes editing that file would conflict. Should they be documented when the diff changes have landed?
- Fold-row text: WebStorm draws a fold marker (`DiffBundle`: "marker: collapsed unchanged lines") and does not state a visible string. `<n> unchanged lines` is this design's choice. Check it against the installed app.
- Should the settings be global, like WebStorm's? That needs a core store in the Electron user-data dir.
