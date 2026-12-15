// Turns the flat `{ path, type, object }[]` of a commit into nested nodes, folders first, each sorted by name.
// Folder: { name, path, children }. File: { name, path, entry }.
import type { TreeEntry } from '../server.ts';

interface Folder { name: string; path: string; children: TreeNode[] }
export type TreeNode = Folder | { name: string; path: string; entry: TreeEntry; children?: undefined };

export function buildTree(entries: TreeEntry[]) {
  const root: { children: TreeNode[] } = { children: [] };
  for (const entry of entries) {
    const parts = entry.path.split('/');
    let dir = root;
    parts.slice(0, -1).forEach((name, i) => {
      let next = dir.children.find((c): c is Folder => !!c.children && c.name === name);
      if (!next) dir.children.push(next = { name, path: parts.slice(0, i + 1).join('/'), children: [] });
      dir = next;
    });
    dir.children.push({ name: parts.at(-1)!, path: entry.path, entry }); // split returns at least one part
  }
  const sort = (nodes: TreeNode[]): TreeNode[] => {
    nodes.sort((a, b) => Number(!a.children) - Number(!b.children) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const n of nodes) if (n.children) sort(n.children);
    return nodes;
  };
  return sort(root.children);
}
