'use client';
import { Component, useEffect, useState, type ReactNode } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Line, Stars } from '@react-three/drei';
import { type Ship } from '@/lib/colonialFleet';
import type { ShipManifest } from '@/lib/colonialFleetOrders';
import type { BattleFrame } from '@/lib/colonialTacticalBattle';
import styles from './Navy.module.css';

/** Shared low-poly ship silhouettes, not a point-cloud battle. Each model is a representative wing. */
export function ShipModel({ kind, color }: { kind: Ship; color: string }) {
  const tier = ['frigate', 'cruiser', 'carrier', 'titan'].indexOf(kind),
    width = 0.28 + tier * 0.14,
    length = 0.8 + tier * 0.35;
  return (
    <group rotation={[Math.PI / 2, 0, 0]}>
      <mesh>
        <coneGeometry args={[width, length, 4]} />
        <meshStandardMaterial color={color} metalness={0.65} roughness={0.4} />
      </mesh>
      <mesh position={[0, -length * 0.33, 0]}>
        <boxGeometry args={[width * 2.5, length * 0.35, width * 0.65]} />
        <meshStandardMaterial color="#4c6172" metalness={0.7} roughness={0.4} />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side} position={[side * width * 0.9, -length * 0.3, 0]}>
          <mesh>
            <cylinderGeometry args={[width * 0.22, width * 0.3, length * 0.5, 6]} />
            <meshStandardMaterial color="#b2bdc6" />
          </mesh>
          <mesh position={[0, -length * 0.3, 0]}>
            <sphereGeometry args={[width * 0.22, 8, 6]} />
            <meshBasicMaterial color={color} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
class Safety extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
function BattleCamera() {
  const { camera, size, invalidate } = useThree();
  useEffect(() => {
    const fit = Math.max(1, 1.65 / (size.width / size.height));
    camera.position.set(1, 11 * fit, 15 * fit);
    camera.lookAt(0, 0, 0);
    invalidate();
  }, [camera, size.width, size.height, invalidate]);
  return null;
}
function wings(ships: ShipManifest, side: number) {
  return (Object.entries(ships) as [Ship, number][]).flatMap(([kind, count], row) =>
    Array.from({ length: Math.min(6, count) }, (_, col) => ({
      kind,
      x: side * (4 + row * 2.1),
      y: (col % 2) * 0.8,
      z: (col - (Math.min(6, count) - 1) / 2) * 2.2,
    })),
  );
}
export default function FleetBattleScene({
  attacker,
  defender,
  frame,
}: {
  attacker: ShipManifest;
  defender: ShipManifest;
  frame?: BattleFrame;
}) {
  const [webgl, setWebgl] = useState(false),
    [lost, setLost] = useState(false);
  useEffect(() => {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      setWebgl(!!gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      setWebgl(false);
    }
  }, []);
  const fallback = (
    <svg viewBox="0 0 760 330" role="img" aria-label="Тактическая схема боя без WebGL">
      <defs>
        <radialGradient id="battle-glow">
          <stop stopColor="#284357" />
          <stop offset="1" stopColor="#07111b" />
        </radialGradient>
      </defs>
      <rect width="760" height="330" fill="url(#battle-glow)" />
      {[
        [-1, attacker],
        [1, defender],
      ].map(([side, ships]) =>
        wings(ships as ShipManifest, side as number).map((wing, i) => (
          <path
            key={`${side}-${i}`}
            d="M0 -12L9 10L0 5L-9 10Z"
            transform={`translate(${380 + wing.x * 22} ${165 + wing.z * 12}) rotate(${side === -1 ? 90 : -90})`}
            fill={side === -1 ? '#7ac8ec' : '#e78e78'}
          />
        )),
      )}
      <text x="380" y="310" textAnchor="middle" fill="#a5bdcd">
        Резервная схема · те же раунды и потери
      </text>
    </svg>
  );
  return (
    <div className={styles.battleStage} data-battle-round={frame?.round ?? 0}>
      {webgl && !lost ? (
        <Safety fallback={fallback}>
          <Canvas
            aria-label="Трёхмерный тактический бой флотов"
            camera={{ position: [1, 11, 15], fov: 48 }}
            frameloop="demand"
            dpr={[1, 1.5]}
            onCreated={({ gl }) => {
              gl.setClearColor('#07111b');
              gl.domElement.addEventListener('webglcontextlost', () => setLost(true), { once: true });
            }}
          >
            <BattleCamera />
            <ambientLight intensity={1.3} />
            <directionalLight position={[8, 15, 5]} intensity={2} />
            <pointLight position={[-10, 4, 0]} color="#70c8ef" intensity={25} />
            <Stars radius={100} depth={20} count={700} factor={2} fade />
            <gridHelper args={[42, 21, '#284c65', '#142a3b']} position={[0, -1, 0]} />
            {[
              [-1, attacker],
              [1, defender],
            ].map(([side, ships]) =>
              wings(ships as ShipManifest, side as number).map((wing, i) => (
                <group
                  key={`${side}-${wing.kind}-${i}`}
                  position={[
                    wing.x,
                    wing.y +
                      (frame && (side === -1 ? frame.aTactic : frame.dTactic) === 'evasive'
                        ? Math.sin(i * 2) * 1.5
                        : 0),
                    wing.z +
                      (frame && (side === -1 ? frame.aTactic : frame.dTactic) === 'flank'
                        ? i % 2
                          ? -2
                          : 2
                        : 0),
                  ]}
                  rotation={[0, side === -1 ? -Math.PI / 2 : Math.PI / 2, 0]}
                >
                  <ShipModel kind={wing.kind} color={side === -1 ? '#74c2e7' : '#e78f78'} />
                </group>
              )),
            )}
            {frame && (
              <>
                <Line
                  points={[
                    [-3, 0, -2],
                    [3, 0.3, 1],
                  ]}
                  color="#81d9ff"
                  lineWidth={2}
                />
                <Line
                  points={[
                    [3, 0.3, -1],
                    [-3, 0, 2],
                  ]}
                  color="#f3a085"
                  lineWidth={2}
                />
              </>
            )}
            <OrbitControls
              enableDamping={false}
              minDistance={12}
              maxDistance={65}
              maxPolarAngle={Math.PI * 0.48}
            />
          </Canvas>
        </Safety>
      ) : (
        fallback
      )}
    </div>
  );
}
