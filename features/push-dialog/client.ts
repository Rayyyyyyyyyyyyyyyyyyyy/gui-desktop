// Push…: every core push entry point (toolbar, ⌘⇧K, Git ▸ Push…, Commit and Push) calls app.push, so replacing it opens the dialog.
import { openPushDialog } from './ui/dialog.ts';

export function install(app) {
  app.push = () => openPushDialog(app);
}
