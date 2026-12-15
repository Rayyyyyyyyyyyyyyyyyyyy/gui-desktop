// Pure parsers for git output and the partial-commit patch builder. No I/O.

// `git status --porcelain=v1 -z --untracked-files=all --no-renames`
const UNMERGED = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);

/** M modified, A added, D deleted, U unmerged (conflicted), ? unversioned. */
export type ChangeKind = 'M' | 'A' | 'D' | 'U' | '?';
/** A changed file: a status entry, and a commit's file (name-status, kind A, D or M). */
export interface Change { path: string; kind: ChangeKind }
/** A log record (`LOG_FORMAT`). */
export interface Commit { hash: string; parents: string[]; author: string; email: string; time: number; refs: string[]; subject: string }
/** A local or remote branch (`BRANCH_FORMAT`). */
export interface Branch { name: string; remote: boolean; current: boolean; upstream: string; track: string }
/** A configured remote and its fetch URL. */
export interface Remote { name: string; url: string }
/** The `commitDetails` op result. `refs` is git's raw %D text here, and `files` its name-status. */
export interface CommitDetails { hash: string; parents: string[]; author: string; email: string; time: number; refs: string; body: string; files: Change[] }
/** One file's `git diff`: the lines before the first @@, then each hunk with its @@ line. */
export interface FileDiff { header: string; hunks: string[]; binary: boolean }

const isKind = (k: string): k is ChangeKind => 'MADU?'.includes(k);

export function parseStatus(out: string): Change[] {
  const changes: Change[] = [];
  for (const entry of out.split('\0')) {
    if (entry.length < 4) continue;
    const xy = entry.slice(0, 2), path = entry.slice(3);
    if (xy === '!!') continue;
    // Unmerged pairs (git status: DD AU UD UA DU AA UU) are conflicts, whatever the letters say.
    const k = UNMERGED.has(xy) ? 'U' : xy === '??' ? '?' : xy[1] !== ' ' ? xy[1] : xy[0];
    changes.push({ path, kind: isKind(k) ? k : 'M' }); // T etc. show as modified
  }
  return changes;
}

export const LOG_FORMAT = '%H%x1f%P%x1f%an%x1f%ae%x1f%at%x1f%D%x1f%s%x1e';

const splitRefs = (d: string) => d.split(', ').filter(Boolean).flatMap((r) => (r.startsWith('HEAD -> ') ? ['HEAD', r.slice(8)] : [r]));

export function parseLog(out: string): Commit[] {
  return out.split('\x1e').map((r) => r.replace(/^\n/, '')).filter(Boolean).map((r) => {
    const [hash, parents, author, email, time, refs, subject] = r.split('\x1f');
    return { hash, parents: parents ? parents.split(' ') : [], author, email, time: Number(time), refs: splitRefs(refs), subject };
  });
}

export const BRANCH_FORMAT = '%(refname)%09%(refname:short)%09%(HEAD)%09%(upstream:short)%09%(upstream:track)';

export function parseBranches(out: string): Branch[] {
  return out.split('\n').filter(Boolean).map((l) => l.split('\t')).filter(([ref]) => !ref.endsWith('/HEAD'))
    .map(([ref, name, head, upstream, track]) => ({ name, remote: ref.startsWith('refs/remotes/'), current: head === '*', upstream, track }));
}

// `git diff-tree -r -z --name-status`: status\0path\0 pairs
export function parseNameStatus(out: string): Change[] {
  const parts = out.split('\0').filter(Boolean), files: Change[] = [];
  // The cast holds: the kind is 'A', 'D' or 'M'.
  for (let i = 0; i + 1 < parts.length; i += 2) files.push({ path: parts[i + 1], kind: ('AD'.includes(parts[i][0]) ? parts[i][0] : 'M') as ChangeKind });
  return files;
}

export function splitDiff(out: string): FileDiff {
  const lines = out.split(/(?<=\n)/);
  let i = lines.findIndex((l) => l.startsWith('@@'));
  if (i < 0) i = lines.length;
  const header = lines.slice(0, i).join(''), hunks: string[] = [];
  for (; i < lines.length; i++) {
    if (lines[i].startsWith('@@')) hunks.push(lines[i]);
    else hunks[hunks.length - 1] += lines[i];
  }
  return { header, hunks, binary: /^Binary files .* differ$/m.test(header) };
}

export function buildPatch(header: string, hunks: string[]): string {
  const p = header + hunks.join('');
  return p.endsWith('\n') ? p : p + '\n';
}

// The hunk with only the body lines in include (indexes after the @@ line) changed: an excluded '+' is dropped with its
// '\ No newline' marker, an excluded '-' stays as context. The new count is recomputed; git apply places hunks by the old side.
export function selectLines(hunk: string, include: Set<number>): string {
  const [head, ...body] = hunk.replace(/\n$/, '').split('\n'), out: string[] = [];
  for (let i = 0; i < body.length; i++) {
    const l = body[i];
    if (l[0] === '+' && !include.has(i)) { if (body[i + 1]?.[0] === '\\') i++; continue; }
    if (l[0] !== '-' || include.has(i)) { out.push(l); continue; }
    // Context cannot gain a newline, and git would glue an added line onto the old last line that lacks one: re-add it instead.
    if (body[i + 1]?.[0] === '\\' && body.some((m, k) => k > i && m[0] === '+' && include.has(k))) out.push(l, body[++i], `+${l.slice(1)}`);
    else out.push(` ${l.slice(1)}`);
  }
  const count = out.filter((l) => l[0] === ' ' || l[0] === '+').length;
  return `${head.replace(/^(@@ -\S+ \+\d+)(,\d+)?/, `$1,${count}`)}\n${out.join('\n')}\n`;
}
