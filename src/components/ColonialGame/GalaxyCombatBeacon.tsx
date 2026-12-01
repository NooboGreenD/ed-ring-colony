'use client';
import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import type { Group } from 'three';
import { GALAXY } from '@/lib/colonialGalaxyMap';
import FleetShipModel from './FleetShipModel';
/** Decorative live battlefield: no client-side damage or outcome calculation. */
export default function GalaxyCombatBeacon({ target }: { target: number }) {
  const ring = useRef<Group>(null),
    shots = useRef<Group>(null),
    teams = useRef<Group>(null),
    reduced = useRef(false),
    { invalidate } = useThree(),
    s = GALAXY[target];
  useEffect(() => {
    const media = matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      reduced.current = media.matches;
      invalidate();
    };
    const visible = () => {
      if (!document.hidden) invalidate();
    };
    update();
    media.addEventListener('change', update);
    document.addEventListener('visibilitychange', visible);
    return () => {
      media.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [invalidate]);
  useFrame(({ clock }) => {
    if (!ring.current || !shots.current || !teams.current || document.hidden) return;
    const t = clock.elapsedTime;
    ring.current.rotation.z = reduced.current ? 0 : t * 0.5;
    shots.current.visible = !reduced.current;
    shots.current.position.z = (((t * 1.5) % 1) - 0.5) * 4;
    teams.current.rotation.y = reduced.current ? 0 : Math.sin(t) * 0.06;
    if (!reduced.current) invalidate();
  });
  return (
    <group position={[s.x / 14, s.height + 1, s.y / 14]} name="active-galaxy-combat">
      <group ref={ring} rotation={[-Math.PI / 2, 0, 0]}>
        <mesh>
          <torusGeometry args={[2.7, 0.06, 8, 40]} />
          <meshBasicMaterial color="#ff926d" />
        </mesh>
      </group>
      <group ref={teams}>
        <group position={[-0.6, 0.2, -2]} scale={0.65}>
          <FleetShipModel kind="frigate" color="#87d8f0" unlit />
        </group>
        <group position={[0.6, 0.2, 2]} rotation={[0, Math.PI, 0]} scale={0.65}>
          <FleetShipModel kind="frigate" color="#f29b80" unlit />
        </group>
      </group>
      <group ref={shots}>
        <mesh position={[-0.6, 0.2, 0]}>
          <boxGeometry args={[0.05, 0.05, 0.8]} />
          <meshBasicMaterial color="#8deaff" toneMapped={false} />
        </mesh>
        <mesh position={[0.6, 0.2, 0]}>
          <boxGeometry args={[0.05, 0.05, 0.8]} />
          <meshBasicMaterial color="#ff9a70" toneMapped={false} />
        </mesh>
      </group>
      <Html
        center
        position={[0, 3, 0]}
        style={{ color: '#ffd2a3', pointerEvents: 'none', whiteSpace: 'nowrap' }}
      >
        ⚔ БОЙ
      </Html>
    </group>
  );
}
