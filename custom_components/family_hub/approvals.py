"""Approvals still waiting after their day (2026.12.4, GitHub #54).

A repeating chore marked done but not approved before its next day, or a routine item ticked but not approved by
midnight, used to vanish: the chore was approved on its own (stars paid, nobody checked) and the routine item's stars
were lost. With the household setting "Old approvals: wait for a grown-up" (Settings > Chores, ``approvalsWait``, on by
default) they go on a waiting list instead, kept with the rewards (``rewards["waiting_approvals"]``), until a grown-up
approves (the stars are paid) or declines (no stars). The chore itself carries on to its next day as before.

An entry: {"id", "kind": "chore" | "routine", "ref_id", "user_id", "title", "stars", "day": "YYYY-MM-DD", "at"}.
Entries older than KEEP_DAYS are dropped.
"""
from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

try:
    from homeassistant.util import dt as dt_util
except ImportError:  # pragma: no cover - engine tests without Home Assistant
    dt_util = None

from .reward_engine import add_stars


def _today() -> date:
    return dt_util.now().date() if dt_util is not None else date.today()

KEEP_DAYS = 60
SETTING_KEY = "approvalsWait"


def wait_enabled(settings: Optional[dict[str, Any]]) -> bool:
    """The household setting - on unless switched off."""
    return not (isinstance(settings, dict) and settings.get(SETTING_KEY) is False)


def waiting(rewards: dict[str, Any]) -> list[dict[str, Any]]:
    items = rewards.get("waiting_approvals")
    if not isinstance(items, list):
        items = []
        rewards["waiting_approvals"] = items
    return items


def add_waiting(rewards: dict[str, Any], kind: str, ref_id: str, user_id: str, title: str, stars: int, day: Optional[str] = None) -> Optional[dict[str, Any]]:
    """Put one approval on the waiting list. Nothing for no stars or nobody to pay; one entry per thing per day."""
    stars = int(stars or 0)
    if stars <= 0 or not user_id:
        return None
    day = day or (_today() - timedelta(days=1)).isoformat()
    items = waiting(rewards)
    for it in items:
        if it.get("kind") == kind and it.get("ref_id") == ref_id and it.get("day") == day:
            return it
    entry = {
        "id": uuid.uuid4().hex[:12], "kind": kind, "ref_id": ref_id, "user_id": user_id,
        "title": str(title or ""), "stars": stars, "day": day, "at": datetime.now(timezone.utc).isoformat(),
    }
    items.append(entry)
    prune(rewards)
    return entry


def prune(rewards: dict[str, Any], today: Optional[date] = None) -> bool:
    today = today or _today()
    cutoff = (today - timedelta(days=KEEP_DAYS)).isoformat()
    items = waiting(rewards)
    keep = [it for it in items if isinstance(it, dict) and str(it.get("day") or "") >= cutoff]
    if len(keep) != len(items):
        rewards["waiting_approvals"] = keep
        return True
    return False


def resolve(rewards: dict[str, Any], entry_id: str, approve: bool, approver: Optional[str] = None) -> Optional[dict[str, Any]]:
    """Approve (pay the stars) or decline one waiting approval; returns it, or None if it isn't waiting."""
    items = waiting(rewards)
    for i, it in enumerate(items):
        if it.get("id") != entry_id:
            continue
        items.pop(i)
        if approve:
            what = "Chore approved" if it.get("kind") == "chore" else "Routine item approved"
            add_stars(rewards, it["user_id"], int(it.get("stars") or 0), reason=f"{what}: {it.get('title')} ({it.get('day')})",
                      source="chore_approved" if it.get("kind") == "chore" else "routine_approved")
        it = dict(it, resolved="approved" if approve else "declined", resolved_by=approver)
        return it
    return None
