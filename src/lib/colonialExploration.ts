import { GALAXY, GALAXY_NEIGHBORS, STARTER_IDS } from './colonialGalaxyMap.ts';
import type { Empire, SectorState, GalaxyWorld } from './colonialGalaxy.ts';

export const SCOUT_COST = { credits: 420, alloy: 60, parts: 35, supplies: 25 };
export const SCOUT_BUILD_SHIFTS = 2;
export const SCOUT_ESCAPE_PERCENT = 15;
export const RELIC_IDS = Array.from({ length: 10 }, (_, i) => 12000 + i);
export const RELIC_ACTIVE_SHIFTS = 10;
export const RELIC_COOLDOWN_SHIFTS = 144;
export type Scout = {
  id: number;
  location: number;
  previous?: number;
  mode: 'building' | 'idle' | 'exploring' | 'returning' | 'repair';
  turns: number;
};
export type Exploration = {
  nextId: number;
  ships: Scout[];
  surveyed: number[];
  knownPirates: number[];
  reports: string[];
  built: number;
  lost: number;
  escaped: number;
  victories: number;
  relics: number;
  relicLeases: { id: number; expiresAt: number }[];
};
export const freshExploration = (): Exploration => ({
  nextId: 1,
  ships: [],
  surveyed: [],
  knownPirates: [],
  reports: [],
  built: 0,
  lost: 0,
  escaped: 0,
  victories: 0,
  relics: 0,
  relicLeases: [],
});
export const scoutCapacity = (p: Empire) =>
  Math.min(10, 1 + 3 * (p.fleet?.research?.filter((id) => id.startsWith('exploration-')).length ?? 0));
export const hashRoll = (a: number, b: number) => {
  let x = Math.imul(a + 1, 0x45d9f3b) ^ Math.imul(b + 19, 0x27d4eb2d);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
/** Distance from the nearest reserved landing beacon: stable topology, not Euclidean distance. */
export const START_DISTANCE = (() => {
  const d = new Int16Array(GALAXY.length).fill(-1),
    q = [...STARTER_IDS];
  for (const id of q) d[id] = 0;
  for (let i = 0; i < q.length; i++)
    for (const n of GALAXY_NEIGHBORS[q[i]])
      if (d[n] < 0) {
        d[n] = d[q[i]] + 1;
        q.push(n);
      }
  return d;
})();
/** One seeded 30% trial per eligible system; non-overlapping one/two-system groups. */
export const PIRATE_GROUPS = (() => {
  const used = new Set<number>(),
    groups: { id: number; systems: number[]; frigates: number; cruisers: number }[] = [];
  for (const s of GALAXY)
    if (
      START_DISTANCE[s.id] >= 10 &&
      START_DISTANCE[s.id] <= 12 &&
      !RELIC_IDS.includes(s.id) &&
      !used.has(s.id) &&
      hashRoll(s.id, 731) < 0.3
    ) {
      const systems = [s.id],
        next = GALAXY_NEIGHBORS[s.id].find(
          (n) => !used.has(n) && START_DISTANCE[n] >= 10 && START_DISTANCE[n] <= 12 && !RELIC_IDS.includes(n),
        );
      if (next !== undefined && hashRoll(s.id, 732) < 0.5) systems.push(next);
      for (const id of systems) used.add(id);
      groups.push({
        id: s.id,
        systems,
        frigates: 4 + Math.floor(hashRoll(s.id, 733) * 9),
        cruisers: Math.floor(hashRoll(s.id, 734) * 3),
      });
    }
  return groups;
})();
const PIRATE_INDEX = new Map(PIRATE_GROUPS.flatMap((g) => g.systems.map((id) => [id, g] as const)));
/** Ever-developed/abandoned/cleared systems (version > 1) can never spawn pirates. */
export function pirateAt(id: number, rows: readonly Pick<SectorState, 'id' | 'owner' | 'version'>[]) {
  const row = rows[id];
  return row && !row.owner && row.version === 1 ? PIRATE_INDEX.get(id) : undefined;
}
export function explorationSight(ownedSight: ReadonlySet<number>, e?: Exploration) {
  const result = new Set(ownedSight);
  for (const id of e?.surveyed ?? []) {
    result.add(id);
    for (const n of GALAXY_NEIGHBORS[id]) result.add(n);
  }
  for (const ship of e?.ships ?? [])
    if (ship.mode !== 'building') {
      result.add(ship.location);
      for (const n of GALAXY_NEIGHBORS[ship.location]) result.add(n);
    }
  return result;
}
export const surveyDiscount = (p: Empire, id: number, base = 0) =>
  100 - (100 - base) * (p.exploration?.surveyed.includes(id) ? 0.7 : 1);
export function scoutReport(e: Exploration, text: string) {
  e.reports = [text, ...e.reports].slice(0, 30);
}
function firstHop(start: number, goal: (id: number) => boolean, allowed: (id: number) => boolean) {
  const q = [start],
    prev = new Map<number, number>([[start, -1]]);
  let target: number | undefined;
  for (let i = 0; i < q.length; i++) {
    const id = q[i];
    if (id !== start && goal(id)) {
      target = id;
      break;
    }
    for (const n of GALAXY_NEIGHBORS[id])
      if (!prev.has(n) && allowed(n)) {
        prev.set(n, id);
        q.push(n);
      }
  }
  if (target === undefined) return undefined;
  while (prev.get(target) !== start) target = prev.get(target)!;
  return target;
}
/** Mutates an already cloned server profile, exactly once per economic shift. No clocks/randomness/IO. */
export function advanceScouts(p: Empire, rows: SectorState[], user: string, yard: boolean) {
  const e = p.exploration;
  if (!e) return;
  const surveyed = new Set(e.surveyed),
    known = new Set(e.knownPirates),
    owned = new Set(rows.filter((r) => r.owner === user).map((r) => r.id));
  const reveal = (id: number) => {
    surveyed.add(id);
    for (const n of [id, ...GALAXY_NEIGHBORS[id]])
      if (pirateAt(n, rows) && !known.has(n)) {
        known.add(n);
        scoutReport(e, `Обнаружена пиратская система: ${GALAXY[n].name}.`);
      }
  };
  for (const ship of [...e.ships]) {
    if (ship.mode === 'building') {
      if (owned.has(ship.location) && yard && --ship.turns <= 0) {
        ship.mode = 'idle';
        ship.turns = 0;
        e.built++;
        scoutReport(e, `Исследователь №${ship.id}: постройка завершена.`);
      }
      continue;
    }
    if (ship.mode === 'repair') {
      if (!owned.has(ship.location)) {
        ship.mode = 'returning';
      } else if (--ship.turns <= 0) {
        ship.mode = 'idle';
        ship.turns = 0;
        scoutReport(e, `Исследователь №${ship.id}: ремонт завершён.`);
      }
      continue;
    }
    if (ship.mode === 'idle') continue;
    if (ship.mode === 'returning' && owned.has(ship.location)) {
      ship.mode = 'repair';
      ship.turns = 2;
      continue;
    }
    let next: number | undefined;
    if (ship.mode === 'returning')
      next = firstHop(
        ship.location,
        (id) => owned.has(id),
        (id) => !known.has(id) || !pirateAt(id, rows) || owned.has(id),
      );
    else {
      const allowed = (id: number) => !known.has(id) || !pirateAt(id, rows);
      // Prefer unexplored, unoccupied routes; only traverse holdings when no such route exists.
      const immediate = GALAXY_NEIGHBORS[ship.location].filter(
        (id) => allowed(id) && !rows[id]?.owner && !surveyed.has(id),
      );
      next = immediate.find((id) => id !== ship.previous) ?? immediate[0];
      next ??= firstHop(
        ship.location,
        (id) => !surveyed.has(id) && !rows[id]?.owner,
        (id) => allowed(id) && !rows[id]?.owner,
      );
      next ??= firstHop(ship.location, (id) => !surveyed.has(id), allowed);
    }
    if (next === undefined) continue;
    ship.previous = ship.location;
    ship.location = next;
    const pirate = pirateAt(next, rows);
    if (pirate) {
      known.add(next);
      if (hashRoll(ship.id + next, p.colony.cycle) < SCOUT_ESCAPE_PERCENT / 100) {
        e.escaped++;
        ship.mode = 'returning';
        scoutReport(
          e,
          `Исследователь №${ship.id} ушёл от пиратов (${GALAXY[next].name}). Возвращается в ближайшую колонию на ремонт.`,
        );
      } else {
        e.lost++;
        e.ships = e.ships.filter((s) => s.id !== ship.id);
        scoutReport(e, `Исследователь №${ship.id} уничтожен пиратами: ${GALAXY[next].name}.`);
      }
      reveal(next);
      continue;
    }
    reveal(next);
    if (ship.mode === 'returning' && owned.has(next)) {
      ship.mode = 'repair';
      ship.turns = 2;
    }
  }
  e.surveyed = [...surveyed].sort((a, b) => a - b);
  e.knownPirates = [...known].sort((a, b) => a - b);
}
export function validExploration(raw: unknown): boolean {
  if (raw === undefined) return true;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const e = raw as Exploration;
  const ids = (a: unknown) =>
    Array.isArray(a) &&
    a.length <= GALAXY.length &&
    new Set(a).size === a.length &&
    a.every((id) => Number.isInteger(id) && !!GALAXY[id]);
  return (
    Number.isSafeInteger(e.nextId) &&
    e.nextId > 0 &&
    e.nextId < 1000000000 &&
    Array.isArray(e.ships) &&
    e.ships.length <= 10 &&
    new Set(e.ships.map((s) => s?.id)).size === e.ships.length &&
    e.ships.every(
      (s) =>
        s &&
        typeof s === 'object' &&
        Number.isSafeInteger(s.id) &&
        s.id > 0 &&
        s.id < e.nextId &&
        Number.isInteger(s.location) &&
        !!GALAXY[s.location] &&
        (s.previous === undefined ||
          (Number.isInteger(s.previous) && GALAXY_NEIGHBORS[s.location].includes(s.previous))) &&
        ['building', 'idle', 'exploring', 'returning', 'repair'].includes(s.mode) &&
        Number.isInteger(s.turns) &&
        s.turns >= 0 &&
        s.turns <= 2,
    ) &&
    Array.isArray(e.relicLeases) &&
    e.relicLeases.length <= 10 &&
    new Set(e.relicLeases.map((r) => r?.id)).size === e.relicLeases.length &&
    e.relicLeases.every(
      (r) =>
        r &&
        typeof r === 'object' &&
        RELIC_IDS.includes(r.id) &&
        Number.isSafeInteger(r.expiresAt) &&
        r.expiresAt > 0,
    ) &&
    ids(e.surveyed) &&
    ids(e.knownPirates) &&
    Array.isArray(e.reports) &&
    e.reports.length <= 30 &&
    e.reports.every((s) => typeof s === 'string' && s.length <= 500) &&
    ['built', 'lost', 'escaped', 'victories', 'relics'].every(
      (k) => Number.isSafeInteger(e[k as keyof Exploration]) && Number(e[k as keyof Exploration]) >= 0,
    )
  );
}

/** NPC projection does not invent player UUIDs or overwrite authoritative sector ownership. */
export function pirateMap(world: GalaxyWorld): GalaxyWorld {
  return {
    ...world,
    sectors: world.sectors.map((s) => {
      if (s.relation !== 'neutral' || s.version !== 1) return s;
      const pirate = PIRATE_INDEX.get(s.id);
      return pirate
        ? {
            ...s,
            relation: 'rival' as const,
            name: `Пираты · группа ${pirate.id + 1}`,
            color: 16,
            garrison: 1,
            pirate: true,
            pirateGroup: pirate.id,
          }
        : s;
    }),
  };
}
