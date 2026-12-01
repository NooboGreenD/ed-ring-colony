'use client';
import { useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  DEVELOPMENT_BRANCHES,
  developmentMap,
  developmentRoute,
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
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const plan = useMemo(() => developmentMap(items), [items]);
  const layout = plan.nodes;
  const visibleItems = items.filter(
    (i) => layout[i.id] && (filter === 'all' || filter === i.branch),
  );
  const setBranch = (branch: string) => {
    setFilter(branch);
    setZoom(1);
    if (branch !== 'all' && items.find((i) => i.id === selected)?.branch !== branch) {
      const first = items.find((i) => i.branch === branch);
      if (first) {
        setSelected(first.id);
        setPreview(0);
      }
    }
    viewport.current?.scrollTo?.({ left: 0, top: 0 });
  };
  const item = items.find((i) => i.id === selected) ?? items[0];
  const choose = (id: string, rank = 0) => {
    const next = items.find((i) => i.id === id);
    if (!next) return;
    if (filter !== 'all' && next.branch !== filter) setBranch(next.branch);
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
      const target = focus ? layout[item.id] : undefined;
      const baseWidth = window.innerWidth <= 600 ? Math.max(960, el.clientWidth) : el.clientWidth;
      const scale = (baseWidth * value) / plan.width;
      el.scrollLeft = target ? target.x * scale - el.clientWidth / 2 : 0;
      el.scrollTop = target ? target.y * scale - el.clientHeight / 2 : 0;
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
        <button type="button" aria-pressed={filter === 'all'} onClick={() => setBranch('all')}>
          Все ветви
        </button>
        {branchIds.map((b) => (
          <button
            key={b}
            type="button"
            style={{ '--branch': DEVELOPMENT_BRANCHES[b].color } as CSSProperties}
            aria-pressed={filter === b}
            onClick={() => setBranch(filter === b ? 'all' : b)}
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
            <span>{coreLabel} / ЦЕНТР → СПЕЦИАЛИЗАЦИИ → ВНЕШНИЕ УЗЛЫ</span>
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
              <button
                type="button"
                onClick={() => resize(2.5, true)}
                aria-label="К выбранному узлу"
              >
                <svg
                  width="14"
                  height="14"
                  viewBox="0 0 20 20"
                  fill="none"
                  stroke="currentColor"
                  aria-hidden="true"
                >
                  <circle cx="10" cy="10" r="5" />
                  <path d="M10 1v5m0 8v5M1 10h5m8 0h5" />
                </svg>
              </button>
            </div>
          </div>
          <div className={styles.conditionStrip} aria-label="Межветвевые условия выбранного узла">
            <b>{item.name}</b>
            <span>Из других ветвей:</span>
            {(item.prerequisites ?? [])
              .filter((d) => items.find((p) => p.id === d.id)?.branch !== item.branch)
              .map((d) => {
                const parent = items.find((p) => p.id === d.id);
                if (!parent) return null;
                return (
                  <button
                    type="button"
                    key={d.id}
                    onClick={() => choose(d.id)}
                    data-tree-dependency={`${d.id}-${item.id}`}
                    data-met={parent.rank >= d.rank}
                    aria-label={`Перейти к условию: ${parent.name}, ранг ${d.rank}`}
                  >
                    <DevelopmentIcon kind={parent.icon} size={18} decorative />
                    {parent.name} <strong>{d.rank}</strong>
                  </button>
                );
              })}
            {!(item.prerequisites ?? []).some(
              (d) => items.find((p) => p.id === d.id)?.branch !== item.branch,
            ) && <small>нет</small>}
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
              drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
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
            <div
              className={styles.canvas}
              style={{ width: `${zoom * 100}%`, '--map-zoom': zoom } as CSSProperties}
            >
              <svg
                viewBox={`0 0 ${plan.width} ${plan.height}`}
                className={styles.diagram}
                aria-label="Связи и ранги развития"
                role="group"
                data-tree-layout="radial-geometric"
              >
                {plan.radii.map((radius, n) => (
                  <g key={n} className={styles.radialGuide}>
                    <polygon
                      points={Array.from(
                        { length: plan.axes },
                        (_, i) =>
                          `${plan.center + Math.cos(-Math.PI / 2 + (i * Math.PI * 2) / plan.axes) * radius},${plan.center + Math.sin(-Math.PI / 2 + (i * Math.PI * 2) / plan.axes) * radius}`,
                      ).join(' ')}
                    />
                    <circle cx={plan.center} cy={plan.center} r={radius} />
                  </g>
                ))}
                <g className={styles.atlasCore} aria-hidden="true">
                  <circle cx={plan.center} cy={plan.center} r="126" />
                  <circle cx={plan.center} cy={plan.center} r="106" />
                  <path d={`M${plan.center} ${plan.center - 68}l58 34v68l-58 34-58-34v-68z`} />
                  <text x={plan.center} y={plan.center + 6}>
                    {coreLabel}
                  </text>
                </g>
                {plan.branches
                  .filter((b) => filter === 'all' || filter === b.id)
                  .map((branch) => (
                    <g
                      key={branch.id}
                      data-tree-branch={branch.id}
                      style={{ '--branch': DEVELOPMENT_BRANCHES[branch.id].color } as CSSProperties}
                    >
                      <path
                        d={`M${plan.center + Math.cos(branch.angle) * 140} ${plan.center + Math.sin(branch.angle) * 140} L${branch.x} ${branch.y}`}
                        className={styles.radialSpoke}
                      />
                      <text
                        x={branch.x}
                        y={branch.y}
                        textAnchor="middle"
                        className={styles.radialBranch}
                      >
                        {DEVELOPMENT_BRANCHES[branch.id].name}
                      </text>
                    </g>
                  ))}
                {visibleItems.flatMap((i) =>
                  (i.prerequisites ?? []).map((dep) => {
                    const parent = items.find((p) => p.id === dep.id),
                      from = layout[dep.id],
                      to = layout[i.id];
                    if (!parent || !from || parent.branch !== i.branch) return null;
                    return (
                      <path
                        key={`${dep.id}-${i.id}`}
                        d={developmentRoute(
                          from,
                          to,
                          items.filter((n) => n.branch === i.branch).map((n) => layout[n.id]),
                        )}
                        className={styles.dependency}
                        data-active={item.id === i.id}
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
                {visibleItems.map((i) => {
                  const cluster = layout[i.id],
                    active = i.id === item.id;
                  return (
                    <g
                      key={i.id}
                      data-tree-path={i.id}
                      data-keystone={!!i.keystone}
                      data-match={matches(i)}
                      className={active ? styles.selectedPath : undefined}
                      style={{ '--branch': DEVELOPMENT_BRANCHES[i.branch].color } as CSSProperties}
                    >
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
                          r="79"
                          className={styles.clusterOrbit}
                        />
                        <circle
                          cx={cluster.x}
                          cy={cluster.y}
                          r={i.keystone ? 49 : 40}
                          className={styles.atlasNode}
                        />
                        {i.keystone && (
                          <circle
                            cx={cluster.x}
                            cy={cluster.y}
                            r="55"
                            className={styles.keystoneRing}
                          />
                        )}
                        <foreignObject x={cluster.x - 25} y={cluster.y - 25} width="50" height="50">
                          <DevelopmentIcon kind={i.icon} size={50} decorative />
                        </foreignObject>
                        <text
                          x={cluster.x}
                          y={cluster.y + 108}
                          textAnchor="middle"
                          className={styles.radialLabel}
                        >
                          {i.label[0]}
                        </text>
                        {i.label[1] && (
                          <text
                            x={cluster.x}
                            y={cluster.y + 131}
                            textAnchor="middle"
                            className={styles.radialLabel}
                          >
                            {i.label[1]}
                          </text>
                        )}
                        <text x={cluster.x + 47} y={cluster.y - 46} className={styles.radialCount}>
                          {i.rank}/{i.max}
                          {(i.prerequisites ?? []).some(
                            (d) => items.find((p) => p.id === d.id)?.branch !== i.branch,
                          )
                            ? ' ↗'
                            : ''}
                        </text>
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
                          <circle cx={r.x} cy={r.y} r="11" className={styles.hitArea} />
                          {r.state === 'next' && i.available && (
                            <circle cx={r.x} cy={r.y} r="11" className={styles.nextHalo} />
                          )}
                          <circle cx={r.x} cy={r.y} r={i.keystone ? 10 : 8} />
                          <text x={r.x} y={r.y + 0.5}>
                            {r.state === 'learned' ? '✓' : i.keystone ? '◆' : r.rank}
                          </text>
                        </g>
                      ))}
                    </g>
                  );
                })}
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
            <small>
              От центра к краям — развитие · ↗ условия из других ветвей · выбор без покупки
            </small>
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
