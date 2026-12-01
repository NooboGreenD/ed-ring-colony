'use client';
import { memo } from 'react';
import type { Ship } from '@/lib/colonialFleet';
import { shipDimensions } from '@/lib/colonialFleetPresentation';
const noPick = () => null;
/** Shared battle/map silhouette. Nose is +Z; bright exhaust and nozzles are at -Z. */
function FleetShipModel({ kind, color, unlit = false }: { kind: Ship; color: string; unlit?: boolean }) {
  const { width: w, length: l, tier } = shipDimensions(kind);
  const material = (paint: string) =>
    unlit ? (
      <meshBasicMaterial color={paint} toneMapped={false} transparent depthWrite={false} depthTest={false} />
    ) : (
      <meshStandardMaterial color={paint} metalness={0.65} roughness={0.42} />
    );
  return (
    <group name={`fleet-ship-${kind}`}>
      <mesh
        position={[0, 0, l * 0.2]}
        rotation={[Math.PI / 2, 0, 0]}
        renderOrder={unlit ? 5 : 0}
        raycast={noPick}
      >
        <coneGeometry args={[w, l * 0.95, 4]} />
        {material(color)}
      </mesh>
      <mesh position={[0, 0, -l * 0.22]} renderOrder={unlit ? 5 : 0} raycast={noPick}>
        <boxGeometry args={[w * 1.3, w * 0.62, l * 0.65]} />
        {material('#526878')}
      </mesh>
      <mesh position={[0, w * 0.4, l * 0.05]} renderOrder={unlit ? 5 : 0} raycast={noPick}>
        <boxGeometry args={[w * 0.58, w * 0.3, l * 0.3]} />
        <meshBasicMaterial
          color="#d9f5ff"
          toneMapped={false}
          transparent={unlit}
          depthWrite={!unlit}
          depthTest={!unlit}
        />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * w * 0.95, 0, -l * 0.2]}>
          <mesh rotation={[0, side * 0.32, 0]} renderOrder={unlit ? 5 : 0} raycast={noPick}>
            <boxGeometry args={[w * 1.25, w * 0.18, l * 0.32]} />
            {material(color)}
          </mesh>
          <mesh
            position={[side * w * 0.25, 0, -l * 0.08]}
            rotation={[Math.PI / 2, 0, 0]}
            renderOrder={unlit ? 5 : 0}
            raycast={noPick}
          >
            <cylinderGeometry args={[w * 0.2, w * 0.28, l * 0.48, 6]} />
            {material('#9baab7')}
          </mesh>
          <mesh position={[side * w * 0.25, 0, -l * 0.35]} renderOrder={unlit ? 5 : 0} raycast={noPick}>
            <sphereGeometry args={[w * 0.18, 8, 6]} />
            <meshBasicMaterial
              color="#88dfff"
              toneMapped={false}
              transparent={unlit}
              depthWrite={!unlit}
              depthTest={!unlit}
            />
          </mesh>
          <mesh
            position={[side * w * 0.25, 0, -l * 0.55]}
            scale={[w * 0.15, w * 0.15, l * 0.25]}
            renderOrder={unlit ? 5 : 0}
            raycast={noPick}
          >
            <sphereGeometry args={[1, 8, 6]} />
            <meshBasicMaterial
              color="#4bbcf8"
              transparent
              opacity={0.35}
              depthWrite={false}
              depthTest={!unlit}
              toneMapped={false}
            />
          </mesh>
          {tier > 0 && (
            <mesh
              position={[0, w * 0.4, l * 0.22]}
              rotation={[Math.PI / 2, 0, 0]}
              renderOrder={unlit ? 5 : 0}
              raycast={noPick}
            >
              <cylinderGeometry args={[w * 0.065, w * 0.065, l * 0.45, 5]} />
              {material('#c1d3de')}
            </mesh>
          )}
        </group>
      ))}
      {tier >= 2 && (
        <mesh position={[0, w * 0.45, -l * 0.25]} renderOrder={unlit ? 5 : 0} raycast={noPick}>
          <boxGeometry args={[w * 0.75, w * 0.5, l * 0.3]} />
          {material('#c0a77d')}
        </mesh>
      )}
    </group>
  );
}
export default memo(FleetShipModel);
