'use client';
import BuildingIcon from './BuildingIcon';

import {
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  Component,
  type ReactNode,
} from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, Stars, Html } from '@react-three/drei';
import { Vector3, type Mesh } from 'three';
import { COLONY_ORBITS, colonyOrbitPosition } from '@/lib/colonialColonyOrbits';
import { layoutOrbitLabels } from '@/lib/colonialOrbitLabels';
import { SITES, BUILDINGS, productionReport, type GameState } from '@/lib/colonialGame';

class SceneBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onFailure();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
function Planet({ animate }: { animate: boolean }) {
  const mesh = useRef<Mesh>(null);
  useFrame((_, dt) => {
    if (animate && mesh.current) mesh.current.rotation.y += dt * 0.035;
  });
  return (
    <group>
      <mesh ref={mesh}>
        <sphereGeometry args={[2.2, 48, 32]} />
        <meshStandardMaterial color="#375b70" roughness={0.9} />
      </mesh>
      <mesh rotation={[0.3, 0, 0.2]}>
        <torusGeometry args={[2.35, 0.025, 8, 90]} />
        <meshBasicMaterial color="#8dceb8" />
      </mesh>
      <mesh>
        <sphereGeometry args={[2.27, 32, 24]} />
        <meshBasicMaterial color="#489ac0" transparent opacity={0.09} wireframe />
      </mesh>
    </group>
  );
}
function Sector({
  game,
  index,
  selected,
  onSelect,
  idle,
  label,
}: {
  label: { dx: number; dy: number; compact: boolean };
  idle: boolean;
  game: GameState;
  index: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const { orbit, angle: a, position } = colonyOrbitPosition(index);
  const completed = game.sites[index];
  const job = game.construction.find((q) => q.site === index);
  const b = completed ?? job?.building;
  const pending = !!job;
  const color = selected
    ? '#ffb36b'
    : pending
      ? '#c7ab67'
      : completed && game.enabled[index]
        ? idle
          ? '#b87e60'
          : orbit.color
        : '#536879';
  return (
    <group
      position={position}
      onClick={(event) => {
        event.stopPropagation();
        onSelect();
      }}
    >
      <mesh
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
        rotation={[0, -a, 0]}
      >
        <boxGeometry args={b ? [0.65, 0.45, 0.7] : [0.42, 0.16, 0.42]} />
        <meshStandardMaterial
          color={color}
          metalness={0.65}
          roughness={0.3}
          emissive={color}
          emissiveIntensity={selected ? 0.5 : 0.1}
          wireframe={pending}
        />
      </mesh>
      {b && (
        <>
          <mesh
            position={[0, 0.45, 0]}
            onClick={(event) => {
              event.stopPropagation();
              onSelect();
            }}
          >
            {b === 'lab' || b === 'farm' ? (
              <sphereGeometry args={[0.4, 16, 12]} />
            ) : b === 'dataCenter' ? (
              <boxGeometry args={[0.65, 1, 0.65]} />
            ) : b === 'factory' ? (
              <boxGeometry args={[0.8, 0.5, 1.1]} />
            ) : (
              <cylinderGeometry args={[0.13, 0.25, b === 'relay' ? 1.3 : 0.6, 8]} />
            )}
            <meshStandardMaterial
              color={b === 'farm' ? '#68ad87' : '#a6c1cb'}
              metalness={0.65}
              roughness={0.3}
              wireframe={pending}
              transparent={pending}
              opacity={pending ? 0.45 : 1}
            />
          </mesh>
          {b === 'port' || b === 'relay' || b === 'repairDock' ? (
            <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, 0.65, 0]}>
              <torusGeometry args={[b === 'port' || b === 'repairDock' ? 0.8 : 0.5, 0.07, 8, 24]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={0.4} />
            </mesh>
          ) : (
            <mesh rotation={[-0.3, 0, 0]} position={[0, 0.2, 0]}>
              <boxGeometry args={[b === 'solar' ? 1.8 : 1.1, 0.05, 0.65]} />
              <meshStandardMaterial color={b === 'solar' ? '#336f9f' : color} />
            </mesh>
          )}
          {game.levels[index] > 1 && (
            <mesh position={[0.5, 0.2, 0.3]}>
              <boxGeometry args={[0.25, game.levels[index] * 0.3, 0.3]} />
              <meshStandardMaterial color="#d8a363" />
            </mesh>
          )}
        </>
      )}
      <Html
        position={[0, -0.65, 0]}
        center
        zIndexRange={selected ? [8, 7] : [5, 0]}
        style={{ width: 0, height: 0, pointerEvents: 'none' }}
      >
        <svg
          width="1"
          height="1"
          style={{ overflow: 'visible', position: 'absolute', pointerEvents: 'none' }}
          aria-hidden="true"
        >
          <line x1="0" y1="0" x2={label.dx} y2={label.dy} stroke={color} strokeOpacity=".5" strokeWidth="1" />
        </svg>
        <div
          style={{ position: 'absolute', left: label.dx, top: label.dy, transform: 'translate(-50%,-50%)' }}
        >
          <button
            type="button"
            data-colony-site={index}
            data-colony-orbit={orbit.id}
            aria-label={`${SITES[index].name} · ${orbit.name}${b ? ' · ' + BUILDINGS[b].name : ''}`}
            title={`${orbit.name} · ${b ? BUILDINGS[b].name : 'Свободная площадка'}${pending ? ' · строительство' : idle ? ' · простой' : ''}`}
            onClick={onSelect}
            style={{
              pointerEvents: 'auto',
              minHeight: 24,
              height: 24,
              minWidth: label.compact && !selected ? 32 : undefined,
              width: label.compact && !selected ? 32 : undefined,
              maxWidth: 120,
              color,
              background: '#141719ed',
              border: `1px solid ${color}${selected ? 'ee' : '77'}`,
              borderRadius: 3,
              padding: '3px 5px',
              fontSize: 10,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: 4,
              boxShadow: selected ? '0 0 12px #e67e2255' : undefined,
            }}
          >
            {b && (!label.compact || selected) && <BuildingIcon kind={b} size={16} />}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>
              {label.compact && !selected ? String(index + 1).padStart(2, '0') : SITES[index].name}
              {(!label.compact || selected) &&
                (completed ? ` · ${game.levels[index]}` : pending ? ' · стройка' : '')}
            </span>
          </button>
        </div>
      </Html>
    </group>
  );
}
function OrbitSectors({
  game,
  selected,
  onSelect,
  idle,
}: {
  game: GameState;
  selected: number;
  onSelect: (i: number) => void;
  idle: number[];
}) {
  const { camera, size } = useThree();
  const last = useRef('');
  const point = useMemo(() => new Vector3(), []);
  const [labels, setLabels] = useState<ReturnType<typeof layoutOrbitLabels>>(new Map());
  useFrame(() => {
    const anchors = SITES.map((_, id) => {
      const p = colonyOrbitPosition(id).position;
      point.set(p[0], p[1] - 0.65, p[2]).project(camera);
      return { id, x: ((point.x + 1) * size.width) / 2, y: ((1 - point.y) * size.height) / 2 };
    });
    const key = JSON.stringify([
      selected,
      size.width,
      size.height,
      anchors.map((a) => [a.x.toFixed(1), a.y.toFixed(1)]),
    ]);
    if (key !== last.current) {
      last.current = key;
      setLabels(layoutOrbitLabels(anchors, size.width, size.height, selected));
    }
  });
  return (
    <>
      {SITES.map((_, i) => (
        <Sector
          key={i}
          game={game}
          index={i}
          idle={idle.includes(i)}
          selected={selected === i}
          onSelect={() => onSelect(i)}
          label={labels.get(i) ?? { dx: 0, dy: 0, compact: size.width < 500 }}
        />
      ))}
    </>
  );
}
function OrbitCamera() {
  const { camera, size, invalidate } = useThree();
  useEffect(() => {
    const distance = 31 / Math.min(1, size.width / size.height);
    camera.position.copy(new Vector3(0.9, 1.15, 1.3).normalize().multiplyScalar(distance));
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size.width, size.height, invalidate]);
  return null;
}
function ContextHealth({ onFailure }: { onFailure: () => void }) {
  const { gl } = useThree();
  useLayoutEffect(() => {
    const canvas = gl.domElement;
    canvas.addEventListener('webglcontextlost', onFailure, { once: true });
    return () => canvas.removeEventListener('webglcontextlost', onFailure);
  }, [gl, onFailure]);
  return null;
}
export default function ColonyScene({
  game,
  selected,
  onSelect,
}: {
  game: GameState;
  selected: number;
  onSelect: (i: number) => void;
}) {
  const idle = useMemo(() => productionReport(game).idle, [game]);
  const selectedOrbit = colonyOrbitPosition(selected).orbit.id;
  const [available, setAvailable] = useState(false);
  const [failed, setFailed] = useState(false);
  const [animate, setAnimate] = useState(false);
  useEffect(() => {
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2');
      setAvailable(!!gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      setAvailable(false);
    }
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => setAnimate(!query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  if (!available || failed)
    return (
      <div
        style={{
          minHeight: 220,
          display: 'grid',
          placeItems: 'center',
          padding: 30,
          color: '#8ca4b4',
          textAlign: 'center',
        }}
      >
        3D недоступно. Все секторы и команды доступны в тактической схеме ниже.
      </div>
    );
  return (
    <div
      style={{ height: 'clamp(320px,46vw,540px)', position: 'relative' }}
      role="region"
      aria-label="Трёхмерная орбитальная карта колонии"
    >
      <SceneBoundary onFailure={() => setFailed(true)}>
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [17, 19, 22], fov: 45, near: 0.1, far: 150 }}
          gl={{ antialias: true, alpha: false }}
          onCreated={({ gl }) => {
            gl.setClearColor('#141719');
          }}
          frameloop={animate ? 'always' : 'demand'}
        >
          <OrbitCamera />
          <ContextHealth onFailure={() => setFailed(true)} />
          <ambientLight intensity={0.8} />
          <directionalLight position={[8, 5, 6]} intensity={2.5} color="#b5e3ff" />
          <pointLight position={[-5, 2, -4]} intensity={30} color="#e5a06c" />
          <Suspense fallback={null}>
            <Planet animate={animate} />
            <Stars radius={65} depth={20} count={450} factor={2} fade speed={0} />
            {COLONY_ORBITS.map((orbit) => (
              <group key={orbit.id} position={[0, orbit.height, 0]} rotation={[orbit.tilt, 0, 0]}>
                <mesh rotation={[Math.PI / 2, 0, 0]} raycast={() => null}>
                  <torusGeometry args={[orbit.radius, selectedOrbit === orbit.id ? 0.027 : 0.014, 6, 160]} />
                  <meshBasicMaterial
                    color={selectedOrbit === orbit.id ? '#e5a56e' : orbit.color}
                    transparent
                    opacity={selectedOrbit === orbit.id ? 0.8 : 0.33}
                  />
                </mesh>
              </group>
            ))}
            <OrbitSectors game={game} selected={selected} onSelect={onSelect} idle={idle} />
            <OrbitControls
              makeDefault
              enablePan={false}
              minDistance={12}
              maxDistance={65}
              minPolarAngle={0.25}
              maxPolarAngle={Math.PI / 2.1}
              enableDamping={animate}
            />
          </Suspense>
        </Canvas>
      </SceneBoundary>
      <div
        aria-label="Орбиты колонии"
        style={{
          position: 'absolute',
          top: 8,
          left: 10,
          right: 10,
          display: 'flex',
          flexWrap: 'wrap',
          gap: '4px 14px',
          pointerEvents: 'none',
          fontSize: 10,
          color: '#aab7bf',
        }}
      >
        {COLONY_ORBITS.map((orbit) => (
          <span
            key={orbit.id}
            style={{
              color: orbit.color,
              background: '#141719cc',
              padding: '3px 5px',
              borderBottom: `1px solid ${orbit.color}88`,
            }}
          >
            {orbit.name} · {orbit.sites.length}{' '}
            {orbit.id === 'satellites' ? 'спутника' : orbit.sites.length === 3 ? 'площадки' : 'площадок'}
          </span>
        ))}
      </div>
      <span
        style={{
          position: 'absolute',
          bottom: 8,
          left: 12,
          color: '#8aa0af',
          fontSize: 10,
          pointerEvents: 'none',
        }}
      >
        Вращение: перетаскивание · масштаб: прокрутка / жест двумя пальцами
      </span>
    </div>
  );
}
