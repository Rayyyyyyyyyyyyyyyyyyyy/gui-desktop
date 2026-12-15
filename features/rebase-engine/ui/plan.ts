// Interactive rebase plan model, shared by the dialog and server.ts. Pure.
// Plan = { base, rows: Row[] }, rows in git todo order (oldest first). Row = { action, hash, message }.
import type { Commit } from '../../../git.ts';

export const ACTIONS = ['pick', 'edit', 'reword', 'squash', 'fixup', 'drop'] as const;
export type Action = typeof ACTIONS[number];
export interface Row { action: Action; hash: string; message: string }
export interface Plan { base: string; rows: Row[] }
/** rebasePlan's result: the plan as loaded, which hashes are pushed, and whether base is not the oldest row's parent. */
export interface Initial extends Plan { pushed: string[]; moved: boolean }

export const short = (h: string) => h.slice(0, 8);
const melds = (a: Action) => a === 'squash' || a === 'fixup';

export const todo = (plan: Plan) => plan.rows.map((r) => `${r.action} ${r.hash}\n`).join('');

// The first problem with the plan, or null.
export function validate(plan: Plan) {
  let target = false;
  for (const r of plan.rows) {
    if (melds(r.action) && !target) return `cannot ${r.action} ${short(r.hash)} without a previous commit`;
    if ((r.action === 'reword' || r.action === 'squash') && !r.message?.trim()) return `commit message is empty: ${short(r.hash)}`;
    if (r.action !== 'drop') target = true;
  }
  return null;
}

// Squash groups: a non-drop row plus the squash/fixup rows after it (drops in between do not end the group).
function groups(rows: Row[]) {
  const out: Row[][] = [];
  for (const r of rows) {
    if (r.action === 'drop') continue;
    if (melds(r.action) && out.length) out.at(-1)!.push(r); // out.length checked
    else out.push([r]);
  }
  return out;
}

// hash -> message for git's editor. A squash group's message is keyed by its last row: git edits it when that row is the last line of rebase-merge/done.
export function messages(plan: Plan) {
  const out: Record<string, string> = {};
  for (const r of plan.rows) if (r.action === 'reword') out[r.hash] = r.message;
  for (const g of groups(plan.rows)) {
    const sq = g.filter((r) => r.action === 'squash').at(-1);
    if (sq) out[g.at(-1)!.hash] = sq.message; // a group is never empty
  }
  return out;
}

// Hashes whose commits the plan rewrites or removes: every row from the first changed one on, or every row when the base moved.
export function rewritten(plan: Plan, initial: Pick<Initial, 'moved' | 'rows'>) {
  if (initial.moved) return plan.rows.map((r) => r.hash);
  const i = plan.rows.findIndex((r, k) => r.action !== 'pick' || r.hash !== initial.rows[k]?.hash);
  return i < 0 ? [] : plan.rows.slice(i).map((r) => r.hash);
}

// The commits from HEAD down to hash (newest first) when every one has a single parent in the loaded log, else null.
// shortcut: reads only the loaded log (≤1000 rows, maybe ref-filtered), so the item is disabled there; rebasePlan re-checks on the server.
export function linearRange(commits: Pick<Commit, 'hash' | 'parents'>[], head: string, hash: string) {
  const byHash = new Map(commits.map((c) => [c.hash, c]));
  const out: Pick<Commit, 'hash' | 'parents'>[] = [];
  for (let h = head; ; h = out.at(-1)!.parents[0]) { // the update runs after a push
    const c = byHash.get(h);
    if (!c || c.parents.length !== 1) return null;
    out.push(c);
    if (h === hash) return out;
  }
}

// The message the inline editor starts with: the commit's own, or for squash the group's messages joined by a blank line.
export function draft(rows: Row[], i: number) {
  if (rows[i].action !== 'squash') return rows[i].message;
  let start = i;
  while (start > 0 && (melds(rows[start].action) || rows[start].action === 'drop')) start--;
  const g = groups(rows.slice(start, i + 1))[0];
  return g.filter((r) => r.action !== 'fixup').map((r) => r.message).join('\n\n');
}
