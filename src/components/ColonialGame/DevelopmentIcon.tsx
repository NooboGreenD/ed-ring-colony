import type { ReactNode } from 'react';
import type { DevelopmentIcon as IconKind } from '@/lib/colonialDevelopmentTree';

/** Purpose-built vector illustrations: readable at node and inspector sizes, no font glyphs. */
export default function DevelopmentIcon({
  kind,
  size = 48,
  decorative = false,
}: {
  kind: IconKind;
  size?: number;
  decorative?: boolean;
}) {
  const art: Record<IconKind, ReactNode> = {
    economy: (
      <>
        <path d="M8 31 19 20l9 5 12-15" stroke="#e5bd78" />
        <path d="M31 10h9v9" stroke="#e5bd78" />
        <ellipse cx="16" cy="34" rx="9" ry="4" />
        <path d="M7 34v5c0 5 18 5 18 0v-5M7 29v5M25 29v5" />
        <ellipse cx="16" cy="29" rx="9" ry="4" />
        <path d="M32 30v11m6-17v17" opacity=".6" />
      </>
    ),
    logistics: (
      <>
        <path d="m15 13 9-5 9 5v11l-9 5-9-5zM15 13l9 5 9-5M24 18v11" />
        <path d="M8 32h32M34 27l6 5-6 5M14 38H7m4-12H5" stroke="#e5bd78" />
        <circle cx="16" cy="39" r="3" />
        <circle cx="32" cy="39" r="3" />
      </>
    ),
    administration: (
      <>
        <path d="M12 6h24v36H12zM12 18h24M12 30h24" />
        <path d="M17 12h1m5 0h8M17 24h1m5 0h8M17 36h1m5 0h8" stroke="#e5bd78" />
        <path d="M7 15H4m3 9H4m3 9H4m34-18h4m-4 9h4m-4 9h4" opacity=".5" />
      </>
    ),
    expansion: (
      <>
        <circle cx="24" cy="24" r="8" />
        <path d="M24 4v10m0 20v10M4 24h10m20 0h10M10 10l7 7m14 14 7 7M10 38l7-7m14-14 7-7" />
        <circle cx="24" cy="4" r="2" stroke="#e5bd78" />
        <circle cx="44" cy="24" r="2" stroke="#e5bd78" />
        <circle cx="10" cy="38" r="2" stroke="#e5bd78" />
        <path d="m20 24 3 3 6-7" stroke="#e5bd78" />
      </>
    ),
    fleet: (
      <>
        <path d="m24 5 9 29-9-6-9 6zM24 12v12" />
        <path d="m8 23 5 17-5-3-5 3zm32 0 5 17-5-3-5 3z" opacity=".65" />
        <path d="M21 35v7m6-7v7" stroke="#e5bd78" />
      </>
    ),
    shipyard: (
      <>
        <path d="M6 7v31h36V7M6 13h8m20 0h8M6 30h7m22 0h7" />
        <path d="m24 10 8 21-8-4-8 4zM24 16v7" stroke="#e5bd78" />
        <path d="M13 43h22M18 38v5m12-5v5" />
      </>
    ),
    weapons: (
      <>
        <circle cx="24" cy="24" r="14" opacity=".6" />
        <path d="M24 4v9m0 22v9M4 24h9m22 0h9" />
        <path d="m18 29 12-12m-2-5 8 8M14 25l9 9" stroke="#e5bd78" />
        <path d="m12 36 5-5m16-18 5-5" stroke="#e5bd78" />
      </>
    ),
    armor: (
      <>
        <path d="m24 5 16 6v12c0 10-16 20-16 20S8 33 8 23V11z" />
        <path d="m24 12 10 4v7c0 6-10 13-10 13s-10-7-10-13v-7z" stroke="#e5bd78" />
        <path d="M24 12v24m-10-13h20" opacity=".6" />
      </>
    ),
    dyson: (
      <>
        <circle cx="24" cy="24" r="7" fill="#e5bd7833" stroke="#e5bd78" />
        <ellipse cx="24" cy="24" rx="20" ry="10" transform="rotate(-35 24 24)" />
        <ellipse cx="24" cy="24" rx="20" ry="10" transform="rotate(65 24 24)" />
        <path d="m24 3 2 4m17 17-4 2M24 45l-2-4M3 24l4-2" stroke="#e5bd78" />
      </>
    ),
    reserves: (
      <>
        <path d="M10 11h28v29H10zM17 11V6h14v5M10 19h28" />
        <path d="M24 23v12m-6-6h12" stroke="#e5bd78" />
        <path d="M15 15h18M15 44h18" opacity=".6" />
      </>
    ),
    engineering: (
      <>
        <path d="m8 31 16-9 16 9-16 10zM8 31v6l16 9 16-9v-6M24 41v5" />
        <path d="m16 17 5-5-1-7 7 4 2 6-6 6M17 17l-9 9" stroke="#e5bd78" />
        <path d="m33 9 7 7m-9-2 7-7" opacity=".6" />
      </>
    ),
    trade: (
      <>
        <circle cx="24" cy="24" r="10" />
        <path d="M20 20h8m-8 8h8M24 17v14" stroke="#e5bd78" />
        <path d="M7 22A17 17 0 0 1 36 12l4 4M41 26A17 17 0 0 1 12 36l-4-4M40 8v8h-8M8 40v-8h8" />
      </>
    ),
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={decorative || undefined}
      role={decorative ? undefined : 'img'}
      aria-label={
        decorative
          ? undefined
          : `Иллюстрация: ${{ economy: 'финансы и торговля', logistics: 'грузовой маршрут', administration: 'серверный комплекс', expansion: 'сеть новых систем', fleet: 'экспедиционная эскадра', shipyard: 'корабль в орбитальном доке', weapons: 'корабельное орудие и прицел', armor: 'композитный щит', dyson: 'сфера вокруг звезды', reserves: 'контейнер снабжения', engineering: 'инструменты и сплавы', trade: 'обмен и кредиты' }[kind]}`
      }
      data-development-icon={kind}
    >
      {art[kind]}
    </svg>
  );
}
