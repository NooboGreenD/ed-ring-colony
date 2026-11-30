export type DevelopmentBranch =
  'civil' | 'navy' | 'stellar' | 'campaign' | 'trade' | 'supply' | 'industry' | 'expedition';
export type DevelopmentIcon =
  | 'photovoltaics'
  | 'superconductors'
  | 'hydroponics'
  | 'recycling'
  | 'maintenance'
  | 'economy'
  | 'logistics'
  | 'administration'
  | 'expansion'
  | 'fleet'
  | 'shipyard'
  | 'weapons'
  | 'armor'
  | 'dyson'
  | 'reserves'
  | 'engineering'
  | 'trade'
  | 'extraction'
  | 'automation'
  | 'computation'
  | 'navigation'
  | 'doctrine'
  | 'recovery'
  | 'governor'
  | 'financier'
  | 'quartermaster'
  | 'scientist'
  | 'metallurgist'
  | 'navigator'
  | 'tactician'
  | 'engineer'
  | 'pathfinder'
  | 'provisioner'
  | 'scavenger'
  | 'dispatcher';
export const DEVELOPMENT_BRANCHES = {
  expedition: { name: 'Экспедиции', color: '#b9a0db', text: 'Миссии, снабжение и добыча' },
  civil: { name: 'Колониальная сеть', color: '#81c9b1', text: 'Доходы, снабжение и автономия' },
  navy: { name: 'Космический флот', color: '#86b9e5', text: 'Экспедиции, корабли и защита' },
  stellar: { name: 'Мегаинженерия', color: '#dfb775', text: 'От промышленности к энергии звёзд' },
  trade: { name: 'Торговля', color: '#81c9b1', text: 'Стартовый капитал' },
  supply: { name: 'Снабжение', color: '#86b9e5', text: 'Запасы для первых смен' },
  industry: { name: 'Инженерия', color: '#dfb775', text: 'Промышленность и автоматизация' },
  campaign: { name: 'Подготовка экспедиции', color: '#c6a4de', text: 'Постоянные навыки координатора' },
} as const;

export const TREE_SIZE = 1120;
export function developmentPoint(angle: number, radius: number) {
  const radians = (angle * Math.PI) / 180;
  return { x: TREE_SIZE / 2 + Math.cos(radians) * radius, y: TREE_SIZE / 2 + Math.sin(radians) * radius };
}
/** A spoke is a real rank sequence, not an invented cross-technology prerequisite. */
export function developmentRanks(angle: number, max: number, learned: number) {
  return Array.from({ length: max }, (_, i) => ({
    rank: i + 1,
    ...developmentPoint(angle, max === 1 ? 390 : 215 + i * (216 / (max - 1))),
    state: i < learned ? ('learned' as const) : i === learned ? ('next' as const) : ('locked' as const),
  }));
}
