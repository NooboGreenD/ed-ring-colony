import type { Empire } from './colonialGalaxy.ts';
import { RESOURCE_NAMES, type Resource, type Stock } from './colonialGame.ts';
import {
  FACTIONS,
  EDICTS,
  LAW_OPTIONS,
  edictCost,
  lawVotes,
  politicalUpkeep,
  type Politics,
  type Faction,
  type LawAxis,
  type Edict,
} from './colonialPolitics.ts';

/** Presentation-only quotes: all commands are still priced and validated by the server. */
export const COUNCIL_BUDGETS = {
  austere: {
    name: 'Экономия',
    factor: '×0,5',
    description: 'Меньше расходов сейчас',
    consequence: 'Целевое доверие −10; целевое недовольство +15.',
  },
  standard: {
    name: 'Стандарт',
    factor: '×1',
    description: 'Сбалансированное финансирование',
    consequence: 'Без бюджетной поправки к целевому доверию.',
  },
  generous: {
    name: 'Инвестиции',
    factor: '×2',
    description: 'Поддержка общества',
    consequence: 'Целевое доверие +10; целевая легитимность +5.',
  },
} as const;
export const COUNCIL_LAW_AXES: Record<LawAxis, string> = {
  tax: 'Налоги',
  economy: 'Экономическая модель',
  rights: 'Права колоний',
};
export const COUNCIL_LAW_EFFECTS: Record<string, string> = {
  low: 'Кредиты −8%; целевое доверие граждан +12.',
  balanced: 'Без налоговой поправки к выпуску и доверию граждан.',
  high: 'Кредиты +12%; целевое доверие граждан −15; базовое целевое недовольство 25 вместо 8.',
  market: 'Кредиты +8%, снабжение −5%; целевое доверие торговых домов +15.',
  mixed: 'Без экономической поправки к выпуску и доверию групп.',
  planned:
    'Сплавы и компоненты +8%, кредиты −8%; целевое доверие промышленников +10, торговых домов −15.',
  autonomy: 'Административная ёмкость +80; целевое доверие колоний +15.',
  civic: 'Без поправки к административной ёмкости и доверию групп.',
  centralized: 'Административная ёмкость −40; целевое доверие флота +10, колоний −15.',
};
export const COUNCIL_EDICT_EFFECTS: Record<Edict, string> = {
  relief: 'Устойчивость +12',
  industry: 'Компоненты +8%',
  science: 'Исследования +8%',
  frontier: 'Административная ёмкость +80',
  unity: 'Целевое доверие +8',
  audit: 'Экономия содержания +8%',
};
const resourceKeys = Object.keys(RESOURCE_NAMES) as Resource[];
export const councilMissing = (stock: Stock, cost: Partial<Stock>) =>
  resourceKeys
    .filter((k) => stock[k] < (cost[k] ?? 0))
    .map((k) => ({ resource: k, amount: (cost[k] ?? 0) - stock[k] }));
export const councilFundsReason = (stock: Stock, cost: Partial<Stock>) => {
  const missing = councilMissing(stock, cost);
  return missing.length
    ? `Не хватает: ${missing.map((m) => `${RESOURCE_NAMES[m.resource].toLowerCase()} ${m.amount.toLocaleString('ru-RU')}`).join(' · ')}.`
    : null;
};
const requirements = (p: Empire, mandate: number, cost: Partial<Stock>) => [
  ...(p.politics!.mandate < mandate ? [`Нужно ${mandate} мандата.`] : []),
  ...[councilFundsReason(p.colony.stock, cost)].filter((x): x is string => !!x),
];
export function councilBudget(p: Empire, systems: number, budget: Politics['budget']) {
  const s = p.politics!;
  const current = politicalUpkeep(p, systems);
  const preview = politicalUpkeep({ ...p, politics: { ...s, budget } }, systems);
  return {
    current,
    preview,
    missing: councilMissing(p.colony.stock, preview),
    reasons: [
      ...(s.budget === budget ? ['Этот режим уже действует.'] : []),
      ...requirements(p, 5, {}),
    ],
  };
}
export function councilCoalition(p: Empire, factions: [Faction, Faction]) {
  const s = p.politics!,
    unique = [...new Set(factions)];
  const seats = unique.reduce((n, f) => n + s.seats[f], 0);
  const penalty =
    unique.includes('citizens') && unique.includes('navy')
      ? 12
      : unique.includes('industry') && unique.includes('frontier')
        ? 8
        : 0;
  return {
    seats,
    penalty,
    reasons: [
      ...(unique.length !== 2 ? ['Выберите две разные группы.'] : []),
      ...(factions.every((f) => s.coalition.includes(f)) ? ['Эта коалиция уже работает.'] : []),
      ...requirements(p, 15, { credits: 15000 }),
    ],
  };
}
export function councilLaw(p: Empire, systems: number, axis: LawAxis, value: string) {
  const s = p.politics!,
    cost = { credits: 20000 + systems * 100, data: 10000 };
  const wait = Math.max(0, s.lawReadyCycle - p.colony.cycle);
  const supporters = FACTIONS.map((f) => ({
    ...f,
    supports:
      lawVotes(
        {
          ...s,
          seats: Object.fromEntries(
            FACTIONS.map((other) => [other.id, other.id === f.id ? 1 : 0]),
          ) as Politics['seats'],
        },
        axis,
        value,
      ) === 1,
  }));
  return {
    cost,
    wait,
    votes: lawVotes(s, axis, value),
    supporters,
    reasons: [
      ...(s.proposal ? ['Палата уже рассматривает законопроект.'] : []),
      ...(wait ? [`До следующей сессии: ${wait} циклов.`] : []),
      ...(!(LAW_OPTIONS[axis] as readonly string[]).includes(value)
        ? ['Выберите допустимый закон.']
        : []),
      ...(s.laws[axis] === value ? ['Этот закон уже действует.'] : []),
      ...requirements(p, 20, cost),
    ],
  };
}
export function councilEdict(p: Empire, systems: number, id: Edict) {
  const s = p.politics!,
    active = s.edicts.find((e) => e.id === id);
  const wait = Math.max(0, (s.edictReady[id] ?? 0) - p.colony.cycle);
  return {
    active,
    wait,
    remaining: active ? Math.max(0, active.until - p.colony.cycle) : 0,
    cost: edictCost(id, systems),
    upkeep: { [EDICTS[id].resource]: systems * (id === 'science' ? 20 : 3) },
    reasons: active
      ? []
      : [
          ...(s.edicts.length >= 3 ? ['Заняты все 3 места указов.'] : []),
          ...(wait ? [`Восстановление: ${wait} циклов.`] : []),
          ...requirements(p, 25, edictCost(id, systems)),
        ],
  };
}
/** Exactly 100 fixed seats; geometry is decoration, numeric data remains in the legend. */
export function councilSeats(s: Politics) {
  const factions = FACTIONS.flatMap((f) => Array.from({ length: s.seats[f.id] }, () => f));
  let index = 0;
  return [12, 16, 20, 24, 28].flatMap((count, row) =>
    Array.from({ length: count }, (_, column) => {
      const angle = Math.PI - (Math.PI * column) / (count - 1),
        radius = 62 + row * 23;
      const faction = factions[index++];
      return {
        x: 180 + Math.cos(angle) * radius,
        y: 178 - Math.sin(angle) * radius,
        faction: faction.id,
        color: faction.color,
        coalition: s.coalition.includes(faction.id),
      };
    }),
  );
}
