'use client';
import { useMemo, useEffect, useState, Component, type ReactNode } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import { BufferGeometry, Float32BufferAttribute, SphereGeometry } from 'three';
import {
  POLITICAL_BRANCHES,
  POLITICAL_NODES,
  POLITICAL_NODE_BY_ID,
  politicalNodePosition,
} from '@/lib/colonialPoliticsCatalog';
class Boundary extends Component<
  { children: ReactNode; onFailure: () => void },
  { failed: boolean }
> {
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
function Nodes({
  learned,
  selected,
  onSelect,
  branch,
}: {
  learned: string[];
  selected: string;
  onSelect: (id: string) => void;
  branch: string;
}) {
  const geometry = useMemo(() => new SphereGeometry(0.55, 12, 8), []);
  const lines = useMemo(() => {
    const g = new BufferGeometry(),
      positions: number[] = [];
    for (const n of POLITICAL_NODES) {
      if (!n.parents.length) positions.push(0, 0, 0, ...politicalNodePosition(n));
      for (const id of n.parents)
        positions.push(
          ...politicalNodePosition(n),
          ...politicalNodePosition(POLITICAL_NODE_BY_ID.get(id)!),
        );
    }
    g.setAttribute('position', new Float32BufferAttribute(positions, 3));
    return g;
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      lines.dispose();
    },
    [geometry, lines],
  );
  return (
    <>
      <ambientLight intensity={1.7} />
      <mesh>
        <icosahedronGeometry args={[2.4, 1]} />
        <meshStandardMaterial
          color="#d8bd8b"
          emissive="#d8bd8b"
          emissiveIntensity={0.5}
          wireframe
        />
      </mesh>
      <pointLight position={[0, 35, 0]} intensity={1600} />
      <lineSegments geometry={lines}>
        <lineBasicMaterial color="#647a90" transparent opacity={0.28} />
      </lineSegments>
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[10, 0.08, 8, 80]} />
        <meshBasicMaterial color="#dec58f" />
      </mesh>
      {POLITICAL_BRANCHES.map((b, i) => (
        <Html
          key={b.id}
          position={[Math.cos((i * Math.PI) / 6) * 49, 12, Math.sin((i * Math.PI) / 6) * 49]}
          center
          style={{
            pointerEvents: 'none',
            whiteSpace: 'nowrap',
            fontSize: 11,
            color: b.color,
            opacity: branch === 'all' || branch === b.id ? 1 : 0.3,
          }}
        >
          {b.name}
        </Html>
      ))}
      {POLITICAL_NODES.map((n) => {
        const done = learned.includes(n.id),
          ready = n.parents.every((id) => learned.includes(id)),
          active = n.id === selected,
          muted = branch !== 'all' && branch !== n.branch,
          b = POLITICAL_BRANCHES.find((b) => b.id === n.branch)!;
        return (
          <mesh
            key={n.id}
            geometry={geometry}
            position={politicalNodePosition(n)}
            scale={active ? 1.8 : done ? 1.15 : 1}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(n.id);
            }}
          >
            <meshStandardMaterial
              color={active ? '#fff3c9' : done ? b.color : ready ? '#a8bace' : '#354452'}
              emissive={active ? b.color : done ? b.color : '#000000'}
              emissiveIntensity={active ? 0.65 : 0.2}
              transparent
              opacity={muted ? 0.15 : 1}
            />
          </mesh>
        );
      })}
    </>
  );
}
export default function PoliticsScene({
  onFailure,
  ...props
}: {
  onFailure: () => void;
  learned: string[];
  selected: string;
  onSelect: (id: string) => void;
  branch: string;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    // R3F creates the renderer asynchronously; React boundaries alone cannot catch
    // a rejected WebGL allocation. Probe before mounting the Canvas.
    try {
      const context = document.createElement('canvas').getContext('webgl2');
      if (!context) {
        onFailure();
        return;
      }
      context.getExtension('WEBGL_lose_context')?.loseContext();
      setReady(true);
    } catch {
      onFailure();
    }
  }, [onFailure]);
  if (!ready) return <p>Проверка трёхмерного отображения…</p>;
  return (
    <Boundary onFailure={onFailure}>
      <Canvas
        frameloop="demand"
        camera={{ position: [10, 70, 80], fov: 55, near: 0.1, far: 500 }}
        dpr={[1, 1.5]}
        gl={{ antialias: true }}
        onCreated={({ gl }) => {
          gl.domElement.addEventListener('webglcontextlost', onFailure, {
            once: true,
          });
        }}
        aria-label="Трёхмерное дерево 420 политических реформ"
      >
        <color attach="background" args={['#10171f']} />
        <Nodes {...props} />
        <OrbitControls
          makeDefault
          minDistance={14}
          maxDistance={170}
          maxPolarAngle={Math.PI * 0.85}
        />
      </Canvas>
    </Boundary>
  );
}
