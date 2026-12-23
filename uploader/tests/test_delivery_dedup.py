"""Synthetic site/Helper overlap; never read player files or contact services."""
import json
import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from journal_parser import parse_events, iter_journal_events

FIXTURE = Path(__file__).resolve().parents[2] / 'scripts/tests/fixtures/delivery-dedup/colonisation-cargo.jsonl'

def parse_chunks(chunks):
    cargo, depot, contributions, seen = {}, {}, {}, set()
    rows = []
    system = 'Synthetic Delivery System'
    for chunk in chunks:
        _, deliveries, cargo, depot, contributions, seen, _ = parse_events(
            iter_journal_events(chunk), system, cargo, depot, contributions, seen,
        )
        system = depot.get("_cargo_system") or system
        rows.extend(deliveries)
    return rows

class DeliveryDedupTests(unittest.TestCase):
    def test_helper_matches_shared_source_hash_fixtures(self):
        for file in FIXTURE.parent.glob('*.jsonl'):
            expected = json.loads(file.with_suffix('.expected.json').read_text(encoding='utf-8'))
            rows = parse_chunks([file.read_text(encoding='utf-8')])
            self.assertEqual([{key: row[key] for key in ('source','amount','delivered_at','source_hash')} for row in rows], expected)

    def test_contribution_is_not_counted_again_as_cargo_loss(self):
        rows = parse_chunks([FIXTURE.read_text(encoding='utf-8')])
        self.assertEqual([(r['source'], r['amount']) for r in rows], [
            ('colonisation_contribution', 40), ('cargo_delta', 5), ('colonisation_contribution', 10),
        ])
        self.assertEqual(sum(r['amount'] for r in rows), 55)

    def test_every_file_and_live_tick_boundary_keeps_suppression(self):
        lines = FIXTURE.read_text(encoding='utf-8').splitlines()
        expected = [('colonisation_contribution', 40), ('cargo_delta', 5), ('colonisation_contribution', 10)]
        for split in range(1, len(lines)):
            with self.subTest(split=split):
                rows = parse_chunks(['\n'.join(lines[:split]), '\n'.join(lines[split:])])
                self.assertEqual([(r['source'], r['amount']) for r in rows], expected)
        rows = parse_chunks(lines)
        self.assertEqual([(r['source'], r['amount']) for r in rows], expected)

    def test_fdname_inventory_matches_localised_contribution_token(self):
        text = FIXTURE.with_name('colonisation-cargo-fdnames.jsonl').read_text(encoding='utf-8')
        for chunks in ([text], text.splitlines()):
            rows = parse_chunks(chunks)
            self.assertEqual([(r['source'],r['amount']) for r in rows], [
                ('colonisation_contribution',40),('cargo_delta',5),('colonisation_contribution',10),
            ])

    def test_market_sale_guard_survives_live_tick_boundary(self):
        events = [
            {'event':'Location','StarSystem':'Synthetic Delivery System'},
            {'event':'Cargo','Inventory':[{'Name':'titanium','Count':30}]},
            {'event':'MarketSell','Type':'titanium','Count':10},
            {'event':'Cargo','Inventory':[{'Name':'titanium','Count':20}]},
            {'event':'Cargo','Inventory':[{'Name':'titanium','Count':15}]},
        ]
        for i,event in enumerate(events):
            event['timestamp'] = f'2026-09-14T11:00:{i:02d}Z'
        rows = parse_chunks([json.dumps(event) for event in events])
        self.assertEqual([row['amount'] for row in rows], [10,5])
        self.assertEqual([row['source'] for row in rows], ['cargo_delta','cargo_delta'])

    def test_localised_mission_depot_uses_raw_inventory_identity(self):
        events = [
            {'event':'Location','StarSystem':'Synthetic Delivery System'},
            {'event':'Cargo','Inventory':[{'Name':'basicmedicines','Count':30},{'Name':'iron','Count':20}]},
            {'event':'CargoDepot','UpdateType':'Deliver','CargoType':'$BasicMedicines_name;','CargoType_Localised':'Основные лекарства','Count':10},
            {'event':'Cargo','Inventory':[{'Name':'basicmedicines','Count':20},{'Name':'iron','Count':15}]},
        ]
        for i,event in enumerate(events):
            event['timestamp'] = f'2026-09-14T11:10:{i:02d}Z'
        rows = parse_chunks([json.dumps(event) for event in events])
        self.assertEqual([(row['source'],row['amount']) for row in rows], [('cargo_depot',10),('cargo_delta',5)])

    def test_guard_is_consumed_not_a_permanent_commodity_blacklist(self):
        text = FIXTURE.with_name('colonisation-cargo-fdnames.jsonl').read_text(encoding='utf-8')
        final = json.loads(text.splitlines()[-1])
        final['timestamp'] = '2026-09-14T10:05:00Z'
        final['Inventory'][0]['Count'] = 40
        rows = parse_chunks(text.splitlines() + [json.dumps(final)])
        self.assertEqual([row['amount'] for row in rows], [40,5,10,10])
        self.assertEqual(rows[-1]['source'], 'cargo_delta')

    def test_new_system_drops_old_baseline_and_direct_event_guard(self):
        events = [
            {'event':'Location','StarSystem':'Synthetic Delivery System'},
            {'event':'Cargo','Inventory':[{'Name':'titanium','Count':100}]},
            {'event':'ColonisationContribution','MarketID':9001,'Contributions':[{'Name':'$titanium_name;','Amount':40}]},
            {'event':'FSDJump','StarSystem':'Another Synthetic System'},
            {'event':'Cargo','Inventory':[{'Name':'titanium','Count':50}]},
            {'event':'Cargo','Inventory':[{'Name':'titanium','Count':45}]},
        ]
        for i,event in enumerate(events):
            event['timestamp'] = f'2026-09-14T11:20:{i:02d}Z'
        rows = parse_chunks([json.dumps(event) for event in events])
        self.assertEqual([row['amount'] for row in rows], [40,5])
        self.assertEqual(rows[-1]['system_name'], 'Another Synthetic System')

if __name__ == '__main__':
    unittest.main()
