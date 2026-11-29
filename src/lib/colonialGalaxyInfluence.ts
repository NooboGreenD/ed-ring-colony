import { Delaunay } from 'd3-delaunay';
import { GALAXY } from './colonialGalaxyMap.ts';
import type { PublicSector } from './colonialGalaxy.ts';
type Point = [number, number];
let diagram: ReturnType<Delaunay<number>['voronoi']> | undefined;
const cells = new Map<number, Point[]>();
function voronoi() {
  return (diagram ??= Delaunay.from(
    GALAXY.map((s) => s.id),
    (id) => GALAXY[id].x,
    (id) => GALAXY[id].y,
  ).voronoi([-2400, -2400, 2400, 2400]));
}
/** Voronoi against ALL systems, including neutral ones: a lone colony cannot
 * paint half a galaxy. Clip unbounded rim/gap cells to a small local footprint. */
export function influenceCell(id: number): Point[] {
  if (cells.has(id)) return cells.get(id)!;
  let polygon = (voronoi().cellPolygon(id) ?? []).slice(0, -1) as Point[];
  const star = GALAXY[id],
    cap = 42;
  for (const [axis, bound, sign] of [
    [0, star.x - cap, 1],
    [0, star.x + cap, -1],
    [1, star.y - cap, 1],
    [1, star.y + cap, -1],
  ] as const) {
    const result: Point[] = [];
    for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i],
        b = polygon[(i + 1) % polygon.length];
      const insideA = (a[axis] - bound) * sign >= -1e-8,
        insideB = (b[axis] - bound) * sign >= -1e-8;
      if (insideA) result.push(a);
      if (insideA !== insideB) {
        const t = (bound - a[axis]) / (b[axis] - a[axis]);
        result.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
      }
    }
    polygon = result;
  }
  cells.set(id, polygon);
  return polygon;
}
const key = (p: Point) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;
export type InfluenceLabel = { id: number; x: number; y: number; name: string; color: number; count: number };
export type InfluenceRegion = {
  color: number;
  name: string;
  own: boolean;
  count: number;
  path: string;
  borderPath: string;
  triangles: Float32Array;
  lines: Float32Array;
  labels: InfluenceLabel[];
};
// The wire array changes on every clock poll. Reuse geometry until PUBLIC
// ownership/name/color changes (and between 2D and 3D), not on stock/tick updates.
let lastKey = '';
let lastRegions: InfluenceRegion[] = [];
export function buildInfluence(sectors: PublicSector[]): InfluenceRegion[] {
  const owners = new Map<number, PublicSector[]>();
  for (const s of sectors)
    if (s.relation !== 'neutral') {
      const group = owners.get(s.color) ?? [];
      group.push(s);
      owners.set(s.color, group);
    }
  const signature = JSON.stringify(
    [...owners].map(([color, rows]) => [color, rows[0].name, rows[0].relation, rows.map((s) => s.id)]),
  );
  if (signature === lastKey) return lastRegions;
  lastKey = signature;
  return (lastRegions = [...owners]
    .sort(([a], [b]) => a - b)
    .map(([color, owned]) => {
      const triangles: number[] = [],
        edges = new Map<string, [Point, Point]>();
      let path = '';
      for (const s of owned) {
        const polygon = influenceCell(s.id);
        if (polygon.length < 3) continue;
        path += `M${polygon.map((p) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`).join('L')}Z`;
        for (let i = 0; i < polygon.length; i++) {
          const a = polygon[i],
            b = polygon[(i + 1) % polygon.length],
            ka = key(a),
            kb = key(b),
            edge = ka < kb ? `${ka}/${kb}` : `${kb}/${ka}`;
          // Shared edges between the SAME player's cells disappear. Rival/neutral
          // edges remain exact boundaries; disconnected outposts are never bridged.
          if (edges.has(edge)) edges.delete(edge);
          else edges.set(edge, [a, b]);
        }
        for (let i = 1; i < polygon.length - 1; i++)
          for (const p of [polygon[0], polygon[i], polygon[i + 1]])
            triangles.push(p[0] / 14, -0.95, p[1] / 14);
      }
      const lines: number[] = [];
      let borderPath = '';
      for (const [a, b] of edges.values()) {
        borderPath += `M${a[0].toFixed(4)},${a[1].toFixed(4)}L${b[0].toFixed(4)},${b[1].toFixed(4)}`;
        lines.push(a[0] / 14, -0.9, a[1] / 14, b[0] / 14, -0.9, b[1] / 14);
      }
      const own = owned[0].relation === 'own',
        name = own ? 'Ваши владения' : owned[0].name;
      const remaining = new Set(owned.map((s) => s.id)),
        components: number[][] = [];
      while (remaining.size) {
        const root = remaining.values().next().value!;
        remaining.delete(root);
        const queue = [root];
        for (let i = 0; i < queue.length; i++)
          for (const n of voronoi().neighbors(queue[i])) if (remaining.delete(n)) queue.push(n);
        components.push(queue);
      }
      const labels = components
        .sort((a, b) => b.length - a.length || a[0] - b[0])
        .slice(0, 3)
        .map((ids) => {
          const center = ids.reduce(
            (p, id) => ({ x: p.x + GALAXY[id].x / ids.length, y: p.y + GALAXY[id].y / ids.length }),
            { x: 0, y: 0 },
          );
          const id = ids.reduce(
            (best, id) =>
              (GALAXY[id].x - center.x) ** 2 + (GALAXY[id].y - center.y) ** 2 <
              (GALAXY[best].x - center.x) ** 2 + (GALAXY[best].y - center.y) ** 2
                ? id
                : best,
            ids[0],
          );
          return { id, x: GALAXY[id].x, y: GALAXY[id].y, name, color, count: ids.length };
        });
      return {
        color,
        name,
        own,
        count: owned.length,
        path,
        borderPath,
        triangles: new Float32Array(triangles),
        lines: new Float32Array(lines),
        labels,
      };
    }));
}
