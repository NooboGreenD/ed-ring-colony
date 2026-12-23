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

    def test_labels_exist_in_every_supported_translation(self):
        labels = ast.literal_eval(assignment("qt_carrier_jump.py", "PHASE_LABELS"))
        for locale in ("en", "de", "it", "ko", "zh", "ja"):
            translations = catalog(locale)
            for text in (*labels.values(), BLOCK_LABELS["carrier_jump"]):
                self.assertTrue(translations.get(text), (locale, text))


if __name__ == "__main__":
    unittest.main()
