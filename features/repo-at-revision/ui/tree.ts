// Turns the flat `{ path, type, object }[]` of a commit into nested nodes, folders first, each sorted by name.
// Folder: { name, path, children }. File: { name, path, entry }.
export function buildTree(entries) {
  const root = { children: [] };
  for (const entry of entries) {
    const parts = entry.path.split('/');
    let dir = root;
    parts.slice(0, -1).forEach((name, i) => {
      let next = dir.children.find((c) => c.children && c.name === name);
      if (!next) dir.children.push(next = { name, path: parts.slice(0, i + 1).join('/'), children: [] });
      dir = next;
    });
    dir.children.push({ name: parts.at(-1), path: entry.path, entry });
  }
  const sort = (nodes) => {
    nodes.sort((a, b) => !a.children - !b.children || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const n of nodes) if (n.children) sort(n.children);
    return nodes;
  };
  return sort(root.children);
}
