// Interactive rebase without a terminal: load a plan for a range, then run it through git's two editors.
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { ACTIONS, messages, short, todo, validate } from './ui/plan.ts';
import type { Plan } from './ui/plan.ts';
import type { FeatureCtx, Ops } from '../../server.ts';

const STATES = [['rebase', 'rebase-merge'], ['rebase', 'rebase-apply'], ['merge', 'MERGE_HEAD'], ['cherry-pick', 'CHERRY_PICK_HEAD'], ['revert', 'REVERT_HEAD']];

// Git runs it as sh -c '<editor> "$@"' <file>. It copies gui-rebase-messages/<hash of the last done row> over the message, if planned; repo-state-banner's Continue uses the same contract.
export const EDITOR = 'f() { d=$(git rev-parse --git-path rebase-merge/done) && h=$(tail -n 1 "$d" | cut -d " " -f 2) && m="$(git rev-parse --git-path gui-rebase-messages)/$h" && if [ -f "$m" ]; then cp "$m" "$1"; fi; }; f';

const exists = (f: string) => access(f).then(() => true, () => false);
const gitPath = async (ctx: FeatureCtx, name: string) => path.resolve(ctx.cwd, (await ctx.git(['rev-parse', '--git-path', name])).trim());

async function refuseInProgress(ctx: FeatureCtx) {
  for (const [op, name] of STATES) if (await exists(await gitPath(ctx, name))) ctx.fail(`Cannot rebase during ${op}`);
}

async function parentCount(ctx: FeatureCtx, hash: string) {
  const [full, ...parents] = (await ctx.git(['rev-list', '--parents', '-n1', hash, '--'])).trim().split(' ');
  if (parents.length !== 1) ctx.fail(`Commit ${short(full)} has ${parents.length} parents`);
  return parents[0];
}

export const ops: Ops = {
  async rebasePlan(ctx, { hash, onto }) {
    await refuseInProgress(ctx);
    let base;
    if (onto === undefined) {
      const commit = ctx.hash(hash);
      await ctx.git(['merge-base', '--is-ancestor', commit, 'HEAD']).catch(() => ctx.fail('The commit is not in the current branch'));
      base = await parentCount(ctx, commit);
    } else {
      base = (await ctx.git(['rev-parse', '--verify', `${ctx.ref(onto)}^{commit}`])).trim();
    }
    const log = await ctx.git(['log', '--format=%H%x1f%P%x1f%B%x1e', '--reverse', `${base}..HEAD`, '--']);
    const rows = log.split('\x1e').slice(0, -1).map((rec) => {
      const [h, parents, message] = rec.replace(/^\n/, '').split('\x1f');
      const n = parents ? parents.split(' ').length : 0;
      if (n !== 1) ctx.fail(`Commit ${short(h)} has ${n} parents`);
      return { action: 'pick', hash: h, message: message.replace(/\n+$/, ''), parent: parents };
    });
    if (!rows.length) ctx.fail(`Nothing to rebase onto ${onto ?? short(base)}`);
    const unpushed = new Set((await ctx.git(['rev-list', `${base}..HEAD`, '--not', '--remotes', '--'])).split('\n'));
    return {
      base,
      rows: rows.map(({ parent, ...r }) => r),
      pushed: rows.filter((r) => !unpushed.has(r.hash)).map((r) => r.hash),
      moved: base !== rows[0].parent,
    };
  },

  async rebaseRun(ctx: FeatureCtx, { base, rows }) { // ctx annotated: ctx.fail narrows rows only through an explicit type
    ctx.hash(base);
    if (!Array.isArray(rows) || !rows.length) ctx.fail('rows must be a non-empty array');
    for (const r of rows) {
      if (!(ACTIONS as readonly unknown[]).includes(r?.action)) ctx.fail(`invalid action: ${r?.action}`); // widened: includes takes any value
      ctx.hash(r.hash);
      if (r.message !== undefined && typeof r.message !== 'string') ctx.fail(`invalid message: ${short(r.hash)}`);
    }
    const plan: Plan = { base: base as string, rows }; // ctx.hash checked base above
    const err = validate(plan);
    if (err) ctx.fail(err);
    await refuseInProgress(ctx); // before the message folder is reset: a stopped rebase may still need it
    const range = (await ctx.git(['rev-list', `${base}..HEAD`, '--'])).split('\n').filter(Boolean);
    const planned = new Set(rows.map((r) => r.hash));
    if (range.length !== planned.size || planned.size !== rows.length || !range.every((h) => planned.has(h))) ctx.fail('plan is out of date, reopen the dialog');

    const dir = await gitPath(ctx, 'gui-rebase-messages');
    await rm(dir, { recursive: true, force: true });
    await mkdir(dir, { recursive: true });
    for (const [h, m] of Object.entries(messages(plan))) await writeFile(path.join(dir, h), `${m}\n`);
    const tmp = await mkdtemp(path.join(os.tmpdir(), 'gui-rebase-'));
    try {
      const file = path.join(tmp, 'git-rebase-todo');
      await writeFile(file, todo(plan));
      await ctx.git(['rebase', '-i', '--no-autosquash', plan.base], {
        env: { GIT_SEQUENCE_EDITOR: 'cp "$GUI_REBASE_TODO"', GUI_REBASE_TODO: file, GIT_EDITOR: EDITOR },
      });
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
    return { stopped: await exists(await gitPath(ctx, 'rebase-merge')) };
  },
};
