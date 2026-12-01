'use client';
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, Line } from '@react-three/drei';
import type { Group } from 'three';
import { GALAXY } from '@/lib/colonialGalaxyMap';
import { fleetMapPose } from '@/lib/colonialFleetManeuvers';
import { SHIP_CLASSES } from '@/lib/colonialFleetPresentation';
import type { Fleet } from '@/lib/colonialFleet';
import FleetShipModel from './FleetShipModel';
function Flotilla({ fleet, now }: { fleet: Fleet; now: number }) {
  const group = useRef<Group>(null),
    anchor = useRef({ now, at: 0 }),
    reduced = useRef(false);
  const { invalidate } = useThree();
  useEffect(() => {
    anchor.current = { now, at: performance.now() };
    invalidate();
  }, [now, fleet, invalidate]);
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      reduced.current = media.matches;
      invalidate();
    };
    update();
    const visible = () => {
      if (!document.hidden) invalidate();
    };
    media.addEventListener('change', update);
    document.addEventListener('visibilitychange', visible);
    return () => {
      media.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [invalidate]);
  useFrame(() => {
    if (!group.current) return;
    const at =
      anchor.current.now + (reduced.current ? 0 : Math.max(0, performance.now() - anchor.current.at));
    const pose = fleetMapPose(fleet, at);
    if (!pose) return;
    group.current.position.set(pose.x / 14, pose.height + 0.35, pose.y / 14);
    group.current.rotation.y = pose.yaw;
    if (pose.moving && !reduced.current && !document.hidden) invalidate();
  });
  const ships = fleet.voyage?.ships ?? fleet.detachment ?? fleet.plan?.ships ?? fleet.ships;
  const count = Object.values(ships).reduce((a, b) => a + b, 0),
    lead = [...SHIP_CLASSES].reverse().find((kind) => ships[kind] > 0) ?? 'frigate';
  return (
    <group ref={group} name="directional-flotilla-model" scale={1.35} renderOrder={5}>
      <FleetShipModel kind={lead} color="#a4ddf2" unlit />
      {Array.from({ length: Math.min(2, Math.max(0, count - 1)) }, (_, i) => (
        <group key={i} position={[i ? -0.85 : 0.85, -0.05, -1.2]} scale={0.7}>
          <FleetShipModel kind="frigate" color="#69b8d8" unlit />
        </group>
      ))}
    </group>
  );
}
export default function GalaxyFleetRoute({ fleet, now }: { fleet: Fleet; now: number }) {
  const pose = fleetMapPose(fleet, now);
  const manifest = fleet.voyage?.ships ?? fleet.detachment ?? fleet.plan?.ships ?? fleet.ships;
  if (!pose || !Object.values(manifest).some(Boolean)) return null;
  return (
    <group name="player-flotilla-route">
      {fleet.voyage && (
        <Line
          points={fleet.voyage.route.map((id) => [
            GALAXY[id].x / 14,
            GALAXY[id].height + 0.35,
            GALAXY[id].y / 14,
          ])}
          color="#6fcff4"
          lineWidth={2}
          dashed
          dashSize={0.6}
          gapSize={0.3}
          raycast={() => null}
        />
      )}
      <Flotilla fleet={fleet} now={now} />
      <Html
        center
        position={[pose.x / 14, pose.height + 2, pose.y / 14]}
        style={{ pointerEvents: 'none', whiteSpace: 'nowrap', color: '#90d6f2', fontSize: 11 }}
        zIndexRange={[2, 0]}
      >
        <span data-fleet-bearing={pose.bearing.toFixed(2)}>⋀ Флотилия{pose.moving ? ' · в пути' : ''}</span>
      </Html>
    </group>
  );
}
