## 1. Tokenizer

- [x] 1.1 `features/diff-syntax/ui/tokenize.js`: the extension map, one rule table per grammar, and `tokenize(path, lines)` with multi-line states and the 2000-character `shortcut:`
- [x] 1.2 `features/diff-syntax/test/tokenize.test.js`: one fixture line per grammar asserting its token classes (all ten); upper-case extension; unknown extension returns empty ranges; a block comment across three lines; a Python `"""` string across lines; a 2001-character line returns no ranges; 5000 JS lines tokenize in under 200 ms
- [x] 1.3 `npm test` passes; commit

## 2. Viewer hook

- [x] 2.1 `public/diff.js`: `app.tokenize = null`; call it per block (hunk old side, hunk new side, expanded fragment) and merge its ranges with the word ranges in `paint`
- [x] 2.2 `npm test` and `npm run e2e` pass (core e2e: no `.tk-*` without the feature); commit

## 3. Feature client

- [x] 3.1 `features/diff-syntax/client.js`: `install(app)` assigns `app.tokenize`, with no other work at install
- [x] 3.2 `features/diff-syntax/style.css`: `.tk-*` colours from the token-colour requirement (`color` only)
- [x] 3.3 Commit

## 4. Verification

- [x] 4.1 API tests: this change adds no op. The unit tests of 1.2 cover the tokenizer, and `test/menu.test.js` checks that `install` runs in node
- [x] 4.2 e2e `features/diff-syntax/test/syntax.e2e.js`: a repo where `app.js` gains `const s = 'hi'; // greet` and `total = 1` → `2`. Assert the computed colours of `const`, `'hi'` and `// greet`, the added-line background on that cell, and that `2` has both `tk-number` and the word mark; then open a commit's `app.js` diff in `Unified viewer` and assert a coloured keyword. Screenshots (≤2): side-by-side JS diff, unified commit diff
- [x] 4.3 `python3 -I tools/parity.py` runs and the done count does not drop (this change has no ledger action)
- [x] 4.4 `npm test` and `npm run e2e` pass; commit
