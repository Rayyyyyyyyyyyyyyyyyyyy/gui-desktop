## Context

After `diff-display-modes`, `public/diff.js` renders every line's text through `paint(text, ranges)` from `public/diffmodel.js`. `paint` escapes the text and nests overlapping `{ start, end, cls }` ranges, which so far are only word-change marks. `docs/features.md` lets `client.js` import its own `./ui/*.js` modules, and `test/menu.test.js` imports every `client.js` in node, so the tokenizer must be pure. The core e2e runs without features.

## Goals / Non-Goals

**Goals:**
- Readable colouring for the ten languages in the proposal, with no dependency, fast enough for a 1000-line diff.

**Non-Goals:**
- Full parsing: regex literals in JS, nested template expressions, heredocs in Shell, embedded `<script>`/`<style>` grammars in HTML, and code inside Markdown fences.
- Semantic colours (function names, local versus field).
- Colouring the editor-less file views of other changes.

## Decisions

1. **Data shape.** A grammar is `{ rules: [{ re: RegExp /y, cls, push?, pop? }], states }`: an ordered table of sticky regexes per state. `push` and `pop` switch states for multi-line tokens (`block-comment`, `template`, `triple-dq`, `triple-sq`, `html-comment`). `tokenize(path, lines) → Range[][]` (a `Range` is `{ start, end, cls }`) runs one block of consecutive lines from the plain state. Classes are `tk-keyword`, `tk-string`, `tk-number`, `tk-comment`, `tk-type`, `tk-attr`, `tk-tag`, `tk-heading`, `tk-op`. A table per language replaces per-language branching (Model the Domain). `shortcut:` a line over 2000 characters returns no ranges; raise the cap if minified files matter.
2. **Where it lives.** `features/diff-syntax/ui/tokenize.js` (the grammars and `tokenize`) and `features/diff-syntax/client.js`, whose `install(app)` assigns `app.tokenize = tokenize`. Alternative: a new core module. Rejected: core would carry the whole tokenizer, and the proposal limits core edits to `diff.js`.
3. **Core default, feature replaces.** `diff.js` adds `app.tokenize = null`. When it is a function, `diff.js` calls it once per block: the old side (context + removed lines) and the new side (context + added lines) of each hunk, and each expanded fragment. It passes the result into `paint` beside the word ranges. With `null`, nothing changes.
4. **Ops.** None. The tokenizer runs in the page on text the diff already holds.
5. **UI contribution points.** None beyond the hook. Colours live in `features/diff-syntax/style.css` as `.tk-*` rules that set only `color`, so the cell background (removed/added) and the `.word` mark background from `diff-display-modes` stay visible.

## Risks / Trade-offs

- [A hunk that starts inside a block comment or a template string is coloured as code] → each block starts in the plain state, because the diff does not hold the earlier lines. Expanding the fragment above fixes the expanded part only. WebStorm colours from the whole file.
- [Regex tokenizers misread edge cases (`/` as division versus regex in JS)] → JS regex literals are not recognised at all, which avoids colouring half a line as a string.
- [Speed on big diffs] → sticky regexes and one pass per line. The unit test tokenizes a 5000-line JS file and asserts it finishes in under 200 ms on the dev machine.

## Open Questions

- The colours come from the Material Theme "Darker" palette that `docs/spec.md` names. WebStorm's own Material Darker scheme may map some token kinds differently (for example, comment `#545454` versus `#616161`). Check them against the installed theme.
- `app.tokenize` is a new `app` member owned by `diff.js`. Should it be documented in `docs/features.md`? The proposal does not list that file.
