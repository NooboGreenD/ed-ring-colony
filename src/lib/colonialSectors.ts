import { GALAXY, GALAXY_NEIGHBORS } from './colonialGalaxyMap.ts';
import type { Stock } from './colonialGame.ts';

/** Pointy-top axial hexes. IDs are derived, never stored in colony profiles. */
export const REGION_SIZE = 280; // Across flats; comparable to the old cell width.
export const REGION_RADIUS = REGION_SIZE / Math.sqrt(3);
export function regionAt(x: number, y: number) {
  const q = x / REGION_SIZE - y / (3 * REGION_RADIUS),
    r = (2 * y) / (3 * REGION_RADIUS);
  const cube = [q, -q - r, r],
    rounded = cube.map(Math.round);
  const delta = cube.map((v, i) => Math.abs(v - rounded[i]));
  const axis = delta.indexOf(Math.max(...delta));
  rounded[axis] = -rounded[(axis + 1) % 3] - rounded[(axis + 2) % 3];
  return { q: rounded[0] || 0, r: rounded[2] || 0 };
}
export function regionCenter(q: number, r: number) {
  return { x: REGION_SIZE * (q + r / 2), y: REGION_RADIUS * 1.5 * r };
}
export function regionVertices(center: { x: number; y: number }): [number, number][] {
  return Array.from({ length: 6 }, (_, i) => {
    const angle = ((30 + i * 60) * Math.PI) / 180;
    return [center.x + REGION_RADIUS * Math.cos(angle), center.y + REGION_RADIUS * Math.sin(angle)];
  });
}
const groups = new Map<string, number[]>();
export const SYSTEM_REGION = GALAXY.map((s) => {
  const { q, r } = regionAt(s.x, s.y),
    key = `hex:${q},${r}`;
  const ids = groups.get(key) ?? [];
  ids.push(s.id);
  groups.set(key, ids);
  return key;
});
export const GALACTIC_REGIONS = [...groups]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([id, systems], i) => {
    const [q, r] = id.slice(4).split(',').map(Number);
    return {
      id,
      name: `Сектор ${String(i + 1).padStart(3, '0')}`,
      systems,
      q,
      r,
      ...regionCenter(q, r),
    };
  });
export type InfluenceRow = { id: number; owner: string | null };
export type RegionControl = (typeof GALACTIC_REGIONS)[number] & {
  owner: string | null;
  occupied: number;
  leader: string | null;
  count: number;
  contested: boolean;
};
export function sectorControl(rows: InfluenceRow[]): RegionControl[] {
  const counts = new Map<string, Map<string, number>>();
  for (const row of rows) {
    if (!row.owner || !SYSTEM_REGION[row.id]) continue;
    const key = SYSTEM_REGION[row.id],
      owners = counts.get(key) ?? new Map<string, number>();
    owners.set(row.owner, (owners.get(row.owner) ?? 0) + 1);
    counts.set(key, owners);
  }
  return GALACTIC_REGIONS.map((region) => {
    const owners = counts.get(region.id) ?? new Map<string, number>();
    const [leader = null, count = 0] =
      [...owners].sort(([a, n], [b, m]) => m - n || a.localeCompare(b))[0] ?? [];
    const contested = owners.size > 1;
    return {
      ...region,
      leader,
      count,
      occupied: [...owners.values()].reduce((a, b) => a + b, 0),
      contested,
      owner: !contested && count * 5 >= region.systems.length * 4 ? leader : null,
    };
  });
}
export const publicInfluenceRows = (rows: { id: number; relation: string; color: number }[]) =>
  rows.map((s) => ({
    id: s.id,
    owner: s.relation === 'neutral' ? null : String(s.color),
  }));

/** Local adjacency: +1 per friendly neighbour, up to +2 primary resources per owned system.
 * Complete uncontested region: +1 primary resource from every system, neutral included.
 * No virtual colonies, colonization XP, captures, garrisons or expansion routes are created.
 */
export function influenceIncome(rows: InfluenceRow[], user: string) {
  const own = new Set(rows.filter((s) => s.owner === user).map((s) => s.id));
  const gain: Stock = {
    credits: 0,
    ore: 0,
    alloy: 0,
    parts: 0,
    supplies: 0,
    data: 0,
  };
  for (const id of own) {
    const adjacent = GALAXY_NEIGHBORS[id].filter((n) => own.has(n)).length;
    gain[GALAXY[id].resource] += Math.min(2, adjacent);
  }
  const regions = sectorControl(rows).filter((s) => s.owner === user);
  for (const region of regions) for (const id of region.systems) gain[GALAXY[id].resource]++;
  return { gain, regions: regions.map((s) => s.id) };
}
