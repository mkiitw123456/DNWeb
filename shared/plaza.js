// Foot positions on a 480 × 270 logical map.
export function walkable(x, y) {
  return (
    Number.isInteger(x) &&
    Number.isInteger(y) &&
    x >= 44 &&
    x <= 436 &&
    y >= 126 &&
    y <= 242 &&
    !((x - 240) ** 2 / 41 ** 2 + (y - 177) ** 2 / 22 ** 2 < 1) &&
    !(x < 112 && y > 200) &&
    !(x > 376 && y > 208) &&
    !(x > 348 && y < 147)
  );
}
export const positionKey = (x, y) => y * 2048 + x;
export function route(x, y, tx, ty, occupied = new Set(), allowed = walkable) {
  const key = positionKey;
  const prev = new Map([[key(x, y), null]]),
    queue = [[x, y]];
  let best,
    distance = Infinity;
  for (const [a, b] of queue) {
    const d = (tx - a) ** 2 + (ty - b) ** 2;
    if (d < distance && !occupied.has(key(a, b))) {
      distance = d;
      best = [a, b];
      if (!d) break;
    }
    for (const [i, j] of [
      [8, 0],
      [-8, 0],
      [0, 8],
      [0, -8],
      [8, 8],
      [8, -8],
      [-8, 8],
      [-8, -8],
    ]) {
      const u = a + i,
        v = b + j,
        k = key(u, v);
      if (!allowed(u, v) || prev.has(k) || occupied.has(k)) continue;
      prev.set(k, [a, b]);
      queue.push([u, v]);
    }
  }
  const path = [];
  while (best && prev.get(key(...best))) {
    path.push(best);
    best = prev.get(key(...best));
  }
  return path.reverse();
}
