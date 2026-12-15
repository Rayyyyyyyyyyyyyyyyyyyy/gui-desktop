// File history: the commits that touched one file, following renames.
import { parseLog, LOG_FORMAT } from '../../git.ts';
import type { Ops } from '../../server.ts';
import type { ChangeKind, Commit } from '../../git.ts';

export interface HistoryRow extends Commit { path: string; kind: ChangeKind }

// The record separator leads each commit, so the -z name-status after a commit's fields stays in its record.
const FORMAT = '%x1e' + LOG_FORMAT.replace(/%x1e$/, '');

// `git log --follow --name-status -z` output: \x1e<fields>\0\n<status>\0<path>[\0<new path>]\0 per commit.
// `path` is the file's newest path; a merge has no name-status, so it keeps the path the walk reached.
export function parseHistory(out: string, path: string): HistoryRow[] {
  return out.split('\x1e').filter(Boolean).map((rec) => {
    const cut = rec.indexOf('\0'), [commit] = parseLog(rec.slice(0, cut < 0 ? rec.length : cut));
    const [status, from, to] = cut < 0 ? [] : rec.slice(cut + 1).replace(/^\n/, '').split('\0').filter(Boolean);
    const row = { ...commit, path: to ?? from ?? path, kind: (status && 'AD'.includes(status[0]) ? status[0] : 'M') as ChangeKind }; // 'A', 'D' or 'M'
    path = from ?? path; // older commits see the file under its pre-rename path
    return row;
  });
}

export const ops: Ops = {
  async fileHistoryList(ctx, { path, hash }) {
    const p = ctx.relPath(path);
    const start = hash === undefined ? [] : [ctx.hash(hash)];
    // shortcut: capped at 1000 commits like the core log; page when a file's history needs more.
    return parseHistory(await ctx.git(['log', '--follow', '-n', '1000', `--format=${FORMAT}`, '--name-status', '-z', ...start, '--', p]), p);
  },
};
