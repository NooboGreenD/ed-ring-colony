import type { FrontierResearch, FrontierSkill } from './colonialFrontier.ts';
export type DevelopmentBranch =
  'civil' | 'navy' | 'stellar' | 'campaign' | 'trade' | 'supply' | 'industry' | 'expedition';
export type DevelopmentIcon =
  | FrontierResearch
  | FrontierSkill
  | 'warehouse'
  | 'expansionBoom'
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
  | 'administrationSpeed'
  | 'administrationBuilding'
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
  campaign: {
    name: 'Подготовка экспедиции',
    color: '#c6a4de',
    text: 'Постоянные навыки координатора',
  },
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

/** Concentric polygonal atlas. Angles are quantized inside fixed discipline wedges.
 * Radial stage encodes same-branch prerequisite depth; ranks never affect geometry.
 * The UI filters by hiding nodes, never by recomputing their positions.
 */
export function developmentMap(items: LayoutItem[]) {
  const byId = new Map(items.map((i) => [i.id, i]));
  const depths = new Map<string, number>();
  function depth(i: LayoutItem, visiting = new Set<string>()): number {
    if (depths.has(i.id)) return depths.get(i.id)!;
    if (visiting.has(i.id)) return 0;
    const parents = (i.prerequisites ?? [])
      .map((d) => byId.get(d.id))
      .filter((p) => p && p.branch === i.branch);
    const stage = Math.max(
      i.keystone ? 3 : 0,
      ...parents.map((p) => depth(p!, new Set(visiting).add(i.id)) + 1),
    );
    depths.set(i.id, stage);
    return stage;
  }
  items.forEach((i) => depth(i));
  const activeBranches = BRANCH_ORDER.filter((id) => items.some((i) => i.branch === id));
  const axes = Math.max(3, activeBranches.length);
  const wedge = Math.min(1.1, (2 * Math.PI) / axes - 0.2);
  const columns = Math.max(4, ...[...depths.values()].map((n) => n + 1));
  const radii: number[] = [];
  for (let stage = 0; stage < columns; stage++) {
    const crowded = Math.max(
      1,
      ...BRANCH_ORDER.map(
        (b) => items.filter((i) => i.branch === b && depths.get(i.id) === stage).length,
      ),
    );
    radii.push(Math.max(stage ? radii[stage - 1] + 250 : 360, (crowded * 190) / wedge));
  }
  const radius = radii[radii.length - 1] + 230,
    width = radius * 2;
  const nodes: Record<string, DevelopmentPosition> = {};
  const branches = activeBranches.map((id, index) => {
    const angle = -Math.PI / 2 + (index * 2 * Math.PI) / axes;
    const members = items.filter((i) => i.branch === id);
    // Keep descendants together instead of alphabetically interleaving unrelated
    // families on each ring. The deepest prerequisite is the visual tree parent;
    // all additional prerequisites remain real, separately routed connections.
    const children = new Map<string, LayoutItem[]>();
    const roots: LayoutItem[] = [];
    for (const member of members) {
      const parents = (member.prerequisites ?? []).map(d => byId.get(d.id))
        .filter((p): p is LayoutItem => !!p && p.branch === id)
        .sort((a,b) => depths.get(b.id)! - depths.get(a.id)! || a.id.localeCompare(b.id));
      if (!parents.length) roots.push(member);
      else children.set(parents[0].id, [...(children.get(parents[0].id) ?? []), member]);
    }
    const order = new Map<string, number>();
    const visit = (item: LayoutItem) => {
      if (order.has(item.id)) return;
      order.set(item.id, order.size);
      (children.get(item.id) ?? []).sort((a,b)=>a.id.localeCompare(b.id)).forEach(visit);
    };
    roots.sort((a,b)=>a.id.localeCompare(b.id)).forEach(visit);
    for (let stage = 0; stage < columns; stage++) {
      const bucket = members.filter((i) => depths.get(i.id) === stage);
      // Stable family order: unlocks/ranks/selection cannot reshuffle the graph.
      bucket.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0) || a.id.localeCompare(b.id));
      bucket.forEach((item, slot) => {
        const theta =
          angle + (slot - (bucket.length - 1) / 2) * (wedge / Math.max(1, bucket.length));
        const x = radius + Math.cos(theta) * radii[stage],
          y = radius + Math.sin(theta) * radii[stage];
        nodes[item.id] = {
          x,
          y,
          stage,
          ranks: Array.from({ length: item.max }, (_, n) => {
            const a = -Math.PI / 2 + (n * 2 * Math.PI) / item.max;
            return {
              x: x + Math.cos(a) * 65,
              y: y + Math.sin(a) * 65,
              rank: n + 1,
              state: n < item.rank ? 'learned' : n === item.rank ? 'next' : 'locked',
            };
          }),
        };
      });
    }
    return {
      id,
      angle,
      count: members.length,
      x: radius + Math.cos(angle) * (radius - 130),
      y: radius + Math.sin(angle) * (radius - 130),
    };
  });
  return { width, height: width, center: radius, radii, nodes, branches, columns, axes, wedge };
}
const routeCache = new Map<string, string>();
/** Visibility routing around cluster orbits. Every segment is tested against all local
 * nodes; this also handles long prerequisites that skip several concentric tiers.
 * Pure presentation only. Small per-branch visibility graphs are cached by geometry.
 */
export function developmentRoute(
  from: DevelopmentPosition,
  to: DevelopmentPosition,
  nodes: DevelopmentPosition[] = [],
) {
  const d = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  const start = { x: from.x + ((to.x - from.x) * 80) / d, y: from.y + ((to.y - from.y) * 80) / d };
  const end = { x: to.x - ((to.x - from.x) * 80) / d, y: to.y - ((to.y - from.y) * 80) / d };
  const obstacles = nodes.filter((n) => n !== from && n !== to);
  const key = JSON.stringify([start, end, obstacles.map((p) => [p.x, p.y])]);
  if (routeCache.has(key)) return routeCache.get(key)!;
  const clear = (a: Point, b: Point) =>
    obstacles.every((c) => {
      const norm = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
      const t = norm
        ? Math.max(0, Math.min(1, ((c.x - a.x) * (b.x - a.x) + (c.y - a.y) * (b.y - a.y)) / norm))
        : 0;
      return Math.hypot(c.x - a.x - t * (b.x - a.x), c.y - a.y - t * (b.y - a.y)) >= 87;
    });
  let points: Point[] = [start, end];
  if (!clear(start, end)) {
    points.push(
      ...obstacles.flatMap((p) =>
        [-96, 96].flatMap((x) => [-96, 96].map((y) => ({ x: p.x + x, y: p.y + y }))),
      ),
    );
    const costs = points.map(() => Infinity),
      previous = points.map(() => -1),
      done = new Set<number>();
    costs[0] = 0;
    for (let step = 0; step < points.length; step++) {
      let best = -1;
      for (let i = 0; i < points.length; i++)
        if (!done.has(i) && (best < 0 || costs[i] < costs[best])) best = i;
      if (best < 0 || !Number.isFinite(costs[best]) || best === 1) break;
      done.add(best);
      for (let i = 1; i < points.length; i++) {
        if (done.has(i)) continue;
        const cost =
          costs[best] + Math.hypot(points[i].x - points[best].x, points[i].y - points[best].y);
        if (cost < costs[i] && clear(points[best], points[i])) {
          costs[i] = cost;
          previous[i] = best;
        }
      }
    }
    if (Number.isFinite(costs[1])) {
      const path: Point[] = [];
      for (let i = 1; i >= 0; i = previous[i]) path.unshift(points[i]);
      points = path;
    } else points = [start, end];
  }
  const path = points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' ');
  if (routeCache.size > 256) routeCache.clear();
  routeCache.set(key, path);
  return path;
}
