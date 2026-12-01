import { warehouseCapacity } from './colonialCapacity.ts';
import { recordAchievements } from './colonialAchievements.ts';
import type { Empire, Technology } from './colonialGalaxy.ts';
import { RESOURCE_NAMES, type Stock, type Resource } from './colonialGame.ts';
import { skillRank } from './colonialEmpireSkills.ts';

export const EXPEDITION_CATEGORIES = {
  exploration: { name: 'Разведка', icon: 'pathfinder' },
  industry: { name: 'Промышленность', icon: 'extraction' },
  science: { name: 'Наука', icon: 'scientist' },
  relief: { name: 'Помощь', icon: 'engineer' },
  commerce: { name: 'Торговля', icon: 'economy' },
} as const;
export type ExpeditionCategory = keyof typeof EXPEDITION_CATEGORIES;
export const EXPEDITION_MISSIONS = {
  debris: {
    category: 'exploration',
    name: 'Разведка обломков',
    tag: 'БЛИЖНИЙ СЕКТОР',
    description: 'Обследование старого орбитального поля. Быстрый рейс за рудой и находками.',
    minutes: 5,
    supplies: 12,
    rewards: { credits: 60, ore: 20, data: 3 },
    xp: 5,
    requires: [],
  },
  mining: {
    category: 'industry',
    name: 'Астероидная разработка',
    tag: 'ДОБЫЧА',
    description: 'Высадка автоматических буров в богатом металлами поясе.',
    minutes: 15,
    supplies: 28,
    rewards: { credits: 120, ore: 90, alloy: 12 },
    xp: 10,
    requires: [{ tech: 'logistics', rank: 1 }],
  },
  salvage: {
    category: 'relief',
    name: 'Спасательная операция',
    tag: 'УТИЛИЗАЦИЯ',
    description: 'Возврат промышленного оборудования с покинутой станции.',
    minutes: 30,
    supplies: 48,
    rewards: { credits: 240, alloy: 32, parts: 18 },
    xp: 15,
    requires: [{ tech: 'shipyard', rank: 1 }],
  },
  survey: {
    category: 'science',
    name: 'Научная экспедиция',
    tag: 'ИССЛЕДОВАНИЯ',
    description: 'Исследование сигнала на границе системы. Данные для лабораторий колонии.',
    minutes: 45,
    supplies: 65,
    rewards: { credits: 200, data: 45, parts: 10 },
    xp: 20,
    requires: [{ tech: 'logistics', rank: 2 }],
  },
  trade: {
    category: 'commerce',
    name: 'Дальний торговый рейс',
    tag: 'КОНТРАКТ',
    description: 'Разовая доставка груза на дальнюю станцию за кредитное вознаграждение.',
    minutes: 60,
    supplies: 90,
    rewards: { credits: 650, alloy: 20 },
    xp: 25,
    requires: [
      { tech: 'economy', rank: 3 },
      { tech: 'logistics', rank: 2 },
    ],
  },
  beacon: {
    category: 'exploration',
    name: 'Калибровка маяков',
    tag: 'НАВИГАЦИЯ',
    description: 'Проверка навигационных маяков на ближних маршрутах. Короткий рейс за данными.',
    minutes: 3,
    supplies: 10,
    rewards: { credits: 25, data: 4 },
    xp: 3,
    requires: [],
  },
  courier: {
    category: 'commerce',
    name: 'Срочная почта',
    tag: 'КУРЬЕР',
    description: 'Доставка гражданской корреспонденции соседнему аванпосту. Быстрый оборот кредитов.',
    minutes: 8,
    supplies: 18,
    rewards: { credits: 105 },
    xp: 6,
    requires: [],
  },
  ice: {
    category: 'industry',
    name: 'Ледовый караван',
    tag: 'ЛЕДЯНОЙ ПОЯС',
    description:
      'Заготовка льда и минералов для гидропоники. Пополняет снабжение, но связывает группу надолго.',
    minutes: 20,
    supplies: 24,
    rewards: { ore: 18, supplies: 54 },
    xp: 9,
    requires: [{ tech: 'logistics', rank: 1 }],
  },
  rescue: {
    category: 'relief',
    name: 'Поиск спасательных капсул',
    tag: 'СПАСЕНИЕ',
    description: 'Эвакуация гражданского экипажа. Благодарность станции и координаторский опыт.',
    minutes: 12,
    supplies: 22,
    rewards: { credits: 70, parts: 6 },
    xp: 16,
    requires: [],
  },
  relay: {
    category: 'science',
    name: 'Архив ретранслятора',
    tag: 'АРХИВ',
    description: 'Снятие резервных копий заброшенного ретранслятора без вмешательства в общую сеть.',
    minutes: 18,
    supplies: 30,
    rewards: { data: 24, parts: 4 },
    xp: 11,
    requires: [{ tech: 'logistics', rank: 1 }],
  },
  metals: {
    category: 'industry',
    name: 'Редкие металлы',
    tag: 'ПЕРЕРАБОТКА',
    description: 'Сбор концентрата в плотном астероидном поле. Основная награда — сплавы.',
    minutes: 35,
    supplies: 55,
    rewards: { ore: 30, alloy: 50 },
    xp: 17,
    requires: [{ tech: 'shipyard', rank: 1 }],
  },
  hospital: {
    category: 'relief',
    name: 'Гуманитарный коридор',
    tag: 'МЕДИЦИНА',
    description: 'Сопровождение медицинского груза к удалённому поселению. Много опыта, скромная оплата.',
    minutes: 25,
    supplies: 42,
    rewards: { credits: 100, data: 10 },
    xp: 32,
    requires: [{ tech: 'logistics', rank: 1 }],
  },
  cartography: {
    category: 'exploration',
    name: 'Картография туманности',
    tag: 'КАРТОГРАФИЯ',
    description: 'Измерение безопасных гражданских маршрутов. Не захватывает территории на общей карте.',
    minutes: 40,
    supplies: 58,
    rewards: { credits: 120, data: 38 },
    xp: 24,
    requires: [{ tech: 'logistics', rank: 2 }],
  },
  workshop: {
    category: 'relief',
    name: 'Мобильная мастерская',
    tag: 'РЕМОНТ',
    description: 'Восстановление гражданского дока в обмен на запасные узлы. Не меняет здания своей колонии.',
    minutes: 50,
    supplies: 76,
    rewards: { credits: 160, parts: 46 },
    xp: 26,
    requires: [{ tech: 'shipyard', rank: 2 }],
  },
  exchange: {
    category: 'commerce',
    name: 'Промышленный обмен',
    tag: 'ОБМЕН',
    description: 'Доставка контрактных грузов промышленному консорциуму. Оплата компонентами и сплавами.',
    minutes: 45,
    supplies: 68,
    rewards: { credits: 180, parts: 28, alloy: 24 },
    xp: 21,
    requires: [{ tech: 'economy', rank: 2 }],
  },
  comet: {
    category: 'science',
    name: 'Проба кометного ядра',
    tag: 'ЭКЗОХИМИЯ',
    description: 'Длительный сбор образцов на нестабильной орбите. Исследования и минералы для лабораторий.',
    minutes: 75,
    supplies: 98,
    rewards: { data: 72, ore: 45 },
    xp: 34,
    requires: [{ tech: 'logistics', rank: 3 }],
  },
  foundry: {
    category: 'industry',
    name: 'Перезапуск плавильни',
    tag: 'ИНФРАСТРУКТУРА',
    description:
      'Помощь независимой плавильне в запуске оборудования. Крупная партия сплавов после возвращения.',
    minutes: 90,
    supplies: 125,
    rewards: { alloy: 110, parts: 20 },
    xp: 38,
    requires: [{ tech: 'shipyard', rank: 3 }],
  },
  observatory: {
    category: 'science',
    name: 'Дежурство обсерватории',
    tag: 'ГЛУБОКИЙ КОСМОС',
    description: 'Долгая серия наблюдений вдали от помех. Максимум данных вместо быстрой прибыли.',
    minutes: 120,
    supplies: 150,
    rewards: { data: 125, credits: 160 },
    xp: 48,
    requires: [{ tech: 'logistics', rank: 3 }],
  },
  convoy: {
    category: 'commerce',
    name: 'Межсекторный конвой',
    tag: 'КОНСОРЦИУМ',
    description: 'Крупный гражданский контракт. Высокая выплата ценой длительной занятости группы.',
    minutes: 100,
    supplies: 155,
    rewards: { credits: 1150, supplies: 25 },
    xp: 40,
    requires: [
      { tech: 'economy', rank: 4 },
      { tech: 'logistics', rank: 3 },
    ],
  },
  pioneer: {
    category: 'exploration',
    name: 'Поддержка первопроходцев',
    tag: 'ДАЛЬНИЙ РУБЕЖ',
    description:
      'Доставка оборудования научному лагерю на дальнем рубеже. Разнообразный груз и большой опыт без основания колонии.',
    minutes: 180,
    supplies: 210,
    rewards: { credits: 450, ore: 80, parts: 55, data: 65 },
    xp: 70,
    requires: [
      { tech: 'logistics', rank: 3 },
      { tech: 'shipyard', rank: 2 },
    ],
  },
} as const;
export type ExpeditionMission = keyof typeof EXPEDITION_MISSIONS;
export type ExpeditionFlight = {
  id: number;
  mission: ExpeditionMission;
  sentAt: number;
  returnsAt: number;
  supplies: number;
  rewards: Partial<Stock>;
  xp: number;
};
export type ExpeditionReport = ExpeditionFlight & {
  credited: Partial<Stock>;
  settledAt: number;
};
export type ExpeditionState = {
  nextId: number;
  active: ExpeditionFlight[];
  reports: ExpeditionReport[];
};
export const expeditionCapacity = (p: Empire) => 1 + skillRank(p, 'dispatcher');
export function expeditionOffer(p: Empire, mission: ExpeditionMission) {
  const m = EXPEDITION_MISSIONS[mission];
  const duration = (m.minutes * 60000 * (100 - 10 * skillRank(p, 'pathfinder'))) / 100;
  const supplies = Math.ceil((m.supplies * (100 - 10 * skillRank(p, 'provisioner'))) / 100);
  const rewards = Object.fromEntries(
    Object.entries(m.rewards).map(([k, v]) => [
      k,
      Math.floor((v * (100 + 10 * skillRank(p, 'scavenger'))) / 100),
    ]),
  ) as Partial<Stock>;
  const requirements: { tech: Technology; rank: number; met: boolean }[] = m.requires.map((d) => ({
    ...d,
    met: p.tech[d.tech] >= d.rank,
  }));
  const reason = requirements.some((d) => !d.met)
    ? 'Требуется развитие технологий'
    : p.colony.integrity < 40
      ? 'Восстановите целостность до 40%'
      : (p.expeditions?.active.length ?? 0) >= expeditionCapacity(p)
        ? 'Все экспедиционные группы заняты'
        : p.colony.stock.supplies < supplies
          ? 'Недостаточно снабжения'
          : p.expeditions?.nextId === 2147483647
            ? 'Достигнут предел журнала отправлений'
            : null;
  return { duration, supplies, rewards, xp: m.xp, requirements, reason };
}
/** Catalog preferences are local UI only; dispatch always recalculates the offer. */
export function expeditionCatalog(
  p: Empire,
  options: {
    category?: ExpeditionCategory | 'all';
    search?: string;
    availableOnly?: boolean;
    reward?: Resource | 'all';
    sort?: 'duration' | 'xp' | 'supplies';
  } = {},
) {
  const query = (options.search ?? '').trim().toLocaleLowerCase('ru-RU');
  return (Object.keys(EXPEDITION_MISSIONS) as ExpeditionMission[])
    .map((id) => ({
      id,
      mission: EXPEDITION_MISSIONS[id],
      offer: expeditionOffer(p, id),
    }))
    .filter(
      ({ mission, offer }) =>
        (!options.category || options.category === 'all' || mission.category === options.category) &&
        (!query ||
          `${mission.name} ${mission.description} ${mission.tag}`
            .toLocaleLowerCase('ru-RU')
            .includes(query)) &&
        (!options.availableOnly || !offer.reason) &&
        (!options.reward || options.reward === 'all' || (offer.rewards[options.reward] ?? 0) > 0),
    )
    .sort((a, b) =>
      options.sort === 'xp'
        ? b.offer.xp - a.offer.xp
        : options.sort === 'supplies'
          ? a.offer.supplies - b.offer.supplies
          : a.offer.duration - b.offer.duration,
    );
}
export function planExpedition(p: Empire, mission: ExpeditionMission, now: number): ExpeditionFlight {
  if (!Object.hasOwn(EXPEDITION_MISSIONS, mission)) throw Error('Неизвестная экспедиция.');
  if (!Number.isSafeInteger(now) || now < 1 || now > 8640000000000000 - 180 * 60000)
    throw Error('Некорректное время отправления.');
  const offer = expeditionOffer(p, mission);
  if (offer.reason) throw Error(offer.reason);
  return {
    id: p.expeditions?.nextId ?? 1,
    mission,
    sentAt: now,
    returnsAt: now + offer.duration,
    supplies: offer.supplies,
    rewards: offer.rewards,
    xp: offer.xp,
  };
}
/** Arrival order matters: a return can fund only economic shifts at or after its timestamp. */
export function settleExpeditionReturns(p: Empire, now: number) {
  const due =
    p.expeditions?.active
      .filter((f) => f.returnsAt <= now)
      .sort((a, b) => a.returnsAt - b.returnsAt || a.id - b.id) ?? [];
  if (!due.length) return { profile: p, completed: 0 };
  const n = structuredClone(p),
    state = n.expeditions!;
  for (const flight of due) {
    const credited: Partial<Stock> = {};
    // PostgreSQL jsonb does not retain object insertion order. Keep payouts and
    // journal entries deterministic across local simulation and saved profiles.
    for (const k of Object.keys(RESOURCE_NAMES) as Resource[]) {
      const value = flight.rewards[k];
      if (value === undefined) continue;
      credited[k] = Math.min(value, warehouseCapacity(n) - n.colony.stock[k]);
      n.colony.stock[k] += credited[k]!;
    }
    n.xp = Math.min(Number.MAX_SAFE_INTEGER, n.xp + flight.xp);
    state.reports = [{ ...flight, credited, settledAt: now }, ...state.reports].slice(0, 8);
    n.colony.journal = [
      {
        cycle: n.colony.cycle,
        text: `Экспедиция «${EXPEDITION_MISSIONS[flight.mission].name}» вернулась: ${Object.entries(credited)
          .map(([k, v]) => `${RESOURCE_NAMES[k as Resource]} +${v}`)
          .join(', ')}. +${flight.xp} XP.`,
      },
      ...n.colony.journal,
    ].slice(0, 48);
  }
  state.active = state.active.filter((f) => f.returnsAt > now);
  recordAchievements(n);
  return { profile: n, completed: due.length };
}
const record = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const int = (v: unknown, min: number, max: number) =>
  Number.isSafeInteger(v) && Number(v) >= min && Number(v) <= max;
const exact = (v: Record<string, unknown>, keys: string[]) =>
  Object.keys(v).length === keys.length && keys.every((k) => Object.hasOwn(v, k));
export function validExpeditions(raw: unknown) {
  if (raw === undefined) return true;
  if (
    !record(raw) ||
    !exact(raw, ['nextId', 'active', 'reports']) ||
    !int(raw.nextId, 1, 2147483647) ||
    !Array.isArray(raw.active) ||
    raw.active.length > 3 ||
    !Array.isArray(raw.reports) ||
    raw.reports.length > 8
  )
    return false;
  const validFlight = (f: unknown, report: boolean) => {
    if (
      !record(f) ||
      !exact(f, [
        'id',
        'mission',
        'sentAt',
        'returnsAt',
        'supplies',
        'rewards',
        'xp',
        ...(report ? ['credited', 'settledAt'] : []),
      ]) ||
      !int(f.id, 1, Number(raw.nextId) - 1) ||
      typeof f.mission !== 'string' ||
      !Object.hasOwn(EXPEDITION_MISSIONS, f.mission) ||
      !int(f.sentAt, 1, 8640000000000000) ||
      !int(f.returnsAt, Number(f.sentAt) + 1, 8640000000000000)
    )
      return false;
    const m = EXPEDITION_MISSIONS[f.mission as ExpeditionMission];
    if (
      f.xp !== m.xp ||
      ![0, 1, 2, 3].some(
        (r) => Number(f.returnsAt) - Number(f.sentAt) === (m.minutes * 60000 * (100 - 10 * r)) / 100,
      ) ||
      ![0, 1, 2, 3].some((r) => f.supplies === Math.ceil((m.supplies * (100 - 10 * r)) / 100)) ||
      !record(f.rewards)
    )
      return false;
    const rewards = f.rewards;
    if (
      !exact(rewards, Object.keys(m.rewards)) ||
      ![0, 1, 2, 3].some((r) =>
        Object.entries(m.rewards).every(([k, v]) => rewards[k] === Math.floor((v * (100 + 10 * r)) / 100)),
      )
    )
      return false;
    if (report) {
      if (
        !record(f.credited) ||
        !exact(f.credited, Object.keys(rewards)) ||
        !Object.entries(f.credited).every(([k, v]) => int(v, 0, Number(rewards[k]))) ||
        !int(f.settledAt, Number(f.returnsAt), 8640000000000000)
      )
        return false;
    }
    return true;
  };
  return (
    raw.active.every((f) => validFlight(f, false)) &&
    raw.reports.every((f) => validFlight(f, true)) &&
    new Set([...raw.active, ...raw.reports].map((f) => f.id)).size === raw.active.length + raw.reports.length
  );
}
