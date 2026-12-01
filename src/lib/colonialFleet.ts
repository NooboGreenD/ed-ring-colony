import { navyBonuses, validNavyResearch } from './colonialNavyResearch.ts';
import {
  tacticalBattle,
  validBattleOrders,
  validBattleRecord,
  COMMANDER_TALENTS,
  type CommanderTalent,
  type BattleOrders,
  type BattleRecord,
} from './colonialTacticalBattle.ts';
import { validFleetVoyage, type FleetVoyage } from './colonialFleetManeuvers.ts';
import { validFleetOrders, type FleetPlan, type FleetDeployment } from './colonialFleetOrders.ts';
import { productionReport, type GameState, type Stock, type Resource } from './colonialGame.ts';
export function shipyardOperational(s: GameState) {
  const report = productionReport(s);
  return (
    s.integrity >= 40 && s.sites.some((b, i) => b === 'factory' && s.enabled[i] && !report.idle.includes(i))
  );
}
export const SHIPS = {
  frigate: {
    name: 'Фрегат «Страж»',
    attack: 20,
    hull: 18,
    rank: 1,
    turns: 2,
    cost: { credits: 200, alloy: 40, parts: 20 },
  },
  cruiser: {
    name: 'Крейсер «Рубеж»',
    attack: 85,
    hull: 90,
    rank: 3,
    turns: 4,
    cost: { credits: 900, alloy: 180, parts: 100 },
  },
  carrier: {
    name: 'Носитель «Ковчег»',
    attack: 240,
    hull: 300,
    rank: 5,
    turns: 6,
    cost: { credits: 3000, alloy: 600, parts: 400 },
  },
  titan: {
    name: 'Мегакорабль «Титан»',
    attack: 2000,
    hull: 2400,
    rank: 8,
    turns: 12,
    cost: { credits: 30000, alloy: 8000, parts: 6000 },
  },
} as const;
export type Ship = keyof typeof SHIPS;
export const SPECIALTIES = {
  assault: 'Штурмовик',
  warden: 'Защитник',
  engineer: 'Инженер',
} as const;
export type Specialty = keyof typeof SPECIALTIES;
export type Commander = {
  id: number;
  specialty: Specialty;
  xp: number;
  talent?: CommanderTalent;
  talentRank?: number;
};
export type Fleet = {
  research?: string[];
  tactics?: BattleOrders;
  lastBattle?: BattleRecord;
  location?: number;
  detachment?: Record<Ship, number>;
  voyage?: FleetVoyage;
  plan?: FleetPlan;
  deployment?: FleetDeployment;
  ships: Record<Ship, number>;
  queue: { ship: Ship; quantity: number; eta: number }[];
  commanders: Commander[];
  assigned: number | null;
  reports: string[];
};
export const freshFleet = (): Fleet => ({
  ships: { frigate: 0, cruiser: 0, carrier: 0, titan: 0 },
  queue: [],
  commanders: [],
  assigned: null,
  reports: [],
});
export const commanderLevel = (c: Commander) => Math.min(10, 1 + Math.floor(c.xp / 100));
export const fleetCount = (f: Fleet) => Object.values(f.ships).reduce((a, b) => a + b, 0);
export const fleetCommander = (f: Fleet) => f.commanders.find((c) => c.id === f.assigned);
export function fleetPower(f: Fleet, weapons: number, armor: number) {
  const c = fleetCommander(f),
    level = c ? commanderLevel(c) : 0;
  const attack = Object.entries(f.ships).reduce((n, [k, v]) => n + SHIPS[k as Ship].attack * v, 0);
  const hull = Object.entries(f.ships).reduce((n, [k, v]) => n + SHIPS[k as Ship].hull * v, 0);
  return {
    attack: Math.floor(
      attack *
        (1 +
          weapons * 0.08 +
          level * (c?.specialty === 'assault' ? 0.05 : 0.02) +
          navyBonuses(f).attack +
          (c?.talent === 'gunnery' ? (c.talentRank ?? 0) * 0.03 : 0)),
    ),
    defense: Math.floor(
      hull *
        (1 +
          armor * 0.08 +
          level * (c?.specialty === 'warden' ? 0.05 : 0.02) +
          navyBonuses(f).hull +
          (c?.talent === 'guardian' ? (c.talentRank ?? 0) * 0.03 : 0)),
    ),
  };
}
export function spendFleet(stock: Stock, cost: Partial<Stock>, factor = 1) {
  if (Object.entries(cost).some(([k, v]) => stock[k as Resource] < v! * factor))
    throw Error('Недостаточно ресурсов.');
  for (const [k, v] of Object.entries(cost)) stock[k as Resource] -= v! * factor;
}
export function advanceFleet(f: Fleet, ready: boolean) {
  if (!ready) return;
  f.queue = f.queue.flatMap((q) => {
    if (q.eta > 1) return [{ ...q, eta: q.eta - 1 }];
    f.ships[q.ship] += q.quantity;
    return [];
  });
}
/** Shared server-authoritative tactical engine; retained public entry point for old saves. */
export const fleetBattle = tacticalBattle;
export function validFleet(raw: unknown): boolean {
  if (raw === undefined) return true;
  if (!raw || typeof raw !== 'object') return false;
  const f = raw as Fleet;
  const integer = (v: unknown, min: number, max: number) =>
    Number.isInteger(v) && Number(v) >= min && Number(v) <= max;
  return (
    !!f.ships &&
    validFleetOrders(f) &&
    validFleetVoyage(f) &&
    validNavyResearch(f.research) &&
    (f.tactics === undefined || validBattleOrders(f.tactics)) &&
    validBattleRecord(f.lastBattle) &&
    Object.keys(f.ships).length === 4 &&
    (Object.keys(SHIPS) as Ship[]).every((k) => integer(f.ships[k], 0, 1000)) &&
    Array.isArray(f.queue) &&
    f.queue.length <= 3 &&
    f.queue.every(
      (q) =>
        q &&
        Object.hasOwn(SHIPS, q.ship) &&
        integer(q.quantity, 1, 10) &&
        integer(q.eta, 1, SHIPS[q.ship].turns),
    ) &&
    (Object.keys(SHIPS) as Ship[]).every(
      (k) => f.ships[k] + f.queue.filter((q) => q.ship === k).reduce((n, q) => n + q.quantity, 0) <= 1000,
    ) &&
    Array.isArray(f.commanders) &&
    f.commanders.length <= 3 &&
    f.commanders.every(
      (c) =>
        c &&
        integer(c.id, 1, 3) &&
        Object.hasOwn(SPECIALTIES, c.specialty) &&
        integer(c.xp, 0, 900) &&
        ((c.talent === undefined && c.talentRank === undefined) ||
          (typeof c.talent === 'string' &&
            Object.hasOwn(COMMANDER_TALENTS, c.talent) &&
            integer(c.talentRank, 1, 3) &&
            c.talentRank! <= commanderLevel(c))),
    ) &&
    new Set(f.commanders.map((c) => c.id)).size === f.commanders.length &&
    (f.assigned === null || f.commanders.some((c) => c.id === f.assigned)) &&
    Array.isArray(f.reports) &&
    f.reports.length <= 12 &&
    f.reports.every((s) => typeof s === 'string' && s.length <= 500)
  );
}
