import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import {
  parseJournal,
  createJournalParseState,
} from '../../src/lib/journalParser.ts';
import { persistImportedDeliveries } from '../../src/lib/deliveryImport.ts';
import { pgliteClient } from './helpers/pgliteSupabase.mjs';
const root = 'scripts/tests/fixtures/delivery-dedup/';
const lookup = { hubs: new Set(), routeSystems: new Map() };
function parse(chunks) {
  const state = createJournalParseState();
  return chunks.flatMap((text) => parseJournal(text, lookup, state).deliveries);
}
for (const fixture of ['colonisation-cargo', 'colonisation-cargo-fdnames']) {
  const text = fs.readFileSync(root + fixture + '.jsonl', 'utf8');
  const expected = JSON.parse(
    fs.readFileSync(root + fixture + '.expected.json', 'utf8'),
  );
  test(`${fixture}: site agrees with Helper on hashes/counts, and every chunk boundary suppresses only the companion commodity`, () => {
    const lines = text.trim().split('\n');
    const runs = [
      [text],
      lines,
      ...lines
        .slice(1)
        .map((_, i) => [
          lines.slice(0, i + 1).join('\n'),
          lines.slice(i + 1).join('\n'),
        ]),
    ];
    for (const chunks of runs) {
      const rows = parse(chunks);
      assert.deepEqual(
        rows.map((p) => ({
          source: p.source,
          amount: p.amount,
          delivered_at: p.timestamp,
          source_hash: p.sourceHash,
        })),
        expected,
      );
      assert.deepEqual(
        rows.map((p) => p.amount),
        [40, 5, 10],
      );
    }
  });
}

test('CargoDepot uses the non-localised commodity identity and preserves real unrelated losses', () => {
  const e = (event, timestamp, more) =>
    JSON.stringify({
      timestamp: '2026-09-14T11:00:' + timestamp + 'Z',
      event,
      ...more,
    });
  const events = [
    e('Location', '00', { StarSystem: 'Synthetic Delivery System' }),
    e('Cargo', '01', {
      Inventory: [
        { Name: 'basicmedicines', Count: 30 },
        { Name: 'iron', Count: 20 },
      ],
    }),
    e('CargoDepot', '02', {
      UpdateType: 'Deliver',
      CargoType: 'BasicMedicines',
      CargoType_Localised: 'Основные лекарства',
      Count: 10,
    }),
    e('Cargo', '03', {
      Inventory: [
        { Name: 'basicmedicines', Count: 20 },
        { Name: 'iron', Count: 15 },
      ],
    }),
  ];
  for (const chunks of [[events.join('\n')], events]) {
    assert.deepEqual(
      parse(chunks).map((p) => [p.source, p.amount]),
      [
        ['cargo_depot', 10],
        ['cargo_delta', 5],
      ],
    );
  }
});

test('same real delivery from site and Helper writes once in either order; independent visits/owners/retries do not collapse', async () => {
  const db = new PGlite();
  const userA = '11111111-1111-4111-8111-111111111111',
    userB = '22222222-2222-4222-8222-222222222222';
  try {
    await db.exec(`CREATE TABLE deliveries (
   id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,user_id uuid NOT NULL,system_name text NOT NULL,commodity text NOT NULL,amount integer NOT NULL,delivered_at timestamptz NOT NULL,
   is_hub boolean,route_system_id bigint,source_hash text,source text,is_construction boolean,market_id text,delivery_kind text,station_name text,station_kind text,
   UNIQUE(user_id,source_hash));`);
    const svc = pgliteClient({ db });
    // Placement lookup is not the subject of this test; keep it a bounded empty result.
    svc.rpc = async () => ({ data: [], error: null });
    const text = fs.readFileSync(
      root + 'colonisation-cargo-fdnames.jsonl',
      'utf8',
    );
    const site = parse([text]).map((p) => ({
      system_name: p.systemName,
      commodity: p.commodity,
      amount: p.amount,
      timestamp: p.timestamp,
      source_hash: p.sourceHash,
      source: p.source,
      is_construction: p.isConstruction,
      market_id: p.marketId,
      delivery_kind: p.deliveryKind,
    }));
    const helper = JSON.parse(
      fs.readFileSync(
        root + 'colonisation-cargo-fdnames.expected.json',
        'utf8',
      ),
    ).map((p) => ({
      ...p,
      system_name: 'Synthetic Delivery System',
      commodity:
        p.source === 'colonisation_contribution' ? 'titanium' : 'Железо',
    }));
    let result = await persistImportedDeliveries(svc, userA, site);
    assert.equal(result.inserted, 3);
    result = await persistImportedDeliveries(svc, userA, helper);
    assert.equal(result.inserted, 0);
    assert.equal(result.duplicates, 3);
    result = await persistImportedDeliveries(svc, userB, helper);
    assert.equal(result.inserted, 3);
    result = await persistImportedDeliveries(svc, userB, site);
    assert.equal(result.inserted, 0);
    assert.equal(result.duplicates, 3);
    await Promise.all([
      persistImportedDeliveries(svc, userA, helper),
      persistImportedDeliveries(svc, userA, site),
    ]);
    assert.equal(
      (await db.query('SELECT count(*)::int AS n FROM deliveries')).rows[0].n,
      6,
    );
    // Concurrent FIRST imports need the database unique constraint, not just
    // the importer's preflight lookup. Use an owner with no existing rows.
    const userC = '33333333-3333-4333-8333-333333333333';
    await Promise.all([
      persistImportedDeliveries(svc, userC, helper),
      persistImportedDeliveries(svc, userC, site),
    ]);
    assert.deepEqual(
      (
        await db.query(
          'SELECT count(*)::int AS n,sum(amount)::int AS tons FROM deliveries WHERE user_id=$1',
          [userC],
        )
      ).rows[0],
      { n: 3, tons: 55 },
    );
    // Another real 10t contribution at a later time must not be merged by amount/name.
    const extra = JSON.parse(text.trim().split('\n').at(-2));
    extra.timestamp = '2026-09-14T10:20:00Z';
    const extraRow = parse([text + '\n' + JSON.stringify(extra)]).at(-1);
    result = await persistImportedDeliveries(svc, userA, [
      {
        system_name: extraRow.systemName,
        commodity: extraRow.commodity,
        amount: extraRow.amount,
        timestamp: extraRow.timestamp,
        source_hash: extraRow.sourceHash,
        source: extraRow.source,
      },
    ]);
    assert.equal(result.inserted, 1);
    assert.deepEqual(
      (
        await db.query(
          'SELECT count(*)::int AS n,sum(amount)::int AS tons FROM deliveries WHERE user_id=$1',
          [userA],
        )
      ).rows[0],
      { n: 4, tons: 65 },
    );
  } finally {
    await db.close();
  }
});
