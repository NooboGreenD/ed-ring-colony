'use client';
import {
  Component,
  Suspense,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type ComponentRef,
} from 'react';
import { Canvas, useThree, useFrame, type ThreeEvent } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import { Color, Object3D, Vector3, type InstancedMesh } from 'three';
import {
  GALAXY,
  GALAXY_ROUTES,
  GALAXY_SIZE,
  systemPosition,
  SPECIAL_POINTS,
  type PublicSector,
} from '@/lib/colonialGalaxy';
import { FACTION_COLORS } from './galaxyPalette';
export type MapCommand = {
  kind: 'in' | 'out' | 'reset' | 'focus' | 'left' | 'right' | 'up' | 'down';
  sequence: number;
};
class Boundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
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
const POSITIONS = GALAXY.map((s) => systemPosition(s.id));
function Systems({
  sectors,
  onSelect,
  onHover,
}: {
  sectors: PublicSector[];
  onSelect: (id: number) => void;
  onHover: (id: number | null) => void;
}) {
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const dummy = new Object3D();
    GALAXY.forEach((s, i) => {
      dummy.position.set(...POSITIONS[i]);
      dummy.scale.setScalar(0.19 + s.richness * 0.045);
      dummy.updateMatrix();
      mesh.current!.setMatrixAt(i, dummy.matrix);
      const state = sectors[i];
      mesh.current!.setColorAt(
        i,
        new Color(
          state?.relation === 'neutral'
            ? s.gateway
              ? '#8dbe98'
              : s.special
                ? '#b9a1df'
                : '#d8c6ac'
            : FACTION_COLORS[state?.color ?? 6],
        ),
      );
    });
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [sectors]);
  const pick = (e: ThreeEvent<MouseEvent>) => {
    if (e.instanceId !== undefined) {
      e.stopPropagation();
      onSelect(e.instanceId);
    }
  };
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, GALAXY_SIZE]}
      onClick={pick}
      onPointerMove={(e) => {
        e.stopPropagation();
        onHover(e.instanceId ?? null);
      }}
      onPointerOut={() => onHover(null)}
    >
      <sphereGeometry args={[1, 8, 6]} />
      <meshBasicMaterial toneMapped={false} />
    </instancedMesh>
  );
}
const mistVertex = `varying vec2 vUv; varying vec3 vColor;
void main(){vUv=uv;
#ifdef USE_INSTANCING_COLOR
vColor=instanceColor;
#else
vColor=vec3(1.0);
#endif
gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);}`;
const mistFragment = `varying vec2 vUv;varying vec3 vColor;void main(){float d=length((vUv-.5)*2.0);float a=exp(-d*d*4.8)*(1.0-smoothstep(.3,1.0,d))*.18;gl_FragColor=vec4(vColor,a);}`;
function Influence({ sectors }: { sectors: PublicSector[] }) {
  const mesh = useRef<InstancedMesh>(null);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const d = new Object3D();
    let count = 0;
    for (const s of sectors) {
      if (s.relation === 'neutral') continue;
      const p = POSITIONS[s.id];
      if (!p) continue;
      d.position.set(p[0], p[1] - 0.5, p[2]);
      d.rotation.set(-Math.PI / 2, 0, 0);
      d.scale.setScalar(1 + (s.development ?? 1) * 0.08);
      d.updateMatrix();
      mesh.current.setMatrixAt(count, d.matrix);
      mesh.current.setColorAt(count, new Color(FACTION_COLORS[s.color] ?? FACTION_COLORS[6]));
      count++;
    }
    mesh.current.count = count;
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    mesh.current.computeBoundingSphere();
  }, [sectors]);
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, GALAXY_SIZE]} raycast={() => null} renderOrder={0}>
      <planeGeometry args={[15, 15]} />
      <shaderMaterial
        vertexShader={mistVertex}
        fragmentShader={mistFragment}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </instancedMesh>
  );
}
function Routes({ selected, lanes }: { selected: number; lanes: boolean }) {
  const all = useMemo(
    () => new Float32Array(GALAXY_ROUTES.flatMap(([a, b]) => [...POSITIONS[a], ...POSITIONS[b]])),
    [],
  );
  const near = useMemo(
    () =>
      new Float32Array(
        GALAXY_ROUTES.filter(([a, b]) => a === selected || b === selected).flatMap(([a, b]) => [
          ...POSITIONS[a],
          ...POSITIONS[b],
        ]),
      ),
    [selected],
  );
  return (
    <>
      {lanes && (
        <lineSegments raycast={() => null}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[all, 3]} />
          </bufferGeometry>
          <lineBasicMaterial color="#7d8b94" transparent opacity={0.1} depthWrite={false} />
        </lineSegments>
      )}
      <lineSegments raycast={() => null}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[near, 3]} />
        </bufferGeometry>
        <lineBasicMaterial color="#e6ac70" transparent opacity={0.45} />
      </lineSegments>
    </>
  );
}
function Background() {
  const positions = useMemo(() => {
    const a = [];
    for (let i = 0; i < 2800; i++) {
      const angle = i * 2.399963;
      const r = 15 + Math.sqrt(((i * 73) % 2800) / 2800) * 130;
      a.push(Math.cos(angle) * r, Math.sin(i * 4.21) * 8, Math.sin(angle) * r);
    }
    return new Float32Array(a);
  }, []);
  return (
    <>
      <points raycast={() => null}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        </bufferGeometry>
        <pointsMaterial
          color="#87919c"
          size={0.14}
          transparent
          opacity={0.36}
          sizeAttenuation
          depthWrite={false}
        />
      </points>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -7, 0]} raycast={() => null}>
        <planeGeometry args={[130, 130]} />
        <shaderMaterial
          transparent
          depthWrite={false}
          vertexShader={`varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`}
          fragmentShader={`varying vec2 vUv;void main(){vec2 p=(vUv-.5)*2.;float a=exp(-dot(p,p)*8.)*.22;vec3 c=mix(vec3(.28,.22,.18),vec3(.8,.58,.32),exp(-dot(p,p)*35.));gl_FragColor=vec4(c,a);}`}
        />
      </mesh>
    </>
  );
}
function Camera({ command, selected }: { command: MapCommand; selected: number }) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera, invalidate, size } = useThree();
  useEffect(() => {
    if (!controls.current) return;
    const fit = 1 / Math.min(1, size.width / size.height);
    camera.position.set(0, 310 * fit, 380 * fit);
    controls.current.target.set(0, 0, 0);
    controls.current.update();
    invalidate();
  }, [camera, invalidate, size.width, size.height]);
  useEffect(() => {
    const c = controls.current;
    if (!c || !command.sequence) return;
    const offset = camera.position.clone().sub(c.target);
    if (command.kind === 'reset') {
      const fit = 1 / Math.min(1, size.width / size.height);
      c.target.set(0, 0, 0);
      camera.position.set(0, 310 * fit, 380 * fit);
    } else if (command.kind === 'focus') {
      c.target.set(...POSITIONS[selected]);
      offset.normalize().multiplyScalar(32);
      camera.position.copy(c.target).add(offset);
    } else if (command.kind === 'in' || command.kind === 'out') {
      const distance = Math.max(9, Math.min(1400, offset.length() * (command.kind === 'in' ? 0.75 : 1.3)));
      camera.position.copy(c.target).add(offset.normalize().multiplyScalar(distance));
    } else {
      const shift = new Vector3(
        command.kind === 'left' ? -12 : command.kind === 'right' ? 12 : 0,
        0,
        command.kind === 'up' ? -12 : 12,
      );
      if (command.kind === 'left' || command.kind === 'right') shift.z = 0;
      c.target.add(shift);
      camera.position.add(shift);
    }
    c.update();
    invalidate();
  }, [command, camera, invalidate, selected, size.width, size.height]);
  return (
    <OrbitControls
      ref={controls}
      makeDefault
      enableDamping={false}
      minDistance={9}
      maxDistance={1400}
      minPolarAngle={0.15}
      maxPolarAngle={Math.PI * 0.48}
      screenSpacePanning={false}
    />
  );
}
function Labels({ selected, hover, enabled }: { selected: number; hover: number | null; enabled: boolean }) {
  const { camera } = useThree();
  const [near, setNear] = useState(false);
  const previous = useRef(false);
  useFrame(() => {
    const value = camera.position.distanceToSquared(new Vector3(...POSITIONS[selected])) < 4900;
    if (value !== previous.current) {
      previous.current = value;
      setNear(value);
    }
  });
  const ids = useMemo(() => {
    const ids = [selected];
    if (hover !== null && hover !== selected) ids.push(hover);
    if (enabled && near) {
      for (const [a, b] of GALAXY_ROUTES) {
        if (a === selected) ids.push(b);
        else if (b === selected) ids.push(a);
      }
    }
    return [...new Set(ids)];
  }, [selected, hover, enabled, near]);
  return (
    <>
      {ids.map((id) => (
        <Html
          key={id}
          position={[POSITIONS[id][0], POSITIONS[id][1] + 1.8, POSITIONS[id][2]]}
          center
          zIndexRange={[3, 0]}
          style={{ pointerEvents: 'none' }}
        >
          <span
            style={{
              fontSize: 10,
              color: id === selected ? '#efb47e' : '#afb4b9',
              background: '#1e2022dd',
              padding: '3px 7px',
              borderRadius: 2,
              whiteSpace: 'nowrap',
              border: id === selected ? '1px solid #e67e2266' : '1px solid #3a3d40',
            }}
          >
            {GALAXY[id].name}
            {GALAXY[id].gateway
              ? ' · ⌂ Старт'
              : GALAXY[id].special
                ? ' · ◆ ' + SPECIAL_POINTS[GALAXY[id].special!].name
                : ''}
          </span>
        </Html>
      ))}
    </>
  );
}
/** Renderer disposal on a deliberate 2D switch is not a hardware failure. */
function ContextHealth({ onFailure }: { onFailure: () => void }) {
  const { gl } = useThree();
  useEffect(() => {
    const canvas = gl.domElement;
    canvas.addEventListener('webglcontextlost', onFailure, { once: true });
    return () => canvas.removeEventListener('webglcontextlost', onFailure);
  }, [gl, onFailure]);
  return null;
}
export default function GalaxyScene({
  sectors,
  selected,
  onSelect,
  onHover,
  hover,
  command,
  labels,
  lanes,
  onFailure,
}: {
  sectors: PublicSector[];
  selected: number;
  onSelect: (id: number) => void;
  onHover: (id: number | null) => void;
  hover: number | null;
  command: MapCommand;
  labels: boolean;
  lanes: boolean;
  onFailure: () => void;
}) {
  return (
    <Boundary onFailure={onFailure}>
      <Canvas
        camera={{ position: [0, 310, 380], fov: 50, near: 0.1, far: 3000 }}
        dpr={[1, 1.5]}
        frameloop="demand"
        gl={{ antialias: true, alpha: false }}
        onCreated={({ gl }) => {
          gl.setClearColor('#141719');
        }}
        aria-label="Трёхмерная карта спиральной галактики"
      >
        <ContextHealth onFailure={onFailure} />
        <Suspense fallback={null}>
          <Background />
          <Routes selected={selected} lanes={lanes} />
          <Influence sectors={sectors} />
          <Systems sectors={sectors} onSelect={onSelect} onHover={onHover} />
          <mesh position={POSITIONS[selected]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <torusGeometry args={[0.8, 0.05, 6, 32]} />
            <meshBasicMaterial color="#e67e22" toneMapped={false} />
          </mesh>
          <Labels selected={selected} hover={hover} enabled={labels} />
          <Camera command={command} selected={selected} />
        </Suspense>
      </Canvas>
    </Boundary>
  );
}
