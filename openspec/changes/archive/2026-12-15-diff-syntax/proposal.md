## Why

WebStorm's diff is syntax-coloured.

## What Changes

- A small built-in tokenizer (no dependency) for JS/TS, JSON, CSS, HTML, MD, Python, Go, Java, Kotlin, Shell. Colours from Material Darker.
- The tokenizer lives in the feature (`features/diff-syntax/ui/tokenize.js`). `public/diff.js` gets one hook, `app.tokenize`, so core works without the feature.

## Capabilities

### New Capabilities
- `diff-syntax`: the behavior listed under What Changes.

## Impact

Built as a feature folder per `docs/features.md` (from change `feature-modules`). Edits `features/diff-syntax/**`, plus `public/diff.js`. Depends on: `diff-chunk-revert`, `core-hooks`.
