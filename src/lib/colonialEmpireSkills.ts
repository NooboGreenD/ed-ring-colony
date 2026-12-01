import { FRONTIER_SKILLS, isFrontierSkill } from './colonialFrontier.ts';
import type { Empire } from './colonialGalaxy.ts';

export const SKILL_KEYSTONES = ['magnate', 'fabricator', 'logistician'] as const;
export const isSkillKeystone = (id: string) => SKILL_KEYSTONES.some((k) => k === id);
export const EMPIRE_SKILLS = {
  expansionBoom: {
    name: 'Бум экспансии',
    description: 'Раз в 6 рабочих циклов автоэкспансии одновременно основывает до 2 / 4 / 8 / 10 / 15 систем за обычную стоимость каждой. Нужны безопасные соседние маршруты и материалы.',
    max: 5, level: 6,
  },
  ...FRONTIER_SKILLS,
  magnate: {
    name: 'Колониальный магнат',
    description:
      'Пассивный узел: +5 кредитов с каждого своего форпоста за смену. Усиливается работающими спутниками.',
    max: 1,
    level: 8,
  },
  fabricator: {
    name: 'Мастер сборки',
    description:
      'Пассивный узел: +1 компонент с каждой работающей орбитальной верфи в конце смены, независимо от её уровня.',
    max: 1,
    level: 7,
  },
  logistician: {
    name: 'Единая сеть снабжения',
    description:
      'Пассивный узел: +2 снабжения с каждого своего форпоста за смену. Усиливается работающими спутниками.',
    max: 1,
    level: 7,
  },
  governor: {
    name: 'Колониальный управляющий',
    description:
      '+10 кредитов за смену с каждого собственного форпоста за ранг: +10 / +20 / +30. Работает для всех типов систем, независимо от уровня инфраструктуры. Эта прибавка усиливается работающими спутниками. Домашняя колония не учитывается; после потери или оставления форпоста доход от него прекращается.',
    max: 3,
    level: 4,
  },
  financier: {
    name: 'Финансовый управляющий',
    description:
      '+50 кредитов за смену за ранг: +50 / +100 / +150. Постоянный доход независимо от форпостов и работающих зданий. Поступает в конце смены, без множителей спутников и Сферы Дайсона. Не увеличивает выручку рынка или награды экспедиций.',
    max: 3,
    level: 3,
  },
  quartermaster: {
    name: 'Интендант',
    description: '+2 снабжения за смену за ранг, независимо от форпостов. Прибавка поступает в конце смены.',
    max: 3,
    level: 2,
  },
  scientist: {
    name: 'Научный куратор',
    description: '+1 исследование за смену с каждой работающей лаборатории за ранг, независимо от её уровня.',
    max: 3,
    level: 3,
  },
  metallurgist: {
    name: 'Мастер металлургии',
    description:
      '+1 сплав за смену с каждого работающего металлургического завода за ранг, независимо от его уровня.',
    max: 3,
    level: 3,
  },
  navigator: {
    name: 'Астрокартограф',
    description:
      'Возвращение флота с общей карты быстрее на 3 секунды за ранг. Складывается с навигацией; минимум 21 секунда. Не влияет на гражданские ресурсные миссии.',
    max: 3,
    level: 4,
  },
  tactician: {
    name: 'Тактик спасения',
    description:
      '+3% к стойкости кораблей при расчёте потерь за ранг. Складывается с протоколами живучести, но не меняет условие победы.',
    max: 3,
    level: 5,
  },
  engineer: {
    name: 'Аварийный инженер',
    description:
      '+1 п.п. авторемонта с каждого работающего ремонтного дока за ранг, независимо от его уровня.',
    max: 3,
    level: 5,
  },
  pathfinder: {
    name: 'Руководитель экспедиций',
    description:
      '−10% длительности новых ресурсных миссий за ранг. Не ускоряет экономические смены и уже отправленные группы.',
    max: 3,
    level: 2,
  },
  provisioner: {
    name: 'Экспедиционный интендант',
    description: '−10% снабжения на отправку ресурсной миссии за ранг. Стоимость округляется вверх.',
    max: 3,
    level: 3,
  },
  scavenger: {
    name: 'Искатель ценностей',
    description: '+10% ресурсов и кредитов в награде новых миссий за ранг. Опыт не умножается.',
    max: 3,
    level: 4,
  },
  dispatcher: {
    name: 'Диспетчер экспедиций',
    description: '+1 одновременная гражданская экспедиция за ранг: максимум три группы.',
    max: 2,
    level: 5,
  },
} as const;
export type EmpireSkill = keyof typeof EMPIRE_SKILLS;
export const skillRank = (p: Pick<Empire, 'skills'>, skill: EmpireSkill) => p.skills?.[skill] ?? 0;
export const empireSkillPoints = (p: Pick<Empire, 'xp' | 'skills'>) =>
  Math.max(0, Math.floor(p.xp / 200) - Object.values(p.skills ?? {}).reduce((n, v) => n + (v ?? 0), 0));
export function skillDependencies(skill: EmpireSkill): { skill: EmpireSkill; rank: number }[] {
  if (isFrontierSkill(skill)) return [{ skill: FRONTIER_SKILLS[skill].parent, rank: 1 }];
  switch (skill) {
    case 'expansionBoom':
      return [{ skill: 'governor', rank: 1 }];
    case 'magnate':
      return [{ skill: 'governor', rank: 2 }];
    case 'fabricator':
      return [{ skill: 'metallurgist', rank: 2 }];
    case 'logistician':
      return [{ skill: 'provisioner', rank: 2 }];
    case 'governor':
      return [{ skill: 'financier', rank: 1 }];
    case 'financier':
    case 'pathfinder':
    case 'provisioner':
    case 'scientist':
    case 'metallurgist':
    case 'navigator':
      return [{ skill: 'quartermaster', rank: 1 }];
    case 'scavenger':
      return [{ skill: 'scientist', rank: 1 }];
    case 'dispatcher':
      return [{ skill: 'pathfinder', rank: 1 }];
    case 'tactician':
      return [{ skill: 'navigator', rank: 1 }];
    case 'engineer':
      return [{ skill: 'metallurgist', rank: 1 }];
    default:
      return [];
  }
}
export function empireSkillRequirements(p: Pick<Empire, 'xp' | 'skills'>, skill: EmpireSkill) {
  const rank = skillRank(p, skill),
    meta = EMPIRE_SKILLS[skill];
  const level = meta.level + rank;
  const requirements = [
    { label: `Уровень координатора ${level}`, met: 1 + Math.floor(p.xp / 200) >= level },
    ...skillDependencies(skill).map((d) => ({
      label: `${EMPIRE_SKILLS[d.skill].name} · ранг ${d.rank}`,
      met: skillRank(p, d.skill) >= d.rank,
    })),
  ];
  return {
    rank,
    requirements,
    maxed: rank >= meta.max,
    available: rank < meta.max && empireSkillPoints(p) > 0 && requirements.every((r) => r.met),
  };
}
export function empireSkillEffect(skill: EmpireSkill, rank: number) {
  if (skill === 'expansionBoom') return `До ${[0,2,4,8,10,15][rank]} систем одновременно раз в 6 рабочих циклов автоэкспансии`;
  if (isFrontierSkill(skill)) return `${FRONTIER_SKILLS[skill].description} Текущий выпуск: ${FRONTIER_SKILLS[skill].amount * rank}.`;
  switch (skill) {
    case 'magnate':
      return `+${5 * rank} кредитов с каждого своего форпоста`;
    case 'fabricator':
      return `+${rank} компонент с каждой работающей верфи`;
    case 'logistician':
      return `+${2 * rank} снабжения с каждого своего форпоста`;
    case 'governor':
      return `+${10 * rank} кредитов за смену с каждого своего форпоста`;
    case 'financier':
      return `+${50 * rank} кредитов за смену`;
    case 'pathfinder':
      return `−${rank * 10}% времени новых ресурсных миссий`;
    case 'provisioner':
      return `−${rank * 10}% снабжения при отправке миссии`;
    case 'scavenger':
      return `+${rank * 10}% ресурсов и кредитов экспедиций`;
    case 'dispatcher':
      return `${1 + rank} одновременных экспедиционных групп`;

    case 'quartermaster':
      return `+${2 * rank} снабжения за смену`;
    case 'scientist':
      return `+${rank} исследований с каждой работающей лаборатории`;
    case 'metallurgist':
      return `+${rank} сплавов с каждого работающего завода`;
    case 'navigator':
      return `−${3 * rank} секунд возвращения флота`;
    case 'tactician':
      return `+${3 * rank}% стойкости при расчёте потерь`;
    case 'engineer':
      return `+${rank} п.п. ремонта с каждого работающего дока`;
  }
}
