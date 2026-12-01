export default function FleetMapGlyph({
  x,
  y,
  bearing,
  scale,
}: {
  x: number;
  y: number;
  bearing: number;
  scale: number;
}) {
  return (
    <g
      transform={`translate(${x} ${y}) rotate(${bearing}) scale(${scale})`}
      data-fleet-bearing={bearing.toFixed(2)}
    >
      <path
        d="M0 -17L5 -5L11 7L5 5L4 11L-4 11L-5 5L-11 7L-5 -5Z"
        fill="#a9dded"
        stroke="#d8f6ff"
        strokeWidth=".65"
      />
      <path d="M0 -10L2 -3L0 1L-2 -3Z" fill="#163c53" />
      <path d="M-3 12V19M3 12V19" stroke="#5ccaff" strokeWidth="2" />
      {[-1, 1].map((side) => (
        <g key={side} transform={`translate(${side * 13} 12) scale(.55)`}>
          <path d="M0 -13L5 -1L10 7L3 5L0 8L-3 5L-10 7L-5 -1Z" fill="#78b8d2" />
          <path d="M-3 8V15M3 8V15" stroke="#b0efff" strokeWidth="2" />
        </g>
      ))}
    </g>
  );
}
