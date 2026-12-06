"""Family Hub medicines (2026.11.3): a person's medicine schedule, what they've taken, and an alert when a dose is missed.

The schedule lives on the person's profile (``userProfiles[uid]["meds"]``) so it is saved, backed up and restored with
the rest of Settings: ``{"items": [{id, name, dose, icon, times, days, note}], "alertAfter": 30, "alertUsers": [...],
"remindMe": False}``. A medicine with no times is "as needed": it can be logged any time and is never missed.

What was taken lives in its own store (``family_hub_meds_<entry>``), by day and dose: ``log[uid][YYYY-MM-DD][key]``
with key ``<med id>@<HH:MM>`` (``<med id>@n<HHMMSS>`` for an as-needed one). Every minute this module fires
``family_hub_medication_due`` when a dose's time comes, and ``family_hub_medication_missed`` (plus a notification to the
people in ``alertUsers``) when it's still not taken ``alertAfter`` minutes later. The Companion card shows the doses on a
Care screen and logs them; the calendar's Settings edit the schedule.
"""
from __future__ import annotations

import logging
import re
import uuid
from datetime import datetime, timedelta
from typing import Any, Optional

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

_LOGGER = logging.getLogger(__name__)

DOMAIN = "family_hub"
STORE_VERSION = 1
SIGNAL = "family_hub_companion_update"  # the Companion screens already listen to this
EVENT_DUE = "family_hub_medication_due"
EVENT_TAKEN = "family_hub_medication_taken"
EVENT_MISSED = "family_hub_medication_missed"
EVENT_REFILL = "family_hub_medication_refill"  # running low (or out): time to get more
DEFAULT_REFILL_DAYS = 7
MAX_MEDS = 20
MAX_TIMES = 6
KEEP_DAYS = 60
ALERT_CHOICES = (0, 15, 30, 60, 120)
DEFAULT_ALERT = 30
# a dose shows as due this long before its time, and (with alerts off) counts as missed this long after
SOON_MIN = 60
MISSED_WITHOUT_ALERT = 120
_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")
_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def _text(value: Any, n: int) -> str:
    return str(value).strip()[:n] if isinstance(value, (str, int, float)) else ""


def _num(value: Any, lo: float, hi: float, default: float) -> float:
    try:
        n = float(value)
    except (TypeError, ValueError):
        return default
    if n != n:  # NaN
        return default
    n = max(lo, min(hi, n))
    return int(n) if n == int(n) else round(n, 2)


def per_day(item: dict[str, Any]) -> float:
    """Doses' worth used on an average day (0 for as needed)."""
    if not item["times"]:
        return 0.0
    days = len(item["days"]) if item["days"] else 7
    return len(item["times"]) * item["perDose"] * days / 7


def supply_info(item: dict[str, Any], left: Optional[float]) -> Optional[dict[str, Any]]:
    """What's left of a medicine whose supply is tracked: {left, days_left, low, out}."""
    if not item.get("trackSupply") or left is None:
        return None
    daily = per_day(item)
    days_left = int(left // daily) if daily else None
    if daily:
        low = days_left is not None and days_left <= item["refillDays"]
    else:
        low = left <= item["refillAt"]
    return {"left": left, "days_left": days_left, "low": bool(low), "out": left < item["perDose"]}


def normalize_item(raw: Any) -> Optional[dict[str, Any]]:
    if not isinstance(raw, dict):
        return None
    name = _text(raw.get("name"), 60)
    if not name:
        return None
    times = sorted({t.strip() for t in (raw.get("times") or []) if isinstance(t, str) and _TIME_RE.match(t.strip())})[:MAX_TIMES]
    days = sorted({int(d) for d in (raw.get("days") or []) if isinstance(d, (int, float)) and 0 <= int(d) <= 6})
    mid = _text(raw.get("id"), 24)
    return {
        "id": re.sub(r"[^A-Za-z0-9_-]", "", mid) or uuid.uuid4().hex[:10],
        "name": name,
        "dose": _text(raw.get("dose"), 40),
        "icon": _text(raw.get("icon"), 8),
        "times": times,
        # 0 = Monday ... 6 = Sunday; none (or all seven) = every day
        "days": [] if len(days) == 7 else days,
        "note": _text(raw.get("note"), 120),
        # 2026.11.3 supply: how much one dose uses (pills, puffs, ml), how much a refill brings, and when to say
        # it's running low - days left for a scheduled medicine, or how many are left for an as-needed one
        "perDose": _num(raw.get("perDose"), 0.25, 50, 1),
        "packSize": _num(raw.get("packSize"), 0, 2000, 0),
        "refillDays": int(_num(raw.get("refillDays"), 0, 60, DEFAULT_REFILL_DAYS)),
        "refillAt": _num(raw.get("refillAt"), 0, 2000, 0),
        # whether Family Hub counts what's left at all (the count itself is kept with the log, not in Settings)
        "trackSupply": raw.get("trackSupply") is True,
    }


def normalize(raw: Any) -> dict[str, Any]:
    r = raw if isinstance(raw, dict) else {}
    items, seen = [], set()
    for it in r.get("items") or []:
        n = normalize_item(it)
        if n and n["id"] not in seen:
            seen.add(n["id"])
            items.append(n)
    try:
        alert = int(r.get("alertAfter", DEFAULT_ALERT))
    except (TypeError, ValueError):
        alert = DEFAULT_ALERT
    return {
        "items": items[:MAX_MEDS],
        "alertAfter": alert if alert in ALERT_CHOICES else DEFAULT_ALERT,
        "alertUsers": [u for u in dict.fromkeys(r.get("alertUsers") or []) if isinstance(u, str) and u][:10],
        "remindMe": r.get("remindMe") is True,
        # 2026.11.3.5: each dose is also a step in their Morning / Afternoon / Bedtime routine (ticking it marks it taken)
        "inRoutines": r.get("inRoutines") is not False,
    }


ROUTINE_ID = "med:"


def routine_category(hhmm: str) -> str:
    """Which routine a dose joins: before noon Morning, before 5pm Afternoon, then Bedtime (night)."""
    m = _minutes(hhmm)
    return "morning" if m < 12 * 60 else "afternoon" if m < 17 * 60 else "night"


def routine_items(uid: str, doses: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Today's scheduled doses as routine items (shaped like routine_engine's, plus kind/med_key/icon)."""
    out = []
    for d in doses:
        if not d.get("time"):
            continue
        med = d["med"]
        out.append({
            "id": f"{ROUTINE_ID}{uid}:{d['key']}",
            "kind": "med",
            "med_key": d["key"],
            "icon": med.get("icon") or "\U0001F48A",
            "user_id": uid,
            "category": routine_category(d["time"]),
            "title": med["name"] + (f" ({med['dose']})" if med.get("dose") else ""),
            "done": d["status"] in ("taken", "skipped"),
            "skipped": d["status"] == "skipped",
            "status": d["status"],
            "due_time": d["time"],
            "days_of_week": [],
            "sort_order": None,
            "star_value": 0,
            "no_approval_required": True,
            "auto_complete_trigger": None,
            "pending_approval": False,
            "stars_disbursed_today": False,
        })
    return out


def parse_routine_id(item_id: str) -> Optional[tuple[str, str]]:
    """"med:<uid>:<med id>@<HH:MM>" -> (uid, key)."""
    if not isinstance(item_id, str) or not item_id.startswith(ROUTINE_ID):
        return None
    uid, _, key = item_id[len(ROUTINE_ID):].partition(":")
    return (uid, key) if uid and "@" in key else None


def _minutes(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


def on_day(item: dict[str, Any], day: datetime) -> bool:
    return not item["days"] or day.weekday() in item["days"]


def doses_for_day(cfg: dict[str, Any], day_log: dict[str, Any], now: datetime, day: Optional[datetime] = None) -> list[dict[str, Any]]:
    """Every scheduled dose on `day` (today by default) with its status at `now`:
    taken / skipped / later / soon / due / missed. As-needed medicines come last with what was logged today."""
    day = day or now
    today = day.date() == now.date()
    # 2026.11.3.1: yesterday's late doses (a 10pm pill with a 2-hour alert) are still due, and can still be missed,
    # after midnight, until their own alert time
    yesterday = day.date() == (now - timedelta(days=1)).date()
    past_day = day.date() < now.date() and not yesterday
    t_now = now.hour * 60 + now.minute + (1440 if yesterday else 0)
    late = cfg["alertAfter"] or MISSED_WITHOUT_ALERT
    out = []
    for item in cfg["items"]:
        if not item["times"]:
            taken = sorted(v.get("at") or "" for k, v in day_log.items() if k.startswith(item["id"] + "@n") and isinstance(v, dict))
            out.append({"key": item["id"] + "@n", "med": item, "time": "", "status": "as_needed", "taken_at": taken})
            continue
        if not on_day(item, day):
            continue
        for t in item["times"]:
            key = f"{item['id']}@{t}"
            got = day_log.get(key) if isinstance(day_log.get(key), dict) else None
            if got:
                status = "skipped" if got.get("skipped") else "taken"
            elif past_day:
                status = "missed"
            elif not today and not yesterday:
                status = "later"
            else:
                m = _minutes(t)
                status = "later" if t_now < m - SOON_MIN else "soon" if t_now < m else "due" if t_now < m + late else "missed"
            out.append({"key": key, "med": item, "time": t, "status": status, "taken_at": (got or {}).get("at") or "", "by": (got or {}).get("by") or ""})
    out.sort(key=lambda d: (d["time"] == "", d["time"], d["med"]["name"].lower()))
    return out


def _profiles(settings: dict[str, Any]) -> dict[str, dict[str, Any]]:
    raw = settings.get("userProfiles") if isinstance(settings, dict) else None
    return {str(k): v for k, v in raw.items() if isinstance(v, dict)} if isinstance(raw, dict) else {}


def store_for(hass: HomeAssistant, entry_id: str) -> Store:
    return Store(hass, STORE_VERSION, f"family_hub_meds_{entry_id}")


class Medications:
    """One per config entry: the log of doses taken, and the every-minute due / missed check."""

    def __init__(self, hass: HomeAssistant, entry_data: dict[str, Any], store: Store) -> None:
        self.hass = hass
        self.entry_data = entry_data
        self.store = store
        self.data: dict[str, Any] = {"log": {}, "fired": {}, "stock": {}}

    async def async_load(self) -> None:
        saved = await self.store.async_load() or {}
        self.data["log"] = saved.get("log") if isinstance(saved.get("log"), dict) else {}
        self.data["fired"] = saved.get("fired") if isinstance(saved.get("fired"), dict) else {}
        # what's left of each medicine: stock[uid][med_id] = {"left": n, "at": iso, "warned": "" | "low" | "out"}
        self.data["stock"] = saved.get("stock") if isinstance(saved.get("stock"), dict) else {}

    async def _save(self) -> None:
        await self.store.async_save(self.data)

    async def settings(self) -> dict[str, Any]:
        store = self.entry_data.get("settings_store")
        return (await store.async_load() or {}) if store else {}

    async def config_for(self, uid: str) -> dict[str, Any]:
        return normalize((_profiles(await self.settings()).get(uid) or {}).get("meds"))

    def left(self, uid: str, med_id: str) -> Optional[float]:
        st = (self.data["stock"].get(uid) or {}).get(med_id)
        if not isinstance(st, dict):
            return None
        try:
            return float(st.get("left"))
        except (TypeError, ValueError):
            return None

    async def set_left(self, uid: str, med_id: str, left: Optional[float] = None, add: Optional[float] = None) -> dict[str, Any]:
        """Set what's left (counted the bottle) or add a refill to it."""
        cfg = await self.config_for(uid)
        item = next((i for i in cfg["items"] if i["id"] == med_id), None)
        if item is None:
            raise ValueError("That medicine isn't on their list any more.")
        cur = self.left(uid, med_id) or 0.0
        if add is None and left is None:
            add = item["packSize"]
            if not add:
                raise ValueError("Set how much a refill brings first.")
        new = cur + float(add) if add is not None else float(left)
        new = max(0.0, min(5000.0, new))
        st = self.data["stock"].setdefault(uid, {}).setdefault(med_id, {})
        st["left"] = int(new) if new == int(new) else round(new, 2)
        st["at"] = dt_util.now().isoformat()
        info = supply_info(dict(item, trackSupply=True), new)
        if info and not info["low"]:
            st["warned"] = ""  # a refill: warn again next time it runs low
        await self._save()
        async_dispatcher_send(self.hass, SIGNAL, uid)
        return await self.state(uid)

    async def _use(self, uid: str, item: dict[str, Any], amount: float) -> None:
        """Take `amount` off what's left (negative puts it back) and warn once when it runs low or out."""
        if not item["trackSupply"] or self.left(uid, item["id"]) is None:
            return
        st = self.data["stock"][uid][item["id"]]
        new = max(0.0, self.left(uid, item["id"]) - amount)
        st["left"] = int(new) if new == int(new) else round(new, 2)
        info = supply_info(item, new)
        if not info:
            return
        level = "out" if info["out"] else "low" if info["low"] else ""
        if not level:
            return  # (the warning resets with a refill or a recount, so an undo and redo doesn't warn twice)
        if st.get("warned") == level or (st.get("warned") == "out" and level == "low"):
            return
        st["warned"] = level
        self._fire(EVENT_REFILL, {"user_id": uid, "medicine": item["name"], "left": st["left"], "days_left": info["days_left"], "out": info["out"]})
        await self._refill_alert(uid, item, info)

    async def _refill_alert(self, uid: str, item: dict[str, Any], info: dict[str, Any]) -> None:
        cfg = await self.config_for(uid)
        users = list(cfg["alertUsers"]) + ([uid] if cfg["remindMe"] else [])
        if not users:
            return
        from . import chores_websocket_api as cws  # noqa: PLC0415

        name = await cws._user_display_name(self.hass, uid)  # noqa: SLF001
        left = info["left"]
        if info["out"]:
            text = f"{name}'s {item['name']} has run out. Time for a refill."
        elif info["days_left"] is not None:
            text = f"{name}'s {item['name']} is running low: {left:g} left (about {info['days_left']} days). Time for a refill."
        else:
            text = f"{name}'s {item['name']} is running low: {left:g} left. Time for a refill."
        await self._notify(_profiles(await self.settings()), users, uid, text)

    async def routine_items_for(self, uid: str) -> list[dict[str, Any]]:
        cfg = await self.config_for(uid)
        if not cfg["items"] or not cfg["inRoutines"]:
            return []
        now = dt_util.now()
        return routine_items(uid, doses_for_day(cfg, self.day_log(uid, now.date().isoformat()), now))

    async def people_with_meds(self) -> list[str]:
        return [uid for uid, p in _profiles(await self.settings()).items() if isinstance(p.get("meds"), dict) and (p["meds"].get("items") or [])]

    def day_log(self, uid: str, day: str) -> dict[str, Any]:
        d = (self.data["log"].get(uid) or {}).get(day)
        return d if isinstance(d, dict) else {}

    async def state(self, uid: str, history_days: int = 0) -> dict[str, Any]:
        cfg = await self.config_for(uid)
        now = dt_util.now()
        out: dict[str, Any] = {"user_id": uid, "meds": cfg, "today": doses_for_day(cfg, self.day_log(uid, now.date().isoformat()), now), "now": now.isoformat(),
                               "supply": {i["id"]: supply_info(i, self.left(uid, i["id"])) for i in cfg["items"] if i["trackSupply"]}}
        if history_days:
            hist = []
            for n in range(1, min(30, history_days) + 1):
                d = now - timedelta(days=n)
                hist.append({"date": d.date().isoformat(), "doses": doses_for_day(cfg, self.day_log(uid, d.date().isoformat()), now, d)})
            out["history"] = hist
        return out

    def _fire(self, kind: str, data: dict[str, Any]) -> None:
        try:
            self.hass.bus.async_fire(kind, data)
        except Exception as err:  # noqa: BLE001 - a listener must never break the action
            _LOGGER.debug("Family Hub: medication event failed: %s", err)

    async def log_dose(self, uid: str, key: str, by: Optional[str], skipped: bool = False, undo: bool = False, day: Optional[str] = None) -> dict[str, Any]:
        cfg = await self.config_for(uid)
        now = dt_util.now()
        day = day if isinstance(day, str) and _DATE_RE.match(day) else now.date().isoformat()
        med_id, _, when = key.partition("@")
        item = next((i for i in cfg["items"] if i["id"] == med_id), None)
        if item is None:
            raise ValueError("That medicine isn't on their list any more.")
        if when in ("n", "") and not item["times"] and not undo:
            key = f"{med_id}@n{now.strftime('%H%M%S')}{uuid.uuid4().hex[:4]}"
        elif not undo and when not in item["times"]:
            raise ValueError("That isn't one of its times.")
        log = self.data["log"].setdefault(uid, {}).setdefault(day, {})
        if undo:
            if when in ("n", ""):  # as needed: take back the last one
                mine = sorted(k for k in log if k.startswith(med_id + "@n"))
                gone = log.pop(mine[-1], None) if mine else None
            else:
                gone = log.pop(key, None)
            if isinstance(gone, dict) and gone.get("used"):
                await self._use(uid, item, -float(gone["used"]))
        else:
            prev = log.get(key) if isinstance(log.get(key), dict) else None
            if prev and prev.get("used"):  # marked again (say, skipped after taken): give the old one back first
                await self._use(uid, item, -float(prev["used"]))
            used = item["perDose"] if not skipped and item["trackSupply"] and self.left(uid, med_id) is not None else 0
            log[key] = {"at": now.isoformat(), "by": by or "", "skipped": bool(skipped), **({"used": used} if used else {})}
            if used:
                await self._use(uid, item, used)
            if not skipped:
                self._fire(EVENT_TAKEN, {"user_id": uid, "medicine": item["name"], "dose": item["dose"], "time": when if when in item["times"] else "", "by": by or ""})
        # keep two months
        cutoff = (now - timedelta(days=KEEP_DAYS)).date().isoformat()
        for k in [k for k in self.data["log"][uid] if k < cutoff]:
            self.data["log"][uid].pop(k, None)
        await self._save()
        async_dispatcher_send(self.hass, SIGNAL, uid)
        return await self.state(uid)

    async def tick(self, _now: Any = None) -> None:
        """Every minute: a dose whose time has come (due), and one still not taken alertAfter minutes later (missed)."""
        settings = await self.settings()
        profiles = _profiles(settings)
        now = dt_util.now()
        today = now.date().isoformat()
        changed = False
        for uid, profile in profiles.items():
            if not isinstance(profile.get("meds"), dict):
                continue
            cfg = normalize(profile.get("meds"))
            if not cfg["items"]:
                continue
            fired = self.data["fired"].setdefault(uid, {})
            if fired.get("day") != today:
                fired.clear()
                fired["day"] = today
                fired["due"], fired["missed"] = [], []
            for d in doses_for_day(cfg, self.day_log(uid, today), now):
                if not d["time"]:
                    continue
                if d["status"] in ("due", "missed") and d["key"] not in fired["due"]:
                    fired["due"].append(d["key"])
                    changed = True
                    # only right at its time (not for every dose of the day after a restart)
                    if now.hour * 60 + now.minute - _minutes(d["time"]) <= 5:
                        self._fire(EVENT_DUE, {"user_id": uid, "medicine": d["med"]["name"], "dose": d["med"]["dose"], "time": d["time"]})
                        if cfg["remindMe"]:
                            await self._notify(profiles, [uid], uid, f"Time for {d['med']['name']}" + (f" ({d['med']['dose']})" if d["med"]["dose"] else "") + ".")
                    async_dispatcher_send(self.hass, SIGNAL, uid)
                if d["status"] == "missed" and cfg["alertAfter"] and d["key"] not in fired["missed"]:
                    fired["missed"].append(d["key"])
                    changed = True
                    if now.hour * 60 + now.minute - _minutes(d["time"]) - cfg["alertAfter"] <= 10:
                        self._fire(EVENT_MISSED, {"user_id": uid, "medicine": d["med"]["name"], "dose": d["med"]["dose"], "time": d["time"]})
                        await self._missed_alert(profiles, uid, cfg, d)
                    async_dispatcher_send(self.hass, SIGNAL, uid)
            # 2026.11.3.1: a late dose from yesterday whose alert time comes after midnight
            yday = now - timedelta(days=1)
            for d in doses_for_day(cfg, self.day_log(uid, yday.date().isoformat()), now, yday):
                fkey = yday.date().isoformat() + "|" + d["key"]
                if not d["time"] or d["status"] != "missed" or not cfg["alertAfter"] or fkey in fired["missed"]:
                    continue
                fired["missed"].append(fkey)
                changed = True
                if now.hour * 60 + now.minute + 1440 - _minutes(d["time"]) - cfg["alertAfter"] <= 10:
                    self._fire(EVENT_MISSED, {"user_id": uid, "medicine": d["med"]["name"], "dose": d["med"]["dose"], "time": d["time"]})
                    await self._missed_alert(profiles, uid, cfg, d)
                async_dispatcher_send(self.hass, SIGNAL, uid)
        if changed:
            await self._save()

    async def _notify(self, profiles: dict[str, Any], users: list[str], about: str, text: str) -> None:
        from . import chores_websocket_api as cws  # noqa: PLC0415 - it imports half of Family Hub

        targets: list[str] = []
        for u in users:
            targets.extend((profiles.get(u) or {}).get("notifyTargets") or [])
        if targets:
            await cws._send_instant_notification(self.hass, list(dict.fromkeys(targets)), "Family Hub", text)  # noqa: SLF001

    async def _missed_alert(self, profiles: dict[str, Any], uid: str, cfg: dict[str, Any], dose: dict[str, Any]) -> None:
        if not cfg["alertUsers"]:
            return
        from . import chores_websocket_api as cws  # noqa: PLC0415

        name = await cws._user_display_name(self.hass, uid)  # noqa: SLF001
        h, m = dose["time"].split(":")
        hour = int(h) % 12 or 12
        when = f"{hour}:{m} {'AM' if int(h) < 12 else 'PM'}"
        await self._notify(profiles, cfg["alertUsers"], uid, f"{name} hasn't taken {dose['med']['name']} yet (due at {when}).")


def get(hass: HomeAssistant) -> Optional[Medications]:
    entries = (hass.data.get(DOMAIN) or {}).get("entries") or {}
    entry_data = next(iter(entries.values()), None) if entries else None
    return entry_data.get("meds") if entry_data else None


async def can_see(hass: HomeAssistant, connection: Any, uid: str) -> bool:
    """Who may see someone's medicines: the same people who may mark them (2026.11.3.1)."""
    return await _can_log(hass, connection, uid)


async def _can_log(hass: HomeAssistant, connection: Any, uid: str) -> bool:
    """The person themselves, a grown-up in Family Hub, or an admin - not another child."""
    user = connection.user
    if user is None:
        return False
    if user.is_admin or user.id == uid:
        return True
    meds = get(hass)
    if meds is None:
        return False
    prof = _profiles(await meds.settings()).get(user.id) or {}
    return not prof.get("isChildAccount")


@websocket_api.websocket_command({vol.Required("type"): "family_hub/meds/state", vol.Required("user_id"): str, vol.Optional("history_days"): int})
@websocket_api.async_response
async def ws_state(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    meds = get(hass)
    if meds is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not await _can_log(hass, connection, msg["user_id"]):
        connection.send_error(msg["id"], "forbidden", "Only they or a grown-up can see their medicine.")
        return
    connection.send_result(msg["id"], await meds.state(msg["user_id"], msg.get("history_days") or 0))


@websocket_api.websocket_command(
    {vol.Required("type"): "family_hub/meds/log", vol.Required("user_id"): str, vol.Required("key"): str,
     vol.Optional("skipped"): bool, vol.Optional("undo"): bool, vol.Optional("date"): str}
)
@websocket_api.async_response
async def ws_log(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    meds = get(hass)
    if meds is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not await _can_log(hass, connection, msg["user_id"]):
        connection.send_error(msg["id"], "forbidden", "Only they or a grown-up can mark their medicine.")
        return
    try:
        result = await meds.log_dose(msg["user_id"], msg["key"], connection.user.id if connection.user else None,
                                     skipped=bool(msg.get("skipped")), undo=bool(msg.get("undo")), day=msg.get("date"))
    except ValueError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command(
    {vol.Required("type"): "family_hub/meds/set_supply", vol.Required("user_id"): str, vol.Required("med_id"): str,
     vol.Optional("left"): vol.Coerce(float), vol.Optional("add"): vol.Coerce(float), vol.Optional("refill"): bool}
)
@websocket_api.async_response
async def ws_set_supply(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """Count what's left (left), add some (add), or add one refill (refill: the medicine's packSize)."""
    meds = get(hass)
    if meds is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not await _can_log(hass, connection, msg["user_id"]):
        connection.send_error(msg["id"], "forbidden", "Only they or a grown-up can change this.")
        return
    try:
        result = await meds.set_left(msg["user_id"], msg["med_id"], left=msg.get("left"), add=msg.get("add"))
    except ValueError as err:
        connection.send_error(msg["id"], "invalid_format", str(err))
        return
    connection.send_result(msg["id"], result)


def register(hass: HomeAssistant) -> None:
    for cmd in (ws_state, ws_log, ws_set_supply):
        websocket_api.async_register_command(hass, cmd)
