'use client';
import { COLONY_LINK_OPACITY, STANDARD_ROUTE_OPACITY } from '@/lib/colonialRouteStyle';
import type { StateMegas } from '@/lib/colonialStateMegas';
import { MEGA_TYPES } from '@/lib/colonialStateMegasCatalog';
import MegaIcon from './MegaIcon';
import RealmCrest from './RealmCrest';
import CapitalIcon from './CapitalIcon';
import { visibleCapitalMarkers, CAPITAL_MARKER } from '@/lib/colonialCapitalMarkers';
import GalaxyPirates from './GalaxyPirates';
import GalaxyScouts from './GalaxyScouts';
import { flotillaMapFleet, type Operations } from '@/lib/colonialFlotillas';
import GalaxyCombatBeacon from './GalaxyCombatBeacon';
import type { Exploration } from '@/lib/colonialExploration';
import { galaxyStarSprite } from '@/lib/colonialGalaxyVolume';
import GalaxyAtmosphere from './GalaxyAtmosphere';
import GalaxySky from './GalaxySky';
import GalaxyFleetRoute from './GalaxyFleetRoute';
import type { Fleet } from '@/lib/colonialFleet';
import { ownershipCameraPose } from '@/lib/colonialGalaxyCamera';
import SectorOverlay from './SectorOverlay';
import type { RegionControl } from '@/lib/colonialSectors';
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
import { OrbitControls, Html, Line } from '@react-three/drei';
import {
  Color,
  Vector3,
  BufferGeometry,
  Float32BufferAttribute,
  DataTexture,
  RGBAFormat,
  LinearFilter,
  type Intersection,
} from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { type InfluenceRegion } from '@/lib/colonialGalaxyInfluence';
import {
  GALAXY,
  GALAXY_ROUTES,
  CORE_ROUTES,
  ARM_CROSSINGS,
  CORE_ID,
  systemName,
  systemPosition,
  SPECIAL_POINTS,
  type PublicSector,
} from '@/lib/colonialGalaxy';
import SpecialPlaceIcon from './SpecialPlaceIcon';
import {
  SPECIAL_SYSTEMS,
  SPECIAL_MARKERS,
  visibleSpecialMarkers,
} from '@/lib/colonialGalaxySpecialMarkers';
import { FACTION_COLORS, NEUTRAL_COLOR } from './galaxyPalette';
export type MapCommand = {
  kind: 'in' | 'out' | 'reset' | 'focus' | 'home' | 'left' | 'right' | 'up' | 'down';
  sequence: number;
};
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
const POSITIONS = GALAXY.map((s) => systemPosition(s.id));
function closestPoint(hits: Intersection[]) {
  return hits.reduce<Intersection | undefined>(
    (best, hit) =>
      hit.index !== undefined &&
      (!best || (hit.distanceToRay ?? Infinity) < (best.distanceToRay ?? Infinity))
        ? hit
        : best,
    undefined,
  )?.index;
}
function Systems({
  sprite,
  sectors,
  visibility,
  onSelect,
  onHover,
}: {
  sprite: DataTexture;
  sectors: PublicSector[];
  visibility: ReadonlySet<number>;
  onSelect: (id: number) => void;
  onHover: (id: number | null) => void;
}) {
  const ids = useMemo(() => [...visibility].sort((a, b) => a - b), [visibility]);
  const positions = useMemo(() => new Float32Array(ids.flatMap((id) => POSITIONS[id])), [ids]);
  const colors = useMemo(() => {
    const result = new Float32Array(ids.length * 3);
    const color = new Color();
    for (let index = 0; index < ids.length; index++) {
      const s = GALAXY[ids[index]];
      const state = sectors[s.id];
      color.set(
        state?.relation !== 'neutral'
          ? state?.realm?.identity.color ?? FACTION_COLORS[state?.color ?? NEUTRAL_COLOR]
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
      color.toArray(result, index * 3);
    }
    return result;
  }, [sectors, ids]);
  return (
    <points
      renderOrder={3}
      onClick={(e) => {
        const index = closestPoint(e.intersections);
        const id = index === undefined ? undefined : ids[index];
        if (id !== undefined) {
          e.stopPropagation();
          onSelect(id);
        }
      }}
      onPointerMove={(e) => {
        e.stopPropagation();
        const index = closestPoint(e.intersections);
        onHover(index === undefined ? null : ids[index]);
      }}
      onPointerOut={() => onHover(null)}
    >
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
        <bufferAttribute attach="attributes-color" args={[colors, 3]} />
      </bufferGeometry>
      <pointsMaterial
        size={0.48}
        map={sprite}
        alphaTest={0.015}
        transparent
        depthWrite={false}
        vertexColors
        sizeAttenuation
        toneMapped={false}
      />
    </points>
  );
}
const territoryVertex = `varying vec3 vNormal;varying vec3 vView;
void main(){vec4 p=modelViewMatrix*vec4(position,1.);vNormal=normalize(normalMatrix*normal);vView=-p.xyz;gl_Position=projectionMatrix*p;}`;
const territoryFragment = `uniform vec3 color;varying vec3 vNormal;varying vec3 vView;
void main(){float facing=max(0.,dot(normalize(vNormal),normalize(vView)));float rim=pow(1.-facing,2.);
float fade=smoothstep(.5,4.,length(vView));
gl_FragColor=vec4(color*(.8+.2*facing)+color*rim*.18,(.10+.32*rim)*fade);
#include <colorspace_fragment>
}`;
function TerritorySurface({ region }: { region: InfluenceRegion }) {
  const geometry = useMemo(() => {
    const raw = new BufferGeometry();
    raw.setAttribute('position', new Float32BufferAttribute(region.vertices, 3));
    const merged = mergeVertices(raw, 0.0001);
    raw.dispose();
    merged.computeVertexNormals();
    return merged;
  }, [region.vertices]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const uniforms = useMemo(
    () => ({ color: { value: new Color(region.realm?.identity.color ?? FACTION_COLORS[region.color]) } }),
    [region.color,region.realm?.identity.color],
  );
  return (
    <mesh geometry={geometry} raycast={() => null} renderOrder={1}>
      <shaderMaterial
        vertexShader={territoryVertex}
        fragmentShader={territoryFragment}
        uniforms={uniforms}
        transparent
        depthWrite={false}
        toneMapped={false}
      />
    </mesh>
  );
}
function Influence({ regions, labels }: { regions: InfluenceRegion[]; labels: boolean }) {
  return (
    <>
      {regions.map((region) => (
        <group key={region.key}>
          <TerritorySurface region={region} />
          {labels &&
            region.labels.slice(0, 1).map((label) => (
              <Html
                key={label.id}
                position={[label.x / 14, GALAXY[label.id].height + 2, label.y / 14]}
                center
                zIndexRange={region.realm ? [5, 4] : [2, 0]}
                style={{ pointerEvents: 'none' }}
              >
                <span
                  style={{
                    display: 'block',
                    transform: region.realm ? 'translateY(-90px)' : 'translateY(-20px)',
                    fontSize: 11,
                    fontWeight: 700,
                    color: region.realm?.identity.color ?? FACTION_COLORS[label.color],
                    background: '#141719e8',
                    border: `1px solid ${region.realm?.identity.color ?? FACTION_COLORS[label.color]}`,
                    padding: '3px 6px',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {region.realm && (
                    <RealmCrest
                      identity={region.realm.identity}
                      style={{ display: 'block', margin: '-70px auto 6px', filter: 'drop-shadow(0 4px 8px #000)' }}
                    />
                  )}
                  {label.name} · {region.count} систем
                </span>
              </Html>
            ))}
        </group>
      ))}
    </>
  );
}
function Routes({
  selected,
  lanes,
  visibility,
  sectors,
}: {
  sectors: PublicSector[];
  selected: number;
  lanes: boolean;
  visibility: ReadonlySet<number>;
}) {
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
  const colonies = useMemo(
    () =>
      GALAXY_ROUTES.filter(
        ([a, b]) =>
          visibility.has(a) &&
          visibility.has(b) &&
          sectors[a].relation !== 'neutral' &&
          sectors[b].relation !== 'neutral',
      ).flatMap(([a, b]) => [POSITIONS[a], POSITIONS[b]]),
    [sectors, visibility],
  );
  const regional = useMemo(() => {
    const center = POSITIONS[selected];
    return new Float32Array(
      GALAXY_ROUTES.filter(([a, b]) =>
        !(sectors[a].relation !== 'neutral' && sectors[b].relation !== 'neutral') &&
        [a, b].every(
          (id) =>
            visibility.has(id) &&
            (POSITIONS[id][0] - center[0]) ** 2 + (POSITIONS[id][2] - center[2]) ** 2 < 625,
        ),
      )
        .slice(0, 2400)
        .flatMap(([a, b]) => [...POSITIONS[a], ...POSITIONS[b]]),
    );
  }, [selected, visibility, sectors]);
  const core = useMemo(
    () =>
      new Float32Array(
        [...CORE_ROUTES, ...ARM_CROSSINGS]
          .filter(([a, b]) => visibility.has(a) && visibility.has(b))
          .flatMap(([a, b]) => [...POSITIONS[a], ...POSITIONS[b]]),
      ),
    [visibility],
  );
  const local = useMemo(
    () =>
      new Float32Array(
        GALAXY_ROUTES.filter(
          ([a, b]) => visibility.has(a) && visibility.has(b) && (a === selected || b === selected),
        ).flatMap(([a, b]) => [...POSITIONS[a], ...POSITIONS[b]]),
      ),
    [selected, visibility],
  );
  return (
    <>
      <Line
        points={colonies}
        segments
        lineWidth={1}
        color="#7d8b94"
        transparent
        opacity={COLONY_LINK_OPACITY.scene}
        depthWrite={false}
        raycast={() => null}
        name="permanent-colony-links"
      />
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
          <lineBasicMaterial color="#7d8b94" transparent opacity={STANDARD_ROUTE_OPACITY.scene} depthWrite={false} />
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
function Background({ sprite }: { sprite: DataTexture }) {
  const positions = useMemo(() => {
    const a = [];
    for (let i = 0; i < 18000; i++) {
      const angle = i * 2.399963;
      const r =
        i < 6000
          ? Math.pow(((i * 73) % 6000) / 6000, 0.7) * 32
          : Math.sqrt(((i * 73) % 18000) / 18000) * 170;
      a.push(Math.cos(angle) * r, Math.sin(i * 4.21) * (i < 6000 ? 6 : 0.8), Math.sin(angle) * r);
    }
    return new Float32Array(a);
  }, []);
  const colors = useMemo(() => {
    const colors = new Float32Array(positions.length),
      base = new Color('#b1b5c2');
    for (let i = 0; i < positions.length; i += 3) {
      const radius = Math.hypot(positions[i], positions[i + 2]);
      const fade = Math.max(0, Math.min(1, (180 - radius) / 45));
      base
        .clone()
        .multiplyScalar(fade * fade * (3 - 2 * fade))
        .toArray(colors, i);
    }
    return colors;
  }, [positions]);
  return (
    <>
      <points raycast={() => null} renderOrder={-2}>
        <bufferGeometry>
          <bufferAttribute attach="attributes-position" args={[positions, 3]} />
          <bufferAttribute attach="attributes-color" args={[colors, 3]} />
        </bufferGeometry>
        <pointsMaterial
          vertexColors
          map={sprite}
          alphaTest={0.015}
          size={0.22}
          transparent
          opacity={0.22}
          sizeAttenuation
          depthWrite={false}
        />
      </points>
    </>
  );
}
function Camera({
  command,
  selected,
  owned,
}: {
  command: MapCommand;
  selected: number;
  owned: number[];
}) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const { camera, invalidate, size } = useThree();
  const framed = useRef(false),
    processed = useRef(0);
  const ownedKey = owned.join(',');
  useEffect(() => {
    const c = controls.current;
    if (!c || framed.current) return;
    const pose = ownershipCameraPose(owned, selected, size.width / size.height);
    camera.position.set(...pose.position);
    c.target.set(...pose.target);
    c.update();
    invalidate();
    if (owned.length) framed.current = true;
  }, [camera, invalidate, size.width, size.height, ownedKey]); // Initial open/first ownership, not each poll or selection.
  useEffect(() => {
    const c = controls.current;
    if (!c || !command.sequence || processed.current === command.sequence) return;
    processed.current = command.sequence;
    const offset = camera.position.clone().sub(c.target);
    if (command.kind === 'reset') {
      const fit = 1 / Math.min(1, size.width / size.height);
      c.target.set(0, 0, 0);
      camera.position.set(0, 430 * fit, 150 * fit);
    } else if (command.kind === 'home') {
      const pose = ownershipCameraPose(owned, selected, size.width / size.height);
      camera.position.set(...pose.position);
      c.target.set(...pose.target);
    } else if (command.kind === 'focus') {
      c.target.set(...POSITIONS[selected]);
      offset.normalize().multiplyScalar(18);
      camera.position.copy(c.target).add(offset);
    } else if (command.kind === 'in' || command.kind === 'out') {
      const distance = Math.max(
        3,
        Math.min(1400, offset.length() * (command.kind === 'in' ? 0.75 : 1.3)),
      );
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
  visibility,
  selected,
  names,
  onSelect,
}: {
  visibility: ReadonlySet<number>;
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
      if (!visibility.has(s.id)) return [];
      point.set(...POSITIONS[s.id]).project(camera);
      if (point.z < -1 || point.z > 1) return [];
      return [
        {
          id: s.id,
          x: ((point.x + 1) * size.width) / 2,
          y: ((1 - point.y) * size.height) / 2 - 26,
        },
      ];
    });
    const ids = visibleSpecialMarkers(projected, size.width, size.height, selected).map(
      (p) => p.id,
    );
    const key = ids.join(',');
    if (key !== last.current) {
      last.current = key;
      setVisible(ids);
    }
  });
  return (
    <>
      {visible
        .filter((id) => visibility.has(id))
        .map((id) => {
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
  visibility,
  selected,
  hover,
  enabled,
  names,
}: {
  visibility: ReadonlySet<number>;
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
    return [...new Set(ids)].filter((id) => visibility.has(id));
  }, [selected, hover, enabled, near, visibility]);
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
  visibility,
  influence,
  regions = [],
  selected,
  onSelect,
  onHover,
  hover,
  command,
  labels,
  lanes,
  onFailure,
  names = {},
  fleet,
  exploration,
  megaprojects,
  operations,
  battleSystems = [],
  now = 0,
}: {
  operations?: Operations;
  battleSystems?: number[];
  fleet?: Fleet;
  exploration?: Exploration;
  megaprojects?: StateMegas;
  now?: number;
  sectors: PublicSector[];
  visibility: ReadonlySet<number>;
  influence: InfluenceRegion[];
  regions?: RegionControl[];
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
  const owned = useMemo(
    () => sectors.filter((s) => s.relation === 'own').map((s) => s.id),
    [sectors],
  );
  const sprite = useMemo(() => {
    const texture = new DataTexture(galaxyStarSprite(), 64, 64, RGBAFormat);
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }, []);
  useEffect(() => () => sprite.dispose(), [sprite]);
  return (
    <Boundary onFailure={onFailure}>
      <Canvas
        camera={{ position: [0, 430, 150], fov: 50, near: 0.1, far: 3000 }}
        dpr={[1, 1.5]}
        raycaster={{
          params: {
            Points: { threshold: 0.6 },
            Mesh: {},
            Line: { threshold: 1 },
            LOD: {},
            Sprite: {},
          },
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
          <GalaxySky />
          <Background sprite={sprite} />
          <GalaxyAtmosphere visibility={visibility} />
          {regions.length > 0 && <SectorOverlay regions={regions} />}
          <Routes sectors={sectors} selected={selected} lanes={lanes} visibility={visibility} />
          <Influence regions={influence} labels={labels} />
          <Systems
            sprite={sprite}
            visibility={visibility}
            sectors={sectors}
            onSelect={onSelect}
            onHover={onHover}
          />
          <mesh
            position={POSITIONS[selected]}
            rotation={[-Math.PI / 2, 0, 0]}
            raycast={() => null}
            renderOrder={3}
          >
            <torusGeometry args={[0.8, 0.05, 6, 32]} />
            <meshBasicMaterial color="#e67e22" toneMapped={false} transparent depthWrite={false} />
          </mesh>
          {labels && visibility.has(CORE_ID) && (
            <Html
              position={[0, 2, 0]}
              center
              zIndexRange={[2, 0]}
              style={{ pointerEvents: 'none' }}
            >
              <span
                style={{
                  color: '#dac998',
                  fontSize: 10,
                  whiteSpace: 'nowrap',
                  background: '#141719dd',
                }}
              >
                Общий центр · 10 рукавов
              </span>
            </Html>
          )}
          <SpecialPlaces
            visibility={visibility}
            selected={selected}
            names={names}
            onSelect={onSelect}
          />
          <Labels
            visibility={visibility}
            selected={selected}
            hover={hover}
            enabled={labels}
            names={names}
          />
          <GalaxyPirates sectors={sectors} selected={selected} />
          <GalaxyScouts exploration={exploration} />
          {visibleCapitalMarkers(sectors, visibility).map((capital) => {
            const star = GALAXY[capital.id];
            const title = `Столица: ${systemName(capital.id, names)} · ${capital.realm!.identity.name}`;
            return (
              <Html
                key={`capital-${capital.id}`}
                position={[star.x / 14, star.height + .6, star.y / 14]}
                center
                zIndexRange={[6, 5]}
                style={{ pointerEvents: 'none' }}
              >
                <span
                  data-map-capital={capital.id}
                  title={title}
                  style={{
                    display: 'block',
                    transform: `translate(${CAPITAL_MARKER.x}px, ${CAPITAL_MARKER.y}px)`,
                    filter: 'drop-shadow(0 2px 4px #000)',
                  }}
                >
                  <CapitalIcon title={title} />
                </span>
              </Html>
            );
          })}
          {Object.entries(megaprojects?.sites ?? {})
            .filter(
              ([id]) =>
                visibility.has(Number(id)) &&
                sectors.some((s) => s.id === Number(id) && s.relation === 'own'),
            )
            .map(([id, site]) => {
              const star = GALAXY[Number(id)];
              return (
                <group
                  key={`mega-${id}`}
                  position={[star.x / 14, star.height + 1.6, star.y / 14]}
                >
                  <Html
                    center
                    position={[0, 1.8, 0]}
                    zIndexRange={[4, 0]}
                    style={{ pointerEvents: 'none' }}
                  >
                    <span
                      data-map-mega={id}
                      title={`${MEGA_TYPES[site.type].name}${site.ready ? '' : ' · строительство'}`}
                      style={{
                        display: 'inline-flex',
                        padding: 5,
                        borderRadius: 7,
                        background: '#0a1728dd',
                        border: `1px solid ${MEGA_TYPES[site.type].color}`,
                        color: MEGA_TYPES[site.type].color,
                        opacity: site.enabled ? 1 : 0.45,
                      }}
                    >
                      <MegaIcon type={site.type} />
                    </span>
                  </Html>
                </group>
              );
            })}
          {operations?.flotillas.map((f) => (
            <GalaxyFleetRoute key={f.id} fleet={flotillaMapFleet(f)} now={now} />
          ))}
          {[
            ...new Set([
              ...battleSystems,
              ...(operations?.active.map((b) => b.target) ?? []),
            ]),
          ]
            .filter((id) => visibility.has(id))
            .map((target) => (
              <GalaxyCombatBeacon key={target} target={target} />
            ))}
          {fleet && <GalaxyFleetRoute fleet={fleet} now={now} />}
          {operations?.flotillas.map((f) => (
            <GalaxyFleetRoute key={f.id} fleet={flotillaMapFleet(f)} now={now} />
          ))}
          {[...new Set([...battleSystems, ...(operations?.active.map((b) => b.target) ?? [])])]
            .filter((id) => visibility.has(id))
            .map((target) => (
              <GalaxyCombatBeacon key={target} target={target} />
            ))}
          {fleet && <GalaxyFleetRoute fleet={fleet} now={now} />}
          <Camera command={command} selected={selected} owned={owned} />
        </Suspense>
      </Canvas>
    </Boundary>
  );
}
