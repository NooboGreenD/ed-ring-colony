import { DEFAULT_REFORM_GLYPH, REFORM_GLYPHS } from '@/lib/colonialReformVisuals';

export default function ReformIcon({ branch, size = 24 }: { branch: string; size?: number }) {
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
      <path d={REFORM_GLYPHS[branch] ?? DEFAULT_REFORM_GLYPH} />
    </svg>
  );
}
