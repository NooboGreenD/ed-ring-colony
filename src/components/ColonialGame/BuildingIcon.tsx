import { BUILDINGS, type Building } from '@/lib/colonialGame';
const paths: Record<Building, string> = {
  solar: 'M3 8h18v10H3z M9 8v10m6-10v10M3 13h18M12 3v2m0 16v2',
  mine: 'm3 9 5-5 5 5-2 2-2-2-5 11-2-1L7 8 5 10z M14 16l3-4 5 8H11z',
  refinery: 'M3 21V10l6 3V8l6 4V4h4v17z M6 17h2m3 0h2m3 0h2',
  factory: 'M3 18h18M6 18V8h12v10M9 8V4h6v4M3 4v10m18-10v10M9 12h6',
  farm: 'M3 20v-8a9 9 0 0 1 18 0v8z M12 20V9m0 6-4-3m4 1 4-4',
  lab: 'M9 3h6m-5 0v7L4 20h16l-6-10V3M7 15h10',
  port: 'M3 8h18v13H3z M8 8V4h8v4m-4 8V9m-3 4 3-4 3 4',
  relay: 'M12 21V11m-5 10h10M5 3a10 10 0 0 0 14 0M8 3a6 6 0 0 0 8 0M11 9h2',
  dataCenter: 'M4 3h16v18H4zM4 9h16M4 15h16M7 6h1m3 0h6M7 12h1m3 0h6M7 18h1m3 0h6',
  repairDock: 'M3 5v15h18V5M7 8h10v9H7z M12 9v7m-3-3h6',
};
export default function BuildingIcon({ kind, size = 32 }: { kind: Building; size?: number }) {
  return (
    <svg
      role="img"
      aria-label={`Значок: ${BUILDINGS[kind].name}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[kind]} />
    </svg>
  );
}
