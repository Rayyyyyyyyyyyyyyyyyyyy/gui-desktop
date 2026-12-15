// The Push Commits dialog: outgoing commits, their files and diffs, an editable target, Push tags, and Force Push in the Push dropdown.

import type { CommitDetails, FileDiff } from '../../../git.ts';
import type { App } from '../../../public/core.ts';
import type { PushPreview } from '../server.ts';

export async function openPushDialog(app: App) {
  let preview = await app.api<PushPreview>('pushPreview'); // fails before any DOM when detached, unborn or remote-less
  let selected: string | null = null, seq = 0, confirming = false;
  const esc = app.esc;
  const title = `Push Commits to ${app.repo!.split('/').filter(Boolean).pop()}`; // features install only with a repo open

  const overlay = document.createElement('div');
  overlay.className = 'modal push-modal';
  overlay.innerHTML = `<div class="dialog push-dialog" role="dialog" aria-label="${esc(title)}" tabindex="-1"><div class="title">${esc(title)}</div>
    <div class="push-row"><span class="push-branch">${esc(preview.branch)}</span> → <select class="push-remote" aria-label="Remote">${preview.remotes.map((r) =>
      `<option${r === preview.remote ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select> : <input class="push-target" aria-label="Target branch" value="${esc(preview.target)}" autocomplete="off" spellcheck="false"><span class="push-new">New</span></div>
    <div class="push-panes"><div class="push-commits"></div><div class="push-files browser"></div></div>
    <div class="push-diff"></div>
    <div class="push-tags"><label class="check"><input type="checkbox" class="push-tags-on">Push tags</label><select class="push-tags-mode" aria-label="Tags to push"><option value="all">All</option><option value="current">Current Branch</option></select></div>
    <div class="buttons"><button type="button" data-cancel>Cancel</button><span class="push-split"><button type="button" class="primary" data-push>Push</button><button type="button" class="primary" data-more aria-label="Push options">▾</button></span></div></div>`;
  document.body.append(overlay);
  const $ = <E extends Element = HTMLElement>(s: string) => overlay.querySelector<E>(s)!;
  const close = () => overlay.remove();

  function render() {
    $('.push-new').hidden = !preview.isNew;
    $('.push-commits').innerHTML = preview.commits.map((c) => `<div class="push-commit${c.hash === selected ? ' selected' : ''}" data-hash="${esc(c.hash)}" title="${esc(c.hash)}">${esc(c.subject)}</div>`).join('') ||
      '<div class="dim pad">Nothing to push</div>';
  }

  async function refetch() {
    const target = $<HTMLInputElement>('.push-target').value, mine = ++seq;
    if (!target) return;
    const next = await app.api<PushPreview>('pushPreview', { remote: $<HTMLSelectElement>('.push-remote').value, target });
    if (mine !== seq || !overlay.isConnected) return; // a newer edit or a close won
    preview = next;
    render();
  }

  async function showCommit(hash: string) {
    selected = hash;
    render();
    $('.push-diff').innerHTML = '';
    const { files } = await app.api<CommitDetails>('commitDetails', { hash });
    if (selected !== hash) return;
    $('.push-files').innerHTML = files.map((f) => `<div class="file k-${esc(f.kind)}" data-path="${esc(f.path)}" title="${esc(f.path)}">${esc(f.path)}</div>`).join('');
  }

  async function showFile(row: HTMLElement) {
    for (const r of overlay.querySelectorAll('.push-files .file')) r.classList.toggle('selected', r === row);
    const hash = selected, diff = await app.api<FileDiff>('commitDiff', { hash, path: row.dataset.path });
    if (selected === hash) app.renderDiff($('.push-diff'), diff);
  }

  async function push(force: boolean) {
    const remote = $<HTMLSelectElement>('.push-remote').value, target = $<HTMLInputElement>('.push-target').value;
    const tags = $<HTMLInputElement>('.push-tags-on').checked ? $<HTMLSelectElement>('.push-tags-mode').value : 'none';
    if (force) {
      confirming = true;
      const ok = await app.dialog({
        title: 'Force Push',
        message: `You're going to force push to ${remote}/${target}. It may overwrite commits at the remote. Are you sure you want to proceed?`,
        ok: 'Force Push',
      }).finally(() => { confirming = false; });
      if (!ok) return $('.push-dialog').focus();
    }
    close();
    try {
      await app.api('pushRun', { remote, target, tags, force });
    } finally {
      await app.refresh();
    }
  }

  overlay.addEventListener('click', app.run(async (e: MouseEvent) => {
    const b = (e.target as Element).closest('button');
    if (b?.hasAttribute('data-cancel')) return close();
    if (b?.hasAttribute('data-push')) return push(false);
    if (b?.hasAttribute('data-more')) {
      const r = b.getBoundingClientRect();
      return app.openMenu(app.resolve([{ label: 'Force Push', run: () => push(true) }], {}), r.left, r.bottom + 2);
    }
    const commit = (e.target as Element).closest<HTMLElement>('.push-commit');
    if (commit) return showCommit(commit.dataset.hash!); // every commit row has data-hash
    const file = (e.target as Element).closest<HTMLElement>('.push-files .file');
    if (file) return showFile(file);
  }));
  $('.push-target').addEventListener('input', app.run(refetch));
  $('.push-remote').addEventListener('change', app.run(refetch));
  // Sync: app.run defers to a microtask, too late for stopPropagation and preventDefault.
  overlay.addEventListener('keydown', (e) => {
    e.stopPropagation(); // app shortcuts (Escape, F7, ⌘⇧K) stay out of the dialog
    if (confirming) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'Enter' && e.metaKey) { e.preventDefault(); app.run(push)(false); }
  });

  render();
  $('[data-push]').focus();
}
