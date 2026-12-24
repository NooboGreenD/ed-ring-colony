"""Headless integration/packaging contracts, independent of the Qt loader."""
import ast
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from build_bundle import bundle_files
from i18n import catalog
from overlay_layout import BLOCK_LABELS, DEFAULT_BLOCK_POSITIONS, preset_size
from overlay_options import CONTENT_OPTIONS


def assignment(path, target, class_name=None):
    tree = ast.parse((ROOT / path).read_text(encoding="utf-8"))
    body = tree.body
    if class_name:
        body = next(node.body for node in body if isinstance(node, ast.ClassDef) and node.name == class_name)
    return next(node.value for node in body if isinstance(node, ast.Assign)
                and any(isinstance(name, ast.Name) and name.id == target for name in node.targets))


class CarrierJumpContractTests(unittest.TestCase):
    def test_both_modules_are_in_real_flat_update_bundle(self):
        files = bundle_files(ROOT)
        self.assertIn("carrier_jump.py", files)
        self.assertIn("qt_carrier_jump.py", files)

    def test_settings_registration_and_geometry(self):
        blocks = ast.literal_eval(assignment("overlay.py", "BLOCKS", "OverlayManager"))
        meta = ast.literal_eval(assignment("hud_window.py", "OVERLAY_META"))
        for table in (blocks, meta, BLOCK_LABELS, DEFAULT_BLOCK_POSITIONS, CONTENT_OPTIONS):
            self.assertIn("carrier_jump", table)
        self.assertEqual(len({meta[key][0] for key in blocks}), len(blocks))
        self.assertEqual(preset_size("carrier_jump", "M"), (320, 190))
        settings = assignment("overlay.py", "DEFAULT_SETTINGS")
        defaults = {key.value: ast.literal_eval(value)
                    for key, value in zip(settings.keys, settings.values)
                    if isinstance(value, ast.Constant)}
        self.assertFalse(defaults["show_carrier_jump"])
        self.assertFalse(defaults["carrier_jump_locked"])

    def test_new_default_position_fits_screen_and_does_not_cover_old_blocks(self):
        x, y, width, height = DEFAULT_BLOCK_POSITIONS["carrier_jump"]
        self.assertLessEqual(x + width, 1920)
        self.assertLessEqual(y + height, 1080)
        for key, (other_x, other_y, other_w, other_h) in DEFAULT_BLOCK_POSITIONS.items():
            if key == "carrier_jump":
                continue
            self.assertFalse(min(x + width, other_x + other_w) > max(x, other_x)
                             and min(y + height, other_y + other_h) > max(y, other_y), key)

    def test_startup_context_restore_includes_schedule_cancel_and_confirmation(self):
        value = assignment("colonial_helper.py", "RESTORE_STATE_EVENTS", "ColonialHelperApp")
        restored = ast.literal_eval(value.args[0])
        for name in ("CarrierJumpRequest", "CarrierJumpCancelled", "CarrierLocation",
                     "CarrierJump", "CarrierStats", "Docked", "Undocked", "FSDJump"):
            self.assertIn(name, restored)

    def test_vector_stage_icons_cover_all_states_without_font_dependencies(self):
        from carrier_jump import PHASE_ORDER
        icons = ast.literal_eval(assignment("qt_carrier_jump.py", "PHASE_ICONS"))
        labels = ast.literal_eval(assignment("qt_carrier_jump.py", "PHASE_LABELS"))
        self.assertEqual(set(icons), set(labels))
        self.assertTrue(set(PHASE_ORDER) <= set(icons))
        self.assertEqual(len(set(icons.values())), len(icons))
        for phase, strokes in icons.items():
            self.assertTrue(strokes, phase)
            for stroke in strokes:
                self.assertGreaterEqual(len(stroke), 2, phase)
                for x, y in stroke:
                    self.assertTrue(0 <= x <= 20 and 0 <= y <= 20, phase)

    def test_visible_paint_uses_icons_not_phase_label_text_and_keeps_estimate_marker(self):
        tree = ast.parse((ROOT / "qt_carrier_jump.py").read_text(encoding="utf-8"))
        cls = next(n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == "CarrierJumpCanvas")
        methods = {n.name: n for n in cls.body if isinstance(n, ast.FunctionDef)}
        painted_names = {n.id for n in ast.walk(methods["paintEvent"]) if isinstance(n, ast.Name)}
        self.assertNotIn("PHASE_LABELS", painted_names)
        calls = [n.func.attr for n in ast.walk(methods["paintEvent"])
                 if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)]
        self.assertIn("_phase_icon", calls)
        self.assertIn("≈", [n.value for n in ast.walk(methods["paintEvent"]) if isinstance(n, ast.Constant)])
        tooltip_names = {n.id for n in ast.walk(methods["tick"]) if isinstance(n, ast.Name)}
        self.assertIn("PHASE_LABELS", tooltip_names)
        self.assertLess(ast.literal_eval(assignment("qt_carrier_jump.py", "INSTRUMENT_HEIGHT")), 138)

    def test_icon_tooltip_hit_testing_tracks_letterboxed_and_scaled_canvas(self):
        from carrier_jump import PHASE_ORDER
        from types import SimpleNamespace
        tree = ast.parse((ROOT / "qt_carrier_jump.py").read_text(encoding="utf-8"))
        cls = next(n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == "CarrierJumpCanvas")
        fn = next(n for n in cls.body if isinstance(n, ast.FunctionDef) and n.name == "_rail_phase_at")
        width = ast.literal_eval(assignment("qt_carrier_jump.py", "INSTRUMENT_WIDTH"))
        height = ast.literal_eval(assignment("qt_carrier_jump.py", "INSTRUMENT_HEIGHT"))
        rail_y = ast.literal_eval(assignment("qt_carrier_jump.py", "PHASE_RAIL_Y"))
        env = dict(PHASE_ORDER=PHASE_ORDER, INSTRUMENT_WIDTH=width, INSTRUMENT_HEIGHT=height, PHASE_RAIL_Y=rail_y)
        exec(compile(ast.Module(body=[fn], type_ignores=[]), "<real-hit-test>", "exec"), env)
        for w, h in ((170, 90), (300, 126), (380, 160), (320, 250), (700, 200)):
            canvas = SimpleNamespace(width=lambda: w, height=lambda: h)
            scale = min(w / width, h / height)
            for index, phase in enumerate(PHASE_ORDER):
                x = (w - width * scale) / 2 + (14 + index * 272 / (len(PHASE_ORDER) - 1)) * scale
                y = (h - height * scale) / 2 + rail_y * scale
                point = SimpleNamespace(x=lambda: x, y=lambda: y)
                self.assertEqual(env["_rail_phase_at"](canvas, point), phase)
            self.assertIsNone(env["_rail_phase_at"](canvas, SimpleNamespace(x=lambda: 0, y=lambda: 0)))

    def test_labels_exist_in_every_supported_translation(self):
        labels = ast.literal_eval(assignment("qt_carrier_jump.py", "PHASE_LABELS"))
        for locale in ("en", "de", "it", "ko", "zh", "ja"):
            translations = catalog(locale)
            for text in (*labels.values(), BLOCK_LABELS["carrier_jump"]):
                self.assertTrue(translations.get(text), (locale, text))


if __name__ == "__main__":
    unittest.main()
