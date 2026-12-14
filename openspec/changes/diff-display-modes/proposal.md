## Why

WebStorm's diff highlights changed words, ignores whitespace on request, switches side-by-side or unified, and collapses unchanged fragments.

## What Changes

- Word-level highlighting inside changed line pairs.
- Viewer toolbar: Side-by-side / Unified, Ignore whitespace (none / trim / all), Highlight words, Collapse unchanged. The settings persist.
- F7/⇧F7 keep working across collapsed fragments.

## Capabilities

### New Capabilities
- `diff-display-modes`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/diff-display-modes/**`, plus `public/diff.js`. Depends on: `feature-modules` only.
