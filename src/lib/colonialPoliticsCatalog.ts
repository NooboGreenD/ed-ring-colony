import { REALM_SYSTEMS_REQUIRED } from './colonialRealmRules.ts';
import type { Resource, Stock } from './colonialGame.ts';
export type PoliticalEffect =
  | Resource
  | 'capacity'
  | 'cohesion'
  | 'mandate'
  | 'debate'
  | 'efficiency'
  | 'approval';
export const POLITICAL_BRANCHES = [
  {
    id: 'constitution',
    name: 'Государственное устройство',
    color: '#d7c497',
    effect: 'capacity',
    programs: [
      'Федеральный реестр',
      'Совет губернаторов',
      'Разделение полномочий',
      'Столичный округ',
      'Межсекторная палата',
      'Государственная служба',
      'Конституционный конвент',
    ],
  },
  {
    id: 'treasury',
    name: 'Казначейство',
    color: '#e6bf70',
    effect: 'credits',
    programs: [
      'Бюджетный комитет',
      'Налоговый кадастр',
      'Счётная палата',
      'Резервный фонд',
      'Облигационный рынок',
      'Финансовый надзор',
      'Единая казна',
    ],
  },
  {
    id: 'industry',
    name: 'Промышленная политика',
    color: '#e49e7e',
    effect: 'alloy',
    programs: [
      'Союз металлургов',
      'Промышленные округа',
      'Стратегические заказы',
      'Ресурсные биржи',
      'Производственный аудит',
      'Кооперация заводов',
      'Стандарты сплавов',
    ],
  },
  {
    id: 'science',
    name: 'Научная республика',
    color: '#9db6e9',
    effect: 'data',
    programs: [
      'Академический совет',
      'Открытые архивы',
      'Грантовое агентство',
      'Научная этика',
      'Орбитальные университеты',
      'Экспертные комиссии',
      'Межзвёздная академия',
    ],
  },
  {
    id: 'welfare',
    name: 'Социальный договор',
    color: '#93c8b1',
    effect: 'supplies',
    programs: [
      'Продовольственная хартия',
      'Медицинский союз',
      'Пенсионный фонд',
      'Служба занятости',
      'Жилищные стандарты',
      'Трудовое посредничество',
      'Гарантии снабжения',
    ],
  },
  {
    id: 'security',
    name: 'Безопасность',
    color: '#c89fa5',
    effect: 'cohesion',
    programs: [
      'Гражданская оборона',
      'Федеральный патруль',
      'Пограничный надзор',
      'Контроль вооружений',
      'Защита инфраструктуры',
      'Антикризисный штаб',
      'Хартия безопасности',
    ],
  },
  {
    id: 'diplomacy',
    name: 'Дипломатическая служба',
    color: '#a8b9d1',
    effect: 'mandate',
    programs: [
      'Протокольная служба',
      'Дипломатическая академия',
      'Посольский корпус',
      'Арбитражные миссии',
      'Гуманитарные делегации',
      'Стратегический диалог',
      'Галактический конгресс',
    ],
  },
  {
    id: 'frontier',
    name: 'Представительство колоний',
    color: '#b4c89a',
    effect: 'ore',
    programs: [
      'Горный союз',
      'Поселенческая палата',
      'Колониальные ассамблеи',
      'Хартия старателей',
      'Региональные реестры',
      'Пограничные субсидии',
      'Союз дальних колоний',
    ],
  },
  {
    id: 'culture',
    name: 'Культура и согласие',
    color: '#c2a3d6',
    effect: 'approval',
    programs: [
      'Общественное вещание',
      'Государственные архивы',
      'Музейный фонд',
      'Гражданские форумы',
      'Образовательные обмены',
      'Культурная автономия',
      'Хартия общего наследия',
    ],
  },
  {
    id: 'ecology',
    name: 'Ресурсная устойчивость',
    color: '#7fc6b0',
    effect: 'efficiency',
    programs: [
      'Экологический надзор',
      'Оборотные материалы',
      'Биосферные резерваты',
      'Утилизационные союзы',
      'Энергетический баланс',
      'Оценка последствий',
      'Хартия устойчивости',
    ],
  },
  {
    id: 'justice',
    name: 'Право и парламент',
    color: '#d5c6ac',
    effect: 'debate',
    programs: [
      'Независимый суд',
      'Законодательный комитет',
      'Правовая помощь',
      'Омбудсмен колоний',
      'Публичные слушания',
      'Межсекторный арбитраж',
      'Верховная палата',
    ],
  },
  {
    id: 'logistics',
    name: 'Государственная логистика',
    color: '#85bacc',
    effect: 'parts',
    programs: [
      'Транспортная палата',
      'Контрактные стандарты',
      'Складской надзор',
      'Аварийные резервы',
      'Портовые администрации',
      'Служба комплектования',
      'Единый логистический контур',
    ],
  },
] as const;
export const REFORM_STAGES = [
  'Учредительная хартия',
  'Постоянная служба',
  'Единый регламент',
  'Независимый институт',
  'Галактический стандарт',
] as const;
/** Applies to permanent reform benefits only, including already accepted reform IDs. */
export const REFORM_BONUS_MULTIPLIER = 10;
export const POLITICAL_MODIFIER_LIMITS = {
  resource: 20 * REFORM_BONUS_MULTIPLIER,
  // A percentage discount must never reach 100% or turn upkeep into free income.
  efficiency: 95,
  approval: 15 * REFORM_BONUS_MULTIPLIER,
  cohesion: 15 * REFORM_BONUS_MULTIPLIER,
  debate: REFORM_BONUS_MULTIPLIER,
  mandate: 3 * REFORM_BONUS_MULTIPLIER,
  expansionBasisPoints: 8750 * REFORM_BONUS_MULTIPLIER,
} as const;
/** Territory-scaled administrative coverage per accepted reform, in basis points. */
export const POLITICAL_EXPANSION_BP: Readonly<Record<string, number>> = {
  constitution: 200 * REFORM_BONUS_MULTIPLIER,
  frontier: 50 * REFORM_BONUS_MULTIPLIER,
};
export type PoliticalNode = {
  id: string;
  name: string;
  branch: string;
  program: number;
  tier: number;
  effect: PoliticalEffect;
  amount: number;
  parents: string[];
  description: string;
};
const effectText: Record<PoliticalEffect, string> = {
  credits: 'кредитный выпуск',
  ore: 'добычу руды',
  alloy: 'выпуск сплавов',
  parts: 'выпуск компонентов',
  supplies: 'выпуск снабжения',
  data: 'выпуск исследований',
  capacity: 'административную ёмкость',
  cohesion: 'устойчивость к недовольству',
  mandate: 'восстановление мандата',
  debate: 'скорость парламентского согласования',
  efficiency: 'экономию содержания институтов',
  approval: 'доверие групп интересов',
};
/** 12 disciplines × 7 distinct institutions × 5 reforms = 420 persistent one-time skills.
 * IDs, topology and prices are deterministic; no browser-generated rewards or random catalog. */
export const POLITICAL_NODES: PoliticalNode[] = POLITICAL_BRANCHES.flatMap((b) =>
  b.programs.flatMap((program, i) =>
    REFORM_STAGES.map((stage, j) => {
      const id = `${b.id}-${i + 1}-${j + 1}`,
        tier = j + 1,
        baseAmount =
          b.effect === 'capacity'
            ? 2 + tier
            : b.effect === 'mandate'
              ? 0.025 * tier
              : b.effect === 'debate'
                ? tier / 105
                : b.effect === 'cohesion' || b.effect === 'approval'
                  ? 0.1 * tier
                  : b.effect === 'efficiency'
                    ? 0.15 * tier
                    : 0.2 * tier,
        amount = baseAmount * REFORM_BONUS_MULTIPLIER;
      const parents = [
        ...(j ? [`${b.id}-${i + 1}-${j}`] : i ? [`${b.id}-1-1`] : []),
        ...(j === 4 && i > 0 ? [`${b.id}-1-3`] : []),
      ];
      return {
        id,
        name: `${program}: ${stage.toLowerCase()}`,
        branch: b.id,
        program: i,
        tier,
        effect: b.effect,
        amount,
        parents,
        description: `${stage} для института «${program}»: усиливает ${effectText[b.effect]}. ${['credits', 'ore', 'alloy', 'parts', 'supplies', 'data'].includes(b.effect) ? `+${amount.toFixed(1)}% регулярного выпуска соответствующего ресурса; общий бонус политики ограничен.` : 'Постоянный вклад в работу государства; эффект ограничен общими пределами.'} ${POLITICAL_EXPANSION_BP[b.id] ? ` Дополнительно покрывает ${(POLITICAL_EXPANSION_BP[b.id] / 100).toLocaleString('ru-RU')}% текущих подконтрольных систем сверх первых ${REALM_SYSTEMS_REQUIRED} административной ёмкостью.` : ''} Принятие необратимо, ресурсы не возвращаются.`,
      };
    }),
  ),
);
export const POLITICAL_NODE_BY_ID = new Map(POLITICAL_NODES.map((n) => [n.id, n]));
export const POLITICAL_RESOURCES: Resource[] = [
  'credits',
  'ore',
  'alloy',
  'parts',
  'supplies',
  'data',
];
export function politicalSkillCost(node: PoliticalNode, learned: number, systems: number): Stock {
  const scale =
    (1 + (node.tier - 1) * 0.7) *
    (1 + Math.min(learned, 420) / 280) *
    (1 + Math.min(Math.max(0, systems - REALM_SYSTEMS_REQUIRED), 1800) / 2000);
  const bases: Stock = {
    credits: 40000,
    ore: 6000,
    alloy: 5000,
    parts: 4000,
    supplies: 5000,
    data: 7000,
  };
  return Object.fromEntries(
    POLITICAL_RESOURCES.map((k) => [
      k,
      Math.ceil(bases[k] * scale * (node.effect === k ? 1.3 : 1)),
    ]),
  ) as Stock;
}
/** Three-dimensional helical branches with seven institution ribs; geometry is independent of unlocks. */
export function politicalNodePosition(n: PoliticalNode): [number, number, number] {
  const branch = POLITICAL_BRANCHES.findIndex((b) => b.id === n.branch),
    angle = (branch * Math.PI) / 6 + (n.program - 3) * 0.055;
  const radius = 12 + n.tier * 5 + n.program * 0.65;
  return [
    Math.cos(angle) * radius,
    (n.program - 3) * 2.8 + Math.sin(angle * 2) * 3,
    Math.sin(angle) * radius,
  ];
}
