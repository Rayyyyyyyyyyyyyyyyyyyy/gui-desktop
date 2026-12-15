// Revert one hunk of a local change to HEAD in the working tree (WebStorm's » arrow), and undo it.
import { buildPatch } from '../../git.ts';
import type { FeatureCtx, Ops } from '../../server.ts';

export const ops: Ops = {
  async chunkRevert(ctx: FeatureCtx, { path, hunk }) {
    const { header, hunks } = await ctx.worktreeDiff(ctx.relPath(path));
    if (!/^--- "?a\//m.test(header) || !/^\+\+\+ "?b\//m.test(header)) ctx.fail(`cannot revert a chunk of an added or deleted file: ${path}`);
    if (typeof hunk !== 'string' || !hunks.includes(hunk)) ctx.fail(`${path}: file changed, refresh`);
    const patch = buildPatch(header, [hunk]);
    await ctx.git(['apply', '-R', '-'], { input: patch }); // no --cached/--index: only the working tree changes
    return { patch };
  },
  async chunkRevertUndo(ctx: FeatureCtx, { path, patch }) {
    ctx.relPath(path);
    if (typeof patch !== 'string' || patch.match(/^diff --git /gm)?.length !== 1) ctx.fail('invalid patch');
    // git parses the paths, so quoted names match and a rename or a second file is refused.
    const touched = await ctx.git(['apply', '--numstat', '-z', '-'], { input: patch }).catch(() => ctx.fail('invalid patch'));
    if (touched.match(/^\d+\t\d+\t([^\0]*)\0$/)?.[1] !== path) ctx.fail('invalid patch');
    await ctx.git(['apply', '-'], { input: patch });
    return {};
  },
};
