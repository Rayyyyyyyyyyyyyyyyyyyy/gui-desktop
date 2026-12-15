// Pull…, Merge… and Reset HEAD… dialogs: each option set is one enum, so conflicting flags cannot be sent. Rebase… uses core `rebase`.
const PULL = { merge: ['--no-rebase'], rebase: ['--rebase'], 'ff-only': ['--no-rebase', '--ff-only'], 'no-ff': ['--no-rebase', '--no-ff'], squash: ['--no-rebase', '--squash'] };
const MERGE = { default: [], 'no-ff': ['--no-ff'], 'ff-only': ['--ff-only'], squash: ['--squash'] };
const RESET = ['soft', 'mixed', 'hard', 'keep'];

const branchName = (ctx, b) => ctx.ref(b === '' ? ctx.fail('Specify branch') : b);
const pick = (ctx, table, m, what) => (Object.hasOwn(table, m) ? table[m] : ctx.fail(`invalid ${what} mode: ${m}`));

export const ops = {
  async dialogPull(ctx, { remote, branch, mode = 'merge' }) {
    const flags = pick(ctx, PULL, mode, 'pull');
    branch = branchName(ctx, branch);
    // Only a configured remote: a URL or path here would pull from anywhere.
    if (!(await ctx.git(['remote'])).split('\n').includes(ctx.ref(remote))) ctx.fail(`unknown remote: ${remote}`);
    // -q keeps fetch progress out of stderr, so a conflict's CONFLICT lines (stdout) reach the error bar.
    await ctx.git(['pull', '-q', ...flags, ctx.ref(remote), branch]);
    return {};
  },

  async dialogMerge(ctx, { name, mode = 'default', message = '' }) {
    const flags = pick(ctx, MERGE, mode, 'merge');
    name = branchName(ctx, name);
    if (typeof message !== 'string') ctx.fail('invalid message');
    await ctx.git(['merge', ...flags, ...(message.trim() ? ['-m', message] : []), name]);
    return {};
  },

  async dialogReset(ctx, { ref, mode }) {
    if (!RESET.includes(mode)) ctx.fail(`invalid reset mode: ${mode}`);
    const hash = (await ctx.git(['rev-parse', '-q', '--verify', '--end-of-options', `${ctx.ref(ref)}^{commit}`], { ok: [0, 1, 128] })).trim();
    if (!hash) ctx.fail('The specified commit expression did not pass validation.');
    await ctx.git(['reset', `--${mode}`, hash]);
    return {};
  },
};
