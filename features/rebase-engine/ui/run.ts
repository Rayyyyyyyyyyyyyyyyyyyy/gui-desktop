// Runs a plan after its confirms. Shared by the dialog and rebase-log-actions so no caller can skip a confirm.
import { rewritten, short } from './plan.ts';
import type { Initial, Plan } from './plan.ts';
import type { App } from '../../../public/core.ts';

// Resolves to null when a confirm was cancelled, else rebaseRun's { stopped }. Refreshes even when git fails.
export async function runPlan(app: App, plan: Plan, initial: Initial) {
  const subjects = new Map(initial.rows.map((r) => [r.hash, r.message.split('\n')[0]]));
  const list = (hashes: string[]) => hashes.map((h) => `${short(h)} ${subjects.get(h)}`).join('\n');
  const dropped = plan.rows.filter((r) => r.action === 'drop').map((r) => r.hash);
  if (dropped.length && !await app.dialog({ title: 'Drop Commits', message: `Drop ${dropped.length === 1 ? 'this commit' : `these ${dropped.length} commits`}?\n\n${list(dropped)}`, ok: 'Drop' })) return null;
  const pushed = rewritten(plan, initial).filter((h) => initial.pushed.includes(h));
  if (pushed.length && !await app.dialog({
    title: 'Rebasing Published Commit',
    message: `These commits were already pushed:\n\n${list(pushed)}\n\nRebasing them would duplicate commits, which is not recommended and most likely unwanted.`,
    ok: 'Rebase Anyway',
  })) return null;
  try {
    return await app.api<{ stopped: boolean }>('rebaseRun', { base: plan.base, rows: plan.rows });
  } finally {
    await app.refresh();
  }
}
