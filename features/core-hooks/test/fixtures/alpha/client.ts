// Uses every core hook so hooks.e2e.ts can drive them from the page.
import type { App } from '../../../../../public/core.ts';
import type { MenuExtras } from '../../../../../public/menu.ts';

export function install(app: App) {
  const show = (id: string, text: string) => app.banner(id, `<span class="hook-${id}">${app.esc(text)}</span>`);
  // Open Browser Menu below passes a commit.
  app.contribute('changesBrowser', [{ label: 'Annotate', run: (ctx) => show('annotate', `${ctx.commit!.hash} ${ctx.files.map((f) => f.path)} ${!!ctx.app}`) }]);
  app.contribute('commit', [{ label: 'Reword Here…', run: () => {} }], { anchor: 'replace', relativeTo: 'Edit Commit Message…' });
  app.contribute('change', [{ label: (ctx) => `Group ${ctx.group}`, run: () => {} }]);
  app.contribute('main', [
    // No showFile: hooks.e2e.ts never runs Show Diff from this menu.
    { label: 'Open Browser Menu', run: (ctx) => ctx.app.openMenuById('changesBrowser', { commit: { hash: 'abc' }, files: [{ path: 'x.txt', kind: 'M' }] } as MenuExtras['changesBrowser'], 10, 10) },
    {
      label: 'Use Services',
      run: async (ctx) => {
        await ctx.app.settings.set('alpha.mode', { mode: 'unified' });
        show('services', `${ctx.app.use<() => string>('alpha.greet')?.()} ${ctx.app.use('missing')} ${JSON.stringify(await ctx.app.settings.get('alpha.mode'))}`);
      },
    },
    // hooks.e2e.ts sets alpha.other before it opens the app.
    { label: 'Open Other Repo', run: async (ctx) => ctx.app.openRepo((await ctx.app.settings.get<string>('alpha.other'))!) },
  ]);
  app.addChangesGroup({ id: 'conflicts', title: 'Merge Conflicts', order: 'first', checkable: false, match: (c) => c.path === 'conflict.txt' });
  app.addMessageAction({ id: 'history', title: 'Old Title', icon: '?', run: () => {} });
  app.addMessageAction({ id: 'history', title: 'Commit Message History', icon: '⏱', run: () => app.setMessage('fixup! Add login') });
  app.bindKey('message', 'Alt+Meta+ArrowDown', () => app.setMessage(`${app.getMessage()}!`));
  app.provide('alpha.greet', () => 'hello');
}
