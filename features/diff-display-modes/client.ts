import type { App } from '../../public/core.ts';
import type { DiffView } from '../../public/diffmodel.ts';

// Diff display modes: keeps the diff toolbar settings in the global settings and lets the viewer expand unchanged fragments.

// Legal DiffView values, default first. Settings are global, so a stored value is parsed field by field: an illegal field gets its default.
const LEGAL: Record<keyof DiffView, unknown[]> = { viewer: ['side-by-side', 'unified'], whitespace: ['none', 'trim', 'all'], highlight: ['words', 'lines'], collapse: [true, false] };
// Every field is one of LEGAL's values, which are DiffView's.
export const parseView = (v: Record<string, unknown> | undefined) => Object.fromEntries(Object.entries(LEGAL).map(([k, ok]) => [k, ok.includes(v?.[k]) ? v?.[k] : ok[0]])) as unknown as DiffView;

export function install(app: App) {
  const set = app.setDiffView;
  app.setDiffView = (partial) => { set(partial); return app.settings.set('diffDisplay', app.diffView); };
  app.diffText = async (path) => (await app.api<{ text: string | null }>('diffDisplayText', { path })).text;
  let loaded = false;
  app.onRefresh(async () => {
    if (loaded) return;
    loaded = true;
    set(parseView(await app.settings.get<Record<string, unknown>>('diffDisplay')));
  });
}
