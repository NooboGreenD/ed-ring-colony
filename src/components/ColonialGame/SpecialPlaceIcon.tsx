import { SPECIAL_MARKERS } from '@/lib/colonialGalaxySpecialMarkers';
import { SPECIAL_POINTS } from '@/lib/colonialGalaxyMap';

export default function SpecialPlaceIcon({
  type,
  size = 24,
}: {
  type: keyof typeof SPECIAL_POINTS;
  size?: number;
}) {
  const marker = SPECIAL_MARKERS[type];
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
      style={{ display: 'block', flexShrink: 0 }}
    >
      <circle cx="12" cy="12" r="11" fill="#141719" stroke={marker.color} strokeWidth="1.4" />
      <path
        d={marker.path}
        transform="translate(3 3) scale(.75)"
        fill="none"
        stroke={marker.color}
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
