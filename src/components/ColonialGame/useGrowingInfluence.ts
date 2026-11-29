'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { PublicSector } from '@/lib/colonialGalaxy';
import { buildInfluence } from '@/lib/colonialGalaxyInfluence';
import {
  reconcileInfluenceGrowth,
  influenceGrowthAt,
  type InfluenceGrowth,
} from '@/lib/colonialInfluenceGrowth';

export function useGrowingInfluence(sectors: PublicSector[], worldId: number) {
  const previous = useRef<{ world: number; timeline: InfluenceGrowth } | null>(null);
  const [clock, setClock] = useState(0);
  const snapshot = useMemo(() => {
    const now = performance.now(),
      initial = previous.current?.world !== worldId;
    return {
      now,
      timeline: reconcileInfluenceGrowth(
        initial ? new Map() : previous.current!.timeline,
        sectors,
        now,
        initial,
      ),
    };
  }, [sectors, worldId]);
  const reduced =
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const growth = influenceGrowthAt(snapshot.timeline, Math.max(clock, snapshot.now), reduced);
  const signature = JSON.stringify([...growth]);
  useEffect(() => {
    previous.current = { world: worldId, timeline: snapshot.timeline };
    let timer: ReturnType<typeof setTimeout> | undefined,
      cancelled = false;
    const tick = () => {
      if (cancelled || document.visibilityState === 'hidden') return;
      const now = performance.now();
      setClock(now);
      if (influenceGrowthAt(snapshot.timeline, now, reduced).size) timer = setTimeout(tick, 50);
    };
    const visibility = () => {
      if (timer) clearTimeout(timer);
      tick();
    };
    tick();
    document.addEventListener('visibilitychange', visibility);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [snapshot, worldId, reduced]);
  // Polls and camera/renderer changes do not restart the timeline.
  return useMemo(() => buildInfluence(sectors, growth), [sectors, signature]); // eslint-disable-line react-hooks/exhaustive-deps
}
