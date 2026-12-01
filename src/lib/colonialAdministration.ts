import type { Empire } from './colonialGalaxy.ts';
import { BUILDINGS, type Stock } from './colonialGame.ts';
import {
  OUTPOST_MODULES,
  outpostModuleCost,
  outpostRank,
  type OutpostModule,
} from './colonialOutposts.ts';

export const administrationRules = (p: Pick<Empire, 'tech'>) => ({
  interval: 6 - (p.tech.administrationSpeed ?? 0),
  districtLimit: p.tech.administrationBuilding ?? 0,
  buildingLimit: p.tech.administrationBuilding ? 2 + p.tech.administrationBuilding : 0,
});
export type AdministrationWork = {
  kind: 'infrastructure' | 'district' | 'building';
  id: number;
  rank: number;
  limit: number;
  name: string;
  cost: Partial<Stock>;
  module?: OutpostModule;
};
/** Research explicitly opts into paid building work. No new buildings are placed,
 * disabled buildings and the non-upgradable data center are never touched. */
export function administrationBuildingWork(
  p: Empire,
  owned: { id: number; development?: number }[],
): AdministrationWork | undefined {
  const rules = administrationRules(p);
  if (!rules.districtLimit) return;
  const candidates: AdministrationWork[] = [];
  for (const row of owned)
    for (const module of Object.keys(OUTPOST_MODULES) as OutpostModule[]) {
      const rank = outpostRank(p, row.id, module);
      const limit = Math.min(rules.districtLimit, row.development ?? 1);
      if (rank < limit)
        candidates.push({
          kind: 'district',
          id: row.id,
          module,
          rank,
          limit,
          name: OUTPOST_MODULES[module].name,
          cost: outpostModuleCost(rank),
        });
    }
  p.colony.sites.forEach((building, id) => {
    const rank = p.colony.levels[id];
    if (
      !building ||
      building === 'dataCenter' ||
      !p.colony.enabled[id] ||
      rank >= rules.buildingLimit
    )
      return;
    candidates.push({
      kind: 'building',
      id,
      rank,
      limit: rules.buildingLimit,
      name: BUILDINGS[building].name,
      cost: Object.fromEntries(
        Object.entries(BUILDINGS[building].cost).map(([k, v]) => [k, v * rank]),
      ),
    });
  });
  // Infrastructure first (in caller); then lowest rank, stable type/system/module order.
  return candidates.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.kind.localeCompare(b.kind) ||
      a.id - b.id ||
      (a.module ?? '').localeCompare(b.module ?? ''),
  )[0];
}
