// Diff display modes: keeps the diff toolbar settings in the global settings and lets the viewer expand unchanged fragments.

// Legal DiffView values, default first. Settings are global, so a stored value is parsed field by field: an illegal field gets its default.
const LEGAL = { viewer: ['side-by-side', 'unified'], whitespace: ['none', 'trim', 'all'], highlight: ['words', 'lines'], collapse: [true, false] };
export const parseView = (v) => Object.fromEntries(Object.entries(LEGAL).map(([k, ok]) => [k, ok.includes(v?.[k]) ? v[k] : ok[0]]));

export function install(app) {
  const set = app.setDiffView;
  app.setDiffView = (partial) => { set(partial); return app.settings.set('diffDisplay', app.diffView); };
  app.diffText = async (path) => (await app.api('diffDisplayText', { path })).text;
  let loaded = false;
  app.onRefresh(async () => {
    if (loaded) return;
    loaded = true;
    set(parseView(await app.settings.get('diffDisplay')));
  });
}
