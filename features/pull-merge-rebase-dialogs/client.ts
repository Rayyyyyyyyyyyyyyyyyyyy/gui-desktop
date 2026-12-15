// Git ▸ Pull…, Merge…, Rebase… and Reset HEAD…: WebStorm's option dialogs. One radio group per option set, so conflicting flags cannot be picked.
import type { App } from '../../public/core.ts';
const NO_OPTIONS = { value: 'merge', label: 'No options', hint: '' };
const PULL_MODES = [
  NO_OPTIONS,
  { value: 'rebase', label: '--rebase', hint: 'Rebase incoming changes on top of the current branch' },
  { value: 'ff-only', label: '--ff-only', hint: 'Merge only if it can be fast-forwarded' },
  { value: 'no-ff', label: '--no-ff', hint: 'Create a merge commit even if it can be fast-forwarded' },
  { value: 'squash', label: '--squash', hint: 'Create a single commit for all pulled changes' },
];
const MERGE_MODES = [
  { ...NO_OPTIONS, value: 'default' },
  { value: 'no-ff', label: '--no-ff', hint: 'Create a merge commit even if it can be fast-forwarded' },
  { value: 'ff-only', label: '--ff-only', hint: 'Merge only if it can be fast-forwarded' },
  { value: 'squash', label: '--squash', hint: 'Create a single commit for all merged changes' },
];
// Same hints as core's Reset Current Branch to Here…, which public/menu.ts does not export.
const RESET_MODES = [
  { value: 'soft', label: 'Soft', hint: "Files won't change, differences will be staged for commit." },
  { value: 'mixed', label: 'Mixed', hint: "Files won't change, differences won't be staged." },
  { value: 'hard', label: 'Hard', hint: 'Files will be reverted to the state of the selected commit. Warning: any local changes will be lost.' },
  { value: 'keep', label: 'Keep', hint: 'Files will be reverted to the state of the selected commit, but local changes will be kept intact.' },
];

export function install(app: App) {
  // A conflicting merge or rebase still changed the repo, so refresh on failure too.
  const apply = async (op: string, body: Record<string, unknown>) => { try { await app.api(op, body); } finally { await app.refresh(); } };

  async function pull() {
    const { currentBranch: current, branches, remotes } = app.state;
    if (!remotes.length) throw new Error('no remote configured');
    const up = branches.find((b) => b.current)?.upstream ?? '';
    // Longest match: remotes `a` and `a/b` both prefix `a/b/main`.
    const upRemote = remotes.map((r) => r.name).filter((r) => up.startsWith(`${r}/`)).sort((a, b) => b.length - a.length)[0];
    const v = await app.dialog<{ remote: string; branch: string; mode: string }>({
      title: current ? `Pull to ${current}` : 'Pull',
      fields: [
        { name: 'remote', type: 'radio', label: 'Remote:', options: remotes.map((r) => ({ value: r.name, label: r.name, hint: r.url })), value: upRemote ?? remotes[0].name },
        { name: 'branch', type: 'text', label: 'Branch:', value: upRemote ? up.slice(upRemote.length + 1) : current },
        { name: 'mode', type: 'radio', label: 'Options:', options: PULL_MODES, value: 'merge' },
      ],
      ok: 'Pull',
    });
    if (v) await apply('dialogPull', { remote: v.remote, branch: v.branch.trim(), mode: v.mode });
  }

  async function merge() {
    const v = await app.dialog<{ name: string; mode: string; message: string }>({
      title: `Merge into ${app.state.currentBranch || 'HEAD'}`,
      fields: [
        { name: 'name', type: 'text', label: 'Branch:', value: '' },
        { name: 'mode', type: 'radio', label: 'Options:', options: MERGE_MODES, value: 'default' },
        { name: 'message', type: 'textarea', label: 'Commit message:', value: '' },
      ],
      ok: 'Merge',
    });
    if (v) await apply('dialogMerge', { name: v.name.trim(), mode: v.mode, message: v.message });
  }

  async function rebase() {
    const interactive = app.use<(onto: string) => unknown>('rebase.interactive');
    const v = await app.dialog<{ onto: string; branch: string; interactive?: boolean }>({
      title: 'Rebase',
      fields: [
        { name: 'onto', type: 'text', label: 'new base (branch or hash)', value: '' },
        { name: 'branch', type: 'text', label: 'source branch', value: '' },
        // app.dialog has no disabled field, so without the rebase engine the option is left out.
        ...(interactive ? [{ name: 'interactive', type: 'checkbox' as const, label: '--interactive', value: false }] : []),
      ],
      ok: 'Rebase',
    });
    if (!v) return;
    const onto = v.onto.trim(), branch = v.branch.trim();
    if (!onto) throw new Error('Select a new base');
    if (!v.interactive) return apply('rebase', { onto, ...(branch ? { branch } : {}) });
    // What `git rebase -i <onto> <branch>` does first; the engine rebases the current branch.
    if (branch) await app.checkout(branch);
    await interactive!(onto); // the checkbox is only there with the engine
  }

  async function reset() {
    const v = await app.dialog<{ ref: string; mode: string }>({
      title: 'Reset Head',
      fields: [
        { name: 'ref', type: 'text', label: 'To Commit:', value: 'HEAD' },
        { name: 'mode', type: 'radio', label: 'Reset Type:', options: RESET_MODES, value: 'mixed' },
      ],
      ok: 'Reset',
    });
    if (!v) return;
    const ref = v.ref.trim();
    if (v.mode === 'hard' && !await app.dialog({ title: `Reset to '${ref}'?`, message: 'Local changes will be lost.', ok: 'Reset' })) return;
    await apply('dialogReset', { ref, mode: v.mode });
  }

  app.contribute('main', [{ label: 'Pull…', run: pull }], { anchor: 'after', relativeTo: 'Update Project' });
  app.contribute('main', ['-', { label: 'Merge…', run: merge }, { label: 'Rebase…', run: rebase }], { anchor: 'after', relativeTo: 'Fetch' });
  app.contribute('main', [{ label: 'Reset HEAD…', enabled: (ctx) => !!ctx.headHash, run: reset }], { anchor: 'after', relativeTo: 'New Tag…' });
}
