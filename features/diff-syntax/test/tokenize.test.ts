import test from 'node:test';
import assert from 'node:assert/strict';
import { tokenize } from '../ui/tokenize.ts';

// [text, cls] of each token of one line.
const toks = (path: string, text: string) => tokenize(path, [text])[0].map((r) => [text.slice(r.start, r.end), r.cls]);
const has = (path: string, text: string, expected: string[][]) => {
  const got = toks(path, text);
  for (const t of expected) assert.ok(got.some(([s, c]) => s === t[0] && c === t[1]), `${path}: ${t} not in ${JSON.stringify(got)}`);
};

test('one fixture line per grammar', () => {
  has('app.js', "const s = 'hi'; // greet", [['const', 'tk-keyword'], ["'hi'", 'tk-string'], ['// greet', 'tk-comment'], ['=', 'tk-op']]);
  has('a.ts', 'let n: Foo = `x${1}` + 0x1F; /* c */', [['let', 'tk-keyword'], ['Foo', 'tk-type'], ['`x${1}`', 'tk-string'], ['0x1F', 'tk-number'], ['/* c */', 'tk-comment']]);
  has('p.json', '{"a": 1.5, "b": true, "c": null}', [['"a"', 'tk-string'], ['1.5', 'tk-number'], ['true', 'tk-keyword'], ['null', 'tk-keyword']]);
  has('s.css', "a { margin-top: 10px; content: 'x'; } /* c */", [['margin-top', 'tk-attr'], ['10px', 'tk-number'], ["'x'", 'tk-string'], ['/* c */', 'tk-comment']]);
  has('i.html', '<a href="/x">go</a> <!-- c -->', [['a', 'tk-tag'], ['href', 'tk-attr'], ['"/x"', 'tk-string'], ['<!-- c -->', 'tk-comment']]);
  has('r.md', '# Title', [['# Title', 'tk-heading']]);
  has('r.md', 'run `npm test` now', [['`npm test`', 'tk-string']]);
  has('r.md', '```js', [['```js', 'tk-keyword']]);
  has('run.py', 'def f(x = 1):  # one', [['def', 'tk-keyword'], ['1', 'tk-number'], ['# one', 'tk-comment']]);
  has('m.go', 'func main() { s := "a" // c', [['func', 'tk-keyword'], ['"a"', 'tk-string'], ['// c', 'tk-comment']]);
  has('M.java', 'public int x = 42; /* c */', [['public', 'tk-keyword'], ['int', 'tk-keyword'], ['42', 'tk-number'], ['/* c */', 'tk-comment']]);
  has('m.kt', 'val s = "k" // c', [['val', 'tk-keyword'], ['"k"', 'tk-string'], ['// c', 'tk-comment']]);
  has('b.sh', 'if [ -n "$HOME" ]; then echo ${X} $Y; fi # done', [['if', 'tk-keyword'], ['"$HOME"', 'tk-string'], ['${X}', 'tk-attr'], ['$Y', 'tk-attr'], ['then', 'tk-keyword'], ['fi', 'tk-keyword'], ['# done', 'tk-comment']]);
  assert.deepEqual(toks('b.sh', 'echo "$HOME" # done'), [['"$HOME"', 'tk-string'], ['# done', 'tk-comment']]);
});

test('keywords match whole words only', () => {
  assert.deepEqual(toks('a.js', 'constant iffy'), []);
});

test('extension: case ignored; unknown or none gives empty ranges', () => {
  assert.deepEqual(toks('README.MD', '# Title'), [['# Title', 'tk-heading']]);
  assert.deepEqual(tokenize('notes.txt', ['const x = 1', '']), [[], []]);
  assert.deepEqual(tokenize('a.js/Makefile', ['const x = 1']), [[]]);
});

test('multi-line tokens carry over within a block', () => {
  assert.deepEqual(tokenize('a.js', ['/* start', 'middle', 'end */ x']).map((rs) => rs.map((r) => r.cls)), [['tk-comment'], ['tk-comment'], ['tk-comment']]);
  assert.deepEqual(tokenize('a.js', ['x = `a', 'b\\`', 'c` + 1']).map((rs) => rs.map((r) => r.cls)), [['tk-op', 'tk-string'], ['tk-string'], ['tk-string', 'tk-op', 'tk-number']]);
  assert.deepEqual(tokenize('a.py', ['s = """doc', 'more', 'end""" # c']).map((rs) => rs.map((r) => r.cls)), [['tk-op', 'tk-string'], ['tk-string'], ['tk-string', 'tk-comment']]);
  assert.deepEqual(tokenize('i.html', ['<!-- a', '-->']).map((rs) => rs.map((r) => r.cls)), [['tk-comment'], ['tk-comment']]);
});

test('a line over 2000 characters gets no ranges, the others still do', () => {
  const [long, next] = tokenize('bundle.js', ['const x = 1;'.padEnd(2001, ' '), 'const y = 2;']);
  assert.deepEqual(long, []);
  assert.equal(next[0].cls, 'tk-keyword');
});

test('5000 JS lines tokenize in under 200 ms', () => {
  const src = ["import { a } from './a.ts';", 'export async function f(x, y = 10) {', "  const s = `v ${x}` + 'q'; // note", '  /* block */ return a(s, 0x1f, 3.5e2);', '}'];
  const lines = Array.from({ length: 5000 }, (_, i) => src[i % src.length]);
  const t = performance.now();
  tokenize('a.js', lines);
  const ms = performance.now() - t;
  assert.ok(ms < 200, `${ms} ms`);
});
