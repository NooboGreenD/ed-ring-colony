"""Pure conditions plus actual manager/settings methods in a Qt-free AST harness."""
import ast
import copy
import json
import sys
import tempfile
import threading
import time
import unittest
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Dict, Optional
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from build_bundle import bundle_files
from i18n import catalog, set_locale, tr
from overlay_context import build_overlay_context
from overlay_layout import (AUTO_RULES, AUTO_RULE_LABELS, DEFAULT_BLOCK_POSITIONS,
                            auto_rule_matches, block_detached,
                            capture_layout_snapshot, apply_layout_snapshot)


def context(flags=(), **values):
    return build_overlay_context({"ship": {"flags_list": list(flags)}, "game_running": True, **values})


def manager_harness():
    tree = ast.parse((ROOT / "overlay.py").read_text(encoding="utf-8"))
    cls = next(n for n in tree.body if isinstance(n, ast.ClassDef) and n.name == "OverlayManager")
    names = {"update_context", "_refresh_game_context", "evaluate_block_visibility", "idle_timeout",
             "block_detached", "_hash_data", "set_auto_rule", "_update_loop"}
    body = [n for n in cls.body if isinstance(n, ast.FunctionDef) and n.name in names]
    body += [n for n in cls.body if isinstance(n, ast.Assign)
             and any(isinstance(t, ast.Name) and t.id == "BLOCKS" for t in n.targets)]
    shell = ast.ClassDef(name="Manager", bases=[], keywords=[], body=body, decorator_list=[])
    env = dict(Optional=Optional, Dict=Dict, Any=Any, time=time,
               AUTO_RULES=AUTO_RULES, build_overlay_context=build_overlay_context,
               auto_rule_matches=auto_rule_matches, block_detached=block_detached)
    exec(compile(ast.fix_missing_locations(ast.Module(body=[shell], type_ignores=[])), "<real-manager>", "exec"), env)
    obj = env["Manager"]()
    obj.settings = {"auto_rules_enabled": True, "hide_when_game_off": True}
    obj._context_state = {}
    obj._last_activity = time.monotonic()
    obj.game_state = lambda: SimpleNamespace(running=True, focused=True)
    obj.save_settings = mock.Mock()
    obj._notify_block = mock.Mock()
    obj._exobiology_fingerprint = lambda _: ""
    obj._footmap_fingerprint = lambda _: ""
    return obj


class RuleTests(unittest.TestCase):
    def test_exact_rule_catalog_unique_labels_all_locales_and_reverse_lookup(self):
        self.assertEqual(len(AUTO_RULES), 40)
        self.assertEqual(len(set(AUTO_RULES)), 40)
        self.assertEqual(set(AUTO_RULES), set(AUTO_RULE_LABELS))
        source = ast.parse((ROOT / "colonial_helper.py").read_text(encoding="utf-8"))
        cls = next(n for n in source.body if isinstance(n, ast.ClassDef) and n.name == "ColonialHelperApp")
        fn = next(n for n in cls.body if isinstance(n, ast.FunctionDef) and n.name == "_rule_key_by_label")
        env = dict(AUTO_RULE_LABELS=AUTO_RULE_LABELS, tr=tr)
        exec(compile(ast.Module(body=[fn], type_ignores=[]), "<real-reverse-lookup>", "exec"), env)
        self.addCleanup(set_locale, "ru")
        for lang in ("ru", "en", "de", "it", "ko", "zh", "ja"):
            set_locale(lang)
            labels = [tr(AUTO_RULE_LABELS[rule]) for rule in AUTO_RULES]
            self.assertEqual(len(set(labels)), 40, lang)
            for rule, label in zip(AUTO_RULES, labels):
                if lang != "ru":
                    self.assertIn(AUTO_RULE_LABELS[rule], catalog(lang))
                self.assertEqual(env["_rule_key_by_label"](None, label), rule)

    def test_all_rules_positive_cases(self):
        flags = {"docked":"Docked", "in_srv":"SRV", "on_foot":"OnFoot",
                 "in_ship":"MainShip", "in_fighter":"Fighter", "landed":"Landed",
                 "near_surface":"LatLong", "supercruise":"Supercruise", "normal_space":"MainShip",
                 "in_hyperspace":"FsdJump", "fsd_charging":"FsdCharging", "fsd_cooldown":"FsdCooldown",
                 "fuel_scooping":"Scooping", "hardpoints":"Hardpoints", "analysis_mode":"Analysis",
                 "in_danger":"Danger", "low_fuel":"LowFuel", "overheating":"Overheat"}
        cases = {rule: context([flag]) for rule, flag in flags.items()}
        cases.update(always={}, in_space=context(["MainShip"]), game_running=context(),
                     game_focused=context(game_focused=True), game_unfocused=context(game_focused=False),
                     foot_planet=context(["OnFoot", "FootPlanet"]), foot_station=context(["OnFoot", "FootHangar"]),
                     has_cargo=build_overlay_context({"cargo":{"cargo_count":5}}),
                     empty_cargo=build_overlay_context({"cargo":{"cargo_count":0}}),
                     cargo_space=build_overlay_context({"cargo":{"cargo_count":5,"cargo_capacity":10}}),
                     has_bio=build_overlay_context({"exobiology":{"bio_signals":2}}),
                     has_route=build_overlay_context({"total":3,"visited":3}),
                     route_pending=build_overlay_context({"total":3,"visited":2}),
                     at_carrier=build_overlay_context({"carrier":{"at_carrier":True}}))
        with mock.patch("carrier_jump.time.time", return_value=1000):
            for rule in AUTO_RULES:
                if rule.startswith("carrier_jump_"):
                    continue
                if rule == "never":
                    self.assertFalse(auto_rule_matches(rule, context()))
                else:
                    self.assertTrue(auto_rule_matches(rule, cases[rule]), rule)

    def test_empty_context_does_not_invent_new_conditions(self):
        for rule in AUTO_RULES:
            self.assertEqual(auto_rule_matches(rule, {}), rule == "always", rule)
        for unknown in ("future-rule", 42, {"custom":True}):
            self.assertTrue(auto_rule_matches(unknown, {}))

    def test_existing_ids_and_broad_in_space_semantics_are_unchanged(self):
        self.assertEqual(AUTO_RULES[:11], ("always","never","game_focused","docked","in_space",
                                          "in_srv","on_foot","has_cargo","has_bio","has_route","at_carrier"))
        self.assertTrue(auto_rule_matches("in_space", context(["Supercruise"])))
        self.assertFalse(auto_rule_matches("normal_space", context(["MainShip","Supercruise"])))
        self.assertTrue(auto_rule_matches("in_space", {"game_running":True}))
        self.assertFalse(auto_rule_matches("normal_space", {"game_running":True}))

    def test_normal_flight_and_vehicle_modes_are_not_confused(self):
        for excluded in ("Docked","Landed","Supercruise","FsdJump","SRV","OnFoot"):
            self.assertFalse(auto_rule_matches("normal_space", context(["MainShip", excluded])), excluded)
        self.assertFalse(auto_rule_matches("in_ship", context(["MainShip", "Fighter"])))
        self.assertFalse(auto_rule_matches("in_fighter", context(["Fighter", "OnFoot"])))
        self.assertFalse(auto_rule_matches("foot_planet", context(["FootPlanet"])))
        self.assertFalse(auto_rule_matches("foot_station", context(["OnFoot", "FootPlanet"])))
        self.assertTrue(auto_rule_matches("in_danger", context(["Interdicted"])))
        self.assertTrue(auto_rule_matches("overheating", context(overheat=True, ship={"overheat":True})))

    def test_new_ship_conditions_do_not_match_stale_flags_after_game_exit(self):
        for rule, flag in (("in_ship","MainShip"),("supercruise","Supercruise"),
                           ("in_danger","Danger"),("overheating","Overheat"),
                           ("foot_planet","OnFoot")):
            self.assertFalse(auto_rule_matches(rule, context([flag], game_running=False)), rule)

    def test_cargo_unknown_empty_full_and_zero_does_not_resurrect_old_source(self):
        self.assertFalse(auto_rule_matches("empty_cargo", build_overlay_context({})))
        self.assertFalse(auto_rule_matches("cargo_space", build_overlay_context({"cargo":{"cargo_capacity":10}})))
        data = {"ship":{"cargo_count":0,"cargo_capacity":0},"cargo":{"cargo_count":20,"cargo_capacity":30}}
        ctx = build_overlay_context(data)
        self.assertEqual(ctx["cargo_count"], 0)
        self.assertTrue(auto_rule_matches("empty_cargo", ctx))
        self.assertFalse(auto_rule_matches("has_cargo", ctx))
        self.assertFalse(auto_rule_matches("cargo_space", ctx))
        self.assertFalse(auto_rule_matches("cargo_space", build_overlay_context({"cargo":{"cargo_count":10,"cargo_capacity":10}})))

    def test_context_decodes_both_raw_flag_words_and_preserves_input(self):
        data = {"ship":{"flags":(1 << 24)|(1 << 17), "flags2":(1 << 0)|(1 << 4)},"total":10,"visited":3}
        original = copy.deepcopy(data)
        ctx = build_overlay_context(data, game_running=True)
        self.assertIn("MainShip", ctx["flags"])
        self.assertTrue(auto_rule_matches("fsd_charging", ctx))
        self.assertTrue(auto_rule_matches("foot_planet", ctx))
        self.assertTrue(auto_rule_matches("route_pending", ctx))
        self.assertEqual(data, original)
        self.assertFalse(auto_rule_matches("route_pending", build_overlay_context({"total":3,"visited":3})))

    def test_malformed_optional_inputs_do_not_break_visibility(self):
        for invalid in (None, "bad", [], float("nan"), float("inf"), -1):
            ctx = build_overlay_context({"ship":{"cargo_count":invalid,"flags":invalid},
                                         "exobiology":invalid,"total":invalid,"carrier_jump":invalid})
            for rule in AUTO_RULES:
                self.assertIsInstance(auto_rule_matches(rule, ctx), bool)
        self.assertFalse(auto_rule_matches("carrier_jump_active", {"carrier_jump":"invalid"}))


class ManagerConditionTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.make_manager = staticmethod(manager_harness)

    def test_hidden_fc_conditions_transition_without_journal_changes_or_widget_timer(self):
        obj = self.make_manager()
        # There are no widgets or live timers in this harness at all.
        data = {"carrier_jump":{"status":"arrived","arrived_at":1000}, "game_running":True}
        obj.update_context(data)
        obj.settings.update(carrier_jump_auto_rule="carrier_jump_cooldown", route_auto_rule="carrier_jump_ready")
        initial = copy.deepcopy(obj._context_state)
        with mock.patch("carrier_jump.time.time", return_value=1100):
            shown = obj.evaluate_block_visibility()
            self.assertTrue(shown["carrier_jump"])
            self.assertFalse(shown["route"])
        with mock.patch("carrier_jump.time.time", return_value=1300):
            shown = obj.evaluate_block_visibility()
            self.assertFalse(shown["carrier_jump"])
            self.assertTrue(shown["route"])
        self.assertEqual(obj._context_state, initial)

    def test_each_fc_rule_matches_only_its_expected_phases(self):
        cases = {
            "carrier_jump_active": ({"status":"scheduled","requested_at":0,"departure_at":1000}, 1100, True),
            "carrier_jump_preparing": ({"status":"scheduled","requested_at":0,"departure_at":1000}, 500, True),
            "carrier_jump_lockdown": ({"status":"scheduled","requested_at":0,"departure_at":1000}, 850, True),
            "carrier_jump_transit": ({"status":"scheduled","requested_at":0,"departure_at":1000}, 1025, True),
            "carrier_jump_waiting": ({"status":"scheduled","requested_at":0,"departure_at":1000}, 1100, True),
            "carrier_jump_cooldown": ({"status":"arrived","arrived_at":1000}, 1100, True),
            "carrier_jump_ready": ({"status":"arrived","arrived_at":1000}, 1300, True),
        }
        self.assertEqual(set(cases), {rule for rule in AUTO_RULES if rule.startswith("carrier_jump_")})
        for rule, (snapshot, now, expected) in cases.items():
            with mock.patch("carrier_jump.time.time", return_value=now):
                self.assertEqual(auto_rule_matches(rule, {"carrier_jump":snapshot}), expected, rule)
                self.assertFalse(auto_rule_matches(rule, {"carrier_jump":{"status":"cancelled"}}), rule)
        with mock.patch("carrier_jump.time.time", return_value=1100):
            self.assertFalse(auto_rule_matches("carrier_jump_cooldown", {"carrier_jump":cases["carrier_jump_active"][0]}))
            self.assertFalse(auto_rule_matches("carrier_jump_preparing", {"carrier_jump":{"status":"scheduled"}}))

    def test_global_visibility_manual_choice_idle_and_detachment_remain_authoritative(self):
        obj = self.make_manager()
        obj.update_context({"carrier_jump":{"status":"arrived","arrived_at":1000},"game_running":True})
        obj.settings.update(carrier_jump_auto_rule="carrier_jump_cooldown", show_carrier_jump=False)
        with mock.patch("carrier_jump.time.time", return_value=1100):
            self.assertFalse(obj.evaluate_block_visibility()["carrier_jump"])
            obj.settings["show_carrier_jump"] = True
            self.assertFalse(obj.evaluate_block_visibility(game_visible=False)["carrier_jump"])
            obj.settings["carrier_jump_detached"] = True
            self.assertTrue(obj.evaluate_block_visibility(game_visible=False, detached_visible=True)["carrier_jump"])
            obj.settings["idle_timeout"] = 30
            obj._last_activity -= 60
            self.assertFalse(obj.evaluate_block_visibility()["carrier_jump"])
            obj.settings["idle_timeout"] = 0
            obj.settings["auto_rules_enabled"] = False
            self.assertTrue(obj.evaluate_block_visibility()["carrier_jump"])

    def test_game_context_refresh_is_live_even_without_new_payload_or_repaint(self):
        obj = self.make_manager()
        obj.settings.update(hide_when_game_off=False, route_auto_rule="game_running", ship_auto_rule="game_unfocused")
        obj.update_context({"ship":{"flags_list":["MainShip"]}})
        activity = obj._last_activity
        obj._refresh_game_context(SimpleNamespace(running=True, focused=False))
        self.assertTrue(obj.evaluate_block_visibility()["ship"])
        obj._refresh_game_context(SimpleNamespace(running=False, focused=False))
        shown = obj.evaluate_block_visibility()
        self.assertFalse(shown["route"])
        self.assertFalse(shown["ship"])
        self.assertEqual(obj._last_activity, activity)
        obj.settings["hide_when_game_off"] = True
        self.assertFalse(any(obj.evaluate_block_visibility().values()))

    def test_real_update_loop_refreshes_game_before_visibility_and_without_data_changes(self):
        obj = self.make_manager()
        obj.settings.update(hide_when_game_off=False, attach_to_game=False, route_auto_rule="game_running",
                            ship_auto_rule="game_unfocused")
        obj._stop = mock.Mock()
        # The same data hash in two live iterations, then game exit skips data.
        obj._stop.is_set.side_effect = [False, False, False, True]
        obj.game_state = mock.Mock(side_effect=[SimpleNamespace(running=True, focused=True),
                                               SimpleNamespace(running=True, focused=False),
                                               SimpleNamespace(running=False, focused=False)])
        obj.master = SimpleNamespace(after=lambda _, fn: fn())
        obj._own_overlay_in_focus = lambda: False
        obj.apply_anchors = mock.Mock()
        obj.mark_activity = mock.Mock()
        obj._update_callback = mock.Mock(return_value={})
        obj._apply_update = mock.Mock()
        obj._log_lock = threading.Lock()
        obj._pending_logs = []
        views = []
        obj._set_all_visibility = lambda show: views.append(obj.evaluate_block_visibility(game_visible=show))
        with mock.patch.object(time, "sleep"):
            obj._update_loop()
        self.assertEqual([(v["route"], v["ship"]) for v in views], [(True, False), (True, True), (False, False)])
        self.assertEqual(obj._apply_update.call_count, 1)
        self.assertEqual(obj._update_callback.call_count, 2)
        self.assertEqual(obj.game_state.call_count, 3)

    def test_static_condition_changes_invalidate_hash_but_clock_progress_does_not(self):
        obj = self.make_manager()
        for first, second in (({"ship":{"cargo_count":1,"cargo_capacity":2}}, {"ship":{"cargo_count":1,"cargo_capacity":1}}),
                              ({"ship":{"overheat":False}}, {"ship":{"overheat":True}}),
                              ({"ship":{"flags_list":[]}}, {"ship":{"flags_list":["LowFuel"]}})):
            self.assertNotEqual(obj._hash_data(first), obj._hash_data(second))
        data = {"carrier_jump":{"status":"arrived","arrived_at":1000}}
        with mock.patch("carrier_jump.time.time", return_value=1100):
            before = obj._hash_data(data)
        with mock.patch("carrier_jump.time.time", return_value=1300):
            self.assertEqual(obj._hash_data(data), before)

    def test_all_rules_validate_save_notify_and_round_trip_in_profiles(self):
        obj = self.make_manager()
        for rule in AUTO_RULES:
            obj.set_auto_rule("carrier_jump", rule)
            self.assertEqual(obj.settings["carrier_jump_auto_rule"], rule)
            obj._notify_block.assert_called_with("carrier_jump", "auto_rule", rule)
            snapshot = capture_layout_snapshot(obj.settings, {}, ("carrier_jump",))
            restored = {}
            apply_layout_snapshot(restored, snapshot, ("carrier_jump",))
            self.assertEqual(restored["carrier_jump_auto_rule"], rule)
        obj.set_auto_rule("route", "unsupported")
        self.assertEqual(obj.settings["route_auto_rule"], "always")

    def test_all_rules_survive_real_config_writer_and_loader(self):
        tree = ast.parse((ROOT / "overlay.py").read_text(encoding="utf-8"))
        funcs = [n for n in tree.body if isinstance(n, ast.FunctionDef)
                 and n.name in ("save_overlay_settings", "load_overlay_settings")]
        env = dict(Path=Path, DEFAULT_SETTINGS={"auto_rules_enabled":False},
                   migrate_overlay_settings=lambda merged, stored: merged,
                   LEGACY_OVERLAY_KEYS=(), DEFAULT_BLOCK_POSITIONS=DEFAULT_BLOCK_POSITIONS,
                   BLOCK_OVERRIDE_SUFFIXES=())
        exec(compile(ast.Module(body=funcs, type_ignores=[]), "<real-settings>", "exec"), env)
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "config.json"
            path.write_text(json.dumps({"unrelated":"preserve"}), encoding="utf-8")
            for rule in AUTO_RULES:
                env["save_overlay_settings"](path, {"carrier_jump_auto_rule":rule,"auto_rules_enabled":True})
                settings = env["load_overlay_settings"](path)
                self.assertEqual(settings["carrier_jump_auto_rule"], rule)
                self.assertTrue(settings["auto_rules_enabled"])
                self.assertEqual(json.loads(path.read_text())["unrelated"], "preserve")

    def test_new_pure_projection_is_in_update_bundle(self):
        self.assertIn("overlay_context.py", bundle_files(ROOT))


if __name__ == "__main__":
    unittest.main()
