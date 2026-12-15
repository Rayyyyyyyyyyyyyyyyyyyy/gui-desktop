// Pull…, Merge… and Reset HEAD… dialogs: each option set is one enum, so conflicting flags cannot be sent. Rebase… uses core `rebase`.
import type { FeatureCtx, Ops } from '../../server.ts';

const PULL: Record<string, string[]> = { merge: ['--no-rebase'], rebase: ['--rebase'], 'ff-only': ['--no-rebase', '--ff-only'], 'no-ff': ['--no-rebase', '--no-ff'], squash: ['--no-rebase', '--squash'] };
const MERGE: Record<string, string[]> = { default: [], 'no-ff': ['--no-ff'], 'ff-only': ['--ff-only'], squash: ['--squash'] };
const RESET = ['soft', 'mixed', 'hard', 'keep'];

const branchName = (ctx: FeatureCtx, b: unknown) => ctx.ref(b === '' ? ctx.fail('Specify branch') : b);
const pick = (ctx: FeatureCtx, table: Record<string, string[]>, m: unknown, what: string) => (Object.hasOwn(table, m as PropertyKey) ? table[m as string] : ctx.fail(`invalid ${what} mode: ${m}`)); // hasOwn converts any m to a key; only an own key reads table[m]

export const ops: Ops = {
  async dialogPull(ctx, { remote, branch, mode = 'merge' }) {
    const flags = pick(ctx, PULL, mode, 'pull');
    const branchRef = branchName(ctx, branch);
    await ctx.remote(remote);
    // -q keeps fetch progress out of stderr, so a conflict's CONFLICT lines (stdout) reach the error bar.
    await ctx.git(['pull', '-q', ...flags, ctx.ref(remote), branchRef]);
    return {};
  },

  async dialogMerge(ctx: FeatureCtx, { name, mode = 'default', message = '' }) { // ctx annotated: ctx.fail narrows message only through an explicit type
    const flags = pick(ctx, MERGE, mode, 'merge');
    const ref = branchName(ctx, name);
    if (typeof message !== 'string') ctx.fail('invalid message');
    await ctx.git(['merge', ...flags, ...(message.trim() ? ['-m', message] : []), ref]);
    return {};
  },

  async dialogReset(ctx, { ref, mode }) {
    if (!(RESET as readonly unknown[]).includes(mode)) ctx.fail(`invalid reset mode: ${mode}`); // widened: includes takes any value
    const hash = (await ctx.git(['rev-parse', '-q', '--verify', '--end-of-options', `${ctx.ref(ref)}^{commit}`], { ok: [0, 1, 128] })).trim();
    if (!hash) ctx.fail('The specified commit expression did not pass validation.');
    await ctx.git(['reset', `--${mode}`, hash]);
    return {};
  },
};
