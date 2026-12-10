import seed from "../data/detention-centres.json";
import systemReports from "../data/detention-system-reports.json";
import {
  detentionKey,
  detentionPosition,
  isDetentionStation,
  mergeDetentionFacilities,
  type DetentionCatalogue,
  type DetentionFacility,
} from "./detention";

export function historicalDetentionFacilities(): DetentionFacility[] {
  return seed.facilities.map((p) => ({
    ...p,
    key: detentionKey(p.system, p.name),
    source: "ED Wiki / EDSM",
    observedAt: null,
    historical: true,
  }));
}
/** Player-reported systems are kept distinct from confirmed named facilities. */
export function reportedDetentionSystems(): DetentionFacility[] {
  return systemReports.systems.map((p) => ({
    key: detentionKey(p.system, "@reported-system"),
    name: p.system,
    system: p.system,
    position: detentionPosition(p.position),
    allegiance: null,
    source: "player-report",
    observedAt: null,
    historical: false,
    reportedSystem: true,
  }));
}
/** Values are canonicalized at ingestion. Legacy spellings are included for older reports. */
export const DETENTION_DIRECTORY_FILTER = [
  "metadata->>economy.in.(prison,Prison,$economy_Prison;)",
  "metadata->>government.in.(prison,Prison,$government_Prison;)",
  "station_type.ilike.*detention*",
  "station_type.ilike.*judicial*",
  "station_type.eq.PrisonShip",
].join(",");

/** Read-only: no import, migration, writes or calls to third-party services during a map request. */
export async function loadDetentionCatalogue(
  client: any,
): Promise<DetentionCatalogue> {
  const reports: DetentionFacility[] = [];
  let directory: DetentionCatalogue["directory"] = "ready";
  try {
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await client
        .from("station_commerce")
        .select(
          "station_key,station_name,station_type,system_name,metadata,observed_at,source,system:commerce_systems(x,y,z)",
        )
        .or(DETENTION_DIRECTORY_FILTER)
        .order("station_key", { ascending: true })
        .range(offset, offset + 999);
      if (error || !Array.isArray(data))
        throw Error("Station directory unavailable");
      for (const row of data) {
        if (
          !isDetentionStation(row) ||
          typeof row.station_name !== "string" ||
          typeof row.system_name !== "string" ||
          !row.station_name.trim() ||
          !row.system_name.trim()
        )
          continue;
        const sys = Array.isArray(row.system) ? row.system[0] : row.system;
        reports.push({
          key: detentionKey(row.system_name, row.station_name),
          name: row.station_name,
          system: row.system_name,
          position: detentionPosition(sys),
          allegiance:
            typeof row.metadata?.allegiance === "string"
              ? row.metadata.allegiance
              : null,
          source: ["eddn", "spansh", "edsm", "colonial-helper"].includes(
            row.source,
          )
            ? row.source
            : "station-directory",
          observedAt:
            typeof row.observed_at === "string" &&
            Number.isFinite(Date.parse(row.observed_at))
              ? new Date(row.observed_at).toISOString()
              : null,
          historical: false,
        });
      }
      if (data.length < 1000) break;
      // Defensive ceiling is disclosed, never silently presented as a complete catalogue.
      if (offset >= 19000) {
        directory = "partial";
        break;
      }
    }
  } catch {
    directory = reports.length ? "partial" : "unavailable";
  }
  return {
    facilities: mergeDetentionFacilities(
      [...historicalDetentionFacilities(), ...reportedDetentionSystems()],
      reports,
    ),
    directory,
  };
}
