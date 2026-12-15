// Merge viewer: the base, yours and theirs texts of a conflicted file with their -U0 hunks, and saving the merged result.
import { access, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { FeatureCtx, Ops } from '../../server.ts';

/** A -U0 hunk header [a, b, c, d]: base start and count, side start and count. */
export type Hunk = [number, number, number, number];
/** mergeVersions' result. */
export interface MergeVersions { base: string; yours: string; theirs: string; yoursHunks: Hunk[]; theirsHunks: Hunk[] }

const REGULAR = ['100644', '100755'];
const exists = (p: string) => access(p).then(() => true, () => false);

// { [stage]: { mode, id } } of an unmerged regular file, or a 400.
async function stagesOf(ctx: FeatureCtx, p: string) {
  const stages: Record<string, { mode: string; id: string }> = {};
  for (const entry of (await ctx.git(['ls-files', '-u', '-z', '--', p])).split('\0').filter(Boolean)) {
    const tab = entry.indexOf('\t');
    if (entry.slice(tab + 1) !== p) continue; // a directory pathspec also lists the files under it
    const [mode, id, n] = entry.slice(0, tab).split(' ');
    stages[n] = { mode, id };
  }
  if (!Object.keys(stages).length) ctx.fail(`not in conflict: ${p}`);
  if (Object.values(stages).some((s) => !REGULAR.includes(s.mode))) ctx.fail(`cannot merge: ${p} is not a regular file`);
  return stages;
}

// During a rebase git's "ours" is the upstream, so yours is stage 3 (the commit being rebased), as in conflict-list.
async function sides(ctx: FeatureCtx) {
  const dirs = (await ctx.git(['rev-parse', '--git-path', 'rebase-merge', '--git-path', 'rebase-apply'])).trim().split('\n');
  const rebasing = (await Promise.all(dirs.map((d) => exists(path.resolve(ctx.cwd, d))))).some(Boolean);
  return rebasing ? { yours: '3', theirs: '2' } : { yours: '2', theirs: '3' };
}

export const ops: Ops = {
  async mergeVersions(ctx, { path: raw }): Promise<MergeVersions> {
    const p = ctx.relPath(raw);
    const stages = await stagesOf(ctx, p), side = await sides(ctx);
    if (!stages[side.yours] || !stages[side.theirs]) ctx.fail(`cannot merge: ${p} was deleted on one side`);
    // A both-added conflict has no base stage: diff against the empty blob.
    const baseId = stages['1']?.id ?? (await ctx.git(['hash-object', '-w', '-t', 'blob', '--stdin'])).trim();
    const ids = [baseId, stages[side.yours].id, stages[side.theirs].id];
    const texts = await Promise.all(ids.map((id) => ctx.git(['cat-file', 'blob', id])));
    const sizes = await Promise.all(ids.map((id) => ctx.git(['cat-file', '-s', id])));
    // NUL is binary; a size mismatch means the bytes were not UTF-8 and saving the decoded text would corrupt them.
    if (texts.some((t, i) => t.includes('\0') || Buffer.byteLength(t) !== Number(sizes[i]))) ctx.fail(`cannot merge binary file: ${p}`);
    const hunks = async (id: string) => [...(await ctx.git(['diff', '-U0', '--no-color', '--no-ext-diff', '--diff-algorithm=myers', baseId, id]))
      .matchAll(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/gm)].map((m): Hunk => [+m[1], +(m[2] ?? 1), +m[3], +(m[4] ?? 1)]);
    const [base, yours, theirs] = texts;
    return { base, yours, theirs, yoursHunks: await hunks(ids[1]), theirsHunks: await hunks(ids[2]) };
  },
  async mergeSave(ctx: FeatureCtx, { path: raw, text }) {
    const p = ctx.relPath(raw);
    if (typeof text !== 'string') ctx.fail('text must be a string');
    await stagesOf(ctx, p); // resolved elsewhere since the viewer opened: leave the file alone
    await writeFile(path.join(ctx.cwd, p), text);
    await ctx.git(['add', '--', p]);
    return {};
  },
};
