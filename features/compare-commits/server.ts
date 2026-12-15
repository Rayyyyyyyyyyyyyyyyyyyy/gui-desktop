// Compare commits: files and diffs between two revisions, or a revision and the working tree (`to` absent or null).
import { parseNameStatus } from '../../git.ts';
import type { FeatureCtx, Ops } from '../../server.ts';

const DIFF = ['diff', '--no-color', '--no-ext-diff', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/'];
const revs = (ctx: FeatureCtx, from: unknown, to: unknown) => [ctx.ref(from), ...(to == null ? [] : [ctx.ref(to)])];

export const ops: Ops = {
  async compareCommitsFiles(ctx, { from, to, paths }) {
    const r = revs(ctx, from, to), ps = paths === undefined ? [] : ctx.paths(paths);
    return parseNameStatus(await ctx.git(['diff', '--name-status', '-z', '--no-renames', ...r, '--', ...ps]));
  },
  async compareCommitsDiff(ctx, { from, to, path }) {
    const r = revs(ctx, from, to);
    return ctx.splitDiff(await ctx.git([...DIFF, ...r, '--', ctx.relPath(path)]));
  },
  async compareCommitsRevisions(ctx, { path }) {
    const out = await ctx.git(['log', '-n', '50', '--format=%H%x1f%an%x1f%at%x1f%s', '--', ctx.relPath(path)]);
    return out.split('\n').filter(Boolean).map((line) => {
      const [hash, author, time, subject] = line.split('\x1f');
      return { hash, author, time: Number(time), subject };
    });
  },
};
