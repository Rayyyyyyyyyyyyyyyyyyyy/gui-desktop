// Branches popup: recently checked-out branches and tags for its sections, and Checkout Tag or Revision….
import type { Ops } from '../../server.ts';

export const ops: Ops = {
  async branchPopupRefs(ctx) {
    if (!(await ctx.git(['rev-parse', '-q', '--verify', 'HEAD'], { ok: [0, 1] }))) return { recent: [], tags: [] };
    const [reflog, heads, tags] = await Promise.all([
      ctx.git(['reflog', '-n', '200', '--format=%gs']),
      ctx.git(['for-each-ref', '--format=%(refname:short)', 'refs/heads']),
      ctx.git(['for-each-ref', '--sort=-creatordate', '--format=%(refname:short)', 'refs/tags']),
    ]);
    const local = new Set(heads.split('\n'));
    // Branch names hold no spaces, so "to <name>" is the last word. Detached targets (tags, hashes) are not local branches.
    const moved = reflog.split('\n').map((l) => /^checkout: moving from \S+ to (\S+)$/.exec(l)?.[1]).filter((n) => n !== undefined && local.has(n));
    return { recent: [...new Set(moved)], tags: tags.split('\n').filter(Boolean) };
  },

  async branchPopupCheckout(ctx, { ref }) {
    await ctx.git(['checkout', ctx.ref(ref), '--']);
    return {};
  },
};
