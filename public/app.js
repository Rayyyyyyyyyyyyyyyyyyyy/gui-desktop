// Boot: wire the toolbar and keymap, then load the repo.
import { $, repo, api, run, refresh } from './core.js';
import './components.js';
import { commit, push, rollback, focusMessage } from './changes.js';
import { renderDiffPane, jumpHunk } from './diff.js';
import './log.js';
import './branches.js';

const op = (name) => run(async () => { await api(name); await refresh(); });

$('fetchBtn').addEventListener('click', op('fetch'));
$('pullBtn').addEventListener('click', op('pull'));
$('pushBtn').addEventListener('click', run(push));
$('commitFocusBtn').addEventListener('click', focusMessage);
$('errorClose').addEventListener('click', () => { $('errorBar').hidden = true; });

// IntelliJ keymap (macOS). Codes, not keys, because ⌥ changes e.key.
document.addEventListener('keydown', (e) => {
  if (!repo) return;
  if (e.key === 'Escape') { $('branchPopup').hidden = true; return; }
  if (e.key === 'F7') { e.preventDefault(); jumpHunk(e.shiftKey ? -1 : 1); return; }
  if (!e.metaKey) return;
  const action = {
    Enter: e.target === $('message') && (() => run(commit)(false)),
    KeyK: e.shiftKey ? run(push) : focusMessage,
    KeyT: op('pull'),
    KeyR: run(refresh),
    KeyZ: e.altKey && run(rollback),
    Digit0: () => { $('commitPane').hidden = !$('commitPane').hidden; },
    Digit9: () => { $('gitPane').hidden = !$('gitPane').hidden; },
  }[e.code];
  if (!action) return;
  e.preventDefault();
  action();
});

if (repo) {
  document.title = $('repoName').textContent = repo.split('/').filter(Boolean).pop();
  window.addEventListener('focus', run(refresh));
  renderDiffPane();
  run(refresh)();
} else {
  $('workspace').hidden = true;
  for (const el of $('toolbar').children) el.hidden = true;
  $('empty').hidden = false;
}
