"""Screen time (2026.11.3): Google Family Link and Microsoft Family Safety, through their Home Assistant integrations.

Family Hub never talks to Google or Microsoft. It finds the entities of the community integrations ``familylink``
(github.com/noiwid/HAFamilyLink) and ``microsoft_family_safety`` (github.com/noiwid/HAFamilySafety) in Home Assistant's
entity and device registries, by their unique ids:

- Family Link: a child is a device ``(familylink, <child_id>)``; each phone or tablet is a device linked to it
  (via_device) with one switch (on = usable, off = locked) and a ``..._screen_time_remaining`` sensor.
  ``add_time_bonus`` (entity_id = that switch, bonus_minutes) adds time.
- Family Safety: a child is a device ``(microsoft_family_safety, <account_id>)`` with an account lock switch
  (``..._<account_id>_account_lock``, on = locked), a ``..._screentime`` sensor (used today) and one ``..._limit_<day>``
  number per weekday. There is no bonus: today's limit goes up (``set_screentime_limit``) and back down after midnight.

A person's profile (``userProfiles[uid]["screenTime"]``) picks who they are on each service ("" = the child with the same
first name, "none" = not linked) and three options: show what's left, lock until today's jobs are done (from a time of
day), and a safety unlock. A chore can lock their devices while it's being done (``screen_lock`` on the chore:
``{"on": True, "unlock": "done" | "timer" | "approved"}``), and a reward can add minutes (``screen_minutes``).

Family Hub only ever unlocks what it locked itself: a device that was already locked (bedtime, school time, a parent)
when Family Hub wanted to lock it is left alone, and so is anything locked after Family Hub let go. Every lock it makes
lets go after the safety time, whatever happens. Both integrations use unofficial APIs, so every call is best-effort:
a failure is logged, never raised into Family Hub.
"""
from __future__ import annotations

import logging
import re
from datetime import datetime, timedelta
from typing import Any, Optional

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

_LOGGER = logging.getLogger(__name__)

DOMAIN = "family_hub"
STORE_VERSION = 1
SIGNAL = "family_hub_companion_update"  # the Companion and the cards already listen to this
EVENT = "family_hub_screen_time_event"
GOOGLE = "familylink"
MICROSOFT = "microsoft_family_safety"
PROVIDERS = (GOOGLE, MICROSOFT)
DAY_KEYS = ("monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday")
UNLOCK_WHEN = ("done", "timer", "approved")
SAFETY_CHOICES = (30, 60, 120, 180, 240)
DEFAULT_SAFETY = 120
_TIME_RE = re.compile(r"^([01]\d|2[0-3]):([0-5]\d)$")
_SUFFIX_RE = re.compile(r"\s*\((family link|family safety)\)\s*$", re.I)


# -- settings ------------------------------------------------------------------------------------------------------
def normalize(raw: Any) -> dict[str, Any]:
    """A person's screen time settings, checked and filled in."""
    r = raw if isinstance(raw, dict) else {}

    def link(v: Any) -> str:
        return v.strip()[:80] if isinstance(v, str) else ""

    try:
        safety = int(r.get("safetyUnlock", DEFAULT_SAFETY))
    except (TypeError, ValueError):
        safety = DEFAULT_SAFETY
    frm = r.get("lockFrom")
    return {
        "google": link(r.get("google")),
        "microsoft": link(r.get("microsoft")),
        "showLeft": r.get("showLeft") is not False,
        "lockUntilJobs": r.get("lockUntilJobs") is True,
        "lockFrom": frm if isinstance(frm, str) and _TIME_RE.match(frm) else "15:00",
        "safetyUnlock": safety if safety in SAFETY_CHOICES else DEFAULT_SAFETY,
    }


def normalize_chore_lock(raw: Any) -> Optional[dict[str, Any]]:
    """A chore's ``screen_lock``: None when it doesn't lock anything."""
    if not isinstance(raw, dict) or raw.get("on") is not True:
        return None
    unlock = raw.get("unlock") if raw.get("unlock") in UNLOCK_WHEN else "done"
    return {"on": True, "unlock": unlock}


def normalize_minutes(raw: Any) -> int:
    """A reward's ``screen_minutes`` (0 = none)."""
    try:
        n = int(float(raw))
    except (TypeError, ValueError):
        return 0
    return max(0, min(480, n))


def _profiles(settings: Any) -> dict[str, dict[str, Any]]:
    raw = settings.get("userProfiles") if isinstance(settings, dict) else None
    return {str(k): v for k, v in raw.items() if isinstance(v, dict)} if isinstance(raw, dict) else {}


def _first(name: str) -> str:
    return (name or "").strip().split(" ")[0].lower()


def _minutes(state: Any) -> Optional[float]:
    if state is None or state.state in ("unknown", "unavailable", "", None):
        return None
    try:
        return round(float(state.state), 1)
    except (TypeError, ValueError):
        return None


# -- finding the children ------------------------------------------------------------------------------------------
def discover(hass: HomeAssistant) -> list[dict[str, Any]]:
    """Every child the two integrations know about: {id, provider, name, ...the entities Family Hub uses}."""
    from homeassistant.helpers import device_registry as dr, entity_registry as er  # noqa: PLC0415

    ent_reg = er.async_get(hass)
    dev_reg = dr.async_get(hass)
    by_dev: dict[str, list[Any]] = {}
    for ent in list(ent_reg.entities.values()):
        if ent.platform in PROVIDERS and not ent.disabled_by and ent.device_id:
            by_dev.setdefault(ent.device_id, []).append(ent)
    kids: dict[str, dict[str, Any]] = {}
    phones: list[tuple[Any, list[Any]]] = []
    for dev_id, ents in by_dev.items():
        dev = dev_reg.async_get(dev_id)
        if dev is None:
            continue
        provider = ents[0].platform
        if dev.via_device_id:
            phones.append((dev, ents))
            continue
        ident = next((i[1] for i in (dev.identifiers or ()) if i[0] == provider), None)
        if not ident:
            continue
        name = _SUFFIX_RE.sub("", dev.name_by_user or dev.name or "").strip() or "?"
        kid: dict[str, Any] = {"key": f"{provider}:{ident}", "id": str(ident), "provider": provider, "name": name, "device": dev_id, "phones": []}
        if provider == GOOGLE:
            kid["used"] = next((e.entity_id for e in ents if e.domain == "sensor" and str(e.unique_id).endswith("_screen_time_total")), None)
            if not kid["used"]:
                continue  # not a child (the integration's own devices have no screen time)
        else:
            uid = str(ident)
            kid["used"] = next((e.entity_id for e in ents if e.domain == "sensor" and str(e.unique_id).endswith(f"_{uid}_screentime")), None)
            kid["lock"] = next((e.entity_id for e in ents if e.domain == "switch" and str(e.unique_id).endswith(f"_{uid}_account_lock")), None)
            kid["limits"] = {}
            for n, day in enumerate(DAY_KEYS):
                kid["limits"][n] = next((e.entity_id for e in ents if e.domain == "number" and str(e.unique_id).endswith(f"_{uid}_limit_{day}")), None)
            if not kid["used"] and not kid["lock"]:
                continue
        kids[dev_id] = kid
    for dev, ents in phones:
        kid = kids.get(dev.via_device_id)
        if kid is None or kid["provider"] != GOOGLE:
            continue
        switch = next((e.entity_id for e in ents if e.domain == "switch"), None)
        if not switch:
            continue
        kid["phones"].append({
            "name": dev.name_by_user or dev.name or "?",
            "lock": switch,
            "left": next((e.entity_id for e in ents if e.domain == "sensor" and str(e.unique_id).endswith("_screen_time_remaining")), None),
        })
    return sorted(kids.values(), key=lambda k: (k["name"].lower(), k["provider"]))


def match(kids: list[dict[str, Any]], name: str, cfg: dict[str, Any]) -> list[dict[str, Any]]:
    """The children (one per service at most) a Family Hub person is linked to."""
    out = []
    for provider, key in ((GOOGLE, "google"), (MICROSOFT, "microsoft")):
        pick = cfg[key]
        if pick == "none":
            continue
        mine = [k for k in kids if k["provider"] == provider]
        hit = next((k for k in mine if k["id"] == pick), None) if pick else next((k for k in mine if _first(k["name"]) and _first(k["name"]) == _first(name)), None)
        if hit:
            out.append(hit)
    return out


def targets(kid: dict[str, Any]) -> list[tuple[str, str]]:
    """What locks a child's devices: (kind, switch) - "on" = usable for Google, "on" = locked for Microsoft."""
    if kid["provider"] == GOOGLE:
        return [("google", p["lock"]) for p in kid["phones"] if p.get("lock")]
    return [("microsoft", kid["lock"])] if kid.get("lock") else []


def is_locked(hass: HomeAssistant, kind: str, entity_id: str) -> Optional[bool]:
    st = hass.states.get(entity_id)
    if st is None or st.state not in ("on", "off"):
        return None
    return st.state == "off" if kind == "google" else st.state == "on"


def status(hass: HomeAssistant, kid: dict[str, Any]) -> dict[str, Any]:
    """Minutes used and left today, and whether their devices are locked."""
    used = _minutes(hass.states.get(kid["used"])) if kid.get("used") else None
    left: Optional[float] = None
    if kid["provider"] == GOOGLE:
        lefts = [m for m in (_minutes(hass.states.get(p["left"])) for p in kid["phones"] if p.get("left")) if m is not None]
        left = max(lefts) if lefts else None
    else:
        ent = (kid.get("limits") or {}).get(dt_util.now().weekday())
        lim = _minutes(hass.states.get(ent)) if ent else None
        if lim is not None and lim < 1440:
            left = max(0.0, round(lim - (used or 0), 1))
    locks = [is_locked(hass, k, e) for k, e in targets(kid)]
    return {"provider": kid["provider"], "name": kid["name"], "used": used, "left": left,
            "locked": bool(locks) and all(locks), "devices": [p["name"] for p in kid["phones"]]}


def open_jobs(chores: Any, uid: str, now: datetime) -> int:
    """Their jobs for today that aren't done: open, theirs, and due today or before (or with no due date)."""
    n = 0
    for c in (chores or {}).values() if isinstance(chores, dict) else []:
        if not isinstance(c, dict) or c.get("assigned_to") != uid or c.get("status") != "open" or (c.get("in_bin") and not c.get("dealt_on")):
            continue
        due = c.get("due_date")
        if due:
            d = dt_util.parse_datetime(str(due))
            day = dt_util.as_local(d).date() if d else None
            if day is None:
                try:
                    day = datetime.strptime(str(due)[:10], "%Y-%m-%d").date()
                except ValueError:
                    day = None
            if day is not None and day > now.date():
                continue
        n += 1
    return n


def store_for(hass: HomeAssistant, entry_id: str) -> Store:
    return Store(hass, STORE_VERSION, f"family_hub_screen_time_{entry_id}")


# -- the household's screen time -----------------------------------------------------------------------------------
class ScreenTime:
    """One per config entry: who's linked, the locks Family Hub made, and Family Safety limits to put back."""

    def __init__(self, hass: HomeAssistant, entry_data: dict[str, Any], store: Store) -> None:
        self.hass = hass
        self.entry_data = entry_data
        self.store = store
        # locks[uid] = {"reasons": {reason: started iso}, "owned": [[kind, entity_id], ...]}
        # released[uid] = the day "until the jobs are done" was let go (safety or a grown-up), so it doesn't lock again
        # restore = [{entity, value, date}] Family Safety limits raised by a reward, back to value after that day
        self.data: dict[str, Any] = {"locks": {}, "released": {}, "restore": []}
        self._names: dict[str, str] = {}
        self._kids: Optional[list[dict[str, Any]]] = None
        self._kids_at: Optional[datetime] = None

    async def async_load(self) -> None:
        saved = await self.store.async_load() or {}
        for k in self.data:
            if isinstance(saved.get(k), type(self.data[k])):
                self.data[k] = saved[k]

    async def _save(self) -> None:
        await self.store.async_save(self.data)

    async def settings(self) -> dict[str, Any]:
        store = self.entry_data.get("settings_store")
        return (await store.async_load() or {}) if store else {}

    def kids(self, fresh: bool = False) -> list[dict[str, Any]]:
        now = dt_util.utcnow()
        if fresh or self._kids is None or self._kids_at is None or (now - self._kids_at).total_seconds() > 60:
            try:
                self._kids = discover(self.hass)
            except Exception as err:  # noqa: BLE001 - never break Family Hub over someone else's integration
                _LOGGER.debug("Family Hub: screen time discovery failed: %s", err)
                self._kids = []
            self._kids_at = now
        return self._kids

    async def _name(self, uid: str, profiles: dict[str, Any]) -> str:
        prof = profiles.get(uid) or {}
        if prof.get("displayName"):
            return str(prof["displayName"])
        if uid not in self._names:
            from . import chores_websocket_api as cws  # noqa: PLC0415

            self._names[uid] = await cws._user_display_name(self.hass, uid)  # noqa: SLF001
        return self._names[uid]

    async def linked(self, uid: str, settings: Optional[dict[str, Any]] = None) -> tuple[dict[str, Any], list[dict[str, Any]]]:
        settings = settings if settings is not None else await self.settings()
        profiles = _profiles(settings)
        prof = profiles.get(uid) or {}
        cfg = normalize(prof.get("screenTime"))
        if prof.get("isKioskAccount"):
            return cfg, []
        return cfg, match(self.kids(), await self._name(uid, profiles), cfg)

    async def person(self, uid: str) -> Optional[dict[str, Any]]:
        """What the cards show for one person, or None when they aren't linked."""
        cfg, kids = await self.linked(uid)
        if not kids:
            return None
        stats = [status(self.hass, k) for k in kids]
        lefts = [s["left"] for s in stats if s["left"] is not None]
        lock = self.data["locks"].get(uid) or {}
        reasons = sorted(lock.get("reasons") or {})
        why = None
        chores = self.entry_data.get("chores") or {}
        for r in reasons:
            if r.startswith("chore:"):
                c = chores.get(r[6:]) if isinstance(chores, dict) else None
                why = {"kind": "chore", "chore_id": r[6:], "title": (c or {}).get("title") or ""}
                break
        if why is None and "jobs" in reasons:
            why = {"kind": "jobs"}
        return {
            "user_id": uid,
            "show_left": cfg["showLeft"],
            "left": min(lefts) if lefts else None,
            "locked": any(s["locked"] for s in stats),
            "locked_by_family_hub": bool(lock.get("owned")),
            "why": why,
            "services": stats,
        }

    async def state(self) -> dict[str, Any]:
        settings = await self.settings()
        kids = self.kids(fresh=True)
        people = {}
        for uid in settings.get("memberUserIds") or []:
            p = await self.person(uid)
            if p:
                people[uid] = p
        return {
            "installed": sorted({k["provider"] for k in kids} | set(self._installed())),
            "children": [{"key": k["key"], "id": k["id"], "provider": k["provider"], "name": k["name"], "devices": [p["name"] for p in k["phones"]]} for k in kids],
            "people": people,
        }

    def _installed(self) -> list[str]:
        try:
            return [e.domain for e in self.hass.config_entries.async_entries() if e.domain in PROVIDERS]
        except Exception:  # noqa: BLE001
            return []

    async def _call(self, domain: str, service: str, data: dict[str, Any]) -> bool:
        try:
            await self.hass.services.async_call(domain, service, data, blocking=True)
            return True
        except Exception as err:  # noqa: BLE001 - their APIs are unofficial; never break Family Hub
            _LOGGER.warning("Family Hub: screen time %s.%s failed: %s", domain, service, err)
            return False

    def _fire(self, kind: str, **data: Any) -> None:
        try:
            self.hass.bus.async_fire(EVENT, {"type": kind, **data})
        except Exception:  # noqa: BLE001
            pass

    def _changed(self, uid: Optional[str] = None) -> None:
        async_dispatcher_send(self.hass, SIGNAL, uid)

    # -- locking -----------------------------------------------------------------------------------------------------
    async def lock(self, uid: str, reason: str) -> bool:
        """Lock their devices for `reason` (a chore, or today's jobs). Devices already locked are left alone."""
        cfg, kids = await self.linked(uid)
        if not kids:
            return False
        entry = self.data["locks"].setdefault(uid, {"reasons": {}, "owned": []})
        new = reason not in entry["reasons"]
        entry["reasons"].setdefault(reason, dt_util.utcnow().isoformat())
        owned = {tuple(o) for o in entry["owned"]}
        for kid in kids:
            for kind, ent in targets(kid):
                if (kind, ent) in owned:
                    continue
                if is_locked(self.hass, kind, ent):
                    continue  # already locked by something else (bedtime, a parent): not ours to unlock later
                svc = "turn_off" if kind == "google" else "turn_on"
                if await self._call("switch", svc, {"entity_id": ent}):
                    entry["owned"].append([kind, ent])
        await self._save()
        if new:
            self._fire("locked", user_id=uid, reason=reason)
        self._changed(uid)
        return True

    async def release(self, uid: str, reason: Optional[str] = None) -> bool:
        """Let go of one reason (or all of them). Unlocks only what Family Hub locked, once no reason is left."""
        entry = self.data["locks"].get(uid)
        if not entry:
            return False
        if reason is None:
            entry["reasons"].clear()
        elif reason in entry["reasons"]:
            entry["reasons"].pop(reason, None)
        else:
            return False
        if entry["reasons"]:
            await self._save()
            self._changed(uid)
            return True
        for kind, ent in entry["owned"]:
            if is_locked(self.hass, kind, ent) is False:
                continue
            await self._call("switch", "turn_on" if kind == "google" else "turn_off", {"entity_id": ent})
        self.data["locks"].pop(uid, None)
        await self._save()
        self._fire("unlocked", user_id=uid, reason=reason or "all")
        self._changed(uid)
        return True

    async def unlock_now(self, uid: str) -> bool:
        """A grown-up's Unlock now: every reason goes, and "until the jobs are done" stays off for today."""
        self.data["released"][uid] = dt_util.now().date().isoformat()
        ok = await self.release(uid)
        await self._save()
        return ok

    # -- chores ------------------------------------------------------------------------------------------------------
    def _chore(self, chore_id: Any) -> Optional[dict[str, Any]]:
        chores = self.entry_data.get("chores") or {}
        c = chores.get(chore_id) if isinstance(chores, dict) and chore_id else None
        return c if isinstance(c, dict) else None

    async def on_chore_started(self, chore_id: str, uid: Optional[str]) -> None:
        chore = self._chore(chore_id)
        rule = normalize_chore_lock((chore or {}).get("screen_lock"))
        uid = uid or (chore or {}).get("assigned_to")
        if rule and uid and chore and chore.get("status") == "open":
            await self.lock(uid, f"chore:{chore_id}")

    async def on_chore_event(self, data: dict[str, Any]) -> None:
        chore_id = data.get("chore_id")
        kind = data.get("event")
        if kind == "in_progress":
            await self.on_chore_started(chore_id, data.get("assigned_to"))
            return
        reason = f"chore:{chore_id}"
        uid = next((u for u, e in self.data["locks"].items() if reason in (e.get("reasons") or {})), None)
        if uid is None:
            return
        chore = self._chore(chore_id)
        rule = normalize_chore_lock((chore or {}).get("screen_lock")) or {"unlock": "done"}
        status_ = data.get("status")
        if kind == "in_progress_cleared" or (chore is None) or (chore.get("assigned_to") not in (None, uid)):
            await self.release(uid, reason)
        elif status_ == "approved":
            await self.release(uid, reason)
        elif status_ and status_ != "open" and rule["unlock"] in ("done", "timer"):
            await self.release(uid, reason)

    async def on_timer_finished(self, data: dict[str, Any]) -> None:
        chore_id = data.get("chore_id")
        if not chore_id:
            return
        reason = f"chore:{chore_id}"
        rule = normalize_chore_lock((self._chore(chore_id) or {}).get("screen_lock"))
        if rule and rule["unlock"] == "timer":
            for uid, e in list(self.data["locks"].items()):
                if reason in (e.get("reasons") or {}):
                    await self.release(uid, reason)

    # -- extra time --------------------------------------------------------------------------------------------------
    async def add_time(self, uid: str, minutes: int, why: str = "") -> int:
        """Extra screen time today on every service they're linked to. Returns how many it reached."""
        minutes = max(1, min(1440, int(minutes)))
        _cfg, kids = await self.linked(uid)
        done = 0
        for kid in kids:
            if kid["provider"] == GOOGLE:
                ok = False
                for p in kid["phones"]:
                    ok = await self._call(GOOGLE, "add_time_bonus", {"entity_id": p["lock"], "bonus_minutes": minutes}) or ok
            else:
                ok = await self._raise_limit(kid, minutes)
            if ok:
                done += 1
        if done:
            self._fire("time_added", user_id=uid, minutes=minutes, reason=why)
            self._changed(uid)
        return done

    async def _raise_limit(self, kid: dict[str, Any], minutes: int) -> bool:
        now = dt_util.now()
        ent = (kid.get("limits") or {}).get(now.weekday())
        cur = _minutes(self.hass.states.get(ent)) if ent else None
        if cur is None:
            return False
        today = now.date().isoformat()
        if not any(r["entity"] == ent and r["date"] == today for r in self.data["restore"]):
            self.data["restore"].append({"entity": ent, "account": kid["id"], "value": cur, "date": today})
        new = int(min(1440, cur + minutes))
        h, m = divmod(new, 60)
        dow = (now.weekday() + 1) % 7  # Family Safety: 0 = Sunday
        ok = await self._call(MICROSOFT, "set_screentime_limit", {"account_id": kid["id"], "day_of_week": dow, "hours": h, "minutes": m})
        await self._save()
        return ok

    async def on_reward(self, data: dict[str, Any]) -> None:
        """A reward with screen minutes adds them when it's actually handed over."""
        uid = data.get("user_id")
        item_id = data.get("reward_id")
        rewards = self.entry_data.get("rewards") or {}
        item = next((it for it in rewards.get("catalog") or [] if isinstance(it, dict) and it.get("id") == item_id), None) or {}
        minutes = normalize_minutes(item.get("screen_minutes") or data.get("screen_minutes"))
        if not minutes or not uid:
            return
        kind = data.get("event")
        needs = bool(data.get("requires_fulfillment"))
        go = False
        if kind in ("redeemed", "granted"):
            go = not needs and not data.get("saved") and (data.get("redeem_mode") or "instant") != "banked"
        elif kind == "fulfilled":
            go = needs
        elif kind in ("bank_used", "bank_usage_fulfilled"):
            if (kind == "bank_used") != needs:
                try:
                    unit = float(item.get("stack_unit_amount") or 1) or 1.0
                    minutes = int(round(minutes * float(data.get("amount") or 1) / unit))
                except (TypeError, ValueError):
                    pass
                go = minutes > 0
        if go:
            await self.add_time(uid, minutes, why=str(data.get("title") or "reward"))

    # -- every minute ------------------------------------------------------------------------------------------------
    async def tick(self, _now: Any = None) -> None:
        now = dt_util.now()
        today = now.date().isoformat()
        changed = False
        # Family Safety limits a reward raised go back the next day
        keep = []
        for r in self.data["restore"]:
            if r.get("date") != today:
                try:
                    val = int(r["value"])
                    day = datetime.strptime(r["date"], "%Y-%m-%d")
                    h, m = divmod(val, 60)
                    await self._call(MICROSOFT, "set_screentime_limit", {"account_id": r.get("account"), "day_of_week": (day.weekday() + 1) % 7, "hours": h, "minutes": m})
                except (KeyError, TypeError, ValueError):
                    pass
                changed = True
            else:
                keep.append(r)
        self.data["restore"] = keep
        settings = await self.settings()
        chores = self.entry_data.get("chores") or {}
        t = now.hour * 60 + now.minute
        for uid in settings.get("memberUserIds") or []:
            cfg, kids = await self.linked(uid, settings)
            entry = self.data["locks"].get(uid) or {}
            reasons = dict(entry.get("reasons") or {})
            if not kids:
                if entry:
                    await self.release(uid)
                continue
            # the safety unlock: every lock lets go after its time, whatever happens
            for reason, started in reasons.items():
                st = dt_util.parse_datetime(started) if isinstance(started, str) else None
                if st is None or (dt_util.utcnow() - st).total_seconds() >= cfg["safetyUnlock"] * 60:
                    if reason == "jobs":
                        self.data["released"][uid] = today
                    await self.release(uid, reason)
                    self._fire("safety_unlock", user_id=uid, reason=reason)
                    changed = True
            # a chore lock whose chore is gone, done or no longer theirs
            for reason in list((self.data["locks"].get(uid) or {}).get("reasons") or {}):
                if reason.startswith("chore:"):
                    c = chores.get(reason[6:]) if isinstance(chores, dict) else None
                    if not isinstance(c, dict) or c.get("assigned_to") != uid or c.get("status") != "open" or (c.get("in_bin") and not c.get("dealt_on")):
                        await self.release(uid, reason)
                        changed = True
            # until today's jobs are done
            h, m = cfg["lockFrom"].split(":")
            want = (cfg["lockUntilJobs"] and t >= int(h) * 60 + int(m) and self.data["released"].get(uid) != today
                    and open_jobs(chores, uid, now) > 0)
            has = "jobs" in ((self.data["locks"].get(uid) or {}).get("reasons") or {})
            if want and not has:
                await self.lock(uid, "jobs")
                changed = True
            elif has and not want:
                await self.release(uid, "jobs")
                changed = True
        for uid in [u for u in self.data["released"] if self.data["released"][u] != today]:
            self.data["released"].pop(uid, None)
            changed = True
        if changed:
            await self._save()


def get(hass: HomeAssistant) -> Optional[ScreenTime]:
    entries = (hass.data.get(DOMAIN) or {}).get("entries") or {}
    entry_data = next(iter(entries.values()), None) if entries else None
    return entry_data.get("screen_time") if entry_data else None


async def _grown_up(hass: HomeAssistant, connection: Any, st: ScreenTime) -> bool:
    user = connection.user
    if user is None:
        return False
    if user.is_admin:
        return True
    prof = _profiles(await st.settings()).get(user.id) or {}
    return not prof.get("isChildAccount")


@websocket_api.websocket_command({vol.Required("type"): "family_hub/screen_time/state"})
@websocket_api.async_response
async def ws_state(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    st = get(hass)
    if st is None:
        connection.send_result(msg["id"], {"installed": [], "children": [], "people": {}})
        return
    connection.send_result(msg["id"], await st.state())


@websocket_api.websocket_command({vol.Required("type"): "family_hub/screen_time/unlock", vol.Required("user_id"): str})
@websocket_api.async_response
async def ws_unlock(hass: HomeAssistant, connection: Any, msg: dict[str, Any]) -> None:
    """A grown-up's Unlock now."""
    st = get(hass)
    if st is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not await _grown_up(hass, connection, st):
        connection.send_error(msg["id"], "forbidden", "Only a grown-up can unlock their devices.")
        return
    await st.unlock_now(msg["user_id"])
    connection.send_result(msg["id"], await st.state())


def register(hass: HomeAssistant) -> None:
    for cmd in (ws_state, ws_unlock):
        websocket_api.async_register_command(hass, cmd)


def listen(hass: HomeAssistant, st: ScreenTime) -> list[Any]:
    """Bus listeners: chore timers and chore changes (locks), and rewards (extra time). Returns the unsubscribers."""
    from .const import CHORE_EVENT_TYPE, EVENT_FAMILY_HUB_TIMER_FINISHED, EVENT_FAMILY_HUB_TIMER_STARTED, REWARD_EVENT_TYPE  # noqa: PLC0415

    def _run(coro: Any) -> None:
        hass.async_create_task(coro)

    @callback
    def _started(event: Any) -> None:
        d = event.data or {}
        if d.get("chore_id"):
            _run(st.on_chore_started(d["chore_id"], d.get("user_id")))

    @callback
    def _finished(event: Any) -> None:
        _run(st.on_timer_finished(event.data or {}))

    @callback
    def _chore(event: Any) -> None:
        _run(st.on_chore_event(event.data or {}))

    @callback
    def _reward(event: Any) -> None:
        _run(st.on_reward(event.data or {}))

    return [
        hass.bus.async_listen(EVENT_FAMILY_HUB_TIMER_STARTED, _started),
        hass.bus.async_listen(EVENT_FAMILY_HUB_TIMER_FINISHED, _finished),
        hass.bus.async_listen(CHORE_EVENT_TYPE, _chore),
        hass.bus.async_listen(REWARD_EVENT_TYPE, _reward),
    ]
