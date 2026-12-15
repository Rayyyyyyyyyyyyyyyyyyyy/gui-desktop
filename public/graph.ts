// Commit graph lane layout. Pure; shared by the browser and the tests.
// Each row: { col, edges: [x1, y1, x2, y2][] } with x in lane units and y in {0, .5, 1} of the row.
export function layout(commits) {
  let lanes = [];
  return commits.map((c) => {
    const before = lanes;
    let col = before.indexOf(c.hash);
    if (col < 0) col = before.indexOf(null);
    if (col < 0) col = before.length;
    const edges = [];
    before.forEach((h, i) => { if (h !== null) edges.push([i, 0, h === c.hash ? col : i, 0.5]); });
    const after = before.map((h) => (h === c.hash ? null : h));
    while (after.length <= col) after.push(null);
    c.parents.forEach((p, k) => {
      let slot = after.indexOf(p);
      if (slot < 0) {
        slot = k === 0 ? col : after.indexOf(null);
        if (slot < 0) slot = after.length;
        after[slot] = p;
      }
      edges.push([col, 0.5, slot, 1]);
    });
    before.forEach((h, i) => { if (h !== null && h !== c.hash) edges.push([i, 0.5, i, 1]); });
    while (after.length && after[after.length - 1] === null) after.pop();
    lanes = after;
    return { col, edges };
  });
}
