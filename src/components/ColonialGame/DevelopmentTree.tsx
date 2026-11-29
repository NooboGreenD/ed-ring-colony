'use client';
import { useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  DEVELOPMENT_BRANCHES,
  developmentPoint,
  developmentRanks,
  TREE_SIZE,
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
  coreLabel?: string;
  subtitle: string;
  children: (item: DevelopmentItem, previewRank: number, select: (id: string) => void) => ReactNode;
}) {
  const [selected, setSelected] = useState(items[0].id),
    [preview, setPreview] = useState(0),
    [zoom, setZoom] = useState(1);
  const viewport = useRef<HTMLDivElement>(null);
  const inspector = useRef<HTMLDivElement>(null);
  const uid = useId();
  const item = items.find((i) => i.id === selected) ?? items[0];
  const choose = (id: string, rank = 0) => {
    setSelected(id);
    setPreview(rank);
    if (viewport.current && viewport.current.clientWidth < 500) {
      window.requestAnimationFrame(() => inspector.current?.scrollIntoView?.({ block: 'nearest' }));
    }
  };
  const branchIds = [...new Set(items.map((i) => i.branch))];
  const learned = items.reduce((n, i) => n + i.rank, 0),
    max = items.reduce((n, i) => n + i.max, 0);
  const resize = (value: number) => {
    setZoom(value);
    requestAnimationFrame(() => {
      const el = viewport.current;
      if (el) {
        el.scrollLeft = (el.scrollWidth - el.clientWidth) / 2;
        el.scrollTop = (el.scrollHeight - el.clientHeight) / 2;
      }
    });
  };
  return (
    <section className={styles.tree} aria-label={title}>
      <header className={styles.header}>
        <div>
          <small>ПРОТОКОЛ РАЗВИТИЯ / {String(items.length).padStart(2, '0')} НАПРАВЛЕНИЙ</small>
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
        {branchIds.map((b) => (
          <div key={b} style={{ '--branch': DEVELOPMENT_BRANCHES[b].color } as CSSProperties}>
            <i />
            <span>
              <b>{DEVELOPMENT_BRANCHES[b].name}</b>
              <small>{DEVELOPMENT_BRANCHES[b].text}</small>
            </span>
          </div>
        ))}
      </div>
      <div className={styles.workspace}>
        <div className={styles.mapPanel}>
          <div className={styles.toolbar}>
            <span>КАРТА СПЕЦИАЛИЗАЦИЙ</span>
            <div role="group" aria-label="Масштаб дерева">
              <button type="button" onClick={() => resize(1)} aria-pressed={zoom === 1}>
                Обзор
              </button>
              <button
                type="button"
                onClick={() => resize(Math.min(3, zoom + 0.5))}
                disabled={zoom >= 3}
                aria-label="Увеличить дерево"
              >
                +
              </button>
              <button
                type="button"
                onClick={() => resize(Math.max(1, zoom - 0.5))}
                disabled={zoom <= 1}
                aria-label="Уменьшить дерево"
              >
                −
              </button>
            </div>
          </div>
          <div
            ref={viewport}
            className={styles.viewport}
            tabIndex={0}
            role="region"
            aria-label="Радиальное дерево развития: прокрутка при увеличении"
          >
            <div className={styles.canvas} style={{ width: `${zoom * 100}%` }}>
              <svg
                viewBox={`0 0 ${TREE_SIZE} ${TREE_SIZE}`}
                className={styles.diagram}
                aria-label="Связи и ранги развития"
                role="group"
              >
                <defs>
                  <radialGradient id={`${uid}-halo`}>
                    <stop stopColor="#c3904930" />
                    <stop offset="1" stopColor="#c3904900" />
                  </radialGradient>
                </defs>
                <circle cx="560" cy="560" r="480" fill={`url(#${uid}-halo)`} />
                {[185, 293, 401, 430].map((r) => (
                  <circle key={r} cx="560" cy="560" r={r} className={styles.guide} />
                ))}
                {branchIds.map((branch) => {
                  const angles = items.filter((i) => i.branch === branch).map((i) => i.angle);
                  const first = Math.min(...angles),
                    last = Math.max(...angles),
                    middle = (first + last) / 2;
                  const root = developmentPoint(middle, 72),
                    junction = developmentPoint(middle, 124);
                  const start = developmentPoint(first, 124),
                    end = developmentPoint(last, 124);
                  return (
                    <path
                      key={branch}
                      d={`M${root.x},${root.y} L${junction.x},${junction.y}${angles.length > 1 ? ` M${start.x},${start.y} A124,124 0 0 1 ${end.x},${end.y}` : ''}`}
                      className={styles.rootLink}
                      style={{ '--branch': DEVELOPMENT_BRANCHES[branch].color } as CSSProperties}
                    />
                  );
                })}
                {item.prerequisites?.map((dep) => {
                  const parent = items.find((i) => i.id === dep.id);
                  if (!parent) return null;
                  const from = developmentRanks(parent.angle, parent.max, parent.rank)[dep.rank - 1];
                  if (!from) return null;
                  const to = developmentPoint(item.angle, 150),
                    met = parent.rank >= dep.rank;
                  return (
                    <path
                      key={dep.id}
                      d={`M${from.x},${from.y} Q560,560 ${to.x},${to.y}`}
                      className={styles.dependency}
                      data-met={met}
                      data-tree-dependency={`${dep.id}-${item.id}`}
                      aria-hidden="true"
                    />
                  );
                })}
                {items.map((i) => {
                  const color = DEVELOPMENT_BRANCHES[i.branch].color,
                    ranks = developmentRanks(i.angle, i.max, i.rank),
                    head = developmentPoint(i.angle, 150),
                    start = developmentPoint(i.angle, 124),
                    label = developmentPoint(i.angle, 490),
                    active = i.id === item.id;
                  const points = [head, ...ranks];
                  return (
                    <g
                      key={i.id}
                      data-tree-path={i.id}
                      style={{ '--branch': color } as CSSProperties}
                      className={active ? styles.selectedPath : undefined}
                    >
                      <path d={`M${start.x},${start.y} L${head.x},${head.y}`} className={styles.rootLink} />
                      {ranks.map((r, n) => {
                        const from = points[n];
                        return (
                          <path
                            key={r.rank}
                            d={`M${from.x},${from.y} L${r.x},${r.y}`}
                            className={styles.link}
                            data-state={r.state === 'next' && !i.available ? 'locked' : r.state}
                          />
                        );
                      })}
                      <g
                        role="button"
                        tabIndex={-1}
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
                        <title>{i.name}: выбрать направление</title>
                        <circle cx={head.x} cy={head.y} r="26" className={styles.iconDisc} />
                        <foreignObject x={head.x - 22} y={head.y - 22} width="44" height="44">
                          <DevelopmentIcon kind={i.icon} size={44} decorative />
                        </foreignObject>
                      </g>
                      {ranks.map((r) => (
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
                            {i.name}: ранг {r.rank}. Выбрать направление.
                          </title>
                          <circle cx={r.x} cy={r.y} r="14" className={styles.hitArea} />
                          {r.state === 'next' && (
                            <circle cx={r.x} cy={r.y} r="17" className={styles.nextHalo} />
                          )}
                          <circle cx={r.x} cy={r.y} r={i.max === 1 ? 14 : 10} />
                          <text x={r.x} y={r.y + 0.5}>
                            {r.state === 'learned' ? '✓' : r.rank}
                          </text>
                        </g>
                      ))}
                      <text
                        x={label.x}
                        y={
                          label.y -
                          (i.label.length > 1 ? 7 : 0) +
                          (Math.abs(Math.cos((i.angle * Math.PI) / 180)) > 0.8
                            ? Math.sin((i.angle * Math.PI) / 180) >= 0
                              ? 35
                              : -35
                            : 0)
                        }
                        className={styles.pathLabel}
                        textAnchor={label.x > 980 ? 'end' : label.x < 140 ? 'start' : 'middle'}
                      >
                        {i.label.map((line, n) => (
                          <tspan x={label.x} dy={n ? 19 : 0} key={line}>
                            {line}
                          </tspan>
                        ))}
                      </text>
                    </g>
                  );
                })}
                <g className={styles.core}>
                  <circle cx="560" cy="560" r="72" />
                  <circle cx="560" cy="560" r="64" />
                  <circle cx="560" cy="560" r="43" />
                  <ellipse cx="560" cy="560" rx="18" ry="43" />
                  <ellipse cx="560" cy="560" rx="43" ry="15" />
                  <path d="M517 560h86m-43-43v86" />
                  <text x="560" y="614">
                    {coreLabel}
                  </text>
                </g>
              </svg>
            </div>
          </div>
          <p className={styles.mapHint}>
            Увеличьте схему для выбора рангов или выберите направление в списке. На клавиатуре: Tab — ветвь, ←
            / → — ранг, Enter — описание.
          </p>
          <div className={styles.mapFooter}>
            <span>
              <i className={styles.learnedKey} /> Изучено
            </span>
            <span>
              <i className={styles.nextKey} /> Доступно
            </span>
            <span>
              <i /> Закрыто
            </span>
            <small>Выбор узла не списывает ресурсы</small>
          </div>
        </div>
        <div ref={inspector} className={styles.inspector} aria-live="polite">
          {children(item, preview, choose)}
        </div>
      </div>
      <nav className={styles.index} aria-label="Выбор направления развития">
        {items.map((i) => (
          <button
            key={i.id}
            type="button"
            onClick={() => choose(i.id)}
            aria-pressed={i.id === item.id}
            style={{ '--branch': DEVELOPMENT_BRANCHES[i.branch].color } as CSSProperties}
            data-development-select={i.id}
          >
            <DevelopmentIcon kind={i.icon} size={32} decorative />
            <span>
              <b>{i.name}</b>
              <small>
                {i.rank} / {i.max} ·{' '}
                {i.rank === i.max ? 'Завершено' : i.available ? 'Доступно улучшение' : 'Условия не выполнены'}
              </small>
            </span>
          </button>
        ))}
      </nav>
    </section>
  );
}
