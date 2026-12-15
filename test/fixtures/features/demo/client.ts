// Fixture feature: a Commit tool-window tab and a Git menu item placed after Update Project.
import type { App } from '../../../../public/core.ts';

export function install(app: App) {
  app.addTab('commit', { id: 'demo', title: 'Demo', render: (el) => { el.textContent = 'demo tab'; } });
  app.contribute('main', [{ label: 'Demo Action…', run: () => app.banner('demo', 'demo banner') }], { anchor: 'after', relativeTo: 'Update Project' });
}
