import { GALAXY, GALAXY_NEIGHBORS } from './colonialGalaxyMap.ts';
import type { Stock } from './colonialGame.ts';

/** Spatial cells, independent of IDs/owners/world. Never rewrites authoritative ownership. */
export const REGION_SIZE = 280;
const groups = new Map<string, number[]>();
export const SYSTEM_REGION = GALAXY.map((s) => {
  const key = `${Math.floor(s.x / REGION_SIZE)},${Math.floor(s.y / REGION_SIZE)}`;
  const ids = groups.get(key) ?? [];
  ids.push(s.id);
  groups.set(key, ids);
  return key;
});
export const GALACTIC_REGIONS = [...groups]
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([id, systems], i) => {
    const [x, y] = id.split(',').map(Number);
    return {
      id,
      name: `Сектор ${String(i + 1).padStart(3, '0')}`,
      systems,
      x: x * REGION_SIZE,
      y: y * REGION_SIZE,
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
  rows.map((s) => ({ id: s.id, owner: s.relation === 'neutral' ? null : String(s.color) }));

/** Local adjacency: +1 per friendly neighbour, up to +2 primary resources per owned system.
 * Complete uncontested region: +1 primary resource from every system, neutral included.
 * No virtual colonies, colonization XP, captures, garrisons or expansion routes are created.
 */
export function influenceIncome(rows: InfluenceRow[], user: string) {
  const own = new Set(rows.filter((s) => s.owner === user).map((s) => s.id));
  const gain: Stock = { credits: 0, ore: 0, alloy: 0, parts: 0, supplies: 0, data: 0 };
  for (const id of own) {
    const adjacent = GALAXY_NEIGHBORS[id].filter((n) => own.has(n)).length;
    gain[GALAXY[id].resource] += Math.min(2, adjacent);
  }
  const regions = sectorControl(rows).filter((s) => s.owner === user);
  for (const region of regions) for (const id of region.systems) gain[GALAXY[id].resource]++;
  return { gain, regions: regions.map((s) => s.id) };
}
