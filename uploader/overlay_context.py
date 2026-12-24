"""Static overlay condition inputs. Pure projection, no Qt, file or network I/O.

Keep FC facts static here: their phase must be re-evaluated by the visibility
predicate even while a block is hidden and its own QTimer is stopped.
"""
from __future__ import annotations

import math
from collections.abc import Mapping
from ship_tracker import decode_status_flags


def _mapping(value):
    return value if isinstance(value, Mapping) else {}


def _number(value, default=0.0):
    try:
        result = float(value)
        return result if math.isfinite(result) and result >= 0 else default
    except (ValueError, TypeError, OverflowError):
        return default


def build_overlay_context(data=None, *, game_running=False, game_focused=False):
    data = _mapping(data)
    ship = _mapping(data.get("ship"))
    cargo = _mapping(data.get("cargo"))
    bio = _mapping(data.get("exobiology"))
    flags = ship.get("flags_list")
    if not flags and (ship.get("flags") or ship.get("flags2")):
        flags = decode_status_flags(int(_number(ship.get("flags"))), int(_number(ship.get("flags2"))))
    flags = list(flags) if isinstance(flags, (list, tuple, set, frozenset)) else []
    # An explicit zero is real data, not a reason to resurrect another source.
    count = ship.get("cargo_count") if ship.get("cargo_count") is not None else cargo.get("cargo_count")
    capacity = ship.get("cargo_capacity") if ship.get("cargo_capacity") is not None else cargo.get("cargo_capacity")
    return {
        "flags": flags,
        "docked": "Docked" in flags,
        "cargo_count": _number(count),
        "cargo_known": _number(count, None) is not None,
        "cargo_capacity": _number(capacity),
        "bio_signals": int(_number(bio.get("bio_signals"))),
        "route_total": int(_number(data.get("total"))),
        "route_visited": int(_number(data.get("visited"))),
        "at_carrier": bool(_mapping(data.get("carrier")).get("at_carrier")),
        "overheat": ship.get("overheat") is True,
        "carrier_jump": dict(_mapping(data.get("carrier_jump"))),
        "game_running": bool(data.get("game_running", game_running)),
        "game_focused": bool(data.get("game_focused", game_focused)),
    }
