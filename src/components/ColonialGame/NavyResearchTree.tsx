'use client';
import { useState, useRef } from 'react';
import { NAVY_BRANCHES, NAVY_RESEARCH, navyBonuses } from '@/lib/colonialNavyResearch';
import { freshFleet } from '@/lib/colonialFleet';
import type { Empire, EmpireCommand } from '@/lib/colonialGalaxy';
import styles from './Navy.module.css';
export default function NavyResearchTree({
  profile,
  busy,
  send,
}: {
  profile: Empire;
  busy: boolean;
  send: (c: EmpireCommand) => void;
}) {
  const fleet = profile.fleet ?? freshFleet(),
    done = new Set(fleet.research ?? []);
  const [selected, setSelected] = useState('weapons-1'),
    [zoom, setZoom] = useState(1);
  const tree = useRef<HTMLDivElement>(null);
  const node = NAVY_RESEARCH.find((n) => n.id === selected)!,
    bonuses = navyBonuses(fleet);
  const ready = !done.has(node.id) && (!node.parent || done.has(node.parent));
  const affordable =
    profile.colony.stock.supplies >= node.cost.supplies && profile.colony.stock.credits >= node.cost.credits;
  const point = (branch: number, tier: number) => {
    const a = ((-90 + branch * (360 / Object.keys(NAVY_BRANCHES).length)) * Math.PI) / 180,
      r = 105 + tier * 50;
    return { x: 460 + Math.cos(a) * r, y: 460 + Math.sin(a) * r };
  };
  return (
    <section className={styles.console} aria-label="Доктрины адмиралтейства">
      <header className={styles.heading}>
        <div>
          <small>АДМИРАЛТЕЙСТВО / {NAVY_RESEARCH.length} ИССЛЕДОВАНИЙ</small>
          <h2>Доктрины флота</h2>
        </div>
        <b>
          {done.size} / {NAVY_RESEARCH.length}
        </b>
      </header>
      <div className={styles.stats}>
        <span>
          <small>Огневая мощь</small>
          <b>+{Math.round(bonuses.attack * 100)}%</b>
        </span>
        <span>
          <small>Снабжение</small>
          <b>−{Math.round(bonuses.supply * 100)}%</b>
        </span>
        <span>
          <small>Время перехода</small>
          <b>−{Math.round(bonuses.speed * 100)}%</b>
        </span>
      </div>
      <div className={styles.actions}>
        <button
          type="button"
          aria-label="Уменьшить схему флота"
          onClick={() => setZoom((z) => Math.max(0.5, z - 0.15))}
        >
          −
        </button>
        <button
          type="button"
          aria-label="Увеличить схему флота"
          onClick={() => setZoom((z) => Math.min(1.8, z + 0.15))}
        >
          +
        </button>
        <button
          type="button"
          onClick={() =>
            tree.current
              ?.querySelector(`[data-navy-research="${selected}"]`)
              ?.scrollIntoView({ block: 'nearest', inline: 'center' })
          }
        >
          К выбранному исследованию
        </button>
        <small className={styles.muted}>Масштаб {Math.round(zoom * 100)}% · схема прокручивается</small>
      </div>
      <div className={styles.branchGrid}>
        <div ref={tree} className={styles.tree}>
          <svg
            style={{ minWidth: 580 * zoom }}
            viewBox="0 0 920 920"
            role="group"
            aria-label="Радиальное дерево развития флота: семь веток"
          >
            {[170, 270, 370].map((r) => (
              <circle
                key={r}
                cx="460"
                cy="460"
                r={r}
                fill="none"
                stroke="#345063"
                strokeDasharray="2 10"
                opacity=".5"
              />
            ))}
            <circle cx="460" cy="460" r="65" fill="#162f40" stroke="#d8ab6d" />
            <text x="460" y="450" textAnchor="middle" fill="#eab874" fontSize="30">
              ⋀
            </text>
            <text x="460" y="480" textAnchor="middle" fill="#c4d5df" fontSize="13">
              АДМИРАЛТЕЙСТВО
            </text>
            {Object.entries(NAVY_BRANCHES).map(([branch, info], b) => (
              <g key={branch}>
                <path d={`M460 460L${point(b, 6).x} ${point(b, 6).y}`} stroke="#3f6074" />
                {NAVY_RESEARCH.filter((n) => n.branch === branch).map((n) => {
                  const p = point(b, n.tier),
                    active = done.has(n.id),
                    unlock = !n.parent || done.has(n.parent);
                  return (
                    <g
                      key={n.id}
                      data-navy-research={n.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${n.name}: ${active ? 'изучено' : unlock ? 'доступно' : 'заблокировано'}`}
                      aria-pressed={selected === n.id}
                      onClick={() => setSelected(n.id)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          setSelected(n.id);
                        }
                      }}
                    >
                      <title>
                        {n.name} · {n.effect}
                      </title>
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={selected === n.id ? 23 : 20}
                        fill={active ? '#365749' : unlock ? '#203d50' : '#111f2b'}
                        stroke={selected === n.id ? '#edb46b' : active ? '#8fc4a6' : '#53798e'}
                        strokeWidth="2"
                      />
                      <text
                        x={p.x}
                        y={p.y + 6}
                        textAnchor="middle"
                        fill={active ? '#a4d4b4' : '#bbd3df'}
                        fontSize="18"
                        pointerEvents="none"
                      >
                        {active ? '✓' : info.icon}
                      </text>
                    </g>
                  );
                })}
                <text
                  x={point(b, 7).x}
                  y={point(b, 7).y + 5}
                  textAnchor="middle"
                  fill="#9cb9c9"
                  fontSize="13"
                >
                  {info.name}
                </text>
              </g>
            ))}
          </svg>
        </div>
        <aside className={styles.inspector} aria-live="polite">
          <small>
            {NAVY_BRANCHES[node.branch].name} / СТУПЕНЬ {node.tier}
          </small>
          <h3>{node.name}</h3>
          <strong>{node.effect}</strong>
          <p>
            Снабжение: {node.cost.supplies.toLocaleString('ru')}
            <br />
            Кредиты: {node.cost.credits.toLocaleString('ru')}
          </p>
          <button
            type="button"
            disabled={busy || !ready || !affordable}
            onClick={() => send({ op: 'navyResearch', research: node.id })}
          >
            {done.has(node.id)
              ? 'Завершено'
              : !ready
                ? 'Нужна предыдущая ступень'
                : !affordable
                  ? 'Недостаточно ресурсов'
                  : 'Исследовать доктрину'}
          </button>
          <p className={styles.muted}>
            Разовое улучшение. Без очков науки. Списывается только после подтверждения сервером.
          </p>
        </aside>
      </div>
    </section>
  );
}
