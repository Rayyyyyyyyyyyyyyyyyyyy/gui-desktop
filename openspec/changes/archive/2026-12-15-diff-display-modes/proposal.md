## Why

WebStorm's diff highlights changed words, ignores whitespace on request, switches side-by-side or unified, and collapses unchanged fragments.

## What Changes

- Word-level highlighting inside changed line pairs.
- Viewer toolbar with WebStorm's labels: Side-by-side viewer / Unified viewer, Do not ignore / Trim whitespaces / Ignore whitespaces, Highlight words / Highlight lines, Collapse Unchanged Fragments. The settings are global, shared by every repo as in WebStorm, through `app.settings` from `core-hooks`.
- F7/⇧F7 keep working across collapsed fragments.

## Capabilities

### New Capabilities
- `diff-display-modes`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/diff-display-modes/**`, plus `public/diff.js` and a new pure module `public/diffmodel.js` (no DOM, unit-testable in node like `public/graph.js`). Depends on: `feature-modules`, `core-hooks`.
