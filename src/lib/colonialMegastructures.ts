import type { Building, GameState, Resource, Stock } from './colonialGame.ts';
export const DYSON_REQUIRED: Building[] = ['mine', 'refinery', 'factory', 'farm', 'lab'];
export const DYSON_STAGES = [
  {
    name: 'Орбитальный каркас',
    energy: 1000,
    bonus: 50,
    cost: { credits: 5000, ore: 1000, alloy: 1500, parts: 800, data: 200 },
  },
  {
    name: 'Рой коллекторов',
    energy: 10000,
    bonus: 125,
    cost: { credits: 25000, ore: 5000, alloy: 8000, parts: 4000, data: 1000 },
  },
  {
    name: 'Звёздное кольцо',
    energy: 100000,
    bonus: 250,
    cost: { credits: 100000, ore: 20000, alloy: 40000, parts: 20000, data: 5000 },
  },
  {
    name: 'Оболочка светила',
    energy: 500000,
    bonus: 500,
    cost: { credits: 400000, ore: 100000, alloy: 150000, parts: 100000, data: 20000 },
  },
  {
    name: 'Сфера Дайсона',
    energy: 1000000,
    bonus: 1000,
    cost: { credits: 1000000, ore: 400000, alloy: 600000, parts: 400000, data: 100000 },
  },
] as const;
export type Dyson = { stage: number; invested: Partial<Stock> };
export const dysonPower = (s: GameState) => (s.dyson?.stage ? DYSON_STAGES[s.dyson.stage - 1].energy : 0);
export const dysonBonus = (s: GameState) => (s.dyson?.stage ? DYSON_STAGES[s.dyson.stage - 1].bonus : 0);
/** Only actual recurring production, never balances, costs or financial transfers. */
export const dysonOutput = (s: GameState, resource: Resource, base: number) =>
  resource === 'credits' ? base : Math.floor(base * (100 + dysonBonus(s)) / 100);
export function dysonProduction(s: GameState, base: Stock) {
  const output = { ...base }, gain = { ...base };
  for (const k of Object.keys(base) as Resource[]) {
    output[k] = dysonOutput(s, k, base[k]);
    gain[k] = output[k] - base[k];
  }
  return { output, gain };
}
export const dysonReady = (s: GameState) =>
  DYSON_REQUIRED.every((b) => s.sites.some((kind, i) => kind === b && s.levels[i] >= 5));
export function investDyson(s: GameState, resource: Resource, amount: number) {
  const d = s.dyson ?? { stage: 0, invested: {} };
  const next = DYSON_STAGES[d.stage];
  if (!next) throw Error('Сфера Дайсона завершена.');
  const total = (next.cost as Partial<Stock>)[resource] ?? 0;
  if (
    !Number.isSafeInteger(amount) ||
    amount < 1 ||
    amount > 100000 ||
    amount > total - (d.invested[resource] ?? 0) ||
    amount > s.stock[resource]
  )
    throw Error('Вклад должен быть положительным, не превышать запас и остаток сметы.');
  s.stock[resource] -= amount;
  d.invested[resource] = (d.invested[resource] ?? 0) + amount;
  if (Object.entries(next.cost).every(([k, v]) => (d.invested[k as Resource] ?? 0) >= v)) {
    d.stage++;
    d.invested = {};
  }
  s.dyson = d;
}
export function validDyson(d: unknown): boolean {
  if (d === undefined) return true;
  if (!d || typeof d !== 'object') return false;
  const x = d as Dyson;
  if (
    !Number.isInteger(x.stage) ||
    x.stage < 0 ||
    x.stage > DYSON_STAGES.length ||
    !x.invested ||
    typeof x.invested !== 'object' ||
    Array.isArray(x.invested)
  )
    return false;
  const costs = (DYSON_STAGES[x.stage]?.cost ?? {}) as Partial<Stock>;
  return (
    Object.entries(x.invested).every(
      ([k, v]) =>
        Object.hasOwn(costs, k) && Number.isSafeInteger(v) && v >= 0 && v <= (costs[k as Resource] ?? 0),
    ) &&
    (!Object.keys(costs).length ||
      !Object.entries(costs).every(([k, v]) => (x.invested[k as Resource] ?? 0) >= v!))
  );
}
