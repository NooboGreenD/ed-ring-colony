'use client';
import { useMemo } from 'react';
import { DoubleSide } from 'three';
import { REGION_RADIUS, regionVertices, type RegionControl } from '@/lib/colonialSectors';
import { FOG_HALF_HEIGHT } from '@/lib/colonialGalaxyVolume';
import { FACTION_COLORS } from './galaxyPalette';

/** Hexagonal prisms enclose the full disk; one line batch, no selectable walls. */
export default function SectorOverlay({ regions }: { regions: RegionControl[] }) {
  const positions = useMemo(
    () =>
      new Float32Array(
        regions.flatMap((region) => {
          const corners = regionVertices(region).map(([x, z]) => [x / 14, z / 14]);
          return corners.flatMap(([x, z], i) => {
            const [nx, nz] = corners[(i + 1) % 6],
              h = FOG_HALF_HEIGHT;
            return [x, -h, z, nx, -h, nz, x, h, z, nx, h, nz, x, -h, z, x, h, z];
          });
        }),
      ),
    [regions],
  );
  return (
    <group name="hexagonal-sector-prisms">
      <lineSegments raycast={() => null}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#7291a2" transparent opacity={0.16} depthWrite={false} />
      </lineSegments>
      {regions
        .filter((s) => s.owner !== null)
        .map((region) => (
          <mesh
            key={region.id}
            name="controlled-hex-sector"
            position={[region.x / 14, 0, region.y / 14]}
            raycast={() => null}
          >
            <cylinderGeometry
              args={[REGION_RADIUS / 14, REGION_RADIUS / 14, FOG_HALF_HEIGHT * 2, 6, 1, true]}
            />
            <meshBasicMaterial
              side={DoubleSide}
              color={FACTION_COLORS[Number(region.owner)]}
              transparent
              opacity={0.045}
              depthWrite={false}
            />
          </mesh>
        ))}
    </group>
  );
}
