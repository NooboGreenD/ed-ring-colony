'use client';

import { useRef, useEffect, useMemo } from 'react';
import { OrbitControls } from '@react-three/drei';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { GalaxyBackground } from './GalaxyBackground';
import { NebulaField } from './NebulaField';
import { RingZone } from './RingZone';
import { VisitedSystemsPoints } from './VisitedSystemsPoints';
import type { VisitedSystem } from '@/lib/visitedSystems';
import { DetentionMarkers } from './DetentionMarkers';
import type { DetentionFacility } from '@/lib/detention';
import { LandmarkMarkers } from './LandmarkMarkers';
import { GalaxyRegionMarkers } from './GalaxyRegionMarkers';
import { GalaxyRegionBoundaries } from './GalaxyRegionBoundaries';
import { GalacticRegions } from './GalacticRegions';
import { RouteLine } from './RouteLine';
import { RouteMarkers } from './RouteMarkers';
import { HubMarkers } from './HubMarkers';
import { AtlasMarkers } from './AtlasMarkers';
import { PilotMarkers } from './PilotMarkers';
import { CarrierMarkers } from './CarrierMarkers';
import { NoMarketMarkers } from './NoMarketMarkers';
import { MarketResultMarkers, type MarketResult } from './MarketResultMarkers';
import { AllSystemsPoints, MapClickLayer, SelectedStarRing, useMapPositions, type MapClickPoints } from './AllSystemsPoints';
import { PowerplayPoints, PowerplaySelection, usePowerplayPositions } from './PowerplayPoints';
import { FactionPoints, FactionSelection, useFactionPositions } from './FactionPoints';
import { SearchProgressLayer } from './SearchProgressLayer';
import type { Pilot } from './PilotMarkers';
import { eliteToThreeCentered } from '@/lib/ed3dCanon';
import type { AllSystemsData } from '@/lib/galaxySystems';
import type { GalaxyNebula, NebulaKind } from '@/lib/galaxyNebulae';
import type { Hub, RouteSystem } from '@/types/hub';
import type { AtlasCandidate } from '@/types/atlas';
import type { AtlasSearchProgress } from '@/lib/atlasSearchProgress';
import type { CarrierSystemGroup } from '@/lib/carrierMap';
import type { PowerplaySystem } from '@/lib/powerplay';
import type { BgsMapPoint } from '@/lib/bgs';

function DataWatcher({
  routeLinePoints,
  allRouteSystems,
  hubs,
  invalidate,
}: {
  routeLinePoints: RouteSystem[];
  allRouteSystems: RouteSystem[];
  hubs: Hub[];
  invalidate: () => void;
}) {
  const previousHash = useRef('');

  useEffect(() => {
    const hash = JSON.stringify({
      line: routeLinePoints.map((system) => `${system.id}:${system.x}:${system.y}:${system.z}`),
      route: allRouteSystems.map((system) => `${system.id}:${system.status}:${system.progress}`),
      hubs: hubs.map((hub) => `${hub.id}:${hub.status}:${hub.progress}`),
    });

    if (hash !== previousHash.current) {
      previousHash.current = hash;
      invalidate();
    }
  }, [routeLinePoints, allRouteSystems, hubs, invalidate]);

  return null;
}

/**
 * Точка, к которой летит камера. `viewDistance` — с какого расстояния смотреть
 * (обзор набора систем); без него — обычный подлёт к одной системе.
 */
export type FocusTarget = THREE.Vector3 & { viewDistance?: number };

interface GalaxySceneProps {
  hubs: Hub[];
  /** Marker points after the UI status/layer filters have been applied. */
  allRouteSystems: RouteSystem[];
  /** Full ordered main route. It is separate so status filters don't redraw a fake route. */
  routeLinePoints?: RouteSystem[];
  squadronRouteSystems?: RouteSystem[];
  atlasCandidates?: AtlasCandidate[];
  pilots?: Pilot[];
  noMarketSystems?: Array<{ system_name: string; x: number; y: number; z: number }>;
  marketResults?: MarketResult[];
  showKnownSystems?: boolean;
  showSquadronRoute?: boolean;
  showAtlasCandidates?: boolean;
  showPilots?: boolean;
  showMarketResults?: boolean;
  showNoMarketSystems?: boolean;
  /** Авианосцы по системам (уже после фильтра слоя). */
  visitedSystems?: VisitedSystem[];
  selectedVisitedSystem?: VisitedSystem | null;
  onSelectVisitedSystem?: (point:VisitedSystem)=>void;
  detentionFacilities?: DetentionFacility[];
  selectedDetentionKey?: string|null;
  onSelectDetention?: (point:DetentionFacility)=>void;
  carrierGroups?: CarrierSystemGroup[];
  showCarriers?: boolean;
  /** Линии выполненных прыжков за неделю (фильтр слоя «История недели»). */
  showCarrierHistory?: boolean;
  selectedCarrierKey?: string | null;
  onSelectCarrierGroup?: (group: CarrierSystemGroup | null) => void;
  /** Слой PowerPlay (Atlas): системы держав после фильтра вкладки. */
  powerplaySystems?: PowerplaySystem[];
  showPowerplay?: boolean;
  selectedPowerplay?: PowerplaySystem | null;
  onPickPowerplay?: (system: PowerplaySystem) => void;
  /** Курсор над системой слоя PowerPlay (или ушёл с неё): подсказка и «рука». */
  onHoverPowerplay?: (system: PowerplaySystem | null, at: { x: number; y: number } | null) => void;
  /** Слой «Фракции» (Atlas): населённые системы или системы выбранных фракций. */
  factionPoints?: BgsMapPoint[];
  showFactions?: boolean;
  selectedFaction?: BgsMapPoint | null;
  onPickFaction?: (point: BgsMapPoint) => void;
  onHoverFaction?: (point: BgsMapPoint | null, at: { x: number; y: number } | null) => void;
  showRegionLabels?: boolean;
  showRegionBoundaries?: boolean;
  showNebulae?: boolean;
  /** Типы туманностей, которые остаются на карте. */
  nebulaKinds?: NebulaKind[];
  showNebulaLabels?: boolean;
  selectedNebulaName?: string | null;
  onSelectNebula?: (nebula: GalaxyNebula | null) => void;
  showRingZone?: boolean;
  /** Experimental layer: every known system in the galaxy (Spansh dump). */
  allSystemsData?: AllSystemsData | null;
  showAllSystems?: boolean;
  allSystemsMask?: number;
  selectedAllSystem?: { x: number; y: number; z: number } | null;
  onPickAllSystem?: (id64: string, index: number) => void;
  onEmptyMapClick?: () => void;
  onSelectHub?: (hub: Hub | null) => void;
  onSelectRouteSystem?: (point: RouteSystem | null) => void;
  onSelectAtlasCandidate?: (candidate: AtlasCandidate | null) => void;
  onSelectPilot?: (pilot: Pilot | null) => void;
  selectedHubId?: number | null;
  selectedRouteSystemId?: number | null;
  selectedAtlasCandidateId?: string | null;
  selectedPilotId?: string | null;
  focusTarget?: THREE.Vector3 | null;
  resetCamera?: number;
  /** Прогресс активного поиска Atlas: рисуется поверх остальных слоёв. */
  searchProgress?: AtlasSearchProgress | null;
  /**
   * Закреплённый итог поиска: остаётся на карте после завершения, пока
   * пользователь не уберёт его (см. lib/atlasSearchProgress).
   */
  searchResult?: AtlasSearchProgress | null;
}

export function GalaxyScene({
  hubs,
  allRouteSystems,
  routeLinePoints = allRouteSystems,
  squadronRouteSystems = [],
  atlasCandidates = [],
  pilots = [],
  noMarketSystems = [],
  marketResults = [],
  showKnownSystems = true,
  showSquadronRoute = true,
  showAtlasCandidates = true,
  showPilots = true,
  showMarketResults = true,
  showNoMarketSystems = true,
  visitedSystems = [],
  selectedVisitedSystem = null,
  onSelectVisitedSystem,
  detentionFacilities = [],
  selectedDetentionKey = null,
  onSelectDetention,
  carrierGroups = [],
  showCarrierHistory = true,
  showCarriers = true,
  selectedCarrierKey = null,
  onSelectCarrierGroup,
  powerplaySystems = [],
  showPowerplay = false,
  selectedPowerplay = null,
  onPickPowerplay,
  onHoverPowerplay,
  factionPoints = [],
  showFactions = false,
  selectedFaction = null,
  onPickFaction,
  onHoverFaction,
  showRegionLabels = true,
  showRegionBoundaries = true,
  showNebulae = true,
  nebulaKinds,
  showNebulaLabels = true,
  selectedNebulaName = null,
  onSelectNebula,
  showRingZone = true,
  allSystemsData = null,
  showAllSystems = false,
  allSystemsMask = 0x3ffff,
  selectedAllSystem = null,
  onPickAllSystem,
  onEmptyMapClick,
  onSelectHub,
  onSelectRouteSystem,
  onSelectAtlasCandidate,
  onSelectPilot,
  selectedHubId,
  selectedRouteSystemId,
  selectedAtlasCandidateId,
  selectedPilotId,
  focusTarget,
  resetCamera,
  searchProgress = null,
  searchResult = null,
}: GalaxySceneProps) {
  const controlsRef = useRef<any>(null);
  const { camera, invalidate } = useThree();
  const mapPositions = useMapPositions(showAllSystems ? allSystemsData : null);
  const powerplayVisible = showPowerplay && powerplaySystems.length > 0;
  const powerplayPositions = usePowerplayPositions(powerplayVisible ? powerplaySystems : null);
  const factionsVisible = showFactions && factionPoints.length > 0;
  const factionPositionsArray = useFactionPositions(factionsVisible ? factionPoints : null);
  const visitedPositions = useMemo(()=>{
    const positions=new Float32Array(visitedSystems.length*3);
    visitedSystems.forEach((p,i)=>eliteToThreeCentered(p).toArray(positions,i*3));
    return positions;
  },[visitedSystems]);
  // Обе «кликабельные» точки слоёв (PowerPlay и фракции) — одно облако выбора:
  // сначала системы держав, за ними системы фракций; индекс говорит, чья точка.
  const layerPick = useMemo<MapClickPoints | null>(() => {
    const ppCount = powerplayVisible && powerplayPositions && onPickPowerplay ? powerplaySystems.length : 0;
    const fCount = factionsVisible && factionPositionsArray && onPickFaction ? factionPoints.length : 0;
    const vCount=onSelectVisitedSystem?visitedSystems.length:0;
    if (ppCount === 0 && fCount === 0 && vCount === 0) return null;
    const positions=new Float32Array((ppCount+fCount+vCount)*3);
    if(ppCount)positions.set(powerplayPositions!,0);
    if(fCount)positions.set(factionPositionsArray!,ppCount*3);
    if(vCount)positions.set(visitedPositions,(ppCount+fCount)*3);
    const hoverEnabled = Boolean((ppCount > 0 && onHoverPowerplay) || (fCount > 0 && onHoverFaction));
    return {
      positions,
      count: ppCount + fCount + vCount,
      pixelRadius: 10,
      onPick: (index: number) => {
        if (index < ppCount) {
          const system = powerplaySystems[index];
          if (system) onPickPowerplay?.(system);
          return;
        }
        if(index<ppCount+fCount){
          const point = factionPoints[index - ppCount];
          if (point) onPickFaction?.(point);
        } else {
          const point=visitedSystems[index-ppCount-fCount];
          if(point)onSelectVisitedSystem?.(point);
        }
      },
      onHover: hoverEnabled
        ? (index: number | null, at: { x: number; y: number } | null) => {
            const inPowerplay = index !== null && index < ppCount;
            onHoverPowerplay?.(inPowerplay ? powerplaySystems[index!] ?? null : null, inPowerplay ? at : null);
            const inFactions = index !== null && index >= ppCount && index < ppCount+fCount;
            onHoverFaction?.(inFactions ? factionPoints[index! - ppCount] ?? null : null, inFactions ? at : null);
          }
        : undefined,
    };
  }, [
    factionPoints, factionPositionsArray, factionsVisible, onHoverFaction, onHoverPowerplay, onPickFaction, onPickPowerplay,
    powerplayPositions, powerplaySystems, powerplayVisible, visitedPositions, visitedSystems, onSelectVisitedSystem,
  ]);
  const layerPointsVisible = powerplayVisible || factionsVisible || visitedSystems.length>0;
  const selectedPosition = selectedAllSystem
    ? (() => {
        const p = eliteToThreeCentered(selectedAllSystem);
        return [p.x, p.y, p.z] as [number, number, number];
      })()
    : null;

  useEffect(() => {
    if (!focusTarget || !controlsRef.current) return;

    const target = focusTarget.clone();
    const viewDistance = (focusTarget as FocusTarget).viewDistance;
    const offset = viewDistance && viewDistance > 0
      ? new THREE.Vector3(0, 0.75, 1).normalize().multiplyScalar(viewDistance)
      : new THREE.Vector3(0, 120, 250);
    const endPosition = target.clone().add(offset);
    const startPosition = camera.position.clone();
    const startTarget = controlsRef.current.target.clone();
    let progress = 0;
    let rafId = 0;

    const animate = () => {
      progress = Math.min(1, progress + 0.03);
      const ease = 1 - Math.pow(1 - progress, 3);
      camera.position.lerpVectors(startPosition, endPosition, ease);
      controlsRef.current.target.lerpVectors(startTarget, target, ease);
      controlsRef.current.update();
      invalidate();
      if (progress < 1) rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [focusTarget, camera, invalidate]);

  useEffect(() => {
    if (!resetCamera || !controlsRef.current) return;

    const startPosition = camera.position.clone();
    const startTarget = controlsRef.current.target.clone();
    const endPosition = new THREE.Vector3(0, 35000, 0);
    const endTarget = new THREE.Vector3(0, 0, 0);
    let progress = 0;
    let rafId = 0;

    const animate = () => {
      progress = Math.min(1, progress + 0.025);
      const ease = 1 - Math.pow(1 - progress, 3);
      camera.position.lerpVectors(startPosition, endPosition, ease);
      controlsRef.current.target.lerpVectors(startTarget, endTarget, ease);
      controlsRef.current.update();
      invalidate();
      if (progress < 1) rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [resetCamera, camera, invalidate]);

  return (
    <>
      <OrbitControls
        ref={controlsRef}
        enablePan
        enableZoom
        enableRotate
        minDistance={10}
        maxDistance={120000}
        target={[0, 0, 0]}
        dampingFactor={0.08}
        enableDamping
      />

      <DataWatcher routeLinePoints={routeLinePoints} allRouteSystems={allRouteSystems} hubs={hubs} invalidate={invalidate} />

      <ambientLight intensity={0.4} />
      <fog attach="fog" args={['#000000', 40000, 140000]} />

      <GalaxyBackground />
      {showNebulae && (
        <NebulaField
          showLabels={showNebulaLabels}
          visibleKinds={nebulaKinds}
          selectedName={selectedNebulaName}
          onSelect={onSelectNebula}
        />
      )}
      {showRingZone && <RingZone />}
      {/* Со слоями PowerPlay и «Фракции» ориентиры не перехватывают клики: Sol — сама система слоя. */}
      <LandmarkMarkers onSelect={onSelectRouteSystem} interactive={!layerPointsVisible} />
      <GalacticRegions />
      <GalaxyRegionMarkers showLabels={showRegionLabels} />
      {showRegionBoundaries && <GalaxyRegionBoundaries />}

      <MapClickLayer
        data={showAllSystems ? allSystemsData : null}
        positions={mapPositions}
        visibleMask={allSystemsMask}
        enabled={showAllSystems && !!allSystemsData && !!mapPositions}
        onPick={onPickAllSystem}
        onEmpty={onEmptyMapClick}
        extraPoints={layerPick}
      />
      {showAllSystems && allSystemsData && mapPositions && (
        <AllSystemsPoints data={allSystemsData} positions={mapPositions} visibleMask={allSystemsMask} />
      )}
      {selectedPosition && <SelectedStarRing position={selectedPosition} />}
      {powerplayVisible && powerplayPositions && (
        <PowerplayPoints systems={powerplaySystems} positions={powerplayPositions} />
      )}
      {showPowerplay && selectedPowerplay && <PowerplaySelection system={selectedPowerplay} />}
      {factionsVisible && factionPositionsArray && (
        <FactionPoints points={factionPoints} positions={factionPositionsArray} />
      )}
      {showFactions && selectedFaction && <FactionSelection point={selectedFaction} />}

      {showKnownSystems && <RouteLine points={routeLinePoints} />}
      {showSquadronRoute && squadronRouteSystems.length > 1 && (
        <RouteLine points={squadronRouteSystems} color="#3b82f6" opacity={0.6} />
      )}
      {showSquadronRoute && squadronRouteSystems.length > 0 && (
        <RouteMarkers
          points={squadronRouteSystems}
          selectedPointId={selectedRouteSystemId}
          onSelectPoint={onSelectRouteSystem}
        />
      )}
      {showKnownSystems && (
        <RouteMarkers
          points={allRouteSystems}
          selectedPointId={selectedRouteSystemId}
          onSelectPoint={onSelectRouteSystem}
        />
      )}
      {showKnownSystems && (
        <HubMarkers hubs={hubs} selectedHubId={selectedHubId} onSelectHub={onSelectHub} />
      )}
      {showAtlasCandidates && (
        <AtlasMarkers candidates={atlasCandidates} selectedId={selectedAtlasCandidateId} onSelect={onSelectAtlasCandidate} />
      )}
      {showPilots && (
        <PilotMarkers pilots={pilots} selectedPilotId={selectedPilotId} onSelectPilot={onSelectPilot} />
      )}
      {showMarketResults && <MarketResultMarkers systems={marketResults} />}
      {showNoMarketSystems && <NoMarketMarkers systems={noMarketSystems} />}
      {showCarriers && carrierGroups.length > 0 && (
        <CarrierMarkers
          groups={carrierGroups}
          selectedKey={selectedCarrierKey}
          onSelect={onSelectCarrierGroup}
          showHistory={showCarrierHistory}
        />
      )}
      {visitedSystems.length>0&&onSelectVisitedSystem&&<VisitedSystemsPoints positions={visitedPositions} selected={selectedVisitedSystem}/>}
      {detentionFacilities.length>0&&onSelectDetention&&<DetentionMarkers facilities={detentionFacilities} selectedKey={selectedDetentionKey} onSelect={onSelectDetention}/>}
      {searchProgress && <SearchProgressLayer progress={searchProgress} result={searchResult} />}
    </>
  );
}
