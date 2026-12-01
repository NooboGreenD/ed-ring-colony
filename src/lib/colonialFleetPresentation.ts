import type { Ship } from './colonialFleet.ts';
import type { ShipManifest } from './colonialFleetOrders.ts';
import type { Tactic } from './colonialTacticalBattle.ts';

/** Every ship mesh has its nose along local +Z, engines along -Z. */
export const SHIP_FORWARD = [0, 0, 1] as const;
export const BATTLE_ROUND_MS = 2800;
export const SHIP_CLASSES: Ship[] = ['frigate', 'cruiser', 'carrier', 'titan'];
export type Point3 = [number, number, number];
export type BattleWing = {
  id: string;
  kind: Ship;
  row: number;
  slot: number;
  side: -1 | 1;
  destroyed: boolean;
};
export type AnimationPhase = 'maneuver' | 'fire' | 'impact' | 'complete';
export function battlePhase(progress: number): AnimationPhase {
  return progress < 0.22 ? 'maneuver' : progress < 0.66 ? 'fire' : progress < 0.92 ? 'impact' : 'complete';
}
export function shipDimensions(kind: Ship) {
  const tier = SHIP_CLASSES.indexOf(kind);
  return { width: 0.28 + tier * 0.14, length: 0.8 + tier * 0.35, tier };
}
/** atan2(dx,dz), NOT atan2(dz,dx): models point along +Z rather than +X. */
export const shipYaw = (dx: number, dz: number) => Math.atan2(dx, dz);
export const svgShipBearing = (dx: number, dy: number) => (Math.atan2(dy, dx) * 180) / Math.PI + 90;
export function battleWings(before: ShipManifest, after: ShipManifest, side: -1 | 1): BattleWing[] {
  return SHIP_CLASSES.flatMap((kind, row) =>
    Array.from({ length: Math.min(6, before[kind]) }, (_, slot) => ({
      id: `${side}:${kind}:${slot}`,
      kind,
      row,
      slot,
      side,
      destroyed: slot >= Math.min(6, after[kind]),
    })),
  );
}
const clamp = (v: number) => Math.max(0, Math.min(1, v));
export function battleWingPose(
  wing: BattleWing,
  round: number,
  tactic: Tactic | undefined,
  progress: number,
  motion = true,
) {
  const p = clamp(progress),
    envelope = motion && round ? Math.sin(p * Math.PI) : 0;
  const lane = [0, 1, -1, 2, -2, 3][wing.slot] * 1.65;
  const position: Point3 = [
    wing.side * (4 + wing.row * 1.8 - Math.min(0.8, Math.max(0, round - 1 + p) * 0.12) - envelope * 0.8),
    (wing.slot % 2) * 0.65 +
      (tactic === 'evasive' ? envelope * Math.sin(p * Math.PI * 2 + wing.slot) * 1.1 : envelope * 0.1),
    lane + (tactic === 'flank' ? envelope * (wing.slot % 2 ? 1.7 : -1.7) : 0),
  ];
  return {
    position,
    yaw: shipYaw(-wing.side, 0) + (tactic === 'flank' ? envelope * (wing.slot % 2 ? 0.15 : -0.15) : 0),
    bank: tactic === 'evasive' ? envelope * Math.sin(p * Math.PI * 2 + wing.slot) * 0.18 : 0,
    scale: wing.destroyed ? 1 - clamp((p - (0.67 + wing.slot * 0.025)) / 0.18) : 1,
  };
}
/** Per-wing stagger, flight and explosion windows, bounded to this authoritative round. */
export function battleShot(progress: number, slot: number, row: number) {
  const launch = 0.22 + ((slot * 0.027 + row * 0.037) % 0.16),
    arrival = launch + 0.29;
  return {
    flight: clamp((progress - launch) / (arrival - launch)),
    visible: progress >= launch && progress < arrival,
    impact: progress >= arrival && progress < arrival + 0.18,
    impactProgress: clamp((progress - arrival) / 0.18),
  };
}
