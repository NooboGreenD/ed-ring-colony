import type { Fleet } from './colonialFleet.ts';

export const NAVY_BRANCHES = {
  exploration: {
    name: 'Исследовательский корпус',
    icon: '⌕',
    effect: 'Лимит исследовательских кораблей',
    step: 3,
    names: [
      'Разведывательные звенья',
      'Дальние исследовательские группы',
      'Автономный исследовательский флот',
    ],
  },
  weapons: {
    name: 'Огневая мощь',
    icon: '⌖',
    effect: 'Урон',
    step: 3,
    names: [
      'Баллистические вычислители',
      'Фазовые линзы',
      'Спаренные батареи',
      'Плазменные ускорители',
      'Синхронизация залпа',
      'Осадные орудия',
    ],
  },
  hull: {
    name: 'Защитные системы',
    icon: '⬡',
    effect: 'Прочность',
    step: 3,
    names: [
      'Композитная обшивка',
      'Секционные переборки',
      'Реактивная броня',
      'Барьерные контуры',
      'Адаптивные щиты',
      'Цитадель флагмана',
    ],
  },
  tactics: {
    name: 'Манёвр и выживание',
    icon: '⋈',
    effect: 'Снижение потерь',
    step: 2,
    names: [
      'Боевые сенсоры',
      'Векторные сопла',
      'Ложные сигнатуры',
      'Уклонение эскадр',
      'Противоракетная сеть',
      'Распределённая оборона',
    ],
  },
  logistics: {
    name: 'Снабжение',
    icon: '▣',
    effect: 'Экономия снабжения',
    step: 4,
    names: [
      'Контейнерные модули',
      'Военные склады',
      'Топливные конвои',
      'Ремонтные тендеры',
      'Автономные арсеналы',
      'Глубокая логистика',
    ],
  },
  navigation: {
    name: 'Астрогация',
    icon: '➤',
    effect: 'Сокращение времени перехода',
    step: 4,
    names: [
      'Картография трасс',
      'Стабилизаторы прыжка',
      'Навигационные маяки',
      'Групповой гиперпереход',
      'Векторный марш',
      'Стратегическая мобильность',
    ],
  },
  academy: {
    name: 'Адмиралтейство',
    icon: '✦',
    effect: 'Опыт за бой',
    step: 10,
    names: [
      'Штабная школа',
      'Боевые тренажёры',
      'Связь эскадр',
      'Курсы адмиралов',
      'Доктрина командования',
      'Высшая академия флота',
    ],
  },
} as const;
export type NavyBranch = keyof typeof NAVY_BRANCHES;
export const NAVY_RESEARCH = Object.entries(NAVY_BRANCHES).flatMap(([branch, info]) =>
  info.names.map((name, i) => ({
    id: `${branch}-${i + 1}`,
    branch: branch as NavyBranch,
    tier: i + 1,
    name,
    icon: info.icon,
    effect: branch === 'exploration' ? `${info.effect}: ${1 + 3 * (i + 1)}` : `${info.effect} +${info.step}%`,
    parent: i ? `${branch}-${i}` : null,
    cost: { supplies: 60 * (i + 1) * (i + 1), credits: 240 * (i + 1) * (i + 1) },
  })),
);
export function navyBonuses(f: Pick<Fleet, 'research'>) {
  const ranks = Object.fromEntries(
    Object.keys(NAVY_BRANCHES).map((branch) => [
      branch,
      NAVY_RESEARCH.filter((node) => node.branch === branch && f.research?.includes(node.id)).length,
    ]),
  ) as Record<NavyBranch, number>;
  return {
    attack: ranks.weapons * 0.03,
    hull: ranks.hull * 0.03,
    survival: ranks.tactics * 0.02,
    supply: ranks.logistics * 0.04,
    speed: ranks.navigation * 0.04,
    xp: ranks.academy * 0.1,
  };
}
export function validNavyResearch(raw: unknown) {
  return (
    raw === undefined ||
    (Array.isArray(raw) &&
      raw.length <= NAVY_RESEARCH.length &&
      new Set(raw).size === raw.length &&
      raw.every((id) => {
        const node = NAVY_RESEARCH.find((n) => n.id === id);
        return !!node && (!node.parent || raw.includes(node.parent));
      }))
  );
}
