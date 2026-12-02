import {
  GALAXY,
  GALAXY_ARMS,
  GALAXY_NEIGHBORS,
  GALAXY_ROUTES,
  ARM_CROSSINGS,
  CORE_ROUTES,
} from './colonialGalaxyMap.ts';
// One aggregate path per arm, instead of 26k SVG groups and 51k line elements.
export const ARM_PATHS = Array.from({ length: GALAXY_ARMS }, (_, arm) =>
  GALAXY.filter((s) => s.arm === arm)
    .map((s) => `M${s.x.toFixed(1)},${s.y.toFixed(1)}h.01`)
    .join(''),
);
export const CORE_PATH = [...CORE_ROUTES, ...ARM_CROSSINGS]
  .map(([a, b]) => `M${GALAXY[a].x},${GALAXY[a].y}L${GALAXY[b].x},${GALAXY[b].y}`)
  .join('');
export const DETAIL_LIMIT = 900;
export function flatDetails(selected: number, owned: number[], pan: { x: number; y: number }, zoom: number) {
  const ids = new Set([
    selected,
    ...GALAXY_NEIGHBORS[selected],
    ...owned.slice(0, 200),
    ...GALAXY.filter((s) => s.gateway).map((s) => s.id),
  ]);
  if (zoom > 2)
    for (const s of GALAXY) {
      if (ids.size >= DETAIL_LIMIT) break;
      if (Math.abs(s.x - pan.x) < 2600 / zoom && Math.abs(s.y - pan.y) < 2600 / zoom) ids.add(s.id);
    }
  return [...ids];
}
export function localRoutePath(
  selected: number,
  visible: number[],
  zoom: number,
  sight?: ReadonlySet<number>,
  exclude?: (a: number, b: number) => boolean,
) {
  const ids = new Set(visible);
  let count = 0;
  return GALAXY_ROUTES.filter(
    ([a, b]) => (!exclude || !exclude(a, b)) && (!sight || (sight.has(a) && sight.has(b))) && (a === selected || b === selected || (zoom > 3 && ids.has(a) && ids.has(b) && count++ < 2500)),
  )
    .map(([a, b]) => `M${GALAXY[a].x},${GALAXY[a].y}L${GALAXY[b].x},${GALAXY[b].y}`)
    .join('');
}
