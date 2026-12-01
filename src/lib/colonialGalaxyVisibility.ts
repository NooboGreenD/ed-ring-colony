import { GALAXY, GALAXY_NEIGHBORS, STARTER_IDS } from './colonialGalaxyMap.ts';

export const VISION_HOPS = 3;
/** Current sight, not permanent exploration. Only owned colonies are BFS sources.
 * Before the first colony, public landing beacons remain available to bootstrap play.
 * This is a map presentation rule, not an API authorization boundary.
 */
export function galaxyVisibility(
  owned: readonly number[],
  neighbors: readonly (readonly number[])[] = GALAXY_NEIGHBORS,
  starters: readonly number[] = STARTER_IDS,
): Set<number> {
  const sources = owned.filter((id) => Number.isInteger(id) && id >= 0 && id < neighbors.length);
  if (!sources.length) return new Set(starters.filter((id) => id >= 0 && id < neighbors.length));
  const visible = new Set(sources);
  let frontier = [...visible];
  for (let hop = 0; hop < VISION_HOPS; hop++) {
    const next: number[] = [];
    for (const id of frontier)
      for (const neighbor of neighbors[id]) {
        if (visible.has(neighbor)) continue;
        visible.add(neighbor);
        next.push(neighbor);
      }
    frontier = next;
  }
  return visible;
}

export const FOG_EXTENT = 2800;
export const FOG_RADIUS = 46;
/** Soft openings for the decorative fog. Discrete visibility still gates all interaction.
 * Fixed-size texture keeps GPU uniform/DOM costs independent of empire size.
 */
export function galaxyFogPixels(visible: ReadonlySet<number>, size = 384): Uint8Array {
  const pixels = new Uint8Array(size * size * 4);
  for (let i = 3; i < pixels.length; i += 4) pixels[i] = 255;
  const scale = size / (2 * FOG_EXTENT),
    radius = FOG_RADIUS * scale;
  for (const id of visible) {
    const star = GALAXY[id];
    if (!star) continue;
    const x = (star.x + FOG_EXTENT) * scale,
      y = (star.y + FOG_EXTENT) * scale;
    for (let py = Math.max(0, Math.floor(y - radius)); py <= Math.min(size - 1, Math.ceil(y + radius)); py++)
      for (
        let px = Math.max(0, Math.floor(x - radius));
        px <= Math.min(size - 1, Math.ceil(x + radius));
        px++
      ) {
        const distance = Math.hypot(px + 0.5 - x, py + 0.5 - y) / radius;
        if (distance >= 1) continue;
        const clear = Math.round(255 * Math.min(1, (1 - distance) / 0.4));
        const index = (py * size + px) * 4;
        pixels[index] = Math.max(pixels[index], clear);
      }
  }
  return pixels;
}

/** Static wisps: no continuous animation loop, polling, randomness or saved state. */
export const GALAXY_DUST = Array.from({ length: 22 }, (_, i) => {
  const angle = i * 2.399963,
    radius = 350 + ((i * 379) % 1900);
  return {
    x: Math.cos(angle) * radius,
    y: Math.sin(angle) * radius,
    rx: 360 + ((i * 53) % 260),
    ry: 110 + ((i * 29) % 100),
    angle: (i * 47) % 180,
  };
});
