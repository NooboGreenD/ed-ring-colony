'use client';
import BuildingIcon from './BuildingIcon';

import { Suspense, useEffect, useRef, useState, Component, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Stars, Html } from '@react-three/drei';
import type { Mesh } from 'three';
import { SITES, BUILDINGS, type GameState } from '@/lib/colonialGame';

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
}: {
  game: GameState;
  index: number;
  selected: boolean;
  onSelect: () => void;
}) {
  const a = (index * Math.PI) / 6;
  const b = game.sites[index];
  const pending = game.construction.some((q) => q.site === index);
  const color = selected ? '#ffb36b' : pending ? '#c7ab67' : b && game.enabled[index] ? '#7bdac7' : '#536879';
  return (
    <group position={[Math.sin(a) * 5.6, ((index % 3) - 1) * 0.65, Math.cos(a) * 5.6]}>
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
          <mesh position={[0, 0.45, 0]}>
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
      <Html position={[0, -0.65, 0]} center distanceFactor={19} zIndexRange={[5, 0]}>
        <button
          type="button"
          onClick={onSelect}
          style={{
            color,
            background: '#08121cdd',
            border: `1px solid ${color}66`,
            borderRadius: 3,
            padding: '4px 7px',
            fontSize: 10,
            whiteSpace: 'nowrap',
            cursor: 'pointer',
          }}
        >
          {b && <BuildingIcon kind={b} />} {SITES[index].name}
          {b ? ` · ${BUILDINGS[b].short}` : pending ? ' · стройка' : ''}
        </button>
      </Html>
    </group>
  );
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
      style={{ height: 'clamp(280px,42vw,480px)', position: 'relative' }}
      role="region"
      aria-label="Трёхмерная орбитальная карта колонии"
    >
      <SceneBoundary onFailure={() => setFailed(true)}>
        <Canvas
          dpr={[1, 1.5]}
          camera={{ position: [11, 10, 13], fov: 45 }}
          gl={{ antialias: true, alpha: false }}
          onCreated={({ gl }) => {
            gl.setClearColor('#07111c');
            gl.domElement.addEventListener('webglcontextlost', () => setFailed(true), { once: true });
          }}
          frameloop={animate ? 'always' : 'demand'}
        >
          <ambientLight intensity={0.8} />
          <directionalLight position={[8, 5, 6]} intensity={2.5} color="#b5e3ff" />
          <pointLight position={[-5, 2, -4]} intensity={30} color="#e5a06c" />
          <Suspense fallback={null}>
            <Planet animate={animate} />
            <Stars radius={65} depth={20} count={900} factor={2} fade speed={0} />
            <mesh rotation={[Math.PI / 2, 0, 0]}>
              <torusGeometry args={[5.6, 0.018, 8, 100]} />
              <meshBasicMaterial color="#345768" />
            </mesh>
            {SITES.map((_, i) => (
              <Sector key={i} game={game} index={i} selected={selected === i} onSelect={() => onSelect(i)} />
            ))}
            <OrbitControls
              makeDefault
              enablePan={false}
              minDistance={9}
              maxDistance={25}
              minPolarAngle={0.25}
              maxPolarAngle={Math.PI / 2.1}
              enableDamping={animate}
            />
          </Suspense>
        </Canvas>
      </SceneBoundary>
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
