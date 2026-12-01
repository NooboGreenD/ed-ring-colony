import {
  validFleetOrders,
  FORMATIONS,
  type Formation,
  type FleetPlan,
  type FleetDeployment,
} from './colonialFleetOrders.ts';
import { productionReport, type GameState, type Stock, type Resource } from './colonialGame.ts';
export function shipyardOperational(s: GameState) {
  const report = productionReport(s);
  return (
    s.integrity >= 40 &&
    s.sites.some((b, i) => b === 'factory' && s.enabled[i] && !report.idle.includes(i))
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
export type Commander = { id: number; specialty: Specialty; xp: number };
export type Fleet = {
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
      attack * (1 + weapons * 0.08 + level * (c?.specialty === 'assault' ? 0.05 : 0.02)),
    ),
    defense: Math.floor(
      hull * (1 + armor * 0.08 + level * (c?.specialty === 'warden' ? 0.05 : 0.02)),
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
function casualties(
  f: Fleet,
  damage: number,
  armor: number,
  doctrine = 0,
  survival = 0,
  formation: Formation = 'balanced',
) {
  const c = fleetCommander(f),
    level = c ? commanderLevel(c) : 0;
  let losses = 0;
  for (const key of Object.keys(SHIPS) as Ship[]) {
    const hull =
      SHIPS[key].hull *
      FORMATIONS[formation].hull *
      (1 +
        armor * 0.08 +
        doctrine * 0.1 +
        survival * 0.03 +
        level * (c?.specialty === 'engineer' ? 0.06 : 0.02));
    const lost = Math.min(f.ships[key], Math.floor(damage / hull));
    f.ships[key] -= lost;
    damage -= lost * hull;
    losses += lost;
  }
  return losses;
}
/** Simultaneous, deterministic losses. No client-provided outcome, seed or rewards. */
export function fleetBattle(
  attacker: Fleet,
  defender: Fleet,
  tech: {
    weapons: number;
    armor: number;
    doctrine?: number;
    survival?: number;
    formation?: Formation;
  },
  enemyTech: {
    weapons: number;
    armor: number;
    doctrine?: number;
    survival?: number;
    formation?: Formation;
  },
  garrison: number,
) {
  if (!fleetCount(attacker)) throw Error('В строю нет кораблей.');
  const a = fleetPower(attacker, tech.weapons, tech.armor),
    d = fleetPower(defender, enemyTech.weapons, enemyTech.armor);
  a.attack = Math.floor(a.attack * FORMATIONS[tech.formation ?? 'balanced'].attack);
  d.attack = Math.floor(d.attack * FORMATIONS[enemyTech.formation ?? 'balanced'].attack);
  const defense =
    Math.floor(d.defense * FORMATIONS[enemyTech.formation ?? 'balanced'].hull) + garrison * 15;
  const attackLoss = casualties(
      attacker,
      (d.attack + garrison * 15) * 0.6,
      tech.armor,
      tech.doctrine,
      tech.survival,
      tech.formation,
    ),
    defenseLoss = casualties(
      defender,
      a.attack * 0.6,
      enemyTech.armor,
      enemyTech.doctrine,
      enemyTech.survival,
      enemyTech.formation,
    );
  const won = a.attack > defense && fleetCount(attacker) > 0;
  for (const f of [attacker, defender]) {
    const c = fleetCommander(f);
    if (c) c.xp = Math.min(900, c.xp + 20);
  }
  const report = `${won ? 'Победа атакующего' : 'Атака отражена'} · мощь ${a.attack} / ${defense} · потери: атакующий ${attackLoss}, защитник ${defenseLoss}.`;
  for (const f of [attacker, defender]) f.reports = [report, ...f.reports].slice(0, 12);
  return { won, report };
}
export function validFleet(raw: unknown): boolean {
  if (raw === undefined) return true;
  if (!raw || typeof raw !== 'object') return false;
  const f = raw as Fleet;
  const integer = (v: unknown, min: number, max: number) =>
    Number.isInteger(v) && Number(v) >= min && Number(v) <= max;
  return (
    !!f.ships &&
    validFleetOrders(f) &&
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
      (k) =>
        f.ships[k] + f.queue.filter((q) => q.ship === k).reduce((n, q) => n + q.quantity, 0) <=
        1000,
    ) &&
    Array.isArray(f.commanders) &&
    f.commanders.length <= 3 &&
    f.commanders.every(
      (c) =>
        c &&
        integer(c.id, 1, 3) &&
        Object.hasOwn(SPECIALTIES, c.specialty) &&
        integer(c.xp, 0, 900),
    ) &&
    new Set(f.commanders.map((c) => c.id)).size === f.commanders.length &&
    (f.assigned === null || f.commanders.some((c) => c.id === f.assigned)) &&
    Array.isArray(f.reports) &&
    f.reports.length <= 12 &&
    f.reports.every((s) => typeof s === 'string' && s.length <= 500)
  );
}
