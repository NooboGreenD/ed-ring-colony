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

export const DEVELOPMENT_CARD = { width: 264, height: 112 };
export const DEVELOPMENT_STAGES = ['Основа ветви', 'Развитие', 'Специализация', 'Пассивные ядра'];
export type LayoutItem = {
  id: string;
  branch: DevelopmentBranch;
  max: number;
  rank: number;
  keystone?: boolean;
  prerequisites?: { id: string; rank: number }[];
};
type Point = { x: number; y: number };
export type DevelopmentPosition = Point & {
  stage: number;
  ranks: (Point & { rank: number; state: 'learned' | 'next' | 'locked' })[];
};
const BRANCH_ORDER: DevelopmentBranch[] = [
  'civil',
  'industry',
  'navy',
  'stellar',
  'expedition',
  'trade',
  'supply',
  'campaign',
];

/** Presentation only: stable left-to-right depth within each branch, never an unlock rule.
 * Cross-branch prerequisites stay in the selected node's condition strip, not across the map.
 * Layout ignores learned ranks and dependency rank thresholds, so buying cannot shuffle nodes.
 */
export function developmentMap(items: LayoutItem[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const depths = new Map<string, number>();
  function depth(item: LayoutItem, visiting = new Set<string>()): number {
    if (depths.has(item.id)) return depths.get(item.id)!;
    if (visiting.has(item.id)) return 0;
    const path = new Set(visiting).add(item.id);
    const parents = (item.prerequisites ?? [])
      .map((d) => byId.get(d.id))
      .filter((p) => p && p.branch === item.branch);
    const level = Math.max(item.keystone ? 3 : 0, ...parents.map((p) => depth(p!, path) + 1));
    depths.set(item.id, level);
    return level;
  }
  items.forEach((i) => depth(i));
  const columns = Math.max(4, Math.max(...depths.values(), 0) + 1);
  const width = 40 + columns * 310;
  const nodes: Record<string, DevelopmentPosition> = {};
  let top = 72;
  const branches = BRANCH_ORDER.filter((id) => items.some((i) => i.branch === id)).map((id) => {
    const members = items.filter((i) => i.branch === id);
    const buckets = Array.from({ length: columns }, (_, stage) =>
      members.filter((i) => depths.get(i.id) === stage),
    );
    const rows = Math.max(1, ...buckets.map((b) => b.length));
    const height = 108 + rows * 144;
    buckets.forEach((bucket, stage) => {
      // Keep siblings together in the order of their already-placed parents.
      const parentY = (i: LayoutItem) => {
        const parents = (i.prerequisites ?? [])
          .filter((d) => byId.get(d.id)?.branch === id)
          .map((d) => nodes[d.id])
          .filter(Boolean);
        return parents.length ? parents.reduce((sum, p) => sum + p.y, 0) / parents.length : top;
      };
      bucket.sort((a, b) => parentY(a) - parentY(b));
      bucket.forEach((item, slot) => {
        const x = 175 + stage * 310,
          y = top + 110 + slot * 144;
        nodes[item.id] = {
          x,
          y,
          stage,
          ranks: Array.from({ length: item.max }, (_, n) => ({
            rank: n + 1,
            x: x - (item.max - 1) * 12 + n * 24,
            y: y + 30,
            state: n < item.rank ? 'learned' : n === item.rank ? 'next' : 'locked',
          })),
        };
      });
    });
    const branch = { id, top, height, bottom: top + height, count: members.length };
    top += height + 22;
    return branch;
  });
  return { width, height: top, nodes, branches, columns };
}

/** Orthogonal local edges travel only through gutters; skipped stages use a bottom rail. */
export function developmentRoute(
  from: DevelopmentPosition,
  to: DevelopmentPosition,
  bottom: number,
  rail: number,
) {
  const start = { x: from.x + DEVELOPMENT_CARD.width / 2, y: from.y };
  const end = { x: to.x - DEVELOPMENT_CARD.width / 2, y: to.y };
  if (to.stage === from.stage + 1) {
    const gutter = (start.x + end.x) / 2;
    return `M${start.x} ${start.y} H${gutter} V${end.y} H${end.x}`;
  }
  const y = bottom - 14 - rail * 5;
  return `M${start.x} ${start.y} H${start.x + 12} V${y} H${end.x - 12} V${end.y} H${end.x}`;
}
