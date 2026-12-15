// Commit Message History (WebStorm Vcs.ShowMessageHistory): ⌥⌘↓ in the message box, or its toolbar button, lists recent messages.
import type { CommitDetails } from '../../git.ts';
import type { App } from '../../public/core.ts';

const MAX = 25;

export function install(app: App) {
  const session: string[] = []; // messages committed while this window is open, newest first
  let head: string | undefined; // HEAD at the last refresh: undefined before the first one, '' when unborn

  // A commit made here moves HEAD onto a child of the previous HEAD. Kept even after Undo Commit.
  app.onRefresh(async () => {
    const prev = head, now = app.state.head;
    head = now;
    if (prev === undefined || !now || now === prev) return;
    const c = await app.api<CommitDetails>('commitDetails', { hash: now });
    if ((c.parents[0] ?? '') === prev && c.body) session.unshift(c.body);
  });

  async function showHistory(box: Element) {
    const { messages } = await app.api<{ messages: string[] }>('commitMessageHistory');
    const all = [...new Set([...session, ...messages])].slice(0, MAX);
    const items = all.length
      ? all.map((m) => ({ label: m.split('\n')[0], run: () => { app.setMessage(m); app.focusMessage(); } }))
      : [{ label: 'No messages', enabled: false }];
    const r = box.getBoundingClientRect();
    app.openMenu(app.resolve(items, {}), r.left, r.bottom);
  }

  app.bindKey('message', 'Alt+Meta+ArrowDown', (e) => showHistory(e.target as Element));
  app.addMessageAction({
    id: 'history', title: 'Commit Message History', icon: '⏱',
    run: () => { app.focusMessage(); return showHistory(document.activeElement!); }, // focusMessage just focused the message box
  });
}
