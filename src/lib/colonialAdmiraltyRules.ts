import type { Empire } from './colonialGalaxy.ts';
import { SHIPS, type Ship } from './colonialFleet.ts';
import type { Stock } from './colonialGame.ts';
import type { CombatState } from './colonialFleetCombat.ts';
import {
  validBattleOrders,
  validBattleRecord,
  validBattleManifest,
} from './colonialTacticalBattle.ts';
import { LIVE_ROUND_MS, liveManifest } from './colonialLiveDuel.ts';
import { GALAXY } from './colonialGalaxyMap.ts';

export const NAVAL_RESOURCES = ['credits', 'alloy', 'parts', 'supplies'] as const;
export type NavalResource = (typeof NAVAL_RESOURCES)[number];
export const NAVAL_PROGRAMS = {
  guard: {
    name: 'Охрана рубежей',
    allocation: { credits: 1500, alloy: 300, parts: 160, supplies: 200 },
  },
  patrol: {
    name: 'Усиленное патрулирование',
    allocation: { credits: 4000, alloy: 800, parts: 450, supplies: 600 },
  },
} as const;
export type NavalLevel = keyof typeof NAVAL_PROGRAMS;
export const NAVAL_DURATIONS = [6, 12, 24] as const;
export const NAVAL_TREASURY_CAP = 3_000_000;
export type Admiralty = {
  site: number;
  treasury: Stock;
  program?: { level: NavalLevel; start: number; end: number };
  flotilla: number | null;
  dock?: { ship: Ship; quantity: number; eta: number };
  combat?: CombatState;
  lastBudgetCycle: number;
  lastOrderCycle: number;
  patrol: number;
  previous?: number;
  status: string;
  log: { cycle: number; text: string }[];
};
export type AdmiraltyCommand =
  | { op: 'admiraltyProgram'; sector: number; level: NavalLevel; cycles: 6 | 12 | 24 }
  | { op: 'admiraltyStop' }
  | {
      op: 'admiraltyTransfer';
      sector: number;
      resource: NavalResource;
      amount: number;
      mode: 'deposit' | 'withdraw';
    };
export const isAdmiraltyCommand = (c: { op: string }): c is AdmiraltyCommand =>
  ['admiraltyProgram', 'admiraltyStop', 'admiraltyTransfer'].includes(c.op);
export const navalRank = (learned: string[], axis: string) =>
  learned.filter((id) => id.startsWith(`admiralty-${axis}-`)).length;
export const navalAuthorized = (p: Empire) =>
  !!p.admiralty?.program &&
  p.colony.cycle >= p.admiralty.program.start &&
  p.colony.cycle <= p.admiralty.program.end;
export function navalNote(p: Empire, text: string) {
  if (!p.admiralty) return;
  p.admiralty.status = text;
  p.admiralty.log = [{ cycle: p.colony.cycle, text }, ...p.admiralty.log].slice(0, 24);
}
/** Called only for an operational host, once per authoritative economic cycle (also in forecast). */
export function fundAdmiraltyCycle(p: Empire, site: number): Partial<Stock> {
  const a = p.admiralty;
  if (!a || a.site !== site || !navalAuthorized(p) || a.lastBudgetCycle === p.colony.cycle)
    return {};
  a.lastBudgetCycle = p.colony.cycle;
  const cost = NAVAL_PROGRAMS[a.program!.level].allocation;
  if (
    NAVAL_RESOURCES.some(
      (k) => p.colony.stock[k] < cost[k] || a.treasury[k] + cost[k] > NAVAL_TREASURY_CAP,
    )
  ) {
    navalNote(
      p,
      'Бюджетный транш пропущен: не хватает ресурсов казны или заполнен счёт флота. Срок программы не продлевается.',
    );
    return {};
  }
  for (const k of NAVAL_RESOURCES) {
    p.colony.stock[k] -= cost[k];
    a.treasury[k] += cost[k];
  }
  return { ...cost };
}
const int = (v: unknown, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(v) && Number(v) >= 0 && Number(v) <= max;
const obj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const exact = (v: unknown, keys: string[], optional: string[] = []): v is Record<string, unknown> =>
  obj(v) &&
  keys.every((k) => Object.hasOwn(v, k)) &&
  Object.keys(v).every((k) => keys.includes(k) || optional.includes(k));
/** Private automatic pirate duels use the existing live engine; never accept arbitrary client state. */
export function validAdmiralty(p: Empire): boolean {
  const a = p.admiralty;
  if (a === undefined) return true;
  try {
    if (
      !p.politics ||
      !exact(
        a,
        [
          'site',
          'treasury',
          'flotilla',
          'lastBudgetCycle',
          'lastOrderCycle',
          'patrol',
          'status',
          'log',
        ],
        ['program', 'dock', 'combat', 'previous'],
      ) ||
      !int(a.site, GALAXY.length - 1) ||
      !exact(a.treasury, ['credits', 'ore', 'alloy', 'parts', 'supplies', 'data']) ||
      !Object.values(a.treasury).every((v) => int(v, NAVAL_TREASURY_CAP)) ||
      a.treasury.ore !== 0 ||
      a.treasury.data !== 0 ||
      !(a.flotilla === null || (int(a.flotilla) && a.flotilla > 0)) ||
      !int(a.lastBudgetCycle) ||
      !int(a.lastOrderCycle) ||
      !int(a.patrol) ||
      !(a.previous === undefined || int(a.previous, GALAXY.length - 1)) ||
      typeof a.status !== 'string' ||
      a.status.length > 400 ||
      !Array.isArray(a.log) ||
      a.log.length > 24 ||
      !a.log.every(
        (x) =>
          exact(x, ['cycle', 'text']) &&
          int(x.cycle) &&
          typeof x.text === 'string' &&
          x.text.length <= 400,
      )
    )
      return false;
    if (
      a.program &&
      (!exact(a.program, ['level', 'start', 'end']) ||
        !Object.hasOwn(NAVAL_PROGRAMS, a.program.level) ||
        !int(a.program.start) ||
        !int(a.program.end) ||
        !NAVAL_DURATIONS.includes((a.program.end - a.program.start + 1) as never))
    )
      return false;
    if (
      a.dock &&
      (!exact(a.dock, ['ship', 'quantity', 'eta']) ||
        !Object.hasOwn(SHIPS, a.dock.ship) ||
        !int(a.dock.quantity, 10) ||
        a.dock.quantity < 1 ||
        !int(a.dock.eta, SHIPS[a.dock.ship].turns))
    )
      return false;
    if (!a.combat)
      return !(
        p.operations?.active.some((x) => x.id.startsWith('adm-')) ||
        p.operations?.flotillas.some((f) => f.battle?.startsWith('adm-'))
      );
    const c = a.combat,
      f = p.operations?.flotillas.find((f) => f.id === a.flotilla);
    if (
      !exact(c, [
        'id',
        'target',
        'flotilla',
        'name',
        'startedAt',
        'nextAt',
        'penalty',
        'duel',
        'defenderFlotillas',
        'reserve',
        'attackerCommander',
        'defenderCommander',
      ]) ||
      typeof c.id !== 'string' ||
      !c.id.startsWith('adm-') ||
      c.id.length > 80 ||
      !int(c.target, GALAXY.length - 1) ||
      c.flotilla !== a.flotilla ||
      !f ||
      f.battle !== c.id ||
      f.voyage ||
      f.location !== c.target ||
      typeof c.name !== 'string' ||
      c.name.length > 40 ||
      !int(c.startedAt) ||
      !int(c.nextAt) ||
      ![0, 0.35].includes(c.penalty) ||
      !Array.isArray(c.defenderFlotillas) ||
      c.defenderFlotillas.length ||
      c.reserve !== false ||
      c.defenderCommander !== null ||
      c.attackerCommander !== null ||
      !exact(c.duel, ['a', 'd', 'station', 'record', 'result']) ||
      c.duel.result !== null ||
      !Number.isFinite(c.duel.station) ||
      c.duel.station < 0 ||
      c.duel.station > 75
    )
      return false;
    for (const side of [c.duel.a, c.duel.d]) {
      if (
        !exact(side, ['orders', 'hull', 'hp', 'initial', 'mult']) ||
        !validBattleOrders(side.orders) ||
        !Number.isFinite(side.initial) ||
        side.initial < 0 ||
        side.initial > 1e12 ||
        !Number.isFinite(side.mult) ||
        side.mult < 0 ||
        side.mult > 100 ||
        ![side.hull, side.hp].every(
          (v) =>
            exact(v, Object.keys(SHIPS)) &&
            Object.values(v).every(
              (x) => typeof x === 'number' && Number.isFinite(x) && x >= 0 && x <= 1e12,
            ),
        )
      )
        return false;
    }
    const r = c.duel.record;
    return (
      !!r &&
      r.version === 1 &&
      validBattleManifest(r.initial?.attacker) &&
      validBattleManifest(r.initial?.defender) &&
      Array.isArray(r.frames) &&
      r.frames.length <= 5 &&
      (r.frames.length === 0 || validBattleRecord(r)) &&
      c.nextAt === c.startedAt + (r.frames.length + 1) * LIVE_ROUND_MS &&
      Object.keys(SHIPS).every((k) => liveManifest(c.duel.a)[k as Ship] === f.ships[k as Ship]) &&
      !!p.operations?.active.some(
        (x) => x.id === c.id && x.flotilla === f.id && x.target === c.target,
      )
    );
  } catch {
    return false;
  }
}
