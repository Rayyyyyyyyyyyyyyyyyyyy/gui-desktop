// Preset plans for the log's history edits, over rebase-engine's Plan ({ base, rows } oldest first). Pure.

const set = (plan, hashes, action, message) => ({
  ...plan,
  rows: plan.rows.map((r) => (hashes.includes(r.hash) ? { ...r, action, ...(message === undefined ? {} : { message }) } : r)),
});

export const drop = (plan, hashes) => set(plan, hashes, 'drop');

export const reword = (plan, hash, message) => set(plan, [hash], 'reword', message);

// The oldest selected row is reworded to message; the other selected rows follow it as fixup, in their order. git then edits only the reword line.
export function squash(plan, hashes, message) {
  const picked = plan.rows.filter((r) => hashes.includes(r.hash));
  const rest = plan.rows.filter((r) => !hashes.includes(r.hash));
  const at = plan.rows.indexOf(picked[0]);
  return {
    ...plan,
    rows: [...rest.slice(0, at), { ...picked[0], action: 'reword', message }, ...picked.slice(1).map((r) => ({ ...r, action: 'fixup' })), ...rest.slice(at)],
  };
}
