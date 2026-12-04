/** Presentation-only chamber geometry. No learned state, pricing or game rules. */
export const PARLIAMENT = {
  sections: 12,
  sweep: Math.PI * 1.5,
  aisle: 0.055,
  innerRadius: 42,
  rowDepth: 7,
  rowRise: 1.25,
  floor: -3,
  overview: [0, 112, 128] as [number, number, number],
};
export function parliamentSection(index: number) {
  const width = PARLIAMENT.sweep / PARLIAMENT.sections;
  const center = -PARLIAMENT.sweep / 2 + (index + 0.5) * width;
  return {
    center,
    start: center - width / 2 + PARLIAMENT.aisle / 2,
    end: center + width / 2 - PARLIAMENT.aisle / 2,
  };
}
export function parliamentSeat(section: number, program: number, tier: number) {
  const { center, start, end } = parliamentSection(section);
  const angle = center + ((program - 3) / 7) * (end - start);
  const radius = PARLIAMENT.innerRadius + (tier - 0.5) * PARLIAMENT.rowDepth;
  const floor = PARLIAMENT.floor + (tier - 1) * PARLIAMENT.rowRise;
  return { angle, radius, floor, x: Math.sin(angle) * radius, z: -Math.cos(angle) * radius };
}
export function parliamentNodePosition(
  section: number,
  program: number,
  tier: number,
): [number, number, number] {
  const seat = parliamentSeat(section, program, tier);
  return [seat.x, seat.floor + 3.6 + program * 0.025, seat.z];
}
