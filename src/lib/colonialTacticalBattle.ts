import {
  SHIPS,
  fleetCount,
  fleetPower,
  fleetCommander,
  commanderLevel,
  type Fleet,
  type Ship,
} from './colonialFleet.ts';
import {
  FORMATIONS,
  validManifest,
  type Formation,
  type ShipManifest,
} from './colonialFleetOrders.ts';
import { navyBonuses } from './colonialNavyResearch.ts';
export const TACTICS = {
  barrage: { name: 'Заградительный огонь', icon: '⌖', beats: 'flank' },
  flank: { name: 'Обход фланга', icon: '⋈', beats: 'evasive' },
  evasive: { name: 'Уклонение', icon: '⬡', beats: 'barrage' },
} as const;
export type Tactic = keyof typeof TACTICS;
export type BattleOrders = {
  maneuvers: [Tactic, Tactic, Tactic];
  priority: 'screen' | 'capital';
  retreat: 0 | 25 | 50;
};
export const DEFAULT_BATTLE_ORDERS: BattleOrders = {
  maneuvers: ['barrage', 'flank', 'evasive'],
  priority: 'screen',
  retreat: 25,
};
export const COMMANDER_TALENTS = {
  gunnery: { name: 'Артиллерист', description: '+3% удара за ранг' },
  guardian: { name: 'Хранитель эскадры', description: '+3% защиты за ранг' },
  navigator: { name: 'Тактик манёвра', description: '+3% живучести за ранг' },
} as const;
export type CommanderTalent = keyof typeof COMMANDER_TALENTS;
export type BattleTech = {
  weapons: number;
  armor: number;
  doctrine?: number;
  survival?: number;
  formation?: Formation;
};
export type BattleFrame = {
  round: number;
  attacker: ShipManifest;
  defender: ShipManifest;
  attackDamage: number;
  defenseDamage: number;
  station: number;
  aTactic: Tactic;
  dTactic: Tactic;
};
export type BattleRecord = {
  version: 1;
  initial: { attacker: ShipManifest; defender: ShipManifest };
  frames: BattleFrame[];
  won: boolean;
  withdrawal: 'attacker' | 'defender' | null;
  garrison: number;
};
export function validBattleOrders(v: unknown): v is BattleOrders {
  if (!v || typeof v !== 'object') return false;
  const x = v as BattleOrders;
  return (
    Object.keys(x).length === 3 &&
    Array.isArray(x.maneuvers) &&
    x.maneuvers.length === 3 &&
    x.maneuvers.every((t) => Object.hasOwn(TACTICS, t)) &&
    ['screen', 'capital'].includes(x.priority) &&
    [0, 25, 50].includes(x.retreat)
  );
}
/** Up to eight defending flotillas plus the home reserve can share a battlefield.
 * Command manifests remain capped at 1000 per class; only aggregated records use 9000. */
export function validBattleManifest(v: unknown): v is ShipManifest {
  return (
    !!v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    Object.keys(v).length === 4 &&
    (Object.keys(SHIPS) as Ship[]).every(
      (k) =>
        Object.hasOwn(v, k) &&
        Number.isInteger((v as ShipManifest)[k]) &&
        (v as ShipManifest)[k] >= 0 &&
        (v as ShipManifest)[k] <= 9000,
    )
  );
}
export function validBattleRecord(v: unknown) {
  if (v === undefined) return true;
  if (!v || typeof v !== 'object') return false;
  const r = v as BattleRecord;
  const uint = (n: number) => Number.isSafeInteger(n) && n >= 0 && n <= 1e12;
  return (
    r.version === 1 &&
    !!r.initial &&
    validBattleManifest(r.initial.attacker) &&
    validBattleManifest(r.initial.defender) &&
    typeof r.won === 'boolean' &&
    [null, 'attacker', 'defender'].includes(r.withdrawal) &&
    uint(r.garrison) &&
    Array.isArray(r.frames) &&
    r.frames.length >= 1 &&
    r.frames.length <= 6 &&
    r.frames.every(
      (f, i) =>
        !!f &&
        f.round === i + 1 &&
        validBattleManifest(f.attacker) &&
        validBattleManifest(f.defender) &&
        uint(f.attackDamage) &&
        uint(f.defenseDamage) &&
        uint(f.station) &&
        Object.hasOwn(TACTICS, f.aTactic) &&
        Object.hasOwn(TACTICS, f.dTactic),
    )
  );
}
/** Bounded six-round simultaneous simulation. Only intents are supplied by a client.
 * Each side's hull damage carries across rounds; casualties reduce the following volley.
 * 3D and admin playback consume these exact authoritative frames, never a second RNG. */
export function tacticalBattle(
  attacker: Fleet,
  defender: Fleet,
  tech: BattleTech,
  enemyTech: BattleTech,
  garrison: number,
) {
  if (!fleetCount(attacker)) throw Error('В строю нет кораблей.');
  const keys = Object.keys(SHIPS) as Ship[];
  const build = (fleet: Fleet, t: BattleTech) => {
    const power = fleetPower(fleet, t.weapons, t.armor),
      baseAttack = keys.reduce((n, k) => n + SHIPS[k].attack * fleet.ships[k], 0),
      baseHull = keys.reduce((n, k) => n + SHIPS[k].hull * fleet.ships[k], 0);
    const commander = fleetCommander(fleet),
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
            (commander?.talent === 'navigator' ? (commander.talentRank ?? 0) * 0.03 : 0)),
      ]),
    ) as ShipManifest;
    const hp = Object.fromEntries(keys.map((k) => [k, hull[k] * fleet.ships[k]])) as ShipManifest;
    return {
      fleet,
      orders: fleet.tactics ?? DEFAULT_BATTLE_ORDERS,
      hull,
      hp,
      initial: keys.reduce((n, k) => n + hp[k], 0),
      mult:
        (baseAttack ? power.attack / baseAttack : 1) * FORMATIONS[t.formation ?? 'balanced'].attack,
    };
  };
  const a = build(attacker, tech),
    d = build(defender, enemyTech);
  const manifest = (side: typeof a) =>
    Object.fromEntries(
      keys.map((k) => [k, Math.max(0, Math.ceil((side.hp[k] - 1e-8) / side.hull[k]))]),
    ) as ShipManifest;
  const fire = (side: typeof a) =>
    keys.reduce((n, k) => n + SHIPS[k].attack * manifest(side)[k] * side.mult, 0);
  const hit = (side: typeof a, damage: number, priority: BattleOrders['priority']) => {
    for (const k of priority === 'capital' ? [...keys].reverse() : keys) {
      const take = Math.min(side.hp[k], damage);
      side.hp[k] -= take;
      damage -= take;
    }
    return damage;
  };
  const record: BattleRecord = {
    version: 1,
    initial: { attacker: { ...attacker.ships }, defender: { ...defender.ships } },
    frames: [],
    won: false,
    withdrawal: null,
    garrison,
  };
  let station = garrison * 15;
  for (let round = 1; round <= 6; round++) {
    const at = a.orders.maneuvers[(round - 1) % 3],
      dt = d.orders.maneuvers[(round - 1) % 3];
    const attackDamage = Math.max(
      1,
      Math.floor(fire(a) * 0.32 * (TACTICS[at].beats === dt ? 1.2 : 1)),
    );
    const defenseDamage = Math.floor(
      (fire(d) + station) * 0.32 * (TACTICS[dt].beats === at ? 1.2 : 1),
    );
    station = Math.max(0, station - hit(d, attackDamage, a.orders.priority));
    hit(a, defenseDamage, d.orders.priority);
    record.frames.push({
      round,
      attacker: manifest(a),
      defender: manifest(d),
      attackDamage,
      defenseDamage,
      station: Math.ceil(station),
      aTactic: at,
      dTactic: dt,
    });
    if (!Object.values(manifest(a)).some(Boolean)) break;
    if (!Object.values(manifest(d)).some(Boolean) && station <= 0) {
      record.won = true;
      break;
    }
    const remain = (side: typeof a) => keys.reduce((n, k) => n + side.hp[k], 0);
    if (a.orders.retreat && remain(a) < (a.initial * a.orders.retreat) / 100) {
      record.withdrawal = 'attacker';
      break;
    }
    if (d.orders.retreat && d.initial > 0 && remain(d) < (d.initial * d.orders.retreat) / 100) {
      record.withdrawal = 'defender';
      record.won = fire(a) > station;
      break;
    }
    if (round === 6) record.won = fire(a) > remain(d) + station;
  }
  attacker.ships = manifest(a);
  defender.ships = manifest(d);
  for (const f of [attacker, defender]) {
    const c = fleetCommander(f);
    if (c) c.xp = Math.min(900, c.xp + Math.round(20 * (1 + navyBonuses(f).xp)));
    f.lastBattle = structuredClone(record);
  }
  const losses = (side: 'attacker' | 'defender') =>
    keys.reduce(
      (n, k) => n + record.initial[side][k] - (side === 'attacker' ? attacker : defender).ships[k],
      0,
    );
  const report = `${record.won ? 'Победа атакующего' : 'Атака отражена'} · ${record.frames.length} тактических раундов · потери: атакующий ${losses('attacker')}, защитник ${losses('defender')}${record.withdrawal ? ' · организованный отход' : ''}.`;
  for (const f of [attacker, defender]) f.reports = [report, ...f.reports].slice(0, 12);
  return { won: record.won, report, record };
}
