// Selected changes: apply or reverse-apply some files of one commit to the working tree, without committing.
import type { FeatureCtx, Ops } from '../../server.ts';

const OPTS = ['--no-color', '--no-ext-diff', '--no-renames', '--binary', '--src-prefix=a/', '--dst-prefix=b/'];

export const ops: Ops = {
  async selectedChangesApply(ctx: FeatureCtx, { hash: rawHash, paths: rawPaths, reverse }) {
    const hash = ctx.hash(rawHash);
    if (Array.isArray(rawPaths) && !rawPaths.length) ctx.fail('no files selected');
    const paths = ctx.paths(rawPaths);
    if (typeof reverse !== 'boolean') ctx.fail('reverse must be a boolean');

    // A merge commit diffs against its first parent, as the changes browser shows it.
    const [, p0] = (await ctx.git(['rev-list', '--parents', '-n1', hash, '--'])).trim().split(' ');
    const patch = p0
      ? await ctx.git(['diff', ...OPTS, p0, hash, '--', ...paths])
      : await ctx.git(['diff-tree', '-p', '-r', '--no-commit-id', ...OPTS, '--root', hash, '--', ...paths]);
    if (!patch) ctx.fail('no changes in the selected files');

    // Same sequence as patches' patchApply: --3way implies --index and refuses a file whose worktree
    // differs from the index, so stage the tracked files the patch touches first.
    const touched = (await ctx.git(['apply', '--numstat', '-z', ...(reverse ? ['-R'] : []), '-'], { input: patch }))
      .split('\0').filter(Boolean).map((rec) => rec.split('\t')[2]);
    const tracked = touched.length ? (await ctx.git(['ls-files', '-z', '--', ...touched])).split('\0').filter(Boolean) : [];
    if (tracked.length) await ctx.git(['add', '-A', '--', ...tracked]);
    await ctx.git(['apply', '--3way', ...(reverse ? ['-R'] : []), '-'], { input: patch });
    return {};
  },
};
