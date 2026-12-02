import type { SVGProps } from 'react';
import type { RealmIdentity } from '@/lib/colonialPolitics';
/** Closed vector vocabulary: no uploads, external URLs, HTML or executable SVG. */
export default function RealmCrest({
  identity,
  ...props
}: { identity: RealmIdentity } & SVGProps<SVGSVGElement>) {
  const { color, crest: c } = identity,
    a = c.accent;
  const shape =
    c.shape === 'round'
      ? 'M50 4a46 46 0 1 1 0 92a46 46 0 1 1 0-92'
      : c.shape === 'hex'
        ? 'M50 3 91 26 91 74 50 97 9 74 9 26Z'
        : 'M9 7 91 7 87 55Q83 80 50 97Q17 80 13 55Z';
  return (
    <svg
      viewBox="0 0 100 104"
      width="64"
      height="68"
      role="img"
      aria-label={`Герб: ${identity.name}`}
      {...props}
    >
      <path d={shape} fill={color} stroke={a} strokeWidth="3" />
      {c.division === 'split' && <path d="M50 10V91Q77 77 82 53L85 10Z" fill={a} opacity=".42" />}
      {c.division === 'chevron' && (
        <path d="M17 61 50 28 83 61V75L50 43 17 75Z" fill={a} opacity=".55" />
      )}
      {c.division === 'cross' && (
        <path d="M44 10H56V42H84V55H56V91H44V55H16V42H44Z" fill={a} opacity=".55" />
      )}
      <g fill={a} stroke={color} strokeWidth="1.5" strokeLinejoin="round">
        {c.symbol === 'star' && (
          <path d="M50 21 57 40 78 41 62 54 67 75 50 63 33 75 38 54 22 41 43 40Z" />
        )}
        {c.symbol === 'sun' && (
          <>
            <circle cx="50" cy="49" r="17" />
            {Array.from({ length: 12 }, (_, i) => (
              <path key={i} d="M48 18H52V27H48Z" transform={`rotate(${i * 30} 50 49)`} />
            ))}
          </>
        )}
        {c.symbol === 'wings' && (
          <path d="M50 38 22 25 17 35 38 49 18 44 23 57 44 62 50 77 56 62 77 57 82 44 62 49 83 35 78 25Z" />
        )}
        {c.symbol === 'crown' && (
          <path d="M27 65 20 32 38 44 50 23 62 44 80 32 73 65ZM28 69H72V77H28Z" />
        )}
        {c.symbol === 'tower' && (
          <path d="M29 26H40V35H46V26H56V35H62V26H73V46H67V75H55V59H45V75H33V46H29Z" />
        )}
        {c.symbol === 'orbit' && (
          <>
            <circle cx="50" cy="50" r="12" />
            <ellipse
              cx="50"
              cy="50"
              rx="34"
              ry="13"
              fill="none"
              stroke={a}
              strokeWidth="5"
              transform="rotate(-35 50 50)"
            />
            <circle cx="73" cy="29" r="5" />
          </>
        )}
        {c.symbol === 'laurel' && (
          <>
            <path d="M47 76Q13 60 27 28Q19 53 34 62Q24 42 35 30Q31 50 40 59ZM53 76Q87 60 73 28Q81 53 66 62Q76 42 65 30Q69 50 60 59Z" />
            <path d="M50 31 57 45 72 48 61 59 63 74 50 67 37 74 39 59 28 48 43 45Z" />
          </>
        )}
        {c.symbol === 'diamond' && (
          <path d="M50 21 76 49 50 80 24 49ZM50 35 37 49 50 65 63 49Z" fillRule="evenodd" />
        )}
      </g>
    </svg>
  );
}
