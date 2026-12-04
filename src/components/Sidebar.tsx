'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LanguageSwitcher from '@/components/LanguageSwitcher';
import { CarrierGlyph } from '@/components/GalaxyMap/CarrierGlyph';
import { useI18n } from '@/lib/i18n/I18nContext';
import {
  IconAtlas,
  IconBuilding,
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconGear,
  IconGlobe,
  IconHomeSystem,
  IconLeaderboard,
  IconMessage,
  IconNote,
  IconPlane,
  IconProjects,
  IconRadio,
  IconSearch,
  IconStar,
  IconUsers,
  IconWiki,
  IconWrench,
} from '@/components/Icons';
import type { TranslationKey } from '@/lib/i18n/types';

/**
 * Пункт меню. `translation` — ключ словаря; новые разделы обязаны иметь перевод
 * во всех локалях (см. scripts/tests/menu-i18n.test.mjs).
 */
interface NavItem {
  href: string;
  translation: TranslationKey;
  icon: React.ReactNode;
  /** Подпункты выводятся с отступом под родителем; подпись — тоже ключ словаря. */
  children?: { href: string; labelKey: TranslationKey }[];
}

interface NavGroup {
  id: string;
  titleKey: TranslationKey;
  items: NavItem[];
}

const iconSize = 18;

/**
 * Порядок разделов = порядок, в котором ими пользуются: сначала атлас и карта
 * (ядро проекта), потом справочники, затем сообщество и инструменты.
 *
 * «Магазин», «Поддержка» и «Личный кабинет» отсюда убраны намеренно: это
 * персональные сервисы, и они живут в меню пользователя в топбаре. Дублировать
 * их в навигации по разделам значило занимать место и путать, куда идти.
 * Регрессию стережёт scripts/tests/atlas-ui.test.mjs.
 */
const NAV_GROUPS: NavGroup[] = [
  {
    id: 'navigation',
    titleKey: 'nav.group.navigation',
    items: [
      { href: '/', translation: 'nav.home', icon: <IconHomeSystem size={iconSize} className="sidebar-icon" /> },
      {
        href: '/atlas',
        translation: 'nav.atlas',
        icon: <IconAtlas size={iconSize} className="sidebar-icon" />,
        // «Карта кольца» живёт внутри Atlas: это тот же раздел, только открытый
        // в режиме единственного маршрута. В самом низу меню ей места нет —
        // пилот искал карту рядом с Атласом, а не через одну строку.
        children: [
          { href: '/map', labelKey: 'nav.map' },
          { href: '/atlas/sector', labelKey: 'nav.sectors' },
        ],
      },
      { href: '/systems', translation: 'nav.systems', icon: <IconGlobe size={iconSize} className="sidebar-icon" /> },
      { href: '/cmdrs', translation: 'nav.cmdrs', icon: <IconUsers size={iconSize} className="sidebar-icon" /> },
      { href: '/leaderboard', translation: 'nav.leaderboard', icon: <IconLeaderboard size={iconSize} className="sidebar-icon" /> },
    ],
  },
  {
    id: 'community',
    titleKey: 'nav.group.community',
    items: [
      { href: '/squadrons', translation: 'nav.squadrons', icon: <IconPlane size={iconSize} className="sidebar-icon" /> },
      { href: '/projects', translation: 'nav.projects', icon: <IconProjects size={iconSize} className="sidebar-icon" /> },
      { href: '/mini-games', translation: 'nav.miniGames', icon: <IconStar size={iconSize} className="sidebar-icon" /> },
      { href: '/cg', translation: 'nav.communityGoals', icon: <IconStar size={iconSize} className="sidebar-icon" /> },
      // Каталог носителей — тем же значком, что и слой «Авианосцы» на карте:
      // пилот узнаёт раздел по силуэту, а не по подписи.
      {
        href: '/carriers',
        translation: 'nav.carriers',
        icon: <CarrierGlyph size={iconSize} className="sidebar-icon" color="currentColor" />,
      },
      { href: '/wiki', translation: 'nav.wiki', icon: <IconWiki size={iconSize} className="sidebar-icon" /> },
      { href: '/forum', translation: 'nav.forum', icon: <IconMessage size={iconSize} className="sidebar-icon" /> },
      { href: '/news', translation: 'nav.news', icon: <IconNote size={iconSize} className="sidebar-icon" /> },
      { href: '/galnet', translation: 'nav.galnet', icon: <IconRadio size={iconSize} className="sidebar-icon" /> },
    ],
  },
  {
    id: 'tools',
    titleKey: 'nav.group.tools',
    items: [
      { href: '/station-search', translation: 'nav.stationSearch', icon: <IconSearch size={iconSize} className="sidebar-icon" /> },
      {
        href: '/architect',
        translation: 'nav.architect',
        icon: <IconBuilding size={iconSize} className="sidebar-icon" />,
        children: [{ href: '/architect/projects', labelKey: 'nav.architectProjects' }],
      },
      { href: '/outfitting', translation: 'nav.outfitting', icon: <IconWrench size={iconSize} className="sidebar-icon" /> },
      { href: '/engineers', translation: 'nav.engineers', icon: <IconGear size={iconSize} className="sidebar-icon" /> },
    ],
  },
];

const COLLAPSED_STORAGE_KEY = 'ed-ring-sidebar-collapsed';
const SIDEBAR_COMPACT_STORAGE_KEY = 'ed-ring-sidebar-compact';

/** Активен ли пункт: точное совпадение или вложенный маршрут. */
export function isNavItemActive(pathname: string, href: string): boolean {
  if (href === '/') return pathname === '/';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Группа, внутри которой находится открытый раздел (для авто-разворота). */
export function activeNavGroupId(pathname: string): string | null {
  for (const group of NAV_GROUPS) {
    for (const item of group.items) {
      if (isNavItemActive(pathname, item.href)) return group.id;
      if (item.children?.some((child) => isNavItemActive(pathname, child.href))) return group.id;
    }
  }
  return null;
}

function readCollapsedGroups(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(COLLAPSED_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

function persistCollapsedGroups(groups: string[]) {
  try {
    window.localStorage.setItem(COLLAPSED_STORAGE_KEY, JSON.stringify(groups));
  } catch {
    // Приватный режим: настройка просто не сохранится.
  }
}

function readSidebarCompact(): boolean {
  try {
    return window.localStorage.getItem(SIDEBAR_COMPACT_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

function persistSidebarCompact(compact: boolean) {
  try {
    window.localStorage.setItem(SIDEBAR_COMPACT_STORAGE_KEY, String(compact));
  } catch {
    // Приватный режим: настройка просто не сохранится.
  }
}

function NavContent({
  pathname,
  query,
  collapsed,
  compact = false,
  onNavigate,
  onToggleGroup,
}: {
  pathname: string;
  query: string;
  collapsed: string[];
  compact?: boolean;
  onNavigate?: () => void;
  onToggleGroup: (id: string) => void;
}) {
  const { t } = useI18n();
  const normalizedQuery = query.trim().toLowerCase();

  // Пункт считается найденным и по своему названию, и по подписи подпункта:
  // так запрос «секторы» находит Atlas, даже когда раздел свёрнут.
  const itemMatches = useCallback(
    (item: NavItem) =>
      t(item.translation).toLowerCase().includes(normalizedQuery) ||
      Boolean(item.children?.some((child) => t(child.labelKey).toLowerCase().includes(normalizedQuery))),
    [normalizedQuery, t],
  );

  const visibleGroups = useMemo(() => {
    if (!normalizedQuery) return NAV_GROUPS;
    return NAV_GROUPS.map((group) => ({
      ...group,
      items: group.items.filter(itemMatches),
    })).filter((group) => group.items.length > 0);
  }, [normalizedQuery, itemMatches]);

  if (visibleGroups.length === 0) {
    return <p className="sidebar-empty">{t('nav.empty')}</p>;
  }

  return (
    <>
      {visibleGroups.map((group) => {
        const isCollapsed = collapsed.includes(group.id) && !normalizedQuery && !compact;
        const groupHasActive = group.items.some((item) =>
          isNavItemActive(pathname, item.href)
          || Boolean(item.children?.some((child) => isNavItemActive(pathname, child.href))));
        return (
          <div className="sidebar-group" key={group.id}>
            {!compact && (
              <button
                type="button"
                className={`sidebar-group-title${isCollapsed ? ' collapsed' : ''}${groupHasActive ? ' active' : ''}`}
                onClick={() => onToggleGroup(group.id)}
                aria-expanded={!isCollapsed}
              >
                <span>{t(group.titleKey)}</span>
                <span className="sidebar-group-meta">
                  {isCollapsed && groupHasActive && <span className="sidebar-group-dot" aria-hidden="true" />}
                  <IconChevronDown size={12} />
                </span>
              </button>
            )}
            {!isCollapsed && (
              <div className="sidebar-group-items">
                {group.items.map((item) => {
                  const isActive = isNavItemActive(pathname, item.href);
                  const childActive = Boolean(item.children?.some((child) => isNavItemActive(pathname, child.href)));
                  const childMatches = Boolean(normalizedQuery)
                    && Boolean(item.children?.some((child) => t(child.labelKey).toLowerCase().includes(normalizedQuery)));
                  return (
                    <div key={item.href}>
                      <Link
                        href={item.href}
                        className={`sidebar-item${isActive || (childActive && !isActive) ? ' active' : ''}${childActive && !isActive ? ' sidebar-item-parent-active' : ''}`}
                        onClick={onNavigate}
                        aria-current={isActive ? 'page' : undefined}
                        aria-label={compact ? t(item.translation) : undefined}
                        title={compact ? t(item.translation) : undefined}
                      >
                        {item.icon}
                        <span className="sidebar-item-label">{t(item.translation)}</span>
                      </Link>
                      {!compact && item.children && (isActive || childActive || childMatches) && (
                        <div className="sidebar-subitems">
                          {item.children.map((child) => {
                            const childIsActive = isNavItemActive(pathname, child.href);
                            return (
                              <Link
                                key={child.href}
                                href={child.href}
                                className={`sidebar-subitem${childIsActive ? ' active' : ''}`}
                                onClick={onNavigate}
                                aria-current={childIsActive ? 'page' : undefined}
                              >
                                {t(child.labelKey)}
                              </Link>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

export default function Sidebar() {
  const { t } = useI18n();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [sidebarCompact, setSidebarCompact] = useState(false);
  const drawerRef = useRef<HTMLDivElement | null>(null);
  const desktopSearchRef = useRef<HTMLInputElement | null>(null);
  const drawerSearchRef = useRef<HTMLInputElement | null>(null);

  // Настройка «свёрнутые разделы» — персональная, переживает перезагрузку.
  useEffect(() => {
    setCollapsed(readCollapsedGroups());
    setSidebarCompact(readSidebarCompact());
  }, []);

  // Свёрнутая группа не должна прятать раздел, который сейчас открыт: раньше
  // переход по прямой ссылке оставлял активный пункт внутри закрытой группы.
  useEffect(() => {
    const groupId = activeNavGroupId(pathname);
    if (!groupId) return;
    setCollapsed((current) => {
      if (!current.includes(groupId)) return current;
      const next = current.filter((id) => id !== groupId);
      persistCollapsedGroups(next);
      return next;
    });
  }, [pathname]);

  useEffect(() => {
    const openMenu = () => setOpen(true);
    window.addEventListener('navigation:open', openMenu);
    const media = window.matchMedia('(min-width: 1025px)');
    const resized = () => { if (media.matches) setOpen(false); };
    media.addEventListener('change', resized);
    return () => { window.removeEventListener('navigation:open', openMenu); media.removeEventListener('change', resized); };
  }, []);

  // Мобильное меню: Escape, блокировка прокрутки и фокус внутри панели.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
      if (event.key === 'Tab') {
        const elements = [...(drawerRef.current?.querySelectorAll<HTMLElement>('a[href], button, input, select, [tabindex="0"]') || [])].filter(el => !el.hasAttribute('disabled'));
        const first = elements[0], last = elements[elements.length - 1];
        if (event.shiftKey && (document.activeElement === first || document.activeElement === drawerRef.current)) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }
    };
    const opener = document.activeElement as HTMLElement | null;
    const background = [...document.querySelectorAll<HTMLElement>('.topbar, .site-content, .mobile-nav, .sidebar')];
    const previousInert = background.map(el => el.inert);
    background.forEach(el => { el.inert = true; });
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKeyDown);
    drawerRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
      background.forEach((el, i) => { el.inert = previousInert[i]; });
      opener?.focus();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  // Быстрый доступ к фильтру меню: Ctrl/⌘+K из любого места страницы и «/» —
  // когда фокус не в поле ввода.
  useEffect(() => {
    const focusDesktopSearch = () => {
      if (readSidebarCompact()) {
        persistSidebarCompact(false);
        setSidebarCompact(false);
        window.requestAnimationFrame(() => desktopSearchRef.current?.focus());
      } else {
        desktopSearchRef.current?.focus();
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing = Boolean(target && (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable));
      const isShortcut = (event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k';
      if (isShortcut) {
        event.preventDefault();
        if (window.matchMedia('(min-width: 1025px)').matches) { focusDesktopSearch(); return; }
        setOpen(true);
        window.requestAnimationFrame(() => {
          (drawerSearchRef.current ?? desktopSearchRef.current)?.focus();
        });
        return;
      }
      if (event.key === '/' && !typing) {
        event.preventDefault();
        if (window.matchMedia('(min-width: 1025px)').matches) { focusDesktopSearch(); return; }
        setOpen(true);
        window.requestAnimationFrame(() => {
          (drawerSearchRef.current ?? desktopSearchRef.current)?.focus();
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  // Переход по ссылке закрывает drawer, чтобы карта не оставалась под оверлеем.
  useEffect(() => {
    setOpen(false);
    setQuery('');
  }, [pathname]);

  const toggleGroup = useCallback((id: string) => {
    setCollapsed((current) => {
      const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
      persistCollapsedGroups(next);
      return next;
    });
  }, []);

  const closeDrawer = useCallback(() => setOpen(false), []);

  const toggleSidebarCompact = useCallback(() => {
    setQuery('');
    setSidebarCompact((current) => {
      const next = !current;
      persistSidebarCompact(next);
      return next;
    });
  }, []);

  const searchField = (ref: React.RefObject<HTMLInputElement | null>) => (
    <div className="sidebar-search">
      <IconSearch size={14} className="sidebar-search-icon" />
      <input
        ref={ref}
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            setQuery('');
          }
        }}
        placeholder={t('nav.filter')}
        aria-label={t('nav.filter')}
      />
      {query ? (
        <button type="button" className="sidebar-search-clear" onClick={() => setQuery('')} aria-label="×">
          ×
        </button>
      ) : (
        <kbd className="sidebar-search-hint" aria-hidden="true">Ctrl K</kbd>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop sidebar */}
      <aside className={`sidebar${sidebarCompact ? ' sidebar-compact' : ''}`} aria-label={t('nav.menu')}>
        <div className="sidebar-toolbar">
          <button
            type="button"
            className="sidebar-compact-toggle"
            onClick={toggleSidebarCompact}
            aria-label={t(sidebarCompact ? 'nav.expandSidebar' : 'nav.collapseSidebar')}
            title={t(sidebarCompact ? 'nav.expandSidebar' : 'nav.collapseSidebar')}
            aria-expanded={!sidebarCompact}
            aria-controls="desktop-sidebar-nav"
          >
            {sidebarCompact ? <IconChevronRight size={16} /> : <IconChevronLeft size={16} />}
          </button>
        </div>
        {!sidebarCompact && searchField(desktopSearchRef)}
        <nav id="desktop-sidebar-nav" className="sidebar-nav">
          <NavContent pathname={pathname} query={query} collapsed={collapsed} compact={sidebarCompact} onToggleGroup={toggleGroup} />
        </nav>
        <div className="sidebar-footer">
          <LanguageSwitcher compact={sidebarCompact} />
        </div>
      </aside>

      {/* Mobile hamburger */}
      <button
        className="hamburger"
        onClick={() => setOpen((current) => !current)}
        aria-label={open ? t('nav.closeMenu') : t('nav.menu')}
        aria-expanded={open}
        aria-controls="sidebar-drawer"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          {open ? (
            <>
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </>
          ) : (
            <>
              <line x1="3" y1="6" x2="21" y2="6" />
              <line x1="3" y1="12" x2="21" y2="12" />
              <line x1="3" y1="18" x2="21" y2="18" />
            </>
          )}
        </svg>
      </button>

      <div className={`mobile-overlay${open ? ' open' : ''}`} onClick={closeDrawer} aria-hidden="true" />

      <div
        id="sidebar-drawer"
        ref={drawerRef}
        className={`sidebar-drawer${open ? ' open' : ''}`}
        role="dialog"
        aria-modal={open}
        aria-label={t('nav.menu')}
        tabIndex={-1}
        inert={!open}
        aria-hidden={!open}
      >
        <div className="mobile-menu-heading"><span>{t('nav.menu')}</span><button type="button" className="btn" onClick={closeDrawer} aria-label={t('nav.closeMenu')}>×</button></div>
        {searchField(drawerSearchRef)}
        <nav className="sidebar-nav">
          <NavContent
            pathname={pathname}
            query={query}
            collapsed={collapsed}
            onNavigate={closeDrawer}
            onToggleGroup={toggleGroup}
          />
        </nav>
        <div className="sidebar-footer">
          <LanguageSwitcher />
        </div>
      </div>
    </>
  );
}
