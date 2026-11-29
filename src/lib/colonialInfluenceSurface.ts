/** Sparse compact-support metaballs. A single isosurface, never overlapping shells. */
export type InfluenceSource = { x: number; y: number; height: number; radius: number };
const STEP = 1.25;
const SUPPORT = 1.6;
const ISO = (1 - 1 / SUPPORT ** 2) ** 3;
// Integer packing covers the bounded galaxy: x/z ±166 plus 4.8 support,
// height ±2.45 plus support. Sparse cells never alias within these bounds.
const pack = (x: number, y: number, z: number) => ((x + 256) * 32 + y + 16) * 512 + z + 256;
const unpack = (key: number) => [
  Math.floor(key / 16384) - 256,
  (Math.floor(key / 512) % 32) - 16,
  (key % 512) - 256,
];
const kernel = (distance2: number, support2: number) =>
  support2 > 0 ? Math.max(0, 1 - distance2 / support2) ** 3 : 0;
export function influenceField(sources: InfluenceSource[], x: number, y: number, z?: number) {
  return sources.reduce(
    (sum, c) =>
      sum +
      kernel(
        (x - c.x / 14) ** 2 + (y - c.y / 14) ** 2 + (z === undefined ? 0 : (z - c.height) ** 2),
        ((c.radius / 14) * SUPPORT) ** 2,
      ),
    0,
  );
}
export const INFLUENCE_ISO = ISO;
function field(sources: InfluenceSource[], flat: boolean, step = STEP) {
  const values = new Map<number, number>();
  for (const c of sources) {
    if (c.radius < 0.01) continue;
    const x = c.x / 14,
      y = flat ? 0 : c.height,
      z = c.y / 14,
      support = (c.radius / 14) * SUPPORT,
      r2 = support ** 2;
    for (let ix = Math.floor((x - support) / step); ix <= Math.ceil((x + support) / step); ix++)
      for (
        let iy = flat ? 0 : Math.floor((y - support) / step);
        iy <= (flat ? 0 : Math.ceil((y + support) / step));
        iy++
      )
        for (let iz = Math.floor((z - support) / step); iz <= Math.ceil((z + support) / step); iz++) {
          const v = kernel((ix * step - x) ** 2 + (iy * step - y) ** 2 + (iz * step - z) ** 2, r2);
          if (v > 0) {
            const key = pack(ix, iy, iz);
            values.set(key, (values.get(key) ?? 0) + v);
          }
        }
  }
  // Only cells adjacent to a nonzero sample need visiting. No galaxy-size cube.
  const cells = new Set<number>();
  for (const key of values.keys()) {
    const [x, y, z] = unpack(key);
    for (let dx = -1; dx <= 0; dx++)
      for (let dy = flat ? 0 : -1; dy <= 0; dy++)
        for (let dz = -1; dz <= 0; dz++) cells.add(pack(x + dx, y + dy, z + dz));
  }
  return { values, cells };
}
type Point = number[];
const interpolate = (a: Point, b: Point, va: number, vb: number) => {
  const t = (ISO - va) / (vb - va);
  return a.map((v, i) => v + (b[i] - v) * t);
};
const corners = [
  [0, 0, 0],
  [1, 0, 0],
  [1, 1, 0],
  [0, 1, 0],
  [0, 0, 1],
  [1, 0, 1],
  [1, 1, 1],
  [0, 1, 1],
];
const tetrahedra = [
  [0, 5, 1, 6],
  [0, 1, 2, 6],
  [0, 2, 3, 6],
  [0, 3, 7, 6],
  [0, 7, 4, 6],
  [0, 4, 5, 6],
];
export function influenceSurface(sources: InfluenceSource[]) {
  const step = sources.length > 32 ? 2 : STEP;
  const { values, cells } = field(sources, false, step),
    vertices: number[] = [];
  for (const key of cells) {
    const base = unpack(key),
      coords = corners.map((c) => c.map((v, i) => base[i] + v));
    const vs = coords.map((c) => values.get(pack(c[0], c[1], c[2])) ?? 0);
    if (vs.every((v) => v < ISO) || vs.every((v) => v >= ISO)) continue;
    const points = coords.map((c) => c.map((v) => v * step));
    for (const tetra of tetrahedra) {
      const inside = tetra.filter((i) => vs[i] >= ISO),
        outside = tetra.filter((i) => vs[i] < ISO);
      if (!inside.length || !outside.length) continue;
      const edge = (a: number, b: number) => interpolate(points[a], points[b], vs[a], vs[b]);
      const triangle = (a: Point, b: Point, c: Point) => {
        // Orient every face outwards (from high to low density), so only the
        // outer skin is drawn even in transparent rendering.
        const centerIn = points[inside[0]],
          centerOut = points[outside[0]];
        const ab = b.map((v, i) => v - a[i]),
          ac = c.map((v, i) => v - a[i]);
        const normal = [
          ab[1] * ac[2] - ab[2] * ac[1],
          ab[2] * ac[0] - ab[0] * ac[2],
          ab[0] * ac[1] - ab[1] * ac[0],
        ];
        const dot = normal.reduce((n, v, i) => n + v * (centerOut[i] - centerIn[i]), 0);
        vertices.push(...a, ...(dot >= 0 ? b : c), ...(dot >= 0 ? c : b));
      };
      if (inside.length === 1) {
        const a = inside[0];
        triangle(...(outside.map((b) => edge(a, b)) as [Point, Point, Point]));
      } else if (outside.length === 1) {
        const a = outside[0];
        triangle(...(inside.map((b) => edge(a, b)) as [Point, Point, Point]));
      } else {
        const [a, b] = inside,
          [c, d] = outside,
          p = edge(a, c),
          q = edge(a, d),
          r = edge(b, c),
          s = edge(b, d);
        triangle(p, q, r);
        triangle(q, s, r);
      }
    }
  }
  return new Float32Array(vertices);
}
/** Marching triangles + closed quadratic paths; no internal colony rings. */
export function influenceContour(sources: InfluenceSource[]) {
  const { values, cells } = field(sources, true);
  const segments: [Point, Point][] = [];
  for (const key of cells) {
    const [x, , z] = unpack(key),
      coords = [
        [x, 0, z],
        [x + 1, 0, z],
        [x + 1, 0, z + 1],
        [x, 0, z + 1],
      ];
    const vs = coords.map((c) => values.get(pack(c[0], 0, c[2])) ?? 0);
    for (const tri of [
      [0, 1, 2],
      [0, 2, 3],
    ]) {
      const hits: Point[] = [];
      for (let j = 0; j < 3; j++) {
        const a = tri[j],
          b = tri[(j + 1) % 3];
        if (vs[a] >= ISO !== vs[b] >= ISO)
          hits.push(
            interpolate(
              [coords[a][0] * STEP * 14, coords[a][2] * STEP * 14],
              [coords[b][0] * STEP * 14, coords[b][2] * STEP * 14],
              vs[a],
              vs[b],
            ),
          );
      }
      if (hits.length === 2) segments.push(hits as [Point, Point]);
    }
  }
  const pointKey = (p: Point) => p.map((v) => v.toFixed(4)).join('/');
  const edges = new Map<string, number[]>();
  segments.forEach((segment, i) =>
    segment.forEach((p) => {
      const key = pointKey(p),
        rows = edges.get(key) ?? [];
      rows.push(i);
      edges.set(key, rows);
    }),
  );
  const used = new Set<number>();
  let path = '';
  const fmt = (p: Point) => p.map((v) => v.toFixed(3)).join(',');
  for (let i = 0; i < segments.length; i++) {
    if (used.has(i)) continue;
    const loop = [segments[i][0]],
      start = pointKey(loop[0]);
    let current = segments[i][1];
    used.add(i);
    while (pointKey(current) !== start) {
      loop.push(current);
      const next = edges.get(pointKey(current))?.find((j) => !used.has(j));
      if (next === undefined) break;
      used.add(next);
      const [a, b] = segments[next];
      current = pointKey(a) === pointKey(current) ? b : a;
    }
    if (loop.length < 3) continue;
    const mid = (a: Point, b: Point) => a.map((v, i) => (v + b[i]) / 2);
    path += `M${fmt(mid(loop[loop.length - 1], loop[0]))}`;
    loop.forEach((p, j) => {
      path += `Q${fmt(p)} ${fmt(mid(p, loop[(j + 1) % loop.length]))}`;
    });
    path += 'Z';
  }
  return path;
}
