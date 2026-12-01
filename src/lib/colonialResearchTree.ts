import { FRONTIER_RESEARCH, isFrontierResearch } from './colonialFrontier.ts';
import { researchDependencies } from './colonialResearchRules.ts';
import { TECH, technologyCost, type Empire, type Technology } from './colonialGalaxy.ts';
import { dysonReady } from './colonialMegastructures.ts';

import type { DevelopmentBranch } from './colonialDevelopmentTree.ts';
export const RESEARCH_PATHS: Record<
  Technology,
  {
    branch: DevelopmentBranch;
    angle: number;
    label: [string, string?];
    purpose: string;
  }
> = {
  warehouse: {
    branch: 'civil', angle: -120, label: ['Межзвёздные', 'хранилища'],
    purpose: 'Увеличивайте вместимость склада до ×30.',
  },
  ...Object.fromEntries(Object.entries(FRONTIER_RESEARCH).map(([id, m], i) => [id, { branch: m.branch, angle: 180 + i, label: [m.name], purpose: m.description }])) as Record<keyof typeof FRONTIER_RESEARCH, {branch: DevelopmentBranch; angle: number; label: [string]; purpose: string}>,
  expansionDrive: {
    branch: 'civil',
    angle: -115,
    label: ['Колониальные', 'маршрутизаторы'],
    purpose: 'Быстрее расширяйте безопасную границу.',
  },
  colonyLogistics: {
    branch: 'civil',
    angle: -112,
    label: ['Автономное', 'снабжение'],
    purpose: 'Снизьте расходы автоматического основания.',
  },
  colonyFabrication: {
    branch: 'civil',
    angle: -109,
    label: ['Модульные', 'форпосты'],
    purpose: 'Основывайте готовую инфраструктуру.',
  },
  tradeNexus: {
    branch: 'civil',
    angle: -106,
    label: ['Торговый', 'синдикат'],
    purpose: 'Пассивное ядро торговой ветки.',
  },
  industryNexus: {
    branch: 'industry',
    angle: -42,
    label: ['Промышленное', 'ядро'],
    purpose: 'Пассивный выпуск сырья и сплавов.',
  },
  scienceNexus: {
    branch: 'stellar',
    angle: 169,
    label: ['Научный', 'консорциум'],
    purpose: 'Пассивная поддержка исследований.',
  },
  repairNexus: {
    branch: 'navy',
    angle: 155,
    label: ['Восстановительный', 'контур'],
    purpose: 'Пассивная поддержка ремонтной сети.',
  },
  photovoltaics: {
    branch: 'industry',
    angle: -99,
    label: ['Эффективная', 'фотовольтаика'],
    purpose: 'Увеличивайте энергоотдачу солнечных массивов, не занимая новые орбиты.',
  },
  superconductors: {
    branch: 'industry',
    angle: -81,
    label: ['Сверхпроводящие', 'энергосети'],
    purpose: 'Сокращайте потери энергии, чтобы поддерживать больше работающих зданий.',
  },
  hydroponics: {
    branch: 'industry',
    angle: -63,
    label: ['Интенсивная', 'гидропоника'],
    purpose: 'Укрепляйте снабжение работающими гидропонными куполами.',
  },
  recycling: {
    branch: 'industry',
    angle: -9,
    label: ['Ресурсосберегающие', 'циклы'],
    purpose: 'Сохраняйте сырьё без снижения основного выпуска.',
  },
  maintenance: {
    branch: 'industry',
    angle: 9,
    label: ['Предиктивное', 'обслуживание'],
    purpose: 'Снижайте кредитные расходы действующей инфраструктуры.',
  },
  economy: {
    branch: 'civil',
    angle: -171,
    label: ['Экономика'],
    purpose: 'Финансируйте развитие стабильным доходом домашней системы.',
  },
  logistics: {
    branch: 'civil',
    angle: -153,
    label: ['Логистика'],
    purpose: 'Превратите сеть форпостов в устойчивую систему снабжения.',
  },
  administrationSpeed: {
    branch: 'civil', angle: -130, label: ['Вычислительные', 'протоколы'],
    purpose: 'Доведите цикл администратора до одного улучшения за смену.',
  },
  administrationBuilding: {
    branch: 'civil', angle: -125, label: ['Автоматизированное', 'строительство'],
    purpose: 'Развивайте районы форпостов и постройки домашней колонии за материалы.',
  },
  administration: {
    branch: 'civil',
    angle: -135,
    label: ['Компьютерное', 'администрирование'],
    purpose: 'Передайте развитие инфраструктуры компьютерному администратору.',
  },
  expansion: {
    branch: 'civil',
    angle: -117,
    label: ['Автономная', 'экспансия'],
    purpose: 'Откройте неограниченное расширение после первых восьми владений.',
  },
  fleet: {
    branch: 'navy',
    angle: 63,
    label: ['Экспедиционный', 'флот'],
    purpose: 'Увеличьте доступную силу для операций на звёздной карте.',
  },
  shipyard: {
    branch: 'navy',
    angle: 81,
    label: ['Корабельная', 'архитектура'],
    purpose: 'Пройдите путь от фрегатов до мегакораблей.',
  },
  weapons: {
    branch: 'navy',
    angle: 99,
    label: ['Корабельное', 'вооружение'],
    purpose: 'Повышайте ударную мощь кораблей перед следующей кампанией.',
  },
  armor: {
    branch: 'navy',
    angle: 135,
    label: ['Композитная', 'броня'],
    purpose: 'Усильте стойкость флота в настоящих боях с потерями.',
  },
  dyson: {
    branch: 'stellar',
    angle: 171,
    label: ['Звёздная', 'инженерия'],
    purpose: 'Подготовьте промышленность и начните строительство Сферы Дайсона.',
  },
  extraction: {
    branch: 'industry',
    angle: -45,
    label: ['Глубинная', 'добыча'],
    purpose: 'Усильте сырьевую базу перед переходом к автоматизации.',
  },
  automation: {
    branch: 'industry',
    angle: -27,
    label: ['Промышленная', 'роботизация'],
    purpose: 'Получайте больше готовых материалов из работающей промышленности.',
  },
  computation: {
    branch: 'industry',
    angle: 27,
    label: ['Распределённые', 'вычисления'],
    purpose: 'Превратите лаборатории в основу следующего технологического скачка.',
  },
  navigation: {
    branch: 'navy',
    angle: 45,
    label: ['Гиперпространственная', 'навигация'],
    purpose: 'Проводите больше операций, сокращая время возвращения флота.',
  },
  doctrine: {
    branch: 'navy',
    angle: 117,
    label: ['Протоколы', 'живучести'],
    purpose: 'Сохраняйте корабли даже в тяжёлых сражениях; победа по-прежнему требует превосходства.',
  },
  recovery: {
    branch: 'navy',
    angle: 153,
    label: ['Ремонтные', 'нанокомплексы'],
    purpose: 'Свяжите вычисления и защитные технологии для быстрого восстановления колонии.',
  },
};
export const RESEARCH_ORDER = (Object.keys(RESEARCH_PATHS) as Technology[]).sort(
  (a, b) => RESEARCH_PATHS[a].angle - RESEARCH_PATHS[b].angle,
);
export function researchRequirements(p: Empire, ownedCount: number, tech: Technology) {
  const requirements: {
    label: string;
    met: boolean;
    tech?: Technology;
    rank?: number;
  }[] = researchDependencies(tech, Math.min(TECH[tech].max, (p.tech[tech] ?? 0) + 1)).map((d) => ({
    ...d,
    label: `${TECH[d.tech].name} · ранг ${d.rank}`,
    met: (p.tech[d.tech] ?? 0) >= d.rank,
  }));
  if (tech === 'expansion')
    requirements.push({
      label: 'Освоить 8 систем хотя бы один раз',
      met: !!p.expansionUnlocked || ownedCount >= 8,
    });
  if (tech === 'dyson')
    requirements.push({
      label: 'Шахта, металлургия, верфь, гидропоника и лаборатория уровня V',
      met: dysonReady(p.colony),
    });
  const maxed = (p.tech[tech] ?? 0) >= TECH[tech].max;
  const cost = technologyCost(tech, p.tech[tech] ?? 0);
  const missing = Object.entries(cost).filter(
    ([resource, amount]) => p.colony.stock[resource as 'data' | 'credits'] < amount,
  );
  return {
    requirements,
    cost,
    maxed,
    available: !maxed && requirements.every((r) => r.met) && missing.length === 0,
    missing,
  };
}
export function researchEffect(tech: Technology, rank: number) {
  if (isFrontierResearch(tech)) return `${FRONTIER_RESEARCH[tech].description} Текущий выпуск: ${FRONTIER_RESEARCH[tech].amount * rank}.`;
  switch (tech) {
    case 'warehouse':
      return `Склад ×${[1,2,4,8,10,15,30][rank]} · ${(100000*[1,2,4,8,10,15,30][rank]).toLocaleString('ru-RU')} каждого ресурса`;
    case 'expansionDrive':
      return `Автоэкспансия: раз в ${6 - rank} смен`;
    case 'colonyLogistics':
      return `−${10 * rank}% стоимости автоматического основания`;
    case 'colonyFabrication':
      return `Новые автоматические колонии: инфраструктура ${1 + rank}/3`;
    case 'tradeNexus':
      return `+${25 * rank} кредитов за смену`;
    case 'industryNexus':
      return `+${2 * rank} руды с комплекса, +${rank} сплав с завода`;
    case 'scienceNexus':
      return `+${2 * rank} исследования с работающей лаборатории`;
    case 'repairNexus':
      return `+${3 * rank} п.п. ремонта с работающего дока`;
    case 'photovoltaics':
      return `+${2 * rank} энергии с каждого включённого уровня солнечного массива`;
    case 'superconductors':
      return `−${10 * rank}% суммарного энергопотребления зданий (округление вверх)`;
    case 'hydroponics':
      return `+${2 * rank} снабжения с каждого работающего уровня гидропоники в конце смены`;
    case 'recycling':
      return `−${10 * rank}% производственного расхода руды, сплавов и компонентов (округление вверх)`;
    case 'maintenance':
      return `−${10 * rank}% кредитного обслуживания зданий (округление вверх)`;
    case 'extraction':
      return `+${rank} руды с каждого работающего уровня добычи`;
    case 'automation':
      return `+${rank} сплавов / компонентов с работающего уровня завода / верфи`;
    case 'computation':
      return `+${rank} исследований с каждого работающего уровня лаборатории`;
    case 'navigation':
      return `−${10 * rank} секунд возвращения флота`;
    case 'doctrine':
      return `+${10 * rank}% стойкости при расчёте потерь`;
    case 'recovery':
      return `+${2 * rank} п.п. авторемонта с работающего уровня дока`;

    case 'economy':
      return `+${rank * 5} кредитов за смену`;
    case 'logistics':
      return `+${rank} снабжения с каждого форпоста за смену`;
    case 'fleet':
      return `+${rank} к доступной силе атаки`;
    case 'weapons':
      return `+${rank * 8}% ударной мощи кораблей`;
    case 'armor':
      return `+${rank * 8}% защиты и стойкости кораблей`;
    case 'shipyard':
      return rank >= 8
        ? 'Доступны все классы, включая мегакорабли'
        : rank >= 5
          ? 'Доступны фрегаты, крейсеры и носители'
          : rank >= 3
            ? 'Доступны фрегаты и крейсеры'
            : rank >= 1
              ? 'Доступны фрегаты'
              : 'Новые классы кораблей ещё не открыты';
    case 'administrationSpeed':
      return `Цикл администратора: ${6 - rank} рабочих смен`;
    case 'administrationBuilding':
      return rank ? `Районы до ${rank}/3 · здания до ${2 + rank}/5; одна оплаченная работа за цикл` : 'Автоулучшение построек выключено';
    case 'administration':
      return rank
        ? 'Администратор доступен: нужен работающий дата-центр'
        : 'Компьютерный администратор не открыт';
    case 'expansion':
      return rank ? 'Лимит территорий снят; доступна автоматическая экспансия' : 'Лимит: 8 владений';
    case 'dyson':
      return rank ? 'Открыт проект Сферы Дайсона из пяти этапов' : 'Проект Сферы Дайсона закрыт';
  }
}
