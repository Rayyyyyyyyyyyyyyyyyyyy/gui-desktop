// Compare branches: the commits on one side only, and the files and diffs between two refs or a ref and the working tree.
import { parseLog, LOG_FORMAT, parseNameStatus } from '../../git.js';

// `to` omitted compares `from` with the working tree.
const refs = (ctx, from, to) => [ctx.ref(from), ...(to === undefined ? [] : [ctx.ref(to)])];

export const ops = {
  async compareBranchesCommits(ctx, { from, to }) {
    const range = `${ctx.ref(from)}..${ctx.ref(to)}`;
    // shortcut: capped at 1000 commits like the core log; page when a compare needs more.
    return parseLog(await ctx.git(['log', '--topo-order', '-n', '1000', `--format=${LOG_FORMAT}`, range, '--']));
  },
  async compareBranchesFiles(ctx, { from, to }) {
    return parseNameStatus(await ctx.git(['diff', '--name-status', '-z', '--no-renames', ...refs(ctx, from, to), '--']));
  },
  async compareBranchesDiff(ctx, { from, to, path }) {
    const args = refs(ctx, from, to);
    ctx.relPath(path);
    return ctx.splitDiff(await ctx.git(['diff', '--no-color', '--no-ext-diff', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', ...args, '--', path]));
  },
};
