import type { LayoutItem, DevelopmentPosition } from './colonialDevelopmentTree.ts';

type Point = { x: number; y: number };
type Segment = { a: Point; b: Point };
export type DevelopmentConnection = { from: string; to: string; path: string; points: Point[] };
const NODE_CLEARANCE = 88;
const THREAD_CLEARANCE = 9;
const PORT_RADIUS = 102;
const PORTS = 16;
const cache = new Map<string, DevelopmentConnection[]>();

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
function pointSegment(p: Point, { a, b }: Segment) {
  const norm = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = norm
    ? Math.max(0, Math.min(1, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / norm))
    : 0;
  return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
}
function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}
function segmentDistance(s: Segment, t: Segment) {
  if (
    cross(s.a, s.b, t.a) * cross(s.a, s.b, t.b) < 0 &&
    cross(t.a, t.b, s.a) * cross(t.a, t.b, s.b) < 0
  )
    return 0;
  return Math.min(
    pointSegment(s.a, t),
    pointSegment(s.b, t),
    pointSegment(t.a, s),
    pointSegment(t.b, s),
  );
}
const circle = (p: Point, radius: number, count = PORTS) =>
  Array.from({ length: count }, (_, i) => ({
    x: p.x + radius * Math.cos((i * 2 * Math.PI) / count),
    y: p.y + radius * Math.sin((i * 2 * Math.PI) / count),
  }));
const segments = (points: Point[]): Segment[] =>
  points.slice(1).map((b, i) => ({ a: points[i], b }));

/** Joint visibility routing. Previously every prerequisite chose an independent shortest
 * path: node avoidance was correct, but two perfectly valid paths could cross each other.
 * Reserve real space for the threads as well as the rank orbits. Ports on the same node
 * are separate; no hidden edges, fake dependencies, SVG masks or visual overpasses.
 */
export function developmentConnections(
  items: LayoutItem[],
  plan: { nodes: Record<string, DevelopmentPosition>; center: number },
): DevelopmentConnection[] {
  const byId = new Map(items.map((i) => [i.id, i]));
  const edges = items
    .flatMap((i) =>
      (i.prerequisites ?? [])
        .filter((d) => byId.get(d.id)?.branch === i.branch)
        .map((d) => ({ from: d.id, to: i.id })),
    )
    .sort((a, b) => a.from.localeCompare(b.from) || a.to.localeCompare(b.to));
  const key = JSON.stringify([Object.entries(plan.nodes).map(([id, n]) => [id, n.x, n.y]), edges]);
  const saved = cache.get(key);
  if (saved) return saved;
  const obstacles = Object.values(plan.nodes);
  const core = { x: plan.center, y: plan.center };
  // Reserve long cycle-closing chords first; then fit the short tree connections
  // around them. The two alternative orders cover differently shaped small trees.
  const parent = new Map<string, string>();
  const root = (id: string): string => {
    const p = parent.get(id);
    return p ? root(p) : id;
  };
  const tree: typeof edges = [],
    chords: typeof edges = [];
  for (const e of edges) {
    const a = root(e.from),
      b = root(e.to);
    if (a !== b) {
      parent.set(a, b);
      tree.push(e);
    } else chords.push(e);
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    const sorted = tree
      .slice()
      .sort(
        (a, b) =>
          distance(plan.nodes[a.from], plan.nodes[a.to]) -
          distance(plan.nodes[b.from], plan.nodes[b.to]),
      );
    const order =
      attempt === 0
        ? [...chords, ...sorted]
        : attempt === 1
          ? [...sorted, ...chords]
          : [...chords, ...sorted.slice().reverse()];
    const reserved: Segment[] = [];
    const routes: DevelopmentConnection[] = [];
    let failed = false;
    for (const edge of order) {
      const from = plan.nodes[edge.from],
        to = plan.nodes[edge.to];
      const local = items
        .filter((i) => i.branch === byId.get(edge.from)!.branch)
        .sort((a, b) => a.id.localeCompare(b.id))
        .map((i) => plan.nodes[i.id]);
      const clearPoint = (p: Point) =>
        obstacles.every((o) => distance(p, o) >= NODE_CLEARANCE) &&
        distance(p, core) >= 145 &&
        reserved.every((s) => pointSegment(p, s) >= THREAD_CLEARANCE);
      const clear = (a: Point, b: Point) => {
        const s = { a, b };
        return (
          obstacles.every((o) => pointSegment(o, s) >= NODE_CLEARANCE) &&
          pointSegment(core, s) >= 145 &&
          reserved.every((t) => segmentDistance(s, t) >= THREAD_CLEARANCE)
        );
      };
      const ports = (node: Point) =>
        circle(node, PORT_RADIUS)
          .map((p) => ({
            outer: p,
            inner: {
              x: node.x + ((p.x - node.x) * 80) / PORT_RADIUS,
              y: node.y + ((p.y - node.y) * 80) / PORT_RADIUS,
            },
          }))
          .filter(
            ({ outer, inner }) =>
              clearPoint(outer) &&
              obstacles
                .filter((o) => o !== node)
                .every((o) => pointSegment(o, { a: inner, b: outer }) >= NODE_CLEARANCE) &&
              reserved.every((s) => segmentDistance({ a: inner, b: outer }, s) >= THREAD_CLEARANCE),
          );
      const sources = ports(from),
        targets = ports(to);
      if (!sources.length || !targets.length) {
        failed = true;
        break;
      }
      const points = [
        ...sources.map((p) => p.outer),
        ...targets.map((p) => p.outer),
        ...local.flatMap((n) => circle(n, PORT_RADIUS)),
      ];
      // Turning points beside previously reserved corners allow later strands to pass
      // around them, but never through them. Outer guard rails leave room for long chords.
      const corners = routes.flatMap((r) => r.points);
      points.push(
        ...corners.flatMap((p) => circle(p, THREAD_CLEARANCE * 1.7, 8)).filter(clearPoint),
      );
      const pad = 170;
      const minX = Math.min(...local.map((n) => n.x)) - pad,
        maxX = Math.max(...local.map((n) => n.x)) + pad,
        minY = Math.min(...local.map((n) => n.y)) - pad,
        maxY = Math.max(...local.map((n) => n.y)) + pad;
      points.push(
        { x: minX, y: minY },
        { x: minX, y: maxY },
        { x: maxX, y: minY },
        { x: maxX, y: maxY },
      );
      const allowed = points.map(clearPoint),
        costs = points.map(() => Infinity),
        previous = points.map(() => -1),
        done = new Set<number>();
      sources.forEach((_, i) => {
        costs[i] = 22;
      });
      let reached = -1;
      while (done.size < points.length) {
        let best = -1,
          bestScore = Infinity;
        for (let i = 0; i < points.length; i++) {
          if (done.has(i) || !Number.isFinite(costs[i])) continue;
          const score = costs[i] + distance(points[i], to) - PORT_RADIUS;
          if (score < bestScore) {
            best = i;
            bestScore = score;
          }
        }
        if (best < 0) break;
        if (best >= sources.length && best < sources.length + targets.length) {
          reached = best;
          break;
        }
        done.add(best);
        for (let i = 0; i < points.length; i++) {
          if (!allowed[i] || done.has(i)) continue;
          const cost = costs[best] + distance(points[best], points[i]) + 0.05;
          if (cost >= costs[i] || !clear(points[best], points[i])) continue;
          costs[i] = cost;
          previous[i] = best;
        }
      }
      if (reached < 0) {
        failed = true;
        break;
      }
      const indices: number[] = [];
      for (let i = reached; i >= 0; i = previous[i]) indices.unshift(i);
      const path = indices.map((i) => points[i]);
      // Remove visibility-graph waypoints that do not change the reserved corridor.
      for (let i = 0; i < path.length - 2; i++) {
        let j = path.length - 1;
        while (j > i + 1 && !clear(path[i], path[j])) j--;
        if (j > i + 1) path.splice(i + 1, j - i - 1);
      }
      path.unshift(sources[indices[0]].inner);
      path.push(targets[reached - sources.length].inner);
      reserved.push(...segments(path));
      routes.push({
        ...edge,
        points: path,
        path: path.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' '),
      });
    }
    if (!failed) {
      if (cache.size > 16) cache.clear();
      cache.set(key, routes);
      return routes;
    }
  }
  // Catalog changes must preserve routability: never silently draw crossing fallback edges.
  throw Error('Не удалось проложить непересекающиеся связи атласа развития.');
}
