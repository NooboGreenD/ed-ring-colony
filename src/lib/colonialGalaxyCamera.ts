import { GALAXY, systemPosition } from './colonialGalaxyMap.ts';

export const OWNERSHIP_DISTANCE = 72;
/** Local ownership overview, not a close-up and not the empty midpoint of faraway colonies. */
export function ownershipOverview(owned: readonly number[], selected?: number) {
  const ids = [...new Set(owned)].filter((id) => Number.isInteger(id) && !!GALAXY[id]);
  if (!ids.length)
    return {
      owned: false,
      target: [0, 0, 0] as [number, number, number],
      distance: Math.hypot(430, 150),
      zoom: 1,
    };
  const anchor = ids.includes(selected ?? -1) ? selected! : ids[0],
    star = GALAXY[anchor];
  const nearby = ids.filter((id) => Math.hypot(GALAXY[id].x - star.x, GALAXY[id].y - star.y) <= 560);
  const points = nearby.map(systemPosition);
  const low = [0, 1, 2].map((axis) => Math.min(...points.map((p) => p[axis])));
  const high = [0, 1, 2].map((axis) => Math.max(...points.map((p) => p[axis])));
  const target = low.map((v, i) => (v + high[i]) / 2) as [number, number, number];
  const radius = Math.max(
    12,
    ...points.map((p) => Math.hypot(p[0] - target[0], p[1] - target[1], p[2] - target[2])),
  );
  const distance = Math.max(OWNERSHIP_DISTANCE, (radius + 14) / Math.tan((25 * Math.PI) / 180));
  const zoom = Math.max(2.5, Math.min(8, 2600 / ((radius + 20) * 14)));
  return { owned: true, target, distance, zoom };
}
export function ownershipCameraPose(owned: readonly number[], selected: number, aspect = 1) {
  const overview = ownershipOverview(owned, selected);
  const distance = overview.distance / Math.min(1, Math.max(0.35, aspect));
  const target = overview.target;
  const normal = overview.owned
    ? [0, 0.9, 0.435889894]
    : [0, 430 / Math.hypot(430, 150), 150 / Math.hypot(430, 150)];
  return {
    ...overview,
    position: target.map((v, i) => v + normal[i] * distance) as [number, number, number],
  };
}
