import { freshFleet, validFleet, SHIPS, SPECIALTIES, type Ship, type Specialty } from './colonialFleet.ts';
import { FORMATIONS, validManifest, type Formation, type ShipManifest } from './colonialFleetOrders.ts';
import {
  DEFAULT_BATTLE_ORDERS,
  validBattleOrders,
  tacticalBattle,
  type BattleOrders,
} from './colonialTacticalBattle.ts';
import { validNavyResearch } from './colonialNavyResearch.ts';
export type LabSide = {
  ships: ShipManifest;
  weapons: number;
  armor: number;
  formation: Formation;
  orders: BattleOrders;
  specialty: Specialty | null;
  level: number;
  research: string[];
};
export type BattleScenario = { attacker: LabSide; defender: LabSide; garrison: number };
export const freshLabSide = (): LabSide => ({
  ships: { frigate: 12, cruiser: 3, carrier: 1, titan: 0 },
  weapons: 0,
  armor: 0,
  formation: 'balanced',
  orders: structuredClone(DEFAULT_BATTLE_ORDERS),
  specialty: null,
  level: 1,
  research: [],
});
export function parseBattleScenario(raw: unknown): BattleScenario {
  const record = (v: unknown): v is Record<string, unknown> =>
    !!v && typeof v === 'object' && !Array.isArray(v);
  const exact = (v: Record<string, unknown>, keys: string[]) =>
    Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
  const integer = (v: unknown, min: number, max: number) =>
    Number.isInteger(v) && Number(v) >= min && Number(v) <= max;
  if (!record(raw) || !exact(raw, ['attacker', 'defender', 'garrison']) || !integer(raw.garrison, 0, 50))
    throw Error('Некорректный сценарий.');
  for (const key of ['attacker', 'defender']) {
    const s = raw[key];
    if (
      !record(s) ||
      !exact(s, ['ships', 'weapons', 'armor', 'formation', 'orders', 'specialty', 'level', 'research']) ||
      !validManifest(s.ships) ||
      !integer(s.weapons, 0, 10) ||
      !integer(s.armor, 0, 10) ||
      typeof s.formation !== 'string' ||
      !Object.hasOwn(FORMATIONS, s.formation) ||
      !validBattleOrders(s.orders) ||
      !(
        s.specialty === null ||
        (typeof s.specialty === 'string' && Object.hasOwn(SPECIALTIES, s.specialty))
      ) ||
      !integer(s.level, 1, 10) ||
      !Array.isArray(s.research) ||
      !validNavyResearch(s.research)
    )
      throw Error('Проверьте состав, технологии и приказы сторон.');
  }
  if (!Object.values((raw.attacker as LabSide).ships).some(Boolean))
    throw Error('У атакующего нет кораблей.');
  return structuredClone(raw) as BattleScenario;
}
/** Isolated value-only simulation: no service/database/world/profile references. */
export function runBattleScenario(input: unknown) {
  const scenario = parseBattleScenario(input);
  const make = (side: LabSide) => {
    const f = freshFleet();
    f.ships = { ...side.ships };
    f.tactics = structuredClone(side.orders);
    f.research = [...side.research];
    if (side.specialty) {
      f.commanders = [{ id: 1, specialty: side.specialty, xp: (side.level - 1) * 100 }];
      f.assigned = 1;
    }
    if (!validFleet(f)) throw Error('Некорректный флот.');
    return f;
  };
  const a = make(scenario.attacker),
    d = make(scenario.defender);
  const tech = (s: LabSide) => ({ weapons: s.weapons, armor: s.armor, formation: s.formation });
  return tacticalBattle(a, d, tech(scenario.attacker), tech(scenario.defender), scenario.garrison);
}
