// Branch favorites: stores the stars that public/branches.ts draws in the branches popup and the log branch tree.
import type { App } from '../../public/core.ts';

export function install(app: App) {
  app.branchFavorites = {
    get: () => app.api('branchFavoritesGet'),
    set: (refname, on) => app.api('branchFavoritesSet', { refname, on }),
  };
}
