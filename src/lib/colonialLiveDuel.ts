import {
  SHIPS,
  fleetPower,
  fleetCommander,
  commanderLevel,
  type Fleet,
  type Ship,
} from './colonialFleet.ts';
import { FORMATIONS, type ShipManifest } from './colonialFleetOrders.ts';
import { navyBonuses } from './colonialNavyResearch.ts';
import {
  DEFAULT_BATTLE_ORDERS,
  TACTICS,
  type BattleTech,
  type BattleOrders,
  type BattleRecord,
} from './colonialTacticalBattle.ts';
import type { CombatResult } from './colonialFlotillas.ts';
export const LIVE_ROUND_MS = 2800;
const keys = Object.keys(SHIPS) as Ship[];
type Side = {
  orders: BattleOrders;
  hull: ShipManifest;
  hp: ShipManifest;
  initial: number;
  mult: number;
};
export type LiveDuel = {
  a: Side;
  d: Side;
  station: number;
  record: BattleRecord;
  result: CombatResult | null;
};
function build(fleet: Fleet, t: BattleTech, factor = 1, hullFactor = 1): Side {
  const power = fleetPower(fleet, t.weapons, t.armor),
    baseAttack = keys.reduce((n, k) => n + SHIPS[k].attack * fleet.ships[k], 0),
    baseHull = keys.reduce((n, k) => n + SHIPS[k].hull * fleet.ships[k], 0),
    commander = fleetCommander(fleet),
    level = commander ? commanderLevel(commander) : 0;
  const hull = Object.fromEntries(
    keys.map((k) => [
      k,
      SHIPS[k].hull *
        (baseHull ? power.defense / baseHull : 1) *
        FORMATIONS[t.formation ?? 'balanced'].hull *
        (1 +
          (t.doctrine ?? 0) * 0.1 +
          (t.survival ?? 0) * 0.03 +
          navyBonuses(fleet).survival +
          level * (commander?.specialty === 'engineer' ? 0.06 : 0.02) +
          (commander?.talent === 'navigator' ? (commander.talentRank ?? 0) * 0.03 : 0)) *
        hullFactor,
    ]),
  ) as ShipManifest;
  const hp = Object.fromEntries(keys.map((k) => [k, hull[k] * fleet.ships[k]])) as ShipManifest;
  return {
    orders: structuredClone(fleet.tactics ?? DEFAULT_BATTLE_ORDERS),
    hull,
    hp,
    initial: keys.reduce((n, k) => n + hp[k], 0),
    mult:
      (baseAttack ? power.attack / baseAttack : 1) *
      FORMATIONS[t.formation ?? 'balanced'].attack *
      factor,
  };
}
export function createLiveDuel(
  a: Fleet,
  d: Fleet,
  at: BattleTech,
  dt: BattleTech,
  garrison: number,
  penalty = 0,
): LiveDuel {
  return {
    a: build(a, at, 1 - penalty, penalty ? 0.8 : 1),
    d: build(d, dt),
    station: garrison * 15,
    record: {
      version: 1,
      initial: { attacker: { ...a.ships }, defender: { ...d.ships } },
      frames: [],
      won: false,
      withdrawal: null,
      garrison,
    },
    result: null,
  };
}
export const liveManifest = (s: Side): ShipManifest =>
  Object.fromEntries(
    keys.map((k) => [k, Math.max(0, Math.ceil((s.hp[k] - 1e-8) / s.hull[k]))]),
  ) as ShipManifest;
const fire = (s: Side) =>
  keys.reduce((n, k) => n + SHIPS[k].attack * liveManifest(s)[k] * s.mult, 0);
function hit(s: Side, damage: number, priority: BattleOrders['priority']) {
  for (const k of priority === 'capital' ? [...keys].reverse() : keys) {
    const take = Math.min(s.hp[k], damage);
    s.hp[k] -= take;
    damage -= take;
  }
  return damage;
}
/** Exactly ONE simultaneous round. Future rounds/outcomes are neither computed nor exposed. */
export function advanceLiveDuel(previous: LiveDuel): LiveDuel {
  const s = structuredClone(previous);
  if (s.result) return s;
  const round = s.record.frames.length + 1,
    a = s.a,
    d = s.d,
    at = a.orders.maneuvers[(round - 1) % 3],
    dt = d.orders.maneuvers[(round - 1) % 3];
  const attackDamage = Math.max(
      1,
      Math.floor(fire(a) * 0.32 * (TACTICS[at].beats === dt ? 1.2 : 1)),
    ),
    defenseDamage = Math.floor((fire(d) + s.station) * 0.32 * (TACTICS[dt].beats === at ? 1.2 : 1));
  s.station = Math.max(0, s.station - hit(d, attackDamage, a.orders.priority));
  hit(a, defenseDamage, d.orders.priority);
  const am = liveManifest(a),
    dm = liveManifest(d),
    alive = (m: ShipManifest) => Object.values(m).some(Boolean),
    remain = (side: Side) => Object.values(side.hp).reduce((x, y) => x + y, 0);
  s.record.frames.push({
    round,
    attacker: am,
    defender: dm,
    attackDamage,
    defenseDamage,
    station: Math.ceil(s.station),
    aTactic: at,
    dTactic: dt,
  });
  if (!alive(am)) s.result = !alive(dm) && s.station <= 0 ? 'draw' : 'defeat';
  else if (!alive(dm) && s.station <= 0) s.result = 'victory';
  else if (a.orders.retreat && remain(a) < (a.initial * a.orders.retreat) / 100) {
    s.record.withdrawal = 'attacker';
    s.result = 'defeat';
  } else if (d.orders.retreat && d.initial && remain(d) < (d.initial * d.orders.retreat) / 100) {
    s.record.withdrawal = 'defender';
    s.result = fire(a) > s.station ? 'victory' : 'draw';
  } else if (round === 6) s.result = 'draw';
  s.record.won = s.result === 'victory';
  return s;
}
