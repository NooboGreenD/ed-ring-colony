import type { Technology } from './colonialGalaxy.ts';

export const ADVANCED_RESEARCH = {
  extraction: {
    name: 'Глубинная добыча',
    description:
      '+1 руда за смену на ранг и уровень работающего добывающего комплекса. Дополнительный выпуск поступает в конце смены.',
    max: 5,
  },
  automation: {
    name: 'Промышленная роботизация',
    description:
      '+1 сплав с уровня работающей металлургии и +1 компонент с уровня работающей верфи за ранг. Обычное сырьё и энергия по-прежнему нужны.',
    max: 3,
  },
  computation: {
    name: 'Распределённые вычисления',
    description:
      '+1 исследование за смену на ранг и уровень работающей лаборатории. Не заменяет компоненты для её работы.',
    max: 3,
  },
  navigation: {
    name: 'Гиперпространственная навигация',
    description:
      'Возвращение флота с общей карты быстрее на 10 секунд за ранг. Не ускоряет экономические смены, автоэкспансию или гражданские ресурсные миссии.',
    max: 3,
  },
  doctrine: {
    name: 'Протоколы живучести',
    description:
      '+10% к стойкости кораблей при расчёте потерь за ранг. Не повышает ударную мощь или защиту при определении победителя.',
    max: 3,
  },
  recovery: {
    name: 'Ремонтные нанокомплексы',
    description:
      '+2 п.п. авторемонта за смену на ранг и уровень работающего ремонтного дока. Обычные расходы дока сохраняются.',
    max: 3,
  },
} as const;
export function researchDependencies(
  tech: Technology,
  nextRank: number,
): { tech: Technology; rank: number }[] {
  switch (tech) {
    case 'extraction':
      return [{ tech: 'economy', rank: nextRank + 1 }];
    case 'automation':
      return [
        { tech: 'extraction', rank: 2 },
        { tech: 'shipyard', rank: nextRank },
      ];
    case 'computation':
      return [
        { tech: 'administration', rank: 1 },
        { tech: 'logistics', rank: nextRank + 1 },
      ];
    case 'navigation':
      return [
        { tech: 'fleet', rank: 2 },
        { tech: 'logistics', rank: nextRank + 1 },
      ];
    case 'doctrine':
      return [
        { tech: 'weapons', rank: nextRank + 1 },
        { tech: 'armor', rank: nextRank + 1 },
      ];
    case 'recovery':
      return [
        { tech: 'computation', rank: 1 },
        { tech: 'armor', rank: 2 },
      ];
    default:
      return [];
  }
}
export const advancedResearchCost = (tech: Technology) =>
  Object.hasOwn(ADVANCED_RESEARCH, tech)
    ? tech === 'extraction'
      ? 2
      : 3
    : tech === 'administration'
      ? 3
      : 1;
