// The branches popup as data: speed search, prefix groups and the row list that rendering and ↑/↓ both walk.
// Pure: no imports, no DOM, so it loads in node for tests.

// Indexes of text's characters that match query, case-insensitive: the first contiguous run if any, else a greedy subsequence. null when none.
export function speedMatch(query, text) {
  const q = query.toLowerCase(), t = text.toLowerCase();
  const at = t.indexOf(q);
  if (at >= 0) return [...q].map((_, k) => at + k);
  const out = [];
  let i = 0;
  for (const c of q) {
    i = t.indexOf(c, i);
    if (i < 0) return null;
    out.push(i++);
  }
  return out;
}

// Consecutive names sharing a first '/' segment form one group, in input order. A name with no '/' stands alone with prefix null.
export function groupByPrefix(names) {
  const groups = [];
  for (const name of names) {
    const slash = name.indexOf('/');
    const prefix = slash > 0 ? name.slice(0, slash) : null;
    const last = groups.at(-1);
    if (prefix && last?.prefix === prefix) last.items.push(name);
    else groups.push({ prefix, items: [name] });
  }
  return groups;
}

// data: { actions: [{ label, enabled }], branches: [{ name, remote }], current, recent: string[], tags: string[] }.
// toggled: group keys the user flipped from their default (collapsed, or expanded when holding the current branch).
// Row: { type: 'action' | 'head' | 'group' | 'branch' | 'tag', key, label, name?, match?, depth: 0 | 1, open?, disabled? }, in display order.
export function popupRows({ actions, branches, current, recent, tags }, query, toggled) {
  const rows = [];
  // offset: label is name minus its group prefix, so match indexes shift left and the prefix part drops.
  const leaf = (type, key, name, label = name, depth = 0, offset = 0) => {
    const m = speedMatch(query, name);
    return m ? [{ type, key, label, name, match: m.map((i) => i - offset).filter((i) => i >= 0), depth }] : [];
  };
  const grouped = (scope, names) => groupByPrefix(names).flatMap(({ prefix, items }) => {
    if (!prefix) return leaf('branch', `${scope}:${items[0]}`, items[0]);
    const children = items.flatMap((n) => leaf('branch', `${scope}:${n}`, n, n.slice(prefix.length + 1), 1, prefix.length + 1));
    if (!children.length) return [];
    const key = `group:${scope}:${prefix}`;
    const open = !!query || items.includes(current) !== toggled.has(key);
    return [{ type: 'group', key, label: prefix, depth: 0, open }, ...(open ? children : [])];
  });
  const section = (title, items) => {
    if (items.length) rows.push({ type: 'head', key: `head:${title}`, label: title, depth: 0 }, ...items);
  };
  for (const a of actions) {
    const m = speedMatch(query, a.label);
    if (m) rows.push({ type: 'action', key: `action:${a.label}`, label: a.label, match: m, depth: 0, disabled: !a.enabled });
  }
  section('Recent', recent.flatMap((n) => leaf('branch', `recent:${n}`, n)));
  section('Local', grouped('local', branches.filter((b) => !b.remote).map((b) => b.name)));
  section('Remote', grouped('remote', branches.filter((b) => b.remote).map((b) => b.name)));
  section('Tags', tags.flatMap((t) => leaf('tag', `tag:${t}`, t)));
  return rows;
}
