'use client';
import { Html } from '@react-three/drei';
import { GALAXY } from '@/lib/colonialGalaxyMap';
import type { Exploration } from '@/lib/colonialExploration';
import { shipYaw } from '@/lib/colonialFleetPresentation';
import FleetShipModel from './FleetShipModel';
export default function GalaxyScouts({ exploration }: { exploration?: Exploration }) {
  return (
    <group name="research-ships">
      {exploration?.ships
        .filter((s) => s.mode !== 'building')
        .map((s) => {
          const star = GALAXY[s.location],
            prev = s.previous === undefined ? undefined : GALAXY[s.previous];
          const yaw = prev ? shipYaw(star.x - prev.x, star.y - prev.y) : 0;
          return (
            <group key={s.id} position={[star.x / 14, star.height + 0.6, star.y / 14]}>
              <group rotation={[0, yaw, 0]} scale={1.1}>
                <FleetShipModel kind="frigate" color="#83f4ba" unlit />
                <mesh position={[0, 0.45, 0]} rotation={[Math.PI / 2, 0, 0]} renderOrder={6}>
                  <torusGeometry args={[0.38, 0.04, 5, 16]} />
                  <meshBasicMaterial color="#83f4ba" transparent depthWrite={false} depthTest={false} />
                </mesh>
              </group>
              <Html
                center
                position={[0, 1.2, 0]}
                style={{ pointerEvents: 'none', whiteSpace: 'nowrap', color: '#83f4ba', fontSize: 11 }}
                zIndexRange={[3, 0]}
              >
                <span data-map-scout={s.id}>
                  ⌕ Исследователь №{s.id}
                  {s.mode === 'repair' ? ' · ремонт' : ''}
                </span>
              </Html>
            </group>
          );
        })}
    </group>
  );
}
