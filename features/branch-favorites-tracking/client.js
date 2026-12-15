// Branch favorites: stores the stars that public/branches.js draws in the branches popup and the log branch tree.
export function install(app) {
  app.branchFavorites = {
    get: () => app.api('branchFavoritesGet'),
    set: (refname, on) => app.api('branchFavoritesSet', { refname, on }),
  };
}
