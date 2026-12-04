import type { Stock, Resource } from './colonialGame.ts';
export const MEGA_TYPES = {
  warehouse: {
    name: 'Государственный склад',
    short: 'Склад',
    color: '#a9c7b1',
    branch: 'logistics',
    reforms: 5,
    total: 10,
    cycles: 6,
    description:
      'Отдельный стратегический резерв шести ресурсов. Автосбор переполнения и гуманитарное распределение из резерва.',
    programs: [
      'Резервные ячейки',
      'Бережное хранение',
      'Глубокие хранилища',
      'Служба распределения',
      'Планетарные терминалы',
    ],
  },
  bank: {
    name: 'Государственный банк',
    short: 'Банк',
    color: '#e2c28a',
    branch: 'treasury',
    reforms: 10,
    total: 25,
    cycles: 8,
    description:
      'Срочные вклады: основной капитал блокируется, проценты начисляются отдельно только при обеспеченном содержании.',
    programs: [
      'Кредитные портфели',
      'Операционный аудит',
      'Капитализация',
      'Расчётная служба',
      'Финансовые округа',
    ],
  },
  exchange: {
    name: 'Товарная биржа',
    short: 'Биржа',
    color: '#baaddd',
    branch: 'treasury',
    reforms: 20,
    total: 60,
    cycles: 10,
    description:
      'Оплаченные ресурсами автоматические заявки покупки или продажи. Ограниченный объём, спред и интервалы торгов.',
    programs: [
      'Торговые потоки',
      'Биржевые комиссии',
      'Крупные лоты',
      'Клиринговые сессии',
      'Региональные брокеры',
    ],
  },
  tradeHub: {
    name: 'Межзвёздный торговый узел',
    short: 'Торговый узел',
    color: '#8dc9dd',
    branch: 'logistics',
    reforms: 15,
    total: 80,
    cycles: 12,
    description:
      'Грузовые контракты по собственным гиперлиниям. Оплата груза сейчас, выручка после доставки; потеря контроля маршрута срывает контракт.',
    programs: [
      'Контрактный флот',
      'Комплектование грузов',
      'Грузовые терминалы',
      'Диспетчерская служба',
      'Дальние рынки',
    ],
  },
  tourism: {
    name: 'Туристический комплекс',
    short: 'Туризм',
    color: '#d9a9c1',
    branch: 'culture',
    reforms: 15,
    total: 100,
    cycles: 10,
    description:
      'Поток посетителей зависит от привлекательности, легитимности и спокойствия державы. Выбор аудитории и платное обновление программы.',
    programs: [
      'Гостевые программы',
      'Экономное снабжение',
      'Гостиничные орбиты',
      'Культурный сезон',
      'Туристические маршруты',
    ],
  },
  research: {
    name: 'Исследовательский комплекс',
    short: 'Научный комплекс',
    color: '#9db6e9',
    branch: 'science',
    reforms: 20,
    total: 120,
    cycles: 12,
    description:
      'Оплаченные экспериментальные циклы накапливают результаты. Завершение серии даёт пакет исследований; нехватка ресурсов приостанавливает работу без бесплатного прогресса.',
    programs: [
      'Фундаментальные исследования',
      'Ресурсосберегающие лаборатории',
      'Параллельные эксперименты',
      'Рецензирование результатов',
      'Научная кооперация',
    ],
  },
  admiralty: {
    name: 'Адмиралтейство', short: 'Адмиралтейство', color: '#83b8dd',
    branch: 'security', reforms: 20, total: 160, cycles: 16,
    description: 'Штаб автономного патруля. Срочная политическая программа финансирует реальные корабли, перелёты и бои с обнаруженными пиратами. Прямые взносы игрока — на отдельный счёт флота. Войны с игроками не начинает.',
    programs: ['Серийные заказы', 'Флотское снабжение', 'Штат патруля', 'Диспетчеризация дока', 'Оперативный радиус'],
  },
  foundry: {
    name: 'Промышленная мегаверфь',
    short: 'Мегаверфь',
    color: '#d7a18c',
    branch: 'industry',
    reforms: 20,
    total: 140,
    cycles: 14,
    description:
      'Автоматические производственные линии: сплавы, компоненты или вторсырьё. Выпуск требует реальных входных материалов.',
    programs: [
      'Производительность',
      'Замкнутые циклы',
      'Сборочные доки',
      'Тактовые линии',
      'Промышленная кооперация',
    ],
  },
} as const;
export type MegaType = keyof typeof MEGA_TYPES;
export type MegaAxis = 'output' | 'efficiency' | 'capacity' | 'service' | 'network';
export const MEGA_AXES: MegaAxis[] = [
  'output',
  'efficiency',
  'capacity',
  'service',
  'network',
];
export const MEGA_RESOURCES: Resource[] = [
  'credits',
  'ore',
  'alloy',
  'parts',
  'supplies',
  'data',
];
export type MegaSkill = {
  id: string;
  type: MegaType;
  axis: MegaAxis;
  tier: number;
  name: string;
  parents: string[];
};
/** 50 skills per object, independently persisted: five interacting ten-stage branches. */
export const MEGA_SKILLS: MegaSkill[] = (Object.keys(MEGA_TYPES) as MegaType[]).flatMap(
  (type) =>
    MEGA_AXES.flatMap((axis, a) =>
      Array.from({ length: 10 }, (_, i) => ({
        id: `${type}-${axis}-${i + 1}`,
        type,
        axis,
        tier: i + 1,
        name: `${MEGA_TYPES[type].programs[a]} · ${i + 1}`,
        parents: [
          ...(i ? [`${type}-${axis}-${i}`] : a ? [`${type}-output-1`] : []),
          ...(i === 5 && a ? [`${type}-output-3`] : []),
        ],
      })),
    ),
);
export const MEGA_SKILL_BY_ID = new Map(MEGA_SKILLS.map((n) => [n.id, n]));
export const MEGA_PRICES: Record<MegaType, Stock> = {
  warehouse: {
    credits: 300000,
    ore: 90000,
    alloy: 60000,
    parts: 50000,
    supplies: 30000,
    data: 40000,
  },
  bank: {
    credits: 500000,
    ore: 60000,
    alloy: 70000,
    parts: 80000,
    supplies: 40000,
    data: 90000,
  },
  exchange: {
    credits: 600000,
    ore: 70000,
    alloy: 90000,
    parts: 100000,
    supplies: 50000,
    data: 120000,
  },
  tradeHub: {
    credits: 650000,
    ore: 90000,
    alloy: 120000,
    parts: 130000,
    supplies: 90000,
    data: 90000,
  },
  tourism: {
    credits: 500000,
    ore: 100000,
    alloy: 90000,
    parts: 80000,
    supplies: 120000,
    data: 100000,
  },
  research: {
    credits: 750000,
    ore: 120000,
    alloy: 140000,
    parts: 180000,
    supplies: 100000,
    data: 200000,
  },
  admiralty: { credits: 1000000, ore: 180000, alloy: 240000, parts: 220000, supplies: 180000, data: 200000 },
  foundry: {
    credits: 800000,
    ore: 200000,
    alloy: 180000,
    parts: 160000,
    supplies: 80000,
    data: 150000,
  },
};
export function megaSkillCost(skill: MegaSkill, learned: number): Stock {
  const factor = (1 + skill.tier * 0.35) * (1 + learned / 50);
  return {
    credits: Math.ceil(18000 * factor),
    ore: Math.ceil(2500 * factor),
    alloy: Math.ceil(2000 * factor),
    parts: Math.ceil(2500 * factor),
    supplies: Math.ceil(1500 * factor),
    data: Math.ceil(3500 * factor),
  };
}
export const MEGA_AXIS_EFFECTS: Record<MegaType, Record<MegaAxis, string>> = {
  warehouse: {
    output: '+1000 снабжения к местному выпуску',
    efficiency: '−2% содержания и затрат гуманитарной отправки',
    capacity: '+250 000 резерва каждого ресурса',
    service: '−1 цикл восстановления распределения за каждые 2 ранга',
    network: '+3% местного выпуска на соседнюю колонию (до 6)',
  },
  bank: {
    output: '+0,01 процентного пункта доходности вклада за цикл',
    efficiency: '−2% содержания',
    capacity: '+100 000 лимита вклада и +500 лимита процентов за цикл',
    service: '−1 цикл блокировки вклада за каждые 2 ранга',
    network: '+3% местного выпуска на соседнюю колонию (до 6)',
  },
  exchange: {
    output: '+25 единиц к объёму заявки',
    efficiency: 'выгоднее спред: +1% цены продажи, −1% цены покупки; содержание −2%',
    capacity: '+10 единиц к объёму заявки',
    service: '−1 цикл между сессиями за каждые 5 рангов',
    network: '+3% местного выпуска на соседнюю колонию (до 6)',
  },
  tradeHub: {
    output: '+3% кредитной выручки контракта',
    efficiency: '−2% комплектования груза и содержания',
    capacity: '+1 грузовая партия в контракте',
    service: '−1 цикл доставки за каждые 3 ранга',
    network: '+2% выручки за каждый переход (до 6)',
  },
  tourism: {
    output: '+5% выручки с посетителей',
    efficiency: '−2% содержания',
    capacity: '+20 мест для посетителей',
    service: 'сезон теряет привлекательность на 1 цикл реже за каждые 3 ранга',
    network: '+5 к потенциальному потоку посетителей',
  },
  research: {
    output: '+500 исследований за завершённую серию на каждую параллельную лабораторию',
    efficiency: '−2% входных материалов экспериментов и содержания',
    capacity: '+1 параллельная лаборатория за каждые 3 ранга; затраты растут пропорционально',
    service: '−1 оплаченный цикл серии за каждые 5 рангов (минимум 2)',
    network: '+3% научного выпуска на соседнюю подконтрольную колонию (до 6)',
  },
  admiralty: {
    output: '+1 корабль в серии за каждые 2 ранга (база 2, до 7); все корабли оплачиваются',
    efficiency: '−2% содержания штаба и расходов перелёта патруля',
    capacity: '+4 корабля к штату автономной флотилии (база 8)',
    service: '−1 рабочая смена заказа за каждые 5 рангов (минимум 1)',
    network: '+1 гиперпереход к радиусу планирования (база 4); только известное пространство без чужих владений',
  },
  foundry: {
    output: '+3% выхода производственных линий',
    efficiency: '−2% входных материалов и содержания',
    capacity: '+1 партия на линии за каждые 3 ранга',
    service: '−1 цикл между партиями за каждые 5 рангов',
    network: '+3% местного выпуска на соседнюю колонию (до 6)',
  },
};
