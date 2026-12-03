// Placement link pairs are not consistently ordered and branches also have
// incoming links. Build an undirected graph before choosing a start-to-end path.
export function coursePath(positions, links) {
  const graph = positions.map(() => new Set());
  links.forEach((pair, i) =>
    pair.forEach((j) => {
      if (j < 0) return;
      if (!graph[j]) throw Error("Course route link outside table");
      graph[i].add(j);
      graph[j].add(i);
    }),
  );
  const terminal = links
    .map((pair, i) => (pair.includes(-1) ? i : -1))
    .filter((i) => i > 0)
    .at(-1);
  if (terminal === undefined) throw Error("Course terminal not found");
  const distances = positions.map(() => Infinity),
    previous = positions.map(() => -1),
    done = new Set();
  distances[0] = 0;
  for (let step = 0; step < positions.length; step++) {
    let i = -1;
    for (let j = 0; j < positions.length; j++)
      if (!done.has(j) && (i < 0 || distances[j] < distances[i])) i = j;
    if (i < 0 || !Number.isFinite(distances[i])) break;
    if (i === terminal) break;
    done.add(i);
    for (const j of graph[i]) {
      const cost =
        distances[i] +
        Math.hypot(...positions[i].map((v, k) => v - positions[j][k]));
      if (cost < distances[j]) {
        distances[j] = cost;
        previous[j] = i;
      }
    }
  }
  if (!Number.isFinite(distances[terminal]))
    throw Error("Course terminal unreachable");
  const path = [terminal];
  while (path.at(-1) !== 0) {
    const p = previous[path.at(-1)];
    if (p < 0 || path.length > positions.length)
      throw Error("Invalid route chain");
    path.push(p);
  }
  return path.reverse();
}
