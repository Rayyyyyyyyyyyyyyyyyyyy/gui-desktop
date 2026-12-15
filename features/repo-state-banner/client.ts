// Repo state banner: names a stopped merge, rebase, cherry-pick or revert under the toolbar, with the WebStorm actions
// that end it. The same actions sit in Git ▸ Merge ▸, Git ▸ Rebase ▸ and at the end of the Git menu.
import { STATES } from './ui/states.ts';
import type { RepoState } from './ui/states.ts';
import type { App } from '../../public/core.ts';

export function install(app: App) {
  // The last repoState result: menu `visible` needs it synchronously, and menus only open after the first refresh.
  let state: RepoState = { op: null };
  const perform = async (op: string, body?: Record<string, unknown>) => { try { await app.api(op, body); } finally { await app.refresh(); } };
  const actions: Record<string, () => Promise<void>> = {
    'Continue Rebase': () => perform('repoStateContinue'),
    'Skip Commit': async () => {
      const s = state.stopped;
      const message = s ? `Skip commit ${s.hash} "${s.subject}"?` : 'Skip the current commit?';
      if (await app.dialog({ title: 'Skip Commit', message, ok: 'Skip' })) await perform('repoStateSkip');
    },
  };
  for (const { op, abort } of STATES) {
    actions[abort] = async () => {
      if (await app.dialog({ title: abort, message: `Abort ${op} in ${state.branch}?`, ok: 'Abort' })) await perform('repoStateAbort', { op });
    };
  }

  app.onRefresh(async () => {
    state = await app.api<RepoState>('repoState');
    const row = STATES.find((s) => s.op === state.op);
    const el = app.banner('repo-state', row ? `<span class="repo-state-text">${row.text} ${app.esc(state.branch)}</span>` +
      row.buttons.map((b) => `<button data-action="${b}">${b}</button>`).join('') : null);
    if (el) el.onclick = app.run((e) => actions[(e.target as Element).closest<HTMLElement>('button[data-action]')?.dataset.action as string]?.()); // undefined reads undefined, as before
  });

  const when = (op: string) => () => state.op === op;
  const item = (label: string, op: string) => ({ label, visible: when(op), run: actions[label] });
  app.contribute('main', ['-',
    { label: 'Merge', visible: when('merge'), items: [item('Abort Merge', 'merge')] },
    { label: 'Rebase', visible: when('rebase'), items: ['Abort Rebase', 'Continue Rebase', 'Skip Commit'].map((l) => item(l, 'rebase')) },
  ], { anchor: 'after', relativeTo: 'Fetch' });
  app.contribute('main', ['-', item('Abort Revert', 'revert'), item('Abort Cherry-Pick', 'cherry-pick')], { anchor: 'last' });
}
