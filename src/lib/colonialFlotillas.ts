import { GALAXY, GALAXY_NEIGHBORS } from './colonialGalaxyMap.ts';
import { freshFleet, SHIPS, type Fleet, type Ship } from './colonialFleet.ts';
import {
  validManifest,
  fleetAvailable,
  type ShipManifest,
  type Formation,
} from './colonialFleetOrders.ts';
import {
  validBattleRecord,
  validBattleManifest,
  type BattleRecord,
} from './colonialTacticalBattle.ts';
import type { FleetVoyage } from './colonialFleetManeuvers.ts';
import type { Empire } from './colonialGalaxy.ts';
export const MAX_FLOTILLAS = 8;
export type Flotilla = {
  id: number;
  name: string;
  ships: ShipManifest;
  location: number;
  formation: Formation;
  commander: number | null;
  voyage?: FleetVoyage;
  battle?: string;
};
export type CombatResult = 'victory' | 'defeat' | 'draw';
export type CombatReport = {
  id: string;
  target: number;
  flotilla: number;
  name: string;
  at: number;
  result: CombatResult;
  record: BattleRecord;
  penalty: number;
  side: 'attacker' | 'defender';
};
export type LiveBattleView = {
  id: string;
  target: number;
  flotilla: number;
  name: string;
  startedAt: number;
  nextAt: number;
  round: number;
  record: BattleRecord;
  penalty: number;
};
export type Operations = {
  nextId: number;
  flotillas: Flotilla[];
  active: LiveBattleView[];
  history: CombatReport[];
};
export const freshOperations = (): Operations => ({
  nextId: 1,
  flotillas: [],
  active: [],
  history: [],
});
export const manifestCount = (s: ShipManifest) => Object.values(s).reduce((a, b) => a + b, 0);
export const emptyManifest = (): ShipManifest => ({
  frigate: 0,
  cruiser: 0,
  carrier: 0,
  titan: 0,
});
/** BFS over real edges, including neutral and hostile transit; no direct jumps or client paths. */
export function operationRoute(start: number, target: number): number[] | null {
  if (!GALAXY[start] || !GALAXY[target] || start === target) return null;
  const q = [start],
    prev = new Map<number, number | null>([[start, null]]);
  for (let i = 0; i < q.length; i++) {
    const id = q[i];
    if (id === target) {
      const path: number[] = [];
      for (let n: number | null = id; n !== null; n = prev.get(n) ?? null) path.unshift(n);
      return path;
    }
    for (const n of GALAXY_NEIGHBORS[id])
      if (!prev.has(n)) {
        prev.set(n, id);
        q.push(n);
      }
  }
  return null;
}
export function settleOperations(p: Empire, now: number) {
  let changed = false;
  for (const f of p.operations?.flotillas ?? [])
    if (f.voyage && f.voyage.arrivesAt <= now) {
      f.location = f.voyage.route.at(-1)!;
      delete f.voyage;
      changed = true;
    }
  return changed;
}
export function operationFleet(p: Empire, f: Flotilla): Fleet {
  return {
    ...freshFleet(),
    ships: { ...f.ships },
    research: p.fleet?.research,
    tactics: p.fleet?.tactics,
    commanders: p.fleet?.commanders.filter((c) => c.id === f.commander) ?? [],
    assigned: f.commander,
    location: f.location,
    voyage: f.voyage,
    plan: { home: f.location, ships: { ...f.ships }, formation: f.formation },
  };
}
export function availableForFlotilla(p: Empire, now: number) {
  const available = p.fleet ? fleetAvailable(p.fleet, now) : emptyManifest();
  if (p.fleet?.detachment && p.fleet.location !== p.fleet.plan?.home)
    for (const k of Object.keys(SHIPS) as Ship[])
      available[k] = Math.max(0, p.fleet.ships[k] - p.fleet.detachment[k]);
  return available;
}
export function validOperations(v: unknown) {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object') return false;
  const x = v as Operations;
  const id = (n: number) => Number.isSafeInteger(n) && n > 0,
    system = (n: number) => Number.isInteger(n) && !!GALAXY[n];
  const report = (r: CombatReport) =>
    !!r &&
    typeof r.id === 'string' &&
    r.id.length <= 80 &&
    system(r.target) &&
    Number.isSafeInteger(r.flotilla) &&
    r.flotilla >= 0 &&
    typeof r.name === 'string' &&
    r.name.length <= 40 &&
    Number.isSafeInteger(r.at) &&
    ['victory', 'defeat', 'draw'].includes(r.result) &&
    !!r.record &&
    validBattleRecord(r.record) &&
    ['attacker', 'defender'].includes(r.side) &&
    [0, 0.35].includes(r.penalty);
  const voyage = (f: Flotilla) => {
    const v = f.voyage;
    if (!v) return true;
    return (
      validManifest(v.ships) &&
      Object.keys(SHIPS).every((k) => v.ships[k as Ship] <= f.ships[k as Ship]) &&
      !f.battle &&
      manifestCount(v.ships) > 0 &&
      Array.isArray(v.route) &&
      v.route.length >= 2 &&
      v.route.length <= GALAXY.length &&
      v.route.every((n, i) => system(n) && (!i || GALAXY_NEIGHBORS[v.route[i - 1]].includes(n))) &&
      Number.isSafeInteger(v.startedAt) &&
      Number.isSafeInteger(v.arrivesAt) &&
      v.arrivesAt > v.startedAt
    );
  };
  return (
    id(x.nextId) &&
    Array.isArray(x.flotillas) &&
    x.flotillas.length <= MAX_FLOTILLAS &&
    new Set(x.flotillas.filter((f) => f?.commander !== null).map((f) => f?.commander)).size ===
      x.flotillas.filter((f) => f?.commander !== null).length &&
    new Set(x.flotillas.map((f) => f?.id)).size === x.flotillas.length &&
    x.flotillas.every(
      (f) =>
        f &&
        id(f.id) &&
        f.id < x.nextId &&
        typeof f.name === 'string' &&
        f.name.length > 0 &&
        f.name.length <= 40 &&
        validManifest(f.ships) &&
        system(f.location) &&
        ['balanced', 'spearhead', 'screen'].includes(f.formation) &&
        (f.commander === null || (id(f.commander) && f.commander <= 3)) &&
        (f.battle === undefined || (typeof f.battle === 'string' && f.battle.length <= 80)) &&
        voyage(f),
    ) &&
    Array.isArray(x.history) &&
    x.history.length <= 30 &&
    x.history.every(report) &&
    Array.isArray(x.active) &&
    x.active.length <= 120 &&
    x.active.every(
      (r) =>
        r &&
        typeof r.id === 'string' &&
        r.id.length <= 80 &&
        system(r.target) &&
        Number.isSafeInteger(r.flotilla) &&
        r.flotilla >= 0 &&
        Number.isInteger(r.round) &&
        r.round >= 1 &&
        r.round <= 6 &&
        Number.isSafeInteger(r.startedAt) &&
        Number.isSafeInteger(r.nextAt) &&
        r.nextAt > r.startedAt &&
        typeof r.name === 'string' &&
        r.name.length <= 40 &&
        [0, 0.35].includes(r.penalty) &&
        r.record?.version === 1 &&
        !!r.record.initial &&
        validBattleManifest(r.record.initial.attacker) &&
        validBattleManifest(r.record.initial.defender) &&
        Array.isArray(r.record.frames) &&
        r.record.frames.length === r.round - 1 &&
        (r.round === 1 || validBattleRecord(r.record)),
    )
  );
}

export function flotillaMapFleet(f: Flotilla): Fleet {
  return {
    ...freshFleet(),
    ships: { ...f.ships },
    location: f.location,
    voyage: f.voyage,
  };
}

/** Travelling ships reveal only the current graph segment, not the entire future route. */
export function flotillaSight(f: Flotilla, now: number) {
  const v = f.voyage;
  if (!v) return [f.location];
  const progress =
    Math.max(0, Math.min(1, (now - v.startedAt) / (v.arrivesAt - v.startedAt))) *
    (v.route.length - 1);
  const i = Math.min(v.route.length - 2, Math.floor(progress));
  return [v.route[i], v.route[i + 1]];
}
