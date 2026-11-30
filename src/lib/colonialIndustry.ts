import type { GameState } from './colonialGame.ts';
import type { Empire } from './colonialGalaxy.ts';

export type IndustryModifiers = {
  photovoltaics: number;
  superconductors: number;
  recycling: number;
  maintenance: number;
};
const ZERO: Readonly<IndustryModifiers> = {
  photovoltaics: 0,
  superconductors: 0,
  recycling: 0,
  maintenance: 0,
};
/** Runtime view only. Research in Empire.tech is the sole persisted source of truth.
 * Never save the efficiency projection or accept it from a client profile. */
export function industryColony(p: Pick<Empire, 'colony' | 'tech'>): GameState {
  const efficiency: IndustryModifiers = {
    photovoltaics: p.tech.photovoltaics ?? 0,
    superconductors: p.tech.superconductors ?? 0,
    recycling: p.tech.recycling ?? 0,
    maintenance: p.tech.maintenance ?? 0,
  };
  return Object.values(efficiency).some(Boolean) ? { ...p.colony, efficiency } : p.colony;
}
export const industryModifiers = (s: GameState): Readonly<IndustryModifiers> =>
  s.endless ? (s.efficiency ?? ZERO) : ZERO;
/** Integer costs round up, so a recipe can never become free. */
export const efficiencyCost = (base: number, rank: number) => Math.ceil((base * (100 - 10 * rank)) / 100);
