'use client';
import { MEGA_TYPES } from '@/lib/colonialStateMegasCatalog';
import PoliticsPanel from './PoliticsPanel';
import { warehouseCapacity } from '@/lib/colonialCapacity';
import { CombatResultDialog } from './FleetOperations';
import { manifestCount, flotillaSight } from '@/lib/colonialFlotillas';
import { createPortal } from 'react-dom';
import OutpostPanel from './OutpostPanel';
import SectorPanel from './SectorPanel';
import { publicInfluenceRows } from '@/lib/colonialSectors';
import BuildingIcon from './BuildingIcon';
import {
  abortableGalaxyRead,
  GALAXY_READ_TIMEOUT,
  galaxyReadRetryDelay,
} from '@/lib/colonialGalaxyConnection';
import ColonyCommandDeck from './ColonyCommandDeck';
import ResourceIcon from './ResourceIcon';
import { TECH } from '@/lib/colonialGalaxy';
import { industryColony } from '@/lib/colonialIndustry';
import AchievementsPanel from './AchievementsPanel';
import ExpeditionPanel from './ExpeditionPanel';
import CoordinatorProgress from './CoordinatorProgress';
import AdministratorPanel from './AdministratorPanel';
import ExpansionPanel from './ExpansionPanel';
import automationStyles from './Automation.module.css';
import { DysonPanel, FleetPanel } from './EmpireDevelopment';
import ResearchTree from './ResearchTree';
import EmpireSkillTree from './EmpireSkillTree';
import { empireSkillPoints } from '@/lib/colonialEmpireSkills';
import treeStyles from './DevelopmentTree.module.css';
import { freshFleet } from '@/lib/colonialFleet';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useRef, useState, useMemo } from 'react';
import { authFetch, supabase } from '@/lib/supabaseClient';
import {
  BUILDINGS,
  RESOURCE_NAMES,
  SITES,
  actionError,
  marketPrice,
  powerBalance,
  type Action,
  type Building,
  type Resource,
} from '@/lib/colonialGame';
import {
  GALAXY,
  NEW_COLONY_XP,
  systemName,
  GALAXY_SIZE,
  SPECIAL_POINTS,
  empireProduction,
  sectorError,
  sectorCost,
  baseInfluence,
  type EmpireAccount,
  type EmpireCommand,
  type GalaxyWorld,
  type SectorState,
} from '@/lib/colonialGalaxy';
import { expandGalaxyView } from '@/lib/colonialGalaxyView';
import { pirateMap, explorationSight, surveyDiscount, RELIC_IDS } from '@/lib/colonialExploration';
import { GALAXY_NEIGHBORS } from '@/lib/colonialGalaxyMap';
import { galaxyVisibility } from '@/lib/colonialGalaxyVisibility';
import GalaxyMap, { FACTION_COLORS } from './GalaxyMap';
import { NEUTRAL_COLOR, PLAYER_COLORS } from './galaxyPalette';
import styles from './Galaxy.module.css';
import { ColonyEconomy, ConstructionProgress, signedAmount } from './ColonyOverview';
const ColonyScene = dynamic(() => import('./ColonyScene'), {
  ssr: false,
  loading: () => <p>Загрузка 3D-орбиты…</p>,
});
type View =
  | 'politics'
  | 'outposts'
  | 'galaxy'
  | 'colony'
  | 'research'
  | 'achievements'
  | 'ranking'
  | 'guide'
  | 'dyson'
  | 'navy'
  | 'civil';
const tabs: [View, string, string][] = [
  ['galaxy', 'Галактика', '✧'],
  ['colony', 'Колония', '◉'],
  ['civil', 'Гражданские операции', '⌁'],
  ['outposts', 'Колонии', '◎'],
  ['research', 'Технологии', '⌬'],
  ['dyson', 'Сфера Дайсона', '☼'],
  ['navy', 'Флот', '⋀'],
  ['politics', 'Держава', '⚜'],
  ['achievements', 'Достижения', '◇'],
  ['ranking', 'Влияние', '♜'],
  ['guide', 'Справочник', '?'],
];
const neutralWorld = (): GalaxyWorld => ({
  revision: 1,
  sectors: GALAXY.map((s) => ({
    id: s.id,
    relation: 'neutral',
    name: 'Свободная система',
    color: NEUTRAL_COLOR,
    garrison: 0,
    shieldUntil: 0,
    version: 1,
  })),
  leaderboard: [],
  events: [],
  serverTime: Date.now(),
});
const cost = (s: Partial<Record<Resource, number>>) =>
  Object.entries(s)
    .map(([k, v]) => `${v} ${RESOURCE_NAMES[k as Resource].toLowerCase()}`)
    .join(' · ');
export default function GalaxyGame() {
  const [user, setUser] = useState<string | null | undefined>(undefined);
  const [account, setAccount] = useState<EmpireAccount | null>(null);
  const [catalogNames, setCatalogNames] = useState<Record<number, string>>({});
  useEffect(() => {
    const controller = new AbortController();
    void fetch('/api/colonial-galaxy/names', {
      signal: controller.signal,
      credentials: 'omit',
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.names || controller.signal.aborted) return;
        const names: Record<number, string> = {};
        for (const [id, name] of Object.entries(data.names))
          if (
            Number.isInteger(Number(id)) &&
            Number(id) >= 0 &&
            Number(id) < GALAXY_SIZE &&
            typeof name === 'string' &&
            name.length > 0 &&
            name.length <= 120
          )
            names[Number(id)] = name;
        setCatalogNames(names);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);
  const [world, setWorld] = useState<GalaxyWorld>(neutralWorld);
  const [localReady, setLocalReady] = useState(false);
  const [worldId, setWorldId] = useState(1);
  const worldRef = useRef(1);
  const [worlds, setWorlds] = useState<
    {
      id: number;
      players: number;
      occupied: number;
      cycle: number;
      joined: boolean;
    }[]
  >([]);
  const worldMenu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const dismiss = (event: PointerEvent) => {
      if (worldMenu.current && !worldMenu.current.contains(event.target as Node))
        worldMenu.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && worldMenu.current?.open) {
        event.preventDefault();
        worldMenu.current.open = false;
        worldMenu.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  const [view, setView] = useState<View>('galaxy');
  const [developmentMode, setDevelopmentMode] = useState<'research' | 'skills'>('research');
  const [selected, setSelected] = useState(0);
  const [site, setSite] = useState(0);
  const [strength, setStrength] = useState(2);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [readStatus, setReadStatus] = useState<'loading' | 'ready' | 'retrying'>('loading');
  const retryRead = useRef<{
    failures: number;
    nextAt: number;
    limitedUntil?: number;
  }>({
    failures: 0,
    nextAt: 0,
  });
  const readController = useRef<AbortController | null>(null);
  const [notice, setNotice] = useState('');
  const [now, setNow] = useState(Date.now());
  const [offset, setOffset] = useState(0);
  const [three, setThree] = useState(false);
  const headquarters = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!localReady) return;
    const oldOverflow = document.body.style.overflow;
    const previousFocus = document.activeElement;
    // The full-page game is portalled outside the site chrome. Keep that chrome
    // out of keyboard navigation while preserving its prior state on exit.
    const background = Array.from(document.body.children)
      .filter((el): el is HTMLElement => el instanceof HTMLElement && el !== headquarters.current)
      .map((el) => ({ el, inert: el.inert }));
    document.body.style.overflow = 'hidden';
    for (const { el } of background) el.inert = true;
    headquarters.current?.focus({ preventScroll: true });
    return () => {
      document.body.style.overflow = oldOverflow;
      for (const { el, inert } of background) el.inert = inert;
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected)
        previousFocus.focus({ preventScroll: true });
    };
  }, [localReady]);
  const [pendingExpansion, setPendingExpansion] = useState<boolean | null>(null);
  const [pendingVisibility, setPendingVisibility] = useState<boolean | null>(null);
  const identity = useRef<string | null | undefined>(undefined),
    epoch = useRef(0),
    ticket = useRef(0),
    locked = useRef(false),
    refreshing = useRef(false);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    setLocalReady(true);
  }, []);
  useEffect(() => {
    let alive = true,
      events = 0;
    const accept = (id: string | null) => {
      if (!alive || identity.current === id) return;
      const previous = identity.current;
      identity.current = id;
      epoch.current++;
      ticket.current++;
      locked.current = false;
      refreshing.current = false;
      readController.current?.abort();
      retryRead.current = { failures: 0, nextAt: 0 };
      setReadStatus('loading');
      setUser(id);
      setAccount(null);
      setPendingVisibility(null);
      setPendingExpansion(null);
      setWorld(neutralWorld());
      setWorlds([]);
      setBusy(false);
      setOffset(0);
      setError('');
      if (previous !== undefined) setNotice('');
    };
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_e, s) => {
      events++;
      accept(s?.user.id ?? null);
    });
    void supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!events) accept(data.session?.user.id ?? null);
      })
      .catch(() => {
        if (!events) accept(null);
      });
    return () => {
      alive = false;
      epoch.current++;
      ticket.current++;
      readController.current?.abort();
      subscription.unsubscribe();
    };
  }, []);
  async function refresh(force = true) {
    if (identity.current === undefined || locked.current || refreshing.current) return;
    // Even explicit refresh/tab navigation must respect a server rate-limit cooldown.
    if (Date.now() < (retryRead.current.limitedUntil ?? 0)) return;
    if (!force && Date.now() < retryRead.current.nextAt) return;
    refreshing.current = true;
    const controller = new AbortController();
    readController.current = controller;
    const timeout = setTimeout(() => controller.abort(), GALAXY_READ_TIMEOUT);
    let retryAfter: string | null = null;
    let rateLimited = false;
    const gen = epoch.current,
      read = ++ticket.current;
    setBusy(true);
    try {
      const r = await abortableGalaxyRead(
        authFetch(`/api/colonial-galaxy?world=${worldRef.current}&compact=1`, {
          cache: 'no-store',
          signal: controller.signal,
        }),
        controller.signal,
      );
      retryAfter = r.headers.get('Retry-After');
      rateLimited = r.status === 429;
      const d = await r.json().catch(() => ({ error: 'Нет связи с сервером галактики.' }));
      if (gen !== epoch.current || read !== ticket.current) return;
      if (!r.ok) throw Error(d.error || 'Нет связи с галактикой.');
      const nextWorld = expandGalaxyView(d.world);
      if (
        !Array.isArray(d.worlds) ||
        !Number.isFinite(d.world.serverTime) ||
        (d.account !== null && (!d.account?.profile || !Number.isInteger(d.account.version)))
      )
        throw Error('Сервер вернул неполные данные галактики.');
      setReadStatus('ready');
      retryRead.current = { failures: 0, nextAt: 0 };
      setError('');
      setAccount(d.account);
      setWorld(nextWorld);
      setWorlds(d.worlds ?? []);
      setOffset(d.world.serverTime - Date.now());
    } catch (e) {
      if (gen === epoch.current && read === ticket.current) {
        setReadStatus('retrying');
        const failures = retryRead.current.failures + 1;
        const nextAt = Date.now() + galaxyReadRetryDelay(failures, retryAfter);
        retryRead.current = {
          failures,
          nextAt,
          limitedUntil: rateLimited ? nextAt : undefined,
        };
        setError(
          controller.signal.aborted
            ? 'Сервер галактики не ответил вовремя. Подключение будет повторено.'
            : e instanceof Error
              ? e.message
              : 'Ошибка связи.',
        );
      }
    } finally {
      clearTimeout(timeout);
      if (readController.current === controller) readController.current = null;
      if (gen === epoch.current) refreshing.current = false;
      if (gen === epoch.current && read === ticket.current) setBusy(false);
    }
  }
  useEffect(() => {
    if (user !== undefined) void refresh(false);
  }, [user, worldId]); // eslint-disable-line react-hooks/exhaustive-deps
  const online = !!user;
  const profile = account?.profile;
  const map = useMemo(() => pirateMap(world), [world]);
  const game = useMemo(() => (profile ? industryColony(profile) : undefined), [profile]);
  const serverNow = now + offset;
  const rateLimitWait = Math.max(
    0,
    Math.ceil(((retryRead.current.limitedUntil ?? 0) - now) / 1000),
  );
  const owner = user ?? 'spectator';
  const sectors: SectorState[] = useMemo(
    () =>
      map.sectors.map((s) => ({
        id: s.id,
        owner: s.relation === 'own' ? owner : s.relation === 'rival' ? `rival-${s.id}` : null,
        garrison: s.garrison,
        development: s.development ?? 1,
        shieldUntil: s.shieldUntil,
        version: s.version,
      })),
    [map.sectors, owner],
  );
  useEffect(() => {
    if (user === undefined || !localReady) return;
    const update = () => {
      if (document.visibilityState === 'visible') void refresh(false);
    };
    const timer = setInterval(update, profile?.operations?.active.length ? 1200 : 15000);
    document.addEventListener('visibilitychange', update);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', update);
    };
  }, [user, localReady, !!profile?.operations?.active.length]); // eslint-disable-line react-hooks/exhaustive-deps
  function chooseWorld(id: number) {
    readController.current?.abort();
    retryRead.current = {
      failures: 0,
      nextAt: retryRead.current.limitedUntil ?? 0,
      limitedUntil: retryRead.current.limitedUntil,
    };
    setReadStatus('loading');
    worldRef.current = id;
    epoch.current++;
    ticket.current++;
    locked.current = false;
    refreshing.current = false;
    setWorldId(id);
    setAccount(null);
    setWorld(neutralWorld());
    setNotice('');
    setError('');
    setBusy(false);
    setThree(false);
    setSelected(0);
    setOffset(0);
    setPendingVisibility(null);
    setPendingExpansion(null);
  }
  async function joinWorld(requested: number) {
    if (!user || busy || locked.current || readStatus !== 'ready') return;
    locked.current = true;
    setBusy(true);
    const gen = epoch.current;
    try {
      const response = await authFetch('/api/colonial-galaxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'join', worldId: requested }),
      });
      const data = await response.json();
      if (gen !== epoch.current) return;
      if (!response.ok) throw Error(data.error ?? 'Не удалось вступить.');
      if (data.worldId !== worldRef.current) chooseWorld(data.worldId);
      else {
        locked.current = false;
        refreshing.current = false;
        await refresh();
      }
    } catch (e) {
      if (gen === epoch.current) setError(e instanceof Error ? e.message : 'Ошибка вступления.');
    } finally {
      if (gen === epoch.current) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  const [battleRequest, setBattleRequest] = useState(0);
  const [mapFocus, setMapFocus] = useState(0);
  const [ackBattles, setAckBattles] = useState<string[]>([]);
  const [ackLoaded, setAckLoaded] = useState('');
  const ackKey = `combat-ack:${worldId}:${owner}`;
  useEffect(() => {
    let ids: string[] = [];
    try {
      const raw = localStorage.getItem(ackKey);
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (Array.isArray(parsed)) ids = parsed.filter((v) => typeof v === 'string');
          else ids = [raw];
        } catch {
          ids = [raw];
        }
      }
    } catch {}
    setAckBattles(ids);
    setAckLoaded(ackKey);
  }, [ackKey]);
  const latestBattle = profile?.operations?.history.find((r) => !ackBattles.includes(r.id));
  const resultOpen = ackLoaded === ackKey && !!latestBattle;
  const acknowledgeBattle = () => {
    if (!latestBattle) return;
    const ids = [...ackBattles, latestBattle.id].slice(-30);
    setAckBattles(ids);
    try {
      localStorage.setItem(ackKey, JSON.stringify(ids));
    } catch {}
    const f = profile?.operations?.flotillas.find((f) => f.id === latestBattle.flotilla);
    setSelected(f && manifestCount(f.ships) ? f.location : latestBattle.target);
    setMapFocus((n) => n + 1);
    setView('galaxy');
  };
  async function send(command: EmpireCommand) {
    if (
      !profile ||
      busy ||
      locked.current ||
      identity.current === undefined ||
      !localReady ||
      readStatus !== 'ready'
    )
      return;
    const dueAt = account?.nextShiftAt;
    if (dueAt && dueAt <= (online ? serverNow : now)) {
      setPendingVisibility(null);
      setPendingExpansion(null);
      return;
    }
    if (!account) return;
    locked.current = true;
    ticket.current++;
    const gen = epoch.current;
    setBusy(true);
    setError('');
    setNotice('');
    let reload = false;
    try {
      const r = await authFetch('/api/colonial-galaxy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          worldId: worldRef.current,
          version: account.version,
          worldVersion: world.revision,
          ...command,
        }),
      });
      const d = await r.json();
      if (epoch.current !== gen) return;
      if (!r.ok) {
        if (r.status === 409) {
          reload = true;
          setNotice('Мир изменился. Приказ не повторялся: проверьте обновлённую карту.');
        } else throw Error(d.error || 'Приказ отклонён.');
      } else {
        setAccount(d.account);
        if (command.op === 'battle' || command.op === 'flotillaBattle') {
          setBattleRequest((n) => n + 1);
          setView('navy');
        }
        setNotice(d.message);
        reload =
          !!d.worldChanged ||
          command.op === 'visibility' ||
          command.op === 'realmFound' ||
          command.op === 'realmIdentity';
      }
    } catch (e) {
      if (epoch.current === gen)
        setError(
          `${e instanceof Error ? e.message : 'Нет связи.'} Обновите профиль перед повтором: приказ мог сохраниться.`,
        );
    } finally {
      if (epoch.current === gen) {
        locked.current = false;
        setBusy(false);
        setPendingVisibility(null);
        setPendingExpansion(null);
        if (reload) void refresh();
      }
    }
  }
  const changeView = (v: View) => {
    setView(v);
    if (online && (v === 'galaxy' || v === 'ranking')) void refresh();
  };
  const owned = useMemo(() => map.sectors.filter((s) => s.relation === 'own'), [map.sectors]);
  const sightSources = [
    ...owned.map((s) => s.id),
    ...(profile?.operations?.flotillas.flatMap((f) => flotillaSight(f, serverNow)) ?? []),
    ...(profile?.operations?.history.map((r) => r.target) ?? []),
  ].join(',');
  const visibility = useMemo(
    () =>
      explorationSight(
        galaxyVisibility(sightSources ? sightSources.split(',').map(Number) : []),
        profile?.exploration,
      ),
    [sightSources, profile?.exploration],
  );
  useEffect(() => {
    if (!visibility.has(selected)) setSelected(visibility.values().next().value ?? 0);
  }, [visibility, selected]);
  const occupied = useMemo(
    () => map.sectors.filter((s) => s.relation !== 'neutral' && !s.pirate),
    [map.sectors],
  );
  const factionShares = useMemo(() => {
    const shares = new Array<number>(PLAYER_COLORS.length).fill(0);
    for (const s of occupied) shares[s.color]++;
    return shares;
  }, [occupied]);
  const target = map.sectors.find((s) => s.id === selected)!;
  const selectedMega = target.relation === 'own' && profile?.politics ? profile.megaprojects?.sites[selected] : undefined;
  const meta = {
    ...GALAXY[selected],
    name: systemName(selected, catalogNames),
  };
  const economy = profile
    ? empireProduction(profile, owned, {
        rows: publicInfluenceRows(map.sectors),
        user: String(owned[0]?.color ?? -1),
      })
    : null;
  const nextShiftAt = account?.nextShiftAt;
  const clockPending = readStatus !== 'ready' || (!!nextShiftAt && nextShiftAt <= serverNow);
  const shiftSeconds = nextShiftAt ? Math.max(0, Math.ceil((nextShiftAt - serverNow) / 1000)) : 0;
  const shiftCountdown = `${Math.floor(shiftSeconds / 60)
    .toString()
    .padStart(2, '0')}:${(shiftSeconds % 60).toString().padStart(2, '0')}`;
  const expedition =
    profile && online ? Math.max(0, Math.ceil((profile.expeditionReadyAt - serverNow) / 1000)) : 0;
  const order = (
    label: string,
    action: Exclude<
      Action,
      { type: 'commission' } | { type: 'convoy'; cargo: 'alloy' | 'supplies' }
    >,
    primary = false,
  ) => {
    const reason =
      action.type === 'build' && action.building === 'dataCenter' && !profile?.tech.administration
        ? 'Сначала исследуйте компьютерное администрирование.'
        : game
          ? actionError(game, action)
          : 'Войдите и вступите в мир.';
    return (
      <button
        type="button"
        className={primary ? styles.primary : undefined}
        title={reason ?? label}
        disabled={busy || clockPending || user === undefined || !localReady || !!reason}
        onClick={() => void send({ op: 'action', action })}
      >
        {label}
      </button>
    );
  };
  const openSkills = () => {
    setView('research');
    setDevelopmentMode('skills');
  };
  const territory = (mode: 'claim' | 'attack' | 'fortify' | 'develop') => {
    if (!profile) return null;
    const cmd: Extract<EmpireCommand, { op: 'sector' }> = {
      op: 'sector',
      sector: selected,
      mode,
      strength: mode === 'attack' ? Math.min(strength, profile.tech.fleet + 1) : 1,
    };
    const reason = sectorError(
      profile,
      cmd,
      sectors,
      owner,
      online ? serverNow : Math.max(now, profile.expeditionReadyAt),
    );
    return (
      <div className={styles.operation}>
        <p>{cost(sectorCost(cmd, target, surveyDiscount(profile, selected)))}</p>
        <button
          type="button"
          className={styles.primary}
          disabled={busy || clockPending || user === undefined || !localReady || !!reason}
          onClick={() => {
            if (
              mode !== 'attack' ||
              window.confirm(
                `Атаковать ${meta.name}? Ресурсы будут потрачены и при поражении. Сила ${cmd.strength}, защита ${target.garrison}.`,
              )
            )
              void send(cmd);
          }}
        >
          {mode === 'claim'
            ? 'Основать форпост'
            : mode === 'develop'
              ? 'Развить инфраструктуру'
              : mode === 'fortify'
                ? 'Укрепить гарнизон'
                : 'Отправить флот'}
        </button>
        {reason && <small>{reason}</small>}
      </div>
    );
  };
  const content = (
    <main
      aria-label="Галактический штаб"
      ref={headquarters}
      tabIndex={-1}
      data-expanded="true"
      className={`${styles.shell} ${styles.expanded}`}
    >
      <header className={styles.topbar}>
        <div className={styles.brand}>
          <span>⌬</span>
          <div>
            РУБЕЖ КОЛЬЦА<small>ГАЛАКТИЧЕСКАЯ ЭРА · V3</small>
          </div>
        </div>
        <div className={styles.resourceHud}>
          {(Object.keys(RESOURCE_NAMES) as Resource[]).map((k, i) => (
            <div
              key={k}
              title={`${RESOURCE_NAMES[k]} · вместимость ${profile ? warehouseCapacity(profile).toLocaleString('ru-RU') : '100 000'} · регулярный баланс ${signedAmount(economy?.net[k] ?? 0)} за смену, с технологиями и форпостами; без событий и поставок`}
            >
              <i
                style={{
                  color: ['#efc570', '#b7c0c8', '#cf9d6b', '#a6a0ee', '#93d8aa', '#6dc9ed'][i],
                }}
              >
                <ResourceIcon kind={k} size={25} decorative />
              </i>
              <span>
                <small>{RESOURCE_NAMES[k]}</small>
                <b>{game?.stock[k] ?? '—'}</b>
              </span>
            </div>
          ))}
        </div>
        <Link href="/mini-games" className={styles.backToGames}>
          <span aria-hidden="true">←</span> Мини-игры
        </Link>
        <button
          type="button"
          className={styles.refresh}
          disabled={busy || rateLimitWait > 0}
          onClick={() => void refresh()}
          aria-label="Обновить галактику"
        >
          ↻
        </button>
      </header>
      <div className={styles.commandNavigation}>
        <nav className={styles.topNavigation} aria-label="Разделы стратегии">
          {tabs.map(([v, label, icon]) => (
            <button
              type="button"
              key={v}
              aria-label={label}
              aria-pressed={view === v}
              onClick={() => changeView(v)}
              title={label}
            >
              <span>{icon}</span>
              <small>{label}</small>
            </button>
          ))}
        </nav>
        <details className={styles.worldMenu} ref={worldMenu}>
          <summary aria-label="Информация о мире">
            <span
              aria-hidden="true"
              className={readStatus === 'ready' ? styles.connected : styles.training}
            >
              ●
            </span>
            Мир {worldId} <span aria-hidden="true">⌄</span>
            {readStatus === 'retrying' && <small>Нет связи</small>}
          </summary>
          <div className={styles.worldPopover}>
            <div className={styles.worldToolbar}>
              <label>
                Зеркало мира{' '}
                <select
                  aria-label="Зеркало мира"
                  value={worldId}
                  onChange={(e) => chooseWorld(Number(e.target.value))}
                >
                  {!worlds.length && <option value={worldId}>Мир {worldId}</option>}
                  {worlds.map((w) => (
                    <option key={w.id} value={w.id}>
                      Мир {w.id} · {w.players}/15 пилотов
                      {w.joined ? ' · ваше участие' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <span>
                {worlds.length ? (
                  <>
                    {GALAXY_SIZE} систем · занято {occupied.length} · рекорд смен:{' '}
                    {worlds.find((w) => w.id === worldId)?.cycle ?? 0}
                  </>
                ) : (
                  'Данные мира ещё не загружены'
                )}
              </span>
              {user && readStatus === 'ready' && !account && (
                <button type="button" disabled={busy} onClick={() => void joinWorld(worldId)}>
                  Вступить в этот мир
                </button>
              )}
              {user && readStatus === 'ready' && (
                <button type="button" disabled={busy} onClick={() => void joinWorld(0)}>
                  Найти свободный мир
                </button>
              )}
              {!user && <Link href="/login">Войти для участия</Link>}
            </div>
            <div className={styles.statusLine}>
              <span
                className={readStatus === 'ready' && online ? styles.connected : styles.training}
              >
                {user === undefined
                  ? 'ПРОВЕРКА СЕССИИ'
                  : readStatus !== 'ready'
                    ? readStatus === 'loading'
                      ? 'ПОДКЛЮЧЕНИЕ К МИРУ'
                      : 'НЕТ СВЯЗИ · ПОВТОРНОЕ ПОДКЛЮЧЕНИЕ'
                    : online && account
                      ? 'ОБЩИЙ МИР · КОМАНДИР В СЕТИ'
                      : online
                        ? 'НАБЛЮДАТЕЛЬ · ВСТУПИТЕ ДЛЯ УЧАСТИЯ'
                        : 'НАБЛЮДАТЕЛЬ · УЧАСТИЕ ТОЛЬКО ПОСЛЕ ВХОДА'}
              </span>
              <span>Автосмена каждые 10 минут · в том числе вне игры</span>
              {!online && <Link href="/login">Войти в общий мир ↗</Link>}
            </div>
          </div>
        </details>
      </div>
      <div
        className={`${styles.workspace} ${view === 'research' || view === 'civil' || view === 'politics' ? styles.researchWorkspace : ''}`}
      >
        <div className={styles.center}>
          {error && (
            <div className={styles.error} role="alert">
              {error}
              {readStatus === 'retrying' && (
                <p>
                  {account
                    ? 'Показаны последние полученные данные. Приказы приостановлены до восстановления связи.'
                    : 'Профиль ещё не загружен — это не означает потерю участия или прогресса.'}
                </p>
              )}
              {rateLimitWait > 0 && (
                <p role="status">Повторное подключение через {rateLimitWait} сек.</p>
              )}
              <button
                type="button"
                disabled={busy || rateLimitWait > 0}
                onClick={() => void refresh()}
              >
                Обновить
              </button>
            </div>
          )}
          {notice && (
            <div role="status" className={styles.notice}>
              {notice}
            </div>
          )}
          {!worlds.length ? (
            <div className={styles.empty}>
              <h1>Галактический штаб</h1>
              <p>
                {busy
                  ? 'Загружаем вашу колонию и общую карту…'
                  : 'Не удалось загрузить мир с сервера. Подключение повторяется автоматически; локальные данные не заменяют ваш профиль.'}
              </p>
              <button
                type="button"
                disabled={busy || rateLimitWait > 0}
                onClick={() => void refresh()}
              >
                Повторить подключение
              </button>
            </div>
          ) : (
            <>
              {resultOpen && latestBattle && (
                <CombatResultDialog report={latestBattle} onConfirm={acknowledgeBattle} />
              )}
              {view === 'galaxy' && (
                <GalaxyMap
                  key={worldId}
                  worldId={worldId}
                  fleet={profile?.fleet}
                  operations={profile?.operations}
                  focusRequest={mapFocus}
                  battleSystems={world.battles}
                  megaprojects={profile?.politics ? profile.megaprojects : undefined}
                  exploration={profile?.exploration}
                  now={serverNow}
                  onFleetMove={
                    profile && !busy && !clockPending
                      ? (id) => void send({ op: 'fleetMove', sector: id })
                      : undefined
                  }
                  visibility={visibility}
                  sectors={map.sectors}
                  selected={selected}
                  onSelect={(id) => {
                    if (visibility.has(id)) setSelected(id);
                  }}
                  names={catalogNames}
                />
              )}
              {!profile && view !== 'galaxy' && (
                <section className={styles.page}>
                  <h1>{view === 'ranking' ? 'Прогресс мира' : 'Режим наблюдения'}</h1>
                  <p>
                    Можно смотреть карту и развитие всех миров. Для собственной колонии войдите в
                    аккаунт и вступите в выбранный мир. Прогресс каждого мира независим.
                  </p>
                  {map.leaderboard.map((r) => (
                    <p key={r.rank}>
                      {r.rank}. {r.name} · влияние {r.score} · систем {r.territories}
                    </p>
                  ))}
                </section>
              )}
              {view === 'outposts' && profile && (
                <OutpostPanel
                  profile={profile}
                  sectors={map.sectors}
                  selected={selected}
                  names={catalogNames}
                  busy={busy || clockPending}
                  onSelect={setSelected}
                  send={(c) => void send(c)}
                />
              )}
              {view === 'civil' && profile && (
                <ExpeditionPanel
                  profile={profile}
                  onResearch={() => changeView('research')}
                  now={online ? serverNow : now}
                  busy={busy || clockPending}
                  send={send}
                />
              )}
              {view === 'colony' && game && (
                <section className={styles.colony}>
                  <div className={styles.sectionHeading}>
                    <div>
                      <small>БЕЗОПАСНАЯ ДОМАШНЯЯ СИСТЕМА</small>
                      <h1>Колония «Пионер»</h1>
                    </div>
                    <button type="button" onClick={() => setThree((v) => !v)} aria-pressed={three}>
                      {three ? 'Скрыть 3D' : 'Открыть 3D-орбиту'}
                    </button>
                  </div>
                  {profile && (
                    <ColonyCommandDeck
                      profile={profile}
                      owned={owned.length}
                      onNavigate={changeView}
                    />
                  )}
                  {profile && <CoordinatorProgress profile={profile} onSkills={openSkills} />}
                  {economy && (
                    <ColonyEconomy game={game} report={economy} ownedCount={owned.length} />
                  )}
                  {three && <ColonyScene game={game} selected={site} onSelect={setSite} />}
                  <div className={styles.colonyGrid}>
                    {SITES.map((s, i) => (
                      <button
                        type="button"
                        className={styles.buildingTile}
                        key={i}
                        aria-pressed={site === i}
                        onClick={() => setSite(i)}
                      >
                        <div className={styles.plotBadge}>
                          <span>{String(i + 1).padStart(2, '0')}</span>
                          <b
                            data-status={
                              game.construction.some((q) => q.site === i)
                                ? 'building'
                                : game.sites[i]
                                  ? game.enabled[i] === false
                                    ? 'off'
                                    : economy?.idle.includes(i)
                                      ? 'idle'
                                      : 'on'
                                  : 'empty'
                            }
                          >
                            {game.construction.some((q) => q.site === i)
                              ? 'Стройка'
                              : game.sites[i]
                                ? game.enabled[i] === false
                                  ? 'Пауза'
                                  : economy?.idle.includes(i)
                                    ? 'Простой'
                                    : 'В сети'
                                : 'Свободно'}
                          </b>
                        </div>
                        <span className={styles.buildingArt}>
                          {game.sites[i] ||
                          game.construction.find((q) => q.site === i)?.building ? (
                            <BuildingIcon
                              kind={
                                game.sites[i] ??
                                game.construction.find((q) => q.site === i)!.building
                              }
                            />
                          ) : (
                            '＋'
                          )}
                        </span>
                        <strong>{s.name}</strong>
                        <small>
                          {game.sites[i]
                            ? `${BUILDINGS[game.sites[i]!].short} · ур. ${game.levels[i]}${game.enabled[i] ? '' : ' · консервация'}`
                            : game.construction.some((q) => q.site === i)
                              ? `Стройка · ${game.construction.find((q) => q.site === i)!.eta} смен.`
                              : 'Свободная площадка'}
                        </small>
                        {game.sites[i] && (
                          <div
                            className={styles.plotLevels}
                            aria-label={`Уровень здания ${game.levels[i]} из ${game.sites[i] === 'dataCenter' ? 1 : 5}`}
                          >
                            {Array.from(
                              {
                                length: game.sites[i] === 'dataCenter' ? 1 : 5,
                              },
                              (_, level) => (
                                <i key={level} data-lit={level < game.levels[i]} />
                              ),
                            )}
                          </div>
                        )}
                        {game.construction
                          .filter((q) => q.site === i)
                          .map((q) => (
                            <ConstructionProgress key={q.site} job={q} />
                          ))}
                      </button>
                    ))}
                  </div>
                  <div className={styles.market}>
                    <h2>Торговая биржа</h2>
                    <details>
                      <summary>Условия доставки</summary>
                      <p>
                        Партии по 10 единиц. Четыре рейса; доставка за 2 смены, с работающим
                        терминалом — за 1.
                      </p>
                    </details>
                    <div>
                      {(['ore', 'alloy', 'parts', 'supplies'] as const).map((c) => (
                        <article key={c}>
                          <strong>
                            <ResourceIcon kind={c} size={27} decorative /> {RESOURCE_NAMES[c]}
                          </strong>
                          {order(`Купить · ${marketPrice(game, c, 'buy') * 10} кр.`, {
                            type: 'trade',
                            cargo: c,
                            direction: 'buy',
                          })}
                          {order(`Продать · ${marketPrice(game, c, 'sell') * 10} кр.`, {
                            type: 'trade',
                            cargo: c,
                            direction: 'sell',
                          })}
                        </article>
                      ))}
                    </div>
                    {game.freight.map((f, i) => (
                      <p key={i}>
                        ↗ {RESOURCE_NAMES[f.cargo]}: {f.quantity} · прибытие через {f.eta} смен.
                      </p>
                    ))}
                  </div>
                </section>
              )}
              {view === 'dyson' && profile && (
                <DysonPanel
                  profile={profile}
                  report={economy}
                  busy={busy || clockPending}
                  send={(c) => void send(c)}
                />
              )}
              {view === 'navy' && profile && (
                <FleetPanel
                  battleRequest={battleRequest}
                  profile={profile}
                  sectors={map.sectors}
                  selected={selected}
                  names={catalogNames}
                  now={serverNow}
                  onMap={(id) => {
                    if (id !== undefined) {
                      setSelected(id);
                      setMapFocus((n) => n + 1);
                    }
                    setView('galaxy');
                  }}
                  busy={busy || clockPending}
                  send={(c) => void send(c)}
                />
              )}
              {view === 'politics' && profile && (
                <PoliticsPanel
                  key={worldId}
                  profile={profile}
                  sectors={map.sectors}
                  economy={economy}
                  onMap={(id) => {
                    if (id !== undefined && visibility.has(id)) {
                      setSelected(id);
                      setMapFocus(n => n + 1);
                    }
                    setView('galaxy');
                  }}
                  busy={busy}
                  onCommand={send}
                />
              )}
              {view === 'research' && profile && (
                <section className={styles.page}>
                  <small>РАЗВИТИЕ ЦИВИЛИЗАЦИИ</small>
                  <h1>Технологии и специализация</h1>
                  <p>Исследования открывают экономические преимущества и усиливают флот.</p>
                  <CoordinatorProgress profile={profile} onSkills={openSkills} />
                  <div className={automationStyles.grid}>
                    <ExpansionPanel
                      profile={profile}
                      ownedCount={owned.length}
                      busy={busy || clockPending}
                      enabled={pendingExpansion ?? !profile.expansionPaused}
                      onToggle={(enabled) => {
                        setPendingExpansion(enabled);
                        void send({ op: 'expansion', paused: !enabled });
                      }}
                      send={(c) => void send(c)}
                    />
                    <AdministratorPanel
                      profile={profile}
                      owned={owned}
                      names={catalogNames}
                      busy={busy || clockPending}
                      send={(c) => void send(c)}
                    />
                  </div>
                  <div className={treeStyles.skillTabs} role="group" aria-label="Вид развития">
                    <button
                      type="button"
                      aria-pressed={developmentMode === 'research'}
                      onClick={() => setDevelopmentMode('research')}
                    >
                      Исследования
                      <small>
                        {Object.keys(TECH).length} направлений · технологии и пассивные ядра
                      </small>
                    </button>
                    <button
                      type="button"
                      aria-pressed={developmentMode === 'skills'}
                      onClick={() => setDevelopmentMode('skills')}
                    >
                      Навыки координатора
                      <small>Доступно очков: {empireSkillPoints(profile)}</small>
                    </button>
                  </div>
                  {developmentMode === 'research' ? (
                    <ResearchTree
                      profile={profile}
                      ownedCount={owned.length}
                      busy={busy || clockPending}
                      onResearch={(tech) => void send({ op: 'research', tech })}
                    />
                  ) : (
                    <EmpireSkillTree
                      profile={profile}
                      busy={busy || clockPending}
                      onLearn={(skill) => void send({ op: 'skill', skill })}
                    />
                  )}
                </section>
              )}
              {view === 'achievements' && profile && (
                <AchievementsPanel profile={profile} owned={owned} />
              )}
              {view === 'ranking' && profile && (
                <section className={styles.page}>
                  <small>СОРЕВНОВАНИЕ КОМАНДИРОВ</small>
                  <h1>Баланс влияния</h1>
                  <SectorPanel
                    sectors={map.sectors}
                    selected={selected}
                    onSelect={(id) => {
                      setSelected(id);
                      setView('galaxy');
                    }}
                  />
                  <p>
                    Текущее влияние: инфраструктура + технологии + 100 за систему + 20 за уровень
                    гарнизона + 50 за каждый дополнительный уровень инфраструктуры. При потере
                    системы влияние снижается. XP не заменяет владение территориями.
                  </p>
                  {online ? (
                    <>
                      <label className={styles.checkbox}>
                        <input
                          type="checkbox"
                          checked={pendingVisibility ?? profile.visible}
                          disabled={busy || clockPending}
                          onChange={(e) => {
                            const visible = e.target.checked;
                            setPendingVisibility(visible);
                            void send({ op: 'visibility', visible });
                          }}
                        />
                        Публиковать мой CMDR-позывной и участие в таблице влияния
                      </label>
                      <div className={styles.ranking}>
                        <table>
                          <thead>
                            <tr>
                              <th>#</th>
                              <th>Командир</th>
                              <th>Системы</th>
                              <th>Влияние</th>
                              <th>Уровень</th>
                            </tr>
                          </thead>
                          <tbody>
                            {map.leaderboard.map((r) => (
                              <tr key={r.rank} className={r.isYou ? styles.you : undefined}>
                                <td>{r.rank}</td>
                                <td>
                                  {r.name}
                                  {r.isYou ? ' · вы' : ''}
                                </td>
                                <td>{r.territories}</td>
                                <td>{r.score}</td>
                                <td>{r.level}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      {!map.leaderboard.length && (
                        <p>
                          Пока нет опубликованных участников. Боты и выдуманные игроки в рейтинг не
                          добавляются.
                        </p>
                      )}
                    </>
                  ) : (
                    <p>
                      Симулятор не участвует в соревновании. Войдите в аккаунт проекта для общей
                      карты и рейтинга.
                    </p>
                  )}
                </section>
              )}
              {view === 'guide' && (
                <section className={styles.page}>
                  <small>СПРАВОЧНИК ГАЛАКТИЧЕСКОГО ШТАБА</small>
                  <h1>Бесконечная стратегия</h1>
                  <h2>Экономика без финальной миссии</h2>
                  <p>
                    Сначала стройте энергетику, шахту, металлургию и гидропонику. Руда превращается
                    в сплавы, сплавы — в компоненты, компоненты — в исследования. Объекты вводятся
                    через 1–3 смены. Уровни 1–5 масштабируют выпуск, сырьё, обслуживание и энергию.
                    При дефиците энергии производство останавливается. Можно законсервировать или
                    снести объект. Ремонтный док восстанавливает 5 / 10 / 15 / 20 / 25 п.п.
                    целостности за смену на уровнях 1–5, расходуя энергию, сплавы и компоненты.
                    Расходы дока продолжаются и при 100% целостности.
                  </p>
                  <p>
                    Нет дедлайна, автоматической победы или сброса колонии после смены 36.
                    Экономическая смена проходит автоматически каждые 10 минут, даже вне вкладки:
                    доходы, расходы, строительство и поставки продолжаются. После сбоя сервера
                    пропущенные смены рассчитываются по порядку. Ручного завершения нет. При нулевой
                    целостности прогресс не стирается: используйте ремонт или спасательный рейс.
                  </p>
                  <h2>Территории и захват</h2>
                  <p>
                    Общий мир: {GALAXY_SIZE} систем, до 15 пилотов. После 8 владений доступна
                    автономная экспансия без лимита территорий. Начинайте со стартового маяка; далее
                    доступны только системы по маршрутам от ваших владений. Между рукавами есть
                    редкие переходы. Форпост приносит свой ресурс (1–3 за смену), логистика
                    добавляет снабжение. Потеря территории прекращает её будущий доход, домашняя
                    колония не затрагивается.
                  </p>
                  <p>
                    За каждую впервые присоединённую систему в этом мире: +{NEW_COLONY_XP} XP к
                    опыту координатора. Основание, захват и автоэкспансия учитываются одинаково;
                    потеря и повторное присоединение не повторяют награду. Уже существующие владения
                    не выдают опыт задним числом.
                  </p>
                  <p>
                    Новый или захваченный форпост защищён 10 минут. Обычная экспедиция сравнивает
                    силу с гарнизоном; при поражении ресурсы расходуются. Флот кораблей использует
                    отдельный боевой расчёт с реальными потерями. В штабе флота выберите состав
                    группы, построение и опорную базу. Выжившие возвращаются по таймеру и до
                    возвращения не защищают владения. Резерв атакующего не участвует в вылете.
                    Укрепление не продлевает щит.
                  </p>
                  <h2>Туман войны</h2>
                  <p>
                    Карта открыта в пределах трёх переходов по связям от ваших колоний, а не по
                    расстоянию на экране. После потери или оставления колонии обзор пересчитывается;
                    посещённые ранее системы не остаются открытыми. До первой колонии видны только
                    стартовые маяки для высадки. Скрытые системы не выбираются и не находятся в
                    навигаторе карты. Это визуальный обзор карты: публичный рейтинг и серверные
                    правила владения не изменены.
                  </p>
                  <h2>Общий мир и приватность</h2>
                  <p>
                    Карта обновляется каждые 15 секунд в открытой игре, при возвращении во вкладку и
                    после территориального приказа. При конфликте приказ не повторяется. Участие в
                    рейтинге добровольное; при выключенной публикации ваш владелец на чужой карте
                    подписан «Закрытый позывной». Положение и сила форпостов видны участникам мира.
                    Боевой флот несёт реальные потери; командиры получают опыт. Защита кораблями
                    действует на любой атакованный форпост выбранного мира, но только доступным
                    составом, не кораблями на возвращении.
                  </p>
                  <h2>Колонии и влияние секторов</h2>
                  <p>
                    В разделе «Колонии» развивайте отдельные промышленные, логистические, научные и
                    оборонные районы каждого форпоста. Для ранга района нужен такой же уровень
                    местной инфраструктуры. Потерянные или оставленные районы не восстанавливаются
                    при повторном захвате. Связанные своими маршрутами колонии получают до +2
                    профильного ресурса за смену. Захват 80% всех систем сектора при полном
                    отсутствии соперников даёт влияние на весь сектор и дополнительный доход,
                    включая нейтральные системы. Это не меняет их владельцев и не выдаёт опыт
                    колонизации. Появление соперника сразу отменяет полный контроль.
                  </p>
                  <h2>Гражданские операции</h2>
                  <p>
                    Экспедиционный центр вынесен в отдельный раздел «Гражданские операции». 20
                    контрактов: разведка, промышленность, наука, помощь и торговля. Выбирайте нужную
                    награду и длительность; снабжение списывается при отправке. Группы возвращаются
                    автоматически, в том числе после выхода. Навыки диспетчера, руководителя
                    экспедиций, интенданта и искателя ценностей улучшают новые рейсы. Гражданские
                    миссии не занимают боевой флот, не захватывают системы и не ремонтируют свою
                    колонию.
                  </p>
                  <h2>Прокачка</h2>
                  <p>
                    Каждая смена: +2 XP; новая технология: +40 XP; новая колония: +{NEW_COLONY_XP}{' '}
                    XP за систему однократно; новое достижение: +75 XP однократно. 200 XP на уровень
                    без предела карьеры. Очки влияния зависят от реальных объектов и технологий, а
                    не от количества кликов. Все числа — только для мини-игры; ресурсы проекта и
                    Helper не используются.
                  </p>
                </section>
              )}
            </>
          )}
        </div>
        <aside className={styles.inspector}>
          {!visibility.has(selected) && view !== 'colony' ? (
            <p>Система скрыта туманом войны. Обзор — три перехода от ваших колоний.</p>
          ) : view === 'colony' && game ? (
            <>
              <div className={styles.inspectorHeading}>
                <small>УПРАВЛЕНИЕ ПЛОЩАДКОЙ</small>
                <h2>{SITES[site].name}</h2>
              </div>
              {game.construction.some((q) => q.site === site) ? (
                <div>
                  <ConstructionProgress job={game.construction.find((q) => q.site === site)!} />
                  <p>Прогресс обновляется при завершении смены, а не по таймеру.</p>
                </div>
              ) : game.sites[site] ? (
                <>
                  <BuildingIcon kind={game.sites[site]!} />
                  <h3>{BUILDINGS[game.sites[site]!].name}</h3>
                  <p>{BUILDINGS[game.sites[site]!].description}</p>
                  {BUILDINGS[game.sites[site]!].repair && (
                    <p>
                      Ремонтная мощность ур. {game.levels[site]}: +
                      {BUILDINGS[game.sites[site]!].repair! * game.levels[site]} п.п. целостности за
                      смену при работе объекта.
                    </p>
                  )}
                  <small>
                    Улучшение:{' '}
                    {cost(
                      Object.fromEntries(
                        Object.entries(BUILDINGS[game.sites[site]!].cost).map(([k, v]) => [
                          k,
                          v * game.levels[site],
                        ]),
                      ),
                    )}
                  </small>
                  {order('Улучшить объект', { type: 'upgrade', site })}
                  {order(game.enabled[site] ? 'Законсервировать' : 'Запустить объект', {
                    type: 'toggle',
                    site,
                  })}
                  <button
                    type="button"
                    disabled={busy || clockPending}
                    onClick={() => {
                      if (
                        window.confirm('Демонтировать объект? Вернётся половина базовых сплавов.')
                      )
                        void send({
                          op: 'action',
                          action: { type: 'demolish', site },
                        });
                    }}
                  >
                    Демонтировать
                  </button>
                </>
              ) : (
                <div className={styles.buildList}>
                  {(Object.keys(BUILDINGS) as Building[])
                    .filter((b) => (b === 'relay') === (SITES[site].role === 'relay'))
                    .map((b) => (
                      <article key={b}>
                        <BuildingIcon kind={b} />
                        <h3>{BUILDINGS[b].name}</h3>
                        <details>
                          <summary>Параметры объекта</summary>
                          <p>{BUILDINGS[b].description}</p>
                        </details>
                        <small>
                          {cost(BUILDINGS[b].cost)} · {BUILDINGS[b].turns} смен.
                        </small>
                        {order(`Строить: ${BUILDINGS[b].short}`, {
                          type: 'build',
                          site,
                          building: b,
                        })}
                      </article>
                    ))}
                </div>
              )}
            </>
          ) : (
            <>
              <div className={styles.inspectorHeading}>
                <small>ВЫБРАННАЯ СИСТЕМА · {String(selected + 1).padStart(2, '0')}</small>
                <h2>{meta.name}</h2>
              </div>
              <div
                className={styles.planet}
                style={
                  {
                    '--planet-color': target.realm?.identity.color ?? FACTION_COLORS[target.color],
                  } as React.CSSProperties
                }
              >
                <span />
              </div>
              <div className={styles.systemName}>
                <i style={{ background: target.realm?.identity.color ?? FACTION_COLORS[target.color] }} />
                {target.name}
              </div>
              <dl>
                <div>
                  <dt>Специализация</dt>
                  <dd>{selectedMega?.ready ? MEGA_TYPES[selectedMega.type].short : RESOURCE_NAMES[meta.resource]}</dd>
                </div>
                <div>
                  <dt>{selectedMega?.ready ? 'Экономика' : 'Доход за смену'}</dt>
                  <dd>
                    {selectedMega?.ready ? 'Преобразована' : <>+
                    {meta.richness *
                      (target.relation === 'neutral' ? 1 : (target.development ?? 1))}</>}
                  </dd>
                </div>
                <div>
                  <dt>Инфраструктура</dt>
                  <dd>
                    {target.relation === 'neutral'
                      ? 'Не основана'
                      : `${target.development ?? 1} / 3`}
                  </dd>
                </div>
                <div>
                  <dt>Гарнизон</dt>
                  <dd>{target.garrison} / 5</dd>
                </div>
                <div>
                  <dt>Вход в сектор</dt>
                  <dd>{meta.gateway ? 'Стартовый маяк' : 'Через соседей'}</dd>
                </div>
                <div>
                  <dt>Защитный щит</dt>
                  <dd>
                    {target.shieldUntil > serverNow
                      ? `${Math.ceil((target.shieldUntil - serverNow) / 60000)} мин.`
                      : 'Нет'}
                  </dd>
                </div>
              </dl>
              {meta.gateway && (
                <p>
                  Стартовый маяк: первая колония для нового пилота. Автоматический захват запрещён.
                </p>
              )}
              {selectedMega && <p className={styles.notice}>{MEGA_TYPES[selectedMega.type].name}: {selectedMega.ready ? 'обычный выпуск планеты и районов заменён. Доход, содержание и управление — в разделе колоний.' : 'идёт строительство, обычная экономика пока сохраняется.'}</p>}
              {meta.special && !selectedMega?.ready && (
                <p className={styles.notice}>
                  ◆ {SPECIAL_POINTS[meta.special].name}: {SPECIAL_POINTS[meta.special].description},
                  пока система ваша.
                </p>
              )}
              {profile?.exploration?.surveyed.includes(selected) && (
                <p>Исследовано: основание форпоста на 30% дешевле (после скидки автоэкспансии).</p>
              )}
              {RELIC_IDS.includes(selected) && (
                <p role="status">
                  Инопланетная реликвия: +50% выпуска всех ресурсов на 10 смен, без суммирования.
                  Затем утрата контроля и 144 смены блокировки.
                  {target.shieldUntil > serverNow &&
                    ` До ${new Date(target.shieldUntil).toLocaleString('ru-RU')}: ${target.relation === 'neutral' ? 'захват заблокирован' : 'активна'}.`}
                </p>
              )}
              {target.pirate && (
                <p>
                  Пиратская база. Сначала доставьте флотилию в систему. Дальний рейд без поддержки колоний получает штрафы.
                </p>
              )}
              {profile && target.relation !== 'own' && (
                <p aria-label="Бонус за новую колонию">
                  {profile.colonizationRewards?.includes(selected)
                    ? 'Эта система уже учтена: повторное присоединение не даёт бонусный опыт.'
                    : `Первая колонизация этой системы: +${NEW_COLONY_XP} XP. Один раз за систему в этом мире.`}
                </p>
              )}
              {!profile ? (
                <p>Наблюдение: для приказов вступите в мир.</p>
              ) : target.relation === 'neutral' ? (
                territory('claim')
              ) : target.relation === 'own' ? (
                <>
                  <button type="button" onClick={() => setView('outposts')}>
                    Управлять этой колонией ↗
                  </button>
                  {territory('fortify')}
                  {territory('develop')}
                  <button
                    type="button"
                    disabled={busy || clockPending}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Отказаться от этого форпоста без возврата ресурсов? Его инфраструктура и гарнизон будут потеряны, автоэкспансия приостановится. Домашняя колония останется.' + (selectedMega ? ' Мегаконструкция, все её навыки, вклады, резерв и контракты будут безвозвратно уничтожены.' : ''),
                        )
                      )
                        void send({
                          op: 'sector',
                          mode: 'abandon',
                          sector: selected,
                          strength: 1,
                        });
                    }}
                  >
                    Отказаться от форпоста
                  </button>
                </>
              ) : (
                <>
                  <p>
                    Сначала доставьте флотилию в эту систему. Рейды вне поддержки колоний разрешены:
                    −35% урона, −20% прочности, повышенный расход снабжения.
                  </p>
                  <button type="button" onClick={() => setView('navy')}>
                    Управление флотилиями · перелёт и атака
                  </button>
                </>
              )}
              <div className={styles.factionSummary}>
                <h3>Баланс сил</h3>
                <p>
                  Ваши системы{' '}
                  <strong>
                    {owned.length} / {profile?.tech.expansion ? '∞' : '8'}
                  </strong>
                </p>
                <div className={styles.influenceBar}>
                  {factionShares.map(
                    (count, color) =>
                      count > 0 && (
                        <i
                          key={color}
                          title={`${count} систем`}
                          style={{
                            background: FACTION_COLORS[color],
                            flex: count,
                          }}
                        />
                      ),
                  )}
                </div>
                <p>
                  Свободно систем <strong>{GALAXY_SIZE - occupied.length}</strong>
                </p>
                <p>
                  Готовность флота <strong>{expedition ? `${expedition} с` : 'Готов'}</strong>
                </p>
              </div>
            </>
          )}
        </aside>
      </div>
      <footer className={styles.bottomHud}>
        <button type="button" className={styles.homeCard} onClick={() => setView('colony')}>
          <span className={styles.miniPlanet} />
          <span>
            <b>{profile ? 'Колония «Пионер»' : 'Обзор мира'}</b>
            <small>
              {profile ? 'Домашняя система · не захватывается' : 'Карта и прогресс пилотов'}
            </small>
            {economy && (
              <small>
                За смену: {signedAmount(economy.net.credits)} кр. ·{' '}
                {signedAmount(economy.net.supplies)} снаб.
              </small>
            )}
          </span>
        </button>
        <div className={styles.empireStats}>
          <span>
            ВЛИЯНИЕ{' '}
            <b>
              {profile
                ? baseInfluence(profile) +
                  owned.length * 100 +
                  owned.reduce((a, b) => a + b.garrison * 20 + ((b.development ?? 1) - 1) * 50, 0)
                : '—'}
            </b>
          </span>
          {profile ? (
            <CoordinatorProgress profile={profile} compact onSkills={openSkills} />
          ) : (
            <span>
              УРОВЕНЬ <b>—</b>
            </span>
          )}
          <span>
            ЭНЕРГИЯ <b>{game ? powerBalance(game) : '—'}</b>
          </span>
          <span>
            ЦЕЛОСТНОСТЬ <b>{game?.integrity ?? '—'}%</b>
          </span>
        </div>
        <div className={styles.nextTurn}>
          <small>
            СМЕНА {game?.cycle ?? '—'} · ∞ · ПРИКАЗЫ {game?.actions ?? '—'}/4
          </small>
          {game && (
            <p className={styles.autoShift} role="timer" aria-label="До автоматической смены">
              {nextShiftAt && shiftSeconds > 0
                ? `Автосмена через ${shiftCountdown}`
                : 'Расчёт автоматической смены…'}
              <small>
                {online ? 'Доходы и расходы каждые 10 минут, даже вне игры' : 'Наблюдение'}
              </small>
            </p>
          )}
          {profile &&
            profile.colony.integrity < 100 &&
            order('Ремонт · 20 кр. / 6 сплавов', { type: 'repair' })}
          {profile && profile.colony.integrity < 40 && (
            <button
              type="button"
              disabled={busy || clockPending || profile.colony.cycle < profile.reliefAt}
              onClick={() => void send({ op: 'relief' })}
            >
              Спасательный рейс
            </button>
          )}
        </div>
      </footer>
      <details className={styles.chronicle}>
        <summary>Бортовой журнал · последние события</summary>
        {game?.journal.slice(0, 12).map((e, i) => (
          <p key={i}>
            <span>Смена {e.cycle}</span>
            {e.text}
          </p>
        ))}
        {map.events.map((e, i) => (
          <p key={`world${i}`}>
            <span>{new Date(e.at).toLocaleTimeString('ru-RU')}</span>
            {systemName(e.sector, catalogNames)}:{' '}
            {e.kind === 'abandon'
              ? 'форпост оставлен'
              : e.kind === 'auto'
                ? 'автоматическая экспансия'
                : e.kind === 'develop'
                  ? 'развитие инфраструктуры'
                  : e.kind === 'claim'
                    ? 'основание форпоста'
                    : e.kind === 'fortify'
                      ? 'усиление гарнизона'
                      : 'боевой контакт'}
            .
          </p>
        ))}
      </details>
    </main>
  );
  // Escape transformed/contained application ancestors: the viewport owns its scroll, not body.
  return localReady ? createPortal(content, document.body) : content;
}
