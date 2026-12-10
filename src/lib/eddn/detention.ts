import { isDetentionStation } from "../detention.ts";
/** Only live-game station observations; no name-based inference or legacy galaxy mixing. */
export function eddnDetentionReport(
  envelope: any,
): Record<string, unknown> | null {
  if (
    typeof envelope?.$schemaRef !== "string" ||
    envelope.$schemaRef !== "https://eddn.edcd.io/schemas/journal/1" ||
    envelope.$schemaRef.includes("/test")
  )
    return null;
  const version = String(envelope.header?.gameversion ?? "");
  if (!/^(4\.|CAPI-Live)/i.test(version) || /legacy/i.test(version))
    return null;
  const event = envelope.message;
  if (
    !event ||
    !["Docked", "Location", "CarrierJump"].includes(event.event) ||
    !event.StationName ||
    !event.StarSystem
  )
    return null;
  if (event.event === "Location" && event.Docked !== true) return null;
  const metadata = {
    economy: event.StationEconomy,
    government: event.StationGovernment,
    allegiance: event.StationAllegiance,
  };
  if (!isDetentionStation({ station_type: event.StationType, metadata }))
    return null;
  const pos = event.StarPos;
  return {
    system_name: event.StarSystem,
    station_name: event.StationName,
    station_type: event.StationType,
    market_id: event.MarketID != null ? String(event.MarketID) : undefined,
    ...(Array.isArray(pos) && pos.length === 3
      ? { x: pos[0], y: pos[1], z: pos[2] }
      : {}),
    observed_at: event.timestamp,
    metadata,
    inventories: {},
  };
}
