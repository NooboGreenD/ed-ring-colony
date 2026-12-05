/** Original station silhouettes for the fan-game HUD, not extracted game artwork. */
export default function StationEmblem({
  kind = 'coriolis',
}: {
  kind?: 'coriolis' | 'ocellus' | 'orbis';
}) {
  return (
    <svg viewBox="0 0 180 130" fill="none" aria-hidden="true">
      <ellipse
        cx="90"
        cy="70"
        rx="79"
        ry="43"
        stroke="currentColor"
        strokeOpacity=".18"
        strokeDasharray="2 5"
      />
      <path d="M7 70h20m126 0h20M90 9v15m0 87v13" stroke="currentColor" strokeOpacity=".35" />
      {kind === 'coriolis' ? (
        <g stroke="currentColor" strokeWidth="1.3" strokeLinejoin="round">
          <path d="m90 21 45 25v46l-45 25-45-25V46Z" fill="currentColor" fillOpacity=".035" />
          <path d="m90 21 24 29 21-4-13 24 13 22-21-3-24 28-24-28-21 3 13-22-13-24 21 4Z" />
          <path
            d="m66 50 48 39m0-39L66 89m-8-19h64M90 21v96M66 50l-8 20 8 19h48l8-19-8-20Z"
            strokeOpacity=".45"
          />
          <path d="m82 56 16 0 8 14-8 14H82l-8-14Z" fill="#10100d" />
          <path d="M82 67h16v6H82Z" fill="currentColor" />
          <path d="M85 64h10m-10 12h10" strokeWidth=".7" />
        </g>
      ) : kind === 'ocellus' ? (
        <g stroke="currentColor" strokeWidth="1.3">
          <ellipse cx="82" cy="69" rx="43" ry="37" fill="currentColor" fillOpacity=".035" />
          <ellipse cx="82" cy="69" rx="29" ry="37" strokeOpacity=".4" />
          <ellipse cx="82" cy="69" rx="43" ry="17" strokeOpacity=".4" />
          <path
            d="M39 69h86M82 32v74m-32-60 63 48m-63 0 63-48M125 61h21v16h-21m21-11h12v6h-12"
            strokeOpacity=".65"
          />
          <path d="M151 65h12v9h-12Z" fill="#10100d" />
          <path d="M154 69h6" strokeWidth="2" />
        </g>
      ) : (
        <g stroke="currentColor" strokeWidth="1.3">
          <ellipse cx="74" cy="70" rx="42" ry="45" fill="currentColor" fillOpacity=".035" />
          <ellipse cx="74" cy="70" rx="33" ry="36" />
          <ellipse cx="74" cy="70" rx="21" ry="45" strokeOpacity=".3" />
          <path
            d="m74 25 0 90m-42-45h84M44 38l60 64m-60 0 60-64M74 65h63v10H74m63-16h14v22h-14m14-17h13v12h-13"
            strokeOpacity=".6"
          />
          <path d="M154 67h10v6h-10Z" fill="currentColor" />
        </g>
      )}
      <path
        d="M17 18h13m-13 0v13m146-13h-13m13 0v13M17 115h13m-13 0v-13m146 13h-13m13 0v-13"
        stroke="currentColor"
        strokeOpacity=".3"
      />
    </svg>
  );
}
