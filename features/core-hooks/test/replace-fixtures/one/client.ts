// Replaces Edit Commit Message… in the commit menu.
import type { App } from '../../../../../public/core.ts';

export function install(app: App) {
  app.contribute('commit', [{ label: 'Reword One…' }], { anchor: 'replace', relativeTo: 'Edit Commit Message…' });
}
