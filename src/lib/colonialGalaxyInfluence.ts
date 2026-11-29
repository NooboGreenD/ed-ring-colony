import { GALAXY } from './colonialGalaxyMap.ts';
import type { PublicSector } from './colonialGalaxy.ts';

/** Display radius only; never changes ownership, production or expansion range. */
export const INFLUENCE_RADIUS = 42;
export const INFLUENCE_WORLD_RADIUS = INFLUENCE_RADIUS / 14;
const TAU = Math.PI * 2;
const EPS = 1e-8;
export type InfluenceCircle = {
  id: number;
  x: number;
  y: number;
  height: number;
  radius: number;
  density: number;
  exposed: [number, number][];
};
export type InfluenceLabel = { id: number; x: number; y: number; name: string; color: number; count: number };
export type InfluenceRegion = {
  color: number;
  name: string;
  own: boolean;
  count: number;
  path: string;
  borderPath: string;
  circles: InfluenceCircle[];
  labels: InfluenceLabel[];
};
const fmt = (n: number) => n.toFixed(4);
function circlePath(c: InfluenceCircle) {
  const { x, y, radius: r } = c;
  return `M${fmt(x + r)},${fmt(y)}a${r},${r} 0 1 0 ${-2 * r},0a${r},${r} 0 1 0 ${2 * r},0Z`;
}
function arcPath(c: InfluenceCircle, start: number, end: number) {
  if (end - start >= TAU - EPS) return circlePath(c);
  const point = (a: number) => `${fmt(c.x + c.radius * Math.cos(a))},${fmt(c.y + c.radius * Math.sin(a))}`;
  return `M${point(start)}A${c.radius},${c.radius} 0 ${end - start > Math.PI ? 1 : 0} 1 ${point(end)}`;
}
// Reuse public geometry between 2D/3D and clock-only snapshots. No private IDs.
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
  const regions = [...owners]
    .sort(([a], [b]) => a - b)
    .map(([color, owned]) => {
      const circles: InfluenceCircle[] = owned.map((s) => ({
        id: s.id,
        x: GALAXY[s.id].x,
        y: GALAXY[s.id].y,
        height: GALAXY[s.id].height,
        radius: INFLUENCE_RADIUS,
        density: 1,
        exposed: [],
      }));
      // Spatial hashing bounds overlap work even on the 26k-system disk.
      const diameter = INFLUENCE_RADIUS * 2;
      const grid = new Map<string, number[]>();
      const cellKey = (x: number, y: number) => `${x}/${y}`;
      circles.forEach((c, i) => {
        const key = cellKey(Math.floor(c.x / diameter), Math.floor(c.y / diameter));
        const bucket = grid.get(key) ?? [];
        bucket.push(i);
        grid.set(key, bucket);
      });
      const parent = circles.map((_, i) => i);
      const root = (i: number): number => {
        while (parent[i] !== i) {
          parent[i] = parent[parent[i]];
          i = parent[i];
        }
        return i;
      };
      let path = '',
        borderPath = '';
      circles.forEach((c, i) => {
        const covered: [number, number][] = [];
        const gx = Math.floor(c.x / diameter),
          gy = Math.floor(c.y / diameter);
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++) {
            for (const j of grid.get(cellKey(gx + dx, gy + dy)) ?? []) {
              if (j === i) continue;
              const other = circles[j],
                x = other.x - c.x,
                y = other.y - c.y,
                distance = Math.hypot(x, y);
              if (distance >= diameter - EPS) continue;
              c.density++;
              parent[root(j)] = root(i);
              if (distance < EPS) {
                if (j < i) covered.push([0, TAU]);
                continue;
              }
              const angle = (Math.atan2(y, x) + TAU) % TAU;
              const half = Math.acos(distance / diameter);
              const start = angle - half,
                end = angle + half;
              if (start < 0) covered.push([0, end], [start + TAU, TAU]);
              else if (end > TAU) covered.push([start, TAU], [0, end - TAU]);
              else covered.push([start, end]);
            }
          }
        // Only exposed circular arcs form the owner's outer contour. No straight
        // Voronoi edges, no convex hull bridging separate colonies or filling gaps.
        covered.sort((a, b) => a[0] - b[0]);
        let cursor = 0;
        for (const [start, end] of covered) {
          if (start > cursor + EPS) c.exposed.push([cursor, start]);
          cursor = Math.max(cursor, end);
        }
        if (cursor < TAU - EPS) c.exposed.push([cursor, TAU]);
        path += circlePath(c);
        for (const [start, end] of c.exposed) borderPath += arcPath(c, start, end);
      });
      const components = new Map<number, number[]>();
      circles.forEach((c, i) => {
        const key = root(i),
          group = components.get(key) ?? [];
        group.push(c.id);
        components.set(key, group);
      });
      const own = owned[0].relation === 'own',
        name = own ? 'Ваши владения' : owned[0].name;
      const labels = [...components.values()]
        .sort((a, b) => b.length - a.length || a[0] - b[0])
        .slice(0, 3)
        .map((ids) => {
          const center = ids.reduce(
            (p, id) => ({ x: p.x + GALAXY[id].x / ids.length, y: p.y + GALAXY[id].y / ids.length }),
            { x: 0, y: 0 },
          );
          const distance = (id: number) => (GALAXY[id].x - center.x) ** 2 + (GALAXY[id].y - center.y) ** 2;
          const id = ids.reduce((best, id) => (distance(id) < distance(best) ? id : best), ids[0]);
          return { id, x: GALAXY[id].x, y: GALAXY[id].y, name, color, count: ids.length };
        });
      return { color, name, own, count: owned.length, path, borderPath, circles, labels };
    });
  lastKey = signature;
  lastRegions = regions;
  return regions;
}
