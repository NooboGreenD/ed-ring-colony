'use client';
import { Component, useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars } from '@react-three/drei';
import { Group, Mesh, MeshBasicMaterial } from 'three';
import type { ShipManifest } from '@/lib/colonialFleetOrders';
import type { BattleFrame } from '@/lib/colonialTacticalBattle';
import {
  battleWings,
  battleWingPose,
  battleShot,
  shipDimensions,
  type BattleWing,
  type Point3,
} from '@/lib/colonialFleetPresentation';
import FleetShipModel from './FleetShipModel';
import type { PlaybackClock } from './useBattlePlayback';
import styles from './Navy.module.css';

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
type Clock = RefObject<PlaybackClock>;
function AnimatedWing({ wing, frame, clock }: { wing: BattleWing; frame?: BattleFrame; clock: Clock }) {
  const root = useRef<Group>(null),
    body = useRef<Group>(null),
    blast = useRef<Mesh>(null),
    hit = useRef<Mesh>(null);
  useFrame(() => {
    if (!root.current || !body.current || !blast.current || !hit.current) return;
    const p = clock.current.progress,
      tactic = wing.side === -1 ? frame?.aTactic : frame?.dTactic;
    const pose = battleWingPose(wing, frame?.round ?? 0, tactic, p, clock.current.motion);
    root.current.position.set(...pose.position);
    root.current.rotation.set(0, pose.yaw, pose.bank);
    body.current.scale.setScalar(pose.scale);
    body.current.visible = pose.scale > 0.001;
    const death = (p - (0.67 + wing.slot * 0.025)) / 0.18;
    blast.current.visible = !!frame && clock.current.motion && wing.destroyed && death > 0 && death < 1;
    blast.current.scale.setScalar(0.1 + Math.max(0, death) * 1.5);
    (blast.current.material as MeshBasicMaterial).opacity = Math.max(0, 1 - death) * 0.8;
    hit.current.visible = !!frame && clock.current.motion && p > 0.56 && p < 0.75 && !wing.destroyed;
    hit.current.scale.setScalar(0.6 + wing.row * 0.12);
  });
  return (
    <group ref={root} name={`battle-wing-${wing.id}`}>
      <group ref={body}>
        <FleetShipModel kind={wing.kind} color={wing.side === -1 ? '#74c2e7' : '#e78f78'} />
      </group>
      <mesh ref={blast} visible={false}>
        <sphereGeometry args={[1, 12, 8]} />
        <meshBasicMaterial color="#ffd097" transparent opacity={0.8} depthWrite={false} toneMapped={false} />
      </mesh>
      <mesh ref={hit} visible={false}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial
          color="#b8e7ff"
          wireframe
          transparent
          opacity={0.45}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  );
}
function Projectile({
  wing,
  target,
  frame,
  clock,
  station = false,
}: {
  wing: BattleWing;
  target?: BattleWing;
  frame: BattleFrame;
  clock: Clock;
  station?: boolean;
}) {
  const bolt = useRef<Mesh>(null),
    impact = useRef<Mesh>(null);
  useFrame(() => {
    if (!bolt.current || !impact.current) return;
    const p = clock.current.progress,
      shot = battleShot(p, wing.slot, wing.row);
    const own = battleWingPose(
      wing,
      frame.round,
      wing.side === -1 ? frame.aTactic : frame.dTactic,
      p,
      clock.current.motion,
    );
    const enemy = target
      ? battleWingPose(
          target,
          frame.round,
          target.side === -1 ? frame.aTactic : frame.dTactic,
          p,
          clock.current.motion,
        ).position
      : ([-wing.side * 10, 0.3, 0] as Point3);
    const length = shipDimensions(wing.kind).length * 0.68;
    const start: Point3 = station
      ? [10, 0.3, 0]
      : [
          own.position[0] + Math.sin(own.yaw) * length,
          own.position[1] + 0.1,
          own.position[2] + Math.cos(own.yaw) * length,
        ];
    bolt.current.visible = clock.current.motion && shot.visible;
    bolt.current.position.set(...(start.map((v, i) => v + (enemy[i] - v) * shot.flight) as Point3));
    bolt.current.lookAt(...enemy);
    impact.current.visible = clock.current.motion && shot.impact;
    impact.current.position.set(...enemy);
    impact.current.scale.setScalar(0.1 + shot.impactProgress * 0.8);
    (impact.current.material as MeshBasicMaterial).opacity = (1 - shot.impactProgress) * 0.65;
  });
  return (
    <>
      <mesh ref={bolt} visible={false} scale={[0.065, 0.065, 0.65]}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial color={wing.side === -1 ? '#98e8ff' : '#ffac82'} toneMapped={false} />
      </mesh>
      <mesh ref={impact} visible={false}>
        <sphereGeometry args={[1, 10, 6]} />
        <meshBasicMaterial color="#ffdaaa" transparent depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  );
}
function BattleWorld({
  a,
  d,
  frame,
  clock,
  revision,
}: {
  a: BattleWing[];
  d: BattleWing[];
  frame?: BattleFrame;
  clock: Clock;
  revision: string;
}) {
  const { invalidate } = useThree();
  useEffect(() => invalidate(), [invalidate, revision]);
  useFrame(() => {
    if (clock.current.running) invalidate();
  });
  return (
    <>
      {a.concat(d).map((wing) => (
        <AnimatedWing key={wing.id} wing={wing} frame={frame} clock={clock} />
      ))}
      {frame &&
        a.map(
          (wing, i) =>
            frame.attackDamage > 0 && (
              <Projectile
                key={`a-${wing.id}`}
                wing={wing}
                target={d.length ? d[i % d.length] : undefined}
                frame={frame}
                clock={clock}
              />
            ),
        )}
      {frame &&
        d.map(
          (wing, i) =>
            frame.defenseDamage > 0 && (
              <Projectile
                key={`d-${wing.id}`}
                wing={wing}
                target={a.length ? a[i % a.length] : undefined}
                frame={frame}
                clock={clock}
              />
            ),
        )}
      {frame && frame.station > 0 && (
        <group position={[10, 0, 0]}>
          <mesh>
            <icosahedronGeometry args={[0.75, 0]} />
            <meshStandardMaterial color="#9a7560" wireframe />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[1.2, 0.06, 6, 24]} />
            <meshBasicMaterial color="#d49470" />
          </mesh>
        </group>
      )}
      {frame && frame.station > 0 && frame.defenseDamage > 0 && a.length > 0 && (
        <Projectile
          station
          wing={{ id: 'station', kind: 'cruiser', side: 1, row: 0, slot: 0, destroyed: false }}
          target={a[0]}
          frame={frame}
          clock={clock}
        />
      )}
    </>
  );
}
export default function FleetBattleScene({
  attacker,
  defender,
  beforeAttacker = attacker,
  beforeDefender = defender,
  frame,
  clock,
  playing,
  phase,
  rate,
}: {
  attacker: ShipManifest;
  defender: ShipManifest;
  beforeAttacker?: ShipManifest;
  beforeDefender?: ShipManifest;
  frame?: BattleFrame;
  clock: Clock;
  playing: boolean;
  phase: string;
  rate: number;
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
  const a = useMemo(() => battleWings(beforeAttacker, attacker, -1), [beforeAttacker, attacker]);
  const d = useMemo(() => battleWings(beforeDefender, defender, 1), [beforeDefender, defender]);
  const fallback = (
    <svg viewBox="0 0 760 330" role="img" aria-label="Тактическая схема боя без WebGL">
      <rect width="760" height="330" fill="#091723" />
      {[...a, ...d]
        .filter((w) => !w.destroyed || (phase !== 'impact' && phase !== 'complete'))
        .map((wing) => {
          const pose = battleWingPose(wing, frame?.round ?? 0, undefined, 1, false);
          return (
            <g
              key={wing.id}
              transform={`translate(${380 + pose.position[0] * 22} ${165 + pose.position[2] * 12}) rotate(${wing.side === -1 ? 90 : -90})`}
            >
              <path
                d="M0 -15L6 -2L14 9L5 7L0 10L-5 7L-14 9L-6 -2Z"
                fill={wing.side === -1 ? '#7ac8ec' : '#e78e78'}
              />
              <path d="M-4 10L-4 16M4 10L4 16" stroke="#b1eaff" strokeWidth="2" />
            </g>
          );
        })}
      <text x="380" y="310" textAnchor="middle" fill="#a5bdcd">
        Резервная схема · те же раунды и потери
      </text>
    </svg>
  );
  return (
    <div
      className={styles.battleStage}
      data-battle-round={frame?.round ?? 0}
      data-battle-phase={phase}
      data-battle-playing={playing}
    >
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
            <gridHelper args={[42, 21, '#284c65', '#142a3b']} position={[0, -1.5, 0]} />
            <BattleWorld
              a={a}
              d={d}
              frame={frame}
              clock={clock}
              revision={`${frame?.round ?? 0}:${playing}:${phase}:${rate}:${clock.current.motion}`}
            />
            <OrbitControls
              enableDamping={false}
              minDistance={10}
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
