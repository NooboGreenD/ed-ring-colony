'use client';
import dynamic from 'next/dynamic';
import { memo, useEffect, useMemo, useState } from 'react';
import { GALAXY, GALAXY_SIZE, GALAXY_ROUTES, SPECIAL_POINTS, type PublicSector } from '@/lib/colonialGalaxy';
import type { MapCommand } from './GalaxyScene';
import { FACTION_COLORS } from './galaxyPalette';
import styles from './Galaxy.module.css';
export { FACTION_COLORS } from './galaxyPalette';
const Scene = dynamic(() => import('./GalaxyScene'), {
  ssr: false,
  loading: () => <div className={styles.sceneStatus}>Загрузка 3D-карты…</div>,
});
function GalaxyMap({
  sectors,
  selected,
  onSelect,
}: {
  sectors: PublicSector[];
  selected: number;
  onSelect: (id: number) => void;
}) {
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [flat, setFlat] = useState(false);
  const [hover, setHover] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [labels, setLabels] = useState(true);
  const [lanes, setLanes] = useState(true);
  const [command, setCommand] = useState<MapCommand>({ kind: 'reset', sequence: 0 });
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  useEffect(() => {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2');
      setWebgl(!!gl);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch {
      setWebgl(false);
    }
  }, []);
  const results = useMemo(
    () =>
      GALAXY.filter((s) =>
        `${s.name} ${s.id + 1} ${s.gateway ? 'стартовый маяк' : ''} ${s.special ? 'бонус ' + SPECIAL_POINTS[s.special].name : ''}`
          .toLocaleLowerCase('ru')
          .includes(query.toLocaleLowerCase('ru').trim()),
      ),
    [query],
  );
  const move = (kind: MapCommand['kind']) => {
    setCommand((c) => ({ kind, sequence: c.sequence + 1 }));
    if (kind === 'reset') {
      setZoom(1);
      setPan({ x: 0, y: 0 });
    } else if (kind === 'in') setZoom((z) => Math.min(7, z * 1.3));
    else if (kind === 'out') setZoom((z) => Math.max(0.7, z / 1.3));
    else if (kind === 'focus') {
      setPan({ x: GALAXY[selected].x, y: GALAXY[selected].y });
      setZoom(4);
    } else
      setPan((p) => ({
        x: p.x + (kind === 'left' ? -130 : kind === 'right' ? 130 : 0),
        y: p.y + (kind === 'up' ? -130 : kind === 'down' ? 130 : 0),
      }));
  };
  const choose = (id: number) => {
    onSelect(id);
    setCommand((c) => ({ kind: 'focus', sequence: c.sequence + 1 }));
    setPan({ x: GALAXY[id].x, y: GALAXY[id].y });
    setZoom(4);
  };
  const fallback = flat || webgl === false;
  return (
    <div className={styles.mapFrame} role="group" aria-label="Стратегическая карта галактики">
      <div className={styles.mapHeader}>
        <div>
          <span className={styles.mapTitle}>Галактический рубеж</span>
          <small>
            {GALAXY_SIZE} систем · 4 рукава · {fallback ? 'резервная 2D-схема' : 'объёмная карта'} · мягкие
            зоны влияния
          </small>
        </div>
        <button
          type="button"
          disabled={webgl === null || webgl === false}
          aria-pressed={!fallback}
          onClick={() => setFlat((v) => !v)}
        >
          {fallback ? 'Включить 3D' : '2D-схема'}
        </button>
      </div>
      <div className={styles.galaxyMap}>
        {webgl === null ? (
          <div className={styles.sceneStatus}>Подготовка карты…</div>
        ) : !fallback ? (
          <Scene
            sectors={sectors}
            selected={selected}
            onSelect={onSelect}
            onHover={setHover}
            hover={hover}
            command={command}
            labels={labels}
            lanes={lanes}
            onFailure={() => {
              setWebgl(false);
              setHover(null);
            }}
          />
        ) : (
          <svg
            role="img"
            aria-label="Резервная схема галактики"
            viewBox={`${-2600 / zoom + pan.x} ${-2600 / zoom + pan.y} ${5200 / zoom} ${5200 / zoom}`}
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              {FACTION_COLORS.map((color, i) => (
                <radialGradient key={color} id={`galaxy-influence-${i}`}>
                  <stop stopColor={color} stopOpacity=".2" />
                  <stop offset=".5" stopColor={color} stopOpacity=".06" />
                  <stop offset="1" stopColor={color} stopOpacity="0" />
                </radialGradient>
              ))}
            </defs>
            {lanes &&
              GALAXY_ROUTES.map(([a, b]) => (
                <line
                  key={`${a}-${b}`}
                  x1={GALAXY[a].x}
                  y1={GALAXY[a].y}
                  x2={GALAXY[b].x}
                  y2={GALAXY[b].y}
                  stroke="#9ca3af"
                  strokeWidth="1.2"
                  opacity=".13"
                />
              ))}
            {GALAXY.map((s) => (
              <g key={s.id} onClick={() => onSelect(s.id)}>
                <title>
                  {s.name}
                  {s.gateway ? ' · стартовый маяк' : s.special ? ' · ' + SPECIAL_POINTS[s.special].name : ''}
                </title>
                {(s.gateway || s.special) && (
                  <circle
                    cx={s.x}
                    cy={s.y}
                    r="18"
                    fill="none"
                    stroke={s.gateway ? '#8da78e' : '#b9a1df'}
                    strokeWidth="4"
                  />
                )}
                {sectors[s.id]?.relation !== 'neutral' && (
                  <circle
                    cx={s.x}
                    cy={s.y}
                    r="65"
                    fill={`url(#galaxy-influence-${sectors[s.id]?.color ?? 6})`}
                  />
                )}
                <circle
                  cx={s.x}
                  cy={s.y}
                  r={selected === s.id ? 12 : 5}
                  fill={selected === s.id ? '#e67e22' : FACTION_COLORS[sectors[s.id]?.color ?? 6]}
                />
                {labels && selected === s.id && (
                  <text x={s.x + 18} y={s.y} fill="#eeeeee" fontSize="25">
                    {s.name}
                  </text>
                )}
              </g>
            ))}
          </svg>
        )}
        <div className={styles.mapCaption}>
          {webgl === false
            ? 'WebGL недоступен. Поиск и все команды работают в 2D.'
            : fallback
              ? 'Плоская схема · выберите систему через поиск или на карте.'
              : 'Вращение: перетаскивание · перенос: правая кнопка / два пальца · масштаб: колесо / щипок'}
        </div>
      </div>
      <div className={styles.mapControls}>
        <div className={styles.cameraTools}>
          {(
            [
              ['in', '+', 'Приблизить карту'],
              ['out', '−', 'Отдалить карту'],
              ['reset', 'Обзор', 'Обзор галактики'],
              ['focus', 'К системе', 'Показать выбранную систему'],
              ['left', '←', 'Карта влево'],
              ['right', '→', 'Карта вправо'],
              ['up', '↑', 'Карта вверх'],
              ['down', '↓', 'Карта вниз'],
            ] as const
          ).map(([kind, label, aria]) => (
            <button type="button" key={kind} aria-label={aria} onClick={() => move(kind)}>
              {label}
            </button>
          ))}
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
            <i style={{ background: FACTION_COLORS[6] }} />
            Свободные системы
          </span>
        </div>
        <p className={styles.mapLegend}>
          ⌂ Зелёные маяки — старт новых пилотов · ◆ Сиреневые точки — бонус владельцу · захваты только по
          линиям маршрутов
        </p>
        <details className={styles.catalog}>
          <summary>Навигатор систем · поиск и выбор с клавиатуры</summary>
          <label>
            Поиск системы
            <input
              type="search"
              aria-label="Поиск системы"
              placeholder="Название, номер, старт, бонус…"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
            />
          </label>
          <div className={styles.systemResults}>
            {results.slice(page * 20, page * 20 + 20).map((s) => (
              <button type="button" key={s.id} aria-pressed={selected === s.id} onClick={() => choose(s.id)}>
                {String(s.id + 1).padStart(3, '0')} · {s.name}
                {s.gateway ? ' · ⌂ Старт' : s.special ? ' · ◆ Бонус' : ''}
                <small>
                  {sectors[s.id]?.relation === 'own'
                    ? 'Ваша система'
                    : sectors[s.id]?.relation === 'rival'
                      ? 'Чужой форпост'
                      : 'Свободная система'}
                </small>
              </button>
            ))}
          </div>
          {!results.length && <p>Системы не найдены.</p>}
          <div className={styles.catalogPages}>
            <button type="button" disabled={!page} onClick={() => setPage((p) => p - 1)}>
              Назад
            </button>
            <span>
              {results.length ? `${page + 1} / ${Math.ceil(results.length / 20)}` : '0 / 0'} · найдено{' '}
              {results.length}
            </span>
            <button
              type="button"
              disabled={(page + 1) * 20 >= results.length}
              onClick={() => setPage((p) => p + 1)}
            >
              Далее
            </button>
          </div>
        </details>
      </div>
    </div>
  );
}
export default memo(GalaxyMap);
