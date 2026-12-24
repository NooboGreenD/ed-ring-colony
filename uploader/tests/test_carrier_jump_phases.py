"""Whole-cycle phase boundaries, cooldown anchors and replay; no GUI or network."""
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
sys.path.insert(0, str(Path(__file__).resolve().parent))
from carrier_jump import COOLDOWN_SECONDS, PHASE_ORDER, jump_view, timestamp
from test_carrier_jump import FC, OTHER, START, DEPARTURE, event, request, tracker

D = timestamp(DEPARTURE)


class CarrierJumpPhaseTests(unittest.TestCase):
    def scheduled(self):
        t = tracker()
        t.handle(request())
        return t

    def arrived(self):
        t = self.scheduled()
        t.handle(event("CarrierJump", "2026-11-23T12:16:10Z", MarketID=FC,
                       StarSystem="Colonia", StationType="FleetCarrier"))
        return t

    def test_all_departure_and_transit_boundaries(self):
        state = self.scheduled().snapshot()
        cases = [(-601, "scheduled"), (-600, "committed"),
                 (-201, "committed"), (-200, "lockdown"),
                 (-136, "lockdown"), (-135, "securing"),
                 (-61, "securing"), (-60, "powering"),
                 (-31, "powering"), (-30, "initiating"),
                 (-11, "initiating"), (-10, "countdown"),
                 (-1, "countdown"), (0, "entering"),
                 (19, "entering"), (20, "traversing"),
                 (39, "traversing"), (40, "exiting"),
                 (69, "exiting"), (70, "awaiting")]
        for offset, phase in cases:
            with self.subTest(offset=offset):
                view = jump_view(state, D + offset)
                self.assertEqual(view["phase"], phase)
                self.assertEqual(view["estimated"], phase not in ("scheduled", "awaiting"))
                self.assertEqual(view["ticking"], phase != "awaiting")
                if view["phase_progress"] is not None:
                    self.assertLessEqual(view["phase_progress"], 1)
                    self.assertGreaterEqual(view["phase_progress"], 0)

    def test_subsecond_boundaries_do_not_change_stage_one_second_early(self):
        state = self.scheduled().snapshot()
        self.assertEqual(jump_view(state, D - 200.001)["phase"], "committed")
        self.assertEqual(jump_view(state, D - 200)["phase"], "lockdown")
        self.assertEqual(jump_view(state, D - .001)["phase"], "countdown")
        self.assertEqual(jump_view(state, D)["phase"], "entering")

    def test_big_timer_is_departure_before_jump_then_stage_countdown_in_transit(self):
        state = self.scheduled().snapshot()
        self.assertEqual(jump_view(state, D - 199)["timer"], "03:19")
        self.assertEqual(jump_view(state, D - 199)["phase_remaining"], 64)
        for offset, timer in ((0, "00:20"), (20, "00:20"), (40, "00:30"), (70, "00:00")):
            self.assertEqual(jump_view(state, D + offset)["timer"], timer)

    def test_late_server_schedule_uses_departure_not_a_fixed_fifteen_minutes(self):
        t = tracker()
        t.handle({**request(), "DepartureTime": "2026-11-23T13:15:00Z"})
        view = jump_view(t.snapshot(), D)
        self.assertEqual((view["phase"], view["timer"]), ("scheduled", "1:00:00"))

    def test_no_automatic_cooling_or_ready_without_actual_arrival_evidence(self):
        state = self.scheduled().snapshot()
        for offset in (70, 300, 1000, 86400):
            view = jump_view(state, D + offset)
            self.assertEqual(view["phase"], "awaiting")
            self.assertFalse(view["ticking"])
        self.assertEqual(state["status"], "scheduled")

    def test_cooldown_counts_from_event_utc_and_readiness_is_explicitly_estimated(self):
        t = self.arrived()
        state = t.snapshot()
        for offset, phase, timer in ((0, "cooldown", "05:00"), (150, "cooldown", "02:30"),
                                     (299, "cooldown", "00:01"), (300, "ready", "00:00"),
                                     (86400, "ready", "00:00")):
            view = jump_view(state, D + 70 + offset)
            self.assertEqual((view["phase"], view["timer"]), (phase, timer))
            self.assertTrue(view["estimated"])
            self.assertEqual(view["ticking"], phase == "cooldown")
        self.assertEqual(t.snapshot(), state)  # no per-second global invalidations

    def test_progress_resets_for_each_phase_and_cooling(self):
        state = self.scheduled().snapshot()
        self.assertEqual(jump_view(state, D - 200)["phase_progress"], 0)
        self.assertEqual(jump_view(state, D - 167.5)["phase_progress"], .5)
        self.assertEqual(jump_view(state, D - 135)["phase_progress"], 0)
        self.assertEqual(jump_view(self.arrived().snapshot(), D + 70 + 150)["phase_progress"], .5)

    def test_actual_arrival_works_without_the_owner_request_passenger_case(self):
        t = tracker()
        t.handle(event("CarrierJump", "2026-11-23T12:16:10Z", MarketID=FC,
                       StationType="FleetCarrier", StarSystem="Colonia"))
        self.assertEqual(t.snapshot()["destination"], "Colonia")
        self.assertEqual(jump_view(t.snapshot(), D + 80)["timer"], "04:50")

    def test_replay_or_metadata_update_does_not_restart_cooldown(self):
        t = self.arrived()
        t.handle(event("CarrierLocation", "2026-11-23T12:18:00Z", StarSystem="Colonia"))
        t.handle(event("CarrierStats", "2026-11-23T12:18:01Z", Name="Renamed FC"))
        t.handle(request())
        t.handle(event("CarrierJump", "2026-11-23T12:16:10Z", MarketID=FC,
                       StationType="FleetCarrier", StarSystem="Colonia"))
        self.assertEqual(jump_view(t.snapshot(), D + 70 + 250)["timer"], "00:50")

    def test_location_only_late_login_cannot_restart_a_full_cooldown(self):
        t = self.scheduled()
        t.handle(event("CarrierLocation", "2026-11-23T13:00:00Z", StarSystem="Colonia"))
        state = t.snapshot()
        self.assertTrue(state["arrival_estimated"])
        self.assertEqual(jump_view(state, timestamp("2026-11-23T13:00:00Z"))["phase"], "ready")
        t.handle(event("CarrierLocation", "2026-11-23T13:01:00Z", StarSystem="Colonia"))
        self.assertEqual(t.snapshot()["arrived_at"], state["arrived_at"])

    def test_location_estimate_is_not_used_for_unknown_or_invalid_departure(self):
        for departure in (None, "invalid", START):
            t = tracker()
            t.handle({**request(), "DepartureTime": departure})
            t.handle(event("CarrierLocation", "2026-11-23T13:00:00Z", StarSystem="Colonia"))
            self.assertIsNone(t.snapshot()["arrived_at"])
            self.assertEqual(jump_view(t.snapshot(), D + 70)["phase"], "unscheduled")

    def test_new_request_clears_previous_cooldown_even_before_estimated_end(self):
        t = self.arrived()
        t.handle({**request(), "timestamp": "2026-11-23T12:17:00Z",
                  "DepartureTime": "2026-11-23T12:32:00Z", "SystemName": "Sol"})
        state = t.snapshot()
        self.assertIsNone(state["arrived_at"])
        self.assertEqual(jump_view(state, timestamp("2026-11-23T12:17:00Z"))["phase"], "scheduled")
        t.handle(event("CarrierJumpCancelled", "2026-11-23T12:18:00Z"))
        self.assertEqual(jump_view(t.snapshot(), D + 200)["phase"], "cancelled")

    def test_other_carrier_arrival_cannot_start_own_cooldown(self):
        t = self.scheduled()
        t.handle(event("CarrierJump", "2026-11-23T12:16:10Z", MarketID=OTHER,
                       StationType="FleetCarrier", StarSystem="Colonia"))
        t.handle(event("Undocked", "2026-11-23T12:17:00Z"))
        state = t.snapshot()
        self.assertEqual(state["carrier_id"], FC)
        self.assertEqual(jump_view(state, D + 200)["phase"], "awaiting")

    def test_compact_arrival_needs_preexisting_carrier_identity(self):
        from carrier_jump import CarrierJumpTracker
        ev = event("CarrierJump", "2026-11-23T12:16:10Z", MarketID=FC, StarSystem="Colonia")
        self.assertFalse(CarrierJumpTracker().handle(ev))
        t = tracker()
        self.assertTrue(t.handle(ev))
        self.assertEqual(jump_view(t.snapshot(), D + 70)["phase"], "cooldown")

    def test_all_drawable_cycle_phases_are_reachable(self):
        t = self.scheduled()
        found = {jump_view(t.snapshot(), D + offset)["phase"]
                 for offset in (-800, -500, -170, -100, -50, -20, -5, 5, 25, 50)}
        t = self.arrived()
        found.update(jump_view(t.snapshot(), D + offset)["phase"] for offset in (80, 400))
        self.assertEqual(found, set(PHASE_ORDER))


if __name__ == "__main__":
    unittest.main()
