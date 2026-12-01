import { GALAXY } from './colonialGalaxyMap.ts';
import { FOG_EXTENT, GALAXY_DUST } from './colonialGalaxyVisibility.ts';

// Include both the navigable disk and the existing background's ±6 core bulge.
export const GALAXY_HALF_HEIGHT = GALAXY.reduce((height, star) => Math.max(height, Math.abs(star.height)), 6);
export const FOG_HALF_HEIGHT = Math.ceil(GALAXY_HALF_HEIGHT) + 6;
export const FOG_HALF_SIZE = [FOG_EXTENT / 14, FOG_HALF_HEIGHT, FOG_EXTENT / 14] as const;
export const FOG_STEPS = 32;
export const DUST_STEPS = 16;
export const DUST_VOLUMES = GALAXY_DUST.map((cloud, i) => ({
  center: [cloud.x / 14, Math.sin(i * 0.73) * 2, cloud.y / 14] as [number, number, number],
  halfSize: [cloud.rx / 10, 4.5 + (i % 5) * 1.1, cloud.ry / 8] as [number, number, number],
  angle: (cloud.angle * Math.PI) / 180,
  seed: i * 0.137,
}));

/** A shared radial RGBA sprite, including a fully transparent border (no square point footprint). */
export function galaxyStarSprite(size = 64): Uint8Array {
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const radius = Math.hypot(((x + 0.5) / size) * 2 - 1, ((y + 0.5) / size) * 2 - 1);
      const core = Math.exp(-radius * radius * 13);
      const halo = 0.24 * Math.exp(-radius * radius * 3.5);
      const edge = Math.max(0, Math.min(1, (1 - radius) / 0.2));
      const index = (y * size + x) * 4;
      pixels[index] = pixels[index + 1] = pixels[index + 2] = 255;
      pixels[index + 3] = Math.round(Math.min(1, core + halo) * edge * 255);
    }
  return pixels;
}

export const NOISE_SIZE = 32;
export const NOISE_TILE = NOISE_SIZE + 2;
export const NOISE_WIDTH = NOISE_TILE * 8;
export const NOISE_HEIGHT = NOISE_TILE * 4;
/** Seeded 3D value field packed into a 2D atlas. Wrapped gutters prevent slice-edge seams.
 * Two hardware-linear texture lookups interpolate all three axes in the volume shader.
 */
export function galaxyVolumeNoise(): Uint8Array {
  const field = new Uint8Array(NOISE_SIZE ** 3);
  let state = 0x71e4a921;
  for (let i = 0; i < field.length; i++) {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    field[i] = state >>> 24;
  }
  const pixels = new Uint8Array(NOISE_WIDTH * NOISE_HEIGHT * 4);
  for (let z = 0; z < NOISE_SIZE; z++)
    for (let y = 0; y < NOISE_TILE; y++)
      for (let x = 0; x < NOISE_TILE; x++) {
        const fx = (x + NOISE_SIZE - 1) % NOISE_SIZE,
          fy = (y + NOISE_SIZE - 1) % NOISE_SIZE;
        const value = field[(z * NOISE_SIZE + fy) * NOISE_SIZE + fx];
        const index = ((Math.floor(z / 8) * NOISE_TILE + y) * NOISE_WIDTH + (z % 8) * NOISE_TILE + x) * 4;
        pixels[index] = pixels[index + 1] = pixels[index + 2] = value;
        pixels[index + 3] = 255;
      }
  return pixels;
}

/** Same slab intersection used by the ray marcher; covers external and internal cameras. */
export function volumeRaySegment(
  origin: readonly number[],
  direction: readonly number[],
): [number, number] | null {
  let near = 0,
    far = Infinity;
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(direction[axis]) < 1e-8) {
      if (Math.abs(origin[axis]) > 1) return null;
      continue;
    }
    const a = (-1 - origin[axis]) / direction[axis],
      b = (1 - origin[axis]) / direction[axis];
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
  }
  return far > near && Number.isFinite(far) ? [near, far] : null;
}
