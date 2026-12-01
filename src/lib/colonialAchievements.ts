import type { Empire, SectorState } from './colonialGalaxy.ts';

export const ACHIEVEMENT_CATEGORIES = {
  colony: { name: 'Колония', symbol: '◉', color: '#8bcab1' },
  economy: { name: 'Экономика', symbol: '◈', color: '#d6b77d' },
  science: { name: 'Развитие', symbol: '⌬', color: '#8dbbdf' },
  galaxy: { name: 'Галактика', symbol: '✧', color: '#b5a1dc' },
  fleet: { name: 'Флот', symbol: '⋀', color: '#90bfcf' },
  space: { name: 'Дальний космос', symbol: '☼', color: '#d6a083' },
} as const;
export type AchievementCategory = keyof typeof ACHIEVEMENT_CATEGORIES;
export const ACHIEVEMENT_TIERS = [
  { name: 'Бронза', roman: 'I', color: '#c39a77', points: 10 },
  { name: 'Серебро', roman: 'II', color: '#b7d2df', points: 25 },
  { name: 'Золото', roman: 'III', color: '#edc371', points: 50 },
] as const;
export const ACHIEVEMENTS = {
  scouts: {
    name: 'Исследовательский корпус',
    description: 'Построенные исследовательские корабли.',
    unit: 'кораблей',
    category: 'fleet',
    icon: 'fleet',
    thresholds: [1, 5, 10],
  },
  surveyed: {
    name: 'Картограф неизведанного',
    description: 'Уникальные системы, посещённые исследователями.',
    unit: 'систем',
    category: 'galaxy',
    icon: 'exploration',
    thresholds: [10, 100, 1000],
  },
  piratesFound: {
    name: 'Красные сигнатуры',
    description: 'Обнаруженные исследователями пиратские позиции.',
    unit: 'систем',
    category: 'space',
    icon: 'battle',
    thresholds: [1, 5, 20],
  },
  piratesDefeated: {
    name: 'Охотник на пиратов',
    description: 'Пиратские базы, уничтоженные основным флотом.',
    unit: 'баз',
    category: 'fleet',
    icon: 'battle',
    thresholds: [1, 5, 20],
  },
  scoutEscapes: {
    name: 'Ускользнувший',
    description: 'Успешные уходы исследователей от пиратов.',
    unit: 'спасений',
    category: 'space',
    icon: 'exploration',
    thresholds: [1, 3, 10],
  },
  alienRelics: {
    name: 'Наследие чужих',
    description: 'Захваченные системы с инопланетными реликвиями.',
    unit: 'захватов',
    category: 'science',
    icon: 'science',
    thresholds: [1, 5, 10],
  },
  foundation: {
    name: 'Первая колония',
    description: 'Максимум построенных объектов одновременно. Стройплощадки не считаются.',
    unit: 'объектов',
    category: 'colony',
    icon: 'colony',
    thresholds: [1, 6, 12],
  },
  builder: {
    name: 'Мегаструктура',
    description: 'Наивысший достигнутый уровень промышленного объекта или спутника.',
    unit: 'уровень',
    category: 'colony',
    icon: 'builder',
    thresholds: [3, 4, 5],
  },
  industrialist: {
    name: 'Замкнутый цикл',
    description:
      'Минимальный уровень в комплекте: шахта, металлургия, верфь и лаборатория. Все четыре должны быть построены одновременно.',
    unit: 'уровень комплекта',
    category: 'colony',
    icon: 'industry',
    thresholds: [1, 3, 5],
  },
  veteran: {
    name: 'Долгая история',
    description: 'Достигнутый номер экономической смены. Офлайн-смены учитываются.',
    unit: 'смена',
    category: 'colony',
    icon: 'history',
    thresholds: [100, 500, 2000],
  },
  satellites: {
    name: 'Орбитальная сеть',
    description: 'Сумма уровней построенных спутников связи. Включение не требуется.',
    unit: 'уровней спутников',
    category: 'colony',
    icon: 'satellite',
    thresholds: [1, 9, 15],
  },
  merchant: {
    name: 'Торговый караван',
    description: 'Прибывшие закупки на бирже: одна доставленная партия — один рейс. Продажи не считаются.',
    unit: 'поставок',
    category: 'economy',
    icon: 'trade',
    thresholds: [1, 10, 50],
  },
  wealth: {
    name: 'Казначейство',
    description: 'Наибольший запас кредитов на складе колонии.',
    unit: 'кредитов',
    category: 'economy',
    icon: 'treasury',
    thresholds: [1000, 10000, 100000],
  },
  provisions: {
    name: 'Стратегический резерв',
    description: 'Наибольший запас снабжения на складе колонии.',
    unit: 'снабжения',
    category: 'economy',
    icon: 'supplies',
    thresholds: [100, 1000, 10000],
  },
  scientist: {
    name: 'Научный прорыв',
    description: 'Суммарное число изученных рангов всех технологий.',
    unit: 'рангов технологий',
    category: 'science',
    icon: 'science',
    thresholds: [1, 20, 60],
  },
  coordinator: {
    name: 'Мастер специализаций',
    description: 'Сумма изученных рангов навыков координатора. Очки командиров не входят.',
    unit: 'рангов навыков',
    category: 'science',
    icon: 'skills',
    thresholds: [1, 10, 25],
  },
  pioneer: {
    name: 'Звёздный рубеж',
    description: 'Успешные основания форпостов в нейтральных системах. Автоэкспансия тоже считается.',
    unit: 'оснований',
    category: 'galaxy',
    icon: 'frontier',
    thresholds: [1, 10, 50],
  },
  conqueror: {
    name: 'Новый порядок',
    description: 'Успешные захваты чужих форпостов. Поражения не засчитываются.',
    unit: 'побед',
    category: 'galaxy',
    icon: 'conquest',
    thresholds: [1, 10, 50],
  },
  empire: {
    name: 'Созвездие колоний',
    description: 'Максимум одновременно принадлежащих вам систем в этом мире.',
    unit: 'систем',
    category: 'galaxy',
    icon: 'network',
    thresholds: [8, 25, 100],
  },
  developer: {
    name: 'Развитая периферия',
    description: 'Максимум собственных форпостов с инфраструктурой II или III одновременно.',
    unit: 'форпостов',
    category: 'galaxy',
    icon: 'infrastructure',
    thresholds: [1, 10, 50],
  },
  bastion: {
    name: 'Линия обороны',
    description: 'Максимум собственных форпостов с гарнизоном V одновременно.',
    unit: 'бастионов',
    category: 'galaxy',
    icon: 'shield',
    thresholds: [1, 5, 20],
  },
  armada: {
    name: 'Звёздная армада',
    description: 'Максимальное число готовых кораблей одновременно. Заказы в очереди не считаются.',
    unit: 'кораблей',
    category: 'fleet',
    icon: 'fleet',
    thresholds: [1, 20, 100],
  },
  admiralty: {
    name: 'Адмиралтейство',
    description: 'Число нанятых командиров флота.',
    unit: 'командиров',
    category: 'fleet',
    icon: 'commander',
    thresholds: [1, 2, 3],
  },
  academy: {
    name: 'Командная академия',
    description: 'Наивысший уровень среди командиров флота.',
    unit: 'уровень командира',
    category: 'fleet',
    icon: 'academy',
    thresholds: [2, 5, 10],
  },
  expeditions: {
    name: 'За горизонт',
    description: 'Завершённые гражданские экспедиции всех типов. Активные группы не считаются.',
    unit: 'возвращений',
    category: 'space',
    icon: 'expedition',
    thresholds: [1, 25, 100],
  },
  dyson: {
    name: 'Укротитель звезды',
    description: 'Завершённые стадии Сферы Дайсона. Частичные вклады не считаются.',
    unit: 'стадия Сферы',
    category: 'space',
    icon: 'dyson',
    thresholds: [1, 3, 5],
  },
} as const satisfies Record<
  string,
  {
    name: string;
    description: string;
    unit: string;
    category: AchievementCategory;
    icon: string;
    thresholds: readonly [number, number, number];
  }
>;
export type AchievementId = keyof typeof ACHIEVEMENTS;
export type AchievementIcon = (typeof ACHIEVEMENTS)[AchievementId]['icon'];
export type AchievementProgress = Partial<Record<AchievementId, number>>;
export const ACHIEVEMENT_IDS = Object.keys(ACHIEVEMENTS) as AchievementId[];
const LEGACY_IDS = [
  'foundation',
  'merchant',
  'pioneer',
  'conqueror',
  'builder',
  'scientist',
  'industrialist',
  'veteran',
] as const;
export const hasLegacyAchievementReward = (id: AchievementId) => LEGACY_IDS.some((k) => k === id);
type Owned = Pick<SectorState, 'development' | 'garrison'>;
/** Pure projection, also used for legacy saves. Never writes or awards XP on reads. */
export function achievementValues(p: Empire, owned?: readonly Owned[]): Record<AchievementId, number> {
  const sites = p.colony.sites,
    levels = p.colony.levels;
  const setLevel = Math.min(
    ...(['mine', 'refinery', 'factory', 'lab'] as const).map((b) =>
      Math.max(0, ...sites.map((s, i) => (s === b ? levels[i] : 0))),
    ),
  );
  const ships = (p.fleet ? Object.values(p.fleet.ships).reduce((a, b) => a + b, 0) : 0) +
    (p.operations?.flotillas.reduce((n, f) => n + Object.values(f.ships).reduce((a, b) => a + b, 0), 0) ?? 0);
  const current: Record<AchievementId, number> = {
    scouts: p.exploration?.built ?? 0,
    surveyed: p.exploration?.surveyed.length ?? 0,
    piratesFound: p.exploration?.knownPirates.length ?? 0,
    piratesDefeated: p.exploration?.victories ?? 0,
    scoutEscapes: p.exploration?.escaped ?? 0,
    alienRelics: p.exploration?.relics ?? 0,
    foundation: sites.filter(Boolean).length,
    builder: Math.max(0, ...sites.map((s, i) => (s ? levels[i] : 0))),
    industrialist: setLevel,
    veteran: p.colony.cycle,
    satellites: sites.reduce((a, b, i) => a + (b === 'relay' ? levels[i] : 0), 0),
    merchant: 0,
    wealth: p.colony.stock.credits,
    provisions: p.colony.stock.supplies,
    scientist: Object.values(p.tech).reduce((a, b) => a + b, 0),
    coordinator: Object.values(p.skills ?? {}).reduce((a, b) => a + (b ?? 0), 0),
    pioneer: 0,
    conqueror: p.captures,
    empire: owned?.length ?? 0,
    developer: owned?.filter((s) => (s.development ?? 1) >= 2).length ?? 0,
    bastion: owned?.filter((s) => s.garrison >= 5).length ?? 0,
    armada: ships,
    admiralty: p.fleet?.commanders.length ?? 0,
    academy: Math.max(0, ...(p.fleet?.commanders ?? []).map((c) => Math.min(10, 1 + Math.floor(c.xp / 100)))),
    expeditions: p.expeditions ? p.expeditions.nextId - 1 - p.expeditions.active.length : 0,
    dyson: p.colony.dyson?.stage ?? 0,
  };
  for (const id of ACHIEVEMENT_IDS) {
    const legacy =
      hasLegacyAchievementReward(id) && p.badges.includes(id as (typeof LEGACY_IDS)[number])
        ? ACHIEVEMENTS[id].thresholds[0]
        : 0;
    current[id] = Math.min(
      ACHIEVEMENTS[id].thresholds[2],
      Math.max(current[id], p.achievementProgress?.[id] ?? 0, legacy),
    );
  }
  return current;
}
/** Mutates only an already cloned server document. High-water marks cannot decrease. */
export function recordAchievements(p: Empire, owned?: readonly Owned[]) {
  const values = achievementValues(p, owned),
    next: AchievementProgress = { ...p.achievementProgress };
  for (const id of ACHIEVEMENT_IDS) if (values[id] > 0) next[id] = values[id];
  if (Object.keys(next).length) p.achievementProgress = next;
}
export function countAchievement(p: Empire, id: 'merchant' | 'pioneer', amount: number) {
  if (!Number.isSafeInteger(amount) || amount < 1) throw Error('Некорректный счётчик достижения.');
  const old = achievementValues(p)[id];
  p.achievementProgress = {
    ...p.achievementProgress,
    [id]: Math.min(ACHIEVEMENTS[id].thresholds[2], old + amount),
  };
}
export function achievementView(p: Empire, owned?: readonly Owned[]) {
  const values = achievementValues(p, owned);
  return ACHIEVEMENT_IDS.map((id) => {
    const meta = ACHIEVEMENTS[id],
      value = values[id],
      rank = meta.thresholds.filter((n) => value >= n).length;
    const target = meta.thresholds[Math.min(rank, 2)];
    return {
      id,
      ...meta,
      value,
      rank,
      target,
      progress: rank === 3 ? 100 : Math.min(100, Math.max(0, (value / target) * 100)),
      points: ACHIEVEMENT_TIERS.slice(0, rank).reduce((s, t) => s + t.points, 0),
    };
  });
}
export const COLLECTION_TITLES = [
  { at: 0, name: 'Новый горизонт' },
  { at: 5, name: 'Первопроходец' },
  { at: 15, name: 'Основатель' },
  { at: 30, name: 'Звёздный стратег' },
  { at: 45, name: 'Легенда колонии' },
  { at: 60, name: 'Хранитель галактики' },
] as const;
export function validAchievementProgress(raw: unknown) {
  if (raw === undefined) return true;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  return Object.entries(raw).every(
    ([id, n]) =>
      Object.hasOwn(ACHIEVEMENTS, id) &&
      Number.isSafeInteger(n) &&
      n >= 0 &&
      n <= ACHIEVEMENTS[id as AchievementId].thresholds[2],
  );
}
