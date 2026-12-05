'use client';

import {
  advanceSecurity,
  clearLine,
  danger,
  distance,
  hidden,
  marker,
  posKey,
  same,
} from '@/lib/quiet-step/engine';
import type { Dir, Mission, Pos, Run } from '@/lib/quiet-step/engine';

const angle: Record<Dir, number> = { up: 0, right: 90, down: 180, left: 270 };
const tile = 48;
const center = (p: Pos) => `${p.x * tile + 24},${p.y * tile + 24}`;
const labels: Record<string, string> = { E: 'Выход', K: 'Пропуск', V: 'Цель', T: 'Терминал камер' };
function ObjectIcon({ kind, off = false }: { kind: string; off?: boolean }) {
  if (kind === 'V')
    return (
      <g stroke="currentColor" strokeWidth="1.6" fill="none">
        <path d="m-7-12 12 0 5 5v15l-5 4H-7l-3-4V-7Z M-10-7h20M-10 8h20M-5-3h10v7H-5ZM-4-12v5m7-5v5M-4 8v4m7-4v4" />
      </g>
    );
  if (kind === 'K')
    return (
      <g stroke="currentColor" strokeWidth="2" fill="none">
        <path d="M-11-8H7l4 4v12h-22Z M-11-3h22M-6 2h4v3h-4M2 2h5m-5 3h5" />
      </g>
    );
  if (kind === 'T')
    return (
      <g stroke="currentColor" strokeWidth="1.6" fill="none">
        <rect x="-11" y="-9" width="22" height="15" rx="2" />
        <path d="M-5 11H5M0 6v5m-6-14 4 3-4 3M1 2h5" />
        {off && <path d="m-12-12 24 24" />}
      </g>
    );
  return (
    <g stroke="currentColor" strokeWidth="1.7" fill="none">
      <path d="M4-11H-9v22H4M-3 0h16M7-6l6 6-6 6" />
    </g>
  );
}

export default function Board({
  mission,
  run,
  aiming,
  projection,
  onTarget,
}: {
  mission: Mission;
  run: Run;
  aiming: boolean;
  projection: boolean;
  onTarget: (p: Pos) => void;
}) {
  const dangerNow = danger(mission, run);
  const future = advanceSecurity(mission, run);
  const dangerNext = danger(mission, future);
  const width = mission.grid[0].length * tile,
    height = mission.grid.length * tile;
  return (
    <svg
      viewBox={`-8 -8 ${width + 16} ${height + 16}`}
      role="group"
      aria-label={`План операции: ${mission.title}. Вы: столбец ${run.player.x + 1}, строка ${run.player.y + 1}`}
      style={{ display: 'block', width: '100%', height: 'auto', touchAction: 'manipulation' }}
    >
      <defs>
        <pattern id="quiet-floor" width="48" height="48" patternUnits="userSpaceOnUse">
          <rect width="48" height="48" fill="#11181b" />
          <path d="M48 0H0v48" fill="none" stroke="#c8763040" strokeWidth=".6" />
          <path d="M21 24h6m-3-3v6" stroke="#bc814b" strokeWidth=".45" opacity=".23" />
          <path d="M8 0v3M0 8h3" stroke="#f28b3f" strokeWidth=".7" opacity=".2" />
        </pattern>
        <linearGradient id="quiet-wall" x2="0" y2="1">
          <stop stopColor="#303434" />
          <stop offset="1" stopColor="#1a2226" />
        </linearGradient>
        <radialGradient id="quiet-vault">
          <stop stopColor="#ff9a32" stopOpacity=".2" />
          <stop offset="1" stopColor="#ff9a32" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect x="-8" y="-8" width={width + 16} height={height + 16} rx="0" fill="#080d10" />
      {mission.grid.flatMap((row, y) =>
        [...row].map((cell, x) => {
          const p = { x, y },
            k = posKey(p),
            wall = cell === '#';
          const targetable =
            aiming && !wall && distance(run.player, p) <= 4 && clearLine(mission, run.player, p);
          return (
            <g
              key={k}
              role={targetable ? 'button' : undefined}
              tabIndex={targetable ? 0 : undefined}
              aria-label={
                targetable ? `Бросить приманку: столбец ${x + 1}, строка ${y + 1}` : undefined
              }
              onClick={targetable ? () => onTarget(p) : undefined}
              onKeyDown={
                targetable
                  ? (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        e.stopPropagation();
                        onTarget(p);
                      }
                    }
                  : undefined
              }
              style={{ cursor: targetable ? 'crosshair' : 'default', outlineColor: '#8de5ef' }}
            >
              {wall ? (
                <>
                  <rect
                    x={x * tile + 1}
                    y={y * tile + 3}
                    width="46"
                    height="45"
                    rx="3"
                    fill="#040809"
                  />
                  <path
                    d={`M${x * tile + 5} ${y * tile + 1}h37l4 4v32l-4 5H${x * tile + 5}l-4-5V${y * tile + 5}Z`}
                    fill="url(#quiet-wall)"
                    stroke="#de8c45"
                    strokeOpacity=".3"
                    strokeWidth=".8"
                  />
                  <path
                    d={`M${x * tile + 8} ${y * tile + 7}h29m-29 28h29`}
                    fill="none"
                    stroke="#ffc892"
                    opacity=".13"
                  />
                  <path
                    d={`M${x * tile + 7} ${y * tile + 10}v5m34 12v5`}
                    stroke="#fb983f"
                    strokeWidth="1.2"
                    opacity=".35"
                  />
                </>
              ) : (
                <>
                  <rect x={x * tile} y={y * tile} width="48" height="48" fill="url(#quiet-floor)" />
                  {dangerNow.has(k) && (
                    <rect
                      x={x * tile + 1}
                      y={y * tile + 1}
                      width="46"
                      height="46"
                      fill="#f25732"
                      fillOpacity=".23"
                    />
                  )}
                  {projection && dangerNext.has(k) && (
                    <rect
                      x={x * tile + 4}
                      y={y * tile + 4}
                      width="40"
                      height="40"
                      rx="2"
                      stroke="#ffac52"
                      fill="none"
                      strokeOpacity=".48"
                      strokeDasharray="3 4"
                    />
                  )}
                  {hidden(run, p) && (
                    <>
                      <rect
                        x={x * tile + 1}
                        y={y * tile + 1}
                        width="46"
                        height="46"
                        fill="#a8d3db"
                        opacity=".18"
                      />
                      <circle
                        cx={x * tile + 24}
                        cy={y * tile + 24}
                        r="18"
                        fill="#b9d8de"
                        opacity=".1"
                      />
                    </>
                  )}
                  {targetable && (
                    <rect
                      x={x * tile + 3}
                      y={y * tile + 3}
                      width="42"
                      height="42"
                      rx="4"
                      fill="#69d4e5"
                      fillOpacity=".16"
                      stroke="#87e6f1"
                      strokeDasharray="3 3"
                    />
                  )}
                  {labels[cell] && !(cell === 'K' && run.key) && !(cell === 'V' && run.loot) && (
                    <g
                      transform={`translate(${center(p)})`}
                      color={
                        cell === 'E'
                          ? '#7ad9e5'
                          : cell === 'T'
                            ? run.camerasOff
                              ? '#697b88'
                              : '#ffad62'
                            : '#ffb13b'
                      }
                    >
                      <rect
                        x="-18"
                        y="-18"
                        width="36"
                        height="36"
                        rx="1"
                        fill="#100e0b"
                        stroke="currentColor"
                        strokeOpacity=".55"
                      />
                      <ObjectIcon kind={cell} off={run.camerasOff} />
                      <title>
                        {labels[cell]}: столбец {x + 1}, строка {y + 1}
                      </title>
                    </g>
                  )}
                </>
              )}
            </g>
          );
        }),
      )}
      <circle
        cx={marker(mission, 'V').x * tile + 24}
        cy={marker(mission, 'V').y * tile + 24}
        r="65"
        fill="url(#quiet-vault)"
        pointerEvents="none"
      />
      {projection &&
        mission.guards.map((g) => (
          <polyline
            key={g.id}
            points={[...g.route, g.route[0]].map(center).join(' ')}
            fill="none"
            stroke="#ec9c58"
            strokeOpacity=".22"
            strokeWidth="1.5"
            strokeDasharray="3 6"
            pointerEvents="none"
          />
        ))}
      {mission.cameras.map((c, i) => (
        <g
          key={i}
          transform={`translate(${center(c.pos)})`}
          opacity={run.camerasOff ? 0.3 : 1}
          pointerEvents="none"
        >
          <g transform={`rotate(${angle[run.cameraDirs[i]]})`}>
            <path
              d="M-8-5h16v10H-8zM-4-5v-5m8 5v-5M0-10v-4"
              fill="#17110c"
              stroke="#ff9764"
              strokeWidth="2"
            />
            <path d="m-5 10 5 6 5-6" fill="none" stroke="#ff9764" strokeWidth="2" />
          </g>
          <title>Камера {run.camerasOff ? 'отключена' : 'вращается по часовой стрелке'}</title>
        </g>
      ))}
      {projection &&
        future.guards.map(
          (g, i) =>
            !same(g.pos, run.guards[i].pos) && (
              <g key={g.id} transform={`translate(${center(g.pos)})`} pointerEvents="none">
                <circle r="16" fill="#ff8b2510" stroke="#ffae58" strokeDasharray="3 3" />
                <text y="5" textAnchor="middle" fontSize="12" fill="#ffc582">
                  +1
                </text>
              </g>
            ),
        )}
      {run.guards.map((g, i) => (
        <g key={g.id} transform={`translate(${center(g.pos)})`} pointerEvents="none">
          <circle
            r="17"
            fill="#17110d"
            stroke={g.investigating ? '#ffd057' : '#ef8669'}
            strokeWidth="1.5"
          />
          <g transform={`rotate(${angle[g.facing]})`}>
            <path d="m-5-21 5-6 5 6" fill={g.investigating ? '#ffd057' : '#ef8669'} />
            <path d="M-9 7q0-11 9-11T9 7v4H-9Z" fill="#a55437" />
            <path d="M-6-8q6-7 12 0v7H-6Z" fill="#edaf7c" />
            <path d="M-5-6H5v4H-5Z" fill="#201b17" />
          </g>
          <text x="19" y="-12" fill="#ffb98a" fontSize="9">
            {g.investigating ? '!' : `0${i + 1}`}
          </text>
          <title>
            Патруль {i + 1}: {g.investigating ? 'идёт на шум' : 'на маршруте'}
          </title>
        </g>
      ))}
      {run.noise && (
        <g transform={`translate(${center(run.noise.pos)})`} pointerEvents="none">
          <circle r="20" stroke="#ffb54d" strokeDasharray="3 4" fill="#f08e2215" />
          <path d="M-3-7v14m6-14v14m5-10v6m-16-6v6" stroke="#ffb54d" strokeWidth="2" />
        </g>
      )}
      <g transform={`translate(${center(run.player)})`} pointerEvents="none">
        <circle r="22" fill="#62d5e9" opacity=".1" />
        <circle r="15" fill="#092329" stroke="#8de5f0" strokeWidth="2" />
        <path d="M-9 10V3l5-4h8l5 4v7Z" fill="#3f8791" />
        <path d="M-6-7q6-7 12 0v7H-6Z" fill="#a9e6ec" />
        <path d="M-5-7H5v4H-5Z" fill="#0a313a" />
        <path d="M-4 4h8v5h-8Z" fill="#8de5f0" />
        <path
          d="M-19-8v-7h7m24 0h7v7M-19 8v7h7m24 0h7v-7"
          stroke="#8de5f0"
          strokeOpacity=".5"
          strokeWidth="1"
          fill="none"
        />
        {run.loot && (
          <path d="m9 4 6-4 6 4-6 8Z" fill="#ffb13b" stroke="#271e12" strokeWidth="1.5" />
        )}
        <title>Вы{run.loot ? ', цель у вас' : ''}</title>
      </g>
    </svg>
  );
}
