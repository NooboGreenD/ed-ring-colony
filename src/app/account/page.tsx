"use client";

import { AVATAR_MAX_BYTES } from '@/lib/imageLimits';
import { useEffect, useState } from "react";
import { useI18n } from "@/lib/i18n/I18nContext";
import { sendInChunks } from "@/lib/importRetry";
import { authFetch, createSupabaseClient, getCurrentUser } from "@/lib/supabaseClient";
import AuthMethods from "@/components/AuthMethods";
import { createJournalParseState, parseJournal, type Delivery } from "@/lib/journalParser";
import { DEFAULT_PRIVACY, PRIVACY_KEYS, privacyPayload, resolvePrivacy, type PrivacySettings } from "@/lib/privacy";
import { TelemetryCollector } from "@/lib/journalTelemetry";
import { CarrierEventCollector } from "@/lib/fleetCarrierCollector";
import { BgsSnapshotCollector } from "@/lib/bgsJournal";
import { avatarFromUser, hasProvider, nickFromUser } from "@/lib/authProfile";
import Link from "next/link";
import AccountPremiumPanel from "@/components/Cosmetics/AccountPremiumPanel";
import HelperLinkPanel from "@/components/Account/HelperLinkPanel";
import CarrierPanel from "@/components/Carriers/CarrierPanel";
import CosmeticAvatar from "@/components/Cosmetics/CosmeticAvatar";
import CosmeticBadge from "@/components/Cosmetics/CosmeticBadge";
import CosmeticCallsign from "@/components/Cosmetics/CosmeticCallsign";
import CosmeticTitle from "@/components/Cosmetics/CosmeticTitle";
import { useCosmeticsFor } from "@/components/Cosmetics/useCosmetics";
import { SQUADRON_MEMBER_LIMIT } from "@/lib/squadronConstants";
import {
  AllegianceIcon,
  IconPower,
  IconActivity,
  IconHomeSystem,
  IconLanguage,
  IconTimezone,
  IconOpenRecruit,
  IconDiscord,
  IconWebsite,
  IconMembers,
  IconProjects,
  IconSquadron,
  IconCheck,
  IconCircle,
  IconTrash,
  IconError,
} from "@/components/Icons";


type Progress = { current: number; total: number; phase: string; pct: number };
type Tab = "profile" | "squadron" | "carrier" | "journals" | "tokens" | "premium" | "builds";

/**
 * Подписи получателей груза в сводке импорта. Ключи — `delivery_kind` из
 * парсера журнала (`src/lib/cargoScope.ts`); порядок фиксированный, чтобы
 * таблица не «прыгала» между загрузками.
 */
const CARGO_KIND_LABELS: Record<string, string> = {
  construction_site: "account.cargoSite",
  colonisation_ship: "account.cargoShip",
  fleet_carrier: "account.cargoCarrier",
  mission_delivery: "account.cargoMission",
  powerplay_delivery: "Powerplay",
  rescue_delivery: "Search and Rescue",
  market_sale: "account.cargoMarket",
  legacy_site: "account.cargoLegacy",
};
const CARGO_KIND_ORDER = [
  "construction_site",
  "colonisation_ship",
  "legacy_site",
  "fleet_carrier",
  "mission_delivery",
  "market_sale",
  "powerplay_delivery",
  "rescue_delivery",
];

export default function AccountPage() {
  const { t, locale, setLocale } = useI18n();
  const [user, setUser] = useState<any>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const cosmetics = useCosmeticsFor(user?.id || null);
  const [files, setFiles] = useState<FileList | null>(null);
  const [summary, setSummary] = useState<any>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [busy, setBusy] = useState(false);
  const [cmdrEdit, setCmdrEdit] = useState("");
  const [newPass, setNewPass] = useState("");
  const [newPass2, setNewPass2] = useState("");
  const [msg, setMsg] = useState("");
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [mySquadron, setMySquadron] = useState<any>(null);
  const [squadronMsg, setSquadronMsg] = useState("");
  // Эскадрилья из журнала игры: приходит с /api/cmdr/squadron и не зависит
  // от состава на сайте (пилот мог не вступать в эскадрилью сайта).
  const [gameSquadron, setGameSquadron] = useState<{
    gameSquadronId: number | null;
    gameSquadronName: string | null;
    gameRank: number | null;
    gameRankName: string | null;
    syncedAt: string | null;
    siteSquadronId: number | null;
  } | null>(null);
  const [showCreateSquadron, setShowCreateSquadron] = useState(false);
  const [newSquadronName, setNewSquadronName] = useState("");
  const [newSquadronTag, setNewSquadronTag] = useState("");
  const [newSquadronDesc, setNewSquadronDesc] = useState("");
  const [tab, setTab] = useState<Tab>("profile");
  const [tokens, setTokens] = useState<any[]>([]);
  const [newTokenName, setNewTokenName] = useState("");
  const [generatedToken, setGeneratedToken] = useState<string | null>(null);
  const [tokenMsg, setTokenMsg] = useState("");
  const [language, setLanguage] = useState("ru");
  const [capiLinked, setCapiLinked] = useState(false);
  // Конфиденциальность досье: что видят другие командиры на странице /cmdr/…
  const [privacy, setPrivacy] = useState<PrivacySettings>({ ...DEFAULT_PRIVACY });
  const [resettingJournals, setResettingJournals] = useState(false);
  const [journalsResetResult, setJournalsResetResult] = useState<string | null>(null);
  const [journalsResetError, setJournalsResetError] = useState<string | null>(null);
  const [myBuilds, setMyBuilds] = useState<any[]>([]);
  const loadBuilds = async () => {
    const response = await authFetch('/api/outfitting/builds', { cache: 'no-store' });
    if (response.ok) setMyBuilds((await response.json()).builds ?? []);
  };

  useEffect(() => {
    if (!user) return;
    (async () => {
      const res = await authFetch('/api/capi/profile');
      if (res.ok) {
        const json = await res.json();
        // Признак привязки — сохранённый токен, а не кэш профиля CAPI:
        // строки в capi_profiles может не быть при живой связи (командир
        // ещё не заходил в игру, Companion API на техобслуживании), и
        // кнопка «Привязать» в такой момент только путала.
        setCapiLinked(Boolean(json.binding?.linked));
      }
    })();
  }, [user]);

  const load = async () => {
    try {
      const currentUser = await getCurrentUser();
      setUser(currentUser);

      if (!currentUser) {
        setProfile(null);
        return;
      }

      const client = createSupabaseClient();
      const { data: profileData } = await client
        .from("profiles")
        .select("*")
        .eq("id", currentUser.id)
        .maybeSingle();

      if (!profileData) {
        await authFetch("/api/auth/ensure-profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{}",
        });
        const { data: ensuredProfile } = await client
          .from("profiles")
          .select("*")
          .eq("id", currentUser.id)
          .maybeSingle();
        setProfile(ensuredProfile);
        setCmdrEdit(ensuredProfile?.cmdr_name ?? "");
        setLanguage(ensuredProfile?.language ?? "ru");
        setLocale(ensuredProfile?.language ?? "ru");
        setPrivacy(resolvePrivacy(ensuredProfile?.privacy_settings));
      } else {
        setProfile(profileData);
        setCmdrEdit(profileData.cmdr_name ?? "");
        setLanguage(profileData.language ?? "ru");
        setLocale(profileData.language ?? "ru");
        setPrivacy(resolvePrivacy(profileData.privacy_settings));
      }
    } catch (loadError) {
      console.error("[Account] Could not load session:", loadError);
      setUser(null);
      setProfile(null);
    } finally {
      setAuthReady(true);
    }
  };

  useEffect(() => {
    const qTab = new URLSearchParams(window.location.search).get('tab');
    if (qTab === 'tokens') setTab('tokens');
    if (qTab === 'carrier') setTab('carrier');
    if (qTab === 'premium') setTab('premium');
    if (qTab === 'builds') { setTab('builds'); void loadBuilds(); }
    load();
  }, []);

  useEffect(() => {
    if (!user) {
      setMySquadron(null);
      return;
    }
    let active = true;
    void (async () => {
      try {
        const res = await authFetch('/api/squadrons/my', { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(json.error || 'Could not load squadron');
        // The endpoint returns the whole detail object, not json.squadron.
        // Clear stale state only after a successful authoritative no-membership
        // response; retain it on a transient request failure.
        if (active) setMySquadron(json.squadron ? json : null);
      } catch (error) {
        console.warn('[Account] Could not load squadron:', error);
      }
      // Эскадрилья из журнала игры — отдельный источник: она есть и у пилота
      // без состава на сайте. Сбой этого запроса не должен ломать вкладку.
      try {
        const res = await authFetch('/api/cmdr/squadron', { cache: 'no-store' });
        const json = await res.json().catch(() => ({}));
        if (active && res.ok && json?.squadron?.gameSquadronId) setGameSquadron(json.squadron);
      } catch (error) {
        console.warn('[Account] Could not load in-game squadron:', error);
      }
    })();
    return () => { active = false; };
  }, [user]);

  if (!authReady) {
    return (
      <main className="card auth-card">
        <p>{t('account.loading')}</p>
      </main>
    );
  }

  if (!user) {
    return (
      <main className="card auth-card">
        <h1>{t('account.title')}</h1>
        <p className="auth-error">{t('account.loginRequired')}</p>
        <Link href="/login" className="btn btn-cyan">{t('account.login')}</Link>
      </main>
    );
  }

  const emailLinked = hasProvider(user, "email");

  const saveCmdr = async () => {
    if (!user) return;
    setBusy(true);
    setMsg("");
    const client = createSupabaseClient();
    const { error } = await client
      .from("profiles")
      .update({ cmdr_name: cmdrEdit.trim() || null })
      .eq("id", user.id);
    setBusy(false);
    if (error) setMsg(t('account.error') + ' ' + error.message);
    else { setMsg(t('account.saved')); load(); }
  };

  const saveLanguage = async () => {
    if (!user) return;
    setBusy(true);
    setMsg("");
    const client = createSupabaseClient();
    const { error } = await client
      .from("profiles")
      .update({ language })
      .eq("id", user.id);
    setBusy(false);
    if (error) setMsg(t('account.error') + ' ' + error.message);
    else {
      setMsg(t('account.saved'));
      setLocale(language);
      load();
    }
  };

  const savePrivacy = async () => {
    if (!user) return;
    setBusy(true);
    setMsg("");
    const client = createSupabaseClient();
    // Пишем только известные ключи: лишнее поле в JSONB потом пришлось бы
    // вычищать миграцией.
    const { error } = await client
      .from("profiles")
      .update({ privacy_settings: privacyPayload(privacy) })
      .eq("id", user.id);
    setBusy(false);
    if (error) setMsg(t('account.error') + ' ' + error.message);
    else {
      setMsg(t('account.privacySaved'));
      load();
    }
  };

  const linkFrontier = () => {
    // The dedicated page exposes platform choice, status, diagnostics and retry.
    window.location.href = '/account/capi';
  };

  const unlinkFrontier = async () => {
    setMsg("");
    const res = await authFetch('/api/capi/unlink', { method: 'DELETE' });
    if (res.ok) {
      setCapiLinked(false);
      setMsg(t('account.frontierUnlinked'));
    } else {
      const json = await res.json().catch(() => ({}));
      setMsg(t('account.error') + ' ' + (json.error || 'Unknown error'));
    }
  };

  const setPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPass.length < 6) {
      setMsg(t('account.passwordTooShort'));
      return;
    }
    if (newPass !== newPass2) {
      setMsg(t('account.passwordsMismatch'));
      return;
    }
    const client = createSupabaseClient();
    const { error } = await client.auth.updateUser({ password: newPass });
    setMsg(
      error
        ? error.message
        : t('account.passwordUpdated')
    );
    if (!error) {
      setNewPass("");
      setNewPass2("");
    }
  };

  /**
   * Смена аватара идёт через собственный API сайта.
   *
   * Прямая загрузка в Supabase Storage падала с «503 Service Unavailable»,
   * когда контейнер storage не поднят: пилот видел техническую ошибку SDK и
   * оставался без аватара. Сервер сам решает, куда положить картинку
   * (Storage или запасная таблица), и возвращает готовый адрес.
   */
  const uploadAvatar = async (file: File) => {
    if (file.size > AVATAR_MAX_BYTES) { setMsg(t('account.avatarHint')); return; }
    setAvatarBusy(true);
    setMsg("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await authFetch("/api/account/avatar", { method: "POST", body: form });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        setMsg(json.error || t('account.avatarUploadFailed'));
        return;
      }
      setProfile((p: any) => ({ ...p, avatar_url: json.avatarUrl }));
      setMsg(json.warning || t('account.avatarUpdated'));
    } catch (err) {
      setMsg(err instanceof Error ? err.message : t('account.avatarUploadFailed'));
    } finally {
      setAvatarBusy(false);
    }
  };

  const upload = async () => {
    if (!files?.length) return;

    setBusy(true);
    setSummary(null);
    setMsg("");

    try {
      // Journal filenames contain their UTC start time (Journal.YYYY-MM-DD...),
      // which is a more dependable order than the browser's selection order.
      const list = Array.from(files).sort((left, right) =>
        left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: 'base' })
        || left.lastModified - right.lastModified,
      );
      const allDeliveries: Delivery[] = [];
      // Телеметрия того же разбора: сканы тел, snapshots строек и сводка
      // пилота. Собирается тем же проходом по журналу, что и доставки, —
      // второй раз гонять по сотням файлов JSON.parse было бы расточительно.
      const telemetry = new TelemetryCollector();
      // События авианосцев (статус, система, службы, грузовые операции) — тем
      // же проходом. Сервер ведёт по ним учёт носителей; хеши дельт совпадают
      // с отправкой из Colonial Helper, поэтому повторная загрузка не задваивает.
      const carrierCollector = new CarrierEventCollector();
      const allCarrierEvents: Record<string, unknown>[] = [];
      // Минорные фракции: состояние каждой посещённой населённой системы
      // (FSDJump / Location / CarrierJump) — то же, что шлёт Colonial Helper.
      // Из нескольких посещений системы остаётся самое свежее.
      const factionCollector = new BgsSnapshotCollector();
      const allConstructionEvents: unknown[] = [];
      const allScans = new Map<string, any>();
      let pilotStats: Record<string, number> | null = null;
      // Эскадрилья пилота (`SquadronStartup`/`SquadronPromotion`): последнее
      // по времени событие во всех файлах — как и в Helper'е, отправляется
      // одно состояние, а не история.
      let squadronReport: Record<string, unknown> | null = null;
      let squadronAt = 0;
      const telemetryStats = { constructionSnapshots: 0, constructionDuplicates: 0, scans: 0, bioSignals: 0 };
      let cmdr: string | null = null;
      const allStats = {
        eventsParsed: 0,
        cargoEvents: 0,
        deliveriesFound: 0,
        colonisationDeliveries: 0,
        cargoDepotDeliveries: 0,
        cargoDeltaDeliveries: 0,
        transportedTons: 0,
        constructionTons: 0,
        transportDeliveries: 0,
        skippedNoSystem: 0,
        skippedMarketTrade: 0,
        skippedMining: 0,
        skippedEject: 0,
        skippedDuplicates: 0,
        // Тоннаж по получателю груза: стройплощадки, колонизационные корабли,
        // авианосцы, миссии, рынки, Powerplay, SAR.
        kindTons: {} as Record<string, number>,
      };

      // Hub/route classification is resolved server-side for each bounded
      // upload batch. Downloading every system to the browser here was both
      // expensive and stale; parsing only needs a stable event context.
      setProgress({ current: 0, total: list.length, phase: t('account.parsingFile'), pct: 2 });
      const lookup = {
        hubs: new Set<string>(),
        routeSystems: new Map<string, number>(),
      };
      const parserState = createJournalParseState();

      for (let index = 0; index < list.length; index += 1) {
        const file = list[index];
        setProgress({
          current: index + 1,
          total: list.length,
          phase: `${t('account.readingFile')} ${file.name}`,
          pct: Math.round((index / list.length) * 82),
        });
        const journalText = await file.text();
        setProgress({
          current: index + 1,
          total: list.length,
          phase: `${t('account.parsingFile')} ${file.name}`,
          pct: Math.round(((index + 0.5) / list.length) * 82),
        });

        // Keep parserState between files: a Cargo snapshot and a cumulative
        // ColonisationContribution amount commonly straddle file rotation.
        const { cmdrName, deliveries, stats } = parseJournal(journalText, lookup, parserState, [
          (line, event) => telemetry.feed(line, event),
          (line, event) => carrierCollector.feed(line, event),
          (line, event) => factionCollector.feed(line, event),
        ]);
        allCarrierEvents.push(...carrierCollector.drain());
        // `drain()`, а не `finish()`: загрузчик идёт по файлам по одному, а
        // `finish()` отдаёт накопленное целиком — его вызов в цикле повторял
        // бы в запросах всё, что уже собрано к этому файлу (на истории из
        // сотен файлов это десятки тысяч одинаковых строк snapshots).
        const telemetryResult = telemetry.drain();
        allConstructionEvents.push(...telemetryResult.constructionEvents);
        for (const scan of telemetryResult.scans) allScans.set(`${scan.system_name}\u0000${scan.body_name}`, scan);
        if (Object.keys(telemetryResult.pilotStats).length > 0) pilotStats = { ...(pilotStats ?? {}), ...telemetryResult.pilotStats };
        if (telemetryResult.squadron) {
          const at = Date.parse(String(telemetryResult.squadron.eventAt ?? ''));
          if (!squadronReport || !Number.isFinite(at) || at >= squadronAt) {
            squadronReport = { ...telemetryResult.squadron };
            squadronAt = Number.isFinite(at) ? at : squadronAt;
          }
        }
        telemetryStats.constructionSnapshots += telemetryResult.stats.constructionSnapshots;
        telemetryStats.constructionDuplicates += telemetryResult.stats.constructionDuplicates;
        telemetryStats.scans += telemetryResult.stats.scans;
        telemetryStats.bioSignals += telemetryResult.stats.bioSignals;
        if (!cmdr && cmdrName) cmdr = cmdrName;
        allDeliveries.push(...deliveries);
        allStats.eventsParsed += stats.eventsParsed;
        allStats.cargoEvents += stats.cargoEvents;
        allStats.deliveriesFound += stats.deliveriesFound;
        allStats.colonisationDeliveries += stats.colonisationDeliveries;
        allStats.cargoDepotDeliveries += stats.cargoDepotDeliveries;
        allStats.cargoDeltaDeliveries += stats.cargoDeltaDeliveries;
        allStats.transportedTons += stats.transportedTons ?? 0;
        allStats.constructionTons += stats.constructionTons ?? 0;
        allStats.transportDeliveries += stats.transportDeliveries ?? 0;
        allStats.skippedNoSystem += stats.skippedNoSystem;
        allStats.skippedMarketTrade += stats.skippedMarketTrade;
        allStats.skippedMining += stats.skippedMining;
        allStats.skippedEject += stats.skippedEject;
        allStats.skippedDuplicates += stats.skippedDuplicates;
        for (const [kind, tons] of Object.entries(stats.kindTons ?? {})) {
          allStats.kindTons[kind] = (allStats.kindTons[kind] ?? 0) + Number(tons || 0);
        }

        // Let React paint progress while a large multi-file upload is parsed.
        await new Promise((resolve) => setTimeout(resolve, 0));
      }

      // Keep browser requests comfortably below the server's bounded
      // PostgREST write size. Older desktop helpers may still send 500 rows;
      // the API splits those safely as well.
      // Keep each request small enough that compatibility deduplication and
      // placement resolution remain bounded even while indexes are rolling out.
      // Stable source hashes make retries safe.
      const CHUNK_SIZE = 25;
      const chunks = Math.ceil(allDeliveries.length / CHUNK_SIZE);
      let inserted = 0;
      let duplicates = allStats.skippedDuplicates;
      let eventsFound = 0;

      const uploadChunk = async (deliveries: unknown[]) => {
        let lastError = new Error(t('account.serverError'));
        for (let attempt = 1; attempt <= 3; attempt += 1) {
          let response: Response;
          try {
            response = await authFetch('/api/logs/import', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ cmdr, deliveries }),
            });
          } catch (error) {
            lastError = error instanceof Error ? error : new Error(t('account.serverError'));
            if (attempt < 3) {
              await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
              continue;
            }
            throw lastError;
          }

          const json = await response.json().catch(() => ({}));
          if (response.ok) return json;
          lastError = new Error(json.error || t('account.serverError'));
          // Retry only temporary rate-limit/server failures. Every delivery
          // has a stable source hash, so after the matching database index is
          // deployed a request committed just before a dropped response is
          // safe to send again.
          if ((response.status === 429 || response.status >= 500) && attempt < 3) {
            await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
            continue;
          }
          throw lastError;
        }
        throw lastError;
      };

      const deliveryChunks: Record<string, unknown>[][] = [];
      for (let chunkIndex = 0; chunkIndex < chunks; chunkIndex += 1) {
        deliveryChunks.push(allDeliveries
          .slice(chunkIndex * CHUNK_SIZE, (chunkIndex + 1) * CHUNK_SIZE)
          .map((delivery) => ({
            system_name: delivery.systemName,
            commodity: delivery.commodity,
            amount: delivery.amount,
            timestamp: delivery.timestamp,
            source_hash: delivery.sourceHash,
            source: delivery.source,
            // Досье разделяет «весь перевезённый груз» и «завезено на
            // стройплощадки» — признак источника решает это на стороне парсера.
            is_construction: delivery.isConstruction ?? null,
            market_id: delivery.marketId,
            // Куда именно сдан груз: стройплощадка / колонизационный корабль /
            // авианосец / миссия / рынок. По нему досье строит блок
            // «структура перевозок».
            delivery_kind: delivery.deliveryKind ?? null,
            station_name: delivery.stationName ?? null,
            station_kind: delivery.stationKind ?? null,
          })));
      }

      // Сервер больше не отвечает 500 на statement_timeout, а возвращает
      // `deferred`, поэтому основной проход доходит до конца, а не обрывается
      // на 30-м пакете из 500+. Отложенные пачки повторяются отдельным
      // проходом с паузой; повтор идемпотентен благодаря source_hash.
      const uploadOutcome = await sendInChunks(deliveryChunks, {
        send: uploadChunk,
        onProgress: (index, total) => setProgress({
          current: list.length,
          total: list.length,
          phase: `${t('account.sendingBatch')} ${index} ${t('account.of')} ${total}`,
          pct: 82 + Math.round((index / Math.max(total, 1)) * 18),
        }),
        onRetryPass: (pass, remaining) => setProgress({
          current: list.length,
          total: list.length,
          phase: `${t('account.sendingBatch')} ↻ ${pass} (${remaining})`,
          pct: 99,
        }),
      });
      inserted += uploadOutcome.inserted;
      duplicates += uploadOutcome.duplicates;
      eventsFound += uploadOutcome.eventsFound;
      const stillDeferred = uploadOutcome.deferred;

      // Тот же набор данных, что отправляет Colonial Helper: иначе досье,
      // собранное браузером, всегда было бы беднее досье игрока с хелпером.
      let telemetryResult = { constructionInserted: 0, constructionDuplicates: 0, snapshotInserted: 0, systemScansInserted: 0, pilotStatsUpdated: false, squadronApplied: false };
      // Сколько пачек телеметрии не удалось отправить после всех повторов.
      // Раньше сбой тихо писался в console.warn — пилот видел «загрузка
      // успешна», а снимки строек и сканы тел пропадали: это и выглядело как
      // «с сайта логи грузятся не полностью».
      let telemetryFailedChunks = 0;
      // Телеметрия с теми же повторами, что и доставки: обрыв сети, 429 и
      // короткий 5xx у одного запроса не должны стоить всей пачки данных.
      const postTelemetry = async (payload: Record<string, unknown>): Promise<any | null> => {
        let lastError: unknown = null;
        for (let attempt = 1; attempt <= 3; attempt += 1) {
          try {
            const response = await authFetch('/api/logs/import', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ cmdr, deliveries: [], ...payload }),
            });
            const json = await response.json().catch(() => ({}));
            if (response.ok) return json;
            lastError = new Error(json.error || t('account.serverError'));
            if ((response.status === 429 || response.status >= 500) && attempt < 3) {
              await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
              continue;
            }
            return null;
          } catch (error) {
            lastError = error;
            if (attempt < 3) {
              await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
              continue;
            }
          }
        }
        console.warn('[Account] telemetry upload failed:', lastError instanceof Error ? lastError.message : lastError);
        return null;
      };
      // Состояния стройки после `drain()` — по одному на изменение: сервер
      // всё равно схлопывает повторы по `source_hash`, но лишний трафик и
      // лишние пачки запросов никому не нужны.
      const constructionEvents = allConstructionEvents;
      const scans = Array.from(allScans.values());
      const TELEMETRY_CHUNKS: Array<{ label: string; items: unknown[]; size: number; field: string }> = [
        // Сервер принимает до MAX_CONSTRUCTION_EVENTS_PER_REQUEST (500) за раз;
        // внутри он всё равно пишет по CONSTRUCTION_BATCH = 100, поэтому пачка
        // крупнее не нагружает базу сильнее — только реже ходит по сети.
        { label: 'construction', items: constructionEvents, size: 500, field: 'constructionEvents' },
        { label: 'scans', items: scans, size: 200, field: 'systemScans' },
      ];
      for (const group of TELEMETRY_CHUNKS) {
        for (let index = 0; index < group.items.length; index += group.size) {
          setProgress({
            current: list.length,
            total: list.length,
            phase: `${t('account.sendingBatch')} ${group.label} ${Math.floor(index / group.size) + 1}`,
            pct: 92,
          });
          // Телеметрия — приложение к тоннажу: её потеря не должна выглядел
          // как упавшая загрузка доставок, но и молчать о ней нельзя.
          const json = await postTelemetry({ [group.field]: group.items.slice(index, index + group.size) });
          if (json?.telemetry) {
            telemetryResult.constructionInserted += json.telemetry.constructionInserted ?? 0;
            telemetryResult.constructionDuplicates += json.telemetry.constructionDuplicates ?? 0;
            telemetryResult.snapshotInserted += json.telemetry.snapshotInserted ?? 0;
            telemetryResult.systemScansInserted += json.telemetry.systemScansInserted ?? 0;
          } else if (group.items.length > 0) {
            telemetryFailedChunks += 1;
          }
        }
      }
      if (pilotStats) {
        const json = await postTelemetry({ pilotStats });
        if (json) telemetryResult.pilotStatsUpdated = Boolean(json.telemetry?.pilotStatsUpdated);
      }
      // Эскадрилья — до авианосцев и фракций: это одна запись на пилота, и
      // именно её ждёт страница эскадрильи и списки участников проектов.
      if (squadronReport) {
        const json = await postTelemetry({ squadron: squadronReport });
        if (json) telemetryResult.squadronApplied = Boolean(json.telemetry?.squadronApplied);
        else telemetryFailedChunks += 1;
      }

      // Авианосцы: отдельный маршрут, пачками. Сбой здесь не отменяет загрузку
      // поставок — о нём сообщаем в итоге, повторная загрузка безопасна.
      const carrierResult = { events: allCarrierEvents.length, applied: 0, duplicates: 0, carriers: new Set<string>(), failedChunks: 0 };
      const CARRIER_CHUNK = 1000;
      for (let index = 0; index < allCarrierEvents.length; index += CARRIER_CHUNK) {
        setProgress({
          current: list.length,
          total: list.length,
          phase: `${t('account.sendingBatch')} carriers ${Math.floor(index / CARRIER_CHUNK) + 1}`,
          pct: 96,
        });
        try {
          const response = await authFetch('/api/carriers/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ events: allCarrierEvents.slice(index, index + CARRIER_CHUNK) }),
          });
          const json = await response.json().catch(() => ({}));
          if (!response.ok || !json.ok) throw new Error(json.error || `HTTP ${response.status}`);
          carrierResult.applied += Number(json.applied ?? 0);
          carrierResult.duplicates += Number(json.duplicates ?? 0);
          for (const id of Array.isArray(json.carriers) ? json.carriers : []) carrierResult.carriers.add(String(id));
        } catch (carrierError) {
          console.warn('[Account] Carrier sync chunk failed:', carrierError);
          carrierResult.failedChunks += 1;
        }
      }

      // Минорные фракции: отдельный маршрут, пачками. Повтор безопасен — сервер
      // применяет наблюдение, только если оно свежее сохранённого.
      const factionEvents = factionCollector.drain();
      const factionResult = { events: factionEvents.length, applied: 0, stale: 0, created: 0, failedChunks: 0 };
      const FACTION_CHUNK = 400;
      for (let index = 0; index < factionEvents.length; index += FACTION_CHUNK) {
        setProgress({
          current: list.length,
          total: list.length,
          phase: `${t('account.sendingBatch')} factions ${Math.floor(index / FACTION_CHUNK) + 1}`,
          pct: 98,
        });
        try {
          const response = await authFetch('/api/factions/sync', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ events: factionEvents.slice(index, index + FACTION_CHUNK) }),
          });
          const json = await response.json().catch(() => ({}));
          if (!response.ok || !json.ok) throw new Error(json.error || `HTTP ${response.status}`);
          if (json.visits?.error) throw new Error(json.visits.error);
          factionResult.applied += Number(json.applied ?? 0);
          factionResult.stale += Number(json.stale ?? 0);
          factionResult.created += Number(json.created ?? 0);
        } catch (factionError) {
          console.warn('[Account] Faction sync chunk failed:', factionError);
          factionResult.failedChunks += 1;
        }
      }

      setSummary({
        ok: true,
        filesProcessed: list.length,
        eventsFound,
        inserted,
        duplicates,
        deferred: stillDeferred,
        cmdr,
        parserStats: allStats,
        telemetry: telemetryResult,
        telemetryStats,
        telemetryFailedChunks,
        carriers: { ...carrierResult, carriers: carrierResult.carriers.size },
        factions: factionResult,
      });
    } catch (error) {
      console.error('[Account] Journal import failed:', error);
      setSummary({ error: error instanceof Error ? error.message : t('account.serverError') });
    } finally {
      setProgress(null);
      setBusy(false);
    }
  };

  const loadTokens = async () => {
    const res = await authFetch('/api/auth/tokens');
    if (!res.ok) {
      setTokens([]);
      return;
    }

    const json = await res.json();
    setTokens(json.tokens || []);
  };

  const createToken = async () => {
    setTokenMsg("");
    setGeneratedToken(null);

    const res = await authFetch('/api/auth/tokens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: newTokenName || 'Colonial Helper Token' }),
    });
    const json = await res.json();

    if (!res.ok) {
      setTokenMsg(json.error || t('account.error'));
      return;
    }

    setGeneratedToken(json.token);
    setNewTokenName("");
    void loadTokens();
  };

  const revokeToken = async (id: string) => {
    if (!confirm(t('account.revokeTokenConfirm'))) return;

    await authFetch('/api/auth/tokens', {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id }),
    });
    void loadTokens();
  };

  const allegianceIcon = (a: string | null) => {
    switch (a) {
      case "Alliance": return <AllegianceIcon allegiance="Alliance" size={12} color="#22c55e" />;
      case "Empire": return <AllegianceIcon allegiance="Empire" size={12} color="#a855f7" />;
      case "Federation": return <AllegianceIcon allegiance="Federation" size={12} color="#3b82f6" />;
      default: return <AllegianceIcon allegiance="Independent" size={12} color="#9ca3af" />;
    }
  };

  const statusLabel = (s: string) => {
    switch (s) {
      case "active": return t('account.statusActive');
      case "recruiting": return t('account.statusRecruiting');
      case "closed": return t('account.statusClosed');
      case "disbanded": return t('account.statusDisbanded');
      default: return s;
    }
  };

  return (
    <div className="card account-page" style={{ width: "100%" }}>
      <div className="account-profile-heading" style={{ display: "flex", gap: 18, alignItems: "center", flexWrap: "wrap", marginBottom: 24 }}>
        <CosmeticAvatar avatarUrl={avatarFromUser(user, profile)} cmdrName={nickFromUser(user, profile)} frameId={cosmetics?.frame?.id} framePreview={cosmetics?.frame?.preview} size={72} />
        <div>
          <div className="kicker" style={{ display: "flex", alignItems: "center", gap: 8 }}>
            CMDR
            {cosmetics?.title && <CosmeticTitle titleId={cosmetics.title.id} titlePreview={cosmetics.title.preview} text={cosmetics.title.title} size={10} />}
          </div>
          <h1 style={{ margin: "4px 0 0", fontSize: 22, display: "flex", alignItems: "center", gap: 8 }}>
            {cosmetics?.badge && <CosmeticBadge badgeId={cosmetics.badge.id} badgePreview={cosmetics.badge.preview} title={cosmetics.badge.title} size={24} />}
            <CosmeticCallsign name={nickFromUser(user, profile)} glowId={cosmetics?.glow?.id} glowPreview={cosmetics?.glow?.preview} tier={cosmetics?.tier?.label || null} tierColor={cosmetics?.tier?.color || null} fontSize={22} monospace={false} />
          </h1>
          <p style={{ margin: "4px 0", color: "#9ca3af", fontSize: 13 }}>{user.email}</p>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
            <label className="btn btn-cyan" style={{ padding: "6px 14px", cursor: avatarBusy ? "wait" : "pointer", fontSize: 11, opacity: avatarBusy ? 0.6 : 1 }}>
              {avatarBusy ? t('account.avatarUploading') : t('account.changeAvatar')}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif"
                disabled={avatarBusy}
                style={{ display: "none" }}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  // Сбрасываем значение: иначе повторный выбор того же файла
                  // (после ошибки) не вызовет onChange.
                  e.target.value = "";
                  if (file) void uploadAvatar(file);
                }}
              />
            </label>
            {profile?.avatar_url && (
              <button
                type="button"
                className="btn"
                disabled={avatarBusy}
                style={{ padding: "6px 14px", fontSize: 11 }}
                onClick={async () => {
                  setAvatarBusy(true);
                  const res = await authFetch("/api/account/avatar", { method: "DELETE" });
                  const json = await res.json().catch(() => ({}));
                  setAvatarBusy(false);
                  if (!res.ok) { setMsg(json.error || t('account.avatarUploadFailed')); return; }
                  setProfile((p: any) => ({ ...p, avatar_url: null }));
                  setMsg(t('account.avatarRemoved'));
                }}
              >
                {t('account.avatarRemove')}
              </button>
            )}
            <span style={{ fontSize: 11, color: "#9ca3af" }}>{t('account.avatarHint')}</span>
          </div>
        </div>
      </div>

      {msg && <p style={{ color: "#e67e22", fontSize: 14, marginBottom: 16 }}>{msg}</p>}

      {profile?.role === "admin" && (
        <div
          style={{
            marginBottom: 20,
            padding: "12px 18px",
            background: "rgba(230, 126, 34, 0.08)",
            border: "1px solid rgba(230, 126, 34, 0.3)",
            borderRadius: 2,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontFamily: "ui-monospace, monospace", color: "var(--orange, #e67e22)", fontWeight: 700, letterSpacing: 1 }}>
              {t('account.adminPanelTitle')}
            </div>
            <div style={{ fontSize: 13, color: "var(--text, #eeeeee)", marginTop: 2 }}>
              {t('account.adminPanelText')}
            </div>
          </div>
          <Link href="/admin?tab=billing" className="btn btn-orange" style={{ padding: "6px 14px", fontSize: 11 }}>
            {t('account.openBilling')}
          </Link>
        </div>
      )}

      <div className="tabs" style={{ marginBottom: 20 }}>
        <button className={tab === "profile" ? "tab tab-active" : "tab"} onClick={() => setTab("profile")}>{t('account.tabProfile')}</button>
        <button className={tab === "squadron" ? "tab tab-active" : "tab"} onClick={() => setTab("squadron")}>{t('account.tabSquadron')}</button>
        <button className={tab === "carrier" ? "tab tab-active" : "tab"} onClick={() => setTab("carrier")}>{t('account.tabCarrier')}</button>
        <button className={tab === "journals" ? "tab tab-active" : "tab"} onClick={() => setTab("journals")}>{t('account.tabJournals')}</button>
        <button className={tab === "tokens" ? "tab tab-active" : "tab"} onClick={() => { setTab("tokens"); loadTokens(); }}>{t('account.tabTokens')}</button>
        <button className={tab === "premium" ? "tab tab-active" : "tab"} onClick={() => setTab("premium")} style={{ borderColor: tab === "premium" ? undefined : "rgba(230,126,34,0.4)", color: tab === "premium" ? undefined : "var(--orange)" }}>{t('account.tabPremium')}</button>
        <button className={tab === "builds" ? "tab tab-active" : "tab"} onClick={() => { setTab("builds"); void loadBuilds(); }}>{t('account.tabBuilds')}</button>
      </div>

      {tab === "profile" && (
        <div>
          <h2 style={{ marginTop: 0 }}>{t('account.nickname')}</h2>
          <div className="auth-form" style={{ width: "100%", maxWidth: 420 }}>
            <label>{t('account.nickname')}<input value={cmdrEdit} onChange={(e) => setCmdrEdit(e.target.value)} /></label>
            <button type="button" onClick={saveCmdr} className="btn btn-cyan">{t('account.saveNickname')}</button>
          </div>

          <h2 style={{ marginTop: 32 }}>{t('account.language')}</h2>
          <div className="auth-form" style={{ width: "100%", maxWidth: 420 }}>
            <label>{t('account.language')}
              <select value={language} onChange={(e) => setLanguage(e.target.value)}>
                <option value="ru">Русский</option>
                <option value="en">English</option>
                <option value="de">Deutsch</option>
                <option value="it">Italiano</option>
                <option value="ko">한국어</option>
                <option value="zh">中文</option>
                <option value="ja">日本語</option>
              </select>
            </label>
            <button type="button" onClick={saveLanguage} className="btn btn-cyan">{t('account.saveLanguage')}</button>
          </div>

          <h2 style={{ marginTop: 32 }}>{t('account.helperLinkTitle')}</h2>
          {/* Привязка лаунчера: код на десять минут вместо пароля и список
              устройств, с которых раскладка оверлея ездит за пилотом. */}
          <HelperLinkPanel />

          <h2 style={{ marginTop: 32 }}>{t('account.privacyTitle')}</h2>
          <p style={{ color: '#9ca3af', fontSize: 13, lineHeight: 1.6, maxWidth: 640 }}>
            {t('account.privacyDesc')}
          </p>
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
              maxWidth: 640,
              marginTop: 12,
              marginBottom: 16,
            }}
          >
            {PRIVACY_KEYS.map((key) => (
              <label
                key={key}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 10,
                  padding: '10px 12px',
                  background: '#1e2124',
                  border: '1px solid #2d3033',
                  borderRadius: 6,
                  cursor: 'pointer',
                  fontSize: 13,
                  color: '#eeeeee',
                }}
              >
                <input
                  type="checkbox"
                  checked={privacy[key]}
                  onChange={(event) => setPrivacy((current) => ({ ...current, [key]: event.target.checked }))}
                  style={{ marginTop: 2 }}
                />
                <span>
                  {t(`account.privacy${key.charAt(0).toUpperCase()}${key.slice(1)}`)}
                  <span
                    style={{
                      display: 'block',
                      marginTop: 2,
                      fontSize: 11,
                      color: privacy[key] ? '#22c55e' : '#e67e22',
                      fontFamily: 'ui-monospace, monospace',
                    }}
                  >
                    {privacy[key] ? t('account.privacyVisible') : t('account.privacyHidden')}
                  </span>
                </span>
              </label>
            ))}
            <div>
              <button type="button" onClick={savePrivacy} disabled={busy} className="btn btn-cyan">
                {t('account.save')}
              </button>
            </div>
          </div>

          <h2 style={{ marginTop: 32 }}>{t('account.loginMethods')}</h2>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
            <span style={{ padding: "4px 12px", borderRadius: 2, fontSize: 12, background: emailLinked ? "rgba(34,197,94,0.12)" : "#2d3033", color: emailLinked ? "#22c55e" : "#9ca3af", fontFamily: "ui-monospace, monospace" }}>{emailLinked ? <><IconCheck size={12} /> Email</> : <><IconCircle size={12} /> Email</>}</span>

          </div>

          <AuthMethods user={user} onChanged={load} />

          <h2 style={{ marginTop: 32 }}>{t('account.frontierCapi')}</h2>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginBottom: 16 }}>
            <span style={{ padding: "4px 12px", borderRadius: 2, fontSize: 12, background: capiLinked ? "rgba(230,126,34,0.12)" : "#2d3033", color: capiLinked ? "#e67e22" : "#9ca3af", fontFamily: "ui-monospace, monospace" }}>
              {capiLinked ? <><IconCheck size={12} /> Frontier CAPI</> : <><IconCircle size={12} /> Frontier CAPI</>}
            </span>
          </div>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {capiLinked ? (
              <button type="button" onClick={unlinkFrontier} className="btn danger-btn" style={{ fontSize: 12 }}>{t('account.unlinkFrontier')}</button>
            ) : (
              <button type="button" onClick={linkFrontier} className="btn btn-orange" style={{ fontSize: 12 }}>{t('account.linkFrontier')}</button>
            )}
            <Link href="/account/capi" className="btn btn-cyan" style={{ fontSize: 12 }}>
              {t('account.capiManage')}
            </Link>
          </div>

          <h3 style={{ marginTop: 24 }}>{t('account.password')}</h3>
          <form className="auth-form" style={{ width: "100%", maxWidth: 420 }} onSubmit={setPassword}>
            <label>{t('account.newPassword')}<input type="password" autoComplete="new-password" value={newPass} onChange={(e) => setNewPass(e.target.value)} /></label>
            <label>{t('account.confirmPassword')}<input type="password" autoComplete="new-password" value={newPass2} onChange={(e) => setNewPass2(e.target.value)} /></label>
            <button type="submit" className="btn btn-cyan">{t('account.savePassword')}</button>
          </form>

          <div style={{ marginTop: 32 }}>
            <button onClick={async () => {
              await createSupabaseClient().auth.signOut();
              window.location.assign('/');
            }} className="btn danger-btn">{t('account.logout')}</button>
          </div>
        </div>
      )}

      {tab === "squadron" && (
        <div>
          {/* Эскадрилья из журнала игры (Colonial Helper): у пилота без
              состава на сайте она всё равно есть, и именно она объясняет,
              почему он видит проект эскадрильи или носитель. */}
          {gameSquadron?.gameSquadronId && (
            <div style={{ background: "#1e2124", border: "1px solid #2d3033", borderRadius: 8, padding: "12px 16px", marginBottom: 16 }}>
              <div style={{ fontSize: 11, color: "#9ca3af", fontFamily: "ui-monospace, monospace", letterSpacing: 1, textTransform: "uppercase" }}>{t('project.gameSquadron')}</div>
              <div style={{ marginTop: 4, color: "#eeeeee", fontSize: 15 }}>
                {gameSquadron.gameSquadronName || `${t('project.gameSquadron')} #${gameSquadron.gameSquadronId}`}
                {gameSquadron.gameRankName || gameSquadron.gameRank != null
                  ? ` · ${gameSquadron.gameRankName ?? `#${gameSquadron.gameRank}`}`
                  : ''}
              </div>
              {gameSquadron.syncedAt && (
                <div style={{ marginTop: 2, color: "#6b7280", fontSize: 11 }}>
                  {new Date(gameSquadron.syncedAt).toLocaleString(locale)}
                </div>
              )}
              {gameSquadron.siteSquadronId && mySquadron && gameSquadron.siteSquadronId === mySquadron.squadron.id
                ? <div style={{ marginTop: 2, color: "#22c55e", fontSize: 11 }}>{t('project.gameSquadronJoined')}</div>
                : !gameSquadron.siteSquadronId && (
                  <div style={{ marginTop: 2, color: "#6b7280", fontSize: 11 }}>{t('project.gameSquadronUnknown')}</div>
                )}
            </div>
          )}

          {!mySquadron && !showCreateSquadron && (
            <div style={{ textAlign: "center", padding: "48px 20px", color: "#9ca3af", border: "1px dashed #323538", borderRadius: 8 }}>
              <div style={{ width: 64, height: 64, borderRadius: "50%", background: "#1a1c1e", border: "2px solid #323538", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 16px", fontSize: 28 }}>—</div>
              <h3 style={{ color: '#eeeeee', margin: '0 0 8px', fontSize: 16 }}>{t('account.noSquadron')}</h3>
              <p style={{ margin: 0, fontSize: 13 }}>{t('account.noSquadronDesc')}</p>
              {!gameSquadron?.gameSquadronId && (
                <p style={{ margin: '8px 0 0', fontSize: 12, color: '#6b7280' }}>{t('project.gameSquadronUnknown')}</p>
              )}
              <button onClick={() => setShowCreateSquadron(true)} className="btn btn-orange" style={{ marginTop: 16 }}>{t('account.createSquadron')}</button>
              <Link href="/squadrons" className="btn btn-cyan" style={{ marginTop: 16, marginLeft: 8 }}>{t('account.findSquadron')}</Link>
            </div>
          )}

          {showCreateSquadron && (
            <div style={{ background: "#1e2124", border: "1px solid #2d3033", borderRadius: 8, padding: 20, maxWidth: 500 }}>
              <h3 style={{ margin: '0 0 16px', color: '#eeeeee' }}>{t('account.newSquadron')}</h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <input placeholder={t('account.squadronNamePlaceholder')} value={newSquadronName} onChange={(e) => setNewSquadronName(e.target.value)} />
                <input placeholder={t('account.squadronTagPlaceholder')} value={newSquadronTag} onChange={(e) => setNewSquadronTag(e.target.value)} maxLength={10} />
                <textarea placeholder={t('account.squadronDescPlaceholder')} value={newSquadronDesc} onChange={(e) => setNewSquadronDesc(e.target.value)} style={{ minHeight: 60 }} className="bulk-textarea" />
                <div style={{ display: "flex", gap: 8 }}>
                  <button onClick={async () => {
                    const res = await authFetch('/api/squadrons', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        name: newSquadronName.trim(),
                        // Пустые поля не отправляем вовсе: пустая строка
                        // не проходила проверку тега и ломала создание.
                        ...(newSquadronTag.trim() ? { tag: newSquadronTag.trim() } : {}),
                        ...(newSquadronDesc.trim() ? { description: newSquadronDesc.trim() } : {}),
                      }),
                    });
                    const json = await res.json().catch(() => ({}));
                    if (!res.ok) {
                      const detail = Array.isArray(json.errors) && json.errors.length ? json.errors.join('. ') : json.error;
                      setSquadronMsg(detail || `${t('account.createSquadron')}: HTTP ${res.status}`);
                      return;
                    }
                    setShowCreateSquadron(false); setNewSquadronName(''); setNewSquadronTag(''); setNewSquadronDesc('');
                    setSquadronMsg(json.warning || '');
                    // Перечитываем состав: ответ создания содержит только
                    // саму эскадрилью, а вкладке нужны звания и участники.
                    const mine = await authFetch('/api/squadrons/my', { cache: 'no-store' });
                    setMySquadron(mine.ok ? await mine.json() : { squadron: json.squadron, members: [], ranks: [], projects: [] });
                  }} className="btn btn-cyan">{t('account.create')}</button>
                  <button onClick={() => setShowCreateSquadron(false)}>{t('account.cancel')}</button>
                </div>
              </div>
              {squadronMsg && <p style={{ color: '#e67e22', fontSize: 13, marginTop: 8 }}>{squadronMsg}</p>}
            </div>
          )}

          {mySquadron && (
            <>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", flexWrap: "wrap", gap: 16, marginBottom: 24 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
                  <div style={{ width: 12, height: 48, borderRadius: 2, background: mySquadron.squadron.color, flexShrink: 0 }} />
                  <div>
                    <div style={{ fontSize: 11, color: "#9ca3af", fontFamily: "ui-monospace, monospace", letterSpacing: 1, textTransform: "uppercase" }}>{mySquadron.squadron.tag ? `[${mySquadron.squadron.tag}]` : t('account.tabSquadron')}</div>
                    <h2 style={{ margin: "4px 0 0", color: mySquadron.squadron.color }}>{mySquadron.squadron.name}</h2>
                    {mySquadron.squadron.description && (<p style={{ color: "#9ca3af", marginTop: 6, maxWidth: 600, fontSize: 14, lineHeight: 1.6 }}>{mySquadron.squadron.description}</p>)}
                  </div>
                </div>
                <span style={{ padding: "4px 12px", borderRadius: 2, fontSize: 11, background: `${mySquadron.squadron.color}15`, color: mySquadron.squadron.color, fontWeight: 600, fontFamily: "ui-monospace, monospace", letterSpacing: 1, textTransform: "uppercase" }}>{statusLabel(mySquadron.squadron.status)}</span>
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 10px", marginBottom: 20 }}>
                {mySquadron.squadron.allegiance && (<span style={badgeStyle} title={t('account.allegiance')}>{allegianceIcon(mySquadron.squadron.allegiance)} {mySquadron.squadron.allegiance}</span>)}
                {mySquadron.squadron.power && (<span style={{ ...badgeStyle, borderColor: "#e67e2255", color: "#f39c12" }} title={t('account.power')}><IconPower size={12} color="#f39c12" /> {mySquadron.squadron.power}</span>)}
                {mySquadron.squadron.activity_type && mySquadron.squadron.activity_type !== "Mixed" && (<span style={{ ...badgeStyle, borderColor: "#60a5fa55", color: "#60a5fa" }} title={t('account.activityType')}><IconActivity size={12} color="#60a5fa" /> {mySquadron.squadron.activity_type}</span>)}
                {mySquadron.squadron.home_system && (<span style={{ ...badgeStyle, borderColor: "#c4b5fd55", color: "#c4b5fd" }} title={t('account.homeSystem')}><IconHomeSystem size={12} color="#c4b5fd" /> {mySquadron.squadron.home_system}</span>)}
                {mySquadron.squadron.language && (<span style={badgeStyle} title={t('account.language')}><IconLanguage size={12} color="#9ca3af" /> {mySquadron.squadron.language}</span>)}
                {mySquadron.squadron.timezone && (<span style={badgeStyle} title={t('account.timezone')}><IconTimezone size={12} color="#9ca3af" /> {mySquadron.squadron.timezone}</span>)}
                {mySquadron.squadron.is_open_recruitment && (<span style={{ ...badgeStyle, borderColor: "#22c55e55", color: "#22c55e" }} title={t('account.recruitment')}><IconOpenRecruit size={12} color="#22c55e" />{t('account.openRecruitment')}</span>)}
                {mySquadron.squadron.discord_url && (<a href={mySquadron.squadron.discord_url} target="_blank" rel="noreferrer" style={{ ...badgeStyle, borderColor: "#5865F255", color: "#5865F2", textDecoration: "none" }}><IconDiscord size={12} color="#5865F2" /> Discord</a>)}
                {mySquadron.squadron.website_url && (<a href={mySquadron.squadron.website_url} target="_blank" rel="noreferrer" style={{ ...badgeStyle, borderColor: "#22c55e55", color: "#22c55e", textDecoration: "none" }}><IconWebsite size={12} color="#22c55e" />{t('account.website')}</a>)}
              </div>

              <div className="stat-grid" style={{ marginBottom: 24 }}>
                <div className="stat-box">
                  <div className="num" style={{ color: mySquadron.squadron.color }}>{mySquadron.members?.length || 0}</div>
                  <div className="lbl">{t('account.pilots')}</div>
                  <div style={{ fontSize: 11, color: '#9ca3af', marginTop: 4, fontFamily: 'ui-monospace, monospace' }}>{t('account.of')} {mySquadron.squadron.member_limit || SQUADRON_MEMBER_LIMIT}</div>
                </div>
                <div className="stat-box">
                  <div className="num" style={{ color: mySquadron.squadron.color }}>{mySquadron.projects?.length || 0}</div>
                  <div className="lbl">{t('account.projects')}</div>
                </div>
                <div className="stat-box">
                  <div className="num" style={{ color: mySquadron.squadron.color }}>{mySquadron.ranks?.length || 0}</div>
                  <div className="lbl">{t('account.ranks')}</div>
                </div>
              </div>

              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <Link href={`/squadrons/${mySquadron.squadron.id}`} className="btn btn-cyan">{t('account.manageSquadron')}</Link>
                <button onClick={async () => {
                  if (!confirm(t('account.leaveSquadronConfirm'))) return;
                  await authFetch(`/api/squadrons/${mySquadron.squadron.id}/members`, { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user_id: user.id }) });
                  setMySquadron(null);
                }} className="btn danger-btn">{t('account.leaveSquadron')}</button>
              </div>
            </>
          )}
        </div>
      )}

      {tab === "journals" && (
        <div>
          <h2 style={{ marginTop: 0 }}>{t('account.uploadJournals')}</h2>
          <p style={{ color: '#9ca3af', fontSize: 14, lineHeight: 1.6 }}>{t('account.journalsDesc')}</p>

          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
            <label className="btn btn-cyan" style={{ padding: "8px 16px", cursor: "pointer", fontSize: 12 }}>
              {t('account.selectLogFiles')}
              <input type="file" multiple accept=".log" style={{ display: "none" }} onChange={(e) => setFiles(e.target.files)} />
            </label>
            <button disabled={busy || !files?.length} onClick={upload} className="btn btn-orange">{busy ? t('account.processing') : t('account.uploadAndParse')}</button>
            {/* Установщик публикуется в админке (админка → Обновления Helper).
                Обычные обновления после установки приходят маленькими пакетами
                кода, поэтому качать установщик нужно редко. */}
            <a
              href="/api/uploader/download?platform=win64"
              download
              className="btn btn-cyan"
              style={{ fontSize: 12 }}
            >
              {t('account.downloadColonialHelper')}
            </a>
            <button
              className="btn btn-danger"
              disabled={busy || resettingJournals}
              onClick={async () => {
                if (!confirm(t('account.resetConfirm'))) return;
                setResettingJournals(true);
                setJournalsResetError(null);
                setJournalsResetResult(null);
                try {
                  const res = await authFetch('/api/journal/reset', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ confirm: true }),
                  });
                  const data = await res.json().catch(() => ({}));
                  if (!res.ok) throw new Error(data.error || t('account.resetError'));
                  const r = data.reset || {};
                  setJournalsResetResult(t('account.resetDone', {
                    deliveries: r.deliveriesDeleted ?? 0,
                    imports: r.journalImportsDeleted ?? 0,
                    events: r.legacyEventsDeleted ?? 0,
                    scans: r.systemScansDeleted ?? 0,
                  }));
                  setSummary(null);
                  setFiles(null);
                } catch (err: any) {
                  setJournalsResetError(err instanceof Error ? err.message : t('account.resetError'));
                } finally {
                  setResettingJournals(false);
                }
              }}
              style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, marginLeft: 'auto' }}
              title={t('account.resetTitle')}
            >
              <IconTrash size={14} />
              {resettingJournals ? t('account.resetBusy') : t('account.resetAction')}
            </button>
          </div>

          {files && files.length > 0 && (<p style={{ fontSize: 12, color: '#9ca3af' }}>{t('account.filesSelected')} {files.length}</p>)}

          {journalsResetError && (
            <div className="journal-error-box" style={{ margin: '12px 0' }}>
              <IconError size={16} color="#e74c3c" />
              <span>{journalsResetError}</span>
            </div>
          )}

          {journalsResetResult && (
            <div className="journal-success-box" style={{ margin: '12px 0' }}>
              <IconCheck size={16} color="#2ecc71" />
              <span>{journalsResetResult}</span>
            </div>
          )}

          {progress && (
            <div style={{ margin: "14px 0" }}>
              <p style={{ color: '#9ca3af', fontSize: 13, fontFamily: 'ui-monospace, monospace', margin: '0 0 6px' }}>{t('account.file')} {progress.current} {t('account.of')} {progress.total} — {progress.phase}</p>
              <div style={{ background: "#323538", borderRadius: 8, height: 20 }}>
                <div style={{ width: progress.pct + "%", background: "#e67e22", height: "100%", borderRadius: 8, transition: "width 0.3s", textAlign: "center", fontSize: 11, lineHeight: "20px", color: "#1e2022", fontWeight: 700 }}>{progress.pct}%</div>
              </div>
            </div>
          )}

          {summary && (
            <div style={{ background: "#1e2124", border: "1px solid #2d3033", borderRadius: 8, padding: 16, marginTop: 16 }}>
              <h3 style={{ margin: '0 0 12px', fontSize: 14 }}>{t('account.result')}</h3>
              {summary.error ? (<p style={{ color: "#e74c3c" }}>{summary.error}</p>) : (
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "6px 16px", fontSize: 12 }}>
                  <span style={{ color: '#6b7280' }}>{t('account.files')}</span><span style={{ color: "#eeeeee" }}>{summary.filesProcessed}</span>
                  <span style={{ color: '#6b7280' }}>{t('account.events')}</span><span style={{ color: "#eeeeee" }}>{summary.eventsFound?.toLocaleString(locale)}</span>
                  <span style={{ color: '#6b7280' }}>{t('account.records')}</span><span style={{ color: "#22c55e" }}>{summary.inserted?.toLocaleString(locale)}</span>
                  <span style={{ color: '#6b7280' }}>{t('account.duplicatesLabel')}</span><span style={{ color: "#9ca3af" }}>{summary.duplicates?.toLocaleString(locale)}</span>
                  {summary.deferred > 0 && (
                    <>
                      <span style={{ color: '#6b7280' }}>{t('account.deferredLabel')}</span>
                      <span style={{ color: "#e74c3c" }}>{summary.deferred.toLocaleString(locale)}</span>
                    </>
                  )}
                  {summary.cmdr && (<><span style={{ color: '#6b7280' }}>{t('account.cmdrLabel')}</span><span style={{ color: "#eeeeee" }}>{summary.cmdr}</span></>)}
                  {summary.parserStats?.transportedTons != null && (
                    <>
                      <span style={{ color: '#6b7280' }}>{t('account.transportedTonsLabel')}</span>
                      <span style={{ color: "#eeeeee" }}>{summary.parserStats.transportedTons.toLocaleString(locale)}</span>
                      <span style={{ color: '#6b7280' }}>{t('account.constructionTonsLabel')}</span>
                      <span style={{ color: "#f39c12" }}>{summary.parserStats.constructionTons.toLocaleString(locale)}</span>
                    </>
                  )}
                  {summary.parserStats?.kindTons && Object.keys(summary.parserStats.kindTons).length > 0 && (
                    <>
                      <span style={{ color: '#6b7280' }}>{t('account.cargoKindsLabel')}</span>
                      <span style={{ color: '#eeeeee' }}>
                        {CARGO_KIND_ORDER
                          .filter((kind) => (summary.parserStats.kindTons?.[kind] ?? 0) > 0)
                          .map((kind) => (
                            <span key={kind} style={{ display: 'block' }}>
                              {CARGO_KIND_LABELS[kind] ? t(CARGO_KIND_LABELS[kind]) : kind}:{' '}
                              <span style={{ color: '#f39c12' }}>
                                {t('pov.tons', { value: (summary.parserStats.kindTons?.[kind] ?? 0).toLocaleString(locale) })}
                              </span>
                            </span>
                          ))}
                      </span>
                    </>
                  )}
                  {summary.telemetry && (
                    <>
                      <span style={{ color: '#6b7280' }}>{t('account.telemetryLabel')}</span>
                      <span style={{ color: "#9ca3af" }}>
                        {(summary.telemetry.systemScansInserted ?? 0).toLocaleString(locale)} /{' '}
                        {(summary.telemetry.constructionInserted ?? summary.telemetry.snapshotInserted ?? 0).toLocaleString(locale)}
                      </span>
                    </>
                  )}
                </div>
              )}
              {summary.factions?.events > 0 && (
                <p style={{ color: summary.factions.failedChunks ? '#e74c3c' : '#9ca3af', fontSize: 12, margin: '10px 0 0' }}>
                  {t('account.factionsLine', { events: summary.factions.events.toLocaleString(locale), applied: summary.factions.applied.toLocaleString(locale) })}
                  {summary.factions.created ? `, ${t('account.factionsCreated', { count: summary.factions.created.toLocaleString(locale) })}` : ''}
                  {summary.factions.stale ? `, ${t('account.factionsStale', { count: summary.factions.stale.toLocaleString(locale) })}` : ''}
                  {summary.factions.failedChunks ? ` — ${t('account.factionsFailed', { count: summary.factions.failedChunks })}` : ''}.
                </p>
              )}
              {summary.carriers?.events > 0 && (
                <p style={{ color: summary.carriers.failedChunks ? '#e74c3c' : '#9ca3af', fontSize: 12, margin: '10px 0 0' }}>
                  {t('account.carriersLine', { events: summary.carriers.events.toLocaleString(locale), carriers: summary.carriers.carriers, applied: summary.carriers.applied.toLocaleString(locale), duplicates: summary.carriers.duplicates.toLocaleString(locale) })}
                  {summary.carriers.failedChunks ? ` — ${t('account.carriersFailed', { count: summary.carriers.failedChunks })}` : ''}.
                  {' '}<Link href="/account?tab=carrier" style={{ color: '#3498db' }}>{t('account.openCarrierTab')}</Link>
                </p>
              )}
              {summary.telemetryFailedChunks > 0 && (
                <p style={{ color: '#e74c3c', fontSize: 12, margin: '10px 0 0' }}>
                  {t('account.telemetryFailed', { count: summary.telemetryFailedChunks })}
                </p>
              )}
              {summary.deferred > 0 && (
                <p style={{ color: '#f39c12', fontSize: 12, margin: '10px 0 0' }}>
                  {t('account.deferredHint')}
                </p>
              )}
            </div>
          )}
        </div>
      )}

      {tab === "tokens" && (
        <div>
          <h2 style={{ marginTop: 0 }}>{t('account.apiTokenTitle')}</h2>
          <p style={{ color: '#9ca3af', fontSize: 14, lineHeight: 1.6 }}>{t('account.apiTokenDesc')}</p>

          <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginBottom: 16 }}>
            <input placeholder={t('account.tokenNamePlaceholder')} value={newTokenName} onChange={(e) => setNewTokenName(e.target.value)} style={{ maxWidth: 300 }} />
            <button onClick={createToken} className="btn btn-cyan" disabled={busy}>{t('account.createToken')}</button>
          </div>

          {generatedToken && (
            <div style={{ background: "#1a3a1a", border: "1px solid #2ecc71", borderRadius: 8, padding: 16, marginBottom: 16 }}>
              <p style={{ color: '#2ecc71', fontSize: 12, margin: '0 0 8px', fontFamily: 'ui-monospace, monospace' }}><IconCheck size={12} color='#22c55e' /> {t('account.tokenCreated')}</p>
              <code style={{ display: "block", background: "#0d1f0d", padding: 12, borderRadius: 4, fontSize: 13, wordBreak: "break-all", color: "#2ecc71", fontFamily: "ui-monospace, monospace" }}>{generatedToken}</code>
              <button onClick={() => navigator.clipboard.writeText(generatedToken)} className="btn btn-cyan" style={{ marginTop: 8, fontSize: 11 }}>{t('account.copyToClipboard')}</button>
            </div>
          )}

          {tokenMsg && <p style={{ color: "#e67e22", fontSize: 14 }}>{tokenMsg}</p>}

          <h3 style={{ marginTop: 24, fontSize: 14 }}>{t('account.activeTokens')}</h3>
          {tokens.length === 0 ? (<p style={{ color: '#9ca3af', fontSize: 13 }}>{t('account.noTokens')}</p>) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {tokens.map((token) => (
                <div key={token.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: 12, background: "#25282b", border: "1px solid #323538", borderRadius: 4 }}>
                  <div>
                    <div style={{ fontSize: 13, color: "#eeeeee" }}>{token.name}</div>
                    <div style={{ fontSize: 11, color: "#9ca3af", marginTop: 4, fontFamily: "ui-monospace, monospace" }}>
                      {t('account.created')} {new Date(token.created_at).toLocaleDateString()}
                      {token.last_used_at && ` • ${t('account.used')} ${new Date(token.last_used_at).toLocaleDateString()}`}
                      {token.is_revoked && <span style={{ color: '#e74c3c' }}> • {t('account.revoked')}</span>}
                    </div>
                  </div>
                  {!token.is_revoked && (<button onClick={() => revokeToken(token.id)} className="btn danger-btn" style={{ fontSize: 11, padding: '6px 12px' }}>{t('account.revoke')}</button>)}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "carrier" && <CarrierPanel mode="account" />}

      {tab === "premium" && <AccountPremiumPanel />}
      {tab === "builds" && (
        <section className="card" style={{ marginTop: 16 }}>
          <h2>{t('account.buildsTitle')}</h2>
          <p style={{ color: 'var(--muted)' }}>{t('account.buildsHint')}</p>
          {myBuilds.length === 0 ? <p>{t('account.buildsEmpty')}</p> : (
            <div style={{ overflowX: 'auto' }}><table className="data-table"><thead><tr><th>{t('account.buildsColName')}</th><th>{t('account.buildsColShip')}</th><th>{t('account.buildsColSaved')}</th></tr></thead><tbody>
              {myBuilds.map((build) => (
                <tr key={build.id}>
                  <td>
                    {typeof build.code === 'string' && build.code ? (
                      <Link
                        href={`/outfitting?b=${encodeURIComponent(build.code)}`}
                        style={{ color: 'var(--cyan)', textDecoration: 'none' }}
                      >
                        {build.name}
                      </Link>
                    ) : build.name}
                  </td>
                  <td>{build.ship}</td>
                  <td>{new Date(build.created_at).toLocaleString()}</td>
                </tr>
              ))}
            </tbody></table></div>
          )}
        </section>
      )}
    </div>
  );
}

const badgeStyle: React.CSSProperties = {
  padding: "2px 8px",
  borderRadius: 3,
  fontSize: 11,
  background: "rgba(255,255,255,0.04)",
  border: "1px solid #323538",
  color: "#9ca3af",
  fontFamily: "ui-monospace, monospace",
  whiteSpace: "nowrap",
};
