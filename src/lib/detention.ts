/** Shared public catalogue rules. A PrisonColony faction is NOT a detention facility. */
export type DetentionPosition = { x: number; y: number; z: number };
export interface DetentionFacility {
  key: string;
  name: string;
  system: string;
  position: DetentionPosition | null;
  allegiance: string | null;
  source: string;
  observedAt: string | null;
  historical: boolean;
  /** System-level player report, not an identified/independently confirmed station. */
  reportedSystem?: boolean;
}
export interface DetentionCatalogue {
  facilities: DetentionFacility[];
  /** Historical entries always remain available if the station directory fails. */
  directory: "ready" | "unavailable" | "partial";
}
export function detentionKey(system: string, name: string) {
  return `${system.trim().replace(/\s+/g, " ").toLowerCase()}|${name.trim().replace(/\s+/g, " ").toLowerCase()}`;
}
export function detentionToken(raw: unknown): string {
  return typeof raw === "string"
    ? raw
        .trim()
        .replace(/^\$/, "")
        .replace(/;$/, "")
        .replace(/^(economy|government)_/i, "")
        .replace(/[\s_-]/g, "")
        .toLowerCase()
    : "";
}
export function detentionPosition(raw: unknown): DetentionPosition | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as DetentionPosition;
  return [p.x, p.y, p.z].every(
    (n) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) <= 100000,
  )
    ? { x: p.x, y: p.y, z: p.z }
    : null;
}
export function isDetentionStation(station: {
  station_type?: unknown;
  metadata?: Record<string, unknown> | null;
}): boolean {
  const type = detentionToken(station.station_type),
    meta = station.metadata ?? {};
  // Player carriers, settlements and ordinary prison-colony governments must not leak into this layer.
  if (
    type.includes("fleetcarrier") ||
    type.includes("squadroncarrier") ||
    type === "drakeclasscarrier"
  )
    return false;
  return (
    /detention(?:centre|center)|judicialfacility|prisonship/.test(type) ||
    detentionToken(meta.economy) === "prison" ||
    detentionToken(meta.government) === "prison"
  );
}
export function mergeDetentionFacilities(
  seed: DetentionFacility[],
  reports: DetentionFacility[],
): DetentionFacility[] {
  const merged = new Map(seed.map((p) => [p.key, { ...p }]));
  const systemKey = (system: string) => detentionKey(system, "");
  const systemPositions = new Map(
    seed
      .filter((p) => p.reportedSystem && p.position)
      .map((p) => [systemKey(p.system), p.position]),
  );
  for (const report of reports) {
    const previous = merged.get(report.key);
    if (
      previous?.observedAt &&
      (!report.observedAt || report.observedAt < previous.observedAt)
    )
      continue;
    merged.set(report.key, {
      ...report,
      position:
        report.position ??
        previous?.position ??
        systemPositions.get(systemKey(report.system)) ??
        null,
      allegiance: report.allegiance ?? previous?.allegiance ?? null,
      historical: previous?.historical ?? report.historical,
    });
  }
  // A named facility supersedes a system-only report. Multiple real prisons in one
  // system remain separate, and absent/failed directory reads preserve the report.
  const confirmedSystems = new Set(
    [...merged.values()]
      .filter((p) => !p.reportedSystem)
      .map((p) => systemKey(p.system)),
  );
  return [...merged.values()]
    .filter(
      (p) => !p.reportedSystem || !confirmedSystems.has(systemKey(p.system)),
    )
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, "en") ||
        a.system.localeCompare(b.system, "en"),
    );
}
export function filterDetentionFacilities(
  facilities: DetentionFacility[],
  query: string,
  era: "all" | "historical" | "additional" = "all",
) {
  const words = query.toLowerCase().trim().split(/\s+/).filter(Boolean);
  return facilities.filter(
    (p) =>
      (era === "all" ||
        (era === "historical" ? p.historical : !p.historical)) &&
      words.every((w) => `${p.name} ${p.system}`.toLowerCase().includes(w)),
  );
}
