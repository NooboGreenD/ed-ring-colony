'use client';
import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { Html } from '@react-three/drei';
import { eliteToThreeCentered } from '@/lib/ed3dCanon';
import type { VisitedSystem } from '@/lib/visitedSystems';
/** A single draw call for the complete personal catalogue, not one DOM node per star. */
export function VisitedSystemsPoints({
  positions,
  selected,
}: {
  positions: Float32Array;
  selected: VisitedSystem | null;
}) {
  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    return g;
  }, [positions]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const position = selected ? eliteToThreeCentered(selected) : null;
  return (
    <group>
      <points geometry={geometry} raycast={() => null} renderOrder={13}>
        <pointsMaterial
          color="#68e8ce"
          size={5}
          sizeAttenuation={false}
          depthTest={false}
          transparent
          opacity={0.9}
        />
      </points>
      {selected && position && (
        <Html position={position} center style={{ pointerEvents: 'none' }}>
          <span
            data-visited-marker={selected.key}
            style={{
              display: 'block',
              whiteSpace: 'nowrap',
              color: '#68e8ce',
              background: '#10221fed',
              padding: '4px 7px',
              transform: 'translateY(-24px)',
            }}
          >
            {selected.name}
          </span>
        </Html>
      )}
    </group>
  );
}
