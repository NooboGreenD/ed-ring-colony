import { shipYaw, svgShipBearing } from './colonialFleetPresentation.ts';
import { GALAXY, GALAXY_NEIGHBORS } from './colonialGalaxyMap.ts';
import { navyBonuses } from './colonialNavyResearch.ts';
import type { Fleet } from './colonialFleet.ts';
import { validManifest, type ShipManifest } from './colonialFleetOrders.ts';

export type FleetVoyage = { route: number[]; startedAt: number; arrivesAt: number; ships: ShipManifest };
export const fleetInTransit = (f: Fleet, now: number) => !!(f.voyage && f.voyage.arrivesAt > now);
export const fleetAway = (f: Fleet, now: number) =>
  fleetInTransit(f, now) || !!(f.deployment && f.deployment.returnsAt > now);
/** Friendly network only. The server builds the route, never trusts a client path/ETA. */
export function fleetTravelRoute(origin: number, target: number, owned: readonly number[]) {
  const allowed = new Set(owned);
  if (!GALAXY[origin] || !allowed.has(target) || origin === target) return null;
  const queue = [origin],
    prev = new Map<number, number | null>([[origin, null]]);
  for (let i = 0; i < queue.length; i++) {
    const at = queue[i];
    if (at === target) {
      const path: number[] = [];
      for (let n: number | null = target; n !== null; n = prev.get(n) ?? null) path.unshift(n);
      return path.length <= 128 ? path : null;
    }
    for (const next of GALAXY_NEIGHBORS[at])
      if (allowed.has(next) && !prev.has(next)) {
        prev.set(next, at);
        queue.push(next);
      }
  }
  return null;
}
export function fleetTravelQuote(f: Fleet, route: readonly number[], ships: ShipManifest) {
  const count = Object.values(ships).reduce((a, b) => a + b, 0),
    hops = route.length - 1,
    bonus = navyBonuses(f);
  return {
    duration: Math.ceil(hops * 12000 * (1 - bonus.speed)),
    cost: {
      credits: Math.ceil(hops * 20 + count * 2),
      supplies: Math.max(1, Math.ceil((hops * 8 + count * 2) * (1 - bonus.supply))),
    },
  };
}
export function settleFleetVoyage(f: Fleet, now: number) {
  if (!f.voyage || f.voyage.arrivesAt > now) return false;
  f.location = f.voyage.route.at(-1)!;
  f.detachment = { ...f.voyage.ships };
  delete f.voyage;
  return true;
}
export function fleetMapPosition(f: Fleet, now: number) {
  const v = f.voyage;
  if (v) {
    const progress =
      Math.max(0, Math.min(1, (now - v.startedAt) / (v.arrivesAt - v.startedAt))) * (v.route.length - 1);
    const i = Math.min(v.route.length - 2, Math.floor(progress)),
      a = GALAXY[v.route[i]],
      b = GALAXY[v.route[i + 1]],
      t = progress - i;
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }
  const star = GALAXY[f.location ?? f.plan?.home ?? -1];
  return star ? { x: star.x, y: star.y } : null;
}
export function validFleetVoyage(f: Fleet) {
  const v = f.voyage;
  if (f.location !== undefined && (!Number.isInteger(f.location) || !GALAXY[f.location])) return false;
  return (
    !v ||
    (validManifest(v.ships) &&
      Object.keys(v.ships).every(
        (k) => v.ships[k as keyof ShipManifest] <= f.ships[k as keyof ShipManifest],
      ) &&
      Object.values(v.ships).some(Boolean) &&
      Array.isArray(v.route) &&
      v.route.length >= 2 &&
      v.route.length <= 128 &&
      new Set(v.route).size === v.route.length &&
      v.route.every(
        (id, i) =>
          Number.isInteger(id) && !!GALAXY[id] && (!i || GALAXY_NEIGHBORS[v.route[i - 1]].includes(id)),
      ) &&
      Number.isSafeInteger(v.startedAt) &&
      v.startedAt >= 0 &&
      Number.isSafeInteger(v.arrivesAt) &&
      v.arrivesAt > v.startedAt &&
      !f.deployment)
  );
}

/** Presentation-only course for the CURRENT segment; never changes the server route or ETA. */
export function fleetMapPose(f: Fleet, now: number) {
  const position = fleetMapPosition(f, now);
  if (!position) return null;
  const v = f.voyage;
  if (!v)
    return {
      ...position,
      height: GALAXY[f.location ?? f.plan?.home ?? 0].height,
      yaw: 0,
      bearing: 180,
      moving: false,
    };
  const progress =
    Math.max(0, Math.min(1, (now - v.startedAt) / (v.arrivesAt - v.startedAt))) * (v.route.length - 1);
  const i = Math.min(v.route.length - 2, Math.floor(progress));
  const a = GALAXY[v.route[i]],
    b = GALAXY[v.route[i + 1]],
    dx = b.x - a.x,
    dy = b.y - a.y;
  return {
    ...position,
    height: a.height + (b.height - a.height) * (progress - i),
    yaw: shipYaw(dx, dy),
    bearing: svgShipBearing(dx, dy),
    moving: now >= v.startedAt && now < v.arrivesAt,
  };
}
