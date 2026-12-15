// Pure diff model shared by the diff viewer and node tests: hunk rows, pairing, word diff, fragments, painting. No imports, no DOM.

// The diff toolbar dropdowns: [value, WebStorm label] in menu order.
/** The diff viewer's display settings (`app.diffView`). */
export interface DiffView { viewer: 'side-by-side' | 'unified'; whitespace: 'none' | 'trim' | 'all'; highlight: 'words' | 'lines'; collapse: boolean }
/** A painted span of a line: syntax colours from `app.tokenize`, or 'word' marks. */
export interface TextRange { start: number; end: number; cls: string }
/** One line of a hunk. `idx` is its index in the hunk body (after the @@ line). */
export interface Row { kind: 'ctx' | 'del' | 'add'; old?: number; new?: number; text: string; idx: number }
/** A `state.sel` entry: the file's checkbox, hunks left out whole, and the left-out line indexes of partly included hunks. */
export interface FileSel { on: boolean; excluded: Set<string>; lines: Map<string, Set<number>> }
/** A commit op `hunks` item: a hunk text, or a hunk with the body indexes to include. */
export type HunkPick = string | { hunk: string; lines: number[] };
/** An unchanged stretch before hunk `before` (or after the last hunk), in new-file lines. */
export interface Fragment { before: number; oldStart: number; newStart: number; count: number }

export const VIEW_OPTIONS: { [K in 'viewer' | 'whitespace' | 'highlight']: [DiffView[K], string][] } = {
  viewer: [['side-by-side', 'Side-by-side viewer'], ['unified', 'Unified viewer']],
  whitespace: [['none', 'Do not ignore'], ['trim', 'Trim whitespaces'], ['all', 'Ignore whitespaces']],
  highlight: [['words', 'Highlight words'], ['lines', 'Highlight lines']],
};

const header = (hunk: string) => {
  const m = hunk.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))?/);
  const [o, oc, n, nc] = [m?.[1] ?? 0, m?.[2] ?? 1, m?.[3] ?? 0, m?.[4] ?? 1].map(Number);
  // An empty range names the line before it, so its first line is start + 1.
  return { oldStart: oc ? o : o + 1, oldCount: oc, newStart: nc ? n : n + 1, newCount: nc };
};

// Row[] of one hunk text: { kind: 'ctx' | 'del' | 'add', old?, new?, text, idx }, idx = the line's index in the hunk body.
export function rows(hunk: string) {
  const lines = hunk.replace(/\n$/, '').split('\n');
  let { oldStart: o, newStart: n } = header(hunk);
  const out: Row[] = [];
  lines.slice(1).forEach((l, idx) => {
    const text = l.slice(1);
    if (l[0] === '-') out.push({ kind: 'del', old: o++, text, idx });
    else if (l[0] === '+') out.push({ kind: 'add', new: n++, text, idx });
    else if (l[0] !== '\\') out.push({ kind: 'ctx', old: o++, new: n++, text, idx });
  });
  return out;
}

// The body indexes of the hunk's '+' and '-' lines: the line indexes a commit selection may name.
export const changedIdx = (hunk: string) => rows(hunk).filter((r) => r.kind !== 'ctx').map((r) => r.idx);

// Commit selection of one file (a state.sel entry): { on, excluded: Set<hunk>, lines: Map<hunk, Set<idx>> }.
// excluded = hunks left out whole; lines = the excluded line indexes of partly included hunks. Only these helpers write them.
// Invariant: a hunk is in at most one of the two; a lines set is never empty and never holds every changed line.
export const resetFile = (s: Partial<FileSel>, on: boolean): FileSel => Object.assign(s, { on, excluded: new Set(), lines: new Map() });

export function setHunk(s: FileSel, hunk: string, on: boolean) {
  s.lines.delete(hunk);
  if (on) s.excluded.delete(hunk); else s.excluded.add(hunk);
}

export function setLine(s: FileSel, hunk: string, idx: number, on: boolean) {
  const all = changedIdx(hunk), out = new Set(s.excluded.has(hunk) ? all : s.lines.get(hunk));
  if (on) out.delete(idx); else out.add(idx);
  s.lines.delete(hunk);
  if (all.every((i) => out.has(i))) s.excluded.add(hunk);
  else { s.excluded.delete(hunk); if (out.size) s.lines.set(hunk, out); }
}

// Drops choices for hunks no longer in the diff; a file with every hunk excluded becomes unchecked.
export function prune(s: FileSel, hunks: string[]) {
  for (const h of s.excluded) if (!hunks.includes(h)) s.excluded.delete(h);
  for (const h of s.lines.keys()) if (!hunks.includes(h)) s.lines.delete(h);
  if (hunks.length && hunks.every((h) => s.excluded.has(h))) resetFile(s, false);
}

export const hunkState = (s: FileSel, hunk: string) => (!s.on || s.excluded.has(hunk) ? 'off' : s.lines.has(hunk) ? 'partial' : 'on');

// The commit op's hunks for this file: null for the whole file, else hunk texts and { hunk, lines: included indexes }.
export function commitHunks(s: FileSel, hunks: string[]): HunkPick[] | null {
  if (hunks.every((h) => hunkState(s, h) === 'on')) return null;
  return hunks.filter((h) => hunkState(s, h) !== 'off')
    .map((h) => (s.lines.has(h) ? { hunk: h, lines: changedIdx(h).filter((i) => !s.lines.get(h)!.has(i)) } : h)); // has(h) checked
}

// Side-by-side lines [left, right]: a context row on both sides; a run of 'del' rows paired with the run of 'add' rows that follows it.
export function pairs(rs: Row[]) {
  const out: [Row | null, Row | null][] = [];
  let dels: Row[] = [], adds: Row[] = [];
  const flush = () => {
    for (let k = 0; k < Math.max(dels.length, adds.length); k++) out.push([dels[k] ?? null, adds[k] ?? null]);
    dels = []; adds = [];
  };
  for (const r of rs) {
    if (r.kind === 'del') { if (adds.length) flush(); dels.push(r); }
    else if (r.kind === 'add') adds.push(r);
    else { flush(); out.push([r, r]); }
  }
  flush();
  return out;
}

export function sameIgnoring(a: string, b: string, whitespace: string) {
  if (whitespace === 'trim') return a.trim() === b.trim();
  if (whitespace === 'all') return a.replace(/\s+/g, '') === b.replace(/\s+/g, '');
  return a === b;
}

const WORD_CAP = 250_000;
// [rangesA, rangesB] of { start, end, cls: 'word' }: the tokens of a and b outside their longest common token subsequence.
// shortcut: above WORD_CAP token pairs the lines get no word marks (whole-line marking); upgrade to Myers' diff if long minified lines matter.
export function wordRanges(a: string, b: string, whitespace: string): [TextRange[], TextRange[]] {
  const ta = a.match(/\w+|\s+|[^\w\s]/g) ?? [], tb = b.match(/\w+|\s+|[^\w\s]/g) ?? [];
  if (ta.length * tb.length > WORD_CAP) return [[], []];
  // lcs[i][j] = LCS length of ta[i..] and tb[j..]
  const lcs = Array.from({ length: ta.length + 1 }, () => new Uint32Array(tb.length + 1));
  for (let i = ta.length - 1; i >= 0; i--) {
    for (let j = tb.length - 1; j >= 0; j--) lcs[i][j] = ta[i] === tb[j] ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1]);
  }
  const ra: TextRange[] = [], rb: TextRange[] = [];
  const mark = (ranges: TextRange[], tok: string, at: number) => {
    if (whitespace !== 'none' && /^\s/.test(tok)) return;
    const last = ranges.at(-1);
    if (last?.end === at) last.end += tok.length; else ranges.push({ start: at, end: at + tok.length, cls: 'word' });
  };
  let i = 0, j = 0, pa = 0, pb = 0;
  while (i < ta.length || j < tb.length) {
    if (i < ta.length && j < tb.length && ta[i] === tb[j]) { pa += ta[i++].length; pb += tb[j++].length; }
    else if (j === tb.length || (i < ta.length && lcs[i + 1][j] >= lcs[i][j + 1])) { mark(ra, ta[i], pa); pa += ta[i++].length; }
    else { mark(rb, tb[j], pb); pb += tb[j++].length; }
  }
  return [ra, rb];
}

// Unchanged fragments around hunks, in new-file lines: { before: hunk index | hunks.length, oldStart, newStart, count }.
// The trailing fragment needs the new file's line count; with totalLines null it is left out.
export function fragments(hunks: string[], totalLines: number | null) {
  const out: Fragment[] = [];
  let o = 1, n = 1;
  hunks.forEach((h, before) => {
    const { oldStart, oldCount, newStart, newCount } = header(h);
    if (newStart > n) out.push({ before, oldStart: oldStart - (newStart - n), newStart: n, count: newStart - n });
    o = oldStart + oldCount; n = newStart + newCount;
  });
  if (totalLines != null && hunks.length && totalLines >= n) out.push({ before: hunks.length, oldStart: o, newStart: n, count: totalLines - n + 1 });
  return out;
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// Escapes text and wraps each { start, end, cls } range in a span. Overlapping ranges nest: the text is split at every boundary.
export function paint(text: string, ranges: TextRange[]) {
  const cuts = [...new Set([0, text.length, ...ranges.flatMap((r) => [r.start, r.end])])]
    .filter((x) => x >= 0 && x <= text.length).sort((x, y) => x - y);
  let html = '';
  for (let k = 0; k + 1 < cuts.length; k++) {
    const [s, e] = [cuts[k], cuts[k + 1]], on = ranges.filter((r) => r.start <= s && r.end >= e);
    html += on.map((r) => `<span class="${esc(r.cls)}">`).join('') + esc(text.slice(s, e)) + '</span>'.repeat(on.length);
  }
  return html;
}
