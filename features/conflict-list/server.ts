// Conflict list: unmerged paths with each side's state, and Accept Yours / Accept Theirs.
import { access } from 'node:fs/promises';
import path from 'node:path';
import type { FeatureCtx, Ops } from '../../server.ts';

/** A conflictList row. */
export interface Conflict { path: string; yours: 'Modified' | 'Deleted'; theirs: 'Modified' | 'Deleted' }

const SIDES: unknown[] = ['yours', 'theirs'];
const exists = (p: string) => access(p).then(() => true, () => false);

// Map<path, Set<stage>> from `ls-files -u`, plus git's stage for each side. During a rebase git's "ours" is the
// upstream, so yours is stage 3 (the commit being rebased), as in WebStorm.
async function unmerged(ctx: FeatureCtx) {
  const stages = new Map<string, Set<string>>();
  for (const entry of (await ctx.git(['ls-files', '-u', '-z'])).split('\0').filter(Boolean)) {
    const tab = entry.indexOf('\t'), p = entry.slice(tab + 1);
    if (!stages.has(p)) stages.set(p, new Set());
    stages.get(p)!.add(entry.slice(0, tab).split(' ')[2]); // set on the line above
  }
  const dirs = (await ctx.git(['rev-parse', '--git-path', 'rebase-merge', '--git-path', 'rebase-apply'])).trim().split('\n');
  const rebasing = (await Promise.all(dirs.map((d) => exists(path.resolve(ctx.cwd, d))))).some(Boolean);
  return { stages, stage: rebasing ? { yours: '3', theirs: '2' } : { yours: '2', theirs: '3' } };
}

export const ops: Ops = {
  async conflictList(ctx) {
    const { stages, stage } = await unmerged(ctx);
    const state = (s: Set<string>, side: 'yours' | 'theirs') => (s.has(stage[side]) ? 'Modified' : 'Deleted');
    return [...stages].sort(([a], [b]) => (a < b ? -1 : 1)).map(([p, s]) => ({ path: p, yours: state(s, 'yours'), theirs: state(s, 'theirs') }));
  },
  async conflictAccept(ctx: FeatureCtx, { paths, side }) {
    if (!SIDES.includes(side)) ctx.fail(`invalid side: ${side}`);
    const list = ctx.paths(paths);
    const { stages, stage } = await unmerged(ctx);
    for (const p of list) if (!stages.has(p)) ctx.fail(`not in conflict: ${p}`);
    for (const p of list) {
      const n = stage[side as 'yours' | 'theirs']; // SIDES.includes checked it
      if (stages.get(p)!.has(n)) { // every p is in stages, checked above
        await ctx.git(['checkout', n === '2' ? '--ours' : '--theirs', '--', p]);
        await ctx.git(['add', '--', p]);
      } else {
        await ctx.git(['rm', '-q', '--', p]);
      }
    }
    return {};
  },
};
