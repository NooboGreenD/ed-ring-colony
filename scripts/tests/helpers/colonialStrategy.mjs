import { newGame, actionError, commissionError, play, status } from '../../../src/lib/colonialGame.ts';
// A real economy, no injected resources: all facilities, freight-free production,
// contracts, research, repairs and commissioning. Also runs through the HTTP API.
export const DEVELOPMENT_PLAN = [
  { type: 'build', site: 0, building: 'solar' },
  { type: 'build', site: 1, building: 'mine' },
  { type: 'build', site: 2, building: 'refinery' },
  { type: 'build', site: 3, building: 'farm' },
  { type: 'upgrade', site: 1 },
  { type: 'upgrade', site: 2 },
  { type: 'build', site: 4, building: 'factory' },
  { type: 'upgrade', site: 0 },
  { type: 'build', site: 5, building: 'lab' },
  { type: 'build', site: 6, building: 'solar' },
  { type: 'build', site: 7, building: 'port' },
  { type: 'build', site: 8, building: 'farm' },
  { type: 'build', site: 9, building: 'relay' },
  { type: 'build', site: 10, building: 'relay' },
  { type: 'build', site: 11, building: 'relay' },
];
export function strategy() {
  let step = 0;
  return (s) => {
    if (step < DEVELOPMENT_PLAN.length && !actionError(s, DEVELOPMENT_PLAN[step]))
      return DEVELOPMENT_PLAN[step++];
    for (const contract of [0, 1]) {
      const a = { type: 'contract', contract };
      if (!actionError(s, a)) return a;
    }
    if (s.integrity < 80 && !actionError(s, { type: 'repair' })) return { type: 'repair' };
    if (!commissionError(s)) return { type: 'commission' };
    return { type: 'advance' };
  };
}
export function completedColony(seed = 731) {
  let s = newGame(seed);
  const next = strategy();
  let steps = 0;
  while (status(s) === 'playing' && steps++ < 180) {
    const r = play(s, next(s));
    if (r.error) throw Error(r.error);
    s = r.state;
  }
  if (status(s) !== 'won') throw Error(`strategy failed seed ${seed}: ${s.reason}`);
  return s;
}
