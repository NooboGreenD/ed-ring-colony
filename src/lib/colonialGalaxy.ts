/** Persistent universe v3. Shared, deterministic rules; ownership is committed in SQL. */
import {
  newGame,
  play,
  restoreGame,
  productionReport,
  BUILDINGS,
  type Action,
  type GameState,
  type Stock,
  type Resource,
} from './colonialGame.ts';
export const GALAXY_RULES = 3;
/** Append-only expansion: existing IDs 0–60 and their entry routes never move. */
export const GALAXY_RADIUS = 14;
export const GALAXY_SIZE = 1 + 3 * GALAXY_RADIUS * (GALAXY_RADIUS + 1);
export const GALAXY_SAVE_KEY = 'edrc-colonial-galaxy-v3';
export const SHIFT_MS = 10 * 60 * 1000;
export const EXPEDITION_MS = 60000;
export const SHIELD_MS = 10 * 60000;
export const MAX_TERRITORIES = 8;
export const TECH = {
  economy: { name: 'Экономика', description: '+5 кредитов за смену и ранг.', max: 10 },
  fleet: { name: 'Экспедиционный флот', description: '+1 к доступной силе атаки.', max: 5 },
  logistics: { name: 'Логистика', description: '+1 снабжения с каждого форпоста за смену и ранг.', max: 10 },
} as const;
export type Technology = keyof typeof TECH;
export const BADGES = {
  foundation: { name: 'Первая колония', text: 'Ввести первый промышленный объект.' },
  merchant: { name: 'Торговый караван', text: 'Дождаться прибытия закупленного груза.' },
  pioneer: { name: 'Звёздный рубеж', text: 'Занять свободную систему.' },
  conqueror: { name: 'Новый порядок', text: 'Захватить чужой форпост.' },
  builder: { name: 'Мегаструктура', text: 'Улучшить объект до уровня 3.' },
  scientist: { name: 'Научный прорыв', text: 'Изучить первую технологию.' },
  industrialist: {
    name: 'Замкнутый цикл',
    text: 'Одновременно иметь шахту, металлургию, верфь и лабораторию.',
  },
  veteran: { name: 'Долгая история', text: 'Развивать колонию 100 смен.' },
} as const;
export type Badge = keyof typeof BADGES;
export type Empire = {
  schema: 3;
  rules: 3;
  xp: number;
  wins: number;
  bestScore: number;
  visible: boolean;
  colony: GameState;
  tech: Record<Technology, number>;
  badges: Badge[];
  legacyBadges: string[];
  lastAdvanceAt: number;
  expeditionReadyAt: number;
  reliefAt: number;
  captures: number;
};
export type EmpireAccount = { version: number; profile: Empire; nextShiftAt?: number };
export type Sector = {
  id: number;
  q: number;
  r: number;
  name: string;
  resource: 'ore' | 'alloy' | 'parts' | 'supplies';
  richness: number;
  gateway: boolean;
  x: number;
  y: number;
};
const names = [
  'Сол',
  'Сириус',
  'Вега',
  'Альтаир',
  'Эридан',
  'Тау Кита',
  'Капелла',
  'Ригель',
  'Антарес',
  'Арктур',
  'Денеб',
  'Альдебаран',
  'Процион',
  'Полярная',
  'Фомальгаут',
  'Алькор',
  'Мицар',
  'Спика',
  'Регул',
  'Беллатрикс',
  'Альферац',
  'Мира',
  'Садр',
  'Менкалинан',
  'Меропа',
  'Альциона',
  'Электра',
  'Атлас',
  'Майя',
  'Тайгета',
  'Целена',
  'Астеропа',
  'Плеона',
  'Заурак',
  'Дабих',
  'Нашира',
  'Альгеди',
  'Шаула',
  'Саргас',
  'Джаббах',
  'Акраб',
  'Лесат',
  'Граффиас',
  'Сабик',
  'Расальхаг',
  'Унукальхай',
  'Альфекка',
  'Изар',
  'Муфрид',
  'Сегин',
  'Каф',
  'Рукбах',
  'Шедар',
  'Ахернар',
  'Альнаир',
  'Авиор',
  'Миаплацидус',
  'Сухайль',
  'Наос',
  'Альсухайль',
  'Канопус',
];
export const GALAXY: Sector[] = [];
function appendSector(q: number, r: number) {
  const radius = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
  const id = GALAXY.length;
  GALAXY.push({
    id,
    q,
    r,
    name: names[id] ?? `Рубеж ${String(id + 1).padStart(3, '0')}`,
    resource: (['ore', 'alloy', 'parts', 'supplies'] as const)[id % 4],
    richness: 1 + (id % 3),
    gateway: radius === 4 || radius === GALAXY_RADIUS,
    x: Math.sqrt(3) * 46 * (q + r / 2),
    y: 69 * r,
  });
}
// Keep the historical enumeration verbatim; do not regenerate a larger q/r grid.
for (let q = -4; q <= 4; q++)
  for (let r = -4; r <= 4; r++)
    if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= 4) appendSector(q, r);
for (let ring = 5; ring <= GALAXY_RADIUS; ring++)
  for (let q = -ring; q <= ring; q++)
    for (let r = -ring; r <= ring; r++)
      if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) === ring) appendSector(q, r);
const coordinateIndex = new Map(GALAXY.map((s) => [`${s.q},${s.r}`, s.id]));
export const GALAXY_ROUTES: [number, number][] = GALAXY.flatMap((s) =>
  [
    [1, 0],
    [0, 1],
    [-1, 1],
  ].flatMap(([dq, dr]) => {
    const id = coordinateIndex.get(`${s.q + dq},${s.r + dr}`);
    return id === undefined ? [] : [[s.id, id] as [number, number]];
  }),
);
/** Visual depth only; logical adjacency remains axial and server-authoritative. */
export function systemPosition(id: number): [number, number, number] {
  const s = GALAXY[id];
  const d = Math.hypot(s.x, s.y) / 14;
  const angle = Math.atan2(s.y, s.x) + d * 0.006;
  const height = (Math.sin(id * 12.9898) * 2.3 + Math.cos(id * 3.13) * 1.2) * (1 + Math.exp(-d / 20));
  return [Math.cos(angle) * d, height, Math.sin(angle) * d];
}
export const adjacent = (a: number, b: number) => {
  const x = GALAXY[a],
    y = GALAXY[b];
  return (
    !!x && !!y && Math.max(Math.abs(x.q - y.q), Math.abs(x.r - y.r), Math.abs(x.q + x.r - y.q - y.r)) === 1
  );
};
export type SectorState = {
  id: number;
  owner: string | null;
  garrison: number;
  development?: number;
  shieldUntil: number;
  version: number;
};
export type PublicSector = {
  id: number;
  relation: 'neutral' | 'own' | 'rival';
  name: string;
  color: number;
  garrison: number;
  development?: number;
  shieldUntil: number;
  version: number;
};
export type GalaxyRank = {
  rank: number;
  name: string;
  score: number;
  territories: number;
  level: number;
  isYou: boolean;
  color: number;
};
export type GalaxyWorld = {
  revision: number;
  sectors: PublicSector[];
  leaderboard: GalaxyRank[];
  events: { sector: number; kind: string; at: string }[];
  serverTime: number;
};
export type EmpireCommand =
  | {
      op: 'action';
      action: Exclude<Action, { type: 'commission' } | { type: 'convoy'; cargo: 'alloy' | 'supplies' }>;
    }
  | { op: 'research'; tech: Technology }
  | { op: 'visibility'; visible: boolean }
  | { op: 'relief' }
  | { op: 'sector'; sector: number; mode: 'claim' | 'attack' | 'fortify' | 'develop'; strength: number };
export function freshEmpire(xp = 0, visible = false): Empire {
  const colony = newGame(731);
  colony.endless = true;
  colony.stock.credits = 380;
  colony.stock.parts = 35;
  colony.journal = [
    {
      cycle: 1,
      text: 'Галактическая эра началась. Домашняя колония защищена. Развивайте производство и отправляйте экспедиции на общую карту.',
    },
  ];
  return {
    schema: 3,
    rules: 3,
    xp,
    wins: 0,
    bestScore: 0,
    visible,
    colony,
    tech: { economy: 0, fleet: 0, logistics: 0 },
    badges: [],
    legacyBadges: [],
    lastAdvanceAt: 0,
    expeditionReadyAt: 0,
    reliefAt: 0,
    captures: 0,
  };
}
export function normalizeEmpire(raw: unknown): Empire {
  const p = raw as (Omit<Empire, 'rules'> & { rules: number }) | undefined;
  if (!p || typeof p !== 'object') throw Error('Повреждён профиль.');
  if (p.rules === 1 || p.rules === 2 || (p.rules === 3 && !p.colony))
    return {
      ...freshEmpire(Number.isSafeInteger(p.xp) && p.xp >= 0 ? p.xp : 0, p.visible === true),
      legacyBadges: Array.isArray(p.badges) ? p.badges : [],
    };
  if (p.rules !== 3 || p.schema !== 3 || !restoreEmpire(p)) throw Error('Несовместимый профиль галактики.');
  return p as Empire;
}
export function restoreEmpire(raw: unknown): Empire | null {
  try {
    const p = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (
      !p ||
      p.schema !== 3 ||
      p.rules !== 3 ||
      !restoreGame(JSON.stringify(p.colony)) ||
      p.colony.endless !== true ||
      p.colony.outcome !== 'playing'
    )
      return null;
    for (const k of ['xp', 'wins', 'bestScore', 'lastAdvanceAt', 'expeditionReadyAt', 'reliefAt', 'captures'])
      if (!Number.isSafeInteger(p[k]) || p[k] < 0) return null;
    if (
      typeof p.visible !== 'boolean' ||
      !p.tech ||
      !Object.keys(TECH).every(
        (k) => Number.isInteger(p.tech[k]) && p.tech[k] >= 0 && p.tech[k] <= TECH[k as Technology].max,
      )
    )
      return null;
    if (
      !Array.isArray(p.badges) ||
      !p.badges.every((k: Badge) => Object.hasOwn(BADGES, k)) ||
      new Set(p.badges).size !== p.badges.length ||
      !Array.isArray(p.legacyBadges) ||
      p.legacyBadges.length > 50
    )
      return null;
    return p as Empire;
  } catch {
    return null;
  }
}
export const empireLevel = (p: Empire) => 1 + Math.floor(p.xp / 200);
export const baseInfluence = (p: Empire) =>
  p.colony.sites.reduce((n, b, i) => n + (b ? p.colony.levels[i] * 25 : 0), 0) +
  Object.values(p.tech).reduce((a, b) => a + b, 0) * 100;
export function sectorCost(
  c: Extract<EmpireCommand, { op: 'sector' }>,
  sector?: { development?: number },
): Partial<Stock> {
  if (c.mode === 'develop') {
    const level = sector?.development ?? 1;
    return { credits: 100 * level, alloy: 25 * level, parts: 8 * level };
  }
  return c.mode === 'claim'
    ? { credits: 120, alloy: 30, parts: 12 }
    : c.mode === 'fortify'
      ? { credits: 80, alloy: 20, parts: 6 }
      : { credits: 80 * c.strength, alloy: 10 * c.strength, parts: 8 * c.strength };
}
export function sectorError(
  p: Empire,
  c: Extract<EmpireCommand, { op: 'sector' }>,
  sectors: SectorState[],
  user: string,
  now: number,
) {
  const sector = GALAXY[c.sector],
    target = sectors.find((s) => s.id === c.sector);
  if (!sector || !target) return 'Неизвестная система.';
  if (now < p.expeditionReadyAt) return 'Экспедиционный флот возвращается. Дождитесь готовности.';
  const owned = sectors.filter((s) => s.owner === user);
  const domestic = c.mode === 'fortify' || c.mode === 'develop';
  if (!domestic && !sector.gateway && !owned.some((s) => adjacent(s.id, c.sector)))
    return 'Нет маршрута: нужна соседняя система или внешний вход.';
  if (c.mode === 'claim' && target.owner) return 'Система уже занята. Обновите карту.';
  if (c.mode === 'attack' && (!target.owner || target.owner === user))
    return 'Можно атаковать только чужой форпост.';
  if (domestic && target.owner !== user) return 'Изменять можно только собственную систему.';
  if (!domestic && owned.length >= MAX_TERRITORIES)
    return 'Лимит владений: 8 систем. Укрепляйте существующие.';
  if (c.mode === 'attack' && target.shieldUntil > now)
    return 'Действует защита после колонизации или захвата.';
  if (c.mode === 'fortify' && target.garrison >= 5) return 'Гарнизон уже максимального уровня.';
  if (!Number.isInteger(c.strength) || c.strength < 1 || c.strength > 1 + p.tech.fleet)
    return 'Недоступная сила экспедиции.';
  if (c.mode !== 'attack' && c.strength !== 1) return 'Для этой операции сила должна быть равна 1.';
  if (p.colony.integrity < 40) return 'Сначала восстановите целостность домашней колонии до 40%.';
  if (c.mode === 'develop' && (target.development ?? 1) >= 3)
    return 'Инфраструктура системы максимального уровня.';
  const cost = sectorCost(c, target);
  if (Object.entries(cost).some(([k, v]) => p.colony.stock[k as Resource] < v!))
    return 'Недостаточно ресурсов для экспедиции.';
  return null;
}
/** Owned rows only: public UI sectors and private authoritative rows share these fields. */
export function empireShiftBonus(p: Empire, owned: Pick<SectorState, 'id' | 'development'>[]): Stock {
  const bonus: Stock = { credits: 5 * p.tech.economy, ore: 0, alloy: 0, parts: 0, supplies: 0, data: 0 };
  for (const s of owned) {
    const meta = GALAXY[s.id];
    bonus[meta.resource] += meta.richness * (s.development ?? 1);
    bonus.supplies += p.tech.logistics;
  }
  return bonus;
}
export function empireProduction(p: Empire, owned: Pick<SectorState, 'id' | 'development'>[]) {
  const home = productionReport(p.colony);
  const bonus = empireShiftBonus(p, owned);
  const income = { ...home.income };
  const net = { ...home.net };
  for (const k of Object.keys(income) as Resource[]) {
    income[k] += bonus[k];
    net[k] += bonus[k];
  }
  return { ...home, income, net, bonus };
}
export function applyEmpire(
  p: Empire,
  c: EmpireCommand,
  context: { user: string; sectors: SectorState[]; now: number; training?: boolean },
): { profile: Empire; sector?: SectorState; message: string } {
  const n = structuredClone(p);
  const { now, user, sectors } = context;
  let changed: SectorState | undefined;
  let message = 'Приказ выполнен.';
  const log = (s: string) => {
    n.colony.journal = [{ cycle: n.colony.cycle, text: s }, ...n.colony.journal].slice(0, 48);
  };
  const award = (key: Badge, yes: boolean) => {
    if (yes && !n.badges.includes(key)) {
      n.badges.push(key);
      n.xp += 75;
    }
  };
  if (c.op === 'action') {
    if (['commission', 'convoy', 'contract'].includes(c.action.type))
      throw Error('Миссионные команды закрыты. Используйте рынок и общую карту.');
    if (c.action.type === 'advance' && !context.training && now - p.lastAdvanceAt < SHIFT_MS)
      throw Error('Следующая экономическая смена ещё не готова (10 минут).');
    const arrived =
      c.action.type === 'advance' && p.colony.freight.some((f) => f.eta === 1 && f.cargo !== 'credits');
    const r = play(n.colony, c.action);
    if (r.error) throw Error(r.error);
    n.colony = r.state;
    if (c.action.type === 'advance') {
      n.lastAdvanceAt = now;
      n.xp += 2;
      const owned = sectors.filter((s) => s.owner === user);
      const bonus = empireShiftBonus(n, owned);
      for (const k of Object.keys(bonus) as Resource[]) n.colony.stock[k] += bonus[k];
      message = `Смена ${n.colony.cycle}. Доход форпостов: ${owned.length}.`;
    }
    award('foundation', n.colony.sites.some(Boolean));
    award('merchant', arrived);
    award(
      'builder',
      n.colony.sites.some((b, i) => !!b && n.colony.levels[i] === 3),
    );
    award(
      'industrialist',
      (['mine', 'refinery', 'factory', 'lab'] as const).every((b) => n.colony.sites.includes(b)),
    );
    award('veteran', n.colony.cycle >= 100);
  } else if (c.op === 'research') {
    if (!Object.hasOwn(TECH, c.tech)) throw Error('Неизвестная технология.');
    const rank = n.tech[c.tech];
    if (rank >= TECH[c.tech].max) throw Error('Максимальный уровень технологии.');
    const cost = rank + 1;
    if (n.colony.stock.data < 20 * cost || n.colony.stock.credits < 80 * cost)
      throw Error(`Нужно ${20 * cost} исследований и ${80 * cost} кредитов.`);
    n.colony.stock.data -= 20 * cost;
    n.colony.stock.credits -= 80 * cost;
    n.tech[c.tech]++;
    n.xp += 40;
    award('scientist', true);
    message = `Технология «${TECH[c.tech].name}»: уровень ${rank + 1}.`;
    log(message);
  } else if (c.op === 'visibility') {
    n.visible = c.visible;
  } else if (c.op === 'relief') {
    if (n.colony.integrity >= 40) throw Error('Экстренная помощь доступна при целостности ниже 40%.');
    if (n.colony.cycle < n.reliefAt) throw Error('Повторная помощь будет доступна позже.');
    n.colony.integrity = 40;
    n.colony.stock.credits = Math.max(n.colony.stock.credits, 40);
    n.colony.stock.alloy = Math.max(n.colony.stock.alloy, 6);
    n.colony.stock.supplies = Math.max(n.colony.stock.supplies, 30);
    n.reliefAt = n.colony.cycle + 12;
    message = 'Спасательный рейс: колония стабилизирована. Прогресс не потерян.';
    log(message);
  } else {
    const error = sectorError(n, c, sectors, user, now);
    if (error) throw Error(error);
    const target = sectors.find((s) => s.id === c.sector)!;
    for (const [k, v] of Object.entries(sectorCost(c, target))) n.colony.stock[k as Resource] -= v!;
    changed = { ...target, development: target.development ?? 1, version: target.version + 1 };
    n.expeditionReadyAt = now + EXPEDITION_MS;
    if (c.mode === 'develop') {
      changed.development = (changed.development ?? 1) + 1;
      message = `${GALAXY[c.sector].name}: инфраструктура уровня ${changed.development}. Доход форпоста вырос.`;
    } else if (c.mode === 'fortify') {
      changed.garrison++;
      message = `${GALAXY[c.sector].name}: гарнизон ${changed.garrison}.`;
    } else if (c.mode === 'claim' || c.strength > target.garrison) {
      changed.owner = user;
      if (c.mode === 'claim') changed.development = 1;
      changed.garrison = c.mode === 'claim' ? 1 : Math.max(1, c.strength - target.garrison);
      changed.shieldUntil = now + SHIELD_MS;
      if (c.mode === 'attack') {
        n.captures++;
        award('conqueror', true);
      } else award('pioneer', true);
      message = `${GALAXY[c.sector].name}: ${c.mode === 'claim' ? 'форпост основан' : 'система захвачена'}. Защита на 10 минут.`;
    } else {
      changed.garrison = Math.max(1, target.garrison - Math.floor(c.strength / 2));
      message = `${GALAXY[c.sector].name}: атака отражена. Гарнизон противника: ${changed.garrison}. Ресурсы экспедиции израсходованы.`;
    }
    log(message);
  }
  for (const k of Object.keys(n.colony.stock) as Resource[])
    n.colony.stock[k] = Math.min(100000, Math.max(0, n.colony.stock[k]));
  n.bestScore = baseInfluence(n);
  return { profile: n, sector: changed, message };
}

/** Bounded catch-up: never skip a due shift or reset its cadence to request time. */
export function advanceDueEmpire(
  profile: Empire,
  nextShiftAt: number,
  now: number,
  context: { user: string; sectors: SectorState[] },
  limit = 144,
) {
  let p = profile,
    next = nextShiftAt,
    shifts = 0;
  if (
    !Number.isSafeInteger(next) ||
    next <= 0 ||
    !Number.isSafeInteger(now) ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 144
  )
    throw Error('Некорректные часы смены.');
  while (next <= now && shifts < limit) {
    p = applyEmpire(
      p,
      { op: 'action', action: { type: 'advance' } },
      {
        ...context,
        now: next,
        training: true,
      },
    ).profile;
    shifts++;
    next += SHIFT_MS;
  }
  return { profile: p, nextShiftAt: next, shifts };
}
