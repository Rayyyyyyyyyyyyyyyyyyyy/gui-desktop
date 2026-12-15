// Boot: wire the toolbar and keymap, install the features, then load the repo.
import { $, repo, api, run, refresh, app, ctx, bindKey, showError } from './core.ts';
import { openMenu } from './components.ts';
import { rollback, focusMessage } from './changes.ts';
import { renderDiffPane, jumpHunk } from './diff.ts';
import './log.ts';
import './branches.ts';
import { resolve, MENUS, installing } from './menu.ts';

const op = (name) => async () => { await api(name); await refresh(); };

$('gitMenuBtn').addEventListener('click', (e) => {
  const r = e.currentTarget.getBoundingClientRect();
  openMenu(resolve(MENUS.main, ctx()), r.left, r.bottom + 2);
});
$('fetchBtn').addEventListener('click', run(op('fetch')));
$('pullBtn').addEventListener('click', run(op('pull')));
$('pushBtn').addEventListener('click', run(() => app.push()));
$('commitFocusBtn').addEventListener('click', focusMessage);
$('errorClose').addEventListener('click', () => { $('errorBar').hidden = true; });

// IntelliJ keymap (macOS).
bindKey('global', 'Escape', () => { $('branchPopup').hidden = true; });
bindKey('global', 'F7', () => jumpHunk(1));
bindKey('global', 'Shift+F7', () => jumpHunk(-1));
bindKey('global', 'Meta+KeyK', focusMessage);
bindKey('global', 'Shift+Meta+KeyK', () => app.push());
bindKey('global', 'Meta+KeyT', op('pull'));
bindKey('global', 'Meta+KeyR', refresh);
bindKey('global', 'Alt+Meta+KeyZ', () => rollback());
bindKey('global', 'Meta+Digit0', () => { $('commitPane').hidden = !$('commitPane').hidden; });
bindKey('global', 'Meta+Digit9', () => { $('gitPane').hidden = !$('gitPane').hidden; });

// Each feature installs once, after core UI init and before the first refresh. A failing one is reported and skipped.
async function installFeatures() {
  const list = await (await fetch('/features.json')).json();
  const mods = await Promise.allSettled(list.map((f) => f.client && import(f.client)));
  for (const [i, f] of list.entries()) {
    try {
      if (f.css) document.head.append(Object.assign(document.createElement('link'), { rel: 'stylesheet', href: f.css }));
      if (mods[i].status === 'rejected') throw mods[i].reason;
      installing.name = f.name;
      await mods[i].value?.install(app);
      installing.name = 'core';
    } catch (e) {
      installing.name = 'core';
      showError(new Error(`Feature ${f.name} failed to load: ${e?.message ?? e}`));
    }
  }
}

if (repo) {
  document.title = $('repoName').textContent = repo.split('/').filter(Boolean).pop();
  renderDiffPane();
  await installFeatures().catch(showError);
  window.addEventListener('focus', run(refresh));
  await refresh().catch(showError);
} else {
  $('workspace').hidden = true;
  for (const el of $('toolbar').children) el.hidden = true;
  $('empty').hidden = false;
}
// Booted: features installed and the first refresh done (or failed). Tests wait for this.
document.documentElement.dataset.ready = '';
