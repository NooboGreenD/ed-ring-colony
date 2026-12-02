import type { SVGProps } from 'react';
import { CAPITAL_MARKER } from '@/lib/colonialCapitalMarkers';

/** A fixed crown distinguishes the capital from the player's custom territory crest. */
export default function CapitalIcon({ title, ...props }: { title: string } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 30 30"
      width={CAPITAL_MARKER.size}
      height={CAPITAL_MARKER.size}
      role="img"
      aria-label={title}
      {...props}
    >
      <title>{title}</title>
      <path d="M15 1 27 8v14l-12 7L3 22V8Z" fill="#101b2a" stroke={CAPITAL_MARKER.color} strokeWidth="1.3" />
      <path d="m7 11 4 3 4-6 4 6 4-3-2 10H9Z" fill={CAPITAL_MARKER.color} strokeLinejoin="round" />
      <path d="M10 23h10" stroke={CAPITAL_MARKER.color} strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}
