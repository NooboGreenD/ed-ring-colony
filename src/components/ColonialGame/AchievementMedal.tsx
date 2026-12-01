'use client';
import { useId } from 'react';
import type { AchievementIcon } from '@/lib/colonialAchievements';
const glyphs: Record<AchievementIcon, string> = {
  exploration: 'M24 4 40 38 24 30 8 38Z M24 13v12 M5 10h9M9 6v8',
  battle: 'M8 6 40 38M40 6 8 38M4 32l12 12M32 44l12-12M8 6l9 3-6 6Zm32 0-9 3 6 6Z',
  colony: 'M8 37V21l16-10 16 10v16H8Zm10 0V25h12v12M24 4v7M17 8h14',
  builder: 'M6 40h36M10 40V17h12v23m4 0V7h12v33M14 23h4m-4 7h4M30 14h4m-4 7h4m-4 7h4',
  industry: 'M5 40V20l13 6V15l13 7V7h7l4 33H5ZM11 33h4m7 0h4m7 0h4',
  history: 'M9 5h30M9 43h30M14 5v10l20 18v10M34 5v10L14 33v10M17 13h14M17 36h14',
  satellite:
    'm19 17 12 12-9 9-12-12zM20 14l8-8 8 8-8 8M6 28l-5 5 8 8 5-5M31 27l7 7m-3-12 9 9M17 12l-7-7M6 15a11 11 0 0 1 11-11',
  trade: 'M5 15h26v22H5ZM11 15V9h14v6M31 22h8l5 7v8H31M10 37v5h5v-5m20 0v5h5v-5M9 4h22m-5-4 5 4-5 4',
  treasury: 'M7 16h34v25H7ZM4 16 24 5l20 11M14 21v14m10-14v14m10-14v14M4 41h40',
  supplies: 'M7 12h34v29H7ZM15 12V5h18v7M7 21h34M24 26v10m-5-5h10',
  science: 'M18 5h12m-9 0v15L9 41h30L27 20V5M15 30h18M8 6v10m-5-5h10m24 4h9m-4-4v9',
  skills: 'M20 18h8l5 6-5 6h-8l-5-6zM24 5v13m0 12v13M5 12l12 8m14 8 12 8M5 36l12-8m14-8 12-8M20 2h8m-8 44h8',
  frontier: 'M6 42V6m0 2h29l-6 8 6 8H6M17 42h20M24 8v16',
  conquest: 'm10 6 7 2 18 27-5 5L8 14zm28 0-7 2-18 27 5 5 22-26zM7 34l8 8m18 0 8-8',
  network:
    'M20 19h8v9h-8zM7 7h8v8H7Zm26 0h8v8h-8ZM7 33h8v8H7Zm26 0h8v8h-8ZM15 15l5 4m8 9 5 5M15 33l5-5m8-9 5-4',
  infrastructure: 'M6 40h36M10 40V20h11v20m5 0V11h12v29M9 12l13-7 17 1M12 27h5m-5 7h5m13-16h4m-4 8h4m-4 8h4',
  shield: 'm24 5 16 6v12c0 10-16 20-16 20S8 33 8 23V11zM16 18h16v13H16Zm8-5v23',
  fleet: 'm24 5 8 17-4 11h-8l-4-11zM10 21l5 11-3 10H8L4 32Zm28 0 6 11-4 10h-4l-3-10ZM24 33v10',
  commander:
    'M17 13a7 7 0 1 0 14 0 7 7 0 0 0-14 0ZM9 42V31l9-6 6 5 6-5 9 6v11M17 30v12m14-12v12M7 4h34M24 1v7',
  academy: 'm3 17 21-12 21 12-21 12zM11 22v12l13 9 13-9V22M44 18v20M20 34h8',
  expedition: 'M7 39 39 7l-7 28-8-8-9-8zM24 27l-6 14M7 39l9-9M9 6v10m-5-5h10m23 27h9m-4-4v9',
  dyson:
    'M8 24a16 16 0 1 0 32 0 16 16 0 0 0-32 0ZM24 8c-14 10-14 22 0 32m0-32c14 10 14 22 0 32M8 24h32M4 8l40 32M44 8 4 40',
};
export default function AchievementMedal({
  kind,
  rank,
  size = 96,
  decorative = false,
}: {
  kind: AchievementIcon;
  rank: number;
  size?: number;
  decorative?: boolean;
}) {
  const id = useId().replace(/:/g, ''),
    color = ['#73828c', '#c39a77', '#b7d2df', '#edc371'][rank] ?? '#73828c';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 96 100"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={
        decorative ? undefined : `Медаль: ${rank ? ['', 'бронза', 'серебро', 'золото'][rank] : 'не открыта'}`
      }
      data-achievement-medal={kind}
    >
      <defs>
        <linearGradient id={`${id}-metal`} x2=".8" y2="1">
          <stop stopColor={color} stopOpacity=".35" />
          <stop offset="1" stopColor={color} stopOpacity=".04" />
        </linearGradient>
      </defs>
      <path
        d="m24 63-5 31 16-8 10 10 7-30m-4 0 5 30 12-10 12 8-5-31"
        fill={rank ? `${color}22` : '#202a31'}
        stroke={color}
        strokeWidth="1.2"
      />
      <path
        d="m48 3 32 14 11 32-16 29-27 11-27-11L5 49l11-32z"
        fill={`url(#${id}-metal)`}
        stroke={color}
        strokeWidth={rank === 3 ? 2 : 1.2}
      />
      <path
        d="m48 10 27 12 9 27-13 24-23 9-23-9-13-24 9-27z"
        fill="#101a22"
        stroke={color}
        strokeOpacity=".5"
      />
      <circle cx="48" cy="45" r="29" fill="none" stroke={color} strokeOpacity=".16" strokeDasharray="2 4" />
      <path
        d={glyphs[kind]}
        transform="translate(24 20)"
        fill="none"
        stroke={color}
        strokeWidth="1.8"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d="m0-3 1 2 2 1-2 1-1 2-1-2-2-1 2-1z"
          transform={`translate(${38 + i * 10} 76)`}
          fill={rank > i ? color : '#33414c'}
        />
      ))}
    </svg>
  );
}
