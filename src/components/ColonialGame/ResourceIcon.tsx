import { RESOURCE_NAMES, type Resource } from '@/lib/colonialGame';
const paths: Record<Resource, string> = {
  credits: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20ZM8 8h8M8 16h8M12 5v14',
  ore: 'm3 16 4-11 9-2 5 9-6 9-9-1Zm4-11 5 7 9 0M3 16l9-4 3 9',
  alloy: 'm2 16 5-9h11l4 9-5 4H7Zm0 0h20M7 7l4 9m7-9-3 9',
  parts: 'm9 3-1 4-4 1 1 4-2 3 3 3 4-1 2 4 4-2 1-4 4-1-1-4-4-1-2-4Zm3 6a4 4 0 1 0 0 8 4 4 0 0 0 0-8',
  supplies: 'M4 6h16v15H4ZM8 6V2h8v4M4 11h16M12 14v5m-3-2h6',
  data: 'M8 3h8m-6 0v7L4 21h16l-6-11V3M7 16h10',
};
export default function ResourceIcon({
  kind,
  size = 20,
  decorative = false,
}: {
  kind: Resource;
  size?: number;
  decorative?: boolean;
}) {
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
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative || undefined}
      aria-label={decorative ? undefined : RESOURCE_NAMES[kind]}
      data-resource-icon={kind}
    >
      <path d={paths[kind]} />
    </svg>
  );
}
