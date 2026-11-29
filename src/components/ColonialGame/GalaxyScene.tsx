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
import { Canvas, useThree, useFrame } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import { Color, Vector3, Object3D, type InstancedMesh, type Intersection } from 'three';
import { buildInfluence, type InfluenceRegion } from '@/lib/colonialGalaxyInfluence';
import {
  GALAXY,
  GALAXY_ROUTES,
  CORE_ROUTES,
  ARM_CROSSINGS,
  GALAXY_SIZE,
  systemName,
  systemPosition,
  SPECIAL_POINTS,
  type PublicSector,
} from '@/lib/colonialGalaxy';
import SpecialPlaceIcon from './SpecialPlaceIcon';
import { SPECIAL_SYSTEMS, SPECIAL_MARKERS, visibleSpecialMarkers } from '@/lib/colonialGalaxySpecialMarkers';
import { FACTION_COLORS, NEUTRAL_COLOR } from './galaxyPalette';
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
function closestPoint(hits: Intersection[]) {
  return hits.reduce<Intersection | undefined>(
    (best, hit) =>
      hit.index !== undefined && (!best || (hit.distanceToRay ?? Infinity) < (best.distanceToRay ?? Infinity))
        ? hit
        : best,
    undefined,
  )?.index;
}
function Systems({
  sectors,
  onSelect,
  onHover,
}: {
  sectors: PublicSector[];
  onSelect: (id: number) => void;
  onHover: (id: number | null) => void;
}) {
  const positions = useMemo(() => new Float32Array(POSITIONS.flat()), []);
  const colors = useMemo(() => {
    const result = new Float32Array(GALAXY_SIZE * 3);
    const color = new Color();
    for (const s of GALAXY) {
      const state = sectors[s.id];
      color.set(
        state?.relation !== 'neutral'
          ? FACTION_COLORS[state?.color ?? NEUTRAL_COLOR]
          : s.gateway
            ? '#9dc9a8'
            : s.special
              ? '#b6a2d9'
              : s.radial < 0.2
                ? '#f1d3a0'
                : Math.sin(s.id * 127.1) > 0.65
                  ? '#83adce'
                  : Math.sin(s.id * 91.7) > 0.1
                    ? '#b7c9da'
                    : '#d9c3a7',
      );
      color.toArray(result, s.id * 3);
    }
    return result;
  }, [sectors]);
  return (
    <points
      onClick={(e) => {
        const id = closestPoint(e.intersections);
        if (id !== undefined) {
          e.stopPropagation();
          onSelect(id);
        }
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        onHover(closestPoint(e.intersections) ?? null);
      }}
      onPointerOut={() => onHover(null)}
    >
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial size={0.48} vertexColors sizeAttenuation toneMapped={false} />
    </points>
  );
}
// Analytic sphere impostors: two triangles per colony, not thousands of
// individual sphere meshes. The silhouette stays round when the camera orbits.
const sphereVertex = `varying vec2 vUv; varying vec3 vColor; varying vec3 vCenter; varying float vRadius; varying float vDensity;
attribute float influenceDensity;
void main(){
 vUv=uv; vDensity=influenceDensity;
 #ifdef USE_INSTANCING_COLOR
 vColor=instanceColor;
 #else
 vColor=vec3(1.0);
 #endif
 vCenter=(modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz;
 vRadius=length(instanceMatrix[0].xyz);
 gl_Position=projectionMatrix*vec4(vCenter+vec3(position.xy*vRadius,0.),1.);
}`;
const sphereFragment = `uniform mat4 projectionMatrix;
varying vec2 vUv; varying vec3 vColor; varying vec3 vCenter; varying float vRadius; varying float vDensity;
void main(){
 vec2 p=vUv*2.-1.;float r2=dot(p,p);if(r2>=1.)discard;
 float z=sqrt(1.-r2);float rim=pow(1.-z,1.8);
 vec3 surface=vCenter+vec3(p*vRadius,z*vRadius);
 if(surface.z>=-.1)discard;
 vec4 clip=projectionMatrix*vec4(surface,1.);
 gl_FragDepth=clip.z/clip.w*.5+.5;
 float alpha=(.10+.32*rim)*(1.-smoothstep(.975,1.,sqrt(r2)))/(1.+.35*(vDensity-1.));
 alpha*=smoothstep(vRadius*.9,vRadius*2.5,length(vCenter));
 gl_FragColor=vec4(vColor*(.8+.2*z)+vColor*rim*.2,alpha);
 #include <colorspace_fragment>
}`;
function InfluenceSpheres({ region }: { region: InfluenceRegion }) {
  const mesh = useRef<InstancedMesh>(null);
  const density = useMemo(() => new Float32Array(region.circles.map((c) => c.density)), [region]);
  useLayoutEffect(() => {
    if (!mesh.current) return;
    const object = new Object3D(),
      color = new Color(FACTION_COLORS[region.color]);
    region.circles.forEach((c, i) => {
      object.position.set(c.x / 14, c.height, c.y / 14);
      object.scale.setScalar(c.radius / 14);
      object.updateMatrix();
      mesh.current!.setMatrixAt(i, object.matrix);
      mesh.current!.setColorAt(i, color);
    });
    mesh.current.count = region.circles.length;
    mesh.current.instanceMatrix.needsUpdate = true;
    if (mesh.current.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    // The base plane's bounds do not enclose all camera-facing sphere silhouettes.
    // Disable culling on this one batched draw, not on the star field.
  }, [region]);
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, region.circles.length]}
      frustumCulled={false}
      raycast={() => null}
      renderOrder={1}
    >
      <planeGeometry args={[2, 2]}>
        <instancedBufferAttribute attach="attributes-influenceDensity" args={[density, 1]} />
      </planeGeometry>
      <shaderMaterial
        vertexShader={sphereVertex}
        fragmentShader={sphereFragment}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </instancedMesh>
  );
}
function Influence({ sectors, labels }: { sectors: PublicSector[]; labels: boolean }) {
  const regions = useMemo(() => buildInfluence(sectors), [sectors]);
  return (
    <>
      {regions.map((region) => (
        <group key={region.color}>
          <InfluenceSpheres region={region} />
          {labels &&
            region.labels.slice(0, 1).map((label) => (
              <Html
                key={label.id}
                position={[label.x / 14, 2, label.y / 14]}
                center
                zIndexRange={[2, 0]}
                style={{ pointerEvents: 'none' }}
              >
                <span
                  style={{
                    display: 'block',
                    transform: 'translateY(-20px)',
                    fontSize: 11,
                    fontWeight: 700,
                    color: FACTION_COLORS[label.color],
                    background: '#141719e8',
                    border: `1px solid ${FACTION_COLORS[label.color]}`,
                    padding: '3px 6px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {label.name} · {region.count} систем
                </span>
              </Html>
            ))}
        </group>
      ))}
    </>
  );
}
function Routes({ selected, lanes }: { selected: number; lanes: boolean }) {
  const { camera } = useThree();
  const [near, setNear] = useState(false);
  const previous = useRef(false);
  useFrame(() => {
    const value = camera.position.distanceToSquared(new Vector3(...POSITIONS[selected])) < 4225;
    if (value !== previous.current) {
      previous.current = value;
      setNear(value);
    }
  });
  const regional = useMemo(() => {
    const center = POSITIONS[selected];
    return new Float32Array(
      GALAXY_ROUTES.filter(([a, b]) =>
        [a, b].every((id) => (POSITIONS[id][0] - center[0]) ** 2 + (POSITIONS[id][2] - center[2]) ** 2 < 625),
      )
        .slice(0, 2400)
        .flatMap(([a, b]) => [...POSITIONS[a], ...POSITIONS[b]]),
    );
  }, [selected]);
  const core = useMemo(
    () =>
      new Float32Array(
        [...CORE_ROUTES, ...ARM_CROSSINGS].flatMap(([a, b]) => [...POSITIONS[a], ...POSITIONS[b]]),
      ),
    [],
  );
  const local = useMemo(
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
            <bufferAttribute attach="attributes-position" args={[core, 3]} />
          </bufferGeometry>
          <lineBasicMaterial color="#dac998" transparent opacity={0.7} />
        </lineSegments>
      )}
      {lanes && near && (
        <lineSegments raycast={() => null}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[regional, 3]} />
          </bufferGeometry>
          <lineBasicMaterial color="#7d8b94" transparent opacity={0.08} depthWrite={false} />
        </lineSegments>
      )}
      {lanes && (
        <lineSegments raycast={() => null}>
          <bufferGeometry>
            <bufferAttribute attach="attributes-position" args={[local, 3]} />
          </bufferGeometry>
          <lineBasicMaterial color="#e6ac70" transparent opacity={0.7} />
        </lineSegments>
      )}
    </>
  );
}
function Background() {
  const positions = useMemo(() => {
    const a = [];
    for (let i = 0; i < 18000; i++) {
      const angle = i * 2.399963;
      const r =
        i < 6000 ? Math.pow(((i * 73) % 6000) / 6000, 0.7) * 32 : Math.sqrt(((i * 73) % 18000) / 18000) * 170;
      a.push(Math.cos(angle) * r, Math.sin(i * 4.21) * (i < 6000 ? 6 : 0.8), Math.sin(angle) * r);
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
          color="#b1b5c2"
          size={0.22}
          transparent
          opacity={0.22}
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
    camera.position.set(0, 430 * fit, 150 * fit);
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
      camera.position.set(0, 430 * fit, 150 * fit);
    } else if (command.kind === 'focus') {
      c.target.set(...POSITIONS[selected]);
      offset.normalize().multiplyScalar(18);
      camera.position.copy(c.target).add(offset);
    } else if (command.kind === 'in' || command.kind === 'out') {
      const distance = Math.max(3, Math.min(1400, offset.length() * (command.kind === 'in' ? 0.75 : 1.3)));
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
      minDistance={3}
      maxDistance={1400}
      minPolarAngle={0.15}
      maxPolarAngle={Math.PI * 0.48}
      screenSpacePanning={false}
    />
  );
}
function SpecialPlaces({
  selected,
  names,
  onSelect,
}: {
  selected: number;
  names: Record<number, string>;
  onSelect: (id: number) => void;
}) {
  const { camera, size } = useThree();
  const [visible, setVisible] = useState<number[]>([]);
  const last = useRef('');
  const point = useMemo(() => new Vector3(), []);
  useFrame(() => {
    const projected = SPECIAL_SYSTEMS.flatMap((s) => {
      point.set(...POSITIONS[s.id]).project(camera);
      if (point.z < -1 || point.z > 1) return [];
      return [{ id: s.id, x: ((point.x + 1) * size.width) / 2, y: ((1 - point.y) * size.height) / 2 - 26 }];
    });
    const ids = visibleSpecialMarkers(projected, size.width, size.height, selected).map((p) => p.id);
    const key = ids.join(',');
    if (key !== last.current) {
      last.current = key;
      setVisible(ids);
    }
  });
  return (
    <>
      {visible.map((id) => {
        const type = GALAXY[id].special!;
        const title = `${SPECIAL_POINTS[type].name} · ${systemName(id, names)}`;
        return (
          <Html
            key={id}
            position={POSITIONS[id]}
            center
            zIndexRange={[4, 3]}
            style={{ pointerEvents: 'none' }}
          >
            <div style={{ position: 'relative', transform: 'translateY(-26px)' }}>
              <button
                type="button"
                data-special-marker={type}
                data-system-id={id}
                title={title}
                aria-label={title}
                onPointerDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  onSelect(id);
                }}
                style={{
                  pointerEvents: 'auto',
                  padding: 0,
                  border: 0,
                  background: 'transparent',
                  cursor: 'pointer',
                  borderRadius: '50%',
                }}
              >
                <SpecialPlaceIcon type={type} />
              </button>
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  top: 24,
                  left: 11,
                  width: 1,
                  height: 14,
                  background: SPECIAL_MARKERS[type].color,
                  opacity: 0.75,
                }}
              />
            </div>
          </Html>
        );
      })}
    </>
  );
}
function Labels({
  selected,
  hover,
  enabled,
  names,
}: {
  selected: number;
  hover: number | null;
  enabled: boolean;
  names: Record<number, string>;
}) {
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
            {systemName(id, names)}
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
  useLayoutEffect(() => {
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
  names = {},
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
  names?: Record<number, string>;
}) {
  return (
    <Boundary onFailure={onFailure}>
      <Canvas
        camera={{ position: [0, 430, 150], fov: 50, near: 0.1, far: 3000 }}
        dpr={[1, 1.5]}
        raycaster={{
          params: { Points: { threshold: 0.6 }, Mesh: {}, Line: { threshold: 1 }, LOD: {}, Sprite: {} },
        }}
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
          <Influence sectors={sectors} labels={labels} />
          <Systems sectors={sectors} onSelect={onSelect} onHover={onHover} />
          <mesh position={POSITIONS[selected]} rotation={[-Math.PI / 2, 0, 0]} raycast={() => null}>
            <torusGeometry args={[0.8, 0.05, 6, 32]} />
            <meshBasicMaterial color="#e67e22" toneMapped={false} />
          </mesh>
          {labels && (
            <Html position={[0, 2, 0]} center zIndexRange={[2, 0]} style={{ pointerEvents: 'none' }}>
              <span style={{ color: '#dac998', fontSize: 10, whiteSpace: 'nowrap', background: '#141719dd' }}>
                Общий центр · 10 рукавов
              </span>
            </Html>
          )}
          <SpecialPlaces selected={selected} names={names} onSelect={onSelect} />
          <Labels selected={selected} hover={hover} enabled={labels} names={names} />
          <Camera command={command} selected={selected} />
        </Suspense>
      </Canvas>
    </Boundary>
  );
}
