// Pure 3-way merge model: hunks -> chunks -> segments of the result. No DOM, so node tests import it.
// A model is { chunks, segments }. Equal segments are { text }; chunk segments are
// { chunk, text, yours?, theirs? } with 'pending' | 'applied' | 'ignored' for each side that changed.

const SIDES = ['yours', 'theirs'];
const other = (side) => (side === 'yours' ? 'theirs' : 'yours');

// Each line keeps its own ending, so CRLF survives a split and join.
export const splitLines = (text) => text.split(/(?<=\n)/).filter(Boolean);

// A `git diff -U0` header [a, b, c, d] as 0-based [start, end) ranges. A count of 0 means "after line a".
const norm = ([a, b, c, d], side) => {
  const start = b ? a - 1 : a, sStart = d ? c - 1 : c;
  return { side, start, end: start + b, sStart, sEnd: sStart + d };
};

// Hunks of both sides whose base ranges overlap or touch form one chunk.
export function buildChunks({ yours, theirs, yoursHunks, theirsHunks }) {
  const lines = { yours: splitLines(yours), theirs: splitLines(theirs) };
  const hunks = [...yoursHunks.map((h) => norm(h, 'yours')), ...theirsHunks.map((h) => norm(h, 'theirs'))]
    .sort((x, y) => x.start - y.start || x.end - y.end);
  const groups = [];
  for (const h of hunks) {
    const g = groups.at(-1);
    if (g && h.start <= g.end) { g.end = Math.max(g.end, h.end); g.hunks.push(h); } else groups.push({ start: h.start, end: h.end, hunks: [h] });
  }
  // A side's lines for [start, end): base lines outside its own hunks are unchanged on that side.
  const sideLines = (g, side) => {
    const hs = g.hunks.filter((h) => h.side === side);
    if (!hs.length) return undefined;
    const first = hs[0], last = hs.at(-1);
    return lines[side].slice(first.sStart - (first.start - g.start), last.sEnd + (g.end - last.end));
  };
  return groups.map((g) => {
    const c = { baseStart: g.start, baseEnd: g.end, yours: sideLines(g, 'yours'), theirs: sideLines(g, 'theirs') };
    c.conflict = !!(c.yours && c.theirs) && c.yours.join('') !== c.theirs.join('');
    return c;
  });
}

export function createModel(versions) {
  const chunks = buildChunks(versions), base = splitLines(versions.base), segments = [];
  let at = 0;
  chunks.forEach((c, i) => {
    if (c.baseStart > at) segments.push({ text: base.slice(at, c.baseStart).join('') });
    const seg = { chunk: i, text: base.slice(c.baseStart, c.baseEnd).join('') };
    for (const s of SIDES) if (c[s]) seg[s] = 'pending';
    segments.push(seg);
    at = c.baseEnd;
  });
  if (at < base.length) segments.push({ text: base.slice(at).join('') });
  return { chunks, segments };
}

// A conflict is done once both sides are processed; any other chunk once one side is (an identical change counts once).
export function isDone(m, seg) {
  if (!('chunk' in seg)) return true;
  const sides = SIDES.filter((s) => seg[s]);
  return m.chunks[seg.chunk].conflict ? sides.every((s) => seg[s] !== 'pending') : sides.some((s) => seg[s] !== 'pending');
}

// Replaces the chunk's result text with the side's lines, or appends them when the other side of a conflict is already in.
export function apply(m, seg, side) {
  const c = m.chunks[seg.chunk], text = c[side].join('');
  seg.text = c.conflict && seg[other(side)] === 'applied' ? seg.text + text : text;
  seg[side] = 'applied';
}

export function ignore(m, seg, side) {
  seg[side] = 'ignored';
}

export function applyAllNonConflicting(m) {
  for (const seg of m.segments) {
    if (isDone(m, seg) || m.chunks[seg.chunk].conflict) continue;
    apply(m, seg, SIDES.find((s) => seg[s] === 'pending'));
  }
}

export const result = (m) => m.segments.map((s) => s.text).join('');

export function counts(m) {
  const open = m.segments.filter((s) => !isDone(m, s)).map((s) => m.chunks[s.chunk]);
  return { changes: open.filter((c) => !c.conflict).length, conflicts: open.filter((c) => c.conflict).length };
}

const plural = (n, word) => (n === 0 ? `No ${word}s` : n === 1 ? `1 ${word}` : `${n} ${word}s`);
export const statusText = ({ changes, conflicts }) => `${plural(changes, 'change')}. ${plural(conflicts, 'conflict')}.`;
