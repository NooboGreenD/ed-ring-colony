/** Only the authoritative empire research can raise the galaxy warehouse cap. */
export const STORAGE_MULTIPLIERS = [1, 2, 4, 8, 10, 15, 30] as const;
export const warehouseCapacity = (p: { tech?: { warehouse?: number } }) =>
  100000 * (STORAGE_MULTIPLIERS[p.tech?.warehouse ?? 0] ?? 1);
export const EXPANSION_WAVE = [0, 2, 4, 8, 10, 15] as const;
