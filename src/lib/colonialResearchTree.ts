import { TECH, technologyCost, type Empire, type Technology } from './colonialGalaxy.ts';
import { dysonReady } from './colonialMegastructures.ts';

import type { DevelopmentBranch } from './colonialDevelopmentTree.ts';
export const RESEARCH_PATHS: Record<
  Technology,
  { branch: DevelopmentBranch; angle: number; label: [string, string?]; purpose: string }
> = {
  economy: {
    branch: 'civil',
    angle: -170,
    label: ['Экономика'],
    purpose: 'Финансируйте развитие стабильным доходом домашней системы.',
  },
  logistics: {
    branch: 'civil',
    angle: -135,
    label: ['Логистика'],
    purpose: 'Превратите сеть форпостов в устойчивую систему снабжения.',
  },
  administration: {
    branch: 'civil',
    angle: -100,
    label: ['Компьютерное', 'администрирование'],
    purpose: 'Передайте развитие инфраструктуры компьютерному администратору.',
  },
  expansion: {
    branch: 'civil',
    angle: -65,
    label: ['Автономная', 'экспансия'],
    purpose: 'Откройте неограниченное расширение после первых восьми владений.',
  },
  fleet: {
    branch: 'navy',
    angle: -20,
    label: ['Экспедиционный', 'флот'],
    purpose: 'Увеличьте доступную силу для операций на звёздной карте.',
  },
  shipyard: {
    branch: 'navy',
    angle: 15,
    label: ['Корабельная', 'архитектура'],
    purpose: 'Пройдите путь от фрегатов до мегакораблей.',
  },
  weapons: {
    branch: 'navy',
    angle: 50,
    label: ['Корабельное', 'вооружение'],
    purpose: 'Повышайте ударную мощь кораблей перед следующей кампанией.',
  },
  armor: {
    branch: 'navy',
    angle: 85,
    label: ['Композитная', 'броня'],
    purpose: 'Усильте стойкость флота в настоящих боях с потерями.',
  },
  dyson: {
    branch: 'stellar',
    angle: 140,
    label: ['Звёздная', 'инженерия'],
    purpose: 'Подготовьте промышленность и начните строительство Сферы Дайсона.',
  },
};
export const RESEARCH_ORDER = Object.keys(RESEARCH_PATHS) as Technology[];
export function researchRequirements(p: Empire, ownedCount: number, tech: Technology) {
  const requirements: { label: string; met: boolean }[] = [];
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
  const maxed = p.tech[tech] >= TECH[tech].max;
  const cost = technologyCost(tech, p.tech[tech]);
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
  switch (tech) {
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
