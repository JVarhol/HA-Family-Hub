"""Gentle nudges for daily chores (2026.11.3.12), made for brains that tune out the same reminder seen too often.

Per person (``people[uid]["nudge"]`` in the daily chores settings): ``off``, ``gentle`` (at most 2 a day, 3 hours apart)
or ``more`` (at most 3, 2 hours apart), only between the deal time and ``nudge_until`` (20:00 by default), and only
while they have a dealt chore still open.

- **Never the same twice in a row.** Each nudge picks a different wording, title and emoji from the last one, and if
  they have a Companion screen it takes turns between their phone and that screen.
- **Tiny start.** It names one chore - the shortest one left (important or due first when they're the same length) -
  with buttons: Start a 5-minute timer (and mark it in progress), Swap for another (a different chore straight away),
  and Not today (no more nudges today).
- **Backs off.** A nudge nobody answered makes the next one wait twice as long; after two in a row it stops for the day.
  Doing a chore or tapping a button resets that. Swapped chores aren't suggested again that day.
- **Momentum.** Finishing a dealt chore can bring one "Nice, that's 2 today - one more?" (at most 2 a day, never within
  20 minutes of another nudge), pointing at the next shortest one, or offering one from their bin.
- The phone keeps one nudge at a time (it replaces the last one). Every nudge also fires ``family_hub_chore_nudge``
  (user_id, chore_id, title, message, kind) for automations: a speaker, a lamp colour, anything.
"""
from __future__ import annotations

import logging
import random
from datetime import datetime, timedelta
from typing import Any, Optional

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from . import chore_engine
from .const import CHORE_EVENT_TYPE, CHORE_STATUS_APPROVED, CHORE_STATUS_OPEN, CHORE_STATUS_PENDING_VERIFICATION

_LOGGER = logging.getLogger(__name__)

EVENT = "family_hub_chore_nudge"
ACTION = "FH_NUDGE_"
LEVELS = {"gentle": {"cap": 2, "gap": 180}, "more": {"cap": 3, "gap": 120}}
FIRST_AFTER = (45, 90)  # minutes after the deal time for the day's first nudge
MOMENTUM_CAP = 2
MOMENTUM_QUIET = 20  # minutes
START_MINUTES = 5
MAX_SWAPS = 3

TEMPLATES = (
    "Got {min}? {title} {emoji}",
    "Quick win: {title} ({min})",
    "{title} - about {min}. Want to knock it out?",
    "Tiny one: {title}. Just start it, {min} tops.",
    "Your future self says thanks: {title} ({min}) {emoji}",
    "{emoji} {title}? It's a {min} job.",
    "If you've got a sec: {title}",
    "Easy pick: {title} ({min}). Start a 5-minute timer?",
    "Just 5 minutes on {title}? {emoji}",
    "Next up, if you're up for it: {title} ({min})",
)
MOMENTUM = (
    "Nice, that's {n} today! One more? {title} ({min}) {emoji}",
    "{n} done {emoji} On a roll - {title} is only {min}.",
    "Look at you go: {n} today. {title} next? ({min})",
)
MORE_FROM_BIN = (
    "Nice, that's {n} today {emoji} Want one more from your bin?",
    "{n} done! Feeling it? There's more in your bin {emoji}",
)
HEADS = ("Quick one", "Little nudge", "Hey {name}", "Family Hub", "When you're ready", "{emoji} Chores")
EMOJI = ("✨", "🌱", "🚀", "🎯", "💪", "🌟", "⚡", "🍀", "🙌", "🔥")


def _fmt_min(m: int) -> str:
    return f"{m} min" if m < 60 else (f"{m // 60} hr" if m % 60 == 0 else f"{m // 60} hr {m % 60} min")


def _pick(options: tuple, last: Optional[int], rng: random.Random) -> int:
    """Any index but the last one used."""
    choices = [i for i in range(len(options)) if i != last] or [0]
    return rng.choice(choices)


def open_dealt(chores: dict[str, dict[str, Any]], uid: str) -> list[dict[str, Any]]:
    return [c for c in chores.values() if c.get("assigned_to") == uid and c.get("dealt_on") and c.get("status") == CHORE_STATUS_OPEN]


def suggest(chores: dict[str, dict[str, Any]], uid: str, skip: set) -> Optional[dict[str, Any]]:
    """The easiest one to start: shortest first, then important, then due soonest. Never one they swapped away today."""
    from .daily_chores import estimate, _due  # noqa: PLC0415

    left = [c for c in open_dealt(chores, uid) if c["id"] not in skip and not c.get("in_progress")]
    if not left:
        return None

    def key(c: dict[str, Any]) -> tuple:
        due = _due(c)
        return (estimate(c), 0 if c.get("important") else 1, due.timestamp() if due else 9e12, str(c["id"]))

    return sorted(left, key=key)[0]


def _state(dc: Any, uid: str, today: str) -> dict[str, Any]:
    allst = dc.config.setdefault("nudge_state", {})
    st = allst.get(uid)
    if not isinstance(st, dict) or st.get("day") != today:
        # a new day: keep only what makes the next nudge look different from the last one
        old = st if isinstance(st, dict) else {}
        st = {"day": today, "sent": 0, "momentum": 0, "ignored": 0, "answered": True, "swapped": [], "stopped": False,
              "next_at": None, "last_at": None, "chore": None, "tpl": old.get("tpl"), "head": old.get("head"),
              "emoji": old.get("emoji"), "channel": old.get("channel")}
        allst[uid] = st
    return st


def _minutes(hhmm: str) -> int:
    h, m = hhmm.split(":")
    return int(h) * 60 + int(m)


async def _deliver(dc: Any, uid: str, st: dict[str, Any], chore: Optional[dict[str, Any]], message: str, head: str, kind: str,
                   actions: list[dict[str, str]]) -> None:
    hass = dc.hass
    from . import chores_websocket_api as cws  # noqa: PLC0415 - it imports half of Family Hub

    targets = await cws._notify_targets_for_user(hass, dc.entry_data, uid)  # noqa: SLF001
    comp = dc.entry_data.get("companion")
    has_screen = False
    if comp is not None:
        try:
            profile = ((await comp.settings()).get("userProfiles") or {}).get(uid) or {}
            has_screen = isinstance(profile.get("companion"), dict)
        except Exception:  # noqa: BLE001
            has_screen = False
    # take turns between their phone and their Companion screen, so it doesn't always look the same -
    # unless they picked one in their profile (2026.12.1.2)
    via = ((dc.config.get("people") or {}).get(uid) or {}).get("nudge_via", "both")
    if via == "phone":
        has_screen = False
    elif via == "companion":
        targets = []
    channel = "phone" if targets else ("screen" if has_screen else None)
    if targets and has_screen and kind == "nudge":
        channel = "screen" if st.get("channel") == "phone" else "phone"
    st["channel"] = channel
    if channel == "phone":
        await cws._send_instant_notification(hass, targets, head, message, {"tag": f"fh_nudge_{uid}", "actions": actions})  # noqa: SLF001
    elif channel == "screen":
        try:
            await comp.send_message(uid, message, None, "Family Hub")
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Family Hub: nudge to the Companion failed: %s", err)
    try:
        hass.bus.async_fire(EVENT, {"user_id": uid, "chore_id": chore["id"] if chore else None, "title": chore.get("title") if chore else None,
                                    "message": message, "kind": kind, "channel": channel})
    except Exception:  # noqa: BLE001
        pass


def _actions(uid: str, chore: Optional[dict[str, Any]], more_from_bin: bool = False) -> list[dict[str, str]]:
    if more_from_bin:
        return [{"action": f"{ACTION}MORE:{uid}", "title": "Give me one"}, {"action": f"{ACTION}SKIP:{uid}", "title": "I'm done for today"}]
    cid = chore["id"] if chore else ""
    return [
        {"action": f"{ACTION}START:{uid}:{cid}", "title": f"Start {START_MINUTES}-min timer"},
        {"action": f"{ACTION}SWAP:{uid}:{cid}", "title": "Swap for another"},
        {"action": f"{ACTION}SKIP:{uid}", "title": "Not today"},
    ]


async def send_nudge(dc: Any, uid: str, now: datetime, rng: Optional[random.Random] = None, kind: str = "nudge") -> bool:
    from .daily_chores import estimate  # noqa: PLC0415
    from . import chores_websocket_api as cws  # noqa: PLC0415

    rng = rng or random.Random()
    today = now.date().isoformat()
    st = _state(dc, uid, today)
    chore = suggest(dc.entry_data["chores"], uid, set(st["swapped"]))
    if chore is None and st["swapped"]:
        st["swapped"] = []  # they swapped them all: start over
        chore = suggest(dc.entry_data["chores"], uid, set())
    if chore is None:
        return False
    name = (await cws._user_display_name(dc.hass, uid) or "").split(" ")[0]  # noqa: SLF001
    st["tpl"] = _pick(TEMPLATES, st.get("tpl"), rng)
    st["head"] = _pick(HEADS, st.get("head"), rng)
    st["emoji"] = _pick(EMOJI, st.get("emoji"), rng)
    emoji = EMOJI[st["emoji"]]
    message = TEMPLATES[st["tpl"]].format(title=chore["title"], min=_fmt_min(estimate(chore)), emoji=emoji).strip()
    head = HEADS[st["head"]].format(name=name or "there", emoji=emoji)
    st["chore"] = chore["id"]
    st["last_at"] = now.isoformat()
    st["answered"] = False
    await _deliver(dc, uid, st, chore, message, head, kind, _actions(uid, chore))
    return True


def until_for(dc: Any, uid: str) -> int:
    """Minutes after midnight when nudges stop for them: their own time (2026.12.1.2), else the house's."""
    p = (dc.config.get("people") or {}).get(uid) or {}
    return _minutes(p.get("nudge_until") or dc.config.get("nudge_until") or "20:00")


async def tick(dc: Any, now: datetime, rng: Optional[random.Random] = None) -> None:
    """Every minute, for everyone with nudges on."""
    rng = rng or random.Random()
    today = now.date().isoformat()
    nowm = now.hour * 60 + now.minute
    from .daily_chores import deal_time_for  # noqa: PLC0415

    # nudges start from that day's deal time (Saturdays and Sundays can have their own)
    start = _minutes(deal_time_for(dc.config, now.date()))
    changed = False
    for uid, p in (dc.config.get("people") or {}).items():
        level = LEVELS.get(p.get("nudge"))
        if not level:
            continue
        st = _state(dc, uid, today)
        until = until_for(dc, uid)
        if st["stopped"] or st["sent"] >= level["cap"] or nowm < start or nowm >= until:
            continue
        if not open_dealt(dc.entry_data["chores"], uid):
            continue
        if st["next_at"] is None:
            first = start + rng.randint(*FIRST_AFTER)
            st["next_at"] = now.replace(hour=min(23, first // 60), minute=first % 60, second=0, microsecond=0).isoformat()
            changed = True
        if now < datetime.fromisoformat(st["next_at"]):
            continue
        # the last one wasn't answered: wait longer, and after two in a row, stop for today
        if st["sent"] and not st["answered"]:
            st["ignored"] += 1
            st["answered"] = True  # counted once
            changed = True
            if st["ignored"] >= 2:
                st["stopped"] = True
                continue
        if await send_nudge(dc, uid, now, rng):
            st["sent"] += 1
            gap = level["gap"] * (2 ** st["ignored"])
            st["next_at"] = (now + timedelta(minutes=gap + rng.randint(-15, 15))).isoformat()
        else:
            st["next_at"] = (now + timedelta(minutes=30)).isoformat()  # nothing to suggest right now (all in progress)
        changed = True
    if changed:
        await dc.save()


def _answered(st: dict[str, Any]) -> None:
    st["answered"] = True
    st["ignored"] = 0


async def on_action(dc: Any, action: str, now: Optional[datetime] = None) -> bool:
    """A button on a nudge was tapped on their phone."""
    if not isinstance(action, str) or not action.startswith(ACTION):
        return False
    now = dt_util.as_local(now or dt_util.now())
    kind, _, rest = action[len(ACTION):].partition(":")
    uid, _, cid = rest.partition(":")
    if not uid:
        return False
    st = _state(dc, uid, now.date().isoformat())
    _answered(st)
    chores = dc.entry_data["chores"]
    from . import chores_websocket_api as cws  # noqa: PLC0415

    if kind == "SKIP":
        st["stopped"] = True
    elif kind == "SWAP":
        if cid and cid not in st["swapped"]:
            st["swapped"].append(cid)
        swaps = st.setdefault("swaps", 0)
        if swaps < MAX_SWAPS:
            st["swaps"] = swaps + 1
            await send_nudge(dc, uid, now, kind="swap")
    elif kind == "START" and cid in chores and chores[cid].get("status") == CHORE_STATUS_OPEN:
        from .daily_chores import estimate  # noqa: PLC0415

        chore = chores[cid]
        try:
            chore_engine.set_chore_in_progress(chores, dc.hass, cid, uid, True)
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Family Hub: nudge couldn't mark %s in progress: %s", cid, err)
        try:
            await cws.async_start_standalone_timer(dc.hass, dc.entry_data, minutes=min(START_MINUTES, estimate(chore)),
                                                   label=chore["title"], user_id=uid, actor_id=uid, source="nudge")
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Family Hub: nudge couldn't start a timer: %s", err)
        await cws._save_chores(dc.hass, dc.entry_data)  # noqa: SLF001
    elif kind == "MORE":
        dealt = await dc.deal_now(only=uid, one_more=True, now=now)
        if dealt:
            await send_nudge(dc, uid, now, kind="more")
    await dc.save()
    return True


async def on_chore_event(dc: Any, data: dict[str, Any], now: Optional[datetime] = None, rng: Optional[random.Random] = None) -> None:
    """A dealt chore was finished: reset the back-off, and maybe one "one more?"."""
    from .daily_chores import estimate, candidates  # noqa: PLC0415

    if data.get("status") not in (CHORE_STATUS_PENDING_VERIFICATION, CHORE_STATUS_APPROVED) or data.get("previous_status") != CHORE_STATUS_OPEN:
        return
    uid = data.get("assigned_to")
    p = (dc.config.get("people") or {}).get(uid) or {}
    chore = dc.entry_data["chores"].get(data.get("chore_id")) or {}
    if not LEVELS.get(p.get("nudge")) or not chore.get("dealt_on"):
        return
    rng = rng or random.Random()
    now = dt_util.as_local(now or dt_util.now())
    today = now.date().isoformat()
    st = _state(dc, uid, today)
    _answered(st)
    nowm = now.hour * 60 + now.minute
    last = datetime.fromisoformat(st["last_at"]) if st.get("last_at") else None
    quiet = last is not None and now - last < timedelta(minutes=MOMENTUM_QUIET)
    if st["stopped"] or st["momentum"] >= MOMENTUM_CAP or quiet or nowm >= until_for(dc, uid):
        await dc.save()
        return
    chores = dc.entry_data["chores"]
    n = sum(1 for c in chores.values() if c.get("assigned_to") == uid and c.get("dealt_on") == today
            and c.get("status") in (CHORE_STATUS_PENDING_VERIFICATION, CHORE_STATUS_APPROVED))
    nxt = suggest(chores, uid, set(st["swapped"]))
    st["emoji"] = _pick(EMOJI, st.get("emoji"), rng)
    emoji = EMOJI[st["emoji"]]
    if nxt is not None:
        st["tpl_m"] = _pick(MOMENTUM, st.get("tpl_m"), rng)
        message = MOMENTUM[st["tpl_m"]].format(n=max(n, 1), title=nxt["title"], min=_fmt_min(estimate(nxt)), emoji=emoji)
        st["chore"] = nxt["id"]
        actions = _actions(uid, nxt)
    elif candidates(chores, uid):
        st["tpl_b"] = _pick(MORE_FROM_BIN, st.get("tpl_b"), rng)
        message = MORE_FROM_BIN[st["tpl_b"]].format(n=max(n, 1), emoji=emoji)
        st["chore"] = None
        actions = _actions(uid, None, more_from_bin=True)
    else:
        await dc.save()
        return
    st["momentum"] += 1
    st["last_at"] = now.isoformat()
    st["answered"] = True  # a "nice!" isn't something to be ignored
    await _deliver(dc, uid, st, nxt, message, "Family Hub", "momentum", actions)
    await dc.save()


def listen(hass: HomeAssistant, dc: Any) -> list:
    async def _on_chore(event: Any) -> None:
        try:
            await on_chore_event(dc, event.data or {})
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Family Hub: chore nudge after a chore failed: %s", err)

    async def _on_phone(event: Any) -> None:
        d = event.data or {}
        if not str(d.get("action") or "").startswith(ACTION):
            return
        try:
            await on_action(dc, d.get("action"))
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Family Hub: answering a chore nudge failed: %s", err)

    return [hass.bus.async_listen(CHORE_EVENT_TYPE, _on_chore), hass.bus.async_listen("mobile_app_notification_action", _on_phone)]
