import { dysonReady, investDyson } from './colonialMegastructures.ts';
import {
  freshFleet,
  validFleet,
  SHIPS,
  spendFleet,
  advanceFleet,
  fleetBattle,
  fleetCount,
  commanderLevel,
  shipyardOperational,
  type Fleet,
  type Ship,
  type Specialty,
} from './colonialFleet.ts';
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
import { GALAXY, GALAXY_SIZE, GALAXY_NEIGHBORS, adjacent, SPECIAL_POINTS } from './colonialGalaxyMap.ts';
export {
  GALAXY,
  GALAXY_SIZE,
  GALAXY_RADIUS,
  GALAXY_ARMS,
  CORE_ID,
  CORE_ROUTES,
  ARM_CROSSINGS,
  systemName,
  GALAXY_ROUTES,
  GALAXY_NEIGHBORS,
  STARTER_IDS,
  MAX_WORLD_PLAYERS,
  adjacent,
  systemPosition,
  SPECIAL_POINTS,
} from './colonialGalaxyMap.ts';
export type { Sector } from './colonialGalaxyMap.ts';
export const GALAXY_SAVE_KEY = 'edrc-colonial-galaxy-v3';
export const SHIFT_MS = 10 * 60 * 1000;
export const EXPEDITION_MS = 60000;
export const SHIELD_MS = 10 * 60000;
export const MAX_TERRITORIES = 8;
export const TECH = {
  economy: { name: 'Экономика', description: '+5 кредитов за смену и ранг.', max: 10 },
  fleet: { name: 'Экспедиционный флот', description: '+1 к доступной силе атаки.', max: 5 },
  expansion: {
    name: 'Автономная экспансия',
    description:
      'После 8 владений: без лимита территорий. Раз в 6 смен основывает соседний свободный форпост без соперников поблизости, за обычную стоимость. Стартовые маяки исключены.',
    max: 1,
  },
  logistics: { name: 'Логистика', description: '+1 снабжения с каждого форпоста за смену и ранг.', max: 10 },
  dyson: {
    name: 'Звёздная инженерия',
    description:
      'Открывает Сферу Дайсона. Нужны шахта, металлургия, верфь, гидропоника и лаборатория уровня 5.',
    max: 1,
  },
  shipyard: {
    name: 'Корабельная архитектура',
    description: 'Фрегаты I, крейсеры III, носители V, мегакорабли VIII.',
    max: 8,
  },
  weapons: { name: 'Корабельное вооружение', description: '+8% ударной мощи за уровень.', max: 10 },
  armor: { name: 'Композитная броня', description: '+8% защиты и стойкости за уровень.', max: 10 },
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
  fleet?: Fleet;
  expansionProgress?: number;
  expansionUnlocked?: boolean;
  expansionPaused?: boolean;
};
export type EmpireAccount = { version: number; profile: Empire; nextShiftAt?: number };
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
  | { op: 'dyson'; resource: Resource; amount: number }
  | { op: 'ship'; ship: Ship; quantity: number }
  | { op: 'recruit'; specialty: Specialty }
  | { op: 'commander'; id: number; mode: 'assign' | 'train' }
  | { op: 'battle'; sector: number }
  | { op: 'research'; tech: Technology }
  | { op: 'visibility'; visible: boolean }
  | { op: 'relief' }
  | { op: 'expansion'; paused: boolean }
  | {
      op: 'sector';
      sector: number;
      mode: 'claim' | 'attack' | 'fortify' | 'develop' | 'abandon';
      strength: number;
    };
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
    tech: { economy: 0, fleet: 0, logistics: 0, expansion: 0, dyson: 0, shipyard: 0, weapons: 0, armor: 0 },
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
  const restored = p.rules === 3 && p.schema === 3 ? restoreEmpire(p) : null;
  if (!restored) throw Error('Несовместимый профиль галактики.');
  return restored;
}
export function restoreEmpire(raw: unknown): Empire | null {
  try {
    let p = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (
      !p ||
      p.schema !== 3 ||
      p.rules !== 3 ||
      !restoreGame(JSON.stringify(p.colony)) ||
      p.colony.endless !== true ||
      p.colony.outcome !== 'playing'
    )
      return null;
    if (p.tech) {
      const tech = { ...p.tech };
      for (const k of ['expansion', 'dyson', 'shipyard', 'weapons', 'armor'])
        if (!Object.hasOwn(tech, k)) tech[k] = 0;
      p = { ...p, tech };
    }
    if (!validFleet(p.fleet)) return null;
    if (
      p.expansionProgress !== undefined &&
      (!Number.isInteger(p.expansionProgress) || p.expansionProgress < 0 || p.expansionProgress > 6)
    )
      return null;
    if (p.expansionPaused !== undefined && typeof p.expansionPaused !== 'boolean') return null;
    if (p.expansionUnlocked !== undefined && typeof p.expansionUnlocked !== 'boolean') return null;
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
  if (c.mode === 'abandon') return {};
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
  if (c.mode === 'abandon')
    return target.owner !== user
      ? 'Отказаться можно только от своего форпоста.'
      : c.strength !== 1
        ? 'Для этой операции сила должна быть равна 1.'
        : null;
  if (now < p.expeditionReadyAt) return 'Экспедиционный флот возвращается. Дождитесь готовности.';
  const owned = sectors.filter((s) => s.owner === user);
  const domestic = c.mode === 'fortify' || c.mode === 'develop';
  if (
    !domestic &&
    !(owned.length ? owned.some((s) => adjacent(s.id, c.sector)) : c.mode === 'claim' && sector.gateway)
  )
    return 'Нет маршрута: расширение возможно только от своих соседних владений; первый форпост — на стартовом маяке.';
  if (c.mode === 'claim' && sector.gateway && owned.length)
    return 'Свободный стартовый маяк оставлен новым пилотам.';
  if (c.mode === 'claim' && target.owner) return 'Система уже занята. Обновите карту.';
  if (c.mode === 'attack' && (!target.owner || target.owner === user))
    return 'Можно атаковать только чужой форпост.';
  if (domestic && target.owner !== user) return 'Изменять можно только собственную систему.';
  if (!domestic && owned.length >= MAX_TERRITORIES && !p.tech.expansion)
    return 'Достигнуты 8 владений. Исследуйте автономную экспансию.';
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
    if (meta.special) {
      const point = SPECIAL_POINTS[meta.special];
      bonus[point.resource] += point.amount;
    }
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
  context: { user: string; sectors: SectorState[]; now: number; training?: boolean; defender?: Empire },
): { profile: Empire; sector?: SectorState; message: string; defender?: Empire } {
  const n = structuredClone(p);
  const { now, user, sectors } = context;
  let changed: SectorState | undefined;
  let defender: Empire | undefined;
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
      if (n.fleet) advanceFleet(n.fleet, shipyardOperational(p.colony));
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
  } else if (c.op === 'dyson') {
    if (!n.tech.dyson || !dysonReady(n.colony))
      throw Error('Нужны звёздная инженерия и все пять производственных зданий уровня 5.');
    investDyson(n.colony, c.resource, c.amount);
    message = 'Вклад в Сферу Дайсона сохранён.';
    log(message);
  } else if (c.op === 'ship') {
    const ship = SHIPS[c.ship];
    n.fleet ??= freshFleet();
    if (!ship || !Number.isInteger(c.quantity) || c.quantity < 1 || c.quantity > 10)
      throw Error('Некорректный заказ кораблей.');
    if (n.tech.shipyard < ship.rank || (c.ship === 'titan' && (n.tech.weapons < 5 || n.tech.armor < 5)))
      throw Error('Недостаточный уровень корабельных технологий.');
    if (!shipyardOperational(n.colony))
      throw Error('Нужна работающая верфь, энергия, сырьё и целостность от 40%.');
    if (
      n.fleet.queue.length >= 3 ||
      n.fleet.ships[c.ship] +
        n.fleet.queue.filter((q) => q.ship === c.ship).reduce((v, q) => v + q.quantity, 0) +
        c.quantity >
        1000
    )
      throw Error('Очередь или лимит кораблей заполнены.');
    spendFleet(n.colony.stock, ship.cost, c.quantity);
    n.fleet.queue.push({ ship: c.ship, quantity: c.quantity, eta: ship.turns });
    message = 'Заказ принят верфью.';
  } else if (c.op === 'recruit') {
    n.fleet ??= freshFleet();
    if (n.fleet.commanders.length >= 3) throw Error('Штаб укомплектован: максимум 3 командира.');
    spendFleet(n.colony.stock, { credits: 500, data: 30 });
    const id = n.fleet.commanders.length + 1;
    n.fleet.commanders.push({ id, specialty: c.specialty, xp: 0 });
    n.fleet.assigned ??= id;
    message = 'Командир принят на службу.';
  } else if (c.op === 'commander') {
    n.fleet ??= freshFleet();
    const commander = n.fleet.commanders.find((x) => x.id === c.id);
    if (!commander) throw Error('Командир не найден.');
    if (c.mode === 'assign') n.fleet.assigned = c.id;
    else {
      const level = commanderLevel(commander);
      if (level >= 10) throw Error('Максимальный уровень командира.');
      spendFleet(n.colony.stock, { credits: 200 * level, data: 20 * level });
      commander.xp = Math.min(900, commander.xp + 100);
    }
    message = 'Приказ штабу выполнен.';
  } else if (c.op === 'battle') {
    const order = { op: 'sector', mode: 'attack', sector: c.sector, strength: 1 } as const;
    const error = sectorError(n, order, sectors, user, now);
    if (error) throw Error(error);
    if (!context.defender) throw Error('Профиль защитника недоступен. Обновите карту.');
    defender = structuredClone(context.defender);
    n.fleet ??= freshFleet();
    defender.fleet ??= freshFleet();
    spendFleet(n.colony.stock, sectorCost(order));
    const target = sectors.find((s) => s.id === c.sector)!;
    const battle = fleetBattle(n.fleet, defender.fleet, n.tech, defender.tech, target.garrison);
    message = battle.report;
    changed = {
      ...target,
      version: target.version + 1,
      garrison: battle.won ? 1 : Math.max(1, target.garrison - 1),
    };
    if (battle.won) {
      changed.owner = user;
      changed.shieldUntil = now + SHIELD_MS;
      n.captures++;
      award('conqueror', true);
    }
    n.expeditionReadyAt = now + EXPEDITION_MS;
    log(message);
    defender.colony.journal = [
      { cycle: defender.colony.cycle, text: message },
      ...defender.colony.journal,
    ].slice(0, 48);
  } else if (c.op === 'expansion') {
    if (!n.tech.expansion) throw Error('Сначала исследуйте автономную экспансию.');
    n.expansionPaused = c.paused;
  } else if (c.op === 'research') {
    if (!Object.hasOwn(TECH, c.tech)) throw Error('Неизвестная технология.');
    if (c.tech === 'expansion' && !n.expansionUnlocked && sectors.filter((s) => s.owner === user).length < 8)
      throw Error('Для исследования нужно набрать 8 владений.');
    if (c.tech === 'dyson' && !dysonReady(n.colony))
      throw Error('Нужны все пять производственных зданий уровня 5.');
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
    if (c.mode === 'attack' && context.defender?.fleet && fleetCount(context.defender.fleet) > 0)
      throw Error('Систему защищают корабли. Используйте боевой флот.');
    const error = sectorError(n, c, sectors, user, now);
    if (error) throw Error(error);
    const target = sectors.find((s) => s.id === c.sector)!;
    for (const [k, v] of Object.entries(sectorCost(c, target))) n.colony.stock[k as Resource] -= v!;
    changed = { ...target, development: target.development ?? 1, version: target.version + 1 };
    n.expeditionReadyAt = now + EXPEDITION_MS;
    if (c.mode === 'abandon') {
      changed = { ...changed, owner: null, development: 1, garrison: 0, shieldUntil: 0 };
      n.expansionPaused = true;
      n.expeditionReadyAt = p.expeditionReadyAt;
      message = `${GALAXY[c.sector].name}: форпост оставлен без возврата ресурсов. Автоэкспансия приостановлена. Домашняя колония сохранена.`;
    } else if (c.mode === 'develop') {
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
  if (
    sectors.filter((s) => s.owner === user).length +
      (changed?.owner === user && sectors[changed.id]?.owner !== user ? 1 : 0) >=
    8
  )
    n.expansionUnlocked = true;
  n.bestScore = baseInfluence(n);
  return { profile: n, sector: changed, message, ...(defender ? { defender } : {}) };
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
  let rows = context.sectors.map((s) => ({ ...s }));
  const changes = new Map<number, SectorState>();
  while (next <= now && shifts < limit) {
    p = applyEmpire(
      p,
      { op: 'action', action: { type: 'advance' } },
      { ...context, sectors: rows, now: next, training: true },
    ).profile;
    if (p.tech.expansion && !p.expansionPaused) {
      p = { ...p, expansionProgress: Math.min(6, (p.expansionProgress ?? 0) + 1) };
      if ((p.expansionProgress ?? 0) >= 6) {
        const owned = new Set(rows.filter((s) => s.owner === context.user).map((s) => s.id));
        const candidates = new Set<number>();
        for (const id of owned) for (const n of GALAXY_NEIGHBORS[id]) candidates.add(n);
        for (const id of [...candidates].sort((a, b) => a - b)) {
          if (
            rows[id].owner ||
            GALAXY[id].gateway ||
            GALAXY_NEIGHBORS[id].some((n) => rows[n].owner && rows[n].owner !== context.user)
          )
            continue;
          const command = { op: 'sector', mode: 'claim', sector: id, strength: 1 } as const;
          if (sectorError(p, command, rows, context.user, next)) continue;
          const claimed = applyEmpire(p, command, { ...context, sectors: rows, now: next, training: true });
          p = { ...claimed.profile, expansionProgress: 0 };
          const changed = claimed.sector!;
          rows[id] = changed;
          changes.set(id, changed);
          p.colony.journal[0].text = 'Автоэкспансия: ' + p.colony.journal[0].text;
          break;
        }
      }
    }
    shifts++;
    next += SHIFT_MS;
  }
  return { profile: p, nextShiftAt: next, shifts, sectors: [...changes.values()] };
}
