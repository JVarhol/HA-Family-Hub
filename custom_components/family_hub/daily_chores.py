"""Daily chores (2026.11.3.11): load up the chores, and each person is dealt their amount every day.

A grown-up sets, per person, how much they get each day: a number of chores (1-20) or a number of minutes (5-600).
Every day at the deal time (07:00 by default) Family Hub tops each person up to that amount from:

- their own bin: chores assigned to them with ``in_bin`` on, which wait there until they're dealt, and
- the shared Chore Bin: chores no one is assigned to yet (they're claimed for the person).

The most urgent come first: important chores, then chores with a due date (soonest first, overdue at the top), then
their own bin before the shared one, then the oldest. People take turns, one chore at a time, so the shared bin is
split fairly. A dealt chore that isn't finished stays theirs and counts toward the next day's amount. Minutes use each
chore's ``estimate_minutes`` (a chore without one counts as ``DEFAULT_ESTIMATE`` minutes); someone with nothing dealt
always gets at least one chore even if it's longer than their minutes. Someone who's away today isn't dealt anything.

Settings live in their own store (``family_hub_daily_chores_<entry>``):
``{"time": "07:00", "time_weekend": "09:00" or None, "people": {uid: {"mode": "off" | "count" | "minutes", "amount": int}}, "last_deal": "YYYY-MM-DD"}``.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime
from typing import Any, Optional

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import chore_engine
from .const import (
    CHORE_ASSIGNMENT_MODE_DIRECT,
    CHORE_BIN_SENTINEL,
    CHORE_KEY_IMPORTANT,
    CHORE_KEY_IN_PROGRESS,
    CHORE_STATUS_OPEN,
    PERMISSION_ASSIGN,
)

_LOGGER = logging.getLogger(__name__)

DOMAIN = "family_hub"
STORE_VERSION = 1
MODES = ("off", "count", "minutes")
NUDGE_LEVELS = ("off", "gentle", "more")
DEFAULT_NUDGE_UNTIL = "20:00"
DEFAULT_TIME = "07:00"
DEFAULT_ESTIMATE = 10
MAX_COUNT = 20
MAX_MINUTES = 600
_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")


# -- settings ------------------------------------------------------------------------------------------------------
NUDGE_VIA = ("both", "phone", "companion")


def normalize_person(raw: Any) -> dict[str, Any]:
    r = raw if isinstance(raw, dict) else {}
    mode = r.get("mode") if r.get("mode") in MODES else "off"
    try:
        amount = int(r.get("amount") or 0)
    except (TypeError, ValueError):
        amount = 0
    if mode == "count":
        amount = max(1, min(MAX_COUNT, amount or 2))
    elif mode == "minutes":
        amount = max(5, min(MAX_MINUTES, amount or 30))
    else:
        amount = 0
    # 2026.11.3.12: gentle nudges about their dealt chores (see nudges.py)
    nudge = r.get("nudge") if r.get("nudge") in NUDGE_LEVELS else "off"
    out = {"mode": mode, "amount": amount, "nudge": nudge}
    # 2026.12.1.2: set from their own profile too - their own "no nudges after" (None = the house's) and where nudges go
    until = r.get("nudge_until")
    if isinstance(until, str) and _TIME_RE.match(until):
        out["nudge_until"] = until
    if r.get("nudge_via") in NUDGE_VIA and r.get("nudge_via") != "both":
        out["nudge_via"] = r.get("nudge_via")
    return out


def normalize(raw: Any) -> dict[str, Any]:
    r = raw if isinstance(raw, dict) else {}
    t = r.get("time") if isinstance(r.get("time"), str) and _TIME_RE.match(r.get("time")) else DEFAULT_TIME
    people = {str(u): normalize_person(p) for u, p in (r.get("people") or {}).items() if u}
    until = r.get("nudge_until") if isinstance(r.get("nudge_until"), str) and _TIME_RE.match(r.get("nudge_until")) else DEFAULT_NUDGE_UNTIL
    tw = r.get("time_weekend")
    return {
        "time": t,
        # 2026.11.3.13: Saturdays and Sundays can have their own deal time (None = the same as weekdays)
        "time_weekend": tw if isinstance(tw, str) and _TIME_RE.match(tw) else None,
        "people": {u: p for u, p in people.items() if p["mode"] != "off"},
        "last_deal": r.get("last_deal") if isinstance(r.get("last_deal"), str) else None,
        "nudge_until": until,
        # per person, today's nudges (see nudges.py) - kept with the settings so a restart doesn't repeat them
        "nudge_state": r.get("nudge_state") if isinstance(r.get("nudge_state"), dict) else {},
    }


def deal_time_for(config: dict[str, Any], day: Any) -> str:
    """The deal time for that day: the weekend one on Saturday and Sunday, if there is one."""
    if day.weekday() >= 5 and config.get("time_weekend"):
        return config["time_weekend"]
    return config.get("time") or DEFAULT_TIME


# -- which chores ----------------------------------------------------------------------------------------------------
def estimate(chore: dict[str, Any]) -> int:
    return int(chore.get("estimate_minutes") or 0) or DEFAULT_ESTIMATE


def is_waiting(chore: dict[str, Any]) -> bool:
    """In its person's own bin, not dealt yet - the cards keep it out of their list until it's dealt."""
    return chore_engine.is_waiting_in_bin(chore)


def _in_shared_bin(chore: dict[str, Any]) -> bool:
    return chore.get("assigned_to") == CHORE_BIN_SENTINEL and chore.get("status") == CHORE_STATUS_OPEN and not chore.get(CHORE_KEY_IN_PROGRESS)


def _due(chore: dict[str, Any]) -> Optional[datetime]:
    return chore_engine._parse_dt(chore.get("due_date"))  # noqa: SLF001 - the same parsing the engine uses


def priority(chore: dict[str, Any], own: bool) -> tuple:
    """Most urgent first: important, then a due date (soonest), then their own bin, then the oldest."""
    due = _due(chore)
    return (
        0 if chore.get(CHORE_KEY_IMPORTANT) else 1,
        0 if due else 1,
        due.timestamp() if due else 0,
        0 if own else 1,
        str(chore.get("created_at") or ""),
        str(chore.get("id")),
    )


def candidates(chores: dict[str, dict[str, Any]], uid: str) -> list[dict[str, Any]]:
    own = [c for c in chores.values() if is_waiting(c) and c.get("assigned_to") == uid]
    shared = [c for c in chores.values() if _in_shared_bin(c)]
    return sorted(own + shared, key=lambda c: priority(c, c.get("assigned_to") == uid))


def load_today(chores: dict[str, dict[str, Any]], uid: str, today: str) -> tuple[int, int]:
    """(chores, minutes) already theirs from dealing: dealt today (done or not) plus anything dealt before and not done."""
    n = mins = 0
    for c in chores.values():
        if c.get("assigned_to") != uid or not c.get("dealt_on"):
            continue
        if c["dealt_on"] == today or c.get("status") == CHORE_STATUS_OPEN:
            n += 1
            mins += estimate(c)
    return n, mins


def deal(
    chores: dict[str, dict[str, Any]],
    hass: Optional[HomeAssistant],
    config: dict[str, Any],
    now: Optional[datetime] = None,
    only: Optional[str] = None,
    is_away=None,
) -> list[tuple[str, dict[str, Any]]]:
    """Top everyone (or just ``only``) up to their amount. Returns [(uid, chore)] in the order they were dealt."""
    now = now or dt_util.now()
    today = dt_util.as_local(now).date().isoformat() if now.tzinfo else now.date().isoformat()
    people = {u: p for u, p in (config.get("people") or {}).items() if p.get("mode") in ("count", "minutes") and (only is None or u == only)}
    state: dict[str, list[int]] = {}
    for uid in people:
        if is_away is not None and is_away(uid, now):
            continue
        state[uid] = list(load_today(chores, uid, today))
    dealt: list[tuple[str, dict[str, Any]]] = []
    taken: set[str] = set()

    def wants(uid: str) -> bool:
        p, (n, mins) = people[uid], state[uid]
        return n < p["amount"] if p["mode"] == "count" else mins < p["amount"]

    def fits(uid: str, chore: dict[str, Any]) -> bool:
        p, (n, mins) = people[uid], state[uid]
        if p["mode"] == "count":
            return True
        return n == 0 or mins + estimate(chore) <= p["amount"]

    # take turns: whoever has the least so far goes next, one chore at a time
    while True:
        waiting = [u for u in state if wants(u)]
        if not waiting:
            break
        progressed = False
        for uid in sorted(waiting, key=lambda u: (state[u][0], u)):
            if not wants(uid):
                continue
            pick = next((c for c in candidates(chores, uid) if c["id"] not in taken and fits(uid, c)), None)
            if pick is None:
                state.pop(uid, None)  # nothing left that fits them
                continue
            taken.add(pick["id"])
            if pick.get("assigned_to") == CHORE_BIN_SENTINEL:
                pick["assigned_to"] = uid
            pick["dealt_on"] = today
            pick[chore_engine.CHORE_KEY_UPDATED_AT] = chore_engine._now_iso()  # noqa: SLF001
            state[uid][0] += 1
            state[uid][1] += estimate(pick)
            dealt.append((uid, pick))
            progressed = True
            if hass is not None:
                chore_engine._fire_chore_event(hass, pick, previous_status=CHORE_STATUS_OPEN, extra={"event": "dealt"})  # noqa: SLF001
        if not progressed:
            break
    return dealt


def deal_one_more(chores: dict[str, dict[str, Any]], hass: Optional[HomeAssistant], uid: str, now: Optional[datetime] = None) -> list[tuple[str, dict[str, Any]]]:
    """One more for them, whatever their amount ("I finished, give me another")."""
    now = now or dt_util.now()
    today = dt_util.as_local(now).date().isoformat() if now.tzinfo else now.date().isoformat()
    pick = next(iter(candidates(chores, uid)), None)
    if pick is None:
        return []
    if pick.get("assigned_to") == CHORE_BIN_SENTINEL:
        pick["assigned_to"] = uid
    pick["dealt_on"] = today
    pick[chore_engine.CHORE_KEY_UPDATED_AT] = chore_engine._now_iso()  # noqa: SLF001
    if hass is not None:
        chore_engine._fire_chore_event(hass, pick, previous_status=CHORE_STATUS_OPEN, extra={"event": "dealt"})  # noqa: SLF001
    return [(uid, pick)]


def summary(chores: dict[str, dict[str, Any]], config: dict[str, Any], now: Optional[datetime] = None) -> dict[str, Any]:
    now = now or dt_util.now()
    today = dt_util.as_local(now).date().isoformat()
    out = {}
    uids = set(config.get("people") or {}) | {c.get("assigned_to") for c in chores.values() if is_waiting(c)}
    for uid in uids:
        if not uid or uid == CHORE_BIN_SENTINEL:
            continue
        n, mins = load_today(chores, uid, today)
        waiting = [c for c in chores.values() if is_waiting(c) and c.get("assigned_to") == uid]
        out[uid] = {"today": n, "minutes": mins, "in_bin": len(waiting), "in_bin_minutes": sum(estimate(c) for c in waiting)}
    return out


# -- the store and the daily deal ----------------------------------------------------------------------------------------
class DailyChores:
    def __init__(self, hass: HomeAssistant, entry_data: dict[str, Any], store: Store) -> None:
        self.hass = hass
        self.entry_data = entry_data
        self.store = store
        self.config = normalize({})

    async def async_load(self) -> None:
        self.config = normalize(await self.store.async_load() or {})

    async def save(self) -> None:
        await self.store.async_save(self.config)

    async def deal_now(self, only: Optional[str] = None, now: Optional[datetime] = None, one_more: bool = False) -> list[tuple[str, dict[str, Any]]]:
        if one_more and only:
            dealt = deal_one_more(self.entry_data["chores"], self.hass, only, now=now)
        else:
            dealt = deal(self.entry_data["chores"], self.hass, self.config, now=now, only=only, is_away=chore_engine._is_away)  # noqa: SLF001
        if dealt:
            from .chores_websocket_api import _save_chores  # noqa: PLC0415

            await _save_chores(self.hass, self.entry_data)
        return dealt

    async def tick(self, now: Optional[datetime] = None) -> None:
        """Every minute: deal once a day, at (or after) the deal time; then any nudges that are due."""
        now = dt_util.as_local(now or dt_util.now())
        try:
            today = now.date().isoformat()
            if self.config["people"] and self.config.get("last_deal") != today and now.strftime("%H:%M") >= deal_time_for(self.config, now.date()):
                self.config["last_deal"] = today
                await self.save()
                await self.deal_now(now=now)
        except Exception as err:  # noqa: BLE001 - the deal must never break Home Assistant
            _LOGGER.warning("Family Hub: dealing today's chores failed: %s", err)
        try:
            from . import nudges  # noqa: PLC0415

            await nudges.tick(self, now)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Family Hub: chore nudges failed: %s", err)


def store_for(hass: HomeAssistant, entry_id: str) -> Store:
    return Store(hass, STORE_VERSION, f"family_hub_daily_chores_{entry_id}")


def _get(hass: HomeAssistant) -> Optional[DailyChores]:
    for data in (hass.data.get(DOMAIN, {}).get("entries") or {}).values():
        if isinstance(data, dict) and data.get("daily_chores") is not None:
            return data["daily_chores"]
    return None


# -- websocket -------------------------------------------------------------------------------------------------------
@websocket_api.websocket_command({vol.Required("type"): "family_hub/chores/daily_get"})
@websocket_api.async_response
async def ws_daily_get(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    dc = _get(hass)
    if dc is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    connection.send_result(msg["id"], {
        "time": dc.config["time"], "time_weekend": dc.config["time_weekend"], "people": dc.config["people"], "last_deal": dc.config.get("last_deal"),
        "nudge_until": dc.config["nudge_until"],
        # the chore each person was last nudged about today, so the board can point at it
        "nudged": {u: st.get("chore") for u, st in (dc.config.get("nudge_state") or {}).items()
                   if st.get("day") == dt_util.as_local(dt_util.now()).date().isoformat() and st.get("chore") and not st.get("stopped")},
        "summary": summary(dc.entry_data["chores"], dc.config), "default_estimate": DEFAULT_ESTIMATE,
    })


@websocket_api.websocket_command({
    vol.Required("type"): "family_hub/chores/daily_set",
    vol.Optional("time"): str,
    vol.Optional("time_weekend"): vol.Any(str, None),
    vol.Optional("nudge_until"): str,
    vol.Optional("people"): dict,
    vol.Optional("elevation_token"): str,
})
@websocket_api.async_response
async def ws_daily_set(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    from .chores_websocket_api import _effective_actor, _has_permission_ctx  # noqa: PLC0415

    dc = _get(hass)
    if dc is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    uid, admin = await _effective_actor(hass, connection, dc.entry_data, msg)
    if not _has_permission_ctx(dc.entry_data, uid, admin, PERMISSION_ASSIGN):
        connection.send_error(msg["id"], "forbidden", "Only a grown-up can set how many chores everyone gets.")
        return
    raw = dict(dc.config)
    if "time" in msg:
        raw["time"] = msg["time"]
    if "time_weekend" in msg:
        raw["time_weekend"] = msg["time_weekend"] or None
    if "nudge_until" in msg:
        raw["nudge_until"] = msg["nudge_until"]
    if "people" in msg:
        merged = dict(raw.get("people") or {})
        # per person, merged: the 🧺 window sends mode/amount/nudge, and must not wipe what their profile set (2026.12.1.2)
        for u, pr in (msg["people"] or {}).items():
            merged[u] = {**(merged.get(u) or {}), **(pr if isinstance(pr, dict) else {})}
        raw["people"] = merged
    dc.config = normalize(raw)
    await dc.save()
    connection.send_result(msg["id"], {"time": dc.config["time"], "time_weekend": dc.config["time_weekend"], "people": dc.config["people"], "nudge_until": dc.config["nudge_until"]})


@websocket_api.websocket_command({
    vol.Required("type"): "family_hub/chores/deal_now",
    vol.Optional("user_id"): str,
    vol.Optional("one_more"): bool,
    vol.Optional("elevation_token"): str,
})
@websocket_api.async_response
async def ws_deal_now(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    from .chores_websocket_api import _effective_actor, _has_permission_ctx  # noqa: PLC0415

    dc = _get(hass)
    if dc is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    uid, admin = await _effective_actor(hass, connection, dc.entry_data, msg)
    target = msg.get("user_id") or None
    # "One more" for yourself is self-serve (like claiming from the Chore Bin); everything else is for grown-ups
    if not (msg.get("one_more") and target and target == uid) and not _has_permission_ctx(dc.entry_data, uid, admin, PERMISSION_ASSIGN):
        connection.send_error(msg["id"], "forbidden", "Only a grown-up can deal chores.")
        return
    dealt = await dc.deal_now(only=target, one_more=bool(msg.get("one_more")))
    connection.send_result(msg["id"], {"dealt": [{"user_id": u, "chore_id": c["id"], "title": c["title"]} for u, c in dealt]})


# -- a person's own nudges, from their profile (2026.12.1.2) -----------------------------------------------------------
async def _may_edit_nudges(hass: HomeAssistant, connection: Any, dc: "DailyChores", msg: dict, target: str) -> bool:
    """Yourself (unless you have a child account), or a grown-up who can assign chores."""
    from .chores_websocket_api import _effective_actor, _has_permission_ctx  # noqa: PLC0415

    uid, admin = await _effective_actor(hass, connection, dc.entry_data, msg)
    if _has_permission_ctx(dc.entry_data, uid, admin, PERMISSION_ASSIGN):
        return True
    if uid != target:
        return False
    settings = {}
    store = dc.entry_data.get("settings_store")
    if store is not None:
        try:
            settings = await store.async_load() or {}
        except Exception:  # noqa: BLE001
            settings = {}
    prof = ((settings.get("userProfiles") or {}).get(target)) or {}
    return not prof.get("isChildAccount")


def _nudge_view(dc: "DailyChores", target: str) -> dict[str, Any]:
    p = (dc.config.get("people") or {}).get(target) or {}
    return {"user_id": target, "daily": p.get("mode", "off"), "amount": p.get("amount", 0), "nudge": p.get("nudge", "off"),
            "nudge_until": p.get("nudge_until"), "house_until": dc.config.get("nudge_until"), "nudge_via": p.get("nudge_via", "both")}


@websocket_api.websocket_command({
    vol.Required("type"): "family_hub/chores/nudge_get",
    vol.Required("user_id"): str,
    vol.Optional("elevation_token"): str,
})
@websocket_api.async_response
async def ws_nudge_get(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    dc = _get(hass)
    if dc is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    out = _nudge_view(dc, msg["user_id"])
    out["can_edit"] = await _may_edit_nudges(hass, connection, dc, msg, msg["user_id"])
    connection.send_result(msg["id"], out)


@websocket_api.websocket_command({
    vol.Required("type"): "family_hub/chores/nudge_set",
    vol.Required("user_id"): str,
    vol.Optional("nudge"): vol.In(("off", "gentle", "more")),
    vol.Optional("nudge_until"): vol.Any(str, None),
    vol.Optional("nudge_via"): vol.In(NUDGE_VIA),
    vol.Optional("elevation_token"): str,
})
@websocket_api.async_response
async def ws_nudge_set(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    dc = _get(hass)
    if dc is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    target = msg["user_id"]
    if not await _may_edit_nudges(hass, connection, dc, msg, target):
        connection.send_error(msg["id"], "forbidden", "Only they or a grown-up can change their nudges.")
        return
    people = dict(dc.config.get("people") or {})
    cur = dict(people.get(target) or {})
    if cur.get("mode", "off") == "off":
        connection.send_error(msg["id"], "daily_off", "Nudges are about daily chores, and daily chores are off for them.")
        return
    if "nudge" in msg:
        cur["nudge"] = msg["nudge"]
    if "nudge_until" in msg:
        cur["nudge_until"] = msg["nudge_until"] if isinstance(msg["nudge_until"], str) and _TIME_RE.match(msg["nudge_until"]) else None
        if cur["nudge_until"] is None:
            cur.pop("nudge_until")
    if "nudge_via" in msg:
        cur["nudge_via"] = msg["nudge_via"]
    people[target] = cur
    raw = dict(dc.config)
    raw["people"] = people
    dc.config = normalize(raw)
    await dc.save()
    out = _nudge_view(dc, target)
    out["can_edit"] = True
    connection.send_result(msg["id"], out)


def register(hass: HomeAssistant) -> None:
    for cmd in (ws_daily_get, ws_daily_set, ws_deal_now, ws_nudge_get, ws_nudge_set):
        websocket_api.async_register_command(hass, cmd)
