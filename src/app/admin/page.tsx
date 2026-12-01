"use client";

import { updateSystemCoordinates } from '@/lib/updateSystemCoordinates';
import { readSystemCoordinates } from '@/lib/systemCoordinateTypes';
import { useEffect, useState, useRef, useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { readAllRows } from '@/lib/readAllRows';
import { RoutePagination, useRoutePagination } from '@/components/Admin/RoutePagination';
import ColonialBattleLab from '@/components/Admin/ColonialBattleLab';
import AdminNavigation, { ADMIN_ONLY_TABS, isAdminTab, type AdminTab } from "@/components/Admin/AdminNavigation";
import { decideAccess, type AccessHint } from '@/lib/adminAccess';

/** Какая подсказка соответствует причине отказа (ключи i18n). */
const ACCESS_HINT_KEYS: Record<AccessHint, string> = {
  none: 'admin.accessDenied',
  session: 'admin.accessCheckSession',
  schema: 'admin.accessCheckSchema',
  grant: 'admin.accessCheckGrant',
  'missing-row': 'admin.accessCheckMissingRow',
  'missing-table': 'admin.accessCheckMissingTable',
  network: 'admin.accessCheckNetwork',
  unknown: 'admin.accessCheckUnknown',
};

/**
 * Роль от сервера: сервисный ключ читает профиль без RLS, поэтому ответ верен
 * даже тогда, когда браузерный запрос к PostgREST падает.
 */
async function fetchAdminAccess(): Promise<
  { role: string; staff: boolean; serverMessage?: string; profile?: { cmdr_name?: string | null } | null } | null
> {
  try {
    const res = await fetch('/api/admin/access', { cache: 'no-store' });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}
import adminStyles from "@/components/Admin/AdminShell.module.css";

import { supabase, authFetch } from "@/lib/supabaseClient";
import { useI18n } from "@/lib/i18n/I18nContext";
import { Tr } from "@/components/Translate";
import { DEFAULT_FOOTER, buildSiteContentPayload } from "@/lib/siteFooter";
import ForumAdmin from "@/components/Forum/ForumAdmin";
import { MarkdownToolbar } from "@/components/Forum/MarkdownToolbar";
import { MarkdownRenderer } from "@/lib/markdown";
import RavenSyncTab from "@/components/Admin/RavenSyncTab";
import AuthProvidersTab from "@/components/Admin/AuthProvidersTab";
import GalaxyCatalogTab from "@/components/Admin/GalaxyCatalogTab";
import PowerplayAdminTab from "@/components/Admin/PowerplayAdminTab";
import FactionsAdminTab from "@/components/Admin/FactionsAdminTab";
import CommunityGoalsAdminTab from "@/components/Admin/CommunityGoalsAdminTab";
import BackupTab from "@/components/Admin/BackupTab";
import {
  IconTrash,
  IconMapPin,
  IconBolt,
  IconExternalLink,
  IconGlobe,
  IconClock,
  IconSearch
} from "@/components/Icons";
import AdminComments from "./components/AdminComments";
import SupportAdmin from "@/components/Support/SupportAdmin";
import BillingDashboard from "@/components/Admin/BillingDashboard";
import SquadronsAdmin from "@/components/Admin/SquadronsAdmin";
import ServerMonitorTab from "@/components/Admin/ServerMonitorTab";
import HelperUpdatesTab from "@/components/Admin/HelperUpdatesTab";
const OutfittingAdmin = dynamic(() => import("@/components/Admin/OutfittingAdmin"), { loading: () => <p role="status"><Tr k="admin.outfittingLoading" /></p> });
const ShipImagesAdmin = dynamic(() => import("@/components/Admin/ShipImagesAdmin"), { loading: () => <p role="status"><Tr k="admin.commonLoading" /></p> });

const LANGS = ['ru', 'en', 'de', 'it', 'ko', 'zh', 'ja'];
const LOCALE_FLAGS: Record<string, string> = { ru: '🇷🇺', en: '🇬🇧', de: '🇩🇪', it: '🇮🇹', ko: '🇰🇷', zh: '🇨🇳', ja: '🇯🇵' };

function emptyLangRecord(): Record<string, string> {
  return { ru: '', en: '', de: '', it: '', ko: '', zh: '', ja: '' };
}

function LangInputs({ label, values, onChange, textarea = false, placeholder }: {
  label: string;
  values: Record<string, string>;
  onChange: (lang: string, val: string) => void;
  textarea?: boolean;
  placeholder?: string;
}) {
  return (
    <div style={{ marginBottom: 16 }}>
      <label style={{ display: 'block', marginBottom: 6, fontWeight: 500 }}>{label}</label>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
        {LANGS.map((lang) => (
          <div key={lang}>
            <small style={{ color: '#9ca3af', fontSize: 11 }}>{LOCALE_FLAGS[lang]} {lang.toUpperCase()}</small>
            {textarea ? (
              <textarea
                style={{ width: '100%', minHeight: 80, resize: 'vertical' }}
                value={values[lang] ?? ''}
                onChange={(e) => onChange(lang, e.target.value)}
                placeholder={placeholder}
              />
            ) : (
              <input
                style={{ width: '100%' }}
                value={values[lang] ?? ''}
                onChange={(e) => onChange(lang, e.target.value)}
                placeholder={placeholder}
              />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

export default function AdminPage() {
  const { t } = useI18n();
  const [role, setRole] = useState<string | null>(null);
  // Почему доступа нет — и что именно ответил сервер. Без этого отказ выглядел
  // одинаково и при обычной роли, и при сломанном чтении профиля.
  const [accessIssue, setAccessIssue] = useState<{ hint: AccessHint; message: string } | null>(null);
  // Роль подтверждена сервером, но браузер до базы не достаёт: данные вкладок
  // могут не загрузиться — об этом честно предупреждаем, доступ не отбираем.
  const [accessWarning, setAccessWarning] = useState('');
  const [tab, setTab] = useState<AdminTab>('billing');
  const selectTab = (next: AdminTab) => {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.pushState(null, '', url);
  };
  const [users, setUsers] = useState<any[]>([]);
  // Подтверждение адреса — гостевая часть аккаунта, в `profiles` её нет:
  // `email_confirmed_at` живёт в GoTrue, поэтому статус приходит отдельным
  // маршрутом и хранится по id пилота. Без него кнопка «Подтвердить email»
  // показывалась бы и тем, у кого адрес уже подтверждён.
  const [mailStatus, setMailStatus] = useState<Record<string, string | null>>({});
  const [mailStatusError, setMailStatusError] = useState('');
  const [mailBusy, setMailBusy] = useState<string | null>(null);
  const [mailNotice, setMailNotice] = useState<{ id: string; ok: boolean; text: string } | null>(null);
  const [hubs, setHubs] = useState<any[]>([]);
  const [hubLoadError, setHubLoadError] = useState('');
  const [hubBusy, setHubBusy] = useState(false);
  const [hubMsg, setHubMsg] = useState('');
  const [hubProgress, setHubProgress] = useState(0);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeLoadError, setRouteLoadError] = useState('');
  const [routeSystems, setRouteSystems] = useState<any[]>([]);
  const [routeBulk, setRouteBulk] = useState('');
  const [routeQuery, setRouteQuery] = useState('');
  const [routeMsg, setRouteMsg] = useState('');
  const [routeBusy, setRouteBusy] = useState(false);
  const [routeProgress, setRouteProgress] = useState(0);
  const [news, setNews] = useState<any[]>([]);
  const [me, setMe] = useState<any>(null);
  const [name, setName] = useState('');
  const [system, setSystem] = useState('');
  const [order, setOrder] = useState(1);

  // Manifest multilang fields
  const [kickerLangs, setKickerLangs] = useState<Record<string, string>>(emptyLangRecord);
  const [title1Langs, setTitle1Langs] = useState<Record<string, string>>(emptyLangRecord);
  const [title2Langs, setTitle2Langs] = useState<Record<string, string>>(emptyLangRecord);
  const [manifestLangs, setManifestLangs] = useState<Record<string, string>>(emptyLangRecord);

  // Footer multilang fields
  const [footerCopyrightLangs, setFooterCopyrightLangs] = useState<Record<string, string>>(emptyLangRecord);
  const [footerDiscordLangs, setFooterDiscordLangs] = useState<Record<string, string>>(emptyLangRecord);
  const [footerEdsmLangs, setFooterEdsmLangs] = useState<Record<string, string>>(emptyLangRecord);
  const [footerInaraLangs, setFooterInaraLangs] = useState<Record<string, string>>(emptyLangRecord);

  // Пожертвования (DonationAlerts): виджет + кнопка поддержки.
  const [donationWidgetUrlLangs, setDonationWidgetUrlLangs] = useState<Record<string, string>>(emptyLangRecord);
  const [donationButtonUrlLangs, setDonationButtonUrlLangs] = useState<Record<string, string>>(emptyLangRecord);
  const [donationSaved, setDonationSaved] = useState('');

  const [saved, setSaved] = useState('');
  const [footerSaved, setFooterSaved] = useState('');

  // News multilang fields
  const [editingId, setEditingId] = useState<number | null>(null);
  const [newsTitleLangs, setNewsTitleLangs] = useState<Record<string, string>>(emptyLangRecord);
  const [newsBodyLangs, setNewsBodyLangs] = useState<Record<string, string>>(emptyLangRecord);
  const newsTextareaRef = useRef<HTMLTextAreaElement>(null);
  const [coverFile, setCoverFile] = useState<File | null>(null);
  const [currentCover, setCurrentCover] = useState<string | null>(null);
  const [nMsg, setNMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [translating, setTranslating] = useState(false);
  // По умолчанию — только дозаполнение пустых полей, чтобы не затирать ручной перевод.
  const [translateOverwrite, setTranslateOverwrite] = useState(false);

  const load = async () => {
    try {
      const { data: u } = await supabase.auth.getUser();
      if (u?.user) {
        const { data: p, error: profileError } = await supabase
          .from('profiles').select('*').eq('id', u.user.id).maybeSingle();
        let decision = decideAccess({ userId: u.user.id, profile: p, error: profileError });
        const browserFailure = decision.reason === 'query-failed' ? decision.serverMessage : '';
        setMe(p ?? null);
        // Браузерный путь сломан (кэш схемы PostgREST, грант, сеть) — спрашиваем
        // сервер: он читает профиль сервисным ключом и отвечает правду о базе.
        if (decision.reason === 'query-failed') {
          const remote = await fetchAdminAccess();
          if (remote?.staff) {
            decision = { role: remote.role, staff: true, reason: 'staff', hint: 'none', serverMessage: remote.serverMessage ?? '' };
            setMe((prev: any) => prev ?? { id: u.user!.id, role: remote.role, cmdr_name: remote.profile?.cmdr_name ?? null });
          }
        }
        setAccessWarning(decision.staff ? browserFailure : '');
        setAccessIssue(decision.staff ? null : { hint: decision.hint, message: decision.serverMessage });
        setRole(decision.role);
        if (!decision.staff) return;
      } else {
        // In local development / preview environment without Supabase backend credentials,
        // provide dev admin preview access so the admin dashboard and billing suite can be inspected.
        const isDev = process.env.NODE_ENV !== 'production' && !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
        if (isDev) {
          setRole('admin');
          setMe({ id: 'preview-user-guest', cmdr_name: 'CMDR Admin (Preview)', role: 'admin' });
        } else {
          setRole('guest');
          return;
        }
      }

      setRouteLoading(true);
      setRouteLoadError('');
      const [{ data: us }, { data: hs, error: hubError }, { data: rs, error: routeError }, { data: c }, { data: nw }] = await Promise.all([
        supabase.from('profiles').select('*').order('created_at'),
        readAllRows((from, to) => supabase.from('hubs').select('*').order('segment_order').order('id').range(from, to)),
        readAllRows((from, to) => supabase.from('route_systems').select('*').order('sort_order').order('id').range(from, to)),
        supabase.from('site_content').select('*').eq('id', 1).maybeSingle(),
        supabase.from('news').select('*, author:profiles(cmdr_name)').order('published_at', { ascending: false }),
      ]);
      setUsers(us ?? []);
      void loadMailStatus();
      setHubs(hs ?? []);
      setHubLoadError(hubError?.message || '');
      setRouteSystems(rs ?? []);
      if (routeError) setRouteLoadError(routeError.message);
      setRouteLoading(false);
      setNews(nw ?? []);

      if (c) {
        const pick = (base: string) => {
          const rec: Record<string, string> = {};
          LANGS.forEach((l) => { rec[l] = (c as any)[`${base}_${l}`] ?? (c as any)[base] ?? ''; });
          return rec;
        };
        setKickerLangs(pick('kicker'));
        setTitle1Langs(pick('title1'));
        setTitle2Langs(pick('title2'));
        setManifestLangs(pick('manifest'));
        setFooterCopyrightLangs(pick('footer_copyright'));
        setFooterDiscordLangs(pick('footer_discord'));
        setFooterEdsmLangs(pick('footer_edsm'));
        setFooterInaraLangs(pick('footer_inara'));
        setDonationWidgetUrlLangs(pick('donation_widget_url'));
        setDonationButtonUrlLangs(pick('donation_button_url'));
      }
    } catch (error) {
      setRouteLoading(false);
      setRouteLoadError(error instanceof Error ? error.message : 'Route loading failed');
      setHubLoadError(error instanceof Error ? error.message : 'Hub loading failed');
      // A network/auth failure must never grant production admin access.
      if (process.env.NODE_ENV !== 'production' && !process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
        setRole('admin');
        setMe({ id: 'preview-user-guest', cmdr_name: 'CMDR Admin (Preview)', role: 'admin' });
      } else {
        setRole('guest');
        // Молчаливый отказ — то, из-за чего «пропали права» выглядели необъяснимо.
        setAccessIssue({
          hint: 'unknown',
          message: error instanceof Error ? error.message : 'Admin access check failed',
        });
      }
    }
  };

  /**
   * Статусы подтверждения: `GET /api/admin/users/confirm-email`.
   *
   * Список профилей читается браузером, а подтверждение адреса — в GoTrue.
   * Отдельный маршрут отвечает `{ confirmed, unavailable?, reason? }`, чтобы
   * панель не выдумывала статус, когда сервисная роль недоступна.
   */
  const loadMailStatus = async () => {
    try {
      const res = await authFetch('/api/admin/users/confirm-email', { cache: 'no-store' });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body) { setMailStatusError(body?.error || t('admin.mailStatusFailed')); return; }
      setMailStatusError(body.unavailable ? (body.error || t('admin.mailStatusUnavailable')) : '');
      setMailStatus(body.confirmed ?? {});
    } catch {
      setMailStatusError(t('admin.mailStatusFailed'));
    }
  };

  /** Одно действие над адресом одного пилота: подтвердить или выслать письмо. */
  const mailAction = async (id: string, action: 'confirm' | 'resend') => {
    setMailBusy(`${id}:${action}`); setMailNotice(null);
    try {
      const res = await authFetch(`/api/admin/users/${encodeURIComponent(id)}/${action === 'confirm' ? 'confirm-email' : 'resend-confirmation'}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setMailNotice({ id, ok: false, text: body?.error || t('admin.emailConfirmGenericFailed') });
        // Отказ не меняет статус, но список мог устареть (адрес подтвердили в
        // другой вкладке) — перечитываем без спешки, ошибку уже показали.
        return;
      }
      setMailNotice({ id, ok: true, text: body?.message || t('admin.emailConfirmGenericDone') });
      if (action === 'confirm' && body?.confirmedAt) {
        setMailStatus((prev) => ({ ...prev, [id]: body.confirmedAt }));
      }
    } catch {
      setMailNotice({ id, ok: false, text: t('admin.emailUnavailable') });
    } finally {
      setMailBusy(null);
    }
  };

  useEffect(() => {
    const readTab = () => {
      const initialTab = new URLSearchParams(window.location.search).get('tab');
      setTab(isAdminTab(initialTab) ? initialTab : 'billing');
    };
    readTab();
    void load();
    window.addEventListener('popstate', readTab);
    return () => window.removeEventListener('popstate', readTab);
  }, []);

  useEffect(() => {
    if (role && role !== 'admin' && ADMIN_ONLY_TABS.includes(tab)) setTab('billing');
  }, [role, tab]);

  // Перевод через Yandex: сохраняется индексация полей (пустые строки не
  // выкидываются — иначе переводы съезжали на соседние поля), язык оригинала
  // определяется по заполненному полю, а уже заполненные переводы по умолчанию
  // не перезаписываются: кнопка обязана дозаполнять недостающие блоки.
  const translateFields = useCallback(async (
    fields: Record<string, string>[],
    setters: ((rec: Record<string, string>) => void)[]
  ) => {
    setTranslating(true);
    try {
      const sourceLang = LANGS.find((l) => fields.some((f) => (f[l] || '').trim())) || 'ru';
      const texts = fields.map((f) => (f[sourceLang] || '').trim());
      if (!texts.some((text) => text)) {
        setNMsg(t('admin.translationError') + ' ' + t('admin.pasteSystemsHint'));
        return;
      }

      const res = await authFetch('/api/translate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texts, sourceLang }),
      });
      const data = await res.json();
      if (!res.ok || !data.translations) throw new Error(data.error || `HTTP ${res.status}`);

      const overwrite = translateOverwrite;
      const translations = data.translations as Record<string, string[]>;
      let filled = 0;
      setters.forEach((setter, idx) => {
        if (!texts[idx]) return;
        const next: Record<string, string> = { ...fields[idx] };
        LANGS.forEach((l) => {
          if (l === sourceLang) { next[l] = texts[idx]; return; }
          if (!overwrite && (next[l] || '').trim()) return;
          const value = String(translations[l]?.[idx] ?? '').trim();
          if (value) { if (value !== next[l]) filled++; next[l] = value; }
        });
        setter(next);
      });

      const failed: string[] = Array.isArray(data.failedLangs) ? data.failedLangs : [];
      const note = failed.length
        ? `${t('admin.translationError')} ${failed.join(', ')}`
        : `${t('admin.translationSuccess')} (${filled})`;
      setNMsg(note);
    } catch (e: any) {
      setNMsg(t('admin.translationError') + ' ' + e.message);
    } finally {
      setTranslating(false);
    }
  }, [t, translateOverwrite]);

  const filteredRouteAdmin = useMemo(() => routeSystems.filter((r) => {
    const q = routeQuery.trim().toLowerCase();
    if (!q) return true;
    return String(r.system_name).toLowerCase().includes(q);
  }), [routeSystems, routeQuery]);
  const routePagination = useRoutePagination(filteredRouteAdmin, routeQuery);
  const routeDisabled = routeBusy || routeLoading || !!routeLoadError;

  if (role === null) return <section className="card"><p>{t('common.loading')}</p></section>;
  if (!['admin', 'moderator', 'support_manager'].includes(role))
    return (
      <section className="card">
        <p>{t('admin.accessDenied')}</p>
        {accessIssue && (
          <div role="alert">
            <p>{t(ACCESS_HINT_KEYS[accessIssue.hint])}</p>
            {accessIssue.message && <p><code>{accessIssue.message}</code></p>}
          </div>
        )}
        <button
          type="button"
          className={adminStyles.secondaryAction}
          onClick={() => { setRole(null); setAccessIssue(null); setAccessWarning(''); void load(); }}
        >
          {t('admin.accessRetry')}
        </button>
      </section>
    );

  // Переводы лежат в колонках `<field>_<lang>`, но читатели (и старая схема БД)
  // смотрят базовую колонку. Пишем и то, и другое: русская колонка становится
  // базовой, поэтому правка из админки попадает на сайт в любом случае.
  const buildLangPayload = (base: string, rec: Record<string, string>) => {
    const payload: Record<string, string> = {};
    LANGS.forEach((l) => { payload[`${base}_${l}`] = (rec[l] ?? '').trim(); });
    payload[base] = (rec.ru ?? '').trim();
    return payload;
  };

  const saveSiteContent = async (fields: Record<string, Record<string, string>>) => {
    const full = buildSiteContentPayload(fields);
    const { error } = await supabase.from('site_content').upsert({ ...full, id: 1, updated_at: new Date().toISOString() });
    if (!error) return null;
    // Схема без колонок переводов (миграция 20260926000000 не применена):
    // сохраняем хотя бы базовые колонки, иначе правка теряется молча.
    const base: Record<string, string> = {};
    for (const [name, rec] of Object.entries(fields)) base[name] = (rec.ru ?? '').trim();
    const fallback = await supabase.from('site_content').upsert({ ...base, id: 1, updated_at: new Date().toISOString() });
    if (!fallback.error) {
      return t('admin.savedWithoutTranslations', { error: error.message });
    }
    return error.message;
  };

  const saveContent = async () => {
    const message = await saveSiteContent({
      kicker: kickerLangs,
      title1: title1Langs,
      title2: title2Langs,
      manifest: manifestLangs,
    });
    setSaved(message && !message.startsWith('saved-without-translations')
      ? t('account.error') + ' ' + message
      : t('admin.savedAt') + ' ' + new Date().toLocaleTimeString('ru-RU') + (message ? ' · ' + message : ''));
    // Даём главной странице увидеть свежие строки даже при живом keep-alive.
    await load();
  };

  const saveFooter = async () => {
    const message = await saveSiteContent({
      footer_copyright: footerCopyrightLangs,
      footer_discord: footerDiscordLangs,
      footer_edsm: footerEdsmLangs,
      footer_inara: footerInaraLangs,
    });
    setFooterSaved(message && !message.startsWith('saved-without-translations')
      ? t('account.error') + ' ' + message
      : t('admin.footerSavedAt') + ' ' + new Date().toLocaleTimeString('ru-RU') + (message ? ' · ' + message : ''));
    await load();
  };

  const saveDonation = async () => {
    const message = await saveSiteContent({
      donation_widget_url: donationWidgetUrlLangs,
      donation_button_url: donationButtonUrlLangs,
    });
    setDonationSaved(message && !message.startsWith('saved-without-translations')
      ? t('account.error') + ' ' + message
      : t('admin.donationSavedAt') + ' ' + new Date().toLocaleTimeString('ru-RU') + (message ? ' · ' + message : ''));
    await load();
  };

  const resetNewsForm = () => {
    setEditingId(null);
    setNewsTitleLangs(emptyLangRecord());
    setNewsBodyLangs(emptyLangRecord());
    setCoverFile(null);
    setCurrentCover(null);
    setNMsg('');
  };

  const startEdit = (n: any) => {
    setEditingId(n.id);
    const pick = (base: string) => {
      const rec: Record<string, string> = {};
      LANGS.forEach((l) => { rec[l] = n[`${base}_${l}`] ?? n[base] ?? ''; });
      return rec;
    };
    setNewsTitleLangs(pick('title'));
    setNewsBodyLangs(pick('body'));
    setCurrentCover(n.cover_url ?? null);
    setCoverFile(null);
    setNMsg(t('admin.editingNews') + n.id);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const uploadCover = async (): Promise<string | null> => {
    if (!coverFile) return currentCover;
    const ext = (coverFile.name.split('.').pop() || 'jpg').toLowerCase();
    const path = 'covers/' + Date.now() + '.' + ext;
    const { error } = await supabase.storage.from('news-covers').upload(path, coverFile);
    if (error) throw error;
    const { data } = supabase.storage.from('news-covers').getPublicUrl(path);
    return data.publicUrl;
  };

  const saveNews = async () => {
    if (!newsTitleLangs.ru.trim() || !newsBodyLangs.ru.trim()) {
      setNMsg(t('admin.newsTitleLabel') + ' / ' + t('admin.newsBodyLabel'));
      return;
    }
    setBusy(true);
    let cover: string | null = currentCover;
    try { cover = await uploadCover(); } catch (e: any) {
      setBusy(false); setNMsg(t('admin.translationError') + ' ' + e.message); return;
    }
    const payload: any = {
      ...buildLangPayload('title', newsTitleLangs),
      ...buildLangPayload('body', newsBodyLangs),
      cover_url: cover,
      // «completed» только когда закрыты все языки: иначе очередь догона
      // никогда не увидит пропуски и на сайте останутся пустые блоки перевода.
      translation_status: LANGS.every((l) => (newsTitleLangs[l] || '').trim() && (newsBodyLangs[l] || '').trim()) ? 'completed' : 'partial',
      translated_at: new Date().toISOString(),
    };
    const { error } = editingId
      ? await supabase.from('news').update(payload).eq('id', editingId)
      : await supabase.from('news').insert({ ...payload, author_id: me?.id });
    setBusy(false);
    if (error) { setNMsg(t('account.error') + ' ' + error.message); return; }
    setNMsg(editingId ? t('admin.saveChanges') : t('admin.publishNews'));
    resetNewsForm(); load();
  };

  const removeNews = async (id: number) => {
    if (!confirm(t('admin.confirmDeleteNews'))) return;
    await supabase.from('news').delete().eq('id', id);
    if (editingId === id) resetNewsForm(); load();
  };

  const setUserRole = async (id: string, r: string) => {
    await supabase.from('profiles').update({ role: r }).eq('id', id); load();
  };

  const addHub = async () => {
    setHubBusy(true); setHubMsg('');
    try {
      const res = await fetch('/api/hubs/resolve?name=' + encodeURIComponent(system));
      const coords = await res.json();
      if (!res.ok) throw new Error(coords.error || t('admin.systemResolveFailed'));
      const { error } = await supabase.from('hubs').insert({ name, system_name: coords.system_name, x: coords.x, y: coords.y, z: coords.z, segment_order: order });
      if (error) throw new Error(error.message);
      setName(''); setSystem('');
      setHubMsg(`${t('admin.added')} ${coords.system_name} (${coords.source === 'edsm' ? 'EDSM' : 'Spansh'}).`);
      load();
    } catch (error: any) { setHubMsg(t('account.error') + ' ' + error.message); }
    finally { setHubBusy(false); }
  };

  const resolveHubCoords = async () => {
    if (hubs.every(h => readSystemCoordinates(h))) { setHubMsg(t('admin.allHaveCoords')); return; }
    setHubBusy(true); setHubProgress(0); setHubMsg('');
    try {
      const result = await updateSystemCoordinates(hubs, async (hub, coords) => {
        const { error } = await supabase.from('hubs').update(coords).eq('id', hub.id);
        if (error) throw new Error(error.message);
      }, { onProgress: (done, total) => setHubProgress(Math.round(done / total * 100)) });
      setHubMsg(`${t('admin.updated')} ${result.updated} ${t('admin.of')} ${result.total} (EDSM: ${result.sources.edsm}, Spansh: ${result.sources.spansh + result.sources.spansh_catalog}). ${result.errors.join(' ')} ${result.warnings.join(' ')}`);
    } catch (error: any) { setHubMsg(t('account.error') + ' ' + error.message); }
    finally { setHubBusy(false); load(); }
  };

  const removeHub = async (id: number) => {
    if (!confirm(t('admin.confirmDeleteHub'))) return;
    await supabase.from('hubs').delete().eq('id', id); load();
  };

  const setHubStatus = async (id: number, s: string) => {
    await supabase.from('hubs').update({ status: s }).eq('id', id); load();
  };

  const parseRouteNames = (raw: string) => {
    const seen = new Set<string>();
    const names: string[] = [];
    for (const part of raw.split(/[\n\r,;]+/)) {
      const name = part.replace(/^["'\s]+|["'\s]+$/g, '').trim();
      if (!name || /^system(_name)?$/i.test(name) || /^#/.test(name)) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key); names.push(name);
    }
    return names;
  };

  const addRouteSystems = async () => {
    const names = parseRouteNames(routeBulk);
    if (!names.length) { setRouteMsg(t('admin.pasteSystemsHint')); return; }
    const hubSet = new Set(hubs.map((h) => String(h.system_name).toLowerCase()));
    const existing = new Set(routeSystems.map((r) => String(r.system_name).toLowerCase()));
    const toAdd: string[] = [];
    let skippedHub = 0, skippedDup = 0;
    for (const n of names) {
      const key = n.toLowerCase();
      if (hubSet.has(key)) { skippedHub++; continue; }
      if (existing.has(key)) { skippedDup++; continue; }
      existing.add(key); toAdd.push(n);
    }
    if (!toAdd.length) { setRouteMsg(`${t('admin.nothingToAdd')} ${skippedHub}, ${t('admin.alreadyInList')} ${skippedDup}.`); return; }
    setRouteBusy(true);
    let maxOrder = routeSystems.reduce((m, r) => Math.max(m, Number(r.sort_order) || 0), 0);
    const rows = toAdd.map((system_name) => ({ system_name, sort_order: ++maxOrder, status: 'planned', progress: 0 }));
    const chunk = 150;
    const errors: string[] = [];
    for (let i = 0; i < rows.length; i += chunk) {
      const { error } = await supabase.from('route_systems').insert(rows.slice(i, i + chunk));
      if (error) errors.push(error.message);
    }
    setRouteBusy(false);
    if (errors.length) { setRouteMsg(t('account.error') + ' ' + errors[0]); return; }
    setRouteBulk('');
    setRouteMsg(`${t('admin.added')} ${toAdd.length}. ${t('admin.skippedHubs')} ${skippedHub}, ${t('admin.duplicates')} ${skippedDup}.`);
    load();
  };

  const removeRouteSystem = async (id: number) => {
    if (!confirm(t('admin.confirmDeleteSystem'))) return;
    const { error } = await supabase.from('route_systems').delete().eq('id', id);
    if (error) { setRouteMsg(t('account.error') + ' ' + error.message); return; }
    setRouteSystems(rows => rows.filter(row => row.id !== id));
  };

  const updateRouteStatus = async (id: number, s: string) => {
    const { error } = await supabase.from('route_systems').update({ status: s }).eq('id', id);
    if (error) { setRouteMsg(t('account.error') + ' ' + error.message); return; }
    setRouteSystems(rows => rows.map(row => row.id === id ? { ...row, status: s } : row));
  };

  const updateRoutePointProgress = async (id: number, p: number) => {
    const { error } = await supabase.from('route_systems').update({ progress: p }).eq('id', id);
    if (error) { setRouteMsg(t('account.error') + ' ' + error.message); return; }
    setRouteSystems(rows => rows.map(row => row.id === id ? { ...row, progress: p } : row));
  };

  const resolveRouteCoords = async () => {
    if (routeSystems.every(row => readSystemCoordinates(row))) { setRouteMsg(t('admin.allHaveCoords')); return; }
    setRouteBusy(true); setRouteProgress(0); setRouteMsg('');
    try {
      const result = await updateSystemCoordinates(routeSystems, async (row, coords) => {
        const { error } = await supabase.from('route_systems').update(coords).eq('id', row.id);
        if (error) throw new Error(error.message);
      }, { onProgress: (done, total) => setRouteProgress(Math.round(done / total * 100)) });
      setRouteMsg(`${t('admin.updated')} ${result.updated} ${t('admin.of')} ${result.total} (EDSM: ${result.sources.edsm}, Spansh: ${result.sources.spansh + result.sources.spansh_catalog}). ${result.errors.join(' ')} ${result.warnings.join(' ')}`);
    } catch (error: any) { setRouteMsg(t('account.error') + ' ' + error.message); }
    finally { setRouteBusy(false); load(); }
  };

  const syncRouteProgress = async () => {
    if (!routeSystems.length) { setRouteMsg(t('admin.noSystemsToUpdate')); return; }
    setRouteBusy(true);
    setRouteProgress(0);
    setRouteMsg(t('admin.pollingRaven'));
    const batchSize = 5;
    let updated = 0;
    let processed = 0;
    try {
      for (let i = 0; i < routeSystems.length; i += batchSize) {
        const batch = routeSystems.slice(i, i + batchSize);
        const res = await fetch('/api/route/progress', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ids: batch.map((r) => r.id) }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'HTTP ' + res.status);
        updated += data.updated || 0;
        processed += batch.length;
        setRouteProgress(Math.round((processed / routeSystems.length) * 100));
      }
      setRouteMsg(`${t('admin.updatedViaRaven')} ${updated} ${t('admin.of')} ${routeSystems.length}.`);
      load();
    } catch (e: any) {
      setRouteMsg(t('admin.ravenError') + ' ' + e.message);
    } finally {
      setRouteBusy(false);
    }
  };

  const deleteAllRouteSystems = async () => {
    if (!confirm(t('admin.confirmDeleteRoute'))) return;
    setRouteBusy(true);
    const { error } = await supabase.from('route_systems').delete().neq('id', 0);
    setRouteBusy(false);
    if (error) { setRouteMsg(t('account.error') + ' ' + error.message); return; }
    setRouteMsg(t('admin.deleteRoute'));
    load();
  };

  return (
    <section className={`card ${adminStyles.shell}`} aria-label={t('admin.title')}>
      <header className={adminStyles.header}>
        <div className={adminStyles.heading}><span>ED Ring Colony / Control center</span><h1>{t('admin.title')}</h1></div>
        <div className={adminStyles.headerActions}>
          <div className={adminStyles.actor}><strong>{me?.cmdr_name || 'CMDR'}</strong><small>{role === 'admin' ? t('bsub.admin') : role === 'moderator' ? t('um.roleModerator') : t('nav.support')}</small></div>
          <a href="/m-admin" className={adminStyles.mobileLink}><IconExternalLink size={14} /> {t('admin.mobilePanel')}</a>
        </div>
      </header>
      {accessWarning && (
        <p role="alert" className={adminStyles.notice}>
          {t('admin.accessBrowserBroken')} <code>{accessWarning}</code>
        </p>
      )}
      <AdminNavigation tab={tab} role={role} onSelect={selectTab} />
      <div className={adminStyles.content}>
      {tab === 'content' && (
        <div>
          <h2>{t('admin.manifestTitle')}</h2>
          <LangInputs label={t('admin.kickerLabel')} values={kickerLangs} onChange={(l, v) => setKickerLangs((p) => ({ ...p, [l]: v }))} />
          <LangInputs label={t('admin.title1Label')} values={title1Langs} onChange={(l, v) => setTitle1Langs((p) => ({ ...p, [l]: v }))} />
          <LangInputs label={t('admin.title2Label')} values={title2Langs} onChange={(l, v) => setTitle2Langs((p) => ({ ...p, [l]: v }))} />
          <LangInputs label={t('admin.manifestLabel')} values={manifestLangs} onChange={(l, v) => setManifestLangs((p) => ({ ...p, [l]: v }))} textarea />
          <div className={adminStyles.legacyActions}>
            <button className={adminStyles.primaryAction} onClick={saveContent}>{t('admin.saveManifest')}</button>
            <button
              disabled={translating}
              onClick={() => translateFields([kickerLangs, title1Langs, title2Langs, manifestLangs], [setKickerLangs, setTitle1Langs, setTitle2Langs, setManifestLangs])}
              className={adminStyles.secondaryAction}
            >
              {translating ? t('admin.translating') : <><IconGlobe size={14} /> {t('admin.translateWithYandex')}</>}
            </button>
<label title={t('admin.translateOverwrite')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#9ca3af', cursor: 'pointer' }}>
              <input type="checkbox" checked={translateOverwrite} onChange={(e) => setTranslateOverwrite(e.target.checked)} style={{ width: 14, height: 14, accentColor: '#e67e22', minWidth: 0, minHeight: 0 }} />
              {t('admin.translateOverwrite')}
            </label>
            {saved && <span style={{ color: '#2ecc71' }}>{saved}</span>}
          </div>

          <h2 style={{ marginTop: 32 }}>{t('admin.footerTitle')}</h2>
          <p style={{ color: '#9ca3af', fontSize: 14 }}>{t('admin.emptyLinkHint')}</p>
          <LangInputs label={t('admin.copyrightLabel')} values={footerCopyrightLangs} onChange={(l, v) => setFooterCopyrightLangs((p) => ({ ...p, [l]: v }))} />
          <LangInputs label={t('admin.discordLabel')} values={footerDiscordLangs} onChange={(l, v) => setFooterDiscordLangs((p) => ({ ...p, [l]: v }))} placeholder="https://discord.gg/..." />
          <LangInputs label={t('admin.edsmLabel')} values={footerEdsmLangs} onChange={(l, v) => setFooterEdsmLangs((p) => ({ ...p, [l]: v }))} placeholder="https://www.edsm.net/" />
          <LangInputs label={t('admin.inaraLabel')} values={footerInaraLangs} onChange={(l, v) => setFooterInaraLangs((p) => ({ ...p, [l]: v }))} placeholder="https://inara.cz/" />
          <div className={adminStyles.legacyActions}>
            <button className={adminStyles.primaryAction} onClick={saveFooter}>{t('admin.saveFooter')}</button>
            <button
              disabled={translating}
              onClick={() => translateFields([footerCopyrightLangs, footerDiscordLangs, footerEdsmLangs, footerInaraLangs], [setFooterCopyrightLangs, setFooterDiscordLangs, setFooterEdsmLangs, setFooterInaraLangs])}
              className={adminStyles.secondaryAction}
            >
              {translating ? t('admin.translating') : <><IconGlobe size={14} /> {t('admin.translateWithYandex')}</>}
            </button>
<label title={t('admin.translateOverwrite')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#9ca3af', cursor: 'pointer' }}>
              <input type="checkbox" checked={translateOverwrite} onChange={(e) => setTranslateOverwrite(e.target.checked)} style={{ width: 14, height: 14, accentColor: '#e67e22', minWidth: 0, minHeight: 0 }} />
              {t('admin.translateOverwrite')}
            </label>
            {footerSaved && <span style={{ color: footerSaved.startsWith(t('account.error')) ? '#e74c3c' : '#2ecc71' }}>{footerSaved}</span>}
          </div>

          <h2 style={{ marginTop: 32 }}>{t('admin.donationTitle')}</h2>
          <p style={{ color: '#9ca3af', fontSize: 14 }}>{t('admin.emptyLinkHint')}</p>
          <LangInputs label={t('admin.donationWidgetLabel')} values={donationWidgetUrlLangs} onChange={(l, v) => setDonationWidgetUrlLangs((p) => ({ ...p, [l]: v }))} placeholder={t('admin.donationWidgetHint')} />
          <LangInputs label={t('admin.donationButtonLabel')} values={donationButtonUrlLangs} onChange={(l, v) => setDonationButtonUrlLangs((p) => ({ ...p, [l]: v }))} placeholder={t('admin.donationButtonHint')} />
          <div className={adminStyles.legacyActions}>
            <button className={adminStyles.primaryAction} onClick={saveDonation}>{t('admin.saveDonation')}</button>
            {donationSaved && <span style={{ color: donationSaved.startsWith(t('account.error')) ? '#e74c3c' : '#2ecc71' }}>{donationSaved}</span>}
          </div>
        </div>
      )}

      {tab === 'news' && (
        <div>
          <h2>{editingId ? t('admin.editingNews') + editingId : t('admin.newNews')}</h2>
          <LangInputs label={t('admin.newsTitleLabel')} values={newsTitleLangs} onChange={(l, v) => setNewsTitleLangs((p) => ({ ...p, [l]: v }))} placeholder={t('admin.newsTitlePlaceholder')} />
          <div style={{ marginBottom: 16 }}>
            <label style={{ display: 'block', marginBottom: 6, fontWeight: 500 }}>{t('admin.newsBodyLabel')}</label>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 10 }}>
              {LANGS.map((lang) => (
                <div key={lang}>
                  <small style={{ color: '#9ca3af', fontSize: 11 }}>{LOCALE_FLAGS[lang]} {lang.toUpperCase()}</small>
                  <MarkdownToolbar
                    textareaRef={lang === 'ru' ? newsTextareaRef : undefined}
                    onChange={(val) => setNewsBodyLangs((p) => ({ ...p, [lang]: val }))}
                    getValue={() => newsBodyLangs[lang] ?? ''}
                  />
                  <textarea
                    ref={lang === 'ru' ? newsTextareaRef : undefined}
                    style={{ width: '100%', minHeight: 120 }}
                    value={newsBodyLangs[lang] ?? ''}
                    onChange={(e) => setNewsBodyLangs((p) => ({ ...p, [lang]: e.target.value }))}
                    placeholder={t('admin.newsBodyPlaceholder')}
                  />
                </div>
              ))}
            </div>
          </div>
          <label>{t('admin.coverLabel')}</label><br />
          <input type="file" accept="image/*" onChange={(e) => setCoverFile(e.target.files?.[0] ?? null)} />
          {currentCover && !coverFile && (
            <span style={{ fontSize: 13, color: '#9ca3af' }}>
              {t('admin.currentCoverHint')} <a href="#" onClick={(e) => { e.preventDefault(); setCurrentCover(null); }} style={{ color: '#e67e22' }}>{t('admin.removeCover')}</a>
            </span>
          )}<br />
          <div className={adminStyles.legacyActions}>
            <button className={adminStyles.primaryAction} disabled={busy} onClick={saveNews}>{busy ? t('admin.saving') : editingId ? t('admin.saveChanges') : t('admin.publishNews')}</button>
            {editingId && <button onClick={resetNewsForm}>{t('admin.cancelEdit')}</button>}
            <button
              disabled={translating || busy}
              onClick={() => translateFields([newsTitleLangs, newsBodyLangs], [setNewsTitleLangs, setNewsBodyLangs])}
              className={adminStyles.secondaryAction}
            >
              {translating ? t('admin.translating') : <><IconGlobe size={14} /> {t('admin.translateWithYandex')}</>}
            </button>
<label title={t('admin.translateOverwrite')} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#9ca3af', cursor: 'pointer' }}>
              <input type="checkbox" checked={translateOverwrite} onChange={(e) => setTranslateOverwrite(e.target.checked)} style={{ width: 14, height: 14, accentColor: '#e67e22', minWidth: 0, minHeight: 0 }} />
              {t('admin.translateOverwrite')}
            </label>
            {nMsg && <span style={{ color: nMsg.includes(t('account.error')) ? '#e74c3c' : '#2ecc71' }}>{nMsg}</span>}
          </div>

          {news.map((n) => (
            <article key={n.id} className="news-item">
              {n.cover_url && <img src={n.cover_url} alt={n.title} className="news-cover" />}
              <div className="news-date">{new Date(n.published_at).toLocaleString('ru-RU')}{n.author?.cmdr_name ? ' · ' + n.author.cmdr_name : ''}</div>
              <h3>{n.title}</h3>
              <div className="news-body"><MarkdownRenderer content={n.body} /></div>
              <div className={adminStyles.legacyActions}>
                <button onClick={() => startEdit(n)}>{t('admin.editBtn')}</button>
                <button className={adminStyles.dangerAction} onClick={() => removeNews(n.id)}>{t('admin.deleteBtn')}</button>
              </div>
            </article>
          ))}
        </div>
      )}

      {tab === 'manage' && (
        <div>
          <h2>{t('admin.users')}</h2>
          <p style={{ color: '#9ca3af', fontSize: 13, margin: '0 0 10px' }}>{t('admin.mailHint')}</p>
          {mailStatusError && <p role="alert" style={{ color: '#fca5a5', fontSize: 13 }}>{mailStatusError}</p>}
          <div className="table-scroll">
            <table><thead><tr>
              <th>{t('admin.email')}</th><th>{t('admin.cmdr')}</th><th>{t('admin.role')}</th><th>{t('admin.mailColumn')}</th><th>{t('admin.actionsColumn')}</th>
            </tr></thead>
              <tbody>{users.map((u) => {
                // null — «неизвестно» (статуса ещё нет), а не «не подтверждён»:
                // иначе все строки мигали бы «не подтверждён» при загрузке.
                const status = Object.prototype.hasOwnProperty.call(mailStatus, u.id) ? mailStatus[u.id] : undefined;
                const confirmed = typeof status === 'string' && status.length > 0;
                const busy = mailBusy?.startsWith(`${u.id}:`);
                return (
                  <tr key={u.id}><td>{u.email}</td><td>{u.cmdr_name ?? '—'}</td>
                    <td><select value={u.role} onChange={(e) => setUserRole(u.id, e.target.value)}>
                      <option value="user">user</option><option value="moderator">moderator</option><option value="admin">admin</option>
                    </select></td>
                    <td style={{ color: confirmed ? '#22c55e' : status === null ? '#fca5a5' : '#9ca3af', fontSize: 12.5, whiteSpace: 'nowrap' }}>
                      {confirmed
                        ? `${t('admin.mailConfirmed')} · ${new Date(String(status)).toLocaleDateString('ru-RU')}`
                        : status === null ? t('admin.mailNotConfirmed') : t('admin.mailStatusUnknown')}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {status === null && (<>
                        <button type="button" className={adminStyles.primaryAction} disabled={busy}
                          onClick={() => void mailAction(u.id, 'confirm')}>
                          {mailBusy === `${u.id}:confirm` ? t('admin.mailConfirming') : t('admin.mailConfirm')}
                        </button>
                        <button type="button" disabled={busy} style={{ marginLeft: 8 }}
                          onClick={() => void mailAction(u.id, 'resend')}>
                          {mailBusy === `${u.id}:resend` ? t('admin.mailSending') : t('admin.mailResend')}
                        </button>
                      </>)}
                      {mailNotice && mailNotice.id === u.id && (
                        <div role="status" style={{ color: mailNotice.ok ? '#22c55e' : '#fca5a5', fontSize: 12, marginTop: 4, whiteSpace: 'normal', maxWidth: 320 }}>
                          {mailNotice.text}
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>

          <h2 style={{ marginTop: 32 }}>{t('admin.deliveryModeration')}</h2>
          <p style={{ color: '#9ca3af', fontSize: 14 }}>{t('admin.cheaterHint')}</p>
        </div>
      )}

      {tab === 'hubs' && (
        <div>
          <h2>{t('admin.hubsTitle')}</h2>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 20, alignItems: "center" }}>
            <input placeholder={t('admin.hubNamePlaceholder')} value={name} onChange={(e) => setName(e.target.value)} style={{ width: 200 }} />
            <input placeholder={t('admin.systemPlaceholder')} value={system} onChange={(e) => setSystem(e.target.value)} style={{ width: 200 }} />
            <input type="number" placeholder={t('admin.orderPlaceholder')} value={order} onChange={(e) => setOrder(+e.target.value)} style={{ width: 90 }} />
            <button disabled={hubBusy || routeLoading || !!hubLoadError} className={adminStyles.primaryAction} onClick={addHub}>{t('admin.addHub')}</button>
          </div>
          <button disabled={hubBusy || routeLoading || !!hubLoadError} onClick={resolveHubCoords}>{hubBusy ? t('common.loading') : t('admin.loadCoords')}</button>
          {hubBusy && <p role="status">{hubProgress}%</p>}
          {hubMsg && <p role="status">{hubMsg}</p>}
          {hubLoadError && <p role="alert">{hubLoadError}</p>}
          <div className="table-scroll">
            <table>
              <thead><tr><th>#</th><th>{t('admin.nameCol')}</th><th>{t('admin.systemPlaceholder')}</th><th>{t('admin.statusCol')}</th><th>{t('admin.coordsCol')}</th><th></th></tr></thead>
              <tbody>
                {hubs.length === 0 && (
                  <tr><td colSpan={6} style={{ textAlign: "center", color: "#9ca3af" }}>{t('admin.noHubs')}</td></tr>
                )}
                {hubs.map((h) => (
                  <tr key={h.id}>
                    <td>{h.segment_order}</td>
                    <td><b>{h.name}</b></td>
                    <td>
                      <a href={`https://ravencolonial.com/#sys=${encodeURIComponent(h.system_name)}`} target="_blank" rel="noopener noreferrer" style={{ color: "#e67e22", textDecoration: "none" }} title={t('admin.openInRaven')}>
                        {h.system_name} <IconExternalLink size={10} />
                      </a>
                    </td>
                    <td>
                      <select disabled={hubBusy || routeLoading || !!hubLoadError} value={h.status} onChange={(e) => setHubStatus(h.id, e.target.value)}>
                        <option value="planned">{t('admin.statusPlanned')}</option>
                        <option value="building">{t('admin.statusBuilding')}</option>
                        <option value="done">{t('admin.statusDone')}</option>
                      </select>
                    </td>
                    <td>{readSystemCoordinates(h) ? [h.x, h.y, h.z].map(value => Number(value).toFixed(1)).join(' / ') : '—'}</td>
                    <td><button disabled={hubBusy || routeLoading || !!hubLoadError} className={adminStyles.dangerAction} onClick={() => removeHub(h.id)}>{t('admin.deleteBtn')}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'route' && (
        <div>
          <h2>{t('admin.routeSystems')}</h2>
          <p style={{ color: '#9ca3af', fontSize: 14 }}>
            {t('admin.routeSystemsHint')} {t('admin.runSqlFirst')} <code>supabase/route_systems.sql</code> {t('admin.and')} <code>supabase/route_systems_coords.sql</code>.
          </p>
          <textarea value={routeBulk} onChange={(e) => setRouteBulk(e.target.value)} placeholder={`HIP 12345\nCol 285 Sector XX-X d1-2\n...`} style={{ minHeight: 180 }} />
          <button disabled={routeDisabled} onClick={addRouteSystems}>{routeBusy ? t('admin.saving') : t('admin.addToRoute')}</button>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 12, marginBottom: 12 }}>
            <button disabled={routeDisabled} onClick={resolveRouteCoords} style={{ fontSize: 12 }}>
              {routeBusy ? <><IconClock size={14} /> {t('common.loading')}</> : <><IconMapPin size={14} /> {t('admin.loadCoords')}</>}
            </button>
            <button disabled={routeDisabled} onClick={syncRouteProgress} style={{ fontSize: 12 }}>
              {routeBusy ? <><IconClock size={14} /> {t('common.loading')}</> : <><IconBolt size={14} /> {t('admin.syncProgress')}</>}
            </button>
            <button disabled={routeDisabled} onClick={() => selectTab('sync')} className={adminStyles.secondaryAction}>
              <IconSearch size={14} /> {t('admin.extendedSync')}
            </button>
            {role === 'admin' && (
              <button disabled={routeDisabled} onClick={deleteAllRouteSystems} className={adminStyles.dangerAction} style={{ marginLeft: 'auto' }}>
                {routeBusy ? <><IconClock size={14} /> {t('common.loading')}</> : <><IconTrash size={14} /> {t('admin.deleteRoute')}</>}
              </button>
            )}
          </div>
          {routeBusy && (
            <div style={{ marginTop: 12, maxWidth: 420 }}>
              <div style={{ background: '#323538', borderRadius: 4, height: 8, overflow: 'hidden' }}>
                <div style={{ width: routeProgress + '%', background: '#22c55e', height: '100%', borderRadius: 4, transition: 'width 0.3s' }} />
              </div>
              <div style={{ fontSize: 12, color: '#9ca3af', marginTop: 4 }}>{t('admin.routePolled', { percent: routeProgress })}</div>
            </div>
          )}
          {routeMsg && (
            <p style={{ color: routeMsg.startsWith(t('account.error')) ? '#e74c3c' : '#2ecc71' }}>{routeMsg}</p>
          )}
          <p style={{ color: '#9ca3af', fontSize: 13 }}>
            {t('admin.inList')} {routeSystems.length} · {t('admin.noCoords')} {routeSystems.filter((r) => !readSystemCoordinates(r)).length}
            {routeQuery.trim() ? ` · ${t('admin.shown')} ${filteredRouteAdmin.length}` : ''}
          </p>
          <input style={{ width: '100%', maxWidth: 420 }} placeholder={t('admin.searchRoute')} value={routeQuery} onChange={(e) => setRouteQuery(e.target.value)} />
          {routeLoading && <p role="status">{t('common.loading')}</p>}
          {routeLoadError && <p role="alert">{t('account.error')} {routeLoadError}</p>}
          <RoutePagination {...routePagination} />
          <div className="table-scroll">
            <table>
              <thead><tr><th>#</th><th>{t('admin.systemPlaceholder')}</th><th>{t('admin.statusCol')}</th><th>{t('admin.statusCol')}</th><th>{t('admin.coordsCol')}</th><th></th></tr></thead>
              <tbody>{routePagination.rows.map((r) => (
                <tr key={r.id}>
                  <td>{r.sort_order}</td>
                  <td>
                    <a href={`https://ravencolonial.com/#sys=${encodeURIComponent(r.system_name)}`} target="_blank" rel="noopener noreferrer" style={{ color: "#e67e22", textDecoration: "none" }} title={t('admin.openInRaven')}>
                      {r.system_name} <IconExternalLink size={10} />
                    </a>
                  </td>
                  <td>
                    <select disabled={routeDisabled} value={r.status || 'planned'} onChange={(e) => updateRouteStatus(r.id, e.target.value)}>
                      <option value="planned">{t('admin.statusPlanned')}</option>
                      <option value="building">{t('admin.statusBuilding')}</option>
                      <option value="done">{t('admin.statusDone')}</option>
                    </select>
                  </td>
                  <td>
                    <input type="number" disabled={routeDisabled} min={0} max={100} value={r.progress ?? 0} onChange={(e) => updateRoutePointProgress(r.id, +e.target.value)} style={{ width: 60 }} />
                  </td>
                  <td>{readSystemCoordinates(r) ? [r.x, r.y, r.z].map(value => Number(value).toFixed(1)).join(' / ') : '—'}</td>
                  <td><button disabled={routeDisabled} className={adminStyles.dangerAction} onClick={() => removeRouteSystem(r.id)}>{t('admin.deleteBtn')}</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <RoutePagination {...routePagination} />
        </div>
      )}

      {tab === 'sync' && <RavenSyncTab />}
      {tab === 'forum' && <ForumAdmin />}
      {tab === 'comments' && (
        <div>
          <h2>{t('admin.commentModeration')}</h2>
          <AdminComments />
        </div>
      )}
      {tab === 'support' && (
        <div>
          <h2>{t('admin.support')}</h2>
          <SupportAdmin />
        </div>
      )}
      {tab === 'billing' && <BillingDashboard currentUser={me} />}
      {tab === 'monitor' && role === 'admin' && <ServerMonitorTab />}
      {tab === 'colonial-battle' && role === 'admin' && <ColonialBattleLab />}
      {tab === 'galaxy' && role === 'admin' && <GalaxyCatalogTab />}
      {tab === 'powerplay' && role === 'admin' && <PowerplayAdminTab />}
      {tab === 'factions' && role === 'admin' && <FactionsAdminTab />}
      {tab === 'communities' && role === 'admin' && <SquadronsAdmin />}
      {tab === 'community-goals' && role === 'admin' && <CommunityGoalsAdminTab />}
      {tab === 'backup' && role === 'admin' && <BackupTab />}
      {tab === 'auth' && role === 'admin' && <AuthProvidersTab />}
      {tab === 'helper' && role === 'admin' && <HelperUpdatesTab />}
      {tab === 'outfitting' && role === 'admin' && <OutfittingAdmin />}
      {tab === 'ship-images' && role === 'admin' && <ShipImagesAdmin />}
      </div>
    </section>
  );
}
