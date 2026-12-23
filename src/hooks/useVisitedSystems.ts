'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { authFetch, supabase } from '@/lib/supabaseClient';
import type { VisitedSystem } from '@/lib/visitedSystems';
export function useVisitedSystems(active: boolean) {
  const [owner, setOwner] = useState<string | null>(null);
  const [systems, setSystems] = useState<VisitedSystem[]>([]);
  const [status, setStatus] = useState<
    'idle' | 'loading' | 'ready' | 'error' | 'unauthorized'
  >('idle');
  const [visible, setVisible] = useState(false),
    [query, setQuery] = useState('');
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [revision, setRevision] = useState(0);
  const [focusRequest, setFocusRequest] = useState<{
    id: number;
    point: VisitedSystem;
  } | null>(null);
  const id = useRef(0),
    epoch = useRef(0);
  const ownerRef = useRef<string | null | undefined>(undefined);
  useEffect(() => {
    let disposed = false,
      changed = false;
    const reset = (userId: string | null) => {
      if (ownerRef.current === userId) return;
      ownerRef.current = userId;
      epoch.current++;
      setOwner(userId);
      setSystems([]);
      setSelectedKey(null);
      setFocusRequest(null);
      setStatus(userId ? 'idle' : 'unauthorized');
      setQuery('');
    };
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      // Token refresh must not discard data or restart a large directory read.
      if (event === 'TOKEN_REFRESHED') return;
      changed = true;
      reset(session?.user.id ?? null);
    });
    void supabase.auth
      .getSession()
      .then(({ data: { session } }) => {
        if (!disposed && !changed) reset(session?.user.id ?? null);
      })
      .catch(() => {
        if (!disposed && !changed) reset(null);
      });
    return () => {
      disposed = true;
      epoch.current++;
      subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (active) setVisible(true);
  }, [active]);
  const enabled = active || visible;
  useEffect(() => {
    if (!enabled || !owner) return;
    const controller = new AbortController(),
      generation = epoch.current;
    const current = () =>
      !controller.signal.aborted && generation === epoch.current;
    setSystems([]);
    setSelectedKey(null);
    setFocusRequest(null);
    setStatus('loading');
    void (async () => {
      const all: VisitedSystem[] = [];
      let after: string | null = null;
      do {
        const response = await authFetch(
          '/api/atlas/visited' +
            (after ? '?after=' + encodeURIComponent(after) : ''),
          { signal: controller.signal, cache: 'no-store' },
        );
        if (!current()) return;
        if (response.status === 401) {
          setSystems([]);
          setSelectedKey(null);
          setFocusRequest(null);
          setStatus('unauthorized');
          return;
        }
        if (!response.ok) throw Error();
        const page = await response.json();
        if (
          !Array.isArray(page.systems) ||
          !(page.next === null || typeof page.next === 'string')
        )
          throw Error();
        if (page.next !== null && (!page.systems.length || page.next === after))
          throw Error();
        all.push(...page.systems);
        after = page.next;
        if (current()) setSystems([...all]);
      } while (after !== null && current());
      if (current()) setStatus('ready');
    })().catch(() => {
      if (current()) setStatus('error');
    });
    return () => controller.abort();
  }, [enabled, owner, revision]);
  const filtered = useMemo(() => {
    const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return systems.filter((p) =>
      words.every((w) => p.name.toLowerCase().includes(w)),
    );
  }, [systems, query]);
  const select = useCallback((point: VisitedSystem | null) => {
    setSelectedKey(point?.key ?? null);
    if (point) setFocusRequest({ id: ++id.current, point });
  }, []);
  return {
    systems,
    filtered,
    status,
    visible,
    setVisible,
    query,
    setQuery,
    selected: visible
      ? (filtered.find((p) => p.key === selectedKey) ?? null)
      : null,
    select,
    focusRequest,
    refresh: () => setRevision((v) => v + 1),
  };
}
export type VisitedSystemsLayer = ReturnType<typeof useVisitedSystems>;
