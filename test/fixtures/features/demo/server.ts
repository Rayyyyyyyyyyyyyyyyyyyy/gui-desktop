// Fixture feature: one op that runs git through ctx and validates its input.
export const ops = {
  demoPing: async (ctx, { hash }) => ({ cwd: ctx.cwd, commit: (await ctx.git(['rev-parse', '--verify', `${ctx.hash(hash)}^{commit}`])).trim() }),
};
