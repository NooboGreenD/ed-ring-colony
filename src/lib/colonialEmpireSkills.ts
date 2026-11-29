import type { Empire } from './colonialGalaxy.ts';

export const EMPIRE_SKILLS = {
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
      'Возвращение экспедиционного и боевого флота быстрее на 3 секунды за ранг. Складывается с навигацией; минимум 21 секунда.',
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
} as const;
export type EmpireSkill = keyof typeof EMPIRE_SKILLS;
export const skillRank = (p: Pick<Empire, 'skills'>, skill: EmpireSkill) => p.skills?.[skill] ?? 0;
export const empireSkillPoints = (p: Pick<Empire, 'xp' | 'skills'>) =>
  Math.max(0, Math.floor(p.xp / 200) - Object.values(p.skills ?? {}).reduce((n, v) => n + (v ?? 0), 0));
export function skillDependencies(skill: EmpireSkill): { skill: EmpireSkill; rank: number }[] {
  switch (skill) {
    case 'scientist':
    case 'metallurgist':
    case 'navigator':
      return [{ skill: 'quartermaster', rank: 1 }];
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
  switch (skill) {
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
