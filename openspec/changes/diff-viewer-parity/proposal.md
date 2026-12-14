## Why

WebStorm's diff viewer highlights word-level changes, can ignore whitespace, switch side-by-side or unified, collapse unchanged fragments, select single lines for commit, and revert chunks with » arrows. Ours does none of these.

## What Changes

- Word-level (inline) highlighting inside changed line pairs.
- Viewer toolbar: Side-by-side / Unified, Ignore whitespace (none / trim / all), Highlight words on/off, Collapse unchanged fragments. Settings persist in localStorage.
- Line-level selection checkboxes for partial commit: the selection model extends from hunks to lines. The commit op gets a line-level patch builder, a core edit to `git.js` with unit tests.
- Revert chunk (») in local diffs: reverse-apply one hunk to the working tree after a confirm.
- Basic syntax colouring for common languages (JS/TS, JSON, CSS, HTML, MD, Python, Go, Java, Kotlin, Shell) with a small built-in tokenizer. No new dependency.
- F7/⇧F7 keep working across collapsed fragments.

## Capabilities

### New Capabilities
- `diff-viewer`: rendering modes, word diff, whitespace modes, line-level selection, chunk revert, syntax colouring.

## Impact

Edits `public/diff.js` and `public/changes.js` (selection model), `git.js` (line patch builder) and `server.js` commit (lines). It does not touch other core modules.
