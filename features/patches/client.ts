// Patches: Create Patch from Local Changes… (Changes menu, Git ▸ Patch), Create Patch… (log menu),
// Apply Patch… and Apply Patch from Clipboard… (Git ▸ Patch), each applied after an Apply Patch preview.
import type { App } from '../../public/core.ts';
import type { PatchFile } from './server.ts';

export function install(app: App) {
  function download(name: string, text: string) {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/x-patch' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000); // the download reads the blob after click returns
  }

  async function createLocal(paths: string[]) {
    download('local-changes.patch', (await app.api<{ patch: string }>('patchLocal', { paths })).patch);
  }

  const checked = () => [...app.state.sel].filter(([, s]) => s.on).map(([p]) => p);

  // Resolves to the picked file's text, or null when the picker is cancelled.
  const pickFile = () => new Promise<string | null>((resolve, reject) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.patch,.diff' });
    input.onchange = () => (input.files?.[0] ? input.files[0].text().then(resolve, reject) : resolve(null));
    input.oncancel = () => resolve(null);
    input.click();
  });

  async function apply(patch: string | null) {
    if (patch == null) return;
    const { files } = await app.api<{ files: PatchFile[] }>('patchCheck', { patch });
    const count = (n: number | null) => (n == null ? 'bin' : n);
    const message = files.map((f) => `${f.path} +${count(f.added)} −${count(f.removed)}`).join('\n');
    if (!await app.dialog({ title: 'Apply Patch', message, ok: 'Apply' })) return;
    try { await app.api('patchApply', { patch }); } finally { await app.refresh(); }
  }

  app.contribute('change', [
    { label: 'Create Patch from Local Changes…', enabled: (ctx) => ctx.files.length > 0, run: (ctx) => createLocal(ctx.files.map((f) => f.path)) },
  ], { anchor: 'before', relativeTo: 'Copy as Patch to Clipboard' });

  app.contribute('commit', [{
    label: 'Create Patch…',
    run: async (ctx) => {
      // Core builds ctx before its deferred selectCommit runs, so a right-clicked unselected row comes with an empty selection.
      const sel = ctx.selectedCommits.some((c) => c.hash === ctx.commit.hash) ? ctx.selectedCommits : [ctx.commit];
      const hashes = sel.map((c) => c.hash);
      download(`${hashes[0].slice(0, 8)}.patch`, (await app.api<{ patch: string }>('patchCommits', { hashes })).patch);
    },
  }], { anchor: 'after', relativeTo: 'Copy Revision Number' });

  app.contribute('main', ['-', { label: 'Patch', items: [
    { label: 'Create Patch from Local Changes…', enabled: () => checked().length > 0, run: () => createLocal(checked()) },
    { label: 'Apply Patch…', run: async () => apply(await pickFile()) },
    { label: 'Apply Patch from Clipboard…', run: async () => apply(await navigator.clipboard.readText()) },
  ] }], { anchor: 'after', relativeTo: 'New Tag…' });
}
