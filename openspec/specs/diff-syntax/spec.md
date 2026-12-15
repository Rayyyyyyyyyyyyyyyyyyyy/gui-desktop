# diff-syntax Specification

## Purpose
TBD - created by archiving change diff-syntax. Update Purpose after archive.
## Requirements
### Requirement: Language by file extension
The diff viewer SHALL pick the grammar from the file extension: `js`, `mjs`, `cjs`, `jsx`, `ts`, `tsx`, `mts`, `cts` → JS/TS; `json` → JSON; `css` → CSS; `html`, `htm` → HTML; `md`, `markdown` → Markdown; `py` → Python; `go` → Go; `java` → Java; `kt`, `kts` → Kotlin; `sh`, `bash`, `zsh` → Shell. Matching SHALL ignore case. Any other file SHALL render with no token colours.

#### Scenario: Unknown extension
- **WHEN** the user selects a changed `notes.txt`
- **THEN** no element in the diff carries a token class

#### Scenario: Upper-case extension
- **WHEN** the user selects a changed `README.MD`
- **THEN** its `# Title` line is coloured as a heading

### Requirement: Token colours
Tokens SHALL be coloured with the Material Darker palette: keyword `#C792EA`, string `#C3E88D`, number `#F78C6C`, comment `#616161`, type and attribute `#FFCB6B`, tag `#F07178`, heading `#82AAFF`, operator and punctuation `#89DDFF`. Other text keeps the theme text colour `#B0BEC5`. The removed/added line backgrounds and the word-change marks of `diff-display-modes` SHALL stay visible under token colours.

#### Scenario: JS keyword, string and comment
- **WHEN** `app.js` gains the line `const s = 'hi'; // greet`
- **THEN** `const` is rendered `rgb(199, 146, 234)`, `'hi'` is `rgb(195, 232, 141)`, `// greet` is `rgb(97, 97, 97)`, and the cell keeps the added-line background

#### Scenario: Word mark over a token
- **WHEN** `const total = 1;` changed to `const total = 2;` with `Highlight words` on
- **THEN** `2` has both the number colour and the word-change mark

### Requirement: Grammars
Each grammar SHALL recognise at least the following. JS/TS: keywords, strings in `'`, `"` and `` ` ``, numbers, `//` and `/* */` comments. JSON: strings, numbers, `true`/`false`/`null`. CSS: `/* */` comments, property names, strings, numbers with units. HTML: tags, attribute names, attribute values, `<!-- -->` comments. Markdown: `#` headings, inline code, fenced-code delimiters. Python: keywords, strings including `"""`/`'''`, `#` comments, numbers. Go, Java and Kotlin: keywords, strings, numbers, `//` and `/* */` comments. Shell: keywords (`if`, `then`, `fi`, `for`, `do`, `done`, `case`, `esac`, `function`), strings, `$VAR`/`${VAR}`, `#` comments.

#### Scenario: Python comment
- **WHEN** `run.py` gains `x = 1  # one`
- **THEN** `# one` is coloured as a comment and `1` as a number

#### Scenario: HTML tag and attribute
- **WHEN** `index.html` gains `<a href="/x">go</a>`
- **THEN** `a` is coloured as a tag, `href` as an attribute and `"/x"` as a string

#### Scenario: Shell variable
- **WHEN** `build.sh` gains `echo "$HOME" # done`
- **THEN** `echo` keeps the text colour, `"$HOME"` is coloured as a string and `# done` as a comment

### Requirement: Multi-line tokens within a block
Block comments, template strings, Python triple-quoted strings and HTML comments SHALL carry over from line to line within one side of one hunk, and within one expanded fragment. Each hunk side and each fragment SHALL start in the plain state.

#### Scenario: Block comment across lines
- **WHEN** a hunk adds `/* start`, `middle`, `end */` in `a.js`
- **THEN** all three added lines are coloured as comments

### Requirement: Coverage and limits
Colouring SHALL apply to local and changes-browser diffs, in the side-by-side and unified viewers, and to expanded fragments. A line longer than 2000 characters SHALL render without token colours. Without this feature installed, the core viewer SHALL render with no token colours and no error.

#### Scenario: Changes-browser diff in unified viewer
- **WHEN** the user opens a commit's `app.js` diff in `Unified viewer`
- **THEN** the keywords of its context, removed and added lines are coloured

#### Scenario: Very long line
- **WHEN** a minified `bundle.js` line of 5000 characters changed
- **THEN** that line renders with no token classes, and the other lines of the diff are coloured

