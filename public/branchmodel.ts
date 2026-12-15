// The branches popup as data: speed search, prefix groups and the row list that rendering and ↑/↓ both walk.
// Pure: no imports, no DOM, so it loads in node for tests.

import type { Branch } from '../git.ts';

/** A popup or tree row. 'new' is the popup's ＋ New branch row, which branches.ts adds. */
export interface PopupRow {
  type: 'action' | 'head' | 'group' | 'branch' | 'tag' | 'new';
  key: string; label: string; name?: string; match?: number[]; depth?: number; open?: boolean; disabled?: boolean;
}
type PopupBranch = Pick<Branch, 'name' | 'remote'>;
/** popupRows() input. */
export interface PopupData { actions: { label: string; enabled: boolean }[]; branches: PopupBranch[]; current: string; recent: string[]; tags: string[] }

// Indexes of text's characters that match query, case-insensitive: the first contiguous run if any, else a greedy subsequence. null when none.
export function speedMatch(query: string, text: string) {
  const q = query.toLowerCase(), t = text.toLowerCase();
  const at = t.indexOf(q);
  if (at >= 0) return [...q].map((_, k) => at + k);
  const out: number[] = [];
  let i = 0;
  for (const c of q) {
    i = t.indexOf(c, i);
    if (i < 0) return null;
    out.push(i++);
  }
  return out;
}

// Consecutive names sharing a first '/' segment form one group, in input order. A name with no '/' stands alone with prefix null.
export function groupByPrefix(names: string[]) {
  const groups: { prefix: string | null; items: string[] }[] = [];
  for (const name of names) {
    const slash = name.indexOf('/');
    const prefix = slash > 0 ? name.slice(0, slash) : null;
    const last = groups.at(-1);
    if (prefix && last?.prefix === prefix) last.items.push(name);
    else groups.push({ prefix, items: [name] });
  }
  return groups;
}

// git's %(upstream:track), such as '[ahead 1, behind 2]', as counts. null when there is nothing to compare with ('' or '[gone]').
export function parseTrack(track: string | undefined) {
  if (!track || track === '[gone]') return null;
  const n = (re: RegExp) => Number(re.exec(track)?.[1] ?? 0);
  return { incoming: n(/behind (\d+)/), outgoing: n(/ahead (\d+)/) };
}

// A favorite is a full ref name, so local dev and origin/dev stay distinct.
export const refName = (b: PopupBranch) => `refs/${b.remote ? 'remotes' : 'heads'}/${b.name}`;
export const isFavorite = (favorites: string[] | null, b: PopupBranch) => !!favorites?.includes(refName(b));

// Favorites in display order: main, then master (after the remote name for a remote branch), then by name.
function favoriteOrder(a: PopupBranch, b: PopupBranch) {
  const rank = (x: PopupBranch) => { const i = ['main', 'master'].indexOf(x.remote ? x.name.slice(x.name.indexOf('/') + 1) : x.name); return i < 0 ? 2 : i; };
  return rank(a) - rank(b) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
}

// data: { actions: [{ label, enabled }], branches: [{ name, remote }], current, recent: string[], tags: string[] }.
// toggled: group keys the user flipped from their default (collapsed, or expanded when holding the current branch).
// favorites: full ref names (refName). Favorite branches lead their section, outside prefix groups; names of missing branches are ignored.
// Row: { type: 'action' | 'head' | 'group' | 'branch' | 'tag', key, label, name?, match?, depth: 0 | 1, open?, disabled? }, in display order.
// The log branch tree uses the same rows with no actions, recent branches, tags or query.
export function popupRows({ actions, branches, current, recent, tags }: PopupData, query: string, toggled: Set<string>, favorites: string[] | null = []) {
  const rows: PopupRow[] = [];
  // offset: label is name minus its group prefix, so match indexes shift left and the prefix part drops.
  const leaf = (type: PopupRow['type'], key: string, name: string, label = name, depth = 0, offset = 0): PopupRow[] => {
    const m = speedMatch(query, name);
    return m ? [{ type, key, label, name, match: m.map((i) => i - offset).filter((i) => i >= 0), depth }] : [];
  };
  const grouped = (scope: string, names: string[]) => groupByPrefix(names).flatMap(({ prefix, items }): PopupRow[] => {
    if (!prefix) return leaf('branch', `${scope}:${items[0]}`, items[0]);
    const children = items.flatMap((n) => leaf('branch', `${scope}:${n}`, n, n.slice(prefix.length + 1), 1, prefix.length + 1));
    if (!children.length) return [];
    const key = `group:${scope}:${prefix}`;
    const open = !!query || items.includes(current) !== toggled.has(key);
    return [{ type: 'group', key, label: prefix, depth: 0, open }, ...(open ? children : [])];
  });
  const section = (title: string, items: PopupRow[]) => {
    if (items.length) rows.push({ type: 'head', key: `head:${title}`, label: title, depth: 0 }, ...items);
  };
  for (const a of actions) {
    const m = speedMatch(query, a.label);
    if (m) rows.push({ type: 'action', key: `action:${a.label}`, label: a.label, match: m, depth: 0, disabled: !a.enabled });
  }
  section('Recent', recent.flatMap((n) => leaf('branch', `recent:${n}`, n)));
  const scoped = (scope: string, list: PopupBranch[]) => {
    const favs = list.filter((b) => isFavorite(favorites, b)).sort(favoriteOrder);
    return [...favs.flatMap((b) => leaf('branch', `${scope}:${b.name}`, b.name)),
      ...grouped(scope, list.filter((b) => !favs.includes(b)).map((b) => b.name))];
  };
  section('Local', scoped('local', branches.filter((b) => !b.remote)));
  section('Remote', scoped('remote', branches.filter((b) => b.remote)));
  section('Tags', tags.flatMap((t) => leaf('tag', `tag:${t}`, t)));
  return rows;
}
