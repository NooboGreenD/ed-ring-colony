'use client';
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  DEVELOPMENT_BRANCHES,
  constellationLayout,
  constellationLink,
  CONSTELLATION_SIZE,
  type DevelopmentBranch,
  type DevelopmentIcon as IconKind,
} from '@/lib/colonialDevelopmentTree';
import DevelopmentIcon from './DevelopmentIcon';
import styles from './DevelopmentTree.module.css';

export type DevelopmentItem = {
  id: string;
  name: string;
  label: readonly (string | undefined)[];
  icon: IconKind;
  branch: DevelopmentBranch;
  angle: number;
  rank: number;
  max: number;
  available: boolean;
  keystone?: boolean;
  prerequisites?: { id: string; rank: number }[];
};
export default function DevelopmentTree({
  items,
  title,
  subtitle,
  children,
  coreLabel = 'КОЛОНИЯ',
}: {
  items: DevelopmentItem[];
  title: string;
  subtitle: string;
  coreLabel?: string;
  children: (item: DevelopmentItem, previewRank: number, select: (id: string) => void) => ReactNode;
}) {
  const [selected, setSelected] = useState(items[0].id),
    [preview, setPreview] = useState(0),
    [zoom, setZoom] = useState(1);
  const [query, setQuery] = useState(''),
    [filter, setFilter] = useState('all');
  const viewport = useRef<HTMLDivElement>(null),
    inspector = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    x: number;
    y: number;
    left: number;
    top: number;
  } | null>(null);
  const layout = useMemo(() => constellationLayout(items), [items]);
  const item = items.find((i) => i.id === selected) ?? items[0];
  const choose = (id: string, rank = 0) => {
    setSelected(id);
    setPreview(rank);
    if (typeof window !== 'undefined' && window.innerWidth <= 1100) {
      inspector.current?.scrollIntoView?.({ block: 'nearest', behavior: 'instant' });
    }
  };
  const branchIds = [...new Set(items.map((i) => i.branch))];
  const matches = (i: DevelopmentItem) =>
    (filter === 'all' || i.branch === filter) &&
    i.name.toLocaleLowerCase('ru').includes(query.toLocaleLowerCase('ru'));
  const learned = items.reduce((n, i) => n + i.rank, 0),
    max = items.reduce((n, i) => n + i.max, 0);
  const resize = (value: number, focus = false) => {
    setZoom(value);
    requestAnimationFrame(() => {
      const el = viewport.current;
      if (!el) return;
      const target = focus ? layout[item.id] : { x: 900, y: 890 };
      const scale = (el.clientWidth * value) / CONSTELLATION_SIZE.width;
      el.scrollLeft = target.x * scale - el.clientWidth / 2;
      el.scrollTop = target.y * scale - el.clientHeight / 2;
    });
  };
  return (
    <section className={styles.tree} aria-label={title}>
      <header className={styles.header}>
        <div>
          <small>АТЛАС РАЗВИТИЯ / {items.length} НАПРАВЛЕНИЙ</small>
          <h2>{title}</h2>
          <p>{subtitle}</p>
        </div>
        <div className={styles.counter}>
          <strong>
            {String(learned).padStart(2, '0')}
            <span> / {max}</span>
          </strong>
          <span>ИЗУЧЕНО РАНГОВ</span>
        </div>
      </header>
      <div className={styles.legend} aria-label="Ветви развития">
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>
          Все ветви
        </button>
        {branchIds.map((b) => (
          <button
            key={b}
            type="button"
            style={{ '--branch': DEVELOPMENT_BRANCHES[b].color } as CSSProperties}
            aria-pressed={filter === b}
            onClick={() => setFilter(filter === b ? 'all' : b)}
          >
            <i />
            {DEVELOPMENT_BRANCHES[b].name}
          </button>
        ))}
        <label className={styles.search}>
          <span>⌕</span>
          <input
            aria-label="Поиск направления"
            placeholder="Найти узел…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
      </div>
      <div className={styles.workspace}>
        <div className={styles.mapPanel}>
          <div className={styles.toolbar}>
            <span>СОЗВЕЗДИЯ СПЕЦИАЛИЗАЦИЙ</span>
            <div role="group" aria-label="Масштаб дерева">
              <button type="button" onClick={() => resize(1)} aria-pressed={zoom === 1}>
                Обзор
              </button>
              <button
                type="button"
                onClick={() => resize(Math.min(4, zoom + 0.5))}
                aria-label="Увеличить дерево"
                disabled={zoom >= 4}
              >
                +
              </button>
              <button
                type="button"
                onClick={() => resize(Math.max(1, zoom - 0.5))}
                aria-label="Уменьшить дерево"
                disabled={zoom <= 1}
              >
                −
              </button>
              <button type="button" onClick={() => resize(2.5, true)} aria-label="К выбранному узлу">
                <svg width="14" height="14" viewBox="0 0 20 20" fill="none" stroke="currentColor" aria-hidden="true"><circle cx="10" cy="10" r="5"/><path d="M10 1v5m0 8v5M1 10h5m8 0h5"/></svg>
              </button>
            </div>
          </div>
          <div
            ref={viewport}
            className={styles.viewport}
            role="region"
            aria-label="Карта развития: прокрутка при увеличении"
            tabIndex={0}
            onPointerDown={(e) => {
              if (e.button !== 0 || (e.target as Element).closest('[role="button"]')) return;
              const el = e.currentTarget;
              drag.current = {
                x: e.clientX,
                y: e.clientY,
                left: el.scrollLeft,
                top: el.scrollTop,
              };
              el.setPointerCapture(e.pointerId);
            }}
            onPointerMove={(e) => {
              if (!drag.current) return;
              e.currentTarget.scrollLeft = drag.current.left + drag.current.x - e.clientX;
              e.currentTarget.scrollTop = drag.current.top + drag.current.y - e.clientY;
            }}
            onPointerUp={() => {
              drag.current = null;
            }}
            onPointerCancel={() => {
              drag.current = null;
            }}
          >
            <div className={styles.canvas} style={{ width: `${zoom * 100}%` }}>
              <svg
                viewBox={`0 0 ${CONSTELLATION_SIZE.width} ${CONSTELLATION_SIZE.height}`}
                className={styles.diagram}
                aria-label="Связи и ранги развития"
                role="group"
                data-tree-layout="constellation"
              >
                <defs>
                  <radialGradient id={`halo-${coreLabel}`}>
                    <stop stopColor="#bb944522" />
                    <stop offset="1" stopColor="#bb944500" />
                  </radialGradient>
                </defs>
                <ellipse cx="900" cy="890" rx="790" ry="820" fill={`url(#halo-${coreLabel})`} />
                {items
                  .filter((i) => !i.prerequisites?.length)
                  .map((i) => (
                    <path
                      key={`root-${i.id}`}
                      d={constellationLink({ x: 900, y: 890 }, layout[i.id])}
                      className={styles.rootLink}
                      style={
                        {
                          '--branch': DEVELOPMENT_BRANCHES[i.branch].color,
                        } as CSSProperties
                      }
                    >
                      <title>
                        Вход в направление: {i.name}. Тематическая связь, не дополнительное условие.
                      </title>
                    </path>
                  ))}
                {items.flatMap((i) =>
                  (i.prerequisites ?? []).map((dep) => {
                    const parent = items.find((p) => p.id === dep.id),
                      from = layout[dep.id]?.ranks[dep.rank - 1],
                      to = layout[i.id].ranks[0];
                    if (!parent || !from) return null;
                    return (
                      <path
                        key={`${dep.id}-${i.id}`}
                        d={constellationLink(from, to)}
                        className={styles.dependency}
                        data-active={item.id === i.id || item.id === dep.id}
                        data-met={parent.rank >= dep.rank}
                        data-tree-dependency={`${dep.id}-${i.id}`}
                      >
                        <title>
                          {parent.name} {dep.rank} → {i.name}
                        </title>
                      </path>
                    );
                  }),
                )}
                {items.map((i) => {
                  const cluster = layout[i.id],
                    active = i.id === item.id;
                  return (
                    <g
                      key={i.id}
                      data-tree-path={i.id}
                      data-keystone={!!i.keystone}
                      data-match={matches(i)}
                      className={active ? styles.selectedPath : undefined}
                      style={
                        {
                          '--branch': DEVELOPMENT_BRANCHES[i.branch].color,
                        } as CSSProperties
                      }
                    >
                      <circle cx={cluster.x} cy={cluster.y} r="99" className={styles.clusterOrbit} />
                      {cluster.ranks.map((r, n) => (
                        <path
                          key={r.rank}
                          d={constellationLink(n ? cluster.ranks[n - 1] : cluster, r)}
                          className={styles.link}
                          data-state={r.state === 'next' && !i.available ? 'locked' : r.state}
                        />
                      ))}
                      <g
                        role="button"
                        tabIndex={0}
                        aria-label={`${i.name} · описание направления`}
                        aria-pressed={active}
                        className={styles.headNode}
                        onClick={() => choose(i.id)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            choose(i.id);
                          }
                        }}
                      >
                        <title>
                          {i.name}
                          {i.keystone ? ' · Пассивный узел' : ''}
                        </title>
                        <circle
                          cx={cluster.x}
                          cy={cluster.y}
                          r={i.keystone ? 34 : 26}
                          className={styles.iconDisc}
                        />
                        {i.keystone && (
                          <circle cx={cluster.x} cy={cluster.y} r="40" className={styles.keystoneRing} />
                        )}
                        <foreignObject x={cluster.x - 21} y={cluster.y - 21} width="42" height="42">
                          <DevelopmentIcon kind={i.icon} size={42} decorative />
                        </foreignObject>
                      </g>
                      {cluster.ranks.map((r) => (
                        <g
                          key={r.rank}
                          role="button"
                          tabIndex={r.rank === Math.min(i.rank + 1, i.max) ? 0 : -1}
                          aria-label={`${i.name} · ранг ${r.rank} · ${r.state === 'learned' ? 'изучен' : r.state === 'next' && i.available ? 'доступен' : 'закрыт'}`}
                          aria-pressed={active && preview === r.rank}
                          onClick={() => choose(i.id, r.rank)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              choose(i.id, r.rank);
                            } else if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
                              e.preventDefault();
                              const next =
                                e.key === 'Home'
                                  ? 1
                                  : e.key === 'End'
                                    ? i.max
                                    : Math.max(
                                        1,
                                        Math.min(i.max, r.rank + (e.key === 'ArrowRight' ? 1 : -1)),
                                      );
                              viewport.current
                                ?.querySelector<SVGElement>(`[data-tree-rank="${i.id}-${next}"]`)
                                ?.focus();
                            }
                          }}
                          className={styles.rankNode}
                          data-state={r.state === 'next' && !i.available ? 'locked' : r.state}
                          data-tree-rank={`${i.id}-${r.rank}`}
                        >
                          <title>
                            {i.name} · ранг {r.rank}
                          </title>
                          <circle cx={r.x} cy={r.y} r="19" className={styles.hitArea} />
                          {r.state === 'next' && i.available && (
                            <circle cx={r.x} cy={r.y} r="18" className={styles.nextHalo} />
                          )}
                          <circle cx={r.x} cy={r.y} r={i.keystone ? 17 : 12} />
                          <text x={r.x} y={r.y + 0.5}>
                            {r.state === 'learned' ? '✓' : i.keystone ? '◆' : r.rank}
                          </text>
                        </g>
                      ))}
                      <text
                        x={cluster.x}
                        y={cluster.y + 121}
                        textAnchor="middle"
                        className={styles.pathLabel}
                      >
                        {i.label.map((line, n) => (
                          <tspan key={n} x={cluster.x} dy={n ? 17 : 0}>
                            {line}
                          </tspan>
                        ))}
                      </text>
                    </g>
                  );
                })}
                <g className={styles.core}>
                  <circle cx="900" cy="890" r="79" />
                  <circle cx="900" cy="890" r="67" />
                  <path d="m900 847 38 22v43l-38 22-38-22v-43zM900 847v87m-38-65 38 21 38-21m-76 43 38-22 38 22" />
                  <text x="900" y="994">
                    {coreLabel}
                  </text>
                </g>
              </svg>
            </div>
          </div>
          <div className={styles.mapFooter}>
            <span>
              <i className={styles.learnedKey} /> Изучено
            </span>
            <span>
              <i className={styles.nextKey} /> Доступно
            </span>
            <span>◆ Пассивный узел</span>
            <small>Линии — условия · пунктир — вход · выбор без покупки</small>
          </div>
        </div>
        <div ref={inspector} className={styles.inspector} aria-live="polite">
          {children(item, preview, choose)}
        </div>
      </div>
      <nav className={styles.index} aria-label="Выбор направления развития">
        {items.filter(matches).map((i) => (
          <button
            key={i.id}
            type="button"
            onClick={() => choose(i.id)}
            aria-pressed={i.id === item.id}
            style={{ '--branch': DEVELOPMENT_BRANCHES[i.branch].color } as CSSProperties}
            data-development-select={i.id}
            data-keystone={!!i.keystone}
          >
            <DevelopmentIcon kind={i.icon} size={28} decorative />
            <span>
              <b>{i.name}</b>
              <small>
                {i.rank}/{i.max}
                {i.keystone ? ' · Пассивный узел' : i.available ? ' · Доступно' : ''}
              </small>
            </span>
          </button>
        ))}
        {!items.some(matches) && <p>Направления не найдены</p>}
      </nav>
    </section>
  );
}
