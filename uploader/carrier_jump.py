"""Journal-only FC jump instrument state. No Qt, I/O, polling or inferred arrivals."""
from __future__ import annotations

import math
import threading
import time
from datetime import datetime, timezone
from typing import Mapping


def timestamp(value) -> float | None:
    try:
        parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if parsed.tzinfo is None:
            return None
        result = parsed.astimezone(timezone.utc).timestamp()
        return result if math.isfinite(result) else None
    except (ValueError, TypeError, OverflowError):
        return None


def _id(value) -> int:
    try:
        return max(0, int(value or 0))
    except (ValueError, TypeError, OverflowError):
        return 0


class CarrierJumpTracker:
    """Kept separately from cargo/server snapshots so they cannot undo a cancellation.

    The existing CarrierTracker feeds the same journal stream here, including
    startup's bounded context restore. Per-carrier ordering makes replay idempotent.
    Prefer jump context of the boarded carrier, then the owner's carrier,
    then the most recently requested known jump. Keep selected-carrier terminal
    states visible instead of switching to an unrelated stale request.
    """

    EVENTS = frozenset({"CarrierStats", "CarrierNameChanged", "CarrierBuy",
                        "CarrierJumpRequest", "CarrierJumpCancelled", "CarrierLocation",
                        "CarrierJump", "Docked", "Location",
                        "Undocked", "FSDJump"})

    def __init__(self):
        self._lock = threading.RLock()
        self.reset()

    def reset(self):
        with self._lock:
            self._carriers = {}
            self._own = 0
            self._own_at = float("-inf")
            self._aboard = 0
            self._pilot_at = float("-inf")

    def handle(self, event: Mapping) -> bool:
        if not isinstance(event, Mapping) or event.get("event") not in self.EVENTS:
            return False
        at = timestamp(event.get("timestamp"))
        if at is None:
            return False
        with self._lock:
            return self._handle(event, at)

    def _handle(self, event, at):
        name = event.get("event")
        station_event = name in ("Docked", "Location", "CarrierJump")
        carrier_id = _id(event.get("MarketID") if station_event else event.get("CarrierID"))
        if name in ("Undocked", "FSDJump") or station_event:
            if at >= self._pilot_at:
                self._pilot_at = at
                self._aboard = (carrier_id if station_event and
                                event.get("StationType") in ("FleetCarrier", "SquadronCarrier")
                                and (name != "Location" or event.get("Docked") is True)
                                else 0)
        if not carrier_id or name in ("Undocked", "FSDJump"):
            return False
        if station_event and event.get("StationType") not in ("FleetCarrier", "SquadronCarrier"):
            return False
        if name == "CarrierJumpRequest" and not str(event.get("SystemName") or "").strip():
            return False
        state = self._carriers.setdefault(carrier_id, {
            "carrier_id": carrier_id, "name": "", "callsign": "", "origin": "",
            "destination": "", "body": "", "system": "", "status": "idle",
            "requested_at": None, "departure_at": None, "updated_at": float("-inf"),
        })
        if at < state["updated_at"]:
            return False
        request_key = (at, event.get("SystemName"), event.get("DepartureTime"))
        if name == "CarrierJumpRequest" and state.get("_request_key") == request_key:
            return False
        state["updated_at"] = at
        if event.get("Callsign"):
            state["callsign"] = str(event["Callsign"])
        if name in ("CarrierStats", "CarrierNameChanged", "CarrierBuy") and event.get("Name"):
            state["name"] = str(event["Name"])
        if station_event and event.get("StationName") and not state["name"]:
            state["name"] = str(event["StationName"])
        if (name == "CarrierBuy" or (name == "CarrierStats" and event.get("CarrierType") != "SquadronCarrier")) and at >= self._own_at:
            self._own = carrier_id
            self._own_at = at
        if name == "CarrierBuy" and event.get("Location"):
            state["system"] = str(event["Location"])
            state["origin"] = state["system"]
        if name == "CarrierJumpRequest":
            destination = str(event.get("SystemName") or "").strip()
            state["_request_key"] = request_key
            state.update(status="scheduled", origin=state["system"], destination=destination,
                         body=str(event.get("Body") or ""), requested_at=at,
                         departure_at=timestamp(event.get("DepartureTime")))
        elif name == "CarrierJumpCancelled":
            state.update(status="cancelled", departure_at=None)
        elif name in ("CarrierLocation", "CarrierJump", "Docked", "Location"):
            system = str(event.get("StarSystem") or "").strip()
            if system:
                # A location at the departure point before launch is not arrival.
                scheduled = state["status"] == "scheduled"
                departed = state["departure_at"] is not None and at >= state["departure_at"]
                matches = system.casefold() == state["destination"].casefold()
                intersystem = bool(state["origin"]) and state["origin"].casefold() != system.casefold()
                # CarrierLocation has no proof of reaching a particular orbit
                # within the same system. Require an explicit CarrierJump then.
                if scheduled and matches and (name == "CarrierJump" or
                                              (name == "CarrierLocation" and departed and intersystem)):
                    state.update(status="arrived", departure_at=None)
                state["system"] = system
                if state["status"] == "idle":
                    state["origin"] = system
        return True

    def snapshot(self) -> dict:
        """Static facts only: countdown must not invalidate every other HUD block."""
        with self._lock:
            states = list(self._carriers.values())
            pending = [s for s in states if s["status"] == "scheduled"]
            if not states:
                return {}
            # Keep a cancellation/arrival of the selected carrier visible rather
            # than replacing it with another carrier's old unresolved request.
            relevant = [s for s in states if s["carrier_id"] in (self._aboard, self._own)
                        and s["status"] != "idle"]
            pool = relevant or pending or states
            state = max(pool, key=lambda s: (s["carrier_id"] == self._aboard,
                                             s["carrier_id"] == self._own,
                                             s["updated_at"]))
            return {key: value for key, value in state.items() if not key.startswith("_")}


def jump_view(state: Mapping | None, now: float | None = None) -> dict:
    """Pure display projection; a clock reaching zero NEVER confirms a jump."""
    state = dict(state or {})
    now = time.time() if now is None else now
    status = state.get("status", "idle") if state else "unknown"
    remaining = None
    progress = None
    if status == "scheduled":
        departure = state.get("departure_at")
        requested = state.get("requested_at")
        if (isinstance(departure, (float, int)) and math.isfinite(departure)
                and (requested is None or departure > requested)):
            remaining = max(0, math.ceil(departure - now))
            if now >= departure:
                status = "awaiting"
            if isinstance(requested, (float, int)) and departure > requested:
                progress = min(1.0, max(0.0, (now - requested) / (departure - requested)))
        else:
            status = "unscheduled"
    timer = "—"
    if remaining is not None:
        hours, rem = divmod(remaining, 3600)
        minutes, seconds = divmod(rem, 60)
        timer = f"{hours:d}:{minutes:02d}:{seconds:02d}" if hours else f"{minutes:02d}:{seconds:02d}"
    return {**state, "phase": status, "remaining": remaining,
            "progress": progress, "timer": timer}
