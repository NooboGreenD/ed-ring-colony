'use client';
import {
  useMemo,
  useEffect,
  useState,
  useRef,
  Component,
  type ReactNode,
  type ComponentRef,
} from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { OrbitControls, Html, Billboard } from '@react-three/drei';
import {
  BufferGeometry,
  Float32BufferAttribute,
  CircleGeometry,
  RingGeometry,
  PlaneGeometry,
  CanvasTexture,
  SRGBColorSpace,
  Vector3,
} from 'three';
import {
  REFORM_GLYPHS,
  DEFAULT_REFORM_GLYPH,
  reformMegaTypes,
  reformVisualState,
  REFORM_STATE_LABELS,
} from '@/lib/colonialReformVisuals';
import {
  POLITICAL_BRANCHES,
  POLITICAL_NODES,
  POLITICAL_NODE_BY_ID,
  politicalNodePosition,
} from '@/lib/colonialPoliticsCatalog';
import styles from './Politics.module.css';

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
  visibleIds,
}: {
  learned: string[];
  selected: string;
  onSelect: (id: string) => void;
  branch: string;
  visibleIds: string[];
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const visible = useMemo(() => new Set(visibleIds), [visibleIds]);
  const assets = useMemo(() => {
    const icons = new Map<string, CanvasTexture>();
    for (const b of POLITICAL_BRANCHES) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 96;
      const ctx = canvas.getContext('2d')!;
      ctx.translate(12, 12);
      ctx.scale(3, 3);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.stroke(new Path2D(REFORM_GLYPHS[b.id] ?? DEFAULT_REFORM_GLYPH));
      const texture = new CanvasTexture(canvas);
      texture.colorSpace = SRGBColorSpace;
      icons.set(b.id, texture);
    }
    return {
      icons,
      face: new CircleGeometry(0.95, 6),
      rim: new RingGeometry(0.95, 1.05, 6),
      halo: new RingGeometry(1.17, 1.22, 32),
      glyph: new PlaneGeometry(1.48, 1.48),
      notch: new CircleGeometry(0.21, 4),
    };
  }, []);
  const lines = useMemo(() => {
    const groups: Record<string, number[]> = {
      learned: [],
      available: [],
      locked: [],
    };
    for (const n of POLITICAL_NODES) {
      if (!visible.has(n.id)) continue;
      const positions = groups[reformVisualState(n, learned)];
      if (!n.parents.length) positions.push(0, 0, 0, ...politicalNodePosition(n));
      for (const id of n.parents)
        positions.push(
          ...politicalNodePosition(n),
          ...politicalNodePosition(POLITICAL_NODE_BY_ID.get(id)!),
        );
    }
    return Object.entries(groups).map(([state, positions]) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
      return { state, geometry };
    });
  }, [learned, visible]);
  useEffect(
    () => () => {
      for (const texture of assets.icons.values()) texture.dispose();
      assets.face.dispose();
      assets.rim.dispose();
      assets.halo.dispose();
      assets.glyph.dispose();
      assets.notch.dispose();
    },
    [assets],
  );
  useEffect(() => () => lines.forEach((line) => line.geometry.dispose()), [lines]);
  return (
    <>
      <mesh>
        <icosahedronGeometry args={[2.4, 1]} />
        <meshBasicMaterial color="#d8bd8b" wireframe />
      </mesh>
      {lines.map(({ state, geometry }) => (
        <lineSegments key={state} geometry={geometry}>
          <lineBasicMaterial
            color={state === 'learned' ? '#8fc6af' : '#647a90'}
            transparent
            opacity={state === 'learned' ? 0.65 : state === 'available' ? 0.42 : 0.16}
          />
        </lineSegments>
      ))}
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[10, 0.08, 8, 80]} />
        <meshBasicMaterial color="#dec58f" />
      </mesh>
      {POLITICAL_BRANCHES.map((b, i) => !POLITICAL_NODES.some(n => n.branch === b.id && visible.has(n.id)) ? null : (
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
        if (!visible.has(n.id)) return null;
        const state = reformVisualState(n, learned),
          active = n.id === selected,
          focused = active || hovered === n.id,
          mega = reformMegaTypes(n.branch).length > 0,
          b = POLITICAL_BRANCHES.find((b) => b.id === n.branch)!,
          color = active ? '#fff0c9' : state === 'locked' ? '#697b8c' : b.color;
        return (
          <Billboard key={n.id} position={politicalNodePosition(n)}>
            <group
              scale={active ? 1.35 : 1}
              onClick={(e) => {
                e.stopPropagation();
                onSelect(n.id);
              }}
              onPointerOver={(e) => {
                e.stopPropagation();
                setHovered(n.id);
              }}
              onPointerOut={() => setHovered(null)}
            >
              <mesh geometry={assets.face}>
                <meshBasicMaterial color={state === 'learned' ? '#263e40' : '#13202d'} />
              </mesh>
              <mesh geometry={assets.rim} position={[0, 0, 0.015]}>
                <meshBasicMaterial color={active ? color : b.color} transparent opacity={state === 'locked' ? 0.65 : 1} />
              </mesh>
              <mesh geometry={assets.glyph} position={[0, 0, 0.03]}>
                <meshBasicMaterial
                  map={assets.icons.get(n.branch)}
                  color={color}
                  transparent
                  depthWrite={false}
                />
              </mesh>
              {(focused || state === 'available') && (
                <mesh geometry={assets.halo} position={[0, 0, -0.01]}>
                  <meshBasicMaterial
                    color={focused ? '#fff0c9' : b.color}
                    transparent
                    opacity={focused ? 1 : 0.55}
                  />
                </mesh>
              )}
              {mega && (
                <mesh geometry={assets.notch} position={[-0.84, 0.84, 0.06]}>
                  <meshBasicMaterial color="#e2bd7c" />
                </mesh>
              )}
              {state === 'learned' && (
                <mesh position={[0.82, -0.82, 0.06]}>
                  <circleGeometry args={[0.16, 12]} />
                  <meshBasicMaterial color="#8fe0b3" />
                </mesh>
              )}
            </group>
            {hovered === n.id && (
              <Html position={[0, 1.8, 0]} center style={{ pointerEvents: 'none' }}>
                <div
                  style={{
                    width: 190,
                    padding: '7px 10px',
                    background: '#101b26ed',
                    border: `1px solid ${color}`,
                    borderRadius: 6,
                    color: '#e1e9f0',
                    fontSize: 11,
                    textAlign: 'center',
                  }}
                >
                  {n.name}
                  <br />
                  <span style={{ color: b.color }}>
                    Ступень {n.tier}/5 · {REFORM_STATE_LABELS[state]}
                  </span>
                  {mega && (
                    <div style={{ color: '#e2bd7c' }}>◆ Вклад в мегастроительство</div>
                  )}
                </div>
              </Html>
            )}
          </Billboard>
        );
      })}
    </>
  );
}
function CameraRig({ target }: { target: { id: string } | null }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera, invalidate } = useThree();
  useEffect(() => {
    if (!target || !controls.current) return;
    const node = POLITICAL_NODE_BY_ID.get(target.id);
    const point = node ? new Vector3(...politicalNodePosition(node)) : new Vector3();
    controls.current.target.copy(point);
    // Look across the branch, not along its radial tiers or vertical institution ribs.
    // This keeps neighbouring badges from stacking directly over the selected one.
    const radial = Math.hypot(point.x, point.z) || 1;
    const offset = node
      ? new Vector3((-point.z / radial) * 24, 12, (point.x / radial) * 24)
      : new Vector3(10, 70, 80);
    camera.position.copy(point).add(offset);
    camera.lookAt(point);
    controls.current.update();
    invalidate();
  }, [target, camera, invalidate]);
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      minDistance={14}
      maxDistance={170}
      maxPolarAngle={Math.PI * 0.85}
    />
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
  visibleIds: string[];
}) {
  const [ready, setReady] = useState(false);
  const [target, setTarget] = useState<{ id: string } | null>(null);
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
      <div className={styles.sceneTools}>
        <button
          type="button"
          disabled={!props.visibleIds.includes(props.selected)}
          onClick={() => setTarget({ id: props.selected })}
        >
          К выбранной реформе
        </button>
        <button type="button" onClick={() => setTarget({ id: '' })}>
          Обзор дерева
        </button>
      </div>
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
        <CameraRig target={target} />
      </Canvas>
    </Boundary>
  );
}
