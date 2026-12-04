import type { MegaType } from '@/lib/colonialStateMegasCatalog';
export default function MegaIcon({ type, size = 24 }: { type: MegaType; size?: number }) {
  const paths: Record<MegaType, string> = {
    warehouse: 'M3 10L12 4l9 6v11H3V10zm4 11v-8h10v8M3 10h18M10 13v8',
    bank: 'M2 9l10-6 10 6H2zm3 3v7m5-7v7m5-7v7m5-7v7M2 22h20M3 19h18',
    exchange: 'M3 20h18M5 16l5-6 4 3 6-9m-5 0h5v5',
    tradeHub:
      'M12 8V3m0 13v5M8 12H3m13 0h5M8 8L5 5m11 3 3-3M8 16l-3 3m11-3 3 3M8 8h8v8H8z',
    tourism: 'M3 21h18M6 21V9h12v12M9 9V5h6v4m-6 4h1m4 0h1m-6 4h1m4 0h1M10 21v-3h4v3',
    research: 'M9 3h6m-5 0v7L3 21h18l-7-11V3M7 15h10m-7 3h1m3 0h1',
    admiralty: 'M12 2v14m-4-9h8M5 12H2c0 6 4 9 10 10 6-1 10-4 10-10h-3M8 18l4 4 4-4',
    foundry: 'M3 21V11l6 3V8l6 4V3h4l2 18H3zm3-3h2m3 0h2m3 0h2',
  };
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[type]} />
    </svg>
  );
}
