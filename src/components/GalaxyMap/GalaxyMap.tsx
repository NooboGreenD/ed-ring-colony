'use client';
import type { VisitedSystemsLayer } from '@/hooks/useVisitedSystems';
import { VisitedSystemCard } from './VisitedSystemCard';
import { IconMapPin, IconPlane, IconGlobe, IconRefresh, IconCircleFill, IconExternalLink } from '@/components/Icons';
import { useState, useId, useCallback, useEffect, Suspense, useMemo, useRef } from 'react';
import Link from 'next/link';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import type { Hub, RouteSystem } from '@/types/hub';
import type { AtlasCandidate } from '@/types/atlas';
import { eliteToThreeCentered } from '@/lib/ed3dCanon';
import { useI18n, type TranslationParams } from '@/lib/i18n/I18nContext';
import { NEBULA_KIND_KEYS } from '@/lib/i18n/nebulaLabels';
import { gameLabel, POWER_STATE_KEYS } from '@/lib/i18n/gameLabels';
import { systemNameKey } from '@/lib/systemProgress';
import { lastBuildTarget, mapLayerDefaults, mapSystemStatus, type MapStatus } from '@/lib/mapLayerDefaults';
import type { MarketResult } from './MarketResultMarkers';
import { useAtlasSearchProgress, useAtlasSearchResult } from '@/hooks/useAtlasSearchProgress';
import { clearAtlasSearchResult } from '@/lib/atlasSearchProgress';
import { loadAllSystemsData } from './AllSystemsPoints';
import { NebulaCard } from './NebulaCard';
import { NEBULA_KIND_ORDER, NEBULA_SHORT_KEYS, NEBULA_KIND_UI_COLOR } from './NebulaField';
import { GALAXY_NEBULAE, NEBULA_KIND_LABELS, type GalaxyNebula, type NebulaKind } from '@/lib/galaxyNebulae';
import { catalogNote, fetchGalaxyCatalogStatus } from '@/lib/galaxyCatalogStatus';
import { useSystemAutocomplete, type SystemSuggestion } from '@/hooks/useSystemAutocomplete';
import { carrierHistoryShown, type CarrierSystemGroup, type MapPoint } from '@/lib/carrierMap';
import { useCarrierLayer, type CarrierLayer } from '@/hooks/useCarrierLayer';
import { CarrierLayerControls } from './CarrierLayerControls';
import { GalaxyScene } from './GalaxyScene';
import type { FocusTarget } from './GalaxyScene';
import { DetentionCard } from './DetentionCard';
import type { DetentionLayer } from '@/hooks/useDetentionLayer';
import { CarrierSystemCard } from './CarrierSystemCard';
import { PowerplaySystemCard } from './PowerplaySystemCard';
import { FactionSystemCard } from './FactionSystemCard';
import { PowerplayGlyph } from './PowerplayGlyph';
import { POWERPLAY_STATE_LABEL, powerInfo, powerplayInfluenceAt, type PowerplaySystem } from '@/lib/powerplay';
import { BGS_ALLEGIANCE_COLOR, allegianceLabel, formatInfluence, type BgsMapPoint } from '@/lib/bgs';
import {
  POINTS_BYTES_PER_POINT,
  POINTS_HEADER_SIZE,
  STAR_CLASS_COLORS,
  STAR_CLASS_LABELS,
  STAR_CLASS_LIST,
  type AllSystemsData,
} from '@/lib/galaxySystems';

/**
 * Слой показывает столько точек, сколько позволил лимит бакета при сборке, —
 * поэтому размер и количество в подписи берутся из загруженного файла, а не
 * из константы в коде (раньше здесь стояло «~35 МБ», и оно расходилось).
 */
type TFn = (key: string, params?: TranslationParams) => string;

function formatPointCount(count: number, t: TFn): string {
  return count >= 1_000_000
    ? t('gmap.pointMillions', { value: (count / 1_000_000).toFixed(2) })
    : t('gmap.pointThousands', { value: Math.round(count / 1000) });
}

function formatMegabytes(bytes: number, t: TFn): string {
  return t('gmap.megabytes', { value: (bytes / (1024 * 1024)).toFixed(1) });
}

type StatusFilters = Record<MapStatus, boolean>;

type CoordinateSystem = {
  system_name: string;
  x?: number | null;
  y?: number | null;
  z?: number | null;
};

function hasCoordinates(item: CoordinateSystem): item is CoordinateSystem & { x: number; y: number; z: number } {
  return Number.isFinite(item.x) && Number.isFinite(item.y) && Number.isFinite(item.z);
}

/** Правило статуса живёт в `mapLayerDefaults.ts` — там же, где выбор кнопки. */
const mapStatus = mapSystemStatus;

/** Render a physical system only once even if a legacy route contains duplicates. */
function uniqueBySystemName<T extends CoordinateSystem>(items: T[]): T[] {
  const byName = new Map<string, T>();

  for (const item of items) {
    const key = systemNameKey(item.system_name);
    if (!key) continue;

    const current = byName.get(key);
    if (!current) {
      byName.set(key, item);
      continue;
    }

    // Prefer a record with coordinates, then the lower route order. It keeps a
    // map point stable while still repairing a duplicate/partial row.
    const shouldReplace = (!hasCoordinates(current) && hasCoordinates(item))
      || (
        hasCoordinates(current) === hasCoordinates(item)
        && typeof (item as any).sort_order === 'number'
        && typeof (current as any).sort_order === 'number'
        && (item as any).sort_order < (current as any).sort_order
      );
    if (shouldReplace) byName.set(key, item);
  }

  return Array.from(byName.values());
}

function formatCoordinate(value: unknown): string {
  const n = typeof value === 'number' ? value : typeof value === 'string' && value.trim() !== '' ? Number(value) : NaN;
  return Number.isFinite(n) ? n.toFixed(1) : '?';
}

type GalaxyPick = {
  id64: string;
  name: string;
  x: number;
  y: number;
  z: number;
  main_star: string | null;
  star_type: string;
  star_giant_class: string | null;
  needs_permit: boolean | null;
  distance_from_sols: number | null;
  distance_from_sgra: number | null;
  source?: 'spansh' | 'edsm';
};

/**
 * Подсказки приходят из общего хука Atlas (каталог Spansh → EDSM). Поля вроде
 * `id64` там строковые, а карте нужен собственный строгий тип GalaxyPick.
 */
function suggestionToPick(system: SystemSuggestion): GalaxyPick {
  return {
    id64: system.id64 ?? '',
    name: system.name,
    x: system.x ?? 0,
    y: system.y ?? 0,
    z: system.z ?? 0,
    main_star: system.main_star ?? null,
    star_type: system.star_type ?? '',
    star_giant_class: null,
    needs_permit: system.needs_permit ?? null,
    distance_from_sols: system.distance_from_sols ?? null,
    distance_from_sgra: system.distance_from_sgra ?? null,
    source: system.source === 'catalog' ? 'spansh' : 'edsm',
  };
}

const ALL_CLASS_MASK = (1 << STAR_CLASS_LIST.length) - 1;
const EXOTIC_CLASSES = new Set([
  'brown_dwarf', 'neutron', 'black_hole', 'white_dwarf', 'wolf_rayet',
  'herbig_ae_be', 't_tauri', 'carbon', 's_type', 'ms_type',
]);
const EXOTIC_CLASS_MASK = STAR_CLASS_LIST.reduce(
  (mask, cls, index) => (EXOTIC_CLASSES.has(cls) ? mask | (1 << index) : mask),
  0,
);

function cssColor(rgb: [number, number, number]): string {
  return `rgb(${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)})`;
}

function formatProgress(value: unknown): string {
  return typeof value === 'number' && Number.isFinite(value)
    ? value.toLocaleString('ru-RU', { maximumFractionDigits: 2 })
    : '0';
}

/**
 * Слой «PowerPlay» (вкладка Atlas). Данные, фильтр и выбор живут на странице
 * (`useAtlasPowerplay`): карта рисует отфильтрованные системы, сообщает о клике
 * по ним и показывает карточку выбранной.
 */
export interface GalaxyMapPowerplay {
  visible: boolean;
  /** Системы после фильтра вкладки — то, что на карте. */
  systems: PowerplaySystem[];
  /** Все системы набора: зоны влияния в карточке считаются по ним. */
  allSystems: PowerplaySystem[];
  selected: PowerplaySystem | null;
  onSelect: (system: PowerplaySystem | null) => void;
  onVisibleChange?: (visible: boolean) => void;
  status?: 'idle' | 'loading' | 'ready' | 'empty' | 'error';
  /** «Показать целиком»: новый `id` — новый подлёт камеры к центру набора. */
  overviewRequest?: { id: number; view: { x: number; y: number; z: number; radius: number } } | null;
  /** Клик по системе-ссылке в карточке (зоны влияния): открыть её или подвести камеру. */
  onShowSystem?: (ref: { id64?: string | null; name: string }) => void;
}

const NO_POWERPLAY_SYSTEMS: PowerplaySystem[] = [];

/**
 * Слой «Фракции» (вкладка Atlas): данные, фильтр и выбранные фракции живут на
 * странице (`useAtlasFactions`); карта рисует готовые точки, сообщает о клике
 * и показывает карточку выбранной системы.
 */
export interface GalaxyMapFactions {
  visible: boolean;
  /** Что на карте: населённые системы или системы выбранных фракций. */
  points: BgsMapPoint[];
  /** Сколько систем слоя на карте (без фоновых точек) — для переключателя в панели слоёв. */
  count: number;
  selected: BgsMapPoint | null;
  onSelect: (point: BgsMapPoint | null) => void;
  onVisibleChange?: (visible: boolean) => void;
  status?: 'idle' | 'loading' | 'ready' | 'empty' | 'error';
  /** Выбрано фракций (0 — показаны все населённые системы). */
  selectedCount: number;
  /** Цвета выбранных фракций: id → цвет (карточка отмечает их в списке). */
  selectedColors: ReadonlyMap<number, string>;
  onAddFaction?: (faction: { id: number; name: string; allegiance?: string | null }) => void;
  onRemoveFaction?: (id: number) => void;
  overviewRequest?: { id: number; view: { x: number; y: number; z: number; radius: number } } | null;
}

const NO_FACTION_POINTS: BgsMapPoint[] = [];

export interface GalaxyMapProps {
  focusSystem?: { name: string; x: number; y: number; z: number } | null;
  atlasCandidates?: AtlasCandidate[];
  squadronRouteSystems?: RouteSystem[];
  showOnlyMainRoute?: boolean;
  noMarketSystems?: Array<{ system_name: string; x: number; y: number; z: number }>;
  marketResults?: MarketResult[];
  powerplay?: GalaxyMapPowerplay | null;
  factions?: GalaxyMapFactions | null;
  /**
   * Слой «Авианосцы» снаружи (Atlas: фильтр живёт во вкладке «Авианосцы»).
   * Не передан — карта ведёт слой сама и показывает панель в своих слоях
   * (`/map`).
   */
  carriers?: CarrierLayer | null;
  detention?: DetentionLayer | null;
  visited?: VisitedSystemsLayer | null;
}

export default function GalaxyMap({
  atlasCandidates = [],
  squadronRouteSystems = [],
  showOnlyMainRoute = false,
  noMarketSystems = [],
  marketResults = [],
  focusSystem = null,
  powerplay = null,
  factions = null,
  carriers: carrierLayerProp = null,
  detention = null,
  visited = null,
}: GalaxyMapProps) {
  const { t, locale } = useI18n();
  // Прогресс любого поисковика Atlas (миры, маршрут, кольцо, рынок) приходит из
  // общего канала: карта показывает сам процесс, а не только результат.
  const searchProgress = useAtlasSearchProgress();
  // Итог поиска закреплён отдельно: кольцо/маршрут остаются на карте после
  // того, как оверлей прогресса погас, пока пользователь их не уберёт.
  const searchResult = useAtlasSearchResult();
  const showSearchResult = searchResult != null && !searchProgress.active;
  const [hubs, setHubs] = useState<Hub[]>([]);
  const [allRouteSystems, setAllRouteSystems] = useState<RouteSystem[]>([]);
  const [pilots, setPilots] = useState<any[]>([]);
  const [selectedHub, setSelectedHub] = useState<Hub | null>(null);
  const [selectedRouteSystem, setSelectedRouteSystem] = useState<RouteSystem | null>(null);
  const [systemSearch, setSystemSearch] = useState('');
  // Подсказки систем — общий хук Atlas: кэш, отмена устаревших запросов и
  // откат на EDSM, если каталог пуст. Раньше у карты был свой дубликат fetch.
  const { suggestions: systemSuggestions } = useSystemAutocomplete(systemSearch, { limit: 8 });
  const suggestions = useMemo<GalaxyPick[]>(
    () => systemSuggestions.map(suggestionToPick),
    [systemSuggestions],
  );
  const [systemSearchLoading, setSystemSearchLoading] = useState(false);
  const [systemSearchError, setSystemSearchError] = useState('');
  const [selectedAtlasCandidate, setSelectedAtlasCandidate] = useState<AtlasCandidate | null>(null);
  const [selectedPilot, setSelectedPilot] = useState<any | null>(null);
  const [focusTarget, setFocusTarget] = useState<THREE.Vector3 | null>(null);
  // Выбор в слое PowerPlay принадлежит странице: обработчики ниже созданы один
  // раз, поэтому свежий колбэк берётся из ref.
  const powerplayRef = useRef<GalaxyMapPowerplay | null>(powerplay);
  powerplayRef.current = powerplay;
  const clearPowerplaySelection = useCallback(() => {
    if (powerplayRef.current?.selected) powerplayRef.current.onSelect(null);
  }, []);
  // То же для слоя «Фракции»: выбор системы принадлежит странице.
  const factionsRef = useRef<GalaxyMapFactions | null>(factions);
  factionsRef.current = factions;
  const clearFactionSelection = useCallback(() => {
    if (factionsRef.current?.selected) factionsRef.current.onSelect(null);
  }, []);
  const visitedRef=useRef(visited);visitedRef.current=visited;
  const clearVisitedSelection=useCallback(()=>{if(visitedRef.current?.selected)visitedRef.current.select(null);},[]);
  const detentionRef=useRef(detention);detentionRef.current=detention;
  const clearDetentionSelection=useCallback(()=>{if(detentionRef.current?.selected)detentionRef.current.select(null);},[]);
  /** Выбор в слоях страницы (PowerPlay, фракции) — сбросить разом. */
  const clearLayerSelections = useCallback(() => {
    clearPowerplaySelection();
    clearFactionSelection();
    clearDetentionSelection();
    clearVisitedSelection();
  }, [clearFactionSelection, clearPowerplaySelection, clearDetentionSelection, clearVisitedSelection]);
  useEffect(() => {
    if (focusSystem && [focusSystem.x, focusSystem.y, focusSystem.z].every(Number.isFinite)) {
      setFocusTarget(eliteToThreeCentered(focusSystem));
    }
  }, [focusSystem]);
  const [resetCamera, setResetCamera] = useState(0);

  // Layer filters. In the old map the "known systems" checkbox hid markers
  // but not the orange line, while it also unexpectedly hid Atlas/pilots.
  const [mobileControlsOpen, setMobileControlsOpen] = useState(false);
  const controlsId = useId();
  // Atlas открывается почти пустым (10.11.2026): по умолчанию видны только
  // имена и границы секторов, оранжевый пояс и туманности — остальные слои
  // включаются в панели. Компактная «Карта кольца» (`/map`) показывает
  // маршрут сразу: это её единственный смысл.
  const layerDefaults = useMemo(() => mapLayerDefaults(showOnlyMainRoute), [showOnlyMainRoute]);
  const [showKnownSystems, setShowKnownSystems] = useState(layerDefaults.knownSystems);
  const [showProjectRoute, setShowProjectRoute] = useState(layerDefaults.projectRoute);
  const [showAtlasCandidates, setShowAtlasCandidates] = useState(layerDefaults.atlasCandidates);
  const [showPilots, setShowPilots] = useState(layerDefaults.pilots);
  const [showMarketResults, setShowMarketResults] = useState(layerDefaults.marketResults);
  const [showNoMarketSystems, setShowNoMarketSystems] = useState(layerDefaults.noMarketSystems);
  const [showRegionLabels, setShowRegionLabels] = useState(layerDefaults.regionLabels);
  const [showRegionBoundaries, setShowRegionBoundaries] = useState(layerDefaults.regionBoundaries);
  const [showNebulae, setShowNebulae] = useState(layerDefaults.nebulae);
  const [showNebulaLabels, setShowNebulaLabels] = useState(true);
  const [nebulaKinds, setNebulaKinds] = useState<NebulaKind[]>(NEBULA_KIND_ORDER);
  const [selectedNebula, setSelectedNebula] = useState<GalaxyNebula | null>(null);
  const [showRingZone, setShowRingZone] = useState(layerDefaults.ringZone);
  // Экспериментальный слой «все системы» (данные: Spansh-дамп в БД).
  const [showAllSystems, setShowAllSystems] = useState(false);
  const [allSystemsData, setAllSystemsData] = useState<AllSystemsData | null>(null);
  const [allSystemsLoading, setAllSystemsLoading] = useState(false);
  const [allSystemsError, setAllSystemsError] = useState('');
  const [allSystemsInfo, setAllSystemsInfo] = useState('');
  const [galaxyPick, setGalaxyPick] = useState<GalaxyPick | null>(null);
  const [classMask, setClassMask] = useState(ALL_CLASS_MASK);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestIndex, setSuggestIndex] = useState(0);
  const [statusFilters, setStatusFilters] = useState<StatusFilters>({
    planned: true,
    building: true,
    done: true,
  });
  const compactMap = showOnlyMainRoute;
  const allSystemsNote = allSystemsData
    ? t('gmap.allSystemsNote', {
      points: formatPointCount(allSystemsData.count, t),
      size: formatMegabytes(POINTS_HEADER_SIZE + allSystemsData.count * POINTS_BYTES_PER_POINT, t),
    })
    : t('gmap.allSystemsNoteFallback');

  // Ленивая загрузка облака точек (размер = лимит бакета ∩ бюджет файла).
  // Сначала спрашиваем статус каталога:
  // пока таблица пуста или идёт импорт, тянуть бинарник бессмысленно — вместо
  // 404 в консоли показываем, что именно происходит и где это исправить.
  useEffect(() => {
    if (!showAllSystems || allSystemsData) return;
    let cancelled = false;
    let timer: number | undefined;

    const attempt = async () => {
      setAllSystemsLoading(true);
      let retry = false;
      try {
        const status = await fetchGalaxyCatalogStatus();
        if (cancelled) return;
        const note = catalogNote(status);
        setAllSystemsError(note.error);
        setAllSystemsInfo(note.info);
        retry = note.retry;
        if (status.points.available) {
          const data = await loadAllSystemsData();
          if (!cancelled) {
            setAllSystemsData(data);
            setAllSystemsError('');
            setAllSystemsInfo('');
          }
          return;
        }
      } catch (err: any) {
        if (!cancelled) setAllSystemsError(err?.message || t('gmap.errAllSystems'));
      } finally {
        if (!cancelled) setAllSystemsLoading(false);
      }
      // Импорт идёт фоном: раз в 20 секунд проверяем, не пора ли грузить облако.
      if (!cancelled && retry) timer = window.setTimeout(attempt, 20_000);
    };

    void attempt();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [showAllSystems, allSystemsData]);


  useEffect(() => {
    setSuggestIndex(0);
    setSuggestOpen(suggestions.length > 0);
  }, [suggestions]);

  useEffect(() => {
    const loadHubs = async () => {
      try {
        const response = await fetch(`/api/hubs?t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        setHubs(data.hubs || []);
      } catch {
        // Keep the last successful map state while a polling request fails.
      }
    };

    void loadHubs();
    const interval = window.setInterval(loadHubs, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const loadRoute = async () => {
      try {
        const response = await fetch(`/api/route?t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        setAllRouteSystems(data.points || []);
      } catch {
        // Keep the last successful map state while a polling request fails.
      }
    };

    void loadRoute();
    const interval = window.setInterval(loadRoute, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    const loadPilots = async () => {
      try {
        const response = await fetch(`/api/map/pilots?t=${Date.now()}`, { cache: 'no-store' });
        if (!response.ok) return;
        const data = await response.json();
        setPilots(data.pilots || []);
      } catch {
        // Pilots are an optional layer; a failure should not break the map.
      }
    };

    void loadPilots();
    const interval = window.setInterval(loadPilots, 30_000);
    return () => window.clearInterval(interval);
  }, []);

  // Слой «Авианосцы»: в Atlas его фильтр живёт во вкладке, поэтому состояние
  // приходит сверху; в компактной карте карта ведёт слой сама.

  const ownCarrierLayer = useCarrierLayer({ enabled: !carrierLayerProp });
  const carrierLayer = carrierLayerProp ?? ownCarrierLayer;
  const {
    show: showCarriers,
    setShow: setShowCarriers,
    filter: carrierFilter,
    setFilter: setCarrierFilter,
    counts: carrierCounts,
    visibleCarriers,
    groups: carrierGroups,
    status: carriersStatus,
    signedIn: carriersSignedIn,
    directory: carrierDirectory,
    selectedGroup: selectedCarrierGroup,
    selectedKey: selectedCarrierKey,
    selectGroup: selectCarrierGroup,
  } = carrierLayer;
  // «История недели» — переключатель фильтра: гасит только линии выполненных
  // прыжков, носители и заказы остаются на карте.
  const carrierHistory = carrierHistoryShown(carrierFilter);
  const setSelectedCarrierKey = useCallback((key: string | null) => {
    // Сброс выбора (клик по пустому месту, другая карточка) — без камеры.
    if (key == null) selectCarrierGroup(null);
  }, [selectCarrierGroup]);

  const uniqueRouteSystems = useMemo(
    () => uniqueBySystemName(allRouteSystems).filter(hasCoordinates) as RouteSystem[],
    [allRouteSystems],
  );
  const uniqueHubs = useMemo(
    () => uniqueBySystemName(hubs).filter(hasCoordinates) as Hub[],
    [hubs],
  );
  const hubSystemNames = useMemo(
    () => new Set(uniqueHubs.map((hub) => systemNameKey(hub.system_name))),
    [uniqueHubs],
  );
  const knownSystemNames = useMemo(
    () => new Set([
      ...uniqueRouteSystems.map((system) => systemNameKey(system.system_name)),
      ...uniqueHubs.map((hub) => systemNameKey(hub.system_name)),
    ]),
    [uniqueRouteSystems, uniqueHubs],
  );

  // A hub is already a clickable known-system marker. Do not place a second
  // route sphere at exactly the same location, which caused duplicate pointer
  // events and additive glow/scale on one dot.
  const routeMarkerSystems = useMemo(
    () => uniqueRouteSystems.filter((system) => !hubSystemNames.has(systemNameKey(system.system_name))),
    [uniqueRouteSystems, hubSystemNames],
  );
  const visibleRouteMarkers = useMemo(
    () => routeMarkerSystems
      .filter((system) => statusFilters[mapStatus(system)])
      .map((system) => ({ ...system, status: mapStatus(system) })),
    [routeMarkerSystems, statusFilters],
  );
  const visibleHubs = useMemo(
    () => uniqueHubs
      .filter((hub) => statusFilters[mapStatus(hub)])
      .map((hub) => ({ ...hub, status: mapStatus(hub) })),
    [uniqueHubs, statusFilters],
  );
  const uniqueProjectRoute = useMemo(
    () => uniqueBySystemName(squadronRouteSystems).filter(hasCoordinates) as RouteSystem[],
    [squadronRouteSystems],
  );

  // Market-search overlays are informational only. When their system is
  // already represented by a route/hub marker, omit the duplicate visual dot.
  // Most importantly, never render a result without coordinates at [0,0,0].
  const visibleMarketResults = useMemo(
    () => uniqueBySystemName(marketResults)
      .filter(hasCoordinates)
      .filter((result) => !knownSystemNames.has(systemNameKey(result.system_name))) as MarketResult[],
    [marketResults, knownSystemNames],
  );
  const visibleNoMarketSystems = useMemo(
    () => uniqueBySystemName(noMarketSystems)
      .filter(hasCoordinates)
      .filter((system) => !knownSystemNames.has(systemNameKey(system.system_name))) as Array<{ system_name: string; x: number; y: number; z: number }>,
    [noMarketSystems, knownSystemNames],
  );

  // Polling replaces data objects every 30 seconds. Refresh a selected item
  // from the visible source so the detail card cannot retain an older Raven
  // percentage/status, and close it when a filter removes its marker.
  useEffect(() => {
    setSelectedHub((selected) => {
      if (!selected) return selected;
      if (!showKnownSystems) return null;
      return visibleHubs.find((hub) => hub.id === selected.id) || null;
    });
    setSelectedRouteSystem((selected) => {
      if (!selected) return selected;
      if (!showKnownSystems) return null;
      return visibleRouteMarkers.find((system) => system.id === selected.id) || null;
    });
  }, [showKnownSystems, visibleHubs, visibleRouteMarkers]);

  useEffect(() => {
    setSelectedAtlasCandidate((selected) => {
      if (!selected) return selected;
      if (compactMap || !showAtlasCandidates) return null;
      return atlasCandidates.find((candidate) => candidate.id === selected.id) || null;
    });
  }, [atlasCandidates, compactMap, showAtlasCandidates]);

  useEffect(() => {
    setSelectedPilot((selected: any) => {
      if (!selected) return selected;
      if (compactMap || !showPilots) return null;
      return pilots.find((pilot) => pilot.user_id === selected.user_id) || null;
    });
  }, [pilots, compactMap, showPilots]);

  // Фильтр или опрос убрали систему с носителями — карточка закрывается.
  useEffect(() => {
    if (selectedCarrierKey && !selectedCarrierGroup) setSelectedCarrierKey(null);
  }, [selectedCarrierKey, selectedCarrierGroup]);

  const handleSelectHub = useCallback((hub: Hub | null) => {
    clearLayerSelections();
    setSelectedNebula(null);
    setSelectedCarrierKey(null);
    setSelectedHub(hub);
    setSelectedRouteSystem(null);
    setSelectedAtlasCandidate(null);
    setSelectedPilot(null);
    setGalaxyPick(null);
    if (hub) setFocusTarget(eliteToThreeCentered(hub));
  }, [clearLayerSelections]);

  const handleSelectRouteSystem = useCallback((point: RouteSystem | null) => {
    clearLayerSelections();
    setSelectedNebula(null);
    setSelectedCarrierKey(null);
    setSelectedRouteSystem(point);
    setSelectedHub(null);
    setSelectedAtlasCandidate(null);
    setSelectedPilot(null);
    setGalaxyPick(null);
    if (point) setFocusTarget(eliteToThreeCentered(point));
  }, [clearLayerSelections]);

  const handleSelectAtlasCandidate = useCallback((candidate: AtlasCandidate | null) => {
    clearLayerSelections();
    setSelectedNebula(null);
    setSelectedCarrierKey(null);
    setSelectedAtlasCandidate(candidate);
    setSelectedHub(null);
    setSelectedRouteSystem(null);
    setSelectedPilot(null);
    setGalaxyPick(null);
    if (candidate) setFocusTarget(eliteToThreeCentered(candidate));
  }, [clearLayerSelections]);

  const handleSelectPilot = useCallback((pilot: any | null) => {
    clearLayerSelections();
    setSelectedNebula(null);
    setSelectedCarrierKey(null);
    setSelectedPilot(pilot);
    setSelectedHub(null);
    setSelectedRouteSystem(null);
    setSelectedAtlasCandidate(null);
    setGalaxyPick(null);
    if (pilot) setFocusTarget(eliteToThreeCentered(pilot));
  }, [clearLayerSelections]);

  const openGalaxy = useCallback((data: GalaxyPick) => {
    clearLayerSelections();
    setSelectedCarrierKey(null);
    setSelectedHub(null);
    setSelectedRouteSystem(null);
    setSelectedAtlasCandidate(null);
    setSelectedPilot(null);
    setGalaxyPick(data);
    setFocusTarget(eliteToThreeCentered(data));
    setSuggestOpen(false);
    setAllSystemsError('');
  }, [clearLayerSelections]);

  // Клик по точке облака «все системы»: id64 → карточка каталога, не «запланировано».
  const handlePickAllSystem = useCallback(async (id64: string) => {
    try {
      const response = await fetch(`/api/galaxy/systems/${encodeURIComponent(id64)}`);
      const data = await response.json();
      if (!response.ok || !data.name) throw new Error(data.error || t('gmap.errSystemNotFound'));
      openGalaxy(data);
    } catch (error: any) {
      setAllSystemsError(error?.message || t('gmap.errOpenSystem'));
    }
  }, [openGalaxy]);

  const searchForSystem = useCallback(async () => {
    const query = systemSearch.trim();
    if (!query) return;
    setSystemSearchLoading(true); setSystemSearchError('');
    const key = systemNameKey(query);
    const knownRoute = uniqueRouteSystems.find((point) => systemNameKey(point.system_name) === key);
    const knownHub = uniqueHubs.find((hub) => systemNameKey(hub.system_name) === key);
    if (knownHub) { handleSelectHub(knownHub); setSystemSearchLoading(false); return; }
    if (knownRoute) { handleSelectRouteSystem({ ...knownRoute, status: mapStatus(knownRoute) }); setSystemSearchLoading(false); return; }
    // Сначала локальная таблица Spansh (все системы галактики), затем EDSM.
    try {
      const local = await fetch(`/api/galaxy/systems/search?q=${encodeURIComponent(query)}`);
      const localData = await local.json();
      const best = localData?.results?.[0];
      // Prefix hits belong in the dropdown. The Find button opens a system only
      // when the name matches, otherwise EDSM — never a fake "planned" marker.
      if (local.ok && best?.name && systemNameKey(best.name) === key) {
        openGalaxy(best);
        setSystemSearchLoading(false);
        return;
      }
    } catch {
      // local systems table is optional — fall through to EDSM
    }
    try {
      const response = await fetch(`/api/edsm/system?name=${encodeURIComponent(query)}`);
      const data = await response.json();
      if (!response.ok || !data.coords) throw new Error(data.error || t('gmap.errSystemNotFound'));
      openGalaxy({
        id64: data.id64 != null ? String(data.id64) : '',
        name: data.name || query,
        x: Number(data.coords.x),
        y: Number(data.coords.y),
        z: Number(data.coords.z),
        main_star: typeof data.primaryStar?.type === 'string' ? data.primaryStar.type : null,
        star_type: 'unknown',
        star_giant_class: null,
        needs_permit: !!data.requirePermit,
        distance_from_sols: typeof data.distanceToSol === 'number' ? data.distanceToSol : null,
        distance_from_sgra: null,
        source: 'edsm',
      });
    } catch (error) { setSystemSearchError(error instanceof Error ? error.message : t('gmap.errSystemNotFound')); }
    finally { setSystemSearchLoading(false); }
  }, [handleSelectHub, handleSelectRouteSystem, openGalaxy, systemSearch, uniqueHubs, uniqueRouteSystems]);

  // Туманность — такой же объект карты, как хаб или пилот: выбор подсвечивает
  // её, ведёт камеру и показывает карточку.
  const handleSelectNebula = useCallback((nebula: GalaxyNebula | null) => {
    clearLayerSelections();
    setSelectedNebula(nebula);
    setSelectedCarrierKey(null);
    setSelectedHub(null);
    setSelectedRouteSystem(null);
    setSelectedAtlasCandidate(null);
    setSelectedPilot(null);
    setGalaxyPick(null);
    if (nebula) setFocusTarget(eliteToThreeCentered(nebula));
  }, [clearLayerSelections]);

  // Система с авианосцами — такой же объект карты: камера летит к ней, внизу
  // слева карточка со списком носителей. Сам выбор (и запрос камеры) живёт в
  // слое, поэтому строка списка во вкладке Atlas ведёт камеру тем же путём.
  const handleSelectCarrierGroup = useCallback((group: CarrierSystemGroup | null) => {
    clearLayerSelections();
    setSelectedNebula(null);
    setSelectedHub(null);
    setSelectedRouteSystem(null);
    setSelectedAtlasCandidate(null);
    setSelectedPilot(null);
    setGalaxyPick(null);
    selectCarrierGroup(group);
  }, [clearLayerSelections, selectCarrierGroup]);

  const handleSelectVisitedSystem=useCallback((point:import('@/lib/visitedSystems').VisitedSystem)=>{
    clearLayerSelections();setGalaxyPick(null);setSelectedNebula(null);setSelectedCarrierKey(null);setSelectedHub(null);setSelectedRouteSystem(null);setSelectedAtlasCandidate(null);setSelectedPilot(null);selectCarrierGroup(null);visitedRef.current?.select(point);
  },[clearLayerSelections,selectCarrierGroup]);

  useEffect(()=>{
    const p=visited?.focusRequest?.point;if(!p)return;
    clearPowerplaySelection();clearFactionSelection();clearDetentionSelection();selectCarrierGroup(null);
    setGalaxyPick(null);setSelectedNebula(null);setSelectedHub(null);setSelectedRouteSystem(null);setSelectedAtlasCandidate(null);setSelectedPilot(null);
    setFocusTarget(eliteToThreeCentered(p));
  },[visited?.focusRequest,clearPowerplaySelection,clearFactionSelection,clearDetentionSelection,selectCarrierGroup]);

  useEffect(()=>{
    const p=detention?.focusRequest?.point.position;if(!p)return;
    clearVisitedSelection();
    clearPowerplaySelection();clearFactionSelection();selectCarrierGroup(null);
    setGalaxyPick(null);setSelectedNebula(null);setSelectedHub(null);setSelectedRouteSystem(null);setSelectedAtlasCandidate(null);setSelectedPilot(null);
    setFocusTarget(eliteToThreeCentered(p));
  },[detention?.focusRequest,clearPowerplaySelection,clearFactionSelection,selectCarrierGroup,clearVisitedSelection]);

  useEffect(() => {
    if (!carrierLayer.focusRequest) return;
    setFocusTarget(eliteToThreeCentered(carrierLayer.focusRequest.position));
  }, [carrierLayer.focusRequest]);

  // Список систем слоя живёт во вкладке «Авианосцы»: строка списка ведёт камеру
  // тем же путём, что и значок на карте (сброс чужих карточек + выбор системы).
  useEffect(() => {
    const onSelectGroup = (event: Event) => {
      handleSelectCarrierGroup((event as CustomEvent<CarrierSystemGroup | null>).detail ?? null);
    };
    window.addEventListener('atlas-select-carrier-group', onSelectGroup);
    return () => window.removeEventListener('atlas-select-carrier-group', onSelectGroup);
  }, [handleSelectCarrierGroup]);

  // Остальные карточки закрываются, выбор PowerPlay (если он есть) остаётся.
  const clearNonPowerplaySelection = useCallback(() => {
    setSelectedNebula(null);
    setSelectedCarrierKey(null);
    setSelectedHub(null);
    setSelectedRouteSystem(null);
    setSelectedAtlasCandidate(null);
    setSelectedPilot(null);
    setGalaxyPick(null);
  }, []);

  // Клик по системе слоя PowerPlay: выбор уходит странице, камера — к системе.
  const handleSelectPowerplay = useCallback((system: PowerplaySystem | null) => {
    clearNonPowerplaySelection();
    clearFactionSelection();
    powerplayRef.current?.onSelect(system);
    if (system) setFocusTarget(eliteToThreeCentered(system));
  }, [clearFactionSelection, clearNonPowerplaySelection]);

  // Клик по системе слоя «Фракции»: выбор уходит странице, камера — к системе.
  const handleSelectFaction = useCallback((point: BgsMapPoint | null) => {
    clearNonPowerplaySelection();
    clearPowerplaySelection();
    factionsRef.current?.onSelect(point);
    if (point) setFocusTarget(eliteToThreeCentered(point));
  }, [clearNonPowerplaySelection, clearPowerplaySelection]);

  // Наведение на систему слоя «Фракции» — подсказка у курсора, как у PowerPlay.
  const [factionHover, setFactionHover] = useState<BgsMapPoint | null>(null);
  const factionHoverRef = useRef<BgsMapPoint | null>(null);
  const factionHoverAt = useRef({ x: 0, y: 0 });
  const factionTipRef = useRef<HTMLDivElement | null>(null);
  const handleHoverFaction = useCallback((point: BgsMapPoint | null, at: { x: number; y: number } | null) => {
    if (at) {
      factionHoverAt.current = at;
      const tip = factionTipRef.current;
      if (tip) {
        tip.style.left = `${at.x + 14}px`;
        tip.style.top = `${at.y + 14}px`;
      }
    }
    const next = point && at ? point : null;
    if (factionHoverRef.current !== next) {
      factionHoverRef.current = next;
      setFactionHover(next);
    }
  }, []);

  // Наведение на систему слоя PowerPlay: подсказка у курсора (имя, держава,
  // состояние) — так видно, что точку можно выбрать кликом. Состояние меняется,
  // только когда под курсором другая система; за мышью подсказка ездит через
  // style напрямую — без перерисовки всей карты на каждый кадр.
  const [powerplayHover, setPowerplayHover] = useState<PowerplaySystem | null>(null);
  const powerplayHoverRef = useRef<PowerplaySystem | null>(null);
  const powerplayHoverAt = useRef({ x: 0, y: 0 });
  const powerplayTipRef = useRef<HTMLDivElement | null>(null);
  const handleHoverPowerplay = useCallback((system: PowerplaySystem | null, at: { x: number; y: number } | null) => {
    if (at) {
      powerplayHoverAt.current = at;
      const tip = powerplayTipRef.current;
      if (tip) {
        tip.style.left = `${at.x + 14}px`;
        tip.style.top = `${at.y + 14}px`;
      }
    }
    const next = system && at ? system : null;
    if (powerplayHoverRef.current !== next) {
      powerplayHoverRef.current = next;
      setPowerplayHover(next);
    }
  }, []);

  const toggleNebulaKind = useCallback((kind: NebulaKind) => {
    setNebulaKinds((current) =>
      current.includes(kind) ? current.filter((item) => item !== kind) : [...current, kind],
    );
  }, []);

  const handleClearSelection = useCallback(() => {
    clearNonPowerplaySelection();
    clearLayerSelections();
  }, [clearLayerSelections, clearNonPowerplaySelection]);

  const handleResetView = useCallback(() => {
    setFocusTarget(null);
    setResetCamera((value) => value + 1);
    handleClearSelection();
  }, [handleClearSelection]);

  /**
   * «Последняя стройка» — последняя **завершённая** система маршрута, а не
   * последняя в списке (10.11.2026). Порядок завершения в данных кольца — это
   * порядок маршрута (`sort_order`): системы строят последовательно, поэтому
   * дальняя завершённая и есть последняя сданная. Если завершённых нет,
   * ведём к последней строящейся, и лишь затем — к концу маршрута.
   */
  const lastCompletedBuild = useMemo(() => lastBuildTarget(uniqueRouteSystems), [uniqueRouteSystems]);

  const focusLastProgressPoint = useCallback(() => {
    if (!lastCompletedBuild) return;
    // В Atlas маршрут по умолчанию скрыт: иначе камера прилетала бы к системе,
    // которой на карте не видно. Показываем слой и статус «готово».
    setShowKnownSystems(true);
    setStatusFilters((current) => (current.done ? current : { ...current, done: true }));
    handleSelectRouteSystem({ ...lastCompletedBuild, status: mapStatus(lastCompletedBuild) });
  }, [handleSelectRouteSystem, lastCompletedBuild]);

  useEffect(() => {
    const focusLast = () => focusLastProgressPoint();
    window.addEventListener('atlas-focus-last-route', focusLast);
    return () => window.removeEventListener('atlas-focus-last-route', focusLast);
  }, [focusLastProgressPoint]);

  // Atlas sidebar rows dispatch these events so their advertised “focus on
  // map” behavior works without threading callbacks through every tab.
  useEffect(() => {
    const focusAtlasCandidate = (event: Event) => {
      const candidate = (event as CustomEvent<AtlasCandidate | null>).detail;
      if (candidate && hasCoordinates(candidate)) handleSelectAtlasCandidate(candidate);
      else if (!candidate) handleClearSelection();
    };
    const focusRoutePoint = (event: Event) => {
      const point = (event as CustomEvent<RouteSystem | null>).detail;
      if (point && hasCoordinates(point)) handleSelectRouteSystem(point);
      else if (!point) handleClearSelection();
    };

    const focusNearbySystem = (event: Event) => {
      const point = (event as CustomEvent<{ name: string; x: number; y: number; z: number }>).detail;
      const positioned = point ? { ...point, system_name: point.name } : null;
      if (positioned && hasCoordinates(positioned)) {
        handleClearSelection();
        setFocusTarget(eliteToThreeCentered(positioned));
      }
    };
    // Строка списка вкладки PowerPlay: выбор уже сделан страницей, здесь — камера.
    const focusPowerplaySystem = (event: Event) => {
      const system = (event as CustomEvent<PowerplaySystem | null>).detail;
      if (system && hasCoordinates({ ...system, system_name: system.name })) {
        clearNonPowerplaySelection();
        clearFactionSelection();
        setFocusTarget(eliteToThreeCentered(system));
      }
    };
    // Строка списка вкладки «Фракции»: выбор уже сделан страницей, здесь — камера.
    const focusFactionSystem = (event: Event) => {
      const point = (event as CustomEvent<BgsMapPoint | null>).detail;
      if (point && hasCoordinates({ ...point, system_name: point.name })) {
        clearNonPowerplaySelection();
        clearPowerplaySelection();
        setFocusTarget(eliteToThreeCentered(point));
      }
    };
    window.addEventListener('atlas-focus-powerplay', focusPowerplaySystem);
    window.addEventListener('atlas-focus-faction-system', focusFactionSystem);
    window.addEventListener('atlas-focus-system', focusNearbySystem);
    window.addEventListener('atlas-focus-candidate', focusAtlasCandidate);
    window.addEventListener('atlas-focus-route-point', focusRoutePoint);
    return () => {
      window.removeEventListener('atlas-focus-powerplay', focusPowerplaySystem);
      window.removeEventListener('atlas-focus-faction-system', focusFactionSystem);
      window.removeEventListener('atlas-focus-system', focusNearbySystem);
      window.removeEventListener('atlas-focus-candidate', focusAtlasCandidate);
      window.removeEventListener('atlas-focus-route-point', focusRoutePoint);
    };
  }, [clearFactionSelection, clearNonPowerplaySelection, clearPowerplaySelection, handleClearSelection, handleSelectAtlasCandidate, handleSelectRouteSystem]);

  // «Показать на карте целиком» (вкладка PowerPlay): центр набора и камера на
  // расстоянии, с которого видна основная часть систем. Запрос — проп, а не
  // событие: при первом открытии вкладки карта ещё догружается.
  const powerplayOverviewRequest = powerplay?.overviewRequest ?? null;
  const appliedOverview = useRef(0);
  useEffect(() => {
    if (!powerplayOverviewRequest || powerplayOverviewRequest.id === appliedOverview.current) return;
    appliedOverview.current = powerplayOverviewRequest.id;
    const view = powerplayOverviewRequest.view;
    if (![view.x, view.y, view.z, view.radius].every(Number.isFinite)) return;
    const target = eliteToThreeCentered(view) as FocusTarget;
    // Видимая часть карты — между панелью Atlas и панелью слоёв: с запасом.
    target.viewDistance = Math.min(30_000, Math.max(250, view.radius * 3.4));
    setFocusTarget(target);
  }, [powerplayOverviewRequest]);
  // То же для слоя «Фракции» (свой счётчик запросов).
  const factionsOverviewRequest = factions?.overviewRequest ?? null;
  const appliedFactionsOverview = useRef(0);
  useEffect(() => {
    if (!factionsOverviewRequest || factionsOverviewRequest.id === appliedFactionsOverview.current) return;
    appliedFactionsOverview.current = factionsOverviewRequest.id;
    const view = factionsOverviewRequest.view;
    if (![view.x, view.y, view.z, view.radius].every(Number.isFinite)) return;
    const target = eliteToThreeCentered(view) as FocusTarget;
    target.viewDistance = Math.min(30_000, Math.max(250, view.radius * 3.4));
    setFocusTarget(target);
  }, [factionsOverviewRequest]);

  const selected = selectedHub || selectedRouteSystem || selectedAtlasCandidate || selectedPilot;
  const powerplayVisible = Boolean(powerplay?.visible);
  // Слой выключили или фильтр убрал систему под курсором — подсказка не залипает.
  const hoveredPowerplay = powerplayHover && powerplayVisible && powerplay?.systems.includes(powerplayHover) ? powerplayHover : null;
  const powerplaySystems = powerplayVisible && powerplay ? powerplay.systems : NO_POWERPLAY_SYSTEMS;
  const selectedPowerplay = powerplayVisible ? powerplay?.selected ?? null : null;
  const powerplayAllSystems = powerplay?.allSystems ?? NO_POWERPLAY_SYSTEMS;
  const factionsVisible = Boolean(factions?.visible);
  const factionPoints = factionsVisible && factions ? factions.points : NO_FACTION_POINTS;
  const hoveredFaction = factionHover && factionsVisible && factions?.points.includes(factionHover) ? factionHover : null;
  const selectedFaction = factionsVisible ? factions?.selected ?? null : null;
  const selectedPowerplayInfluence = useMemo(
    () => (selectedPowerplay
      ? powerplayInfluenceAt(selectedPowerplay, powerplayAllSystems, { excludeId64: selectedPowerplay.id64 || null })
      : []),
    [powerplayAllSystems, selectedPowerplay],
  );

  return (
    <div style={{ position: 'relative', width: '100%', height: '100%' }}>
      {searchProgress.active && (
        <div className="map-search-hud">
          <div className="map-search-hud-head">
            <span>{searchProgress.title || t('gmap.hudSearchTitle')}</span>
            <span className="map-search-hud-percent">{Math.round(searchProgress.percent)}%</span>
          </div>
          <div className="map-search-hud-bar">
            <div style={{ width: `${Math.min(100, Math.max(0, searchProgress.percent))}%` }} />
          </div>
          <div className="map-search-hud-message">{searchProgress.message}</div>
          {searchProgress.summary && <div className="map-search-hud-summary">{searchProgress.summary}</div>}
          <div className="map-search-hud-counters">
            <span>{searchProgress.finished ? t('gmap.hudFinished') : t('gmap.hudStage', { stage: searchProgress.stage })}</span>
            <span>{t('gmap.hudSeconds', { value: (searchProgress.elapsedMs / 1000).toFixed(1) })}</span>
            {Object.entries(searchProgress.counters).map(([label, value]) => (
              <span key={label}>{label}: {typeof value === 'number' ? value.toLocaleString(locale) : value}</span>
            ))}
          </div>
          <div className="map-search-hud-hint">
            {searchProgress.finished
              ? t('gmap.hudFinishedHint')
              : t('gmap.hudProgressHint')}
          </div>
        </div>
      )}
      {showSearchResult && searchResult && (
        <div className="map-search-hud map-search-hud-result">
          <div className="map-search-hud-head">
            <span>{searchResult.title || t('gmap.hudResultTitle')}</span>
            <button
              type="button"
              className="map-search-hud-close"
              onClick={() => clearAtlasSearchResult()}
              aria-label={t('gmap.hudResultRemove')}
              title={t('gmap.hudResultRemove')}
            >
              ✕
            </button>
          </div>
          <div className="map-search-hud-message">{searchResult.message}</div>
          {searchResult.summary && <div className="map-search-hud-summary">{searchResult.summary}</div>}
          <div className="map-search-hud-counters">
            {Object.entries(searchResult.counters).map(([label, value]) => (
              <span key={label}>{label}: {typeof value === 'number' ? value.toLocaleString(locale) : value}</span>
            ))}
          </div>
          <div className="map-search-hud-hint">
            {searchResult.points.length > 0
              ? t('gmap.hudOnMapPoints', { count: searchResult.points.length.toLocaleString(locale) })
              : t('gmap.hudOnMapOutline')}
          </div>
        </div>
      )}
      {(searchProgress.active || showSearchResult) && (
        <div className="map-search-legend">
          <span><i style={{ background: '#e67e22' }} /> {t('gmap.legendRefPoints')}</span>
          <span><i style={{ background: '#8bc34a' }} /> {t('gmap.legendFoundSystems')}</span>
          <span><i style={{ background: '#4dd0e1' }} /> {t('gmap.legendCandidates')}</span>
          <span><i style={{ background: '#9ca3af' }} /> {t('gmap.legendTriangulated')}</span>
          {searchProgress.active && <span><i style={{ background: '#ffd166' }} /> {t('gmap.legendScanPoint')}</span>}
        </div>
      )}
      <div className={`galaxy-map-controls${mobileControlsOpen ? ' expanded' : ''}`}>
        <button type="button" className="galaxy-map-controls-toggle" aria-expanded={mobileControlsOpen}
          aria-controls={controlsId} onClick={() => setMobileControlsOpen(open => !open)}>
          <IconGlobe size={14} /> {t('gmap.controlsTitle')} <span aria-hidden="true">{mobileControlsOpen ? '−' : '+'}</span>
        </button>
        <div className="galaxy-map-controls-body" id={controlsId}>
        <div style={{ marginBottom: 8, pointerEvents: 'auto' }}>
          <button onClick={handleResetView} style={{ background: 'rgba(30,41,59,0.8)', border: '1px solid #3a3d40', color: '#9ca3af', padding: '4px 10px', borderRadius: 4, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit', width: '100%' }}>
            <IconRefresh size={12} /> {t('gmap.resetView')}
          </button>
          <button onClick={focusLastProgressPoint} title={t('gmap.lastBuildTitle')} style={{ marginTop: 6, background: 'rgba(230,126,34,0.14)', border: '1px solid rgba(230,126,34,0.45)', color: '#e67e22', padding: '5px 10px', borderRadius: 4, fontSize: 12, cursor: 'pointer', fontFamily: 'inherit', width: '100%' }}>
            <IconMapPin size={12} /> {t('gmap.lastBuild')}
          </button>
          <div style={{ display: 'flex', gap: 4, marginTop: 6, position: 'relative' }}>
            <input
              value={systemSearch}
              onChange={(event) => setSystemSearch(event.target.value)}
              onFocus={() => { if (suggestions.length > 0) setSuggestOpen(true); }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setSuggestOpen(true);
                  setSuggestIndex((index) => Math.min(suggestions.length - 1, index + 1));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setSuggestIndex((index) => Math.max(0, index - 1));
                } else if (event.key === 'Escape') {
                  setSuggestOpen(false);
                } else if (event.key === 'Enter') {
                  if (suggestOpen && suggestions[suggestIndex]) openGalaxy(suggestions[suggestIndex]);
                  else void searchForSystem();
                }
              }}
              placeholder={t('gmap.searchPlaceholder')}
              style={{ minWidth: 0, flex: 1, background: '#323538', border: '1px solid #3a3d40', color: '#eeeeee', padding: '5px 7px', borderRadius: 4, fontSize: 11 }}
            />
            <button onClick={() => void searchForSystem()} disabled={systemSearchLoading} style={{ background: 'rgba(59,130,246,.18)', border: '1px solid rgba(59,130,246,.5)', color: '#8bbcff', padding: '4px 7px', borderRadius: 4, cursor: 'pointer', fontSize: 11 }}>{systemSearchLoading ? '…' : t('gmap.searchButton')}</button>
            {suggestOpen && suggestions.length > 0 && (
              <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 20, marginTop: 4, background: '#1a1c1f', border: '1px solid #3a3d40', borderRadius: 4, maxHeight: 220, overflow: 'auto' }}>
                {suggestions.map((hit, index) => (
                  <button
                    key={hit.id64 || hit.name}
                    type="button"
                    onMouseDown={(event) => { event.preventDefault(); openGalaxy(hit); }}
                    style={{ display: 'block', width: '100%', textAlign: 'left', background: index === suggestIndex ? 'rgba(230,126,34,0.16)' : 'transparent', border: 'none', color: '#eeeeee', padding: '6px 8px', cursor: 'pointer', fontSize: 11 }}
                  >
                    <div>{hit.name}</div>
                    <div style={{ color: '#9ca3af', fontSize: 10 }}>
                      {hit.main_star || STAR_CLASS_LABELS[hit.star_type as keyof typeof STAR_CLASS_LABELS] || hit.star_type || (hit.source === 'edsm' ? 'EDSM' : '—')}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
          {systemSearchError && <div style={{ color: '#f87171', fontSize: 10, marginTop: 4 }}>{systemSearchError}</div>}
          {galaxyPick && <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('atlas-route-target-selected', { detail: { name: galaxyPick.name } }))}
            style={{ marginTop: 5, width: '100%', background: 'rgba(230,126,34,.15)', border: '1px solid rgba(230,126,34,.5)', color: '#ffd19b', padding: '5px 7px', borderRadius: 4, cursor: 'pointer', fontSize: 11 }}
          >{t('gmap.shipRouteHere', { name: galaxyPick.name })}</button>}
        </div>

        <div style={{ marginBottom: 12, pointerEvents: 'auto' }}>
          <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 4, textTransform: 'uppercase' }}>{t('gmap.routeTargetTitle')}</div>
          <select
            value={selectedRouteSystem?.system_name || ''}
            onChange={(event) => {
              const system = uniqueRouteSystems.find((point) => point.system_name === event.target.value);
              if (system) handleSelectRouteSystem({ ...system, status: mapStatus(system) });
            }}
            style={{ background: '#323538', border: '1px solid #3a3d40', color: '#eeeeee', padding: '6px 8px', borderRadius: 4, fontSize: 12, width: '100%', cursor: 'pointer' }}
          >
            <option value="">{t('gmap.pickSystem')}</option>
            {uniqueRouteSystems.map((system) => (
              <option key={system.id} value={system.system_name}>{system.sort_order}. {system.system_name}</option>
            ))}
          </select>
        </div>

        <div style={{ marginBottom: 9, pointerEvents: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
          <label style={{ fontSize: 11, color: '#eeeeee', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
            <input type="checkbox" checked={showKnownSystems} onChange={(event) => setShowKnownSystems(event.target.checked)} />
            {t('gmap.routesAndHubs', { count: routeMarkerSystems.length + uniqueHubs.length })}
          </label>
          <label style={{ fontSize: 11, color: '#ffd166', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }} title={
              t('gmap.allSystemsTitle', { note: allSystemsNote })
            }>
            <input type="checkbox" checked={showAllSystems} onChange={(event) => setShowAllSystems(event.target.checked)} />
            {t('gmap.allSystems')}{allSystemsData ? ` (${formatPointCount(allSystemsData.count, t)})` : ''} ⚗
          </label>
          {showAllSystems && allSystemsData && (
            <div style={{ paddingLeft: 22, display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center' }}>
              <button type="button" onClick={() => setClassMask(ALL_CLASS_MASK)} style={{ fontSize: 9, color: '#ffd166', background: 'transparent', border: '1px solid #3a3d40', borderRadius: 3, cursor: 'pointer' }}>{t('gmap.starClassesAll')}</button>
              <button type="button" onClick={() => setClassMask(EXOTIC_CLASS_MASK)} style={{ fontSize: 9, color: '#c4b5fd', background: 'transparent', border: '1px solid #3a3d40', borderRadius: 3, cursor: 'pointer' }}>{t('gmap.starClassesExotic')}</button>
              {STAR_CLASS_LIST.map((cls, index) => (
                <label key={cls} title={STAR_CLASS_LABELS[cls]} style={{ display: 'flex', alignItems: 'center', gap: 2, cursor: 'pointer' }}>
                  <input
                    type="checkbox"
                    checked={(classMask & (1 << index)) !== 0}
                    onChange={() => setClassMask((mask) => mask ^ (1 << index))}
                  />
                  <span style={{ width: 8, height: 8, borderRadius: 8, background: cssColor(STAR_CLASS_COLORS[index]), display: 'inline-block' }} />
                </label>
              ))}
            </div>
          )}
          {(allSystemsLoading || allSystemsError || allSystemsInfo) && (
            <div style={{ fontSize: 10, color: allSystemsError ? '#f87171' : '#ffd166', paddingLeft: 22 }}>
              {allSystemsError
                ? allSystemsError
                : allSystemsInfo
                  ? allSystemsInfo
                  : t('gmap.allSystemsLoading')}
            </div>
          )}
          {/* В Atlas фильтр слоя живёт во вкладке «Авианосцы», поэтому панель
              слоёв показывает его только там, где карта ведёт слой сама. */}
          {!carrierLayerProp && (
            <CarrierLayerControls
              show={showCarriers}
              onShowChange={setShowCarriers}
              filter={carrierFilter}
              onFilterChange={setCarrierFilter}
              counts={carrierCounts}
              visibleCount={visibleCarriers.length}
              groups={carrierGroups}
              selectedKey={selectedCarrierGroup?.key ?? null}
              onSelectGroup={handleSelectCarrierGroup}
              status={carriersStatus}
              signedIn={carriersSignedIn}
              directory={carrierDirectory}
            />
          )}
          {powerplay && (
            <div className="powerplay-layer-controls" style={{ borderTop: '1px solid #2d2f33', marginTop: 5, paddingTop: 5 }}>
              <label style={{ fontSize: 11, color: '#f0af28', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
                title={t('gmap.powerplayTitle')}>
                <input
                  type="checkbox"
                  checked={powerplayVisible}
                  onChange={(event) => powerplay.onVisibleChange?.(event.target.checked)}
                />
                <PowerplayGlyph state="Stronghold" color="#f0af28" size={12} />
                PowerPlay ({powerplay.status === 'loading' && powerplay.systems.length === 0 ? '…' : powerplay.systems.length.toLocaleString(locale)})
              </label>
              {powerplayVisible && (
                <div style={{ paddingLeft: 22, marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: '2px 8px', fontSize: 9, color: '#9ca3af', alignItems: 'center' }}>
                  <span><PowerplayGlyph state="Stronghold" color="#d1d5db" size={9} /> {t('gmap.ppStronghold')}</span>
                  <span><PowerplayGlyph state="Fortified" color="#d1d5db" size={9} /> {t('gmap.ppFortified')}</span>
                  <span><PowerplayGlyph state="Exploited" color="#d1d5db" size={9} /> {t('gmap.ppExploited')}</span>
                  <span style={{ color: '#6b7280' }}>{t('gmap.ppColorLegend')}</span>
                </div>
              )}
            </div>
          )}
          {factions && (
            <div className="bgs-layer-controls" style={{ borderTop: '1px solid #2d2f33', marginTop: 5, paddingTop: 5 }}>
              <label style={{ fontSize: 11, color: '#c4b5fd', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}
                title={t('gmap.factionsTitle')}>
                <input
                  type="checkbox"
                  checked={factionsVisible}
                  onChange={(event) => factions.onVisibleChange?.(event.target.checked)}
                />
                <span aria-hidden="true" style={{ width: 9, height: 9, borderRadius: '50%', background: 'linear-gradient(135deg, #3b82f6, #a855f7 50%, #22c55e)', display: 'inline-block' }} />
                {t('gmap.factions', { count: factions.status === 'loading' && factions.points.length === 0 ? '…' : factions.count.toLocaleString(locale) })}
              </label>
              {factionsVisible && (
                <div style={{ paddingLeft: 22, marginTop: 3, display: 'flex', flexWrap: 'wrap', gap: '2px 8px', fontSize: 9, color: '#9ca3af', alignItems: 'center' }}>
                  {factions.selectedCount > 0 ? (
                    <>
                      <span><PowerplayGlyph state="Stronghold" color="#d1d5db" size={9} title={t('gmap.factionInPower')} /> {t('gmap.factionInPower')}</span>
                      <span><PowerplayGlyph state="Fortified" color="#d1d5db" size={9} title={t('gmap.factionSeveral')} /> {t('gmap.factionSeveral')}</span>
                      <span><PowerplayGlyph state="Exploited" color="#d1d5db" size={9} title={t('gmap.factionPresent')} /> {t('gmap.factionPresent')}</span>
                      <span style={{ color: '#6b7280' }}>{t('gmap.factionColorLegend')}</span>
                    </>
                  ) : (
                    <span style={{ color: '#6b7280' }}>{t('gmap.systemColorLegend')}</span>
                  )}
                </div>
              )}
            </div>
          )}
          {!compactMap && (
            <>
              <label style={{ fontSize: 11, color: '#60a5fa', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={showProjectRoute} onChange={(event) => setShowProjectRoute(event.target.checked)} />
                {t('gmap.projectRoute')}
              </label>
              <label style={{ fontSize: 11, color: '#e91e63', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={showAtlasCandidates} onChange={(event) => setShowAtlasCandidates(event.target.checked)} />
                {t('gmap.atlasCandidates', { count: atlasCandidates.length })}
              </label>
              <label style={{ fontSize: 11, color: '#00bcd4', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={showPilots} onChange={(event) => setShowPilots(event.target.checked)} />
                {t('gmap.pilots', { count: pilots.length })}
              </label>
              <label style={{ fontSize: 11, color: '#22c55e', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={showMarketResults} onChange={(event) => setShowMarketResults(event.target.checked)} />
                {t('gmap.systemsWithMarkets', { count: visibleMarketResults.length })}
              </label>
              <label style={{ fontSize: 11, color: '#ef4444', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                <input type="checkbox" checked={showNoMarketSystems} onChange={(event) => setShowNoMarketSystems(event.target.checked)} />
                {t('gmap.systemsWithoutMarkets', { count: visibleNoMarketSystems.length })}
              </label>
              <div style={{ borderTop: '1px solid #2d2f33', marginTop: 5, paddingTop: 5 }}>
                <label style={{ fontSize: 11, color: '#d8e8ff', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={showRegionLabels} onChange={(event) => setShowRegionLabels(event.target.checked)} /> {t('gmap.regionLabels')}</label>
                <label style={{ fontSize: 11, color: '#ff9a3d', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={showRegionBoundaries} onChange={(event) => setShowRegionBoundaries(event.target.checked)} /> {t('gmap.regionBoundaries')}</label>
                <label style={{ fontSize: 11, color: '#e67e22', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}><input type="checkbox" checked={showRingZone} onChange={(event) => setShowRingZone(event.target.checked)} /> {t('gmap.orangeBelt')}</label>
              </div>
            </>
          )}
          <div style={{ borderTop: '1px solid #2d2f33', marginTop: 5, paddingTop: 5 }}>
            <label style={{ fontSize: 11, color: '#b48cff', display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
              <input type="checkbox" checked={showNebulae} onChange={(event) => setShowNebulae(event.target.checked)} />
              {t('gmap.nebulae', { count: GALAXY_NEBULAE.length })}
            </label>
            {showNebulae && (
              <div style={{ paddingLeft: 22, display: 'flex', flexWrap: 'wrap', gap: 3, alignItems: 'center', marginTop: 4 }}>
                {NEBULA_KIND_ORDER.map((kind) => {
                  const on = nebulaKinds.includes(kind);
                  return (
                    <button
                      key={kind}
                      type="button"
                      onClick={() => toggleNebulaKind(kind)}
                      title={t(NEBULA_KIND_KEYS[kind])}
                      style={{
                        fontSize: 9,
                        color: on ? NEBULA_KIND_UI_COLOR[kind] : '#6b7280',
                        background: on ? `${NEBULA_KIND_UI_COLOR[kind]}1f` : 'transparent',
                        border: `1px solid ${on ? `${NEBULA_KIND_UI_COLOR[kind]}66` : '#3a3d40'}`,
                        borderRadius: 3,
                        padding: '1px 5px',
                        cursor: 'pointer',
                        fontFamily: 'inherit',
                      }}
                    >
                      {t(NEBULA_SHORT_KEYS[kind])}
                    </button>
                  );
                })}
                <label style={{ fontSize: 10, color: '#9ca3af', display: 'flex', alignItems: 'center', gap: 3, cursor: 'pointer', marginLeft: 2 }}>
                  <input type="checkbox" checked={showNebulaLabels} onChange={(event) => setShowNebulaLabels(event.target.checked)} />
                  {t('gmap.nebulaLabels')}
                </label>
              </div>
            )}
            <div style={{ fontSize: 9, color: '#6b7280', paddingLeft: 22, marginTop: 3, lineHeight: 1.3 }}>
              {t('gmap.nebulaeNote')}
            </div>
          </div>
        </div>

        <div style={{ borderTop: '1px solid #2d2f33', paddingTop: 8, marginBottom: 8, pointerEvents: 'auto' }}>
          <div style={{ fontSize: 10, color: '#6b7280', marginBottom: 4, textTransform: 'uppercase' }}>{t('gmap.statusFilterTitle')}</div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
            {([
              ['planned', 'gmap.statusPlanned', '#9ca3af'],
              ['building', 'gmap.statusBuilding', '#e67e22'],
              ['done', 'gmap.statusDone', '#22c55e'],
            ] as Array<[MapStatus, string, string]>).map(([status, label, color]) => (
              <label key={status} style={{ fontSize: 10, color, display: 'flex', alignItems: 'center', gap: 3, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={statusFilters[status]}
                  onChange={(event) => setStatusFilters((current) => ({ ...current, [status]: event.target.checked }))}
                />
                {t(label)}
              </label>
            ))}
          </div>
        </div>

        <div style={{ fontSize: 11, color: '#9ca3af', marginBottom: 4 }}>
          <span style={{ color: '#22c55e' }}><IconCircleFill size={8} /></span> {t('gmap.statusDone')}
          <span style={{ marginLeft: 8, color: '#e67e22' }}><IconCircleFill size={8} /></span> {t('gmap.statusBuilding')}
          <span style={{ marginLeft: 8, color: '#9ca3af' }}><IconCircleFill size={8} /></span> {t('gmap.statusPlanned')}
        </div>
        {!compactMap && (
          <div style={{ fontSize: 11, color: '#9ca3af' }}>
            <span style={{ color: '#3b82f6' }}><IconCircleFill size={8} /></span> {t('gmap.projectRoute')}
          </div>
        )}
        </div>
      </div>

      {visited?.selected && <VisitedSystemCard layer={visited} />}
      {detention?.selected && <DetentionCard layer={detention} />}

      {galaxyPick && (
        <div style={{ position: 'absolute', bottom: 12, left: 12, zIndex: 10, background: 'rgba(13,15,17,0.92)', backdropFilter: 'blur(8px)', border: '1px solid #3a3d40', borderRadius: 8, padding: 12, minWidth: 240, maxWidth: 320, pointerEvents: 'auto' }}>
          <Link href={`/system/${encodeURIComponent(galaxyPick.name)}`} style={{ textDecoration: 'none' }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: '#ffd166', display: 'flex', alignItems: 'center', gap: 6 }}>
              {galaxyPick.name}
              <IconExternalLink size={12} />
            </div>
          </Link>
          <div style={{ marginTop: 6, fontSize: 12, color: '#eeeeee' }}>
            {STAR_CLASS_LABELS[galaxyPick.star_type as keyof typeof STAR_CLASS_LABELS] || galaxyPick.star_type}
            {galaxyPick.star_giant_class && galaxyPick.star_giant_class !== 'dwarf' ? t(galaxyPick.star_giant_class === 'supergiant' ? 'gmap.starSupergiant' : 'gmap.starGiant') : ''}
          </div>
          {galaxyPick.main_star && <div style={{ marginTop: 2, fontSize: 11, color: '#9ca3af' }}>{galaxyPick.main_star}</div>}
          <div style={{ marginTop: 6, fontSize: 12, color: '#9ca3af' }}>
            <IconMapPin size={12} /> {formatCoordinate(galaxyPick.x)}, {formatCoordinate(galaxyPick.y)}, {formatCoordinate(galaxyPick.z)}
          </div>
          <div style={{ marginTop: 4, fontSize: 11, color: '#9ca3af' }}>
            {t('gmap.toSol')} {galaxyPick.distance_from_sols != null ? t('gmap.lightyears', { value: Number(galaxyPick.distance_from_sols).toFixed(1) }) : '—'}
            {' · '}{t('gmap.toSgrA')} {galaxyPick.distance_from_sgra != null ? t('gmap.lightyears', { value: Number(galaxyPick.distance_from_sgra).toFixed(1) }) : '—'}
          </div>
          {galaxyPick.needs_permit && <div style={{ marginTop: 4, fontSize: 11, color: '#f87171' }}>{t('gmap.needsPermit')}</div>}
          <div style={{ marginTop: 4, fontSize: 10, color: '#6b7280' }}>{t('gmap.sourceNote', { source: galaxyPick.source === 'edsm' ? 'EDSM' : t('gmap.spanshCatalog') })}</div>
          <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a href={`https://www.edsm.net/en/system?systemName=${encodeURIComponent(galaxyPick.name)}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: '#3b82f6', textDecoration: 'none' }}>EDSM</a>
            <a href={`https://ravencolonial.com/#sys=${encodeURIComponent(galaxyPick.name)}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: '#e67e22', textDecoration: 'none' }}>Raven</a>
            {galaxyPick.id64 && <a href={`https://spansh.co.uk/system/${encodeURIComponent(galaxyPick.id64)}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: '#ffd166', textDecoration: 'none' }}>Spansh</a>}
            <a href={`https://inara.cz/elite/starsystem/?search=${encodeURIComponent(galaxyPick.name)}`} target="_blank" rel="noopener noreferrer" style={{ fontSize: 11, color: '#9ca3af', textDecoration: 'none' }}>Inara</a>
          </div>
        </div>
      )}

      {selectedNebula && !galaxyPick && (
        <NebulaCard
          nebula={selectedNebula}
          onFocus={(nebula) => setFocusTarget(eliteToThreeCentered(nebula))}
          onClose={() => setSelectedNebula(null)}
        />
      )}

      {selectedPowerplay && !galaxyPick && !selected && !selectedCarrierGroup && !selectedNebula && (
        <PowerplaySystemCard
          system={selectedPowerplay}
          influence={selectedPowerplayInfluence}
          onClose={() => powerplay?.onSelect(null)}
          onFocus={(system) => setFocusTarget(eliteToThreeCentered(system))}
          onShowSystem={powerplay?.onShowSystem}
        />
      )}

      {selectedFaction && factions && !galaxyPick && !selected && !selectedCarrierGroup && !selectedNebula && !selectedPowerplay && (
        <FactionSystemCard
          key={selectedFaction.key}
          point={selectedFaction}
          selectedColors={factions.selectedColors}
          onClose={() => factions.onSelect(null)}
          onAddFaction={factions.onAddFaction}
          onRemoveFaction={factions.onRemoveFaction}
        />
      )}

      {hoveredFaction && (
        <div
          ref={factionTipRef}
          className="powerplay-hover-tip bgs-hover-tip"
          data-bgs-hover={hoveredFaction.name}
          style={{ left: factionHoverAt.current.x + 14, top: factionHoverAt.current.y + 14 }}
        >
          <strong style={{ color: hoveredFaction.background ? '#e5e7eb' : hoveredFaction.color }}>{hoveredFaction.name}</strong>
          {hoveredFaction.entries.length > 0 ? (
            hoveredFaction.entries.slice(0, 3).map((entry) => (
              <span key={entry.factionId} style={{ display: 'block' }}>
                <span style={{ color: entry.color }}>{entry.name}</span> · {formatInfluence(entry.influence)}{entry.controls ? t('gmap.inPowerSuffix') : ''}
              </span>
            ))
          ) : (
            <span style={{ display: 'block' }}>
              {hoveredFaction.system?.controlling ? `${hoveredFaction.system.controlling} · ` : ''}
              <span style={{ color: BGS_ALLEGIANCE_COLOR[hoveredFaction.system?.allegiance ?? 'None'] }}>{allegianceLabel(hoveredFaction.system?.allegiance)}</span>
              {hoveredFaction.system ? t('gmap.factionsCountSuffix', { count: hoveredFaction.system.factionsCount }) : ''}
            </span>
          )}
          <em>{t('gmap.clickAllFactions')}</em>
        </div>
      )}

      {hoveredPowerplay && (
        <div
          ref={powerplayTipRef}
          className="powerplay-hover-tip"
          data-powerplay-hover={hoveredPowerplay.name}
          style={{ left: powerplayHoverAt.current.x + 14, top: powerplayHoverAt.current.y + 14 }}
        >
          <strong style={{ color: powerInfo(hoveredPowerplay.power).color }}>{hoveredPowerplay.name}</strong>
          <span>{powerInfo(hoveredPowerplay.power).label} · {gameLabel(t, POWER_STATE_KEYS, hoveredPowerplay.state, POWERPLAY_STATE_LABEL[hoveredPowerplay.state]).toLowerCase()}</span>
          <em>{t('gmap.clickSystemCard')}</em>
        </div>
      )}

      {selectedCarrierGroup && !galaxyPick && (
        <CarrierSystemCard
          group={selectedCarrierGroup}
          onClose={() => setSelectedCarrierKey(null)}
          onFocus={(group) => {
            if (group.position) setFocusTarget(eliteToThreeCentered(group.position));
          }}
        />
      )}

      {selected && !galaxyPick && (
        <div style={{ position: 'absolute', bottom: 12, left: 12, zIndex: 10, background: 'rgba(13,15,17,0.9)', backdropFilter: 'blur(8px)', border: '1px solid #2d2f33', borderRadius: 8, padding: 12, minWidth: 220, maxWidth: 300, pointerEvents: 'auto' }}>
          <Link href={`/system/${encodeURIComponent((selected as any).system_name || (selected as any).name)}`} style={{ textDecoration: 'none' }}>
            <div style={{ fontWeight: 700, fontSize: 15, color: '#e67e22', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: 6 }}>
              {(selected as any).system_name || (selected as any).name}
              <span style={{ fontSize: 12 }}><IconExternalLink size={12} /></span>
            </div>
          </Link>
          <div style={{ marginTop: 4, fontSize: 12, color: '#9ca3af' }}>
            <IconMapPin size={12} /> {formatCoordinate((selected as any).x)}, {formatCoordinate((selected as any).y)}, {formatCoordinate((selected as any).z)}
          </div>
          {(selected as any).status && (
            <div style={{ marginTop: 4, fontSize: 12 }}>
              {t('gmap.statusLabel')} {' '}
              <span style={{ color: (selected as any).status === 'done' ? '#22c55e' : (selected as any).status === 'building' ? '#e67e22' : '#9ca3af' }}>
                {(selected as any).status === 'done' ? t('gmap.statusDone') : (selected as any).status === 'building' ? t('gmap.statusBuilding') : t('gmap.statusPlanned')}
              </span>
            </div>
          )}
          {(selected as any).progress != null && (
            <div style={{ marginTop: 4, fontSize: 12, color: '#eeeeee' }}>{t('gmap.progressValue', { value: formatProgress((selected as any).progress) })}</div>
          )}
          {(selected as any).total_delivered != null && (
            <div style={{ marginTop: 4, fontSize: 12, color: '#9ca3af' }}>{t('gmap.delivered', { value: Number((selected as any).total_delivered).toLocaleString(locale) })}</div>
          )}
          {(selected as any).distance != null && (
            <div style={{ marginTop: 4, fontSize: 12, color: '#9ca3af' }}>{t('gmap.distanceValue', { value: Number((selected as any).distance).toFixed(1) })}</div>
          )}
          {(selected as any).type && <div style={{ marginTop: 4, fontSize: 12, color: '#9ca3af' }}>{t('gmap.typeLabel', { type: (selected as any).type })}</div>}

          <div style={{ marginTop: 10, display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <a
              href={`https://ravencolonial.com/#sys=${encodeURIComponent((selected as any).system_name || (selected as any).name)}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 11, color: '#e67e22', textDecoration: 'none', padding: '3px 8px', background: 'rgba(230,126,34,0.1)', borderRadius: 4, border: '1px solid rgba(230,126,34,0.3)' }}
            >
              <IconPlane size={10} /> Raven <IconExternalLink size={12} />
            </a>
            <a
              href={`https://www.edsm.net/en/system?systemName=${encodeURIComponent((selected as any).system_name || (selected as any).name)}`}
              target="_blank"
              rel="noopener noreferrer"
              style={{ fontSize: 11, color: '#3b82f6', textDecoration: 'none', padding: '3px 8px', background: 'rgba(59,130,246,0.1)', borderRadius: 4, border: '1px solid rgba(59,130,246,0.3)' }}
            >
              <IconGlobe size={10} /> EDSM <IconExternalLink size={12} />
            </a>
          </div>
        </div>
      )}

      <Canvas
        camera={{ position: [0, 35000, 0], fov: 45, near: 1, far: 200000 }}
        gl={{ antialias: true, alpha: false, powerPreference: 'high-performance' }}
        style={{ background: '#000000', width: '100%', height: '100%' }}
        frameloop="demand"
      >
        <Suspense fallback={null}>
          <GalaxyScene
            hubs={visibleHubs}
            allRouteSystems={visibleRouteMarkers}
            routeLinePoints={uniqueRouteSystems}
            squadronRouteSystems={uniqueProjectRoute}
            atlasCandidates={atlasCandidates}
            pilots={pilots}
            noMarketSystems={visibleNoMarketSystems}
            marketResults={visibleMarketResults}
            showKnownSystems={showKnownSystems}
            showSquadronRoute={!compactMap && showProjectRoute}
            showAtlasCandidates={!compactMap && showAtlasCandidates}
            showPilots={!compactMap && showPilots}
            showMarketResults={!compactMap && showMarketResults}
            showNoMarketSystems={!compactMap && showNoMarketSystems}
            visitedSystems={visited?.visible?visited.filtered:[]}
            selectedVisitedSystem={visited?.selected??null}
            onSelectVisitedSystem={handleSelectVisitedSystem}
            detentionFacilities={detention?.visible?detention.facilities:[]}
            selectedDetentionKey={detention?.selected?.key??null}
            onSelectDetention={point=>{clearLayerSelections();setGalaxyPick(null);setSelectedNebula(null);setSelectedCarrierKey(null);setSelectedHub(null);setSelectedRouteSystem(null);setSelectedAtlasCandidate(null);setSelectedPilot(null);detention?.select(point);}}
            carrierGroups={carrierGroups}
            showCarriers={showCarriers}
            showCarrierHistory={carrierHistory}
            selectedCarrierKey={selectedCarrierGroup?.key ?? null}
            onSelectCarrierGroup={handleSelectCarrierGroup}
            powerplaySystems={powerplaySystems}
            showPowerplay={powerplayVisible}
            selectedPowerplay={selectedPowerplay}
            onPickPowerplay={handleSelectPowerplay}
            onHoverPowerplay={handleHoverPowerplay}
            factionPoints={factionPoints}
            showFactions={factionsVisible}
            selectedFaction={selectedFaction}
            onPickFaction={handleSelectFaction}
            onHoverFaction={handleHoverFaction}
            showRegionLabels={showRegionLabels}
            showRegionBoundaries={showRegionBoundaries}
            showNebulae={showNebulae}
            nebulaKinds={nebulaKinds}
            showNebulaLabels={showNebulaLabels}
            selectedNebulaName={selectedNebula?.name ?? null}
            onSelectNebula={handleSelectNebula}
            showRingZone={showRingZone}
            allSystemsData={allSystemsData}
            showAllSystems={showAllSystems && !!allSystemsData}
            allSystemsMask={classMask}
            selectedAllSystem={galaxyPick}
            onPickAllSystem={handlePickAllSystem}
            onEmptyMapClick={handleClearSelection}
            onSelectHub={handleSelectHub}
            onSelectRouteSystem={handleSelectRouteSystem}
            onSelectAtlasCandidate={handleSelectAtlasCandidate}
            onSelectPilot={handleSelectPilot}
            selectedHubId={selectedHub?.id ?? null}
            selectedRouteSystemId={selectedRouteSystem?.id ?? null}
            selectedAtlasCandidateId={selectedAtlasCandidate?.id ?? null}
            selectedPilotId={selectedPilot?.user_id ?? null}
            focusTarget={focusTarget}
            resetCamera={resetCamera}
            searchProgress={searchProgress}
            searchResult={showSearchResult ? searchResult : null}
          />
        </Suspense>
      </Canvas>
    </div>
  );
}
