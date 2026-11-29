'use client';
import { useId, useState } from 'react';
import { GALAXY, adjacent, type PublicSector } from '@/lib/colonialGalaxy';
import styles from './Galaxy.module.css';
export const FACTION_COLORS = ['#61d9e7', '#f29b50', '#bb79ed', '#7ac582', '#df657e', '#d6cb74', '#56717d'];
const hex = (x: number, y: number, size = 44) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `${x + size * Math.cos(a)},${y + size * Math.sin(a)}`;
  }).join(' ');
export default function GalaxyMap({
  sectors,
  selected,
  onSelect,
}: {
  sectors: PublicSector[];
  selected: number;
  onSelect: (id: number) => void;
}) {
  const id = useId().replaceAll(':', '');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [labels, setLabels] = useState(true);
  const [lanes, setLanes] = useState(true);
  const byId = new Map(sectors.map((s) => [s.id, s]));
  return (
    <div className={styles.galaxyMap}>
      <div className={styles.mapHeading}>
        <span>ОБЩАЯ ГАЛАКТИКА / 61 СИСТЕМА</span>
        <small>Нажмите систему для управления</small>
      </div>
      <svg
        role="group"
        aria-label="Стратегическая карта галактики"
        viewBox={`${-430 / zoom + pan.x} ${-365 / zoom + pan.y} ${860 / zoom} ${730 / zoom}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <defs>
          <radialGradient id={`${id}core`}>
            <stop stopColor="#fff3bd" stopOpacity=".85" />
            <stop offset=".08" stopColor="#ffcc72" stopOpacity=".65" />
            <stop offset=".4" stopColor="#cf7d3c" stopOpacity=".12" />
            <stop offset="1" stopColor="#18284e" stopOpacity="0" />
          </radialGradient>
          <filter id={`${id}glow`}>
            <feGaussianBlur stdDeviation="2" />
          </filter>
          <pattern id={`${id}hex`} width="12" height="20.78" patternUnits="userSpaceOnUse">
            <path
              d="M0 6.93L6 3.46L12 6.93V13.86L6 17.32L0 13.86ZM6 0V3.46M6 17.32V20.78"
              fill="none"
              stroke="#a2d2da"
              strokeOpacity=".13"
              strokeWidth=".45"
            />
          </pattern>
        </defs>
        {Array.from({ length: 230 }, (_, i) => (
          <circle
            key={`star${i}`}
            cx={((i * 173 + 23) % 880) - 440}
            cy={((i * 79 + 47) % 740) - 370}
            r={i % 11 === 0 ? 1.1 : 0.5}
            fill={i % 3 === 0 ? '#8db5cf' : '#d6e6ec'}
            opacity={0.15 + (i % 5) * 0.1}
          />
        ))}
        <ellipse rx="370" ry="240" fill={`url(#${id}core)`} transform="rotate(-28)" />
        {lanes &&
          GALAXY.flatMap((s) =>
            GALAXY.filter((t) => t.id > s.id && adjacent(s.id, t.id)).map((t) => (
              <line
                key={`${s.id}-${t.id}`}
                x1={s.x}
                y1={s.y}
                x2={t.x}
                y2={t.y}
                stroke="#66899e"
                strokeOpacity=".2"
                strokeDasharray="2 5"
                strokeWidth=".7"
              />
            )),
          )}
        {GALAXY.map((s) => {
          const state = byId.get(s.id);
          const owned = state && state.relation !== 'neutral';
          const color = FACTION_COLORS[state?.color ?? 6];
          return (
            <g key={`tile${s.id}`}>
              {owned && <polygon points={hex(s.x, s.y, 46)} fill={color} opacity=".14" />}
              {owned && <polygon points={hex(s.x, s.y, 45)} fill={`url(#${id}hex)`} />}
              <polygon
                points={hex(s.x, s.y, 45)}
                fill="transparent"
                stroke={s.id === selected ? '#fff4d2' : owned ? color : '#718a9b'}
                strokeOpacity={s.id === selected ? 1 : owned ? 0.7 : 0.12}
                strokeWidth={s.id === selected ? 2 : 1}
              />
            </g>
          );
        })}
        {GALAXY.map((s) => {
          const state = byId.get(s.id);
          const color = FACTION_COLORS[state?.color ?? 6];
          return (
            <g
              key={s.id}
              role="button"
              tabIndex={0}
              aria-label={`${s.name}: ${state?.relation === 'own' ? 'ваша' : state?.relation === 'rival' ? 'чужая' : 'свободная'} система`}
              aria-pressed={selected === s.id}
              onClick={() => onSelect(s.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelect(s.id);
                }
              }}
              className={styles.starButton}
            >
              <title>
                {s.name} · {state?.name ?? 'Свободная система'} · {state?.garrison ?? 0} защита
              </title>
              <circle cx={s.x} cy={s.y} r="18" fill="transparent" />
              <circle
                cx={s.x}
                cy={s.y}
                r={s.richness + 5}
                fill={s.id === selected ? '#ffc36b' : color}
                filter={`url(#${id}glow)`}
                opacity=".7"
              />
              <circle
                cx={s.x}
                cy={s.y}
                r={s.richness + 1.5}
                fill={state?.relation === 'neutral' ? '#f8db9d' : color}
              />
              {state?.relation === 'own' && (
                <path d={`M${s.x - 5} ${s.y - 12}L${s.x} ${s.y - 20}L${s.x + 5} ${s.y - 12}Z`} fill={color} />
              )}
              {state?.relation === 'rival' && (
                <path
                  d={`M${s.x - 5} ${s.y - 19}H${s.x + 5}V${s.y - 12}L${s.x} ${s.y - 8}L${s.x - 5} ${s.y - 12}Z`}
                  stroke={color}
                  fill="none"
                />
              )}
              {labels && (
                <text
                  x={s.x}
                  y={s.y + 16}
                  textAnchor="middle"
                  fill={selected === s.id ? '#fff1ca' : '#9eb8c9'}
                  fontSize="7.5"
                >
                  {s.name}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className={styles.mapTools}>
        <button
          type="button"
          aria-label="Приблизить карту"
          onClick={() => setZoom((z) => Math.min(2.5, z + 0.25))}
        >
          +
        </button>
        <button
          type="button"
          aria-label="Отдалить карту"
          onClick={() => setZoom((z) => Math.max(0.75, z - 0.25))}
        >
          -
        </button>
        <button
          type="button"
          onClick={() => {
            setZoom(1);
            setPan({ x: 0, y: 0 });
          }}
        >
          Центр
        </button>
        <button type="button" onClick={() => setPan((p) => ({ ...p, x: p.x - 60 }))} aria-label="Карта влево">
          ←
        </button>
        <button
          type="button"
          onClick={() => setPan((p) => ({ ...p, x: p.x + 60 }))}
          aria-label="Карта вправо"
        >
          →
        </button>
        <button type="button" onClick={() => setPan((p) => ({ ...p, y: p.y - 60 }))} aria-label="Карта вверх">
          ↑
        </button>
        <button type="button" onClick={() => setPan((p) => ({ ...p, y: p.y + 60 }))} aria-label="Карта вниз">
          ↓
        </button>
        <button type="button" aria-pressed={labels} onClick={() => setLabels((v) => !v)}>
          Имена
        </button>
        <button type="button" aria-pressed={lanes} onClick={() => setLanes((v) => !v)}>
          Пути
        </button>
      </div>
      <div className={styles.mapLegend}>
        <span>
          <i style={{ background: FACTION_COLORS[0] }} />
          Ваши владения
        </span>
        <span>
          <i style={{ background: FACTION_COLORS[1] }} />
          Другие командиры
        </span>
        <span>
          <i style={{ background: '#8da6b4' }} />
          Свободные системы
        </span>
      </div>
    </div>
  );
}
