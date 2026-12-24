"""Real Qt widget/render tests. Run with QT_QPA_PLATFORM=offscreen on Linux."""
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
if sys.platform != "win32":
    os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")


def setUpModule():
    # Skip only when Qt itself cannot load. Errors importing our code must fail.
    try:
        from PySide6.QtWidgets import QApplication
    except ImportError as exc:
        raise unittest.SkipTest(f"Qt runtime unavailable: {exc}") from exc
    import ui_qt
    ui_qt.ensure_app()


class CarrierJumpOverlayTests(unittest.TestCase):
    def setUp(self):
        from carrier_jump import timestamp
        from overlay import DEFAULT_SETTINGS
        from qt_carrier_jump import CarrierJumpOverlay
        self.clock = mock.patch("carrier_jump.time.time", return_value=timestamp("2026-11-23T12:07:30Z"))
        self.clock.start()
        self.addCleanup(self.clock.stop)
        self.settings = dict(DEFAULT_SETTINGS)
        self.overlay = CarrierJumpOverlay(None, self.settings)
        self.addCleanup(self.overlay.destroy)
        self.state = {
            "carrier_id": 3700005632, "name": "Test Carrier", "callsign": "ABC-123",
            "origin": "Sol", "destination": "Colonia", "status": "scheduled",
            "requested_at": timestamp("2026-11-23T12:00:00Z"),
            "departure_at": timestamp("2026-11-23T12:15:00Z"),
        }

    def test_registered_in_all_standard_controls_and_optional_by_default(self):
        from overlay import OverlayManager, DEFAULT_SETTINGS, OVERLAY_META
        from overlay_layout import BLOCK_LABELS, DEFAULT_BLOCK_POSITIONS
        from overlay_options import CONTENT_OPTIONS
        for collection in (OverlayManager.BLOCKS, OVERLAY_META, BLOCK_LABELS,
                           DEFAULT_BLOCK_POSITIONS, CONTENT_OPTIONS):
            self.assertIn("carrier_jump", collection)
        self.assertFalse(DEFAULT_SETTINGS["show_carrier_jump"])
        self.assertEqual(DEFAULT_BLOCK_POSITIONS["carrier_jump"][2:], (320, 190))

    def test_visible_countdown_only_and_hide_stops_timer(self):
        from PySide6.QtWidgets import QApplication
        self.overlay.update_jump(self.state)
        self.assertFalse(self.overlay._timer.isActive())
        self.overlay.show()
        QApplication.processEvents()
        self.assertTrue(self.overlay._timer.isActive())
        self.assertEqual(self.overlay.canvas.view()["timer"], "07:30")
        self.overlay.hide()
        self.assertFalse(self.overlay._timer.isActive())

    def test_terminal_unknown_or_expired_state_stops_countdown(self):
        self.overlay.show()
        for state in ({}, {**self.state, "status": "cancelled"},
                      {**self.state, "status": "arrived"},
                      {**self.state, "departure_at": None},
                      {**self.state, "departure_at": self.state["requested_at"] + 60}):
            self.overlay.update_jump(state)
            self.assertFalse(self.overlay._timer.isActive())

    def test_tick_through_transit_then_waits_without_inventing_arrival(self):
        self.overlay.update_jump(self.state)
        self.overlay.show()
        with mock.patch("carrier_jump.time.time", return_value=self.state["departure_at"]):
            self.overlay._tick()
            self.assertEqual(self.overlay.canvas.view()["phase"], "entering")
            self.assertTrue(self.overlay._timer.isActive())
        with mock.patch("carrier_jump.time.time", return_value=self.state["departure_at"] + 70):
            self.overlay._tick()
            self.assertEqual(self.overlay.canvas.view()["phase"], "awaiting")
            self.assertFalse(self.overlay._timer.isActive())
        self.assertEqual(self.overlay.canvas._state["status"], "scheduled")

    def test_cooling_resumes_timer_and_ready_stops_it_without_new_journal_rows(self):
        arrival = self.state["requested_at"] + 70
        state = {**self.state, "status": "arrived", "arrived_at": arrival}
        self.overlay.show()
        with mock.patch("carrier_jump.time.time", return_value=arrival + 30):
            self.overlay.update_jump(state)
            self.assertTrue(self.overlay._timer.isActive())
            self.assertEqual(self.overlay.canvas.view()["phase"], "cooldown")
            self.assertIn("≈", self.overlay.canvas.accessibleDescription())
            self.overlay.hide()
            self.assertFalse(self.overlay._timer.isActive())
        with mock.patch("carrier_jump.time.time", return_value=arrival + 300):
            self.overlay.show()
            self.assertEqual(self.overlay.canvas.view()["phase"], "ready")
            self.assertFalse(self.overlay._timer.isActive())

    def test_options_and_font_apply_without_waiting_for_journal(self):
        self.overlay.update_jump(self.state)
        self.settings.update(overlay_carrier_jump_identity=False, overlay_carrier_jump_origin=False)
        self.overlay.apply_data_options()
        self.assertFalse(self.overlay.canvas.show_identity)
        self.assertFalse(self.overlay.canvas.show_origin)
        self.overlay.apply_font("Arial", 15)
        self.assertEqual((self.overlay.canvas._family, self.overlay.canvas._size), ("Arial", 15))
        self.settings.update(overlay_carrier_jump_identity=True, overlay_carrier_jump_origin=True)
        self.overlay.apply_data_options()
        self.assertTrue(self.overlay.canvas.show_identity)
        self.assertEqual(self.overlay.canvas._state, self.state)

    def test_tooltip_and_accessibility_keep_full_plain_text_system_names(self):
        destination = "<very long system & planet> " * 12
        self.overlay.update_jump({**self.state, "destination": destination})
        from html import escape
        self.assertIn(escape(destination), self.overlay.canvas.toolTip())
        self.assertIn(destination, self.overlay.canvas.accessibleDescription())
        self.assertIn("07:30", self.overlay.canvas.accessibleDescription())

    def test_real_vector_render_for_all_phases_and_size_presets(self):
        from PySide6.QtWidgets import QApplication
        from overlay_layout import preset_size
        self.overlay.show()
        from carrier_jump import timestamp
        now = timestamp("2026-11-23T12:07:30Z")
        states = [{}, self.state, {**self.state, "departure_at": None},
                  {**self.state, "status": "cancelled"}, {**self.state, "status": "arrived"},
                  {**self.state, "status": "arrived", "arrived_at": now - 50},
                  {**self.state, "status": "arrived", "arrived_at": now - 400}]
        states += [{**self.state, "requested_at": now - 2000, "departure_at": now - delta}
                   for delta in (-800, -500, -170, -100, -50, -20, -5, 5, 25, 50, 80)]
        for preset in ("XS", "S", "M", "L", "XL"):
            self.overlay.resize(*preset_size("carrier_jump", preset))
            for state in states:
                self.overlay.update_jump(state)
                QApplication.processEvents()
                image = self.overlay.grab().toImage()
                self.assertFalse(image.isNull(), (preset, state))
                self.assertEqual(image.width(), self.overlay.width())
        # Hostile/long strings are painted as text, not HTML; clipping stays local.
        self.overlay.update_jump({**self.state, "destination": "<b>Тест 航母</b>" * 30})
        self.overlay.apply_font("Arial", 28)
        QApplication.processEvents()
        self.assertFalse(self.overlay.grab().isNull())

    def test_painted_stage_is_an_icon_not_a_text_label(self):
        from qt_carrier_jump import PHASE_LABELS
        from i18n import tr
        from PySide6.QtWidgets import QApplication
        self.overlay.show()
        states = [self.state, {**self.state, "status": "cancelled"},
                  {**self.state, "status": "arrived", "arrived_at": self.state["requested_at"]}]
        for state in states:
            self.overlay.update_jump(state)
            QApplication.processEvents()
            canvas = self.overlay.canvas
            with mock.patch.object(canvas, "_text", wraps=canvas._text) as text, \
                 mock.patch.object(canvas, "_phase_icon", wraps=canvas._phase_icon) as icon:
                self.assertFalse(canvas.grab().isNull())
                painted = [call.args[2] for call in text.call_args_list]
                for label in PHASE_LABELS.values():
                    self.assertNotIn(tr(label), painted)
                    self.assertNotIn("≈ " + tr(label), painted)
                self.assertTrue(any(call.args[3] == canvas.view()["phase"] for call in icon.call_args_list))
                if canvas.view()["estimated"]:
                    self.assertIn("≈", painted)
            self.assertIn(tr(PHASE_LABELS[canvas.view()["phase"]]), canvas.toolTip())

    def test_preferences_round_trip_without_overwriting_other_config(self):
        import json
        from overlay import save_overlay_settings, load_overlay_settings
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "config.json"
            path.write_text(json.dumps({"unrelated": "preserve"}), encoding="utf-8")
            self.settings.update(show_carrier_jump=True, carrier_jump_alpha=0.65,
                                 carrier_jump_font_size=15, carrier_jump_hotkey="Ctrl+F9",
                                 carrier_jump_locked=True, carrier_jump_detached=True,
                                 carrier_jump_anchor="top_right", carrier_jump_auto_rule="game_focused",
                                 overlay_carrier_jump_origin=False)
            save_overlay_settings(path, self.settings)
            restored = load_overlay_settings(path)
            for key, value in self.settings.items():
                if "carrier_jump" in key:
                    self.assertEqual(restored[key], value, key)
            self.assertEqual(json.loads(path.read_text(encoding="utf-8"))["unrelated"], "preserve")

    def test_manager_routes_data_and_hash_changes_only_for_facts(self):
        from overlay import OverlayManager
        manager = object.__new__(OverlayManager)
        for name in ("route_overlay", "status_overlay", "ship_overlay", "cargo_overlay",
                     "session_overlay", "events_overlay", "exobio_overlay", "biology_overlay",
                     "carrier_overlay", "powerplay_overlay", "footmap_overlay", "loading_overlay"):
            setattr(manager, name, None)
        manager.carrier_jump_overlay = self.overlay
        manager.mark_activity = mock.Mock()
        manager.update_context = mock.Mock()
        manager._apply_update({"carrier_jump": self.state})
        self.assertEqual(self.overlay.canvas._state, self.state)
        first = manager._hash_data({"carrier_jump": self.state})
        self.overlay.canvas.tick()
        self.assertEqual(first, manager._hash_data({"carrier_jump": self.state}))
        self.assertNotEqual(first, manager._hash_data({"carrier_jump": {**self.state, "status": "cancelled"}}))
        manager._apply_update({})
        self.assertEqual(self.overlay.canvas._state, {})


if __name__ == "__main__":
    unittest.main()
