import { NEUTRAL_COLOR } from './colonialGalaxyPalette.ts';
import { GALAXY, GALAXY_SIZE, type GalaxyWorld } from './colonialGalaxy.ts';
/** Neutral rows are implicit on the wire, never implicit in authoritative snapshots. */
export function expandGalaxyView(world: GalaxyWorld & { size?: number }): GalaxyWorld {
  if (world.sectors.length === GALAXY_SIZE) return world;
  if (world.size !== GALAXY_SIZE) throw Error('Версия карты изменилась. Обновите страницу.');
  const changed = new Map(world.sectors.map((s) => [s.id, s]));
  return {
    ...world,
    sectors: GALAXY.map(
      (s) =>
        changed.get(s.id) ?? {
          id: s.id,
          relation: 'neutral',
          name: 'Свободная система',
          color: NEUTRAL_COLOR,
          garrison: 0,
          development: 0,
          shieldUntil: 0,
          version: 1,
        },
    ),
  };
}
