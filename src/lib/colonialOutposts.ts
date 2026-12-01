import { GALAXY, GALAXY_SIZE } from './colonialGalaxyMap.ts';
import type { Empire } from './colonialGalaxy.ts';
import type { Stock } from './colonialGame.ts';
export const OUTPOST_MODULES = {
  extraction: {
    name: 'Промышленный район',
    description: '+базовая богатость профильного ресурса за ранг и смену.',
    icon: 'extraction',
  },
  logistics: {
    name: 'Логистический порт',
    description: '+3 снабжения за ранг и смену.',
    icon: 'logistics',
  },
  science: {
    name: 'Научная станция',
    description: '+2 исследования за ранг и смену.',
    icon: 'computation',
  },
  bastion: {
    name: 'Орбитальный бастион',
    description: '+2 к эффективному гарнизону при бою флотов за ранг; не меняет обычный гарнизон.',
    icon: 'armor',
  },
} as const;
export type OutpostModule = keyof typeof OUTPOST_MODULES;
export type OutpostDevelopment = Partial<Record<OutpostModule, number>>;
export type Outposts = Record<string, OutpostDevelopment>;
export const outpostRank = (p: Pick<Empire, 'outposts'>, id: number, module: OutpostModule) =>
  p.outposts?.[id]?.[module] ?? 0;
export const outpostModuleCost = (rank: number): Partial<Stock> => ({
  credits: 120 * (rank + 1),
  alloy: 30 * (rank + 1),
  parts: 15 * (rank + 1),
  data: 10 * (rank + 1),
});
export function outpostIncome(p: Pick<Empire, 'outposts'>, ids: number[]) {
  const gain: Stock = { credits: 0, ore: 0, alloy: 0, parts: 0, supplies: 0, data: 0 };
  for (const id of ids) {
    gain[GALAXY[id].resource] += GALAXY[id].richness * outpostRank(p, id, 'extraction');
    gain.supplies += 3 * outpostRank(p, id, 'logistics');
    gain.data += 2 * outpostRank(p, id, 'science');
  }
  return gain;
}
export function validOutposts(raw: unknown): boolean {
  if (raw === undefined) return true;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const entries = Object.entries(raw);
  return (
    entries.length <= GALAXY_SIZE &&
    entries.every(
      ([id, value]) =>
        /^(0|[1-9]\d*)$/.test(id) &&
        Number(id) < GALAXY_SIZE &&
        !!value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        Object.entries(value).every(
          ([key, rank]) =>
            Object.hasOwn(OUTPOST_MODULES, key) &&
            Number.isInteger(rank) &&
            Number(rank) >= 0 &&
            Number(rank) <= 3,
        ),
    )
  );
}
