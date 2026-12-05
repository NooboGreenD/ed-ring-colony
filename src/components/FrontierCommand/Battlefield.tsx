"use client";
import { useEffect, useRef, useState } from "react";
import {
  WIDTH,
  HEIGHT,
  CELL,
  sectors,
  unitSpecs,
  buildingSpecs,
  deposits,
  rocks,
  layerOf,
  maxHp,
  owned,
  orbitClear,
} from "@/lib/frontier-command/engine";
import type {
  Campaign,
  Point,
  UnitKind,
  BuildingKind,
  Unit,
  Building,
} from "@/lib/frontier-command/engine";
import s from "./FrontierCommand.module.css";
export function Ship({ kind }: { kind: UnitKind }) {
  if (kind === "rover")
    return (
      <>
        <path d="M-14-9h28v18h-28Z" fill="var(--hull)" />
        <path d="M-10-13h20v26h-20Z" fill="var(--hull-light)" />
        <path d="M0 0h22" strokeWidth="4" />
        <circle r="5" fill="var(--core)" />
      </>
    );
  if (kind === "tank")
    return (
      <>
        <path d="M-20-13h39v26h-39Z" fill="var(--hull)" />
        <path d="M-15-10h27v20h-27Z" fill="var(--hull-light)" />
        <path d="M-17-16h33m-33 32h33" strokeWidth="5" />
        <path d="m-5-8 15 2v12L-5 8Z" fill="var(--core)" />
        <path d="M7 0h25" strokeWidth="5" />
      </>
    );
  if (kind === "frigate")
    return (
      <>
        <path
          d="m31 0-17-9-10-19-13 7-17-2 5 15-8 8 8 8-5 15 17-2 13 7 10-19Z"
          fill="var(--hull)"
        />
        <path d="m28 0-38-12 9 12-9 12Z" fill="var(--hull-light)" />
        <path d="M-9-21v42M-24-15l10 1m-10 29 10-1" strokeWidth="2" />
        <path d="m8 0-12-4v8Z" fill="var(--core)" />
        <path
          d="M-23-7h-12m12 14h-12"
          stroke="#86edff"
          strokeWidth="5"
          className={s.exhaust}
        />
      </>
    );
  if (kind === "scout")
    return (
      <>
        <path d="m25 0-39-13 6 13-6 13Z" fill="var(--hull)" />
        <path d="m19 0-23-5 5 5-5 5Z" fill="var(--hull-light)" />
        <path
          d="M-9 0h-20"
          stroke="#86edff"
          strokeWidth="3"
          className={s.exhaust}
        />
      </>
    );
  return (
    <>
      <path d="m26 0-41-21 6 16-8 5 8 5-6 16Z" fill="var(--hull)" />
      <path d="m20 0-25-10 7 10-7 10Z" fill="var(--hull-light)" />
      <path d="m9 0-10-3v6Z" fill="var(--core)" />
      <path
        d="M-13-5h-13m13 10h-13"
        stroke="#86edff"
        strokeWidth="3"
        className={s.exhaust}
      />
    </>
  );
}
function Structure({ b }: { b: Building }) {
  const colors =
    b.side === "player"
      ? ["#56747d", "#30464e", "#192c34"]
      : ["#90624f", "#503a35", "#2b2526"];
  return (
    <g opacity={0.35 + b.progress * 0.65}>
      <ellipse cy="15" rx="38" ry="15" fill="#0007" />
      <path d="m-29-13 30-16 29 16-30 17Z" fill={colors[0]} />
      <path d="M-29-13 1 4v29l-30-17Z" fill={colors[1]} />
      <path d="M1 4 30-13v29L1 33Z" fill={colors[2]} />
      <path
        d="m-29-13 30-16 29 16-30 17Zm30 17v29"
        fill="none"
        stroke="currentColor"
        strokeOpacity=".7"
      />
      {b.kind === "hq" ? (
        <>
          <path
            d="M-8-18V-43l10-5 12 7v25L2-8Z"
            fill={colors[1]}
            stroke="currentColor"
          />
          <path d="m-8-43 10 8 12-6M2-35v26" stroke="currentColor" />
          <path
            d="M-19 10v8m8-2v8m25-15v8m8-13v8"
            stroke="var(--core)"
            strokeWidth="3"
          />
        </>
      ) : b.kind === "turret" ? (
        <>
          <ellipse
            cy="-14"
            rx="18"
            ry="9"
            fill={colors[1]}
            stroke="currentColor"
          />
          <path d="M-3-18 25-32" stroke="currentColor" strokeWidth="6" />
          <path d="m-12-10 14 8 13-8v-12L1-28l-13 7Z" fill={colors[0]} />
        </>
      ) : b.kind === "reactor" ? (
        <>
          <ellipse
            cy="-20"
            rx="16"
            ry="9"
            fill="#172d30"
            stroke="currentColor"
          />
          <path
            d="M-16-20V-5c0 12 32 12 32 0v-15"
            fill={colors[1]}
            stroke="currentColor"
          />
          <ellipse cy="-21" rx="10" ry="5" fill="var(--core)" />
        </>
      ) : b.kind === "mine" ? (
        <>
          <path
            d="M-20-15v-19L0-45l20 11v20M0-45v34m-20-23 40 19m-40 0 40-19"
            stroke="currentColor"
            strokeWidth="3"
          />
          <path d="M0-42v55" stroke="var(--core)" strokeWidth="4" />
        </>
      ) : b.kind === "uplink" ? (
        <>
          <path
            d="M0-5v-32m-20-3q20 34 40 0"
            stroke="currentColor"
            strokeWidth="3"
          />
          <ellipse
            cy="-40"
            rx="23"
            ry="10"
            fill={colors[1]}
            stroke="currentColor"
          />
          <path d="m0-40 13-20" stroke="var(--core)" strokeWidth="2" />
        </>
      ) : (
        <>
          <path
            d="m-23-14 23-13 23 13v14L0 13-23 0Z"
            fill={colors[1]}
            stroke="currentColor"
          />
          <path d="M-7-5v17m14-21v18" stroke="var(--core)" strokeWidth="4" />
        </>
      )}
    </g>
  );
}
export default function Battlefield({
  state,
  selected,
  focusSystem,
  onSelect,
  onOrder,
  onSystem,
  onGroup,
  build,
  support,
}: {
  state: Campaign;
  selected: string[];
  focusSystem: string;
  onSelect: (u: Unit, multi: boolean) => void;
  onOrder: (p: Point, target?: string) => void;
  onSystem: (id: string) => void;
  onGroup: (ids: string[]) => void;
  build: BuildingKind | null;
  support: boolean;
}) {
  const svg = useRef<SVGSVGElement>(null),
    [drag, setDrag] = useState<{ from: Point; to: Point } | null>(null),
    [hover, setHover] = useState<Point | null>(null);
  const [zoom, setZoom] = useState(1),
    [camera, setCamera] = useState<Point>({ x: 480, y: 336 });
  useEffect(() => {
    setZoom(1);
    setCamera({ x: 480, y: 336 });
  }, [state.active, state.view]);
  const aim = (p: Point, z: number) => ({
    x: Math.max(WIDTH / z / 2, Math.min(WIDTH - WIDTH / z / 2, p.x)),
    y: Math.max(HEIGHT / z / 2, Math.min(HEIGHT - HEIGHT / z / 2, p.y)),
  });
  const magnify = (next: number) => {
    const z = Math.max(1, Math.min(3, next));
    const unit = state.units.find((u) => selected.includes(u.id));
    const center =
      zoom === 1
        ? (unit ??
          (state.view === "sector"
            ? sectors.find((v) => v.id === focusSystem)
            : undefined) ??
          camera)
        : camera;
    setCamera(aim(center, z));
    setZoom(z);
  };
  const point = (event: React.PointerEvent | React.MouseEvent): Point => {
    const p = svg.current!.createSVGPoint();
    p.x = event.clientX;
    p.y = event.clientY;
    const v = p.matrixTransform(svg.current!.getScreenCTM()!.inverse());
    return {
      x: Math.max(0, Math.min(WIDTH, v.x)),
      y: Math.max(0, Math.min(HEIGHT, v.y)),
    };
  };
  const sys = state.active,
    layer = state.view === "surface" ? "surface" : "orbit",
    units = state.units.filter(
      (u) =>
        u.system === sys &&
        layerOf(u) === layer &&
        !state.transit?.ids.includes(u.id),
    );
  return (
    <div className={s.viewWindow}>
      <div className={s.mapTools} aria-label="Камера проекции">
        <button
          aria-label="Отдалить карту"
          disabled={zoom === 1}
          onClick={() => magnify(zoom - 0.5)}
        >
          −
        </button>
        <button aria-label="Вся карта" onClick={() => magnify(1)}>
          {zoom.toFixed(1)}×
        </button>
        <button
          aria-label="Приблизить карту"
          disabled={zoom === 3}
          onClick={() => magnify(zoom + 0.5)}
        >
          +
        </button>
        {zoom > 1 && (
          <>
            <button
              aria-label="Сместить карту влево"
              onClick={() =>
                setCamera(aim({ x: camera.x - 100, y: camera.y }, zoom))
              }
            >
              ←
            </button>
            <button
              aria-label="Сместить карту вверх"
              onClick={() =>
                setCamera(aim({ x: camera.x, y: camera.y - 100 }, zoom))
              }
            >
              ↑
            </button>
            <button
              aria-label="Сместить карту вниз"
              onClick={() =>
                setCamera(aim({ x: camera.x, y: camera.y + 100 }, zoom))
              }
            >
              ↓
            </button>
            <button
              aria-label="Сместить карту вправо"
              onClick={() =>
                setCamera(aim({ x: camera.x + 100, y: camera.y }, zoom))
              }
            >
              →
            </button>
          </>
        )}
      </div>
      <svg
        ref={svg}
        className={`${s.battlefield} ${build || support ? s.placement : ""}`}
        viewBox={`${camera.x - WIDTH / zoom / 2} ${camera.y - HEIGHT / zoom / 2} ${WIDTH / zoom} ${HEIGHT / zoom}`}
        aria-label={
          state.view === "sector"
            ? "Карта звёздного сектора"
            : layer === "orbit"
              ? "Тактическая карта орбиты"
              : "Тактическая карта поверхности"
        }
        role="group"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget || state.view === "sector")
            return;
          const dirs: Record<string, Point> = {
            ArrowUp: { x: 0, y: -48 },
            ArrowDown: { x: 0, y: 48 },
            ArrowLeft: { x: -48, y: 0 },
            ArrowRight: { x: 48, y: 0 },
          };
          if (dirs[event.key]) {
            event.preventDefault();
            const p = hover ?? { x: 480, y: 336 };
            setHover({
              x: Math.max(24, Math.min(936, p.x + dirs[event.key].x)),
              y: Math.max(24, Math.min(648, p.y + dirs[event.key].y)),
            });
          } else if (event.key === "Enter") {
            event.preventDefault();
            onOrder(hover ?? { x: 480, y: 336 });
          }
        }}
        onContextMenu={(e) => {
          e.preventDefault();
          if (state.view !== "sector") onOrder(point(e));
        }}
        onPointerDown={(e) => {
          if (
            e.button !== 0 ||
            state.view === "sector" ||
            (e.target as Element).closest("[data-entity]")
          )
            return;
          const p = point(e);
          setDrag({ from: p, to: p });
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const p = point(e);
          setHover(p);
          if (drag) setDrag({ ...drag, to: p });
        }}
        onPointerUp={(e) => {
          if (!drag) return;
          const p = point(e);
          if (distance2(drag.from, p) > 18 && !build && !support) {
            onGroup(
              units
                .filter(
                  (u) =>
                    u.side === "player" &&
                    u.x >= Math.min(drag.from.x, p.x) &&
                    u.x <= Math.max(drag.from.x, p.x) &&
                    u.y >= Math.min(drag.from.y, p.y) &&
                    u.y <= Math.max(drag.from.y, p.y),
                )
                .map((u) => u.id),
            );
          } else onOrder(p);
          setDrag(null);
        }}
        onPointerCancel={() => setDrag(null)}
      >
        <defs>
          <radialGradient id="fc-nebula">
            <stop stopColor="#234958" stopOpacity=".38" />
            <stop offset="1" stopColor="#061018" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="fc-planet" cx=".3" cy=".2" r=".8">
            <stop stopColor="#b6c7c5" />
            <stop offset=".25" stopColor="#42677a" />
            <stop offset=".7" stopColor="#142c3a" />
            <stop offset="1" stopColor="#080f17" />
          </radialGradient>
          <radialGradient id="fc-sun">
            <stop stopColor="#fff3cc" />
            <stop offset=".15" stopColor="#e9c487" stopOpacity=".8" />
            <stop offset="1" stopColor="#d97b28" stopOpacity="0" />
          </radialGradient>
          <pattern
            id="fc-grid"
            width="48"
            height="48"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M48 0H0v48"
              stroke="#82bfd5"
              strokeOpacity=".065"
              fill="none"
            />
            <circle cx="0" cy="0" r="1" fill="#93c9d8" fillOpacity=".22" />
          </pattern>
          <pattern
            id="fc-terrain"
            width="96"
            height="96"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="m0 0 96 48L0 96m0-48 96 48M48 0v96"
              stroke="#a1a996"
              strokeOpacity=".055"
              fill="none"
            />
          </pattern>
        </defs>
        <rect
          width={WIDTH}
          height={HEIGHT}
          fill={state.view === "surface" ? "#1d2425" : "#060e16"}
        />
        {state.view !== "surface" && (
          <>
            <ellipse
              cx="470"
              cy="290"
              rx="600"
              ry="310"
              fill="url(#fc-nebula)"
              transform="rotate(-25 470 290)"
            />
            {Array.from({ length: 170 }, (_, i) => (
              <circle
                key={i}
                cx={(i * 137.51) % WIDTH}
                cy={(i * i * 13.79) % HEIGHT}
                r={i % 13 === 0 ? 1.6 : 0.65}
                fill={i % 3 ? "#bcd8e9" : "#ffe5b9"}
                opacity={0.12 + (i % 7) * 0.08}
              />
            ))}
          </>
        )}
        {state.view === "sector" ? (
          <>
            <ellipse
              cx="490"
              cy="320"
              rx="360"
              ry="205"
              fill="none"
              stroke="#ae8a5333"
              transform="rotate(-17 490 320)"
            />
            <ellipse
              cx="490"
              cy="320"
              rx="430"
              ry="245"
              fill="none"
              stroke="#80abc41a"
              transform="rotate(-17 490 320)"
            />
            <circle
              cx="490"
              cy="310"
              r="270"
              fill="url(#fc-sun)"
              opacity=".18"
            />
            {sectors.flatMap((a) =>
              a.links
                .filter((id) => a.id < id)
                .map((id) => {
                  const b = sectors.find((v) => v.id === id)!;
                  const visible =
                    state.revealed.includes(a.id) &&
                    state.revealed.includes(b.id);
                  return (
                    <g key={a.id + id}>
                      <path
                        d={`M${a.x} ${a.y}L${b.x} ${b.y}`}
                        stroke={visible ? "#ac9c7a" : "#465762"}
                        strokeOpacity={visible ? 0.3 : 0.14}
                        strokeDasharray={visible ? "4 7" : "2 10"}
                      />
                      {visible && (
                        <text
                          x={(a.x + b.x) / 2}
                          y={(a.y + b.y) / 2 - 8}
                          fill="#a59070"
                          fontSize="7"
                          textAnchor="middle"
                        >
                          ГИПЕРКОРИДОР
                        </text>
                      )}
                    </g>
                  );
                }),
            )}
            {sectors.map((v) => {
              const known = state.revealed.includes(v.id),
                player = owned(state, v.id),
                active = focusSystem === v.id;
              const fleet = state.units.filter(
                (u) =>
                  u.side === "player" &&
                  u.system === v.id &&
                  layerOf(u) === "orbit" &&
                  !state.transit?.ids.includes(u.id),
              );
              return (
                <g
                  key={v.id}
                  data-entity="system"
                  className={`${s.systemNode} ${active ? s.focusNode : ""}`}
                  transform={`translate(${v.x} ${v.y})`}
                  role="button"
                  tabIndex={0}
                  aria-label={`${v.name}: ${known ? (player ? "ваша система" : "разведана") : "не разведана"}`}
                  onClick={() => onSystem(v.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSystem(v.id);
                    }
                  }}
                >
                  <circle
                    r={active ? 46 : 34}
                    fill={player ? "#6bd7da08" : "#ed9b4308"}
                    stroke={player ? "#7bd2d8" : "#d69558"}
                    strokeOpacity={active ? 0.7 : 0.2}
                    strokeDasharray={active ? "3 5" : "0"}
                  />
                  <circle
                    r="25"
                    fill="url(#fc-sun)"
                    opacity={known ? 1 : 0.2}
                  />
                  <circle
                    r={v.tier === 4 ? 9 : 6}
                    fill={known ? (player ? "#9ee1dc" : "#ebba7c") : "#475b68"}
                  />
                  <path
                    d="M-51 0h13m76 0h13M0-51v13m0 76v13"
                    stroke={active ? "#f2bb79" : "#829da4"}
                    strokeOpacity={active ? 0.8 : 0.18}
                  />
                  <text
                    y="65"
                    textAnchor="middle"
                    fill={known ? "#dbc5a7" : "#607787"}
                    fontSize="14"
                    letterSpacing="1"
                  >
                    {known ? v.name : "НЕИЗВЕСТНО"}
                  </text>
                  <text
                    y="83"
                    textAnchor="middle"
                    fill={player ? "#81c6c9" : "#a07e5b"}
                    fontSize="7"
                    letterSpacing="1"
                  >
                    {player
                      ? "КОНТРОЛЬ ЭКСПЕДИЦИИ"
                      : known
                        ? "ОПАСНЫЙ СЕКТОР"
                        : "НЕТ ТЕЛЕМЕТРИИ"}
                  </text>
                  {fleet.length > 0 && (
                    <g transform="translate(-17 -46)">
                      <path d="m0 0 8-5-2 5 2 5Z" fill="#8ee0dd" />
                      <text x="15" y="3" fontSize="9" fill="#8ee0dd">
                        {fleet.length}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
            {state.transit &&
              (() => {
                const a = sectors.find((v) => v.id === state.transit!.from)!,
                  b = sectors.find((v) => v.id === state.transit!.to)!,
                  t = 1 - state.transit.remaining / state.transit.total;
                return (
                  <g>
                    <path
                      d={`M${a.x} ${a.y}L${b.x} ${b.y}`}
                      stroke="#94e1e4"
                      strokeWidth="2"
                      strokeDasharray="7 6"
                    />
                    <circle
                      cx={a.x + (b.x - a.x) * t}
                      cy={a.y + (b.y - a.y) * t}
                      r="7"
                      fill="#b4f2ef"
                    />
                    <text
                      x="480"
                      y="625"
                      textAnchor="middle"
                      fill="#9ce2df"
                      fontSize="12"
                    >
                      ГИПЕРПЕРЕХОД · {Math.ceil(state.transit.remaining)} СЕК
                    </text>
                  </g>
                );
              })()}
            <text x="25" y="35" fill="#94a7b8" fontSize="9" letterSpacing="2">
              ДАЛЬНИЙ РУБЕЖ / СЕКТОР 17–А
            </text>
            <text x="25" y="650" fill="#6c8091" fontSize="8">
              РАЗВЕДАНО {state.revealed.length} / 7 · КОНТРОЛЬ{" "}
              {Object.keys(state.owners).length} / 7
            </text>
          </>
        ) : (
          <>
            {layer === "orbit" ? (
              <>
                <circle cx="-60" cy="770" r="360" fill="url(#fc-planet)" />
                <circle
                  cx="-60"
                  cy="770"
                  r="364"
                  stroke="#73b1cd44"
                  strokeWidth="4"
                />
                <ellipse
                  cx="825"
                  cy="86"
                  rx="115"
                  ry="42"
                  fill="none"
                  stroke="#64808a33"
                  strokeWidth="15"
                  transform="rotate(-28 825 86)"
                />
                <ellipse
                  cx="825"
                  cy="86"
                  rx="115"
                  ry="42"
                  fill="none"
                  stroke="#c5985a88"
                  strokeWidth="2"
                  transform="rotate(-28 825 86)"
                />
                <path d="m743 112 165-52" stroke="#899a9d44" strokeWidth="6" />
              </>
            ) : (
              <>
                <path
                  d="M0 0h960v180L700 90 500 180 230 80 0 220Z"
                  fill="#37403a66"
                />
                <path
                  d="M0 580 220 490 440 570 700 470 960 570v102H0Z"
                  fill="#4b49391d"
                />
                <path
                  d="M120 672V370l170-100h360L850 120"
                  stroke="#7b7c6955"
                  strokeWidth="18"
                  fill="none"
                />
                <path
                  d="M120 672V370l170-100h360L850 120"
                  stroke="#2c3230"
                  strokeWidth="11"
                  fill="none"
                />
                <rect width={WIDTH} height={HEIGHT} fill="url(#fc-terrain)" />
                {Array.from({ length: 28 }, (_, i) => (
                  <g
                    key={i}
                    opacity=".25"
                    transform={`translate(${(i * 113 + 47) % 960} ${(i * i * 53 + 61) % 672})`}
                  >
                    <ellipse
                      rx={9 + (i % 4) * 4}
                      ry={4 + (i % 4) * 2}
                      fill="#0a1519"
                    />
                    <path d="M-8-3q8-5 16 0" stroke="#8d8a6d" fill="none" />
                  </g>
                ))}
                {deposits(sys).map((p, i) => (
                  <g key={i} transform={`translate(${p.x} ${p.y})`}>
                    <ellipse
                      rx="48"
                      ry="27"
                      fill="#5bc2bd0b"
                      stroke="#77c9b23b"
                      strokeDasharray="3 5"
                    />
                    {[-13, 3, 19].map((x, j) => (
                      <path
                        key={x}
                        d={`m${x} 8-7-12 7-${12 + j * 5} 9 17-3 12Z`}
                        fill="#588b7e"
                        stroke="#9bd8b0"
                        strokeWidth=".8"
                      />
                    ))}
                    <text
                      y="40"
                      textAnchor="middle"
                      fontSize="7"
                      fill="#80b4a0"
                    >
                      ЗАЛЕЖЬ СПЛАВА
                    </text>
                  </g>
                ))}
              </>
            )}
            <rect width={WIDTH} height={HEIGHT} fill="url(#fc-grid)" />
            {rocks(sys, layer).map((p, i) => (
              <g key={i} transform={`translate(${p.x} ${p.y})`}>
                <ellipse cy="12" rx="31" ry="13" fill="#0004" />
                <path
                  d="m-20 8-7-15 14-15 25 4 17 23-13 13Z"
                  fill={layer === "orbit" ? "#33404a" : "#515348"}
                  stroke="#80908e44"
                />
                <path
                  d="m-13-22 9 15 16-11M-4-7l-16 15M-4-7l20 25"
                  fill="none"
                  stroke="#89958c33"
                />
              </g>
            ))}
            {units
              .filter((u) => selected.includes(u.id) && u.order)
              .map((u) => (
                <g key={u.id}>
                  <path
                    d={`M${u.x} ${u.y}L${u.order!.point.x} ${u.order!.point.y}`}
                    stroke="#8bddcd"
                    strokeOpacity=".4"
                    strokeDasharray="4 6"
                  />
                  <circle
                    cx={u.order!.point.x}
                    cy={u.order!.point.y}
                    r="12"
                    fill="none"
                    stroke="#8bddcd66"
                  />
                </g>
              ))}
            {layer === "surface" &&
              state.buildings
                .filter((b) => b.system === sys)
                .map((b) => (
                  <g
                    key={b.id}
                    data-entity="building"
                    role="button"
                    tabIndex={0}
                    aria-label={`${buildingSpecs[b.kind].name}, ${b.side === "player" ? "ваше здание" : "противник"}`}
                    transform={`translate(${b.x} ${b.y})`}
                    className={b.side === "player" ? s.ally : s.enemy}
                    onClick={() => b.side === "enemy" && onOrder(b, b.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && b.side === "enemy")
                        onOrder(b, b.id);
                    }}
                  >
                    <Structure b={b} />
                    <text
                      y="49"
                      textAnchor="middle"
                      fontSize="7"
                      fill="currentColor"
                    >
                      {b.kind === "hq" && b.side === "enemy"
                        ? "ШТАБ · ЗАХВАТ"
                        : buildingSpecs[b.kind].name.toUpperCase()}
                    </text>
                    <rect
                      x="-23"
                      y="-57"
                      width="46"
                      height="3"
                      fill="#111c20"
                    />
                    <rect
                      x="-23"
                      y="-57"
                      width={
                        46 *
                        (b.progress < 1
                          ? b.progress
                          : b.hp / buildingSpecs[b.kind].hp)
                      }
                      height="3"
                      fill="currentColor"
                    />
                    {b.kind === "hq" &&
                      b.side === "enemy" &&
                      (state.capture[sys] ?? 0) > 0 && (
                        <circle
                          r="48"
                          fill="none"
                          stroke="#9be3d0"
                          strokeWidth="3"
                          strokeDasharray={`${(state.capture[sys] ?? 0) * 302} 302`}
                          transform="rotate(-90)"
                        />
                      )}
                  </g>
                ))}
            {units
              .sort((a, b) => a.y - b.y)
              .map((u) => (
                <g
                  key={u.id}
                  data-entity="unit"
                  role="button"
                  tabIndex={0}
                  aria-label={`${unitSpecs[u.kind].name}, ${u.side === "player" ? "союзник" : "противник"}, корпус ${Math.ceil(u.hp)}`}
                  aria-pressed={selected.includes(u.id)}
                  className={`${s.unit} ${u.side === "player" ? s.ally : s.enemy} ${selected.includes(u.id) ? s.selectedUnit : ""}`}
                  style={{ transform: `translate(${u.x}px,${u.y}px)` }}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (u.side === "player") onSelect(u, e.shiftKey);
                    else onOrder(u, u.id);
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (u.side === "enemy") onOrder(u, u.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      e.stopPropagation();
                      if (u.side === "player") onSelect(u, e.shiftKey);
                      else onOrder(u, u.id);
                    }
                  }}
                >
                  <circle
                    r={u.kind === "frigate" ? 38 : 28}
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity={selected.includes(u.id) ? 0.8 : 0.12}
                    strokeDasharray={selected.includes(u.id) ? "0" : "2 6"}
                  />
                  <g
                    transform={`rotate(${(u.heading * 180) / Math.PI})`}
                    stroke="currentColor"
                    strokeWidth=".8"
                    strokeLinejoin="round"
                  >
                    <Ship kind={u.kind} />
                  </g>
                  <g
                    opacity={
                      selected.includes(u.id) || u.hp < maxHp(state, u)
                        ? 1
                        : 0.5
                    }
                  >
                    <rect x="-20" y="31" width="40" height="2" fill="#09202a" />
                    <rect
                      x="-20"
                      y="31"
                      width={(40 * u.hp) / maxHp(state, u)}
                      height="2"
                      fill="currentColor"
                    />
                    {unitSpecs[u.kind].shield > 0 && (
                      <rect
                        x="-20"
                        y="35"
                        width={(40 * u.shield) / unitSpecs[u.kind].shield}
                        height="1.5"
                        fill="#99c6f2"
                      />
                    )}
                  </g>
                </g>
              ))}
            {state.shots
              .filter((v) => v.system === sys && v.layer === layer)
              .map((v) => (
                <g key={v.id} className={s.shot}>
                  <path
                    d={`M${v.from.x} ${v.from.y}L${v.to.x} ${v.to.y}`}
                    stroke={v.side === "player" ? "#ffe0a4" : "#ff785b"}
                    strokeWidth="1.5"
                  />
                  <circle
                    cx={v.to.x}
                    cy={v.to.y}
                    r="5"
                    fill={v.side === "player" ? "#ffe0a4" : "#ff785b"}
                  />
                </g>
              ))}
            {hover && !build && !support && (
              <g pointerEvents="none" stroke="#e3be85" opacity=".7">
                <path
                  d={`M${hover.x - 9} ${hover.y}h18M${hover.x} ${hover.y - 9}v18`}
                />
              </g>
            )}
            {hover && build && (
              <rect
                x={Math.floor(hover.x / CELL) * CELL}
                y={Math.floor(hover.y / CELL) * CELL}
                width={CELL}
                height={CELL}
                fill="#f7aa3622"
                stroke="#ffc178"
                strokeDasharray="4 3"
              />
            )}
            {hover && support && (
              <circle
                cx={hover.x}
                cy={hover.y}
                r="130"
                fill="#ee92551a"
                stroke="#f6ac6a"
                strokeDasharray="4 5"
              />
            )}
            {drag &&
              distance2(drag.from, drag.to) > 18 &&
              !build &&
              !support && (
                <rect
                  x={Math.min(drag.from.x, drag.to.x)}
                  y={Math.min(drag.from.y, drag.to.y)}
                  width={Math.abs(drag.from.x - drag.to.x)}
                  height={Math.abs(drag.from.y - drag.to.y)}
                  fill="#89d9ce11"
                  stroke="#91dac8"
                />
              )}
            <text x="20" y="30" fontSize="8" fill="#afc0c5" letterSpacing="2">
              {layer === "orbit"
                ? "ОРБИТАЛЬНАЯ ТЕЛЕМЕТРИЯ"
                : "ПОВЕРХНОСТЬ / НАЗЕМНАЯ ОПЕРАЦИЯ"}{" "}
              · {sectors.find((v) => v.id === sys)!.call}
            </text>
            <text x="20" y="652" fontSize="8" fill="#86a4ae">
              {layer === "orbit"
                ? orbitClear(state, sys)
                  ? "ОРБИТА БЕЗОПАСНА"
                  : "ОБНАРУЖЕНЫ ВРАЖЕСКИЕ СИГНАТУРЫ"
                : "ЗАХВАТ ШТАБА: УСТРАНИТЕ ЗАЩИТУ И ПОДВЕДИТЕ ОТРЯД НА 160 М"}
            </text>
          </>
        )}
      </svg>
    </div>
  );
}
function distance2(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
