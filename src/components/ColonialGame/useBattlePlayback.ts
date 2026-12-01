'use client';
import { useEffect, useRef, useState } from 'react';
import { BATTLE_ROUND_MS, battlePhase, type AnimationPhase } from '@/lib/colonialFleetPresentation';
import type { BattleRecord } from '@/lib/colonialTacticalBattle';
export type PlaybackClock = { progress: number; running: boolean; motion: boolean };
/** One presentation clock. No simulation, network requests or per-frame React state updates. */
export function useBattlePlayback(record: BattleRecord) {
  const [round, setRound] = useState(0),
    [playing, setPlaying] = useState(false),
    [rate, setRate] = useState(1),
    [motion, setMotion] = useState(false),
    [phase, setPhase] = useState<AnimationPhase>('complete');
  const clock = useRef<PlaybackClock>({ progress: 1, running: false, motion: false });
  const cursor = useRef(0),
    phaseRef = useRef<AnimationPhase>('complete');
  const key = JSON.stringify(record),
    total = record.frames.length;
  const mark = (value: AnimationPhase) => {
    if (phaseRef.current !== value) {
      phaseRef.current = value;
      setPhase(value);
    }
  };
  const pause = () => {
    clock.current.running = false;
    setPlaying(false);
  };
  const seek = (value: number) => {
    pause();
    cursor.current = value;
    clock.current.progress = 1;
    setRound(value);
    mark('complete');
  };
  useEffect(() => {
    seek(0);
  }, [key]);
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    const update = () => setMotion(media ? !media.matches : false);
    update();
    media?.addEventListener('change', update);
    const visibility = () => {
      if (document.hidden) pause();
    };
    document.addEventListener('visibilitychange', visibility);
    return () => {
      media?.removeEventListener('change', update);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, []);
  useEffect(() => {
    clock.current.motion = motion;
  }, [motion]);
  useEffect(() => {
    if (!playing) return;
    if (document.hidden) {
      pause();
      return;
    }
    clock.current.running = motion;
    let request = 0,
      timeout: ReturnType<typeof setTimeout> | undefined,
      last: number | undefined;
    const finishRound = () => {
      if (cursor.current >= total) {
        clock.current.progress = 1;
        mark('complete');
        pause();
        return false;
      }
      cursor.current++;
      clock.current.progress = 0;
      setRound(cursor.current);
      mark('maneuver');
      return true;
    };
    if (motion) {
      const tick = (timestamp: number) => {
        if (document.hidden) {
          pause();
          return;
        }
        const dt = last === undefined ? 0 : Math.max(0, timestamp - last);
        last = timestamp;
        clock.current.progress = Math.min(1, clock.current.progress + (dt * rate) / BATTLE_ROUND_MS);
        mark(battlePhase(clock.current.progress));
        if (clock.current.progress >= 1 && !finishRound()) return;
        request = requestAnimationFrame(tick);
      };
      request = requestAnimationFrame(tick);
    } else {
      // Reduced motion: bounded static snapshots, not a 60fps loop with invisible animation.
      const next = () => {
        clock.current.progress = 1;
        mark('complete');
        if (cursor.current >= total) {
          pause();
          return;
        }
        cursor.current++;
        setRound(cursor.current);
        timeout = setTimeout(next, BATTLE_ROUND_MS / rate);
      };
      clock.current.progress = 1;
      mark('complete');
      timeout = setTimeout(next, BATTLE_ROUND_MS / rate);
    }
    return () => {
      cancelAnimationFrame(request);
      if (timeout) clearTimeout(timeout);
      clock.current.running = false;
    };
  }, [playing, rate, motion, key, total]);
  const toggle = () => {
    if (playing) {
      pause();
      return;
    }
    if (document.hidden) return;
    if (cursor.current === 0 || clock.current.progress >= 1) {
      cursor.current = cursor.current >= total ? 1 : cursor.current + 1;
      clock.current.progress = 0;
      setRound(cursor.current);
      mark('maneuver');
    }
    clock.current.running = motion;
    setPlaying(true);
  };
  return { round, playing, rate, setRate, motion, setMotion, phase, clock, seek, toggle };
}
