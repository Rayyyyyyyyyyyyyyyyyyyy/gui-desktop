// Pure 3-way merge model: hunks -> chunks -> segments of the result. No DOM, so node tests import it.
// A model is { chunks, segments }. Equal segments are { text }; chunk segments are
// { chunk, text, yours?, theirs? } with 'pending' | 'applied' | 'ignored' for each side that changed.
import type { Hunk, MergeVersions } from '../server.ts';

export type Side = 'yours' | 'theirs';
export interface Segment { chunk?: number; text: string; yours?: 'pending' | 'applied' | 'ignored'; theirs?: 'pending' | 'applied' | 'ignored' }
export interface Chunk { baseStart: number; baseEnd: number; yours?: string[]; theirs?: string[]; conflict: boolean }
export interface Model { chunks: Chunk[]; segments: Segment[] }

const SIDES: Side[] = ['yours', 'theirs'];
const other = (side: Side): Side => (side === 'yours' ? 'theirs' : 'yours');

// Each line keeps its own ending, so CRLF survives a split and join.
export const splitLines = (text: string) => text.split(/(?<=\n)/).filter(Boolean);

// A `git diff -U0` header [a, b, c, d] as 0-based [start, end) ranges. A count of 0 means "after line a".
const norm = ([a, b, c, d]: Hunk, side: Side) => {
  const start = b ? a - 1 : a, sStart = d ? c - 1 : c;
  return { side, start, end: start + b, sStart, sEnd: sStart + d };
};

// Hunks of both sides whose base ranges overlap or touch form one chunk.
export function buildChunks({ yours, theirs, yoursHunks, theirsHunks }: Omit<MergeVersions, 'base'>) {
  const lines = { yours: splitLines(yours), theirs: splitLines(theirs) };
  const hunks = [...yoursHunks.map((h) => norm(h, 'yours')), ...theirsHunks.map((h) => norm(h, 'theirs'))]
    .sort((x, y) => x.start - y.start || x.end - y.end);
  const groups: { start: number; end: number; hunks: ReturnType<typeof norm>[] }[] = [];
  for (const h of hunks) {
    const g = groups.at(-1);
    if (g && h.start <= g.end) { g.end = Math.max(g.end, h.end); g.hunks.push(h); } else groups.push({ start: h.start, end: h.end, hunks: [h] });
  }
  // A side's lines for [start, end): base lines outside its own hunks are unchanged on that side.
  const sideLines = (g: (typeof groups)[number], side: Side) => {
    const hs = g.hunks.filter((h) => h.side === side);
    if (!hs.length) return undefined;
    const first = hs[0], last = hs.at(-1)!; // hs is not empty
    return lines[side].slice(first.sStart - (first.start - g.start), last.sEnd + (g.end - last.end));
  };
  return groups.map((g) => {
    const c = { baseStart: g.start, baseEnd: g.end, yours: sideLines(g, 'yours'), theirs: sideLines(g, 'theirs') } as Chunk; // conflict is set on the next line
    c.conflict = !!(c.yours && c.theirs) && c.yours.join('') !== c.theirs.join('');
    return c;
  });
}

export function createModel(versions: MergeVersions): Model {
  const chunks = buildChunks(versions), base = splitLines(versions.base), segments: Segment[] = [];
  let at = 0;
  chunks.forEach((c, i) => {
    if (c.baseStart > at) segments.push({ text: base.slice(at, c.baseStart).join('') });
    const seg: Segment = { chunk: i, text: base.slice(c.baseStart, c.baseEnd).join('') };
    for (const s of SIDES) if (c[s]) seg[s] = 'pending';
    segments.push(seg);
    at = c.baseEnd;
  });
  if (at < base.length) segments.push({ text: base.slice(at).join('') });
  return { chunks, segments };
}

// A conflict is done once both sides are processed; any other chunk once one side is (an identical change counts once).
export function isDone(m: Model, seg: Segment) {
  if (!('chunk' in seg)) return true;
  const sides = SIDES.filter((s) => seg[s]);
  return m.chunks[seg.chunk!].conflict ? sides.every((s) => seg[s] !== 'pending') : sides.some((s) => seg[s] !== 'pending'); // 'chunk' in seg
}

// Replaces the chunk's result text with the side's lines, or appends them when the other side of a conflict is already in.
export function apply(m: Model, seg: Segment, side: Side) {
  const c = m.chunks[seg.chunk!], text = c[side]!.join(''); // the side's button is on a chunk segment the side changed
  seg.text = c.conflict && seg[other(side)] === 'applied' ? seg.text + text : text;
  seg[side] = 'applied';
}

export function ignore(m: Model, seg: Segment, side: Side) {
  seg[side] = 'ignored';
}

export function applyAllNonConflicting(m: Model) {
  for (const seg of m.segments) {
    if (isDone(m, seg) || m.chunks[seg.chunk!].conflict) continue; // an equal segment is done
    apply(m, seg, SIDES.find((s) => seg[s] === 'pending')!); // an open chunk has a pending side
  }
}

export const result = (m: Model) => m.segments.map((s) => s.text).join('');

export function counts(m: Model) {
  const open = m.segments.filter((s) => !isDone(m, s)).map((s) => m.chunks[s.chunk!]); // an equal segment is done
  return { changes: open.filter((c) => !c.conflict).length, conflicts: open.filter((c) => c.conflict).length };
}

const plural = (n: number, word: string) => (n === 0 ? `No ${word}s` : n === 1 ? `1 ${word}` : `${n} ${word}s`);
export const statusText = ({ changes, conflicts }: { changes: number; conflicts: number }) => `${plural(changes, 'change')}. ${plural(conflicts, 'conflict')}.`;
