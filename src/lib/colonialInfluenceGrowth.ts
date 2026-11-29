/** Local presentation timeline, not gameplay state. Does not persist private IDs. */
export const INFLUENCE_GROWTH_MS = 2800;
export type InfluenceGrowth = Map<number, { color: number; started: number }>;
export function reconcileInfluenceGrowth(
  previous: InfluenceGrowth,
  colonies: { id: number; color: number; relation: string }[],
  now: number,
  initial = false,
): InfluenceGrowth {
  const next: InfluenceGrowth = new Map();
  for (const c of colonies)
    if (c.relation !== 'neutral') {
      const old = previous.get(c.id);
      next.set(
        c.id,
        old?.color === c.color ? old : { color: c.color, started: initial ? now - INFLUENCE_GROWTH_MS : now },
      );
    }
  return next;
}
export function influenceGrowthAt(timeline: InfluenceGrowth, now: number, reducedMotion = false) {
  const growth = new Map<number, number>();
  const active = [...timeline.values()].filter((c) => now - c.started < INFLUENCE_GROWTH_MS).length;
  const steps = active > 64 ? 4 : active > 8 ? 16 : 40;
  if (!reducedMotion)
    for (const [id, c] of timeline) {
      const t = Math.max(0, Math.min(1, (now - c.started) / INFLUENCE_GROWTH_MS));
      // Smooth start/end; bounded steps keep geometry updates to at most ~20 Hz.
      if (t < 1) growth.set(id, Math.round(t * t * (3 - 2 * t) * steps) / steps);
    }
  return growth;
}
