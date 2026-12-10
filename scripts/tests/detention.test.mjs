import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { bundleFile } from "./helpers/bundle.mjs";
import {
  detentionKey,
  detentionPosition,
  detentionToken,
  isDetentionStation,
  mergeDetentionFacilities,
  filterDetentionFacilities,
} from "../../src/lib/detention.ts";
import { eddnDetentionReport } from "../../src/lib/eddn/detention.ts";
const store = await import(
  await bundleFile({ entry: "src/lib/detentionStore.ts" })
);
const commerce = await import(
  await bundleFile({ entry: "src/lib/stationCommerce.ts" })
);
const subscriber = await import(
  await bundleFile({
    entry: "src/lib/eddn/subscriber.ts",
    external: ["zeromq"],
  })
);
const seed = store.historicalDetentionFacilities();
const report = {
  ...seed[0],
  key: detentionKey("Test System", "Test Prison"),
  name: "Test Prison",
  system: "Test System",
  historical: false,
  source: "eddn",
  observedAt: "2026-01-01T00:00:00.000Z",
};
const envelope = {
  $schemaRef: "https://eddn.edcd.io/schemas/journal/1",
  header: { gameversion: "4.0.0.0" },
  message: {
    event: "Location",
    Docked: true,
    timestamp: "2026-01-01T00:00:00Z",
    StarSystem: "Test System",
    StarPos: [1, 2, 3],
    StationName: "Test Prison",
    StationType: "MegaShip",
    StationEconomy: "$economy_Prison;",
    StationGovernment: "$government_Prison;",
    MarketID: 123,
  },
};

test("37 historical facilities have sourced finite coordinates, unique identities and all major regions", () => {
  assert.equal(seed.length, 37);
  assert.equal(new Set(seed.map((p) => p.key)).size, 37);
  assert.ok(seed.every((p) => detentionPosition(p.position) && p.historical));
  for (const name of [
    "Grim Pioneer",
    "Odin's Crag",
    "Detention Ship Alpha-7",
    "Pilgrim's Ruin",
  ]) {
    assert.ok(
      seed.some((p) => p.name === name),
      name,
    );
  }
  assert.deepEqual(seed.find((p) => p.name === "Grim Pioneer").position, {
    x: 27.84375,
    y: -22.4375,
    z: 25894.59375,
  });
});
test("classification uses prison economy/government, not prison-colony factions or player carrier names", () => {
  assert.equal(detentionToken("$government_Prison;"), "prison");
  assert.ok(
    isDetentionStation({
      station_type: "Mega ship",
      metadata: { economy: "Prison" },
    }),
  );
  assert.ok(
    isDetentionStation({ metadata: { government: "$government_Prison;" } }),
  );
  for (const station of [
    { station_type: "FleetCarrier", metadata: { economy: "Prison" } },
    { station_type: "SquadronCarrier", metadata: { government: "Prison" } },
    { metadata: { government: "Prison Colony" } },
    { station_type: "MegaShip", metadata: { economy: "Military" } },
  ])
    assert.equal(isDetentionStation(station), false);
  assert.equal(detentionPosition({ x: null, y: 0, z: 0 }), null);
  assert.equal(detentionPosition({ x: "1", y: 2, z: 3 }), null);
  assert.equal(detentionPosition({ x: Infinity, y: 0, z: 0 }), null);
});
test("merge deduplicates reports, retains historical classification/known coordinates and newest observation", () => {
  const replacement = {
    ...seed[0],
    position: null,
    historical: false,
    observedAt: "2026-02-01T00:00:00Z",
    source: "eddn",
  };
  const merged = mergeDetentionFacilities(seed, [
    replacement,
    { ...replacement, observedAt: "2026-01-01T00:00:00Z", source: "old" },
    report,
  ]);
  assert.equal(merged.length, 38);
  const old = merged.find((p) => p.key === replacement.key);
  assert.equal(old.source, "eddn");
  assert.equal(old.historical, true);
  assert.deepEqual(old.position, seed[0].position);
  assert.equal(
    filterDetentionFacilities(merged, "test prison", "additional").length,
    1,
  );
  assert.equal(filterDetentionFacilities(merged, "", "historical").length, 37);
});
test("live EDDN observations carry evidence; legacy/test/undocked events are rejected", () => {
  assert.equal(eddnDetentionReport(envelope).market_id, "123");
  assert.equal(subscriber.wantsEddnPayload(envelope), true);
  for (const item of [
    { ...envelope, header: { gameversion: "3.8" } },
    { ...envelope, header: {} },
    { ...envelope, $schemaRef: envelope.$schemaRef + "/test" },
    { ...envelope, message: { ...envelope.message, Docked: false } },
    {
      ...envelope,
      message: {
        ...envelope.message,
        StationEconomy: "Industrial",
        StationGovernment: "PrisonColony",
      },
    },
  ]) {
    assert.equal(eddnDetentionReport(item), null);
    assert.equal(subscriber.wantsEddnPayload(item), false);
  }
});
test("Spansh, EDSM and Helper normalization preserve detention evidence without inventing it", () => {
  const raw = {
    name: "Test",
    coords: { x: 0, y: 1, z: 2 },
    date: "2026-01-01T00:00:00Z",
    stations: [
      {
        name: "Prison",
        type: "Mega ship",
        primaryEconomy: "Prison",
        government: "Prison",
        allegiance: "Alliance",
      },
    ],
  };
  const [report] = commerce.spanshStationReports(raw);
  assert.equal(report.metadata.economy, "prison");
  assert.equal(report.metadata.government, "prison");
  assert.ok(isDetentionStation(report));
  const edsm = commerce.edsmStationReport(
    { name: "Test", x: 0, y: 1, z: 2 },
    {
      name: "Prison",
      type: "Mega ship",
      economy: "Prison",
      government: "Prison",
      updateTime: "2026-01-01T00:00:00Z",
    },
  );
  assert.ok(isDetentionStation(edsm));
  const helper = commerce.canonicalReport(
    eddnDetentionReport(envelope),
    "colonial-helper",
  );
  assert.equal(helper.metadata.government, "prison");
  assert.deepEqual(helper.inventories, {});
});
function client(pages, { failAt = -1 } = {}) {
  const calls = [];
  return {
    calls,
    from(table) {
      assert.equal(table, "station_commerce");
      const q = {
        select(v) {
          calls.push(v);
          return q;
        },
        or(v) {
          assert.equal(v, store.DETENTION_DIRECTORY_FILTER);
          return q;
        },
        order() {
          return q;
        },
        async range(start, end) {
          calls.push([start, end]);
          return start === failAt
            ? { error: { message: "secret db error" } }
            : { data: pages[start / 1000] ?? [], error: null };
        },
      };
      return q;
    },
  };
}
const row = (n = 1) => ({
  station_key: `market:${n}`,
  station_name: `Test Prison ${n}`,
  station_type: "MegaShip",
  system_name: "Test System",
  metadata: { economy: "prison" },
  source: "eddn",
  observed_at: "2026-01-01T00:00:00Z",
  system: { x: 1, y: 2, z: 3 },
});
test("directory merges all pages beyond PostgREST 1000-row limit and does not fake missing coordinates", async () => {
  const c = client([
    Array.from({ length: 1000 }, (_, i) => row(i)),
    [{ ...row(1001), system: { x: null, y: null, z: null } }],
  ]);
  const data = await store.loadDetentionCatalogue(c);
  assert.equal(data.directory, "ready");
  assert.equal(data.facilities.length, 1038);
  assert.equal(
    data.facilities.find((p) => p.name === "Test Prison 1001").position,
    null,
  );
  assert.deepEqual(c.calls.filter(Array.isArray), [
    [0, 999],
    [1000, 1999],
  ]);
});
test("directory failure retains historical catalogue and marks incomplete reads honestly", async () => {
  const failed = await store.loadDetentionCatalogue(client([], { failAt: 0 }));
  assert.equal(failed.directory, "unavailable");
  assert.equal(failed.facilities.length, 37);
  assert.ok(!JSON.stringify(failed).includes("secret"));
  const partial = await store.loadDetentionCatalogue(
    client([Array.from({ length: 1000 }, (_, i) => row(i))], { failAt: 1000 }),
  );
  assert.equal(partial.directory, "partial");
  assert.equal(partial.facilities.length, 1037);
});
test("Copperhead content patch is registered and shipped without rewriting earlier hulls", () => {
  const data = JSON.parse(fs.readFileSync("public/data/outfitting.json")),
    patch = JSON.parse(
      fs.readFileSync("scripts/data/ship-update-copperhead.json"),
    );
  assert.deepEqual(data.ships.copperhead, patch.ships.copperhead);
  assert.match(
    fs.readFileSync("scripts/build-outfitting-data.mjs", "utf8"),
    /ship-update-copperhead.json/,
  );
  assert.ok(
    JSON.parse(fs.readFileSync("src/lib/stationSearchItems.json")).ships.some(
      (p) => p.symbol === "MediumSmuggler01" && p.name === "Copperhead",
    ),
  );
});
