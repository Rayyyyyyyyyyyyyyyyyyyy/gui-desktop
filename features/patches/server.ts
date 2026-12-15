// Patches: create patch text from local files or commits, and preview and apply patch text with a 3-way fallback.
import type { FeatureCtx, Ops } from '../../server.ts';

/** A file a patch touches; added and removed are null for a binary file. */
export interface PatchFile { path: string; added: number | null; removed: number | null }

const OPTS = ['--no-color', '--no-ext-diff', '--no-renames', '--binary', '--src-prefix=a/', '--dst-prefix=b/'];
const DIFF = ['diff', ...OPTS];

const patchText = (ctx: FeatureCtx, p: unknown) => (typeof p === 'string' && p ? p : ctx.fail('patch is empty'));

// numstat -z: `added\tremoved\tpath\0`, `-\t-\t` for binary. git apply prints only the new name of a
// rename, so the reverse pass adds the old names: every path the patch reads or writes goes through relPath.
async function numstat(ctx: FeatureCtx, patch: string, reverse = false) {
  const out = await ctx.git(['apply', '--numstat', '-z', ...(reverse ? ['-R'] : []), '-'], { input: patch });
  return out.split('\0').filter(Boolean).map((rec) => {
    const [added, removed, path] = rec.split('\t');
    return { path: ctx.relPath(path), added: added === '-' ? null : Number(added), removed: removed === '-' ? null : Number(removed) };
  });
}

async function touched(ctx: FeatureCtx, patch: string) {
  const files = await numstat(ctx, patch);
  const all = new Set([...files, ...await numstat(ctx, patch, true)].map((f) => f.path));
  return { files, paths: [...all] };
}

export const ops: Ops = {
  async patchLocal(ctx, { paths }) {
    const out = [];
    for (const p of ctx.paths(paths)) {
      const inHead = await ctx.git(['cat-file', '-e', `HEAD:${p}`]).then(() => true, () => false);
      out.push(inHead
        ? await ctx.git([...DIFF, 'HEAD', '--', p])
        : await ctx.git([...DIFF, '--no-index', '--', '/dev/null', p], { ok: [0, 1] }));
    }
    return { patch: out.join('') };
  },

  // hashes come in log order (newest first); the patch lists commits oldest first.
  async patchCommits(ctx: FeatureCtx, { hashes }) {
    if (!Array.isArray(hashes) || !hashes.length) ctx.fail('hashes must be a non-empty array');
    const out = [];
    for (const h of hashes.map(ctx.hash).reverse()) {
      const [, p0] = (await ctx.git(['rev-list', '--parents', '-n1', h, '--'])).trim().split(' ');
      out.push(p0
        ? await ctx.git([...DIFF, p0, h])
        : await ctx.git(['diff-tree', '-p', '-r', '--no-commit-id', ...OPTS, '--root', h]));
    }
    return { patch: out.join('') };
  },

  async patchCheck(ctx, { patch }) {
    return { files: (await touched(ctx, patchText(ctx, patch))).files };
  },

  // --3way implies --index and refuses a file whose worktree differs from the index, so stage the
  // tracked files the patch touches first. The index holds no user state here: commit rebuilds it.
  async patchApply(ctx, { patch: p }) {
    const patch = patchText(ctx, p);
    const { paths } = await touched(ctx, patch);
    // An empty pathspec would list every file.
    const tracked = paths.length ? (await ctx.git(['ls-files', '-z', '--', ...paths])).split('\0').filter(Boolean) : [];
    if (tracked.length) await ctx.git(['add', '-A', '--', ...tracked]);
    await ctx.git(['apply', '--3way', '-'], { input: patch });
    return {};
  },
};
