// Replaces the same item again, which must fail.
import type { App } from '../../../../../public/core.ts';

export function install(app: App) {
  app.contribute('commit', [{ label: 'Reword Two…' }], { anchor: 'replace', relativeTo: 'Edit Commit Message…' });
}
