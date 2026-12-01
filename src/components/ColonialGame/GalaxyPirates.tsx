'use client';
import { GALAXY } from '@/lib/colonialGalaxyMap';
import type { PublicSector } from '@/lib/colonialGalaxy';
import FleetShipModel from './FleetShipModel';
/** Only visible NPC positions supplied by the map; models never intercept picking. */
export default function GalaxyPirates({ sectors, selected }: { sectors: PublicSector[]; selected: number }) {
  return (
    <group name="visible-pirate-fleets">
      {sectors
        .filter((s) => s.pirate)
        .sort(
          (a, b) =>
            Math.hypot(GALAXY[a.id].x - GALAXY[selected].x, GALAXY[a.id].y - GALAXY[selected].y) -
            Math.hypot(GALAXY[b.id].x - GALAXY[selected].x, GALAXY[b.id].y - GALAXY[selected].y),
        )
        .slice(0, 48)
        .map((s) => {
          const star = GALAXY[s.id];
          return (
            <group
              key={s.id}
              position={[star.x / 14, star.height + 0.5, star.y / 14]}
              rotation={[0, ((s.id % 8) * Math.PI) / 4, 0]}
              scale={1.05}
            >
              <FleetShipModel kind="cruiser" color="#ed5960" unlit />
              <group position={[0.7, 0, -0.8]} scale={0.65}>
                <FleetShipModel kind="frigate" color="#f29182" unlit />
              </group>
            </group>
          );
        })}
    </group>
  );
}
