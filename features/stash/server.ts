// Stash: list, push, unstash (apply, pop, as new branch), drop, clear, and a stash's files and diffs.
import { parseNameStatus } from '../../git.ts';
import type { FeatureCtx, Ops } from '../../server.ts';

/** A stashList entry. */
export interface Stash { ref: string; hash: string; time: number; branch: string; message: string }

const SUBJECT = /^(?:WIP on|On) ([^:]*): (.*)$/s;

function stashRef(ctx: FeatureCtx, ref: unknown) {
  if (typeof ref !== 'string' || !/^stash@\{\d+\}$/.test(ref)) ctx.fail(`invalid stash: ${ref}`);
  return ref;
}

const verify = (ctx: FeatureCtx, rev: string) => ctx.git(['rev-parse', '-q', '--verify', rev], { ok: [0, 1] }).then((s) => s.trim());

export const ops: Ops = {
  async stashList(ctx) {
    const out = await ctx.git(['stash', 'list', '--format=%gd%x1f%H%x1f%ct%x1f%gs%x1e']);
    return out.split('\x1e').map((r) => r.replace(/^\n/, '')).filter(Boolean).map((r) => {
      const [ref, hash, time, subject] = r.split('\x1f');
      const [, branch = '', message = subject] = subject.match(SUBJECT) ?? [];
      return { ref, hash, time: Number(time), branch, message };
    });
  },

  async stashPush(ctx: FeatureCtx, { message = '', keepIndex = false }) {
    if (typeof message !== 'string') ctx.fail('message must be a string');
    const before = await verify(ctx, 'refs/stash');
    // No --include-untracked: WebStorm's Stash dialog stashes tracked changes only.
    // --keep-index runs git with the ':/' pathspec internally, which literal pathspecs break. No user paths are passed here.
    await ctx.git(['stash', 'push', ...(message ? ['-m', message] : []), ...(keepIndex ? ['--keep-index'] : [])], { env: { GIT_LITERAL_PATHSPECS: '0' } });
    // git exits 0 when there is nothing to stash, so compare refs/stash instead.
    if (await verify(ctx, 'refs/stash') === before) ctx.fail('No local changes to save');
    return {};
  },

  async stashUnstash(ctx, { ref: r, pop = false, index = false, branch = '' }) {
    const ref = stashRef(ctx, r);
    if (branch) await ctx.git(['stash', 'branch', ctx.ref(branch), ref]);
    else await ctx.git(['stash', pop ? 'pop' : 'apply', ...(index ? ['--index'] : []), ref]);
    return {};
  },

  async stashDrop(ctx, { ref }) {
    await ctx.git(['stash', 'drop', stashRef(ctx, ref)]);
    return {};
  },

  async stashClear(ctx) {
    await ctx.git(['stash', 'clear']);
    return {};
  },

  async stashFiles(ctx, { ref: r }) {
    const ref = stashRef(ctx, r);
    const files = parseNameStatus(await ctx.git(['diff-tree', '-r', '-z', '--name-status', '--no-renames', `${ref}^1`, ref]));
    // A stash made with -u keeps untracked files in a third parent.
    if (await verify(ctx, `${ref}^3`)) {
      const untracked = await ctx.git(['ls-tree', '-r', '-z', '--name-only', `${ref}^3`]);
      files.push(...untracked.split('\0').filter(Boolean).map((path) => ({ path, kind: 'A' as const })));
    }
    return files;
  },

  async stashDiff(ctx, { ref: r, path: p }) {
    const ref = stashRef(ctx, r);
    const path = ctx.relPath(p);
    const untracked = await verify(ctx, `${ref}^3`) && (await ctx.git(['ls-tree', '-r', `${ref}^3`, '--', path])).trim();
    const out = untracked
      ? await ctx.git(['diff', '--no-color', '--no-renames', (await ctx.git(['hash-object', '-t', 'tree', '/dev/null'])).trim(), `${ref}^3`, '--', path])
      : await ctx.git(['diff', '--no-color', '--no-renames', `${ref}^1`, ref, '--', path]);
    return ctx.splitDiff(out);
  },
};
