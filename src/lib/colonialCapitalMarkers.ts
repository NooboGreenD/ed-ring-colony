import type { PublicSector } from './colonialGalaxy.ts';
import { GALAXY } from './colonialGalaxyMap.ts';

/** A capital belongs to its current realm, not just to a coordinate saved at founding.
 * Use only the existing public identity projection: private rival states and systems
 * behind fog must not gain a marker. Palette slots, not realm colours, identify owners.
 */
export function visibleCapitalMarkers(
  sectors: readonly PublicSector[],
  visibility: ReadonlySet<number>,
) {
  return sectors.filter((s) =>
    visibility.has(s.id) && !!GALAXY[s.id] && s.relation !== 'neutral' &&
    s.realm?.capital === s.id && s.realm.slot === s.color,
  );
}

// Screen-space offset keeps the crown above the system and beside the territory crest,
// clear of special-place and megaconstruction icons. Both map renderers use this offset.
export const CAPITAL_MARKER = { x: 48, y: -100, size: 30, color: '#f4d180' } as const;
