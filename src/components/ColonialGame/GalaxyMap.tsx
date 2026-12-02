'use client';
import { flotillaMapFleet, type Operations } from '@/lib/colonialFlotillas';
import type { Exploration } from '@/lib/colonialExploration';
import {
  sectorControl,
  publicInfluenceRows,
  SYSTEM_REGION,
  regionVertices,
} from '@/lib/colonialSectors';
import dynamic from 'next/dynamic';
import { memo, useEffect, useMemo, useState, useRef, useId } from 'react';
import {
  GALAXY,
  GALAXY_SIZE,
  GALAXY_ARMS,
  CORE_ID,
  GALAXY_NEIGHBORS,
  systemName,
  SPECIAL_POINTS,
  type PublicSector,
} from '@/lib/colonialGalaxy';
import {
  fleetMapPose,
  fleetTravelRoute,
  fleetTravelQuote,
  fleetAway,
} from '@/lib/colonialFleetManeuvers';
import { selectedTaskForce } from '@/lib/colonialFleetOrders';
import { fleetCount, type Fleet } from '@/lib/colonialFleet';
import { ownershipOverview } from '@/lib/colonialGalaxyCamera';
import { FOG_EXTENT, FOG_RADIUS, GALAXY_DUST } from '@/lib/colonialGalaxyVisibility';
import { GALAXY_ROUTES, CORE_ROUTES, ARM_CROSSINGS } from '@/lib/colonialGalaxyMap';
import { ARM_PATHS, flatDetails, localRoutePath } from '@/lib/colonialGalaxyRender';
import { useGrowingInfluence } from './useGrowingInfluence';
import type { MapCommand } from './GalaxyScene';
import { COLONY_LINK_OPACITY, STANDARD_ROUTE_OPACITY } from '@/lib/colonialRouteStyle';
import type { StateMegas } from '@/lib/colonialStateMegas';
import { MEGA_TYPES } from '@/lib/colonialStateMegasCatalog';
import MegaIcon from './MegaIcon';
import RealmCrest from './RealmCrest';
import CapitalIcon from './CapitalIcon';
import { visibleCapitalMarkers, CAPITAL_MARKER } from '@/lib/colonialCapitalMarkers';
import { FACTION_COLORS, NEUTRAL_COLOR, PLAYER_COLORS } from './galaxyPalette';
import styles from './Galaxy.module.css';
import SpecialPlaceIcon from './SpecialPlaceIcon';
import FleetMapGlyph from './FleetMapGlyph';
import {
  SPECIAL_SYSTEMS,
  SPECIAL_MARKERS,
  visibleSpecialMarkers,
} from '@/lib/colonialGalaxySpecialMarkers';
export { FACTION_COLORS } from './galaxyPalette';
const Scene = dynamic(() => import('./GalaxyScene'), {
  ssr: false,
  loading: () => <div className={styles.sceneStatus}>Загрузка 3D-карты…</div>,
});
function GalaxyMap({
  sectors: allSectors,
  visibility,
  selected,
  onSelect,
  names = {},
  worldId,
  fleet,
  exploration,
  megaprojects,
  operations,
  battleSystems = [],
  focusRequest = 0,
  now = 0,
  onFleetMove,
}: {
  operations?: Operations;
  battleSystems?: number[];
  focusRequest?: number;
  fleet?: Fleet;
  exploration?: Exploration;
  megaprojects?: StateMegas;
  now?: number;
  onFleetMove?: (id: number) => void;
  worldId: number;
  visibility: ReadonlySet<number>;
  sectors: PublicSector[];
  names?: Record<number, string>;
  selected: number;
  onSelect: (id: number) => void;
}) {
  const displayColors = useMemo(() => {
    const colors = [...FACTION_COLORS];
    for (const s of allSectors)
      if (visibility.has(s.id) && s.relation !== 'neutral' && s.realm)
        colors[s.color] = s.realm.identity.color;
    return colors;
  }, [allSectors, visibility]);
  const uid = useId().replace(/:/g, '');
  const fogMask = `fog-mask-${uid}`,
    fogSoft = `fog-soft-${uid}`,
    dustGradient = `dust-${uid}`;
  const sectors = useMemo(
    () =>
      allSectors.map((s) =>
        visibility.has(s.id)
          ? s
          : {
              ...s,
              relation: 'neutral' as const,
              pirate: false,
              realm: undefined,
              color: NEUTRAL_COLOR,
              name: 'Неизвестная система',
              garrison: 0,
              shieldUntil: 0,
            },
      ),
    [allSectors, visibility],
  );
  const openings = useMemo(
    () =>
      [...visibility]
        .map((id) => {
          const s = GALAXY[id],
            r = FOG_RADIUS;
          return `M${s.x - r},${s.y}a${r},${r} 0 1,0 ${2 * r},0a${r},${r} 0 1,0 ${-2 * r},0`;
        })
        .join(''),
    [visibility],
  );
  const colonyLinks = useMemo(
    () =>
      GALAXY_ROUTES.filter(
        ([a, b]) =>
          visibility.has(a) &&
          visibility.has(b) &&
          sectors[a].relation !== 'neutral' &&
          sectors[b].relation !== 'neutral',
      )
        .map(([a, b]) => `M${GALAXY[a].x},${GALAXY[a].y}L${GALAXY[b].x},${GALAXY[b].y}`)
        .join(''),
    [sectors, visibility],
  );
  const corePath = useMemo(
    () =>
      [...CORE_ROUTES, ...ARM_CROSSINGS]
        .filter(([a, b]) => visibility.has(a) && visibility.has(b))
        .map(([a, b]) => `M${GALAXY[a].x},${GALAXY[a].y}L${GALAXY[b].x},${GALAXY[b].y}`)
        .join(''),
    [visibility],
  );
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [flat, setFlat] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  useEffect(() => {
    if (hover !== null && !visibility.has(hover)) setHover(null);
  }, [visibility, hover]);
  const [filter, setFilter] = useState('all');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [labels, setLabels] = useState(true);
  const [lanes, setLanes] = useState(true);
  const [sectorGrid, setSectorGrid] = useState(true);
  const regions = useMemo(
    () =>
      sectorControl(publicInfluenceRows(sectors))
        .filter((region) => region.systems.some((id) => visibility.has(id)))
        .map((region) =>
          region.systems.every((id) => visibility.has(id)) ? region : { ...region, owner: null },
        ),
    [sectors, visibility],
  );
  const selectedRegion = regions.find((s) => s.id === SYSTEM_REGION[selected]);
  const [command, setCommand] = useState<MapCommand>({
    kind: 'reset',
    sequence: 0,
  });
  const [initialView] = useState(() =>
    ownershipOverview(
      allSectors.filter((s) => s.relation === 'own').map((s) => s.id),
      selected,
    ),
  );
  const autoFramed = useRef(initialView.owned);
  const [zoom, setZoom] = useState(initialView.zoom);
  const [pan, setPan] = useState({
    x: initialView.target[0] * 14,
    y: initialView.target[2] * 14,
  });
  useEffect(() => {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      setWebgl(!!gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      setWebgl(false);
    }
  }, []);
  useEffect(() => {
    if (!focusRequest) return;
    setPan({ x: GALAXY[selected].x, y: GALAXY[selected].y });
    setZoom(10);
    setCommand((c) => ({ kind: 'focus', sequence: c.sequence + 1 }));
  }, [focusRequest]); // Explicit camera request, not every map poll.
  const owned = useMemo(
    () => sectors.filter((s) => s.relation === 'own').map((s) => s.id),
    [sectors],
  );
  useEffect(() => {
    if (autoFramed.current || !owned.length) return;
    const frame = ownershipOverview(owned, selected);
    autoFramed.current = true;
    setPan({ x: frame.target[0] * 14, y: frame.target[2] * 14 });
    setZoom(frame.zoom);
  }, [owned, selected]);
  const fleetPosition = fleet ? fleetMapPose(fleet, now) : null;
  const fleetRoute = fleet
    ? fleetTravelRoute(fleet.location ?? fleet.plan?.home ?? owned[0], selected, owned)
    : null;
  const fleetQuote =
    fleet && fleetRoute
      ? fleetTravelQuote(fleet, fleetRoute, selectedTaskForce(fleet, now).ships)
      : null;
  const frontier = useMemo(
    () =>
      new Set(
        owned
          .flatMap((id) => GALAXY_NEIGHBORS[id])
          .filter((id) => sectors[id]?.relation === 'neutral' && !GALAXY[id].gateway),
      ),
    [owned, sectors],
  );
  const index = useMemo(
    () =>
      GALAXY.map((s) =>
        `${systemName(s.id, names)} ${s.name} ${s.id + 1} ${s.gateway ? 'стартовый маяк' : s.id === CORE_ID ? 'общий центр' : ''} ${s.special ? 'бонус ' + SPECIAL_POINTS[s.special].name : ''}`.toLocaleLowerCase(
          'ru',
        ),
      ),
    [names],
  );
  const results = useMemo(() => {
    const q = query.toLocaleLowerCase('ru').trim();
    return GALAXY.filter(
      (s) =>
        visibility.has(s.id) &&
        index[s.id].includes(q) &&
        (filter === 'all' ||
          (filter === 'own' && sectors[s.id]?.relation === 'own') ||
          (filter === 'frontier' && frontier.has(s.id)) ||
          (filter === 'starts' && s.gateway)),
    );
  }, [query, index, filter, sectors, frontier, visibility]);
  const details = useMemo(
    () => flatDetails(selected, owned, pan, zoom).filter((id) => visibility.has(id)),
    [selected, owned, pan, zoom, visibility],
  );
  const routes = useMemo(
    () =>
      localRoutePath(selected, details, zoom, visibility,
        (a, b) => sectors[a].relation !== 'neutral' && sectors[b].relation !== 'neutral',
      ),
    [selected, details, zoom, visibility, sectors],
  );
  const influence = useGrowingInfluence(sectors, worldId);
  const colored = useMemo(
    () =>
      Array.from({ length: PLAYER_COLORS.length }, (_, color) =>
        sectors
          .filter((s) => visibility.has(s.id) && s.relation !== 'neutral' && s.color === color)
          .map((s) => `M${GALAXY[s.id].x},${GALAXY[s.id].y}h.01`)
          .join(''),
      ),
    [sectors],
  );
  const move = (kind: MapCommand['kind']) => {
    setCommand((c) => ({ kind, sequence: c.sequence + 1 }));
    if (kind === 'reset') {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } else if (kind === 'home') {
      const frame = ownershipOverview(owned, selected);
      setPan({ x: frame.target[0] * 14, y: frame.target[2] * 14 });
      setZoom(frame.zoom);
    } else if (kind === 'in') setZoom((z) => Math.min(64, z * 1.6));
    else if (kind === 'out') setZoom((z) => Math.max(0.7, z / 1.6));
    else if (kind === 'focus') {
      setPan({ x: GALAXY[selected].x, y: GALAXY[selected].y });
      setZoom(16);
    } else
      setPan((p) => ({
        x: p.x + (kind === 'left' ? -800 / zoom : kind === 'right' ? 800 / zoom : 0),
        y: p.y + (kind === 'up' ? -800 / zoom : kind === 'down' ? 800 / zoom : 0),
      }));
  };
  const choose = (id: number) => {
    if (!visibility.has(id)) return;
    onSelect(id);
    setCommand((c) => ({ kind: 'focus', sequence: c.sequence + 1 }));
    setPan({ x: GALAXY[id].x, y: GALAXY[id].y });
    setZoom(16);
  };
  const fallback = flat || webgl === false;
  const svgRef = useRef<SVGSVGElement>(null);
  const [flatSize, setFlatSize] = useState(500);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const measure = () => {
      const rect = svg.getBoundingClientRect();
      const size = Math.min(rect.width, rect.height);
      if (size > 0) setFlatSize(size);
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(svg);
    return () => observer.disconnect();
  }, [fallback]);
  const markerScale = 5200 / zoom / flatSize;
  const specialMarkers = useMemo(
    () =>
      visibleSpecialMarkers(
        SPECIAL_SYSTEMS.filter((s) => visibility.has(s.id)).map((s) => ({
          id: s.id,
          x: (s.x - pan.x) / markerScale + flatSize / 2,
          y: (s.y - pan.y) / markerScale + flatSize / 2 - 26,
        })),
        flatSize,
        flatSize,
        selected,
      ),
    [markerScale, pan, flatSize, selected, visibility],
  );

  return (
    <div
      className={styles.mapFrame}
      data-visible-systems={visibility.size}
      data-vision-hops="3"
      role="group"
      aria-label="Стратегическая карта галактики"
      data-map-focus={focusRequest ? selected : undefined}
    >
      <div className={styles.mapHeader}>
        <div>
          <span className={styles.mapTitle}>Галактический рубеж</span>
          <small>
            {GALAXY_SIZE} систем · {GALAXY_ARMS} рукавов ·{' '}
            {fallback ? 'резервная 2D-схема' : 'объёмная карта · гекс-секторы'} · округлые
            территории
          </small>
        </div>
        <button
          type="button"
          disabled={webgl === null || webgl === false}
          aria-pressed={!fallback}
          onClick={() => setFlat((v) => !v)}
        >
          {fallback ? 'Включить 3D' : '2D-схема'}
        </button>
      </div>
      <div className={styles.fogNotice} role="status" aria-label="Обзор карты">
        Туман войны · 3 перехода от ваших колоний
        {exploration?.surveyed.length
          ? ` · разведка: ${exploration.surveyed.length} систем, обзор +1 переход`
          : ''}{' '}
        · видно {visibility.size} / {GALAXY_SIZE} систем.
        {!owned.length && ' До первой колонии открыты только стартовые маяки для высадки.'}
      </div>
      <div className={styles.galaxyMap}>
        {webgl === null ? (
          <div className={styles.sceneStatus}>Подготовка карты…</div>
        ) : !fallback ? (
          <Scene
            megaprojects={megaprojects}
            exploration={exploration}
            fleet={fleet}
            operations={operations}
            battleSystems={battleSystems}
            now={now}
            sectors={sectors}
            visibility={visibility}
            influence={influence}
            regions={sectorGrid ? regions : []}
            names={names}
            selected={selected}
            onSelect={(id) => {
              if (visibility.has(id)) onSelect(id);
            }}
            onHover={setHover}
            hover={hover}
            command={command}
            labels={labels}
            lanes={lanes}
            onFailure={() => {
              setWebgl(false);
              setHover(null);
            }}
          />
        ) : (
          <svg
            ref={svgRef}
            role="img"
            aria-label="Резервная схема галактики"
            viewBox={`${-2600 / zoom + pan.x} ${-2600 / zoom + pan.y} ${5200 / zoom} ${5200 / zoom}`}
            preserveAspectRatio="xMidYMid meet"
            onClick={(e) => {
              const svg = e.currentTarget,
                matrix = svg.getScreenCTM();
              if (!matrix) return;
              const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
              let nearest = selected,
                distance = Infinity;
              for (const s of GALAXY) {
                if (!visibility.has(s.id)) continue;
                const d = (s.x - point.x) ** 2 + (s.y - point.y) ** 2;
                if (d < distance) {
                  distance = d;
                  nearest = s.id;
                }
              }
              if (distance < (220 / zoom) ** 2) choose(nearest);
            }}
          >
            <defs>
              {displayColors.map((color, i) => (
                <radialGradient key={i} id={`galaxy-influence-${i}`}>
                  <stop stopColor={color} stopOpacity=".2" />
                  <stop offset=".5" stopColor={color} stopOpacity=".06" />
                  <stop offset="1" stopColor={color} stopOpacity="0" />
                </radialGradient>
              ))}
            </defs>
            <defs>
              <radialGradient id="galaxy-core">
                <stop stopColor="#ffe7ad" stopOpacity=".45" />
                <stop offset=".35" stopColor="#ce9e68" stopOpacity=".15" />
                <stop offset="1" stopColor="#a4764d" stopOpacity="0" />
              </radialGradient>
            </defs>
            <ellipse
              cx="0"
              cy="0"
              rx="580"
              ry="360"
              fill="url(#galaxy-core)"
              transform="rotate(25)"
            />
            {sectorGrid &&
              regions.map((region) => (
                <polygon
                  key={`sector-${region.id}`}
                  points={regionVertices(region)
                    .map((p) => p.join(','))
                    .join(' ')}
                  fill={region.owner !== null ? displayColors[Number(region.owner)] : 'none'}
                  fillOpacity=".1"
                  stroke={region.owner !== null ? displayColors[Number(region.owner)] : '#698393'}
                  strokeOpacity={region.owner !== null ? 0.6 : 0.2}
                  strokeWidth="1"
                  vectorEffect="non-scaling-stroke"
                  pointerEvents="none"
                  data-galactic-sector={region.id}
                >
                  <title>
                    {region.name} · {region.count}/{region.systems.length} ·{' '}
                    {region.contested
                      ? 'оспаривается'
                      : region.owner !== null
                        ? 'полное влияние'
                        : 'независимый'}
                  </title>
                </polygon>
              ))}
            {influence.map((region) => (
              <g
                key={`territory${region.key}`}
                data-owner-color={region.color}
                data-influence-shape="organic"
                pointerEvents="none"
              >
                <path
                  d={region.path}
                  fill={region.realm?.identity.color ?? displayColors[region.color]}
                  fillOpacity=".16"
                  fillRule="evenodd"
                />
                <path
                  d={region.borderPath}
                  fill="none"
                  stroke={region.realm?.identity.color ?? displayColors[region.color]}
                  strokeWidth="1.5"
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            ))}
            {ARM_PATHS.map((d, i) => (
              <path
                key={i}
                d={d}
                fill="none"
                stroke={i % 2 ? '#9dbed2' : '#dfcab1'}
                strokeWidth=".85"
                strokeLinecap="round"
                opacity=".72"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            ))}
            {colored.map((d, i) => (
              <path
                key={`owned${i}`}
                d={d}
                fill="none"
                stroke={displayColors[i]}
                strokeWidth="2"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            ))}
            <path
              data-colony-links="always"
              d={colonyLinks}
              fill="none"
              stroke="#e5bd83"
              opacity={COLONY_LINK_OPACITY.svg}
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
              pointerEvents="none"
            />
            {lanes && (
              <path
                d={corePath}
                fill="none"
                stroke="#dac998"
                strokeWidth="1"
                opacity=".7"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            )}
            {lanes && (
              <path
                d={routes}
                fill="none"
                stroke="#e5bd83"
                opacity={STANDARD_ROUTE_OPACITY.svg}
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
                pointerEvents="none"
              />
            )}
            <defs>
              <radialGradient id={`fog-edge-${uid}`}>
                <stop stopColor="#080f1e" stopOpacity=".95" />
                <stop offset=".6" stopColor="#080f1e" stopOpacity=".86" />
                <stop offset="1" stopColor="#080f1e" stopOpacity="0" />
              </radialGradient>
              <filter id={fogSoft}>
                <feGaussianBlur stdDeviation="9" />
              </filter>
              <mask
                id={fogMask}
                maskUnits="userSpaceOnUse"
                x={-FOG_EXTENT}
                y={-FOG_EXTENT}
                width={2 * FOG_EXTENT}
                height={2 * FOG_EXTENT}
              >
                <rect
                  x={-FOG_EXTENT}
                  y={-FOG_EXTENT}
                  width={2 * FOG_EXTENT}
                  height={2 * FOG_EXTENT}
                  fill="white"
                />
                <path d={openings} fill="black" filter={`url(#${fogSoft})`} />
              </mask>
              <radialGradient id={dustGradient}>
                <stop stopColor="#87a2b8" stopOpacity=".12" />
                <stop offset=".5" stopColor="#a38a8c" stopOpacity=".055" />
                <stop offset="1" stopColor="#87a2b8" stopOpacity="0" />
              </radialGradient>
            </defs>
            <rect
              data-fog-layer="true"
              x={-FOG_EXTENT}
              y={-FOG_EXTENT}
              width={2 * FOG_EXTENT}
              height={2 * FOG_EXTENT}
              fill={`url(#fog-edge-${uid})`}
              mask={`url(#${fogMask})`}
              pointerEvents="none"
            />
            <g data-galaxy-dust="true" pointerEvents="none" aria-hidden="true">
              {GALAXY_DUST.map((cloud, i) => (
                <ellipse
                  key={i}
                  cx={cloud.x}
                  cy={cloud.y}
                  rx={cloud.rx}
                  ry={cloud.ry}
                  transform={`rotate(${cloud.angle} ${cloud.x} ${cloud.y})`}
                  fill={`url(#${dustGradient})`}
                />
              ))}
            </g>
            {labels &&
              influence.flatMap((region) =>
                region.labels
                  .filter((label) => visibility.has(label.id))
                  .slice(0, zoom > 3 ? 3 : 1)
                  .map((label) => (
                    <g key={`owner${label.color}/${label.id}`} pointerEvents="none">
                      <text
                        x={label.x}
                        y={label.y - 260 / zoom}
                        textAnchor="middle"
                        fill={region.realm?.identity.color ?? displayColors[label.color]}
                        stroke="#141719"
                        strokeWidth={28 / zoom}
                        paintOrder="stroke"
                        fontSize={115 / zoom}
                        pointerEvents="none"
                      >
                        {label.name} · {label.count}
                      </text>
                    </g>
                  )),
              )}
            {labels && visibility.has(CORE_ID) && (
              <text
                x="0"
                y={110 / zoom}
                textAnchor="middle"
                fill="#dac998"
                stroke="#141719"
                paintOrder="stroke"
                strokeWidth={25 / zoom}
                fontSize={110 / zoom}
                pointerEvents="none"
              >
                Общий центр · 10 рукавов
              </text>
            )}
            {details.map((id) => {
              const s = GALAXY[id];
              return (
                <g
                  key={id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(id);
                  }}
                >
                  <title>{systemName(id, names)}</title>
                  {(s.gateway || (s.special && zoom > 2)) && (
                    <circle
                      cx={s.x}
                      cy={s.y}
                      r={75 / zoom}
                      fill="none"
                      stroke={s.gateway ? '#8da78e' : '#b9a1df'}
                      strokeWidth="1"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  <circle
                    cx={s.x}
                    cy={s.y}
                    r={(selected === id ? 48 : 25) / zoom}
                    fill={
                      selected === id
                        ? '#efa954'
                        : (sectors[id]?.realm?.identity.color ?? displayColors[sectors[id]?.color ?? NEUTRAL_COLOR])
                    }
                  />
                  <circle cx={s.x} cy={s.y} r={100 / zoom} fill="transparent" />
                  {labels && selected === id && (
                    <text
                      x={s.x + 100 / zoom}
                      y={s.y - 80 / zoom}
                      fill="#eee"
                      fontSize={105 / zoom}
                    >
                      {systemName(id, names)}
                    </text>
                  )}
                </g>
              );
            })}
            {specialMarkers.map(({ id }) => {
              const s = GALAXY[id],
                type = s.special!,
                marker = SPECIAL_MARKERS[type];
              const title = `${SPECIAL_POINTS[type].name} · ${systemName(id, names)}`;
              return (
                <g
                  key={`special-${id}`}
                  data-special-marker={type}
                  data-system-id={id}
                  role="button"
                  tabIndex={0}
                  aria-label={title}
                  style={{ cursor: 'pointer' }}
                  onClick={(event) => {
                    event.stopPropagation();
                    choose(id);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      choose(id);
                    }
                  }}
                >
                  <title>{title}</title>
                  <path
                    d={`M${s.x},${s.y - 14 * markerScale}V${s.y}`}
                    stroke={marker.color}
                    strokeWidth="1"
                    vectorEffect="non-scaling-stroke"
                  />
                  <svg
                    x={s.x - 12 * markerScale}
                    y={s.y - 38 * markerScale}
                    width={24 * markerScale}
                    height={24 * markerScale}
                    viewBox="0 0 24 24"
                    aria-hidden="true"
                  >
                    <circle
                      cx="12"
                      cy="12"
                      r="11"
                      fill="#141719"
                      stroke={marker.color}
                      strokeWidth="1.4"
                    />
                    <path
                      d={marker.path}
                      transform="translate(3 3) scale(.75)"
                      fill="none"
                      stroke={marker.color}
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </g>
              );
            })}
            {sectors
              .filter((s) => s.pirate)
              .map((s) => {
                const star = GALAXY[s.id];
                return (
                  <g
                    key={`pirate-${s.id}`}
                    data-map-pirate={s.id}
                    pointerEvents="none"
                    transform={`translate(${star.x} ${star.y}) scale(${10 / zoom})`}
                  >
                    <path
                      d="M0 -15 6 -3 12 10 0 5 -12 10 -6 -3Z"
                      fill="#ee5962"
                      stroke="#ffd1bd"
                      strokeWidth=".7"
                    />
                    <path d="M-3 9v7m6-7v7" stroke="#fc997f" strokeWidth="2" />
                  </g>
                );
              })}
            {exploration?.ships
              .filter((s) => s.mode !== 'building' && visibility.has(s.location))
              .map((ship) => {
                const star = GALAXY[ship.location];
                return (
                  <g key={`scout-${ship.id}`} data-map-scout={ship.id} pointerEvents="none">
                    <g transform={`translate(${star.x} ${star.y}) scale(${12 / zoom})`}>
                      <path d="M0 -14 6 -2 11 8 0 4 -11 8 -6 -2Z" fill="#83f4ba" />
                      <circle cy="-1" r="6" stroke="#e2fff1" strokeWidth="1.3" fill="none" />
                    </g>
                    <text
                      x={star.x + 120 / zoom}
                      y={star.y + 100 / zoom}
                      fontSize={75 / zoom}
                      fill="#83f4ba"
                    >
                      ⌕ №{ship.id}
                    </text>
                  </g>
                );
              })}
            {operations?.flotillas.map((f) => {
              const pose = fleetMapPose(flotillaMapFleet(f), now);
              return pose && Object.values(f.ships).some(Boolean) ? (
                <g key={f.id} data-flotilla={f.id}>
                  {f.voyage && (
                    <polyline
                      points={f.voyage.route
                        .map((id) => `${GALAXY[id].x},${GALAXY[id].y}`)
                        .join(' ')}
                      fill="none"
                      stroke="#6fcff4"
                      strokeWidth="1.5"
                      strokeDasharray="5 4"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                  <FleetMapGlyph x={pose.x} y={pose.y} bearing={pose.bearing} scale={12 / zoom} />
                  <text x={pose.x + 130 / zoom} y={pose.y} fill="#c1e8f5" fontSize={100 / zoom}>
                    {f.name}
                  </text>
                </g>
              ) : null;
            })}
            {[...new Set([...battleSystems, ...(operations?.active.map((b) => b.target) ?? [])])]
              .filter((id) => visibility.has(id))
              .map((target) => (
                <g
                  key={target}
                  transform={`translate(${GALAXY[target].x} ${GALAXY[target].y})`}
                  aria-label="Бой в системе"
                >
                  <circle
                    className={styles.combatPulse}
                    r={160 / zoom}
                    fill="#ec685e33"
                    stroke="#ff9a71"
                    strokeWidth="2"
                    vectorEffect="non-scaling-stroke"
                  />
                  <text fill="#ffd09a" fontSize={200 / zoom} textAnchor="middle">
                    ⚔
                  </text>
                </g>
              ))}
            {fleetPosition && (
              <g data-player-flotilla="true" pointerEvents="none">
                {fleet?.voyage && (
                  <polyline
                    points={fleet.voyage.route
                      .map((id) => `${GALAXY[id].x},${GALAXY[id].y}`)
                      .join(' ')}
                    fill="none"
                    stroke="#81d5f4"
                    strokeWidth={2}
                    vectorEffect="non-scaling-stroke"
                    strokeDasharray="6 5"
                  />
                )}
                <FleetMapGlyph
                  x={fleetPosition.x}
                  y={fleetPosition.y}
                  bearing={fleetPosition.bearing}
                  scale={12 / zoom}
                />
                <text
                  x={fleetPosition.x + 130 / zoom}
                  y={fleetPosition.y}
                  fill="#95e1ff"
                  fontSize={90 / zoom}
                >
                  Флотилия
                </text>
              </g>
            )}
            {visibleCapitalMarkers(sectors, visibility).map((capital) => {
              const star = GALAXY[capital.id];
              const title = `Столица: ${systemName(capital.id, names)} · ${capital.realm!.identity.name}`;
              return (
                <g key={`capital-${capital.id}`} data-map-capital={capital.id} pointerEvents="none">
                  <line
                    x1={star.x} y1={star.y - 8 * markerScale}
                    x2={star.x + CAPITAL_MARKER.x * markerScale}
                    y2={star.y + (CAPITAL_MARKER.y + CAPITAL_MARKER.size / 2) * markerScale}
                    stroke={CAPITAL_MARKER.color} strokeOpacity=".65" strokeDasharray="3 3"
                    vectorEffect="non-scaling-stroke"
                  />
                  <CapitalIcon
                    title={title}
                    x={star.x + (CAPITAL_MARKER.x - CAPITAL_MARKER.size / 2) * markerScale}
                    y={star.y + (CAPITAL_MARKER.y - CAPITAL_MARKER.size / 2) * markerScale}
                    width={CAPITAL_MARKER.size * markerScale}
                    height={CAPITAL_MARKER.size * markerScale}
                    style={{ filter: 'drop-shadow(0 2px 4px #000)' }}
                  />
                </g>
              );
            })}
            {Object.entries(megaprojects?.sites ?? {})
              .filter(
                ([id]) =>
                  visibility.has(Number(id)) &&
                  allSectors.some((s) => s.id === Number(id) && s.relation === 'own'),
              )
              .map(([id, site]) => {
                const star = GALAXY[Number(id)];
                return (
                  <g
                    key={`mega-${id}`}
                    data-map-mega={id}
                    pointerEvents="none"
                    opacity={site.enabled ? 1 : 0.45}
                  >
                    <title>
                      {MEGA_TYPES[site.type].name}
                      {site.ready ? '' : ' · строительство'}
                    </title>
                    <line
                      x1={star.x}
                      y1={star.y - 18 * markerScale}
                      x2={star.x}
                      y2={star.y - 42 * markerScale}
                      stroke={MEGA_TYPES[site.type].color}
                      vectorEffect="non-scaling-stroke"
                    />
                    <foreignObject
                      x={star.x - 14 * markerScale}
                      y={star.y - 72 * markerScale}
                      width={28 * markerScale}
                      height={28 * markerScale}
                    >
                      <div
                        style={{
                          color: MEGA_TYPES[site.type].color,
                          background: '#0a1728',
                          borderRadius: 5,
                          display: 'grid',
                          placeItems: 'center',
                          width: '100%',
                          height: '100%',
                        }}
                      >
                        <svg viewBox="0 0 24 24" width="100%" height="100%">
                          <MegaIcon type={site.type} />
                        </svg>
                      </div>
                    </foreignObject>
                  </g>
                );
              })}
            {labels && influence.flatMap((region) =>
              region.realm ? region.labels.filter((label) => visibility.has(label.id)).slice(0, 1).map((label) => (
                <g key={`realm-crest-${region.key}`} pointerEvents="none" data-realm-slot={region.color}>
                  <line
                    x1={label.x} y1={label.y - 60 * markerScale}
                    x2={label.x} y2={label.y - 24 * markerScale}
                    stroke={region.realm!.identity.color} strokeOpacity=".7"
                    strokeDasharray="3 3" vectorEffect="non-scaling-stroke"
                  />
                  <RealmCrest
                    identity={region.realm!.identity}
                    x={label.x - 22 * markerScale} y={label.y - 108 * markerScale}
                    width={44 * markerScale} height={48 * markerScale}
                    style={{filter: 'drop-shadow(0 2px 4px #000)'}}
                  />
                </g>
              )) : [],
            )}
          </svg>
        )}
        <div className={styles.mapCaption}>
          {webgl === false
            ? 'WebGL недоступен. Поиск и все команды работают в 2D.'
            : fallback
              ? 'Плоская схема · выберите систему через поиск или на карте.'
              : 'Вращение: перетаскивание · перенос: правая кнопка / два пальца · масштаб: колесо / щипок'}
        </div>
      </div>
      <div
        aria-label="Условные обозначения особых мест"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: '8px 16px',
          padding: '8px 14px',
          fontSize: 11,
          color: '#bac0c5',
        }}
      >
        {(Object.keys(SPECIAL_MARKERS) as (keyof typeof SPECIAL_POINTS)[]).map((type) => (
          <span key={type} style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            <SpecialPlaceIcon type={type} size={20} />
            {SPECIAL_POINTS[type].name}
          </span>
        ))}
      </div>
      {fleet && onFleetMove && fleetQuote && (
        <button
          type="button"
          disabled={fleetAway(fleet, now) || !fleetCount(selectedTaskForce(fleet, now))}
          onClick={() => {
            if (
              window.confirm(
                `Перебазировать флотилию к ${systemName(selected, names)}? ${fleetQuote.cost.supplies} снабжения, ${fleetQuote.cost.credits} кредитов; ${Math.ceil(fleetQuote.duration / 1000)} сек.`,
              )
            )
              onFleetMove(selected);
          }}
        >
          ➤ Переместить флотилию в выбранную систему · {fleetRoute!.length - 1} переходов
        </button>
      )}
      <div className={styles.mapControls}>
        <div className={styles.cameraTools}>
          {(
            [
              ['in', '+', 'Приблизить карту'],
              ['out', '−', 'Отдалить карту'],
              ['reset', 'Обзор', 'Обзор галактики'],
              ['focus', 'К системе', 'Показать выбранную систему'],
              ['left', '←', 'Карта влево'],
              ['right', '→', 'Карта вправо'],
              ['up', '↑', 'Карта вверх'],
              ['down', '↓', 'Карта вниз'],
            ] as const
          ).map(([kind, label, aria]) => (
            <button type="button" key={kind} aria-label={aria} onClick={() => move(kind)}>
              {label}
            </button>
          ))}
          <button type="button" aria-pressed={sectorGrid} onClick={() => setSectorGrid((v) => !v)}>
            Секторы
          </button>
          <button type="button" aria-pressed={labels} onClick={() => setLabels((v) => !v)}>
            Имена
          </button>
          <button type="button" aria-pressed={lanes} onClick={() => setLanes((v) => !v)}>
            Пути
          </button>
        </div>
        <div className={styles.mapLegend}>
          <span>
            <i
              style={{
                background: displayColors[sectors[owned[0]]?.color ?? 0],
              }}
            />
            Ваши владения
          </span>
          <span>
            <i style={{ background: displayColors[1] }} />
            Другие командиры
          </span>
          <span>
            <i style={{ background: displayColors[NEUTRAL_COLOR] }} />
            Свободные системы
          </span>
          <span>
            <i style={{ background: '#ed4148' }} />
            Пираты
          </span>
          <span>
            <i style={{ background: '#83f4ba' }} />
            Исследователи
          </span>
        </div>
        {selectedRegion && (
          <p className={styles.mapLegend} aria-label="Сектор выбранной системы">
            {selectedRegion.name} · данные в пределах обзора ·{' '}
            {selectedRegion.contested ? 'конкурирующие стороны' : 'видимая часть сектора'}
          </p>
        )}
        <div className={styles.mapLegend} aria-label="Владельцы территорий">
          {influence.map((region) => (
            <span key={region.key} data-owner-color={region.color}>
              <i style={{ background: region.realm?.identity.color ?? displayColors[region.color] }} />
              {region.name} · {region.count} систем
            </span>
          ))}
        </div>
        <p className={styles.mapLegend}>
          ⌂ Зелёные маяки — старт новых пилотов · значки над звёздами — особые места с бонусом
          владельцу · захваты только по линиям маршрутов
        </p>
        <button type="button" disabled={!owned.length} onClick={() => move('home')}>
          К моим владениям
        </button>
        <small className={styles.catalogNote}>
          Поиск и выбор доступны только в пределах обзора; маршруты — при приближении. Названий из
          каталога: {Object.keys(names).length}. Территория показывает влияние, но не захватывает
          соседние системы.
        </small>
        <details className={styles.catalog}>
          <summary>Навигатор систем · поиск и выбор с клавиатуры</summary>
          <label>
            Поиск системы
            <input
              type="search"
              aria-label="Поиск системы"
              placeholder="Название, номер, старт, бонус…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <label>
            Показать{' '}
            <select
              aria-label="Фильтр систем"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(0);
              }}
            >
              <option value="all">Видимые системы</option>
              <option value="own">Мои владения</option>
              <option value="frontier">Соседние свободные</option>
              <option value="starts">Стартовые маяки</option>
            </select>
          </label>
          <div className={styles.systemResults}>
            {results.slice(page * 20, page * 20 + 20).map((s) => (
              <button
                type="button"
                key={s.id}
                aria-pressed={selected === s.id}
                onClick={() => choose(s.id)}
              >
                {String(s.id + 1).padStart(3, '0')} · {systemName(s.id, names)}
                {s.gateway ? ' · ⌂ Старт' : s.special ? ' · ◆ Бонус' : ''}
                <small>
                  {sectors[s.id]?.relation === 'own'
                    ? 'Ваша система'
                    : sectors[s.id]?.relation === 'rival'
                      ? 'Чужой форпост'
                      : 'Свободная система'}
                </small>
              </button>
            ))}
          </div>
          {!results.length && <p>Системы не найдены.</p>}
          <div className={styles.catalogPages}>
            <button type="button" disabled={!page} onClick={() => setPage((p) => p - 1)}>
              Назад
            </button>
            <span>
              {results.length ? `${page + 1} / ${Math.ceil(results.length / 20)}` : '0 / 0'} ·
              найдено {results.length}
            </span>
            <button
              type="button"
              disabled={(page + 1) * 20 >= results.length}
              onClick={() => setPage((p) => p + 1)}
            >
              Далее
            </button>
          </div>
        </details>
      </div>
    </div>
  );
}
export default memo(GalaxyMap);
