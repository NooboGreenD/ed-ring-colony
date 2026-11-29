/** Standalone, deterministic single-player simulation. Never reads project data. */
export const GAME_SAVE_KEY = 'edrc-colonial-game-v1';
export const MAX_CYCLES = 12;
export type Resource = 'credits' | 'alloy' | 'supplies';
export type Building = 'solar' | 'mine' | 'farm' | 'relay';
export type Stock = Record<Resource, number>;
export type GameState = {
  schema: 1;
  seed: number;
  cycle: number;
  actions: number;
  stock: Stock;
  integrity: number;
  sites: (Building | null)[];
  journal: { cycle: number; text: string }[];
};
export const SITES = [
  { name: 'Гелиос', role: 'industry', x: 310, y: 86 },
  { name: 'Маяк I', role: 'relay', x: 493, y: 191 },
  { name: 'Феррум', role: 'industry', x: 493, y: 403 },
  { name: 'Маяк II', role: 'relay', x: 310, y: 508 },
  { name: 'Вердант', role: 'industry', x: 127, y: 403 },
  { name: 'Маяк III', role: 'relay', x: 127, y: 191 },
] as const;
export const BUILDINGS: Record<
  Building,
  { name: string; short: string; description: string; cost: Partial<Stock>; power: number }
> = {
  solar: {
    name: 'Солнечный массив',
    short: 'Энергия',
    description: '+5 энергии. Работает сразу после постройки.',
    cost: { credits: 25, alloy: 10 },
    power: 5,
  },
  mine: {
    name: 'Добывающий комплекс',
    short: 'Добыча',
    description: '+9 сплавов каждый цикл. Потребляет 2 энергии.',
    cost: { credits: 30, alloy: 12 },
    power: -2,
  },
  farm: {
    name: 'Гидропонный купол',
    short: 'Снабжение',
    description: '+7 снабжения каждый цикл. Потребляет 1 энергию.',
    cost: { credits: 25, alloy: 10 },
    power: -1,
  },
  relay: {
    name: 'Ретранслятор',
    short: 'Маяк',
    description: 'Часть кольца. Потребляет 3 энергии и 1 снабжения за цикл.',
    cost: { credits: 40, alloy: 28, supplies: 8 },
    power: -3,
  },
};
export const EVENTS = [
  {
    title: 'Попутный транспорт',
    description: 'Независимый пилот передаст 5 сплавов.',
    stock: { alloy: 5 },
    integrity: 0,
  },
  {
    title: 'Пылевой фронт',
    description: 'Микрометеориты повредят обшивку: −8 целостности.',
    stock: {},
    integrity: -8,
  },
  {
    title: 'Субсидия экспедиции',
    description: 'Штаб перечислит 8 кредитов на развитие.',
    stock: { credits: 8 },
    integrity: 0,
  },
  {
    title: 'Гуманитарный рейс',
    description: 'Грузовой корабль доставит 6 снабжения.',
    stock: { supplies: 6 },
    integrity: 0,
  },
  { title: 'Техническое окно', description: 'Дроны восстановят 6 целостности.', stock: {}, integrity: 6 },
  {
    title: 'Задержка поставок',
    description: 'Резервный склад потеряет 3 снабжения.',
    stock: { supplies: -3 },
    integrity: 0,
  },
] as const;
export type Action =
  | { type: 'build'; site: number; building: Building }
  | { type: 'convoy'; cargo: 'alloy' | 'supplies' }
  | { type: 'repair' }
  | { type: 'advance' };
export function newGame(seed = 731): GameState {
  return {
    schema: 1,
    seed: seed >>> 0,
    cycle: 1,
    actions: 2,
    stock: { credits: 120, alloy: 44, supplies: 32 },
    integrity: 100,
    sites: SITES.map(() => null),
    journal: [{ cycle: 1, text: 'Корабль «Пионер» на позиции. Начинаем развёртывание колонии.' }],
  };
}
export const relayCount = (s: GameState) => s.sites.filter((b) => b === 'relay').length;
export const powerBalance = (s: GameState) =>
  4 + s.sites.reduce((n, b) => n + (b ? BUILDINGS[b].power : 0), 0);
export function production(s: GameState): Stock {
  return {
    credits: 12,
    alloy: 2 + s.sites.filter((b) => b === 'mine').length * 9,
    supplies: 2 + s.sites.filter((b) => b === 'farm').length * 7 - 4 - relayCount(s),
  };
}
export function status(s: GameState): 'playing' | 'won' | 'lost' {
  if (s.integrity <= 0) return 'lost';
  if (relayCount(s) === 3 && s.stock.supplies >= 8 && s.integrity >= 50) return 'won';
  return s.cycle > MAX_CYCLES ? 'lost' : 'playing';
}
/** Forecast is exact and visible. No unannounced random penalty after a click. */
export function nextEvent(s: GameState) {
  let n = (s.seed ^ Math.imul(s.cycle, 0x45d9f3b)) >>> 0;
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b) >>> 0;
  return EVENTS[n % EVENTS.length];
}
const afford = (s: GameState, cost: Partial<Stock>) =>
  (Object.keys(cost) as Resource[]).every((k) => s.stock[k] >= (cost[k] ?? 0));
export function actionError(s: GameState, a: Action): string | null {
  if (status(s) !== 'playing') return 'Миссия завершена. Начните новую экспедицию.';
  if (a.type === 'advance') return null;
  if (s.actions < 1) return 'Лимит команд исчерпан. Завершите цикл.';
  if (a.type === 'build') {
    if (!Number.isInteger(a.site) || !SITES[a.site] || !Object.hasOwn(BUILDINGS, a.building))
      return 'Неизвестный сектор или объект.';
    if (s.sites[a.site]) return 'В секторе уже есть объект.';
    if ((SITES[a.site].role === 'relay') !== (a.building === 'relay'))
      return 'Этот объект не подходит для сектора.';
    if (!afford(s, BUILDINGS[a.building].cost)) return 'Недостаточно ресурсов для постройки.';
    if (powerBalance(s) + BUILDINGS[a.building].power < 0)
      return 'Не хватает энергии. Постройте солнечный массив.';
  } else if (a.type === 'convoy') {
    if (a.cargo !== 'alloy' && a.cargo !== 'supplies') return 'Неизвестный груз.';
    if (s.stock.credits < 20) return 'Для конвоя нужно 20 кредитов.';
  } else if (a.type === 'repair') {
    if (s.integrity === 100) return 'Обшивка не нуждается в ремонте.';
    if (!afford(s, { credits: 15, alloy: 5 })) return 'Для ремонта нужно 15 кредитов и 5 сплавов.';
  } else return 'Неизвестная команда.';
  return null;
}
export function play(s: GameState, a: Action): { state: GameState; error: string | null } {
  const error = actionError(s, a);
  if (error) return { state: s, error };
  const n: GameState = { ...s, stock: { ...s.stock }, sites: [...s.sites], journal: [...s.journal] };
  const log = (text: string) => {
    n.journal = [{ cycle: s.cycle, text }, ...n.journal].slice(0, 48);
  };
  const spend = (cost: Partial<Stock>) => {
    for (const key of Object.keys(cost) as Resource[]) n.stock[key] -= cost[key] ?? 0;
  };
  if (a.type === 'build') {
    spend(BUILDINGS[a.building].cost);
    n.sites[a.site] = a.building;
    n.actions--;
    log(`${SITES[a.site].name}: объект «${BUILDINGS[a.building].name}» введён в строй.`);
  } else if (a.type === 'convoy') {
    n.stock.credits -= 20;
    n.stock[a.cargo] += a.cargo === 'alloy' ? 18 : 20;
    n.actions--;
    log(a.cargo === 'alloy' ? 'Конвой доставил 18 сплавов.' : 'Конвой доставил 20 снабжения.');
  } else if (a.type === 'repair') {
    spend({ credits: 15, alloy: 5 });
    n.integrity = Math.min(100, n.integrity + 20);
    n.actions--;
    log('Ремонтные дроны восстановили 20 целостности.');
  } else {
    const delta = production(s);
    for (const key of Object.keys(delta) as Resource[]) n.stock[key] += delta[key];
    const event = nextEvent(s);
    for (const key of Object.keys(event.stock) as Resource[])
      n.stock[key] += (event.stock as Partial<Stock>)[key] ?? 0;
    const shortage = Math.max(0, -n.stock.supplies);
    n.stock.supplies = Math.max(0, n.stock.supplies);
    n.integrity = Math.max(0, Math.min(100, n.integrity + event.integrity - shortage * 4));
    n.cycle++;
    n.actions = 2;
    log(
      `${event.title}. ${event.description}${shortage ? ` Дефицит снабжения: −${shortage * 4} целостности.` : ''}`,
    );
  }
  return { state: n, error: null };
}
/** Versioned, bounded local-only save. Reject corrupt or incompatible data. */
export function restoreGame(raw: string): GameState | null {
  try {
    if (raw.length > 30000) return null;
    const s = JSON.parse(raw) as GameState;
    const int = (v: unknown, max: number) =>
      typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= max;
    if (
      !s ||
      s.schema !== 1 ||
      !int(s.seed, 0xffffffff) ||
      !int(s.cycle, 13) ||
      s.cycle < 1 ||
      !int(s.actions, 2) ||
      !int(s.integrity, 100)
    )
      return null;
    if (!s.stock || !(['credits', 'alloy', 'supplies'] as Resource[]).every((k) => int(s.stock[k], 10000)))
      return null;
    if (
      !Array.isArray(s.sites) ||
      s.sites.length !== SITES.length ||
      !s.sites.every(
        (b, i) =>
          b === null ||
          (typeof b === 'string' &&
            Object.hasOwn(BUILDINGS, b) &&
            (b === 'relay') === (SITES[i].role === 'relay')),
      )
    )
      return null;
    if (
      !Array.isArray(s.journal) ||
      s.journal.length > 48 ||
      !s.journal.every(
        (e) => e && int(e.cycle, 12) && e.cycle >= 1 && typeof e.text === 'string' && e.text.length <= 600,
      )
    )
      return null;
    if (powerBalance(s) < 0) return null;
    return s;
  } catch {
    return null;
  }
}
