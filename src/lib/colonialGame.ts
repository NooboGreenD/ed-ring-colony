import { industryModifiers, efficiencyCost, type IndustryModifiers } from './colonialIndustry.ts';
import { dysonPower, dysonOutput, validDyson, type Dyson } from './colonialMegastructures.ts';
/** Rules v2: deterministic economic simulation, shared by server and training. */
export const GAME_SAVE_KEY = 'edrc-colonial-game-v2';
export const MAX_CYCLES = 36;
export const MIN_COMMISSION_CYCLE = 18;
export const RESOURCE_NAMES = {
  credits: 'Кредиты',
  ore: 'Руда',
  alloy: 'Сплавы',
  parts: 'Компоненты',
  supplies: 'Снабжение',
  data: 'Исследования',
} as const;
export type Resource = keyof typeof RESOURCE_NAMES;
export type Stock = Record<Resource, number>;
export type Building =
  'solar' | 'mine' | 'refinery' | 'factory' | 'farm' | 'lab' | 'port' | 'relay' | 'repairDock' | 'dataCenter';
export const SITES = Array.from({ length: 12 }, (_, i) => ({
  name: [
    'Гелиос',
    'Феррум',
    'Литейная',
    'Вердант',
    'Кузница',
    'Кеплер',
    'Гавань',
    'Горизонт',
    'Эгида',
    'Маяк I',
    'Маяк II',
    'Маяк III',
  ][i],
  role: i >= 9 ? 'relay' : 'industry',
  x: Math.round(310 + 235 * Math.sin((i * Math.PI) / 6)),
  y: Math.round(300 - 235 * Math.cos((i * Math.PI) / 6)),
}));
type Facility = {
  name: string;
  short: string;
  description: string;
  cost: Partial<Stock>;
  power: number;
  turns: number;
  upkeep: number;
  input: Partial<Stock>;
  output: Partial<Stock>;
  repair?: number;
};
export const BUILDINGS: Record<Building, Facility> = {
  solar: {
    name: 'Солнечный массив',
    short: 'Энергия',
    description: '+10 энергии, обслуживание 1 кредит.',
    cost: { credits: 35, alloy: 12 },
    power: 10,
    turns: 1,
    upkeep: 1,
    input: {},
    output: {},
  },
  mine: {
    name: 'Добывающий комплекс',
    short: 'Руда',
    description: '+8 руды за смену, −2 энергии.',
    cost: { credits: 40, alloy: 14 },
    power: -2,
    turns: 2,
    upkeep: 3,
    input: {},
    output: { ore: 8 },
  },
  refinery: {
    name: 'Металлургический завод',
    short: 'Сплавы',
    description: '6 руды → 5 сплавов за смену, −3 энергии.',
    cost: { credits: 45, alloy: 16 },
    power: -3,
    turns: 2,
    upkeep: 4,
    input: { ore: 6 },
    output: { alloy: 5 },
  },
  factory: {
    name: 'Орбитальная верфь',
    short: 'Компоненты',
    description: '3 сплава → 3 компонента за смену, −3 энергии.',
    cost: { credits: 55, alloy: 18, parts: 4 },
    power: -3,
    turns: 3,
    upkeep: 4,
    input: { alloy: 3 },
    output: { parts: 3 },
  },
  farm: {
    name: 'Гидропонный купол',
    short: 'Снабжение',
    description: '+12 снабжения за смену, −2 энергии.',
    cost: { credits: 35, alloy: 12 },
    power: -2,
    turns: 2,
    upkeep: 3,
    input: {},
    output: { supplies: 12 },
  },
  lab: {
    name: 'Исследовательский центр',
    short: 'Наука',
    description: '1 компонент → 3 исследования за смену, −2 энергии.',
    cost: { credits: 50, alloy: 15, parts: 4 },
    power: -2,
    turns: 2,
    upkeep: 4,
    input: { parts: 1 },
    output: { data: 3 },
  },
  port: {
    name: 'Торговый терминал',
    short: 'Доход',
    description: '+12 кредитов за смену, −1 энергия. Ускоряет новые грузовые рейсы.',
    cost: { credits: 50, alloy: 15, parts: 3 },
    power: -1,
    turns: 2,
    upkeep: 2,
    input: {},
    output: { credits: 12 },
  },
  dataCenter: {
    name: 'Дата-центр',
    short: 'Дата-центр',
    description:
      'Требует компьютерного администрирования. Один на домашнюю колонию, без уровней. Для администратора: −10 энергии, −1 снабжения и 4 кредита в смену, в том числе при ожидании. Каждые 6 рабочих смен улучшает один свой форпост за обычные материалы. Можно отключить.',
    cost: { credits: 180, alloy: 60, parts: 20 },
    power: -10,
    turns: 3,
    upkeep: 4,
    input: { supplies: 1 },
    output: {},
  },
  repairDock: {
    name: 'Ремонтный док',
    short: 'Ремонтный док',
    description:
      'Восстанавливает 5 п.п. целостности за смену на уровень. На уровень: −3 энергии, обслуживание 4 кредита, расход 1 сплава и 1 компонента за смену. Требует энергии и материалов; расходы идут и при 100% целостности.',
    cost: { credits: 80, alloy: 25, parts: 8 },
    power: -3,
    turns: 3,
    upkeep: 4,
    input: { alloy: 1, parts: 1 },
    output: {},
    repair: 5,
  },
  relay: {
    name: 'Ретранслятор',
    short: 'Кольцо',
    description:
      'Спутник связи: +5% к доходам форпостов за работающий уровень в галактике (до +75% у трёх спутников V). На уровень: −4 энергии, −1 снабжения, 2 кредита в смену. Нужны энергия и снабжение; дробные прибавки копятся.',
    cost: { credits: 55, alloy: 24, parts: 8 },
    power: -4,
    turns: 3,
    upkeep: 2,
    input: { supplies: 1 },
    output: {},
  },
};
export const SCENARIOS = {
  industry: {
    name: 'Промышленный рубеж',
    description: 'Запустите промышленный пояс и накопите компоненты.',
    data: 30,
    parts: 18,
    supplies: 24,
  },
  science: {
    name: 'Научный форпост',
    description: 'Создайте исследовательский узел дальнего космоса.',
    data: 60,
    parts: 10,
    supplies: 24,
  },
  haven: {
    name: 'Тихая гавань',
    description: 'Подготовьте устойчивую базу снабжения экспедиций.',
    data: 24,
    parts: 12,
    supplies: 65,
  },
} as const;
export type Scenario = keyof typeof SCENARIOS;
export const CONTRACTS = [
  { name: 'Рудный резерв', cargo: 'ore', quantity: 36, reward: 100 },
  { name: 'Помощь переселенцам', cargo: 'supplies', quantity: 40, reward: 110 },
  { name: 'Заказ экспедиционного флота', cargo: 'parts', quantity: 18, reward: 160 },
] as const;
export type Freight = { cargo: Resource; quantity: number; eta: number };
export type GameState = {
  schema: 2;
  endless?: true;
  /** Ephemeral research projection; never stored in a save. */
  efficiency?: IndustryModifiers;
  dyson?: Dyson;
  seed: number;
  scenario: Scenario;
  cycle: number;
  actions: number;
  stock: Stock;
  integrity: number;
  sites: (Building | null)[];
  levels: number[];
  enabled: boolean[];
  construction: { site: number; building: Building; eta: number }[];
  freight: Freight[];
  contracts: number[];
  stability: number;
  outcome: 'playing' | 'won' | 'lost';
  reason: string;
  journal: { cycle: number; text: string }[];
};
export type Action =
  | { type: 'build'; site: number; building: Building }
  | { type: 'upgrade'; site: number }
  | { type: 'toggle'; site: number }
  | { type: 'demolish'; site: number }
  | { type: 'trade'; cargo: 'ore' | 'alloy' | 'parts' | 'supplies'; direction: 'buy' | 'sell' }
  | { type: 'contract'; contract: number }
  | { type: 'convoy'; cargo: 'alloy' | 'supplies' }
  | { type: 'repair' }
  | { type: 'advance' }
  | { type: 'commission' };
export const emptyStock = (): Stock => ({ credits: 0, ore: 0, alloy: 0, parts: 0, supplies: 0, data: 0 });
export function newGame(seed = 731): GameState {
  return {
    schema: 2,
    seed: seed >>> 0,
    scenario: (['industry', 'science', 'haven'] as Scenario[])[(seed >>> 0) % 3],
    cycle: 1,
    actions: 4,
    stock: { credits: 260, ore: 30, alloy: 75, parts: 20, supplies: 65, data: 0 },
    integrity: 100,
    sites: SITES.map(() => null),
    levels: SITES.map(() => 1),
    enabled: SITES.map(() => true),
    construction: [],
    freight: [],
    contracts: [],
    stability: 0,
    outcome: 'playing',
    reason: '',
    journal: [
      {
        cycle: 1,
        text: 'Экспедиция прибыла. Разверните энергетику, добычу и производство. Приёмка кольца — вручную, не раньше смены 18.',
      },
    ],
  };
}
export const status = (s: GameState) => s.outcome;
export const relayCount = (s: GameState) => s.sites.filter((b, i) => b === 'relay' && s.enabled[i]).length;
export function powerReport(s: GameState) {
  const efficiency = industryModifiers(s);
  let generation = 0,
    demand = 0,
    solarLevels = 0;
  s.sites.forEach((b, i) => {
    if (!b || !s.enabled[i]) return;
    const power = BUILDINGS[b].power * s.levels[i];
    if (power > 0) generation += power;
    else demand -= power;
    if (b === 'solar') solarLevels += s.levels[i];
  });
  const solarBonus = 2 * efficiency.photovoltaics * solarLevels;
  const generated = 8 + dysonPower(s) + generation + solarBonus;
  const consumed = efficiencyCost(demand, efficiency.superconductors);
  return { generated, consumed, demand, solarBonus, saved: demand - consumed, balance: generated - consumed };
}
export const powerBalance = (s: GameState) => powerReport(s).balance;
export function upkeepReport(s: GameState) {
  const base = s.sites.reduce(
    (sum, b, i) => sum + (b && s.enabled[i] ? BUILDINGS[b].upkeep * s.levels[i] : 0),
    0,
  );
  const cost = efficiencyCost(base, industryModifiers(s).maintenance);
  return { base, cost, saved: base - cost };
}
const afford = (s: GameState, cost: Partial<Stock>) =>
  (Object.keys(cost) as Resource[]).every((k) => s.stock[k] >= (cost[k] ?? 0));
function spend(s: GameState, cost: Partial<Stock>, factor = 1) {
  for (const k of Object.keys(cost) as Resource[]) s.stock[k] -= (cost[k] ?? 0) * factor;
}
export function nextEvent(s: GameState) {
  const events = [
    { title: 'Спокойный сектор', description: 'Изменений нет.', credits: 0, supplies: 0, integrity: 0 },
    { title: 'Пылевой фронт', description: '−7 целостности.', credits: 0, supplies: 0, integrity: -7 },
    { title: 'Торговый караван', description: '+16 кредитов.', credits: 16, supplies: 0, integrity: 0 },
    { title: 'Гуманитарный рейс', description: '+8 снабжения.', credits: 0, supplies: 8, integrity: 0 },
    { title: 'Техническое окно', description: '+5 целостности.', credits: 0, supplies: 0, integrity: 5 },
    { title: 'Рост потребления', description: '−5 снабжения.', credits: 0, supplies: -5, integrity: 0 },
  ];
  let n = (s.seed ^ Math.imul(s.cycle, 0x45d9f3b)) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0;
  return events[n % events.length];
}
/** Ordered processing: mine → refinery → factory → farm → lab → commerce → relay → repair dock.
 * Short input or blackout idles a whole facility, never creates free outputs. */
function settle(s: GameState) {
  const stock = { ...s.stock };
  const income: Stock = { credits: 35, ore: 0, alloy: 0, parts: 0, supplies: 0, data: 0 };
  const expense: Stock = { credits: 0, ore: 0, alloy: 0, parts: 0, supplies: 6, data: 0 };
  const dyson: Stock = { credits: 0, ore: 0, alloy: 0, parts: 0, supplies: 0, data: 0 };
  stock.credits += income.credits;
  stock.supplies -= expense.supplies;
  const upkeep = upkeepReport(s);
  stock.credits -= upkeep.cost;
  expense.credits = upkeep.cost;
  const efficiency = industryModifiers(s);
  const idle: number[] = [];
  const powered = powerBalance(s) >= 0;
  let repair = 0;
  for (const kind of [
    'solar',
    'mine',
    'refinery',
    'factory',
    'farm',
    'lab',
    'port',
    'relay',
    'repairDock',
    'dataCenter',
  ] as Building[]) {
    s.sites.forEach((b, i) => {
      if (b !== kind || !s.enabled[i]) return;
      const f = BUILDINGS[b];
      const level = s.levels[i];
      const input = Object.fromEntries(
        Object.entries(f.input).map(([k, v]) => [
          k,
          efficiencyCost(v * level, ['ore', 'alloy', 'parts'].includes(k) ? efficiency.recycling : 0),
        ]),
      ) as Partial<Stock>;
      if (
        (!powered && f.power < 0) ||
        !(Object.keys(input) as Resource[]).every((k) => stock[k] >= (input[k] ?? 0))
      ) {
        idle.push(i);
        return;
      }
      for (const k of Object.keys(input) as Resource[]) {
        const amount = input[k] ?? 0;
        stock[k] -= amount;
        expense[k] += amount;
      }
      repair += (f.repair ?? 0) * level;
      for (const k of Object.keys(f.output) as Resource[]) {
        const base = (f.output[k] ?? 0) * level;
        const amount = dysonOutput(s, k, base);
        dyson[k] += amount - base;
        stock[k] += amount;
        income[k] += amount;
      }
    });
  }
  return { stock, idle, income, expense, repair, dyson };
}
/** Recurring flows before events, freight, shortage clamps and empire bonuses.
 * Uses the very same ordered settlement as a real shift, including idle upkeep. */
export function productionReport(s: GameState) {
  const { income, expense, idle, repair, dyson } = settle(s);
  const net = Object.fromEntries(
    (Object.keys(income) as Resource[]).map((k) => [k, income[k] - expense[k]]),
  ) as Stock;
  return { income, expense, net, idle, repair, dyson };
}
export function production(s: GameState): Stock {
  return productionReport(s).net;
}
export const idleSites = (s: GameState) => settle(s).idle;
export function objectives(s: GameState) {
  const g = SCENARIOS[s.scenario];
  return [
    {
      id: 'time',
      label: 'Развитие колонии: не раньше смены 18',
      value: Math.min(s.cycle, 18),
      target: 18,
      met: s.cycle >= 18,
    },
    {
      id: 'relays',
      label: 'Действующие ретрансляторы',
      value: relayCount(s),
      target: 3,
      met: relayCount(s) >= 3 && powerBalance(s) >= 0,
    },
    {
      id: 'contracts',
      label: 'Выполненные контракты',
      value: s.contracts.length,
      target: 2,
      met: s.contracts.length >= 2,
    },
    { id: 'data', label: 'Исследования', value: s.stock.data, target: g.data, met: s.stock.data >= g.data },
    {
      id: 'parts',
      label: 'Резерв компонентов',
      value: s.stock.parts,
      target: g.parts,
      met: s.stock.parts >= g.parts,
    },
    {
      id: 'supplies',
      label: 'Резерв снабжения',
      value: s.stock.supplies,
      target: g.supplies,
      met: s.stock.supplies >= g.supplies,
    },
    { id: 'integrity', label: 'Целостность колонии', value: s.integrity, target: 60, met: s.integrity >= 60 },
    {
      id: 'stability',
      label: 'Устойчивые смены подряд',
      value: s.stability,
      target: 3,
      met: s.stability >= 3 && sustainable(s),
    },
  ];
}
export function sustainable(s: GameState) {
  const d = production(s);
  return (
    powerBalance(s) >= 0 &&
    d.credits >= 0 &&
    d.supplies >= 0 &&
    idleSites(s).length === 0 &&
    s.integrity >= 60
  );
}
export function commissionError(s: GameState) {
  if (s.cycle > MAX_CYCLES) return 'Срок экспедиции истёк.';
  const unmet = objectives(s).filter((g) => !g.met);
  if (s.construction.length) return 'Дождитесь завершения строительства.';
  return unmet.length ? `Не выполнено: ${unmet.map((g) => g.label).join('; ')}.` : null;
}
export function marketPrice(
  s: GameState,
  cargo: 'ore' | 'alloy' | 'parts' | 'supplies',
  direction: 'buy' | 'sell',
) {
  const base = { ore: 2, alloy: 4, parts: 7, supplies: 3 }[cargo];
  const wave = ((s.seed + Math.floor((s.cycle - 1) / 3)) % 3) - 1;
  return Math.max(1, base + wave + (direction === 'buy' ? 1 : -1));
}
export function actionError(s: GameState, a: Action): string | null {
  if (status(s) !== 'playing') return 'Миссия завершена. Начните новую экспедицию.';
  if (a.type === 'advance') return null;
  if (a.type === 'commission') return commissionError(s);
  if (s.actions < 1) return 'Лимит распоряжений исчерпан. Завершите смену.';
  if (a.type === 'build') {
    if (!Number.isInteger(a.site) || !SITES[a.site] || !Object.hasOwn(BUILDINGS, a.building))
      return 'Неизвестный сектор или объект.';
    if (
      a.building === 'dataCenter' &&
      (!s.endless ||
        s.sites.includes('dataCenter') ||
        s.construction.some((q) => q.building === 'dataCenter'))
    )
      return 'Доступен один дата-центр в постоянной галактике.';
    if (s.sites[a.site] || s.construction.some((q) => q.site === a.site)) return 'Сектор занят.';
    if ((SITES[a.site].role === 'relay') !== (a.building === 'relay'))
      return 'Этот объект не подходит для сектора.';
    if (!afford(s, BUILDINGS[a.building].cost)) return 'Недостаточно ресурсов для постройки.';
  } else if (a.type === 'upgrade' || a.type === 'toggle' || a.type === 'demolish') {
    if (!Number.isInteger(a.site) || !s.sites[a.site]) return 'В секторе нет объекта.';
    if (a.type === 'upgrade') {
      if (s.sites[a.site] === 'dataCenter') return 'Дата-центр не требует улучшения: максимум один уровень.';
      if (s.levels[a.site] >= (s.endless ? 5 : 3)) return 'Максимальный уровень.';
      const f = BUILDINGS[s.sites[a.site]!];
      if (!afford(s, Object.fromEntries(Object.entries(f.cost).map(([k, v]) => [k, v * s.levels[a.site]]))))
        return 'Недостаточно ресурсов для улучшения.';
    }
  } else if (a.type === 'contract') {
    if (!Number.isInteger(a.contract) || !CONTRACTS[a.contract]) return 'Неизвестный контракт.';
    if (s.contracts.includes(a.contract)) return 'Контракт уже выполнен.';
    const c = CONTRACTS[a.contract];
    if (s.stock[c.cargo] < c.quantity) return 'Не хватает груза для контракта.';
  } else if (a.type === 'trade' || a.type === 'convoy') {
    const cargo = a.cargo;
    if (!['ore', 'alloy', 'parts', 'supplies'].includes(cargo)) return 'Неизвестный груз.';
    if (a.type === 'trade' && a.direction !== 'buy' && a.direction !== 'sell') return 'Неизвестная сделка.';
    const direction = a.type === 'convoy' ? 'buy' : a.direction;
    if (s.freight.length >= 4) return 'Все четыре грузовых слота заняты.';
    if (direction === 'buy' && s.stock.credits < marketPrice(s, cargo, direction) * 10)
      return 'Недостаточно кредитов.';
    if (direction === 'sell' && s.stock[cargo] < 10) return 'Для продажи нужно 10 единиц груза.';
  } else if (a.type === 'repair') {
    if (s.integrity >= 100) return 'Обшивка не нуждается в ремонте.';
    if (!afford(s, { credits: 20, alloy: 6 })) return 'Для ремонта нужно 20 кредитов и 6 сплавов.';
  } else return 'Неизвестная команда.';
  return null;
}
export function play(s: GameState, a: Action): { state: GameState; error: string | null } {
  const error = actionError(s, a);
  if (error) return { state: s, error };
  const n = structuredClone(s);
  const log = (text: string) => {
    n.journal = [{ cycle: s.cycle, text }, ...n.journal].slice(0, 48);
  };
  if (a.type === 'commission') {
    n.outcome = 'won';
    n.reason = 'Приёмка пройдена: кольцо работает, экономика устойчива, контракты выполнены.';
    log(n.reason);
    return { state: n, error: null };
  }
  if (a.type === 'build') {
    const b = BUILDINGS[a.building];
    spend(n, b.cost);
    n.construction.push({ site: a.site, building: a.building, eta: b.turns });
    log(`${SITES[a.site].name}: заложен ${b.name}, срок ${b.turns} смен.`);
  } else if (a.type === 'upgrade') {
    const b = n.sites[a.site]!;
    spend(n, BUILDINGS[b].cost, n.levels[a.site]);
    n.levels[a.site]++;
    log(`${SITES[a.site].name}: уровень ${n.levels[a.site]}.`);
  } else if (a.type === 'toggle') {
    n.enabled[a.site] = !n.enabled[a.site];
    log(`${SITES[a.site].name}: ${n.enabled[a.site] ? 'запуск' : 'консервация'}.`);
  } else if (a.type === 'demolish') {
    const b = n.sites[a.site]!;
    n.stock.alloy += Math.floor((BUILDINGS[b].cost.alloy ?? 0) / 2);
    n.sites[a.site] = null;
    n.levels[a.site] = 1;
    n.enabled[a.site] = true;
    log(`${SITES[a.site].name}: демонтаж. Возвращена половина базовых сплавов.`);
  } else if (a.type === 'contract') {
    const c = CONTRACTS[a.contract];
    n.stock[c.cargo] -= c.quantity;
    n.stock.credits += c.reward;
    n.contracts.push(a.contract);
    log(`Контракт «${c.name}» выполнен: +${c.reward} кредитов.`);
  } else if (a.type === 'trade' || a.type === 'convoy') {
    const direction = a.type === 'convoy' ? 'buy' : a.direction;
    const price = marketPrice(s, a.cargo, direction) * 10;
    if (direction === 'buy') n.stock.credits -= price;
    else n.stock[a.cargo] -= 10;
    n.freight.push({
      cargo: direction === 'buy' ? a.cargo : 'credits',
      quantity: direction === 'buy' ? 10 : price,
      eta: powerBalance(n) >= 0 && n.sites.some((b, i) => b === 'port' && n.enabled[i]) ? 1 : 2,
    });
    log(
      `${direction === 'buy' ? 'Закупка' : 'Продажа'}: 10 ед. ${RESOURCE_NAMES[a.cargo]}, ${price} кредитов. Рейс отправлен.`,
    );
  } else if (a.type === 'repair') {
    spend(n, { credits: 20, alloy: 6 });
    n.integrity = Math.min(100, n.integrity + 25);
    log('Ремонт: +25 целостности.');
  } else {
    const d = settle(s);
    n.stock = d.stock;
    const e = nextEvent(s);
    n.stock.credits += e.credits;
    n.stock.supplies += e.supplies;
    // Production uses facilities active at the START of this shift. Deliveries
    // arrive before shortage penalties; new facilities start next shift.
    n.freight = n.freight.flatMap((f) => {
      if (f.eta <= 1) {
        n.stock[f.cargo] += f.quantity;
        return [];
      }
      return [{ ...f, eta: f.eta - 1 }];
    });
    n.construction = n.construction.flatMap((q) => {
      if (q.eta <= 1) {
        n.sites[q.site] = q.building;
        return [];
      }
      return [{ ...q, eta: q.eta - 1 }];
    });
    const deficit = Math.max(0, -n.stock.supplies) * 3 + Math.max(0, -n.stock.credits);
    n.stock.supplies = Math.max(0, n.stock.supplies);
    n.stock.credits = Math.max(0, n.stock.credits);
    const beforeRepair = n.integrity + e.integrity - deficit;
    n.integrity = Math.max(0, Math.min(100, beforeRepair + d.repair));
    const repaired = n.integrity - Math.max(0, Math.min(100, beforeRepair));
    // Only an actually sustainable completed shift counts, not newly built output.
    n.stability = sustainable(s) && n.integrity >= 60 && !deficit ? s.stability + 1 : 0;
    n.cycle++;
    n.actions = 4;
    log(
      `${e.title}: ${e.description}${d.idle.length ? ` Простой объектов: ${d.idle.length}.` : ''}${deficit ? ` Дефицит: −${deficit} целостности.` : ''}${d.repair ? ` Авторемонт: +${repaired} п.п. целостности.` : ''}`,
    );
    if (!n.endless && n.integrity <= 0) {
      n.outcome = 'lost';
      n.reason = 'Колония потеряна: целостность достигла нуля.';
    } else if (!n.endless && n.cycle > MAX_CYCLES) {
      n.outcome = 'lost';
      n.reason = 'Срок истёк: приёмка не проведена до конца смены 36.';
    }
    return { state: n, error: null };
  }
  n.actions--;
  return { state: n, error: null };
}
/** Strict bounded save validation. Never import v1 or trust training for account rewards. */
export function restoreGame(raw: string, stockLimit = 100000): GameState | null {
  try {
    if (raw.length > 50000) return null;
    const s = JSON.parse(raw) as GameState;
    const int = (v: unknown, max: number) =>
      typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
    if (
      !s ||
      s.schema !== 2 ||
      s.efficiency !== undefined ||
      (s.endless !== undefined && s.endless !== true) ||
      !int(s.seed, 0xffffffff) ||
      typeof s.scenario !== 'string' ||
      !Object.hasOwn(SCENARIOS, s.scenario) ||
      !int(s.cycle, s.endless ? 1000000000 : 37) ||
      s.cycle < 1 ||
      !int(s.actions, 4) ||
      !int(s.integrity, 100) ||
      !int(s.stability, s.endless ? 1000000000 : 36)
    )
      return null;
    if (!s.stock || !(Object.keys(RESOURCE_NAMES) as Resource[]).every((k) => int(s.stock[k], stockLimit)))
      return null;
    if (
      !Array.isArray(s.sites) ||
      s.sites.length !== 12 ||
      !s.sites.every(
        (b, i) =>
          b === null || (typeof b === 'string' && Object.hasOwn(BUILDINGS, b) && (b === 'relay') === i >= 9),
      )
    )
      return null;
    if (
      !Array.isArray(s.levels) ||
      s.levels.length !== 12 ||
      !validDyson(s.dyson) ||
      !s.levels.every((x) => int(x, s.endless ? 5 : 3) && x >= 1) ||
      !Array.isArray(s.enabled) ||
      s.enabled.length !== 12 ||
      !s.enabled.every((x) => typeof x === 'boolean')
    )
      return null;
    if (
      !Array.isArray(s.construction) ||
      s.construction.length > 12 ||
      !s.construction.every(
        (q) =>
          q &&
          int(q.site, 11) &&
          s.sites[q.site] === null &&
          typeof q.building === 'string' &&
          Object.hasOwn(BUILDINGS, q.building) &&
          (q.building === 'relay') === q.site >= 9 &&
          int(q.eta, 3) &&
          q.eta >= 1,
      ) ||
      new Set(s.construction.map((q) => q.site)).size !== s.construction.length
    )
      return null;
    if (
      s.sites.filter((b) => b === 'dataCenter').length +
        s.construction.filter((q) => q.building === 'dataCenter').length >
        1 ||
      s.sites.some((b, i) => b === 'dataCenter' && (!s.endless || s.levels[i] !== 1)) ||
      (!s.endless && s.construction.some((q) => q.building === 'dataCenter'))
    )
      return null;
    if (
      !Array.isArray(s.freight) ||
      s.freight.length > 4 ||
      !s.freight.every(
        (f) =>
          f &&
          ['credits', 'ore', 'alloy', 'parts', 'supplies'].includes(f.cargo) &&
          int(f.quantity, 1000) &&
          f.quantity > 0 &&
          int(f.eta, 2) &&
          f.eta >= 1,
      )
    )
      return null;
    if (
      !Array.isArray(s.contracts) ||
      !s.contracts.every((i) => int(i, 2)) ||
      new Set(s.contracts).size !== s.contracts.length
    )
      return null;
    if (
      !['playing', 'won', 'lost'].includes(s.outcome) ||
      typeof s.reason !== 'string' ||
      s.reason.length > 500
    )
      return null;
    if (s.outcome === 'won' && (s.integrity <= 0 || commissionError(s))) return null;
    if (!s.endless && s.outcome === 'playing' && (s.integrity <= 0 || s.cycle > 36)) return null;
    if (s.outcome === 'lost' && s.integrity > 0 && s.cycle <= 36) return null;
    if (
      !Array.isArray(s.journal) ||
      s.journal.length > 48 ||
      !s.journal.every(
        (e) =>
          e &&
          int(e.cycle, s.endless ? s.cycle : Math.min(36, s.cycle)) &&
          e.cycle >= 1 &&
          typeof e.text === 'string' &&
          e.text.length <= 1000,
      )
    )
      return null;
    return s;
  } catch {
    return null;
  }
}
