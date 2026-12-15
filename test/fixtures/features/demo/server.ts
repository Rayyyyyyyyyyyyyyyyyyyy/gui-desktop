// Fixture feature: one op that runs git through ctx and validates its input.
import type { Ops } from '../../../../server.ts';

export const ops: Ops = {
  demoPing: async (ctx, { hash }) => ({ cwd: ctx.cwd, commit: (await ctx.git(['rev-parse', '--verify', `${ctx.hash(hash)}^{commit}`])).trim() }),
};
