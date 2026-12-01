'use client';
import { Html, Line } from '@react-three/drei';
import { GALAXY } from '@/lib/colonialGalaxyMap';
import { fleetMapPosition } from '@/lib/colonialFleetManeuvers';
import type { Fleet } from '@/lib/colonialFleet';
export default function GalaxyFleetRoute({ fleet, now }: { fleet: Fleet; now: number }) {
  const position = fleetMapPosition(fleet, now);
  if (!position) return null;
  return (
    <group name="player-flotilla-route">
      {fleet.voyage && (
        <Line
          points={fleet.voyage.route.map((id) => [GALAXY[id].x / 14, 2.8, GALAXY[id].y / 14])}
          color="#6fcff4"
          lineWidth={2}
          dashed
          dashSize={0.6}
          gapSize={0.3}
          raycast={() => null}
        />
      )}
      <group position={[position.x / 14, 3, position.y / 14]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
          <coneGeometry args={[0.6, 1.8, 4]} />
          <meshBasicMaterial color="#8bdbf7" depthTest={false} />
        </mesh>
        <Html
          center
          position={[0, 1.5, 0]}
          style={{ pointerEvents: 'none', whiteSpace: 'nowrap', color: '#90d6f2', fontSize: 11 }}
          zIndexRange={[2, 0]}
        >
          ⋀ Флотилия{fleet.voyage && fleet.voyage.arrivesAt > now ? ' · в пути' : ''}
        </Html>
      </group>
    </group>
  );
}
