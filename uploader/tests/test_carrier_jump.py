"""Synthetic jump lifecycle and replay tests: no Qt, network or personal journals."""
import sys
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from carrier import CarrierTracker
from carrier_jump import CarrierJumpTracker, jump_view, timestamp

FC = 3700005632
OTHER = 3700009999
START = "2026-11-23T12:00:00Z"
DEPARTURE = "2026-11-23T12:15:00Z"


def event(name, at=START, **fields):
    return {"event": name, "timestamp": at, "CarrierID": FC, **fields}


def request(**fields):
    return event("CarrierJumpRequest", SystemName="Colonia", DepartureTime=DEPARTURE, **fields)


def tracker():
    t = CarrierJumpTracker()
    t.handle(event("CarrierStats", Name="Test Carrier", Callsign="ABC-123"))
    t.handle(event("CarrierLocation", StarSystem="Sol"))
    return t


class CarrierJumpTests(unittest.TestCase):
    def test_empty_and_idle_are_honest(self):
        self.assertEqual(jump_view({}, 0)["phase"], "unknown")
        self.assertEqual(jump_view(tracker().snapshot(), 0)["phase"], "idle")
        self.assertEqual(jump_view({}, 0)["timer"], "—")

    def test_request_countdown_and_real_preparation_progress(self):
        t = tracker()
        t.handle(request())
        state = t.snapshot()
        self.assertEqual((state["origin"], state["destination"], state["callsign"]),
                         ("Sol", "Colonia", "ABC-123"))
        view = jump_view(state, timestamp(START) + 450)
        self.assertEqual(view["timer"], "07:30")
        self.assertEqual(view["progress"], 0.5)
        self.assertEqual(view["phase"], "committed")
        self.assertEqual(jump_view(state, timestamp(START) - 10)["progress"], 0)
        # Both local/global data remain unchanged as the visible timer ticks.
        self.assertEqual(t.snapshot(), state)

    def test_zero_and_old_requests_never_fabricate_arrival_or_cooldown(self):
        t = tracker()
        t.handle(request())
        for offset in (70, 300, 3600, 86400):
            view = jump_view(t.snapshot(), timestamp(DEPARTURE) + offset)
            self.assertEqual((view["phase"], view["timer"], view["progress"]),
                             ("awaiting", "00:00", 1))

    def test_unknown_departure_does_not_assume_fifteen_minutes(self):
        for invalid in (None, "bad", "2026-11-23T12:15:00"):
            t = tracker()
            t.handle({**request(), "DepartureTime": invalid})
            view = jump_view(t.snapshot(), timestamp(START) + 60)
            self.assertEqual((view["phase"], view["timer"], view["progress"]),
                             ("unscheduled", "—", None))

    def test_cancellation_clears_timer_and_new_request_starts_fresh(self):
        t = tracker()
        t.handle(request())
        t.handle(event("CarrierJumpCancelled", "2026-11-23T12:02:00Z"))
        self.assertEqual(jump_view(t.snapshot())["phase"], "cancelled")
        self.assertEqual(jump_view(t.snapshot())["timer"], "—")
        # Old request cannot resurrect a cancelled countdown during full import.
        self.assertFalse(t.handle(request()))
        t.handle({**request(), "timestamp": "2026-11-23T12:03:00Z", "SystemName": "Achenar"})
        self.assertEqual(t.snapshot()["destination"], "Achenar")
        self.assertEqual(t.snapshot()["status"], "scheduled")

    def test_origin_location_before_launch_does_not_cancel_request(self):
        t = tracker()
        t.handle(request())
        t.handle(event("CarrierLocation", "2026-11-23T12:01:00Z", StarSystem="Sol"))
        self.assertEqual(t.snapshot()["status"], "scheduled")

    def test_actual_carrier_jump_confirms_but_player_jump_does_not(self):
        t = tracker()
        t.handle(request())
        t.handle(event("FSDJump", "2026-11-23T12:16:00Z", StarSystem="Colonia"))
        self.assertEqual(t.snapshot()["status"], "scheduled")
        t.handle(event("CarrierJump", "2026-11-23T12:16:01Z", MarketID=FC,
                       StationType="FleetCarrier", StarSystem="Colonia"))
        self.assertEqual(t.snapshot()["status"], "arrived")
        view = jump_view(t.snapshot(), timestamp("2026-11-23T12:16:01Z"))
        self.assertEqual((view["phase"], view["remaining"]), ("cooldown", 300))
        self.assertTrue(view["estimated"])
        self.assertEqual(t.snapshot()["origin"], "Sol")

    def test_location_confirmation_requires_matching_carrier_target_and_departure(self):
        t = tracker()
        t.handle(request())
        t.handle(event("CarrierLocation", "2026-11-23T12:01:00Z", StarSystem="Colonia"))
        self.assertEqual(t.snapshot()["status"], "scheduled")
        t.handle(event("CarrierLocation", "2026-11-23T12:16:00Z", CarrierID=OTHER, StarSystem="Colonia"))
        self.assertEqual(t.snapshot()["carrier_id"], FC)
        self.assertEqual(t.snapshot()["status"], "scheduled")
        t.handle(event("CarrierLocation", "2026-11-23T12:17:00Z", StarSystem="Colonia"))
        self.assertEqual(t.snapshot()["status"], "arrived")

    def test_same_system_orbit_jump_is_not_confirmed_before_departure(self):
        t = tracker()
        t.handle({**request(Body="Sol A 3"), "SystemName": "Sol"})
        t.handle(event("CarrierLocation", "2026-11-23T12:01:00Z", StarSystem="Sol"))
        self.assertEqual(t.snapshot()["status"], "scheduled")
        t.handle(event("CarrierLocation", "2026-11-23T12:17:00Z", StarSystem="Sol"))
        self.assertEqual(t.snapshot()["status"], "scheduled")  # orbit not proven
        t.handle(event("CarrierJump", "2026-11-23T12:18:00Z", MarketID=FC,
                       StationType="FleetCarrier", StarSystem="Sol"))
        self.assertEqual(t.snapshot()["status"], "arrived")

    def test_multiple_carriers_never_cross_cancel_or_relabel_the_jump(self):
        t = tracker()
        t.handle(request())
        t.handle(event("CarrierJumpCancelled", "2026-11-23T12:02:00Z", CarrierID=OTHER))
        self.assertEqual(t.snapshot()["carrier_id"], FC)
        self.assertEqual(t.snapshot()["status"], "scheduled")
        t.handle(event("CarrierJumpRequest", "2026-11-23T12:03:00Z", CarrierID=OTHER,
                       SystemName="Achenar", DepartureTime=DEPARTURE))
        self.assertEqual(t.snapshot()["carrier_id"], FC)  # own pending jump
        t.handle(event("Docked", "2026-11-23T12:04:00Z", MarketID=OTHER,
                       StationType="FleetCarrier", StarSystem="Lave", StationName="Other FC"))
        self.assertEqual(t.snapshot()["carrier_id"], OTHER)  # boarded pending jump
        t.handle(event("Undocked", "2026-11-23T12:05:00Z"))
        self.assertEqual(t.snapshot()["carrier_id"], FC)

    def test_malformed_events_are_ignored(self):
        t = tracker()
        before = t.snapshot()
        for ev in (None, {}, event("CarrierJumpRequest", CarrierID="bad"),
                   {**request(), "timestamp": "invalid"}):
            self.assertFalse(t.handle(ev))
        self.assertEqual(t.snapshot(), before)

    def test_replay_of_old_owned_carrier_cannot_switch_current_owner_context(self):
        t = tracker()
        t.handle(request())
        t.handle(event("CarrierStats", "2026-11-23T12:01:00Z", CarrierID=OTHER, Name="New own FC"))
        t.handle(event("CarrierJumpRequest", "2026-11-23T12:02:00Z", CarrierID=OTHER,
                       SystemName="Achenar", DepartureTime=DEPARTURE))
        t.handle(event("CarrierStats", Name="Old own FC"))
        self.assertEqual(t.snapshot()["carrier_id"], OTHER)

    def test_duplicate_same_second_request_cannot_revive_cancelled_jump(self):
        t = tracker()
        t.handle(request())
        t.handle(event("CarrierJumpCancelled"))
        self.assertFalse(t.handle(request()))
        self.assertEqual(t.snapshot()["status"], "cancelled")

    def test_invalid_schedule_and_empty_target_do_not_invent_a_countdown(self):
        t = tracker()
        before = t.snapshot()
        self.assertFalse(t.handle({**request(), "SystemName": " "}))
        self.assertEqual(t.snapshot(), before)
        t.handle({**request(), "DepartureTime": "2026-11-23T11:00:00Z"})
        self.assertEqual(jump_view(t.snapshot())["phase"], "unscheduled")

    def test_replayed_chunks_and_old_context_do_not_undo_final_state(self):
        events = [event("CarrierStats", Name="Test"), event("CarrierLocation", StarSystem="Sol"),
                  request(), event("CarrierJumpCancelled", "2026-11-23T12:02:00Z"),
                  {**request(), "timestamp": "2026-11-23T12:03:00Z"},
                  event("CarrierLocation", "2026-11-23T12:17:00Z", StarSystem="Colonia")]
        reference = CarrierTracker()
        for ev in events:
            reference.handle(ev)
        for split in range(len(events) + 1):
            with self.subTest(split=split):
                t = CarrierTracker()
                for chunk in (events[:split], events[split:]):
                    for ev in chunk:
                        t.handle(ev)
                # The bounded startup restore may be followed by full history.
                for ev in events:
                    t.handle(ev)
                self.assertEqual(t.jump.snapshot(), reference.jump.snapshot())

    def test_selected_carrier_cancel_is_not_replaced_by_foreign_stale_request(self):
        t = tracker()
        t.handle(request())
        t.handle({**request(), "CarrierID": OTHER})
        t.handle(event("CarrierJumpCancelled", "2026-11-23T12:02:00Z"))
        self.assertEqual(t.snapshot()["carrier_id"], FC)
        self.assertEqual(t.snapshot()["status"], "cancelled")

    def test_utc_offsets_fractional_seconds_and_long_countdown(self):
        self.assertEqual(timestamp("2026-11-23T14:00:00+02:00"), timestamp(START))
        self.assertEqual(jump_view({"status": "scheduled", "requested_at": 0,
                                    "departure_at": 3661.5}, 0)["timer"], "1:01:02")

    def test_snapshot_is_a_copy_and_reset_drops_identity_and_pending_jump(self):
        t = tracker()
        t.handle(request())
        t.snapshot()["destination"] = "WRONG"
        self.assertEqual(t.snapshot()["destination"], "Colonia")
        t.reset()
        self.assertEqual(t.snapshot(), {})

    def test_existing_carrier_pipeline_feeds_jump_and_server_cannot_revert_it(self):
        t = CarrierTracker()
        for ev in (event("CarrierStats", Name="Test"), event("CarrierLocation", StarSystem="Sol"),
                   request(), event("CarrierJumpCancelled", "2026-11-23T12:02:00Z")):
            t.handle(ev)
        with mock.patch("socket.socket", side_effect=AssertionError("no network")):
            t.merge_server({"carrierId": FC, "jump": {"system": "Colonia", "departureAt": DEPARTURE}})
            self.assertEqual(t.jump.snapshot()["status"], "cancelled")
            t.reset()
            self.assertEqual(t.jump.snapshot(), {})


if __name__ == "__main__":
    unittest.main()
