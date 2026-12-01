import { fleetInTransit } from './colonialFleetManeuvers.ts';
import { SHIPS, freshFleet, fleetCount, fleetPower, type Fleet, type Ship } from './colonialFleet.ts';
import { GALAXY_SIZE, GALAXY_NEIGHBORS } from './colonialGalaxyMap.ts';
export const FORMATIONS = {
  balanced: { name: 'Линия', description: 'Сбалансированные удар и защита.', attack: 1, hull: 1 },
  spearhead: {
    name: 'Клин',
    description: '+15% удара, −10% стойкости. Наступательная группа.',
    attack: 1.15,
    hull: 0.9,
  },
  screen: {
    name: 'Сфера',
    description: '−10% удара, +20% стойкости. Сохранение кораблей.',
    attack: 0.9,
    hull: 1.2,
  },
} as const;
export type Formation = keyof typeof FORMATIONS;
export type ShipManifest = Record<Ship, number>;
export type FleetPlan = { ships: ShipManifest; formation: Formation; home: number | null };
export type FleetDeployment = {
  ships: ShipManifest;
  returnsAt: number;
  target: number;
  home: number | null;
};
export const fleetAvailable = (f: Fleet, now: number): ShipManifest =>
  Object.fromEntries(
    (Object.keys(SHIPS) as Ship[]).map((k) => [
      k,
      f.ships[k] -
        (fleetInTransit(f, now) ? f.voyage!.ships[k] : 0) -
        (f.deployment && f.deployment.returnsAt > now ? f.deployment.ships[k] : 0),
    ]),
  ) as ShipManifest;
/** A relocated strike group defends only its station; home reserves retain legacy network defence. */
export function fleetDefenseShips(f: Fleet, now: number, target: number): ShipManifest {
  if (!f.detachment || (target === f.location && f.location === f.plan?.home)) return fleetAvailable(f, now);
  return Object.fromEntries(
    (Object.keys(SHIPS) as Ship[]).map((k) => [
      k,
      target === f.location
        ? Math.max(
            0,
            f.detachment![k] -
              (f.deployment && f.deployment.returnsAt > now ? f.deployment.ships[k] : 0) -
              (fleetInTransit(f, now) ? f.voyage!.ships[k] : 0),
          )
        : f.ships[k] - f.detachment![k],
    ]),
  ) as ShipManifest;
}
export function selectedTaskForce(f: Fleet, now: number) {
  const available = fleetAvailable(f, now);
  const ships = Object.fromEntries(
    (Object.keys(SHIPS) as Ship[]).map((k) => [
      k,
      Math.min(
        available[k],
        f.detachment
          ? Math.max(
              0,
              f.detachment[k] -
                (fleetInTransit(f, now) ? f.voyage!.ships[k] : 0) -
                (f.deployment && f.deployment.returnsAt > now ? f.deployment.ships[k] : 0),
            )
          : available[k],
        f.plan?.ships[k] ?? available[k],
      ),
    ]),
  ) as ShipManifest;
  return {
    ...freshFleet(),
    ships,
    commanders: structuredClone(f.commanders),
    assigned: f.assigned,
    research: f.research,
    tactics: f.tactics,
  };
}
export function taskForcePower(f: Fleet, weapons: number, armor: number, formation: Formation = 'balanced') {
  const power = fleetPower(f, weapons, armor),
    m = FORMATIONS[formation];
  return {
    attack: Math.floor(power.attack * m.attack),
    defense: Math.floor(power.defense * m.hull),
  };
}
export function applyTaskForceLosses(total: Fleet, before: Fleet, after: Fleet, detached = true) {
  for (const key of Object.keys(SHIPS) as Ship[]) {
    const lost = before.ships[key] - after.ships[key];
    total.ships[key] -= lost;
    if (detached && total.detachment) {
      const locked = total.voyage?.ships[key] ?? total.deployment?.ships[key] ?? 0;
      total.detachment[key] = Math.max(locked, total.detachment[key] - lost);
    }
  }
  total.commanders = after.commanders;
  if (after.lastBattle) total.lastBattle = structuredClone(after.lastBattle);
  total.reports = [after.reports[0], ...total.reports].filter((s): s is string => !!s).slice(0, 12);
}
export function validManifest(raw: unknown) {
  return (
    !!raw &&
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    Object.keys(raw).length === 4 &&
    (Object.keys(SHIPS) as Ship[]).every(
      (k) =>
        Object.hasOwn(raw, k) &&
        Number.isInteger((raw as ShipManifest)[k]) &&
        (raw as ShipManifest)[k] >= 0 &&
        (raw as ShipManifest)[k] <= 1000,
    )
  );
}
const validHome = (n: unknown) =>
  n === null || (Number.isInteger(n) && Number(n) >= 0 && Number(n) < GALAXY_SIZE);
export function validFleetOrders(f: Fleet) {
  return (
    (f.detachment === undefined ||
      (validManifest(f.detachment) &&
        f.location !== undefined &&
        (Object.keys(SHIPS) as Ship[]).every((k) => f.detachment![k] <= f.ships[k]))) &&
    (f.plan === undefined ||
      (!!f.plan &&
        validManifest(f.plan.ships) &&
        Object.hasOwn(FORMATIONS, f.plan.formation) &&
        validHome(f.plan.home))) &&
    (f.deployment === undefined ||
      (!!f.deployment &&
        validManifest(f.deployment.ships) &&
        Number.isSafeInteger(f.deployment.returnsAt) &&
        f.deployment.returnsAt >= 0 &&
        validHome(f.deployment.home) &&
        f.deployment.target !== null &&
        validHome(f.deployment.target) &&
        (Object.keys(SHIPS) as Ship[]).every((k) => f.deployment!.ships[k] <= f.ships[k]) &&
        fleetCount({ ...freshFleet(), ships: f.deployment.ships }) > 0))
  );
}

/** Supply can travel only through currently owned systems. A selected base makes
 * disconnected territorial pockets distinct theatres instead of teleport routes. */
export function fleetSupplyRoute(
  plan: FleetPlan | undefined,
  target: number,
  owned: number[],
): number[] | null {
  const own = new Set(owned);
  if (plan?.home == null) {
    const origin = GALAXY_NEIGHBORS[target]?.find((id) => own.has(id));
    return origin === undefined ? null : [origin];
  }
  if (!own.has(plan.home)) return null;
  const queue = [plan.home],
    previous = new Map<number, number | null>([[plan.home, null]]);
  for (let i = 0; i < queue.length; i++) {
    const id = queue[i];
    if (GALAXY_NEIGHBORS[id].includes(target)) {
      const route: number[] = [];
      for (let at: number | null = id; at !== null; at = previous.get(at) ?? null) route.unshift(at);
      return route;
    }
    for (const next of GALAXY_NEIGHBORS[id])
      if (own.has(next) && !previous.has(next)) {
        previous.set(next, id);
        queue.push(next);
      }
  }
  return null;
}
