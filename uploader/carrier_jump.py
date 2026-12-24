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


# Standard Drake timeline, NOT journal-reported sub-stage transitions. Busy
# servers can delay it. Estimates never confirm an arrival or actual readiness.
LOCKDOWN_SECONDS = 200
TRANSIT_SECONDS = 70
COOLDOWN_SECONDS = 300
# phase, seconds remaining until departure at which this stage starts
PREFLIGHT_STAGES = (("committed", 600), ("lockdown", LOCKDOWN_SECONDS),
                    ("securing", 135), ("powering", 60),
                    ("initiating", 30), ("countdown", 10))
TRANSIT_STAGES = (("entering", 0, 20), ("traversing", 20, 40),
                  ("exiting", 40, TRANSIT_SECONDS))
PHASE_ORDER = ("scheduled", "committed", "lockdown", "securing", "powering",
               "initiating", "countdown", "entering", "traversing", "exiting",
               "cooldown", "ready")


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
        carrier_station = event.get("StationType") in ("FleetCarrier", "SquadronCarrier")
        compact_arrival = (name == "CarrierJump" and not event.get("StationType")
                           and carrier_id in self._carriers)
        if name in ("Undocked", "FSDJump") or station_event:
            if at >= self._pilot_at:
                self._pilot_at = at
                self._aboard = (carrier_id if station_event and
                                (carrier_station or compact_arrival)
                                and (name != "Location" or event.get("Docked") is True)
                                else 0)
        if not carrier_id or name in ("Undocked", "FSDJump"):
            return False
        # Compact arrival records need carrier identity established by context.
        if station_event and not (carrier_station or compact_arrival):
            return False
        if name == "CarrierJumpRequest" and not str(event.get("SystemName") or "").strip():
            return False
        state = self._carriers.setdefault(carrier_id, {
            "carrier_id": carrier_id, "name": "", "callsign": "", "origin": "",
            "destination": "", "body": "", "system": "", "status": "idle",
            "requested_at": None, "departure_at": None, "arrived_at": None,
            "arrival_estimated": False, "updated_at": float("-inf"),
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
                         departure_at=timestamp(event.get("DepartureTime")),
                         arrived_at=None, arrival_estimated=False)
        elif name == "CarrierJumpCancelled":
            state.update(status="cancelled", departure_at=None,
                         arrived_at=None, arrival_estimated=False)
        elif name in ("CarrierLocation", "CarrierJump", "Docked", "Location"):
            system = str(event.get("StarSystem") or "").strip()
            if system:
                # A location at the departure point before launch is not arrival.
                scheduled = state["status"] == "scheduled"
                departed = (state["departure_at"] is not None and state["requested_at"] is not None
                            and state["departure_at"] > state["requested_at"]
                            and at >= state["departure_at"])
                matches = system.casefold() == state["destination"].casefold()
                intersystem = bool(state["origin"]) and state["origin"].casefold() != system.casefold()
                # CarrierLocation has no proof of reaching a particular orbit
                # within the same system. Require an explicit CarrierJump then.
                if name == "CarrierJump":
                    # This event itself confirms a jump even when the owner’s
                    # request is absent (e.g. a passenger’s journal). Its UTC
                    # timestamp, NOT replay time, anchors estimated cooling.
                    if scheduled and not matches:
                        state["body"] = ""
                    state.update(status="arrived", destination=system,
                                 arrived_at=at, arrival_estimated=False)
                elif scheduled and matches and name == "CarrierLocation" and departed and intersystem:
                    # A later login establishes location but not the actual
                    # arrival instant. Never restart a full cooldown on login.
                    state.update(status="arrived", arrival_estimated=True,
                                 arrived_at=min(at, state["departure_at"] + TRANSIT_SECONDS))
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


def _finite(value):
    return isinstance(value, (float, int)) and not isinstance(value, bool) and math.isfinite(value)


def _clock(seconds):
    hours, rem = divmod(max(0, math.ceil(seconds)), 3600)
    minutes, seconds = divmod(rem, 60)
    return f"{hours:d}:{minutes:02d}:{seconds:02d}" if hours else f"{minutes:02d}:{seconds:02d}"


def jump_view(state: Mapping | None, now: float | None = None) -> dict:
    """Project a whole cycle without mutating journal facts.

    Timed sub-stages and cooldown/readiness are estimates. Without arrival
    evidence a departed schedule ends at 'awaiting', NEVER at cooldown/ready.
    """
    state = dict(state or {})
    now = time.time() if now is None else now
    phase = state.get("status", "idle") if state else "unknown"
    remaining = progress = phase_start = phase_end = None
    estimated = False
    departure = state.get("departure_at")
    requested = state.get("requested_at")
    if phase == "scheduled":
        if _finite(departure) and (not _finite(requested) or departure > requested):
            remaining = max(0, departure - now)
            if _finite(requested):
                progress = min(1.0, max(0.0, (now - requested) / (departure - requested)))
            phase_start, phase_end = requested, departure - 600
            for index, (candidate, lead) in enumerate(PREFLIGHT_STAGES):
                if now >= departure - lead:
                    phase = candidate
                    phase_start = max(requested, departure - lead) if _finite(requested) else departure - lead
                    next_lead = PREFLIGHT_STAGES[index + 1][1] if index + 1 < len(PREFLIGHT_STAGES) else 0
                    phase_end = departure - next_lead
                    estimated = True
            if now >= departure:
                phase, remaining, phase_start, phase_end = "awaiting", 0, None, None
                for candidate, begin, end in TRANSIT_STAGES:
                    if departure + begin <= now < departure + end:
                        phase, phase_start, phase_end = candidate, departure + begin, departure + end
                        remaining = phase_end - now
                        break
                estimated = phase != "awaiting"
        else:
            phase = "unscheduled"
    elif phase == "arrived":
        arrival = state.get("arrived_at")
        if _finite(arrival):
            phase_start, phase_end = arrival, arrival + COOLDOWN_SECONDS
            remaining = max(0, phase_end - now)
            phase = "cooldown" if now < phase_end else "ready"
            estimated = True  # Journal has no drive-ready/cooldown-ended event.
            progress = min(1.0, max(0.0, (now - arrival) / COOLDOWN_SECONDS))
    phase_progress = None
    if _finite(phase_start) and _finite(phase_end) and phase_end > phase_start:
        phase_progress = min(1.0, max(0.0, (now - phase_start) / (phase_end - phase_start)))
    stage_remaining = max(0, phase_end - now) if _finite(phase_end) else None
    # A compact phase rail, separate from both the big countdown and journal status.
    stage_index = PHASE_ORDER.index(phase) if phase in PHASE_ORDER else None
    if phase == "awaiting":
        stage_index = PHASE_ORDER.index("exiting")
    ticking = phase in PHASE_ORDER and phase != "ready"
    return {**state, "phase": phase, "remaining": math.ceil(remaining) if remaining is not None else None,
            "progress": progress, "phase_progress": phase_progress, "stage_index": stage_index,
            "phase_remaining": math.ceil(stage_remaining) if stage_remaining is not None else None,
            "estimated": estimated, "ticking": ticking,
            "timer": _clock(remaining) if remaining is not None else "—"}
