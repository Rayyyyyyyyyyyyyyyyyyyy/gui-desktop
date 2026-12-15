// Preset plans for the log's history edits, over rebase-engine's Plan ({ base, rows } oldest first). Pure.
import type { Action, Plan, Row } from '../../rebase-engine/ui/plan.ts';

const set = (plan: Plan, hashes: string[], action: Action, message?: string): Plan => ({
  ...plan,
  rows: plan.rows.map((r) => (hashes.includes(r.hash) ? { ...r, action, ...(message === undefined ? {} : { message }) } : r)),
});

export const drop = (plan: Plan, hashes: string[]) => set(plan, hashes, 'drop');

export const reword = (plan: Plan, hash: string, message: string) => set(plan, [hash], 'reword', message);

// The oldest selected row is reworded to message; the other selected rows follow it as fixup, in their order. git then edits only the reword line.
export function squash(plan: Plan, hashes: string[], message: string): Plan {
  const picked = plan.rows.filter((r) => hashes.includes(r.hash));
  const rest = plan.rows.filter((r) => !hashes.includes(r.hash));
  const at = plan.rows.indexOf(picked[0]);
  return {
    ...plan,
    rows: [...rest.slice(0, at), { ...picked[0], action: 'reword', message }, ...picked.slice(1).map((r): Row => ({ ...r, action: 'fixup' })), ...rest.slice(at)],
  };
}
