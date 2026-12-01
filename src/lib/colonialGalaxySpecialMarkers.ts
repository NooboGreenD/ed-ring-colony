import { GALAXY, type Sector } from './colonialGalaxyMap.ts';

export const SPECIAL_MARKERS = {
  relic: {
    color: '#71f3d5',
    path: 'M12 2 22 12 12 22 2 12Z M12 6 18 12 12 18 6 12Z M12 2v4m10 6h-4m-6 10v-4M2 12h4',
  },
  trade: { color: '#edc77b', path: 'M5 8h14m-4-4 4 4-4 4M19 16H5m4-4-4 4 4 4' },
  archive: { color: '#bda4ee', path: 'M12 6C9 4 6 4 3 5v14c3-1 6-1 9 1m0-14c3-2 6-2 9-1v14c-3-1-6-1-9 1V6' },
  forge: { color: '#f0a078', path: 'm5 4 5 1 8 8-5 5-8-8-1-5 1-1m9 12 6 6M3 21h9' },
  garden: { color: '#8bcea0', path: 'M5 19C1 10 9 3 21 3c0 12-7 20-16 16Zm0 0L16 8m-6 6v-4m0 4h4' },
} satisfies Record<NonNullable<Sector['special']>, { color: string; path: string }>;
export const SPECIAL_SYSTEMS = GALAXY.filter((s) => s.special !== null);
export type ProjectedSpecial = { id: number; x: number; y: number };
/** Screen-space decluttering, shared by both renderers. No ownership filtering. */
export function visibleSpecialMarkers(
  points: ProjectedSpecial[],
  width: number,
  height: number,
  selected: number,
) {
  const candidates = points.filter(
    (p) =>
      Number.isFinite(p.x) &&
      Number.isFinite(p.y) &&
      p.x >= 14 &&
      p.y >= 14 &&
      p.x <= width - 14 &&
      p.y <= height - 14,
  );
  candidates.sort(
    (a, b) =>
      Number(b.id === selected) - Number(a.id === selected) ||
      (a.x - width / 2) ** 2 + (a.y - height / 2) ** 2 - ((b.x - width / 2) ** 2 + (b.y - height / 2) ** 2) ||
      a.id - b.id,
  );
  const result: ProjectedSpecial[] = [];
  for (const point of candidates) {
    if (result.every((other) => Math.abs(point.x - other.x) >= 30 || Math.abs(point.y - other.y) >= 34))
      result.push(point);
    if (result.length === 64) break;
  }
  return result;
}
