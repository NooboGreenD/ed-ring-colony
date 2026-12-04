'use client';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Html } from '@react-three/drei';
import { BoxGeometry, Color, InstancedMesh, Object3D } from 'three';
import { POLITICAL_BRANCHES, POLITICAL_NODES } from '@/lib/colonialPoliticsCatalog';
import { PARLIAMENT, parliamentSection, parliamentSeat } from '@/lib/colonialParliamentLayout';
import styles from './Politics.module.css';

// Scenery never captures a badge click or hover, including through transparent surfaces.
const ignorePointer = () => {};
export default function ParliamentChamber({
  visibleIds,
  selected,
}: {
  visibleIds: string[];
  selected: string;
}) {
  const seats = useRef<InstancedMesh>(null);
  const visible = useMemo(() => new Set(visibleIds), [visibleIds]);
  const visibleBranches = POLITICAL_BRANCHES.filter((b) =>
    POLITICAL_NODES.some((n) => n.branch === b.id && visible.has(n.id)),
  );
  const selectedBranch = POLITICAL_NODES.find((n) => n.id === selected)?.branch;
  const box = useMemo(() => new BoxGeometry(1, 1, 1), []);
  useLayoutEffect(() => () => box.dispose(), [box]);
  useLayoutEffect(() => {
    if (!seats.current) return;
    const transform = new Object3D();
    POLITICAL_NODES.forEach((node, i) => {
      const branch = POLITICAL_BRANCHES.findIndex((b) => b.id === node.branch);
      const seat = parliamentSeat(branch, node.program, node.tier);
      // Desk and backrest, facing the speaker's podium at the centre of the hemicycle.
      for (let part = 0; part < 2; part++) {
        const radius = seat.radius + (part ? 0.95 : -0.85);
        transform.position.set(
          Math.sin(seat.angle) * radius,
          seat.floor + (part ? 1.05 : 0.9),
          -Math.cos(seat.angle) * radius,
        );
        transform.rotation.set(0, -seat.angle, 0);
        transform.scale.set(1.65, part ? 1.25 : 0.28, part ? 0.35 : 1.05);
        transform.updateMatrix();
        seats.current!.setMatrixAt(i * 2 + part, transform.matrix);
        seats.current!.setColorAt(
          i * 2 + part,
          new Color(POLITICAL_BRANCHES[branch].color).multiplyScalar(
            visible.has(node.id) ? (part ? 0.4 : 0.55) : 0.12,
          ),
        );
      }
    });
    seats.current.instanceMatrix.needsUpdate = true;
    if (seats.current.instanceColor) seats.current.instanceColor.needsUpdate = true;
  }, [visible]);
  return (
    <group name="parliament-chamber">
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, PARLIAMENT.floor - 0.12, 0]}
        raycast={ignorePointer}
      >
        <circleGeometry args={[85, 96]} />
        <meshBasicMaterial color="#111d29" />
      </mesh>
      {POLITICAL_BRANCHES.map((branch, index) => {
        const section = parliamentSection(index);
        const active = POLITICAL_NODES.some((n) => n.branch === branch.id && visible.has(n.id));
        return (
          <group key={branch.id} name={`parliament-section-${branch.id}`}>
            {Array.from({ length: 5 }, (_, row) => {
              const inner = PARLIAMENT.innerRadius + row * PARLIAMENT.rowDepth;
              const y = PARLIAMENT.floor + row * PARLIAMENT.rowRise;
              return (
                <group key={row}>
                  <mesh
                    rotation={[-Math.PI / 2, 0, 0]}
                    position={[0, y, 0]}
                    raycast={ignorePointer}
                  >
                    <ringGeometry
                      args={[
                        inner,
                        inner + PARLIAMENT.rowDepth - 0.2,
                        32,
                        1,
                        Math.PI / 2 - section.end,
                        section.end - section.start,
                      ]}
                    />
                    <meshBasicMaterial color={active ? '#293440' : '#19232e'} />
                  </mesh>
                  <mesh
                    rotation={[-Math.PI / 2, 0, 0]}
                    position={[0, y + 0.035, 0]}
                    raycast={ignorePointer}
                  >
                    <ringGeometry
                      args={[
                        inner,
                        inner + 0.17,
                        32,
                        1,
                        Math.PI / 2 - section.end,
                        section.end - section.start,
                      ]}
                    />
                    <meshBasicMaterial
                      color={branch.color}
                      transparent
                      opacity={active ? 0.65 : 0.1}
                      depthWrite={false}
                    />
                  </mesh>
                  <mesh position={[0, y - PARLIAMENT.rowRise / 2, 0]} raycast={ignorePointer}>
                    <cylinderGeometry
                      args={[
                        inner,
                        inner,
                        PARLIAMENT.rowRise,
                        32,
                        1,
                        true,
                        Math.PI - section.end,
                        section.end - section.start,
                      ]}
                    />
                    <meshBasicMaterial color="#1a2531" side={2} />
                  </mesh>
                </group>
              );
            })}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 3.4, 0]} raycast={ignorePointer}>
              <ringGeometry
                args={[78.5, 80, 32, 1, Math.PI / 2 - section.end, section.end - section.start]}
              />
              <meshBasicMaterial
                color={branch.color}
                transparent
                opacity={active ? 0.55 : 0.08}
                depthWrite={false}
              />
            </mesh>
            {active && (
              <Html
                position={[Math.sin(section.center) * 85, 7, -Math.cos(section.center) * 85]}
                center
                style={{ pointerEvents: 'none' }}
              >
                <div
                  className={styles.chamberSection}
                  data-parliament-section={branch.id}
                  data-selected={selectedBranch === branch.id}
                  data-expanded={selectedBranch === branch.id || visibleBranches.length === 1}
                  style={{ color: branch.color }}
                >
                  <span>{String(index + 1).padStart(2, '0')}</span>
                  <b>{branch.name}</b>
                </div>
              </Html>
            )}
          </group>
        );
      })}
      <instancedMesh
        ref={seats}
        args={[box, undefined, POLITICAL_NODES.length * 2]}
        raycast={ignorePointer}
      >
        <meshBasicMaterial />
      </instancedMesh>
      <mesh position={[0, PARLIAMENT.floor + 0.45, -8]} raycast={ignorePointer}>
        <cylinderGeometry args={[17, 18, 0.9, 64]} />
        <meshBasicMaterial color="#37404a" />
      </mesh>
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, PARLIAMENT.floor + 0.92, -8]}
        raycast={ignorePointer}
      >
        <ringGeometry args={[16.2, 16.5, 64]} />
        <meshBasicMaterial color="#b49a68" />
      </mesh>
      <mesh position={[0, PARLIAMENT.floor + 2.1, -8]} raycast={ignorePointer}>
        <boxGeometry args={[6, 2.4, 3]} />
        <meshBasicMaterial color="#9b845e" />
      </mesh>
      <Html position={[0, 1, 8]} center style={{ pointerEvents: 'none' }}>
        <div className={styles.chamberPodium}>
          ПРЕЗИДИУМ<small>СОВЕТ ДЕРЖАВЫ</small>
        </div>
      </Html>
    </group>
  );
}
