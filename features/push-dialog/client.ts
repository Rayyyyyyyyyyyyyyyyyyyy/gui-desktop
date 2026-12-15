// Push…: every core push entry point (toolbar, ⌘⇧K, Git ▸ Push…, Commit and Push) calls app.push, so replacing it opens the dialog.
import { openPushDialog } from './ui/dialog.ts';
import type { App } from '../../public/core.ts';

export function install(app: App) {
  app.push = () => openPushDialog(app);
}
