/** Private pilot travel catalogue; public EDDN observations are never a personal visit. */
export interface VisitedSystem {
  key: string;
  name: string;
  x: number;
  y: number;
  z: number;
  lastVisitedAt: string;
}
export function visitFromJournal(
  value: unknown,
  now = Date.now(),
): VisitedSystem | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const e = value as Record<string, unknown>;
  if (!['FSDJump', 'Location', 'CarrierJump'].includes(String(e.event)))
    return null;
  if (typeof e.StarSystem !== 'string') return null;
  const name = e.StarSystem.trim().replace(/\s+/g, ' ');
  if (!name || name.length > 120 || /[\u0000-\u001f]/.test(name)) return null;
  const p = e.StarPos;
  if (
    !Array.isArray(p) ||
    p.length !== 3 ||
    !p.every(
      (n) =>
        typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 100000,
    )
  )
    return null;
  if (typeof e.timestamp !== 'string') return null;
  const at = Date.parse(e.timestamp);
  if (
    !Number.isFinite(at) ||
    at < Date.UTC(2014, 0, 1) ||
    at > now + 15 * 60000
  )
    return null;
  return {
    key: name.toLowerCase(),
    name,
    x: p[0],
    y: p[1],
    z: p[2],
    lastVisitedAt: new Date(at).toISOString(),
  };
}
