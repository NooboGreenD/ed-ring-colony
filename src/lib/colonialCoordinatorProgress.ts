import type { Empire } from './colonialGalaxy.ts';

/** Presentation of the existing endless 200-XP progression; no rewards or state changes. */
export function coordinatorProgress(p: Pick<Empire, 'xp'>) {
  const span = 200;
  const level = 1 + Math.floor(p.xp / span);
  const earned = p.xp % span;
  return { level, nextLevel: level + 1, earned, remaining: span - earned, span, percent: earned / 2 };
}
