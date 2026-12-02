import { FRONTIER_RESEARCH, isFrontierResearch } from './colonialFrontier.ts';
import type { Technology } from './colonialGalaxy.ts';

export const RESEARCH_KEYSTONES = ['tradeNexus', 'industryNexus', 'scienceNexus', 'repairNexus'] as const;
export const isResearchKeystone = (id: string) => RESEARCH_KEYSTONES.some((k) => k === id);
export const ADVANCED_RESEARCH = {
  warehouse: {
    name: 'Межзвёздные хранилища',
    description: 'Предел каждого ресурса склада ×2 / ×4 / ×8 / ×10 / ×15 / ×30 от базовых 100 000. Не начисляет ресурсы.',
    max: 6,
  },
  ...FRONTIER_RESEARCH,
  administrationSpeed: {
    name: 'Вычислительные протоколы',
    description: 'Ускоряет администратора: 5 / 4 / 3 / 2 / 1 рабочих смен за улучшение. Не ускоряет экономические смены; нужны работающий дата-центр и материалы.',
    max: 5,
  },
  administrationBuilding: {
    name: 'Автоматизированное строительство',
    description: 'Включает платное развитие районов своих форпостов до I / II / III и существующих включённых зданий домашней колонии до III / IV / V. Инфраструктура имеет приоритет; затем наименьший ранг. Не строит новые домашние здания. Отключается вместе с дата-центром.',
    max: 3,
  },
  expansionDrive: {
    name: 'Колониальные маршрутизаторы',
    description:
      'Автоэкспансия срабатывает на одну смену раньше за ранг: 5 / 4 / 3 / 2 / 1 смена вместо 6. На V ранге — максимум одна новая система за смену, если есть материалы и безопасный маршрут. Ручной флот и смены не ускоряются.',
    max: 5,
  },
  colonyLogistics: {
    name: 'Автономное снабжение',
    description:
      '−10% кредитов, сплавов и компонентов основания через автоэкспансию за ранг, до −30%. Округление вверх; ручное основание и захват не дешевеют.',
    max: 3,
  },
  colonyFabrication: {
    name: 'Модульные форпосты',
    description:
      'Новые автоматические колонии основываются с инфраструктурой II / III. Существующие и ручные колонии не меняются.',
    max: 2,
  },
  tradeNexus: {
    name: 'Торговый синдикат',
    description: 'Узловая пассивная технология: +25 кредитов в конце каждой смены, без множителей спутников.',
    max: 1,
  },
  industryNexus: {
    name: 'Промышленное ядро',
    description:
      'Узловая пассивная технология: +2 руды с каждого работающего добывающего комплекса и +1 сплав с каждого работающего завода, независимо от уровня.',
    max: 1,
  },
  scienceNexus: {
    name: 'Научный консорциум',
    description:
      'Узловая пассивная технология: +2 исследования с каждой работающей лаборатории в конце смены.',
    max: 1,
  },
  repairNexus: {
    name: 'Восстановительный контур',
    description:
      'Узловая пассивная технология: +3 п.п. ремонта с каждого работающего ремонтного дока в конце смены.',
    max: 1,
  },
  photovoltaics: {
    name: 'Высокоэффективная фотовольтаика',
    description:
      '+2 энергии с каждого включённого уровня солнечного массива за ранг. Базовая энергия колонии и Сфера Дайсона не усиливаются.',
    max: 5,
  },
  superconductors: {
    name: 'Сверхпроводящие энергосети',
    description:
      '−10% суммарного энергопотребления включённых объектов за ранг. Остаток округляется вверх; генерация не изменяется.',
    max: 3,
  },
  hydroponics: {
    name: 'Интенсивная гидропоника',
    description:
      '+2 снабжения за смену на ранг и уровень работающего гидропонного купола. Прибавка приходит в конце смены и усиливается Сферой Дайсона.',
    max: 5,
  },
  recycling: {
    name: 'Ресурсосберегающие циклы',
    description:
      '−10% руды, сплавов и компонентов в рецептах работающих объектов за ранг. Расход каждого материала на объект округляется вверх. Снабжение, стройки и разовые приказы не дешевеют.',
    max: 3,
  },
  maintenance: {
    name: 'Предиктивное обслуживание',
    description:
      '−10% суммарного кредитного обслуживания включённых зданий за ранг. Итог округляется вверх; простой по-прежнему требует обслуживания.',
    max: 3,
  },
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
  if (isFrontierResearch(tech)) return [{ tech: FRONTIER_RESEARCH[tech].parent, rank: 1 }];
  switch (tech) {
    case 'warehouse':
      return [{ tech: 'logistics', rank: 1 }];
    case 'administrationSpeed':
      return [{ tech: 'administration', rank: 1 }];
    case 'administrationBuilding':
      return [{ tech: 'administration', rank: 1 }, { tech: 'administrationSpeed', rank: nextRank }];
    case 'expansionDrive':
      return [
        { tech: 'expansion', rank: 1 },
        { tech: 'logistics', rank: nextRank + 1 },
      ];
    case 'colonyLogistics':
      return [
        { tech: 'expansion', rank: 1 },
        { tech: 'economy', rank: nextRank + 1 },
      ];
    case 'colonyFabrication':
      return [
        { tech: 'administration', rank: 1 },
        { tech: 'colonyLogistics', rank: nextRank + 1 },
      ];
    case 'tradeNexus':
      return [
        { tech: 'economy', rank: 4 },
        { tech: 'logistics', rank: 3 },
      ];
    case 'industryNexus':
      return [
        { tech: 'extraction', rank: 3 },
        { tech: 'automation', rank: 2 },
      ];
    case 'scienceNexus':
      return [{ tech: 'computation', rank: 2 }];
    case 'repairNexus':
      return [
        { tech: 'recovery', rank: 2 },
        { tech: 'armor', rank: 3 },
      ];
    case 'photovoltaics':
      return [{ tech: 'economy', rank: nextRank }];
    case 'superconductors':
      return [
        { tech: 'photovoltaics', rank: nextRank + 1 },
        { tech: 'administration', rank: 1 },
      ];
    case 'hydroponics':
      return [
        { tech: 'logistics', rank: nextRank },
        { tech: 'photovoltaics', rank: 1 },
      ];
    case 'recycling':
      return [
        { tech: 'automation', rank: 1 },
        { tech: 'logistics', rank: nextRank + 1 },
      ];
    case 'maintenance':
      return [
        { tech: 'administration', rank: 1 },
        { tech: 'economy', rank: nextRank + 1 },
      ];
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
  isResearchKeystone(tech)
    ? 5
    : ['expansionDrive', 'colonyLogistics', 'colonyFabrication', 'administrationSpeed', 'administrationBuilding'].includes(tech)
      ? 4
      : Object.hasOwn(ADVANCED_RESEARCH, tech)
        ? ['extraction', 'photovoltaics', 'hydroponics'].includes(tech)
          ? 2
          : 3
        : tech === 'administration'
          ? 3
          : 1;
