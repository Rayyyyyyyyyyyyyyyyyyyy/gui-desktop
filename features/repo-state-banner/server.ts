// Repo state: which merge, rebase, cherry-pick or revert is in progress, and the git commands that end it.
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { STATES } from './ui/states.ts';
import type { RepoState } from './ui/states.ts';
import type { FeatureCtx, Ops } from '../../server.ts';

const exists = (p: string) => access(p).then(() => true, () => false);
// rebase-apply/applying marks a `git am` session, left to the terminal.
const PROBES = [...STATES.flatMap((s) => s.probes), 'rebase-apply/applying', 'REBASE_HEAD'];

// GIT_EDITOR for `rebase --continue`: copies <gui-rebase-messages>/<hash of the last done line> over the message file
// when rebase-engine planned one, and otherwise keeps git's prepared message.
const EDITOR = 'f() { h=$(tail -n 1 "$(git rev-parse --git-path rebase-merge/done)" 2>/dev/null | awk \'{print $2}\'); ' +
  'm="$(git rev-parse --git-path gui-rebase-messages)/$h"; if [ -n "$h" ] && [ -f "$m" ]; then cp "$m" "$1"; fi; }; f';

async function readState(ctx: FeatureCtx) {
  const found: Record<string, string> = {};
  const paths = (await ctx.git(['rev-parse', ...PROBES.flatMap((p) => ['--git-path', p])])).trim().split('\n');
  await Promise.all(PROBES.map(async (p, i) => { if (await exists(path.resolve(ctx.cwd, paths[i]))) found[p] = path.resolve(ctx.cwd, paths[i]); }));
  if (found['rebase-apply/applying']) delete found['rebase-apply'];
  const op = STATES.find((s) => s.probes.some((p) => found[p]))?.op ?? null;
  if (!op) return { op };
  const state: RepoState = { op };
  if (op === 'rebase') {
    const head = (await readFile(path.join(found['rebase-merge'] ?? found['rebase-apply'], 'head-name'), 'utf8').catch(() => '')).trim();
    if (head.startsWith('refs/heads/')) state.branch = head.slice('refs/heads/'.length);
    if (found.REBASE_HEAD) {
      const [hash, subject] = (await ctx.git(['log', '-1', '--format=%h%x1f%s', 'REBASE_HEAD', '--'])).trim().split('\x1f');
      state.stopped = { hash, subject };
    }
  }
  state.branch ??= (await ctx.git(['branch', '--show-current'])).trim() || (await ctx.git(['rev-parse', '--short=8', 'HEAD'])).trim();
  return state;
}

export const ops: Ops = {
  repoState: (ctx) => readState(ctx),
  async repoStateAbort(ctx, { op }) {
    if (!STATES.some((s) => s.op === op)) ctx.fail(`invalid operation: ${op}`);
    if ((await readState(ctx)).op !== op) ctx.fail(`no ${op} in progress`);
    await ctx.git([op as string, '--abort']); // STATES has op, checked above
    return {};
  },
  async repoStateContinue(ctx) {
    await ctx.git(['rebase', '--continue'], { env: { GIT_EDITOR: EDITOR } });
    return {};
  },
  async repoStateSkip(ctx) {
    await ctx.git(['rebase', '--skip']);
    return {};
  },
};
