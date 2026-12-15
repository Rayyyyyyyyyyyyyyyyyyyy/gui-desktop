// One-click history edits in the log's commit menu, as preset plans for rebase-engine.
import { linearRange, short } from '../rebase-engine/ui/plan.js';
import { runPlan } from '../rebase-engine/ui/run.js';
import { drop, reword, squash } from './ui/presets.js';

const isHead = (ctx) => ctx.commit.hash === ctx.headHash;

// WebStorm's rule: HEAD reaches every selected commit through single-parent commits of the loaded log.
function linear(ctx) {
  const sel = ctx.selectedCommits;
  const range = sel.length ? linearRange(ctx.commits, ctx.headHash, sel.at(-1).hash) : null;
  const on = new Set(range?.map((c) => c.hash));
  return !!range && sel.every((c) => on.has(c.hash));
}

// Loads the plan from the oldest selected commit, lets edit(plan, hashes) change it (null cancels), then runs it with the engine's confirms.
async function withPlan(ctx, edit) {
  const hashes = ctx.selectedCommits.map((c) => c.hash);
  const initial = await ctx.app.api('rebasePlan', { hash: hashes.at(-1) });
  const plan = await edit(initial, hashes);
  if (plan) await runPlan(ctx.app, plan, initial);
}

const ask = (ctx, title, message, value) =>
  ctx.app.dialog({ title, message, fields: [{ name: 'message', type: 'textarea', value }], ok: 'OK' }).then((v) => v?.message);

const prefill = (prefix) => (ctx) => {
  ctx.app.setMessage(`${prefix}! ${ctx.commit.subject}`);
  ctx.app.focusMessage();
};

const editMessage = (ctx, value) => ask(ctx, 'Edit Commit Message', `Edit message for commit ${short(ctx.commit.hash)} by ${ctx.commit.author}`, value);

export function install(app) {
  app.contribute('commit', [{
    label: 'Edit Commit Message…',
    enabled: (ctx) => ctx.selectedCommits.length === 1 && (isHead(ctx) || linear(ctx)),
    run: async (ctx) => {
      if (isHead(ctx)) {
        const message = await editMessage(ctx, await ctx.app.api('headMessage'));
        if (message === undefined) return;
        try { await ctx.app.api('reword', { message }); } finally { await ctx.app.refresh(); }
        return;
      }
      await withPlan(ctx, async (plan, [hash]) => {
        const message = await editMessage(ctx, plan.rows.find((r) => r.hash === hash).message);
        return message === undefined ? null : reword(plan, hash, message);
      });
    },
  }], { anchor: 'replace', relativeTo: 'Edit Commit Message…' });

  app.contribute('commit', [
    { label: 'Fixup…', enabled: (ctx) => ctx.selectedCommits.length === 1 && linear(ctx), run: prefill('fixup') },
    { label: 'Squash Into…', enabled: (ctx) => ctx.selectedCommits.length === 1 && linear(ctx), run: prefill('squash') },
    {
      label: (ctx) => (ctx.selectedCommits.length === 1 ? 'Drop Commit' : 'Drop Commits'), // WebStorm rebase.log.drop.action.custom.text
      enabled: linear,
      run: (ctx) => withPlan(ctx, (plan, hashes) => drop(plan, hashes)),
    },
    {
      label: 'Squash Commits…',
      enabled: (ctx) => ctx.selectedCommits.length >= 2 && linear(ctx),
      run: (ctx) => withPlan(ctx, async (plan, hashes) => {
        const value = plan.rows.filter((r) => hashes.includes(r.hash)).map((r) => r.message).join('\n\n');
        const message = await ask(ctx, 'Squashed Commit Message', 'Edit message for squashed commit', value);
        return message === undefined ? null : squash(plan, hashes, message);
      }),
    },
  ], { anchor: 'after', relativeTo: 'Edit Commit Message…' });
}
