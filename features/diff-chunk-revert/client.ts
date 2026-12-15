import type { App } from '../../public/core.ts';

// » Revert on a local hunk: reverts it at once (no confirm, as in WebStorm) and offers Undo for 10 s in a banner.
export function install(app: App) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  function offerUndo(path: string, patch: string) {
    clearTimeout(timer); // a newer revert replaces the banner, so only the latest can be undone
    const el = app.banner('chunk-revert', `Reverted a chunk of ${app.esc(path)} <button>Undo</button>`)!;
    timer = setTimeout(() => app.banner('chunk-revert', null), 10000);
    el.querySelector('button')!.onclick = app.run(async () => {
      clearTimeout(timer);
      app.banner('chunk-revert', null);
      try { await app.api('chunkRevertUndo', { path, patch }); } finally { await app.refresh(); }
    });
  }
  app.revertChunk = async (path, hunk) => {
    // The banner goes up before the refresh, so a failing refresh cannot lose the Undo.
    try { offerUndo(path, (await app.api<{ patch: string }>('chunkRevert', { path, hunk })).patch); } finally { await app.refresh(); }
  };
}
