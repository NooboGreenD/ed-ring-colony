import { SITES } from './colonialGame.ts';

/** Presentation only: slot IDs, building eligibility and saves never move. */
export const COLONY_ORBITS = [
  {
    id: 'inner',
    name: 'Внутренняя орбита',
    radius: 4.2,
    tilt: 0.08,
    height: -0.4,
    color: '#8fcab7',
    sites: [0, 1, 2],
    phase: Math.PI / 6,
  },
  {
    id: 'industry',
    name: 'Промышленная орбита',
    radius: 6.9,
    tilt: -0.14,
    height: 0.1,
    color: '#90b5de',
    sites: [3, 4, 5, 6, 7, 8],
    phase: Math.PI / 6,
  },
  {
    id: 'satellites',
    name: 'Спутниковая орбита',
    radius: 9.5,
    tilt: 0.26,
    height: 0.8,
    color: '#e4b779',
    sites: [9, 10, 11],
    phase: Math.PI / 3,
  },
] as const;
export function colonyOrbitPosition(index: number) {
  const orbit = COLONY_ORBITS.find((o) => (o.sites as readonly number[]).includes(index));
  if (!orbit || !SITES[index]) throw Error('Неизвестная орбитальная площадка.');
  const slot = (orbit.sites as readonly number[]).indexOf(index);
  const angle = orbit.phase + (slot * Math.PI * 2) / orbit.sites.length;
  const x = Math.sin(angle) * orbit.radius,
    z = Math.cos(angle) * orbit.radius;
  return {
    orbit,
    angle,
    position: [x, orbit.height - z * Math.sin(orbit.tilt), z * Math.cos(orbit.tilt)] as [
      number,
      number,
      number,
    ],
  };
}
