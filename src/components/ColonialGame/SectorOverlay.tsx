'use client';
import { useMemo } from 'react';
import { REGION_SIZE, type RegionControl } from '@/lib/colonialSectors';
import { FACTION_COLORS } from './galaxyPalette';
/** One line batch for the spatial partition; a plane only for completely controlled regions. */
export default function SectorOverlay({ regions }: { regions: RegionControl[] }) {
  const positions = useMemo(
    () =>
      new Float32Array(
        regions.flatMap((s) => {
          const x = s.x / 14,
            z = s.y / 14,
            d = REGION_SIZE / 14,
            y = -3.4;
          return [
            x,
            y,
            z,
            x + d,
            y,
            z,
            x + d,
            y,
            z,
            x + d,
            y,
            z + d,
            x + d,
            y,
            z + d,
            x,
            y,
            z + d,
            x,
            y,
            z + d,
            x,
            y,
            z,
          ];
        }),
      ),
    [regions],
  );
  return (
    <group>
      <lineSegments>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#7291a2" transparent opacity={0.15} depthWrite={false} />
      </lineSegments>
      {regions
        .filter((s) => s.owner !== null)
        .map((s) => (
          <mesh
            key={s.id}
            position={[(s.x + REGION_SIZE / 2) / 14, -3.5, (s.y + REGION_SIZE / 2) / 14]}
            rotation={[-Math.PI / 2, 0, 0]}
          >
            <planeGeometry args={[REGION_SIZE / 14, REGION_SIZE / 14]} />
            <meshBasicMaterial
              color={FACTION_COLORS[Number(s.owner)]}
              transparent
              opacity={0.13}
              depthWrite={false}
            />
          </mesh>
        ))}
    </group>
  );
}
