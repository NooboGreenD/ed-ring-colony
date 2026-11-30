export type DevelopmentBranch =
  'civil' | 'navy' | 'stellar' | 'campaign' | 'trade' | 'supply' | 'industry' | 'expedition';
export type DevelopmentIcon =
  | 'expansionDrive'
  | 'colonyLogistics'
  | 'colonyFabrication'
  | 'tradeNexus'
  | 'industryNexus'
  | 'scienceNexus'
  | 'repairNexus'
  | 'magnate'
  | 'fabricator'
  | 'logistician'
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

export const CONSTELLATION_SIZE = { width: 1800, height: 1780 };
type LayoutItem = {
  id: string;
  branch: DevelopmentBranch;
  max: number;
  rank: number;
};
/** Branch districts contain local rank constellations; no invented unlock requirements. */
export function constellationLayout(items: LayoutItem[]) {
  const districts: Record<DevelopmentBranch, [number, number]> = {
    civil: [0, 0],
    trade: [0, 0],
    supply: [1, 0],
    industry: [1, 0],
    navy: [1, 1],
    expedition: [0, 1],
    stellar: [0, 1],
    campaign: [0, 1],
  };
  const counts: Record<string, number> = {};
  return Object.fromEntries(
    items.map((item) => {
      const [column, row] = districts[item.branch];
      const district = `${column}-${row}`,
        index = counts[district] ?? 0;
      counts[district] = index + 1;
      const x = 170 + column * 1000 + (index % 3) * 230 + ([0, 16, -12][Math.floor(index / 3)] ?? 0),
        y = 200 + row * 880 + Math.floor(index / 3) * 250 + [0, -25, 18][index % 3];
      const ranks = Array.from({ length: item.max }, (_, i) => {
        // A local horseshoe makes room for the label and exposes each real rank.
        const angle = ((-215 + (item.max === 1 ? 135 : (i * 250) / (item.max - 1))) * Math.PI) / 180;
        return {
          rank: i + 1,
          x: x + Math.cos(angle) * 77,
          y: y + Math.sin(angle) * 77,
          state:
            i < item.rank ? ('learned' as const) : i === item.rank ? ('next' as const) : ('locked' as const),
        };
      });
      return [item.id, { x, y, ranks }];
    }),
  );
}
export function constellationLink(from: { x: number; y: number }, to: { x: number; y: number }) {
  const middle = (from.x + to.x) / 2;
  return `M${from.x} ${from.y} C${middle} ${from.y},${middle} ${to.y},${to.x} ${to.y}`;
}
