import { GALAXY } from './colonialGalaxyMap.ts';
import type { PublicRealm } from './colonialPolitics.ts';
import type { PublicSector } from './colonialGalaxy.ts';
import { influenceContour, influenceSurface } from './colonialInfluenceSurface.ts';

/** Display radius only; never changes ownership, production or expansion range. */
export const INFLUENCE_RADIUS = 42;
export const INFLUENCE_WORLD_RADIUS = INFLUENCE_RADIUS / 14;
export type InfluenceCircle = { id: number; x: number; y: number; height: number; radius: number };
export type InfluenceLabel = { id: number; x: number; y: number; name: string; color: number; count: number };
export type InfluenceRegion = {
  key: number;
  realm?: PublicRealm;
  color: number;
  name: string;
  own: boolean;
  count: number;
  path: string;
  borderPath: string;
  circles: InfluenceCircle[];
  labels: InfluenceLabel[];
  vertices: Float32Array;
};
// Only the latest geometry per palette slot is kept; clock polling reuses it.
const cache = new Map<number, { key: string; region: InfluenceRegion }>();
let lastKey = '';
let lastRegions: InfluenceRegion[] = [];
export function buildInfluence(
  sectors: PublicSector[],
  growth: ReadonlyMap<number, number> = new Map(),
): InfluenceRegion[] {
  const owners = new Map<number, PublicSector[]>();
  for (const s of sectors)
    if (s.relation !== 'neutral') {
      const group = s.pirate ? 16 + (s.pirateGroup ?? s.id) : s.color;
      const rows = owners.get(group) ?? [];
      rows.push(s);
      owners.set(group, rows);
    }
  const signature = JSON.stringify(
    [...owners].map(([color, rows]) => [
      color,
      rows[0].name,
      rows[0].relation,
      rows[0].realm,
      rows.map((s) => [s.id, growth.get(s.id) ?? 1]),
    ]),
  );
  if (signature === lastKey) return lastRegions;
  const regions = [...owners]
    .sort(([a], [b]) => a - b)
    .map(([group, owned]) => {
      const color = owned[0].color;
      const key = JSON.stringify([
        owned[0].name,
        owned[0].relation,
        owned[0].realm,
        owned.map((s) => [s.id, growth.get(s.id) ?? 1]),
      ]);
      if (cache.get(group)?.key === key) return cache.get(group)!.region;
      const circles = owned.map((s) => ({
        id: s.id,
        x: GALAXY[s.id].x,
        y: GALAXY[s.id].y,
        height: GALAXY[s.id].height,
        radius: INFLUENCE_RADIUS * (growth.get(s.id) ?? 1),
      }));
      const diameter = INFLUENCE_RADIUS * 3.2;
      const parent = circles.map((_, i) => i),
        grid = new Map<string, number[]>();
      const root = (i: number): number => {
        while (parent[i] !== i) {
          parent[i] = parent[parent[i]];
          i = parent[i];
        }
        return i;
      };
      circles.forEach((c, i) => {
        const x = Math.floor(c.x / diameter),
          y = Math.floor(c.y / diameter);
        for (let dx = -1; dx <= 1; dx++)
          for (let dy = -1; dy <= 1; dy++)
            for (const j of grid.get(`${x + dx}/${y + dy}`) ?? []) {
              const other = circles[j];
              if (Math.hypot(c.x - other.x, c.y - other.y) < diameter) parent[root(i)] = root(j);
            }
        const cell = `${x}/${y}`,
          rows = grid.get(cell) ?? [];
        rows.push(i);
        grid.set(cell, rows);
      });
      const components = new Map<number, number[]>();
      circles.forEach((c, i) => {
        const key = root(i),
          rows = components.get(key) ?? [];
        rows.push(c.id);
        components.set(key, rows);
      });
      const own = owned[0].relation === 'own',
        name = owned[0].realm?.identity.name ?? (own ? 'Ваши владения' : owned[0].name);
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
      const path = influenceContour(circles);
      const region = {
        key: group,
        realm: owned[0].realm,
        color,
        name,
        own,
        count: owned.length,
        path,
        borderPath: path,
        circles,
        labels,
        vertices: influenceSurface(circles),
      };
      cache.set(group, { key, region });
      return region;
    });
  for (const color of cache.keys()) if (!owners.has(color)) cache.delete(color);
  lastKey = signature;
  lastRegions = regions;
  return regions;
}
