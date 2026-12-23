"""Core chore business logic - assignment, the completion/verification state machine, dependencies, overdue penalties, streaks"""
from __future__ import annotations

import calendar
from copy import deepcopy
import logging
import uuid
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable, Optional

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from . import timer_engine

from .const import (
    CHORE_STATUS_SCHEDULED,
    CHORE_STATUS_EXPIRED,
    CHORE_KEY_STAR_REQUEST,
    STAR_REQUEST_MAX_STARS,
    CHORE_ASSIGNMENT_MODE_AUTO_ROTATION,
    CHORE_ASSIGNMENT_MODE_CHORE_BIN,
    CHORE_ASSIGNMENT_MODE_DIRECT,
    CHORE_ASSIGNMENT_MODE_FIRST_COME_FIRST_SERVED,
    CHORE_ASSIGNMENT_MODES,
    CHORE_BIN_SENTINEL,
    CHORE_EVENT_TYPE,
    CHORE_KEY_ALARM_AUDIENCE,
    CHORE_KEY_APPROVED_AT,
    CHORE_KEY_APPROVED_BY,
    CHORE_KEY_COMPLETED_AT,
    CHORE_KEY_COMPLETED_BY,
    CHORE_KEY_GROUP_ID,
    CHORE_KEY_IMPORTANT,
    CHORE_KEY_SHOW_ON_CALENDAR,
    CHORE_KEY_ROTATION_EVERY_DAYS,
    CHORE_KEY_ROTATION_START,
    CHORE_KEY_ROTATION_START_INDEX,
    CHORE_KEY_AWAY_MODE,
    CHORE_AWAY_NEXT,
    CHORE_AWAY_BIN,
    CHORE_AWAY_SKIP,
    CHORE_AWAY_MODES,
    CHORE_KEY_AWAY_COVER_FOR,
    CHORE_KEY_AWAY_SKIPPED_AT,
    CHORE_KEY_IN_PROGRESS,
    CHORE_KEY_NO_APPROVAL_REQUIRED,
    CHORE_KEY_OVERDUE_PENALTY_APPLIED,
    CHORE_KEY_QUANTITY_REMAINING,
    CHORE_KEY_QUANTITY_TOTAL,
    CHORE_KEY_TIMER_MINUTES,
    CHORE_KEY_RECUR_DUE_OFFSET_MINUTES,
    CHORE_KEY_RECUR_INTERVAL_UNIT,
    CHORE_KEY_RECUR_MONTH_NTH,
    CHORE_KEY_RECUR_NEXT_DUE,
    CHORE_KEY_REJECT_REASON,
    CHORE_KEY_REJECTED_AT,
    CHORE_KEY_REJECTED_BY,
    CHORE_KEY_REMINDER_MINUTES,
    CHORE_KEY_REMINDERS_FIRED,
    CHORE_KEY_UPDATED_AT,
    CHORE_RECUR_INTERVAL_UNIT_DAYS,
    CHORE_RECUR_INTERVAL_UNIT_MONTHS,
    CHORE_RECUR_INTERVAL_UNIT_WEEKS,
    CHORE_RECUR_INTERVAL_UNITS,
    CHORE_RECUR_MONTH_NTH_VALUES,
    CHORE_RECUR_TYPE_INTERVAL,
    CHORE_RECUR_TYPE_MONTHLY_NTH,
    CHORE_RECUR_TYPE_WEEKDAYS,
    CHORE_RECUR_TYPES,
    CHORE_STATUS_APPROVED,
    CHORE_STATUS_OPEN,
    CHORE_STATUS_PENDING_VERIFICATION,
    PERMISSION_AUTO_APPROVE,
)
from .reward_engine import add_stars

_LOGGER = logging.getLogger(__name__)


class ChoreError(Exception):
    """Raised for any invalid chore operation (bad state, missing dependency, unknown chore id, etc.)"""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


# Passed in (never imported) by every caller that wants assignment eligibility enforced - a user_id -> bool check.
IsUserEnabled = Callable[[str], bool]


def _check_user_enabled(is_user_enabled: Optional[IsUserEnabled], user_id: Optional[str]) -> None:
    """Raise ChoreError("user_chores_disabled", ...) if user_id names a real
    person (not None, not the Chore Bin) who isn't eligible for a new chore
    assignment right now - either they haven't been added to Family Hub at
    all, or they have but have been explicitly excluded from Chores/Rewards
    (see the IsUserEnabled docstring just above). Either way they don't get
    a board column, and don't get offered as a new assignee anywhere
    (direct assignment, rotation groups, self-serve claim). Deliberately
    never called for CHORE_BIN_SENTINEL or None - "send it back to the
    bin"/"leave unassigned" is always allowed regardless of eligibility."""
    if is_user_enabled is None or user_id in (None, CHORE_BIN_SENTINEL):
        return
    if not is_user_enabled(user_id):
        raise ChoreError(
            "user_chores_disabled",
            "This person isn't eligible to be assigned a chore right now (not a Family Hub member, or excluded from Chores).",
        )


def new_chore_id() -> str:
    return f"chr_{uuid.uuid4().hex[:12]}"


def new_group_id() -> str:
    """one of these is generated per multi-assignee create request (chores_websocket_api.ws_create_chore's fan-out) and stamped onto every chore created from it"""
    return f"grp_{uuid.uuid4().hex[:12]}"


def _now_iso() -> str:
    return dt_util.utcnow().isoformat()


def _parse_dt(value: Any) -> Optional[datetime]:
    if not value:
        return None
    if isinstance(value, datetime):
        parsed = value
    else:
        try:
            parsed = dt_util.parse_datetime(str(value))
        except (TypeError, ValueError):
            return None
    if parsed is None:
        return None
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=dt_util.get_default_time_zone())
    return parsed.astimezone(timezone.utc)


def _normalize_recur_interval_unit(value: Any) -> str:
    """Anything not one of the
    three real units (days/weeks/months) - including None, the value every
    chore saved before this field existed actually has - collapses to
    "days," the exact meaning "interval" always had before this feature,
    so nothing stored previously changes behavior."""
    if value in CHORE_RECUR_INTERVAL_UNITS:
        return value
    return CHORE_RECUR_INTERVAL_UNIT_DAYS


def _add_months(dt: datetime, months: int) -> datetime:
    """Adds `months` calendar months to `dt`, clamping the day-of-month to the target month's own last day when the original day doesn't exist there"""
    total_month_index = dt.month - 1 + months
    year = dt.year + total_month_index // 12
    month = total_month_index % 12 + 1
    last_day = calendar.monthrange(year, month)[1]
    day = min(dt.day, last_day)
    return dt.replace(year=year, month=month, day=day)


def _normalize_recur_type(value: Any) -> Optional[str]:
    value = value or None
    if value is None:
        return None
    if value not in CHORE_RECUR_TYPES:
        raise ChoreError("invalid_recur_type", f"Unknown recur_type: {value!r}")
    return value


def _normalize_quantity_total(value: Any) -> Optional[int]:
    """Quantity-based chores ("3 loads of laundry") - None/0/blank all mean
    "not a quantity chore," same as every other opt-in numeric field in
    this file (star_value, overdue_penalty). Anything below 1 collapses to
    None rather than raising, since the Create/Edit Chore modal's quantity
    field is just an optional number input a household can leave blank -
    there's no meaningful distinction between "left blank" and "typed 0."""
    if value in (None, ""):
        return None
    try:
        n = int(value)
    except (TypeError, ValueError):
        return None
    return n if n >= 1 else None


def _normalize_recur_weekdays(value: Any) -> list[int]:
    """0=Monday..6=Sunday, matching Python's own date.weekday()/datetime."""
    days: list[int] = []
    for d in value or []:
        try:
            d_int = int(d)
        except (TypeError, ValueError):
            continue
        if 0 <= d_int <= 6 and d_int not in days:
            days.append(d_int)
    return sorted(days)


def _normalize_recur_month_nth(value: Any) -> Optional[int]:
    """which occurrence of the selected weekday(s) within a month -
    1/2/3/4 for "the Nth," -1 for "the last" (matches Google Calendar's own
    "Monthly on the last ..." option), None when not a monthly_nth chore or
    left blank. Anything else (0, 5+, garbage) collapses to None the same
    "opt-in field, blank on anything unrecognized" way every other numeric
    field in this module behaves - _compute_next_recur_due simply treats a
    None nth as "nothing to compute," the same as an empty weekday
    selection."""
    if value in (None, ""):
        return None
    try:
        n = int(value)
    except (TypeError, ValueError):
        return None
    return n if n in CHORE_RECUR_MONTH_NTH_VALUES else None


def _nth_weekday_of_month(year: int, month: int, weekdays: set[int], nth: int) -> Optional[date]:
    """Every date in (year, month) whose weekday() is in `weekdays`, sorted, then the nth one (1-indexed) or the last one (nth == -1)."""
    if not weekdays:
        return None
    days_in_month = calendar.monthrange(year, month)[1]
    matches = [
        date(year, month, day)
        for day in range(1, days_in_month + 1)
        if date(year, month, day).weekday() in weekdays
    ]
    if not matches:
        return None
    if nth == -1:
        return matches[-1]
    idx = nth - 1
    return matches[idx] if 0 <= idx < len(matches) else None


def _normalize_reminder_minutes(value: Any) -> list[int]:
    """A chore's own reminder_minutes - deliberately as permissive as the calendar card's own event-reminder marker parsing"""
    minutes: list[int] = []
    for v in value or []:
        try:
            n = int(v)
        except (TypeError, ValueError):
            continue
        if n > 0:
            minutes.append(n)
    return sorted(set(minutes))


def _calendar_at(day: date, clock: str = "00:00") -> datetime:
    """HA wall time -> UTC. Use the first fold; move imaginary times forward by the DST gap."""
    hour, minute = map(int, clock.split(":"))
    local = datetime(day.year, day.month, day.day, hour, minute,
                     tzinfo=dt_util.get_default_time_zone(), fold=0)
    return local.astimezone(timezone.utc)


def _calendar_occurrence(
    chore: dict[str, Any], reference: datetime, *, previous: bool = False,
) -> Optional[datetime]:
    """One calendar for runtime and forecasts: first start > reference, or last <= it.

    Intervals use the initial local date, including month-end clamping from that
    original date. Searching backwards lets startup jump directly to the relevant
    occurrence, without replaying missed days. Availability is always HA wall time.
    """
    if not chore.get("recur_type"):
        return None
    anchor = _parse_dt(chore.get("recur_anchor"))
    if anchor is None:
        return None
    anchor_day = dt_util.as_local(anchor).date()
    reference_day = dt_util.as_local(reference).date()
    clock = chore.get("recur_available_time") or "00:00"
    recur_type = chore["recur_type"]

    def choose(days: list[date]) -> Optional[datetime]:
        candidates = [_calendar_at(day, clock) for day in days if day >= anchor_day]
        eligible = [candidate for candidate in candidates if (candidate <= reference if previous else candidate > reference)]
        return (max(eligible) if previous else min(eligible)) if eligible else None

    if recur_type == CHORE_RECUR_TYPE_INTERVAL:
        n = max(1, int(chore.get("recur_interval_days") or 1))
        unit = _normalize_recur_interval_unit(chore.get(CHORE_KEY_RECUR_INTERVAL_UNIT))
        if unit == CHORE_RECUR_INTERVAL_UNIT_MONTHS:
            k = max(0, ((reference_day.year - anchor_day.year) * 12 + reference_day.month - anchor_day.month) // n)
            return choose([_add_months(datetime.combine(anchor_day, datetime.min.time()), step * n).date()
                           for step in (k - 1, k, k + 1) if step >= 0])
        period = n * (7 if unit == CHORE_RECUR_INTERVAL_UNIT_WEEKS else 1)
        k = max(0, (reference_day - anchor_day).days // period)
        return choose([anchor_day + timedelta(days=step * period)
                       for step in (k - 1, k, k + 1) if step >= 0])
    weekdays = set(_normalize_recur_weekdays(chore.get("recur_weekdays")))
    if not weekdays:
        return None
    day = max(anchor_day, reference_day)
    direction = -1 if previous else 1
    if recur_type == CHORE_RECUR_TYPE_WEEKDAYS:
        return choose([candidate for offset in range(8)
                       if (candidate := day + timedelta(days=direction * offset)).weekday() in weekdays])
    if recur_type == CHORE_RECUR_TYPE_MONTHLY_NTH:
        nth = _normalize_recur_month_nth(chore.get(CHORE_KEY_RECUR_MONTH_NTH))
        if nth is None:
            return None
        for offset in range(24):
            month = _add_months(datetime(day.year, day.month, 1), direction * offset)
            candidate = _nth_weekday_of_month(month.year, month.month, weekdays, nth)
            result = choose([candidate]) if candidate else None
            if result is not None:
                return result
    return None


def _normalize_recur_due_offset_minutes(
    value: Any, minimum: int = 1, label: str = "Time until overdue",
) -> Optional[int]:
    """Validate optional whole minutes without rounding or clamping."""
    if value is None or value == "":
        return None
    message = f"{label} must be a whole number of at least {minimum} minutes, or left blank."
    try:
        if isinstance(value, bool) or not isinstance(value, (int, str)):
            raise ValueError
        if isinstance(value, str) and not value.isdecimal():
            raise ValueError
        n = int(value)
        if n < minimum:
            raise ValueError
    except (TypeError, ValueError, OverflowError):
        raise ChoreError("invalid_duration", message) from None
    return n


def _scheduling_fields(payload: dict[str, Any], existing: Optional[dict[str, Any]] = None) -> dict[str, Any]:
    """Validate inputs and their merged relationship before mutating a record.

    An unchanged legacy zero is retained internally; explicitly submitted zeros
    are always rejected. Partial updates still validate the resulting pair.
    """
    fields = {}
    for key, minimum, label in (("recur_due_offset_minutes", 1, "Time until overdue"),
                                ("expiration_minutes", 15, "Automatic expiration")):
        if key in payload:
            fields[key] = _normalize_recur_due_offset_minutes(payload[key], minimum, label)
    merged = {**(existing or {}), **fields}
    delay, expiration = merged.get("recur_due_offset_minutes"), merged.get("expiration_minutes")
    if delay is not None and expiration is not None and expiration <= delay:
        raise ChoreError("invalid_expiration", "Automatic expiration must be strictly later than the time until overdue.")
    if "recur_available_time" in payload:
        clock = payload["recur_available_time"] or "00:00"
        try:
            if len(clock) != 5 or clock[2] != ":":
                raise ValueError
            hour, minute = map(int, clock.split(":"))
            if not (0 <= hour < 24 and 0 <= minute < 60):
                raise ValueError
        except (TypeError, ValueError):
            raise ChoreError("invalid_available_time", "Use HH:MM for the availability time.") from None
        fields["recur_available_time"] = clock
    if "available_at" in payload:
        value = payload["available_at"]
        parsed = _parse_dt(value)
        if value and parsed is None:
            raise ChoreError("invalid_available_at", "Availability must be an ISO date/time.")
        fields["available_at"] = parsed.isoformat() if parsed else None
    return fields


def _set_occurrence_dates(chore: dict[str, Any], available: datetime) -> None:
    chore["available_at"] = available.isoformat()
    chore[CHORE_KEY_REMINDERS_FIRED] = []
    delay = chore.get(CHORE_KEY_RECUR_DUE_OFFSET_MINUTES)
    expiration = chore.get("expiration_minutes")
    chore["due_date"] = (available + timedelta(minutes=delay)).isoformat() if delay is not None else None
    chore["expires_at"] = (available + timedelta(minutes=expiration)).isoformat() if expiration is not None else None
    nxt = _calendar_occurrence(chore, available)
    chore[CHORE_KEY_RECUR_NEXT_DUE] = nxt.isoformat() if nxt else None


def _initialize_schedule(chore: dict[str, Any], now: datetime, *, require_future: bool = False) -> None:
    available = _parse_dt(chore.get("available_at"))
    if chore.get("recur_type"):
        anchor_day = dt_util.as_local(available or now).date()
        chore["recur_anchor"] = _calendar_at(anchor_day, chore.get("recur_available_time") or "00:00").isoformat()
        if require_future and _parse_dt(chore["recur_anchor"]) <= now:
            raise ChoreError("past_availability", "Choose a next availability strictly in the future (Home Assistant timezone).")
        available = _calendar_occurrence(chore, _parse_dt(chore["recur_anchor"]) - timedelta(microseconds=1))
        if available is None:
            raise ChoreError("invalid_recurrence", "Select valid days and a monthly occurrence where required.")
    if require_future and (available is None or available <= now):
        raise ChoreError("past_availability", "Choose a next availability strictly in the future (Home Assistant timezone).")
    _set_occurrence_dates(chore, available or now)
    chore["status"] = CHORE_STATUS_SCHEDULED if available and available > now else CHORE_STATUS_OPEN
    due = _parse_dt(chore.get("due_date"))
    chore[CHORE_KEY_OVERDUE_PENALTY_APPLIED] = bool(due and due < now)
    expiry = _parse_dt(chore.get("expires_at"))
    if expiry and expiry <= now:
        chore["status"] = CHORE_STATUS_EXPIRED


def migrate_chore(chore: dict[str, Any], now: Optional[datetime] = None) -> bool:
    """One-time, non-destructive baseline: the original calendar phase is unknowable.

    Preserve the current occurrence's deadline/status and scheduling settings.
    Use the known next date (waiting), else due-offset, else creation date as the
    future calendar baseline. No previous occurrences or penalties are invented.
    """
    if chore.get("schedule_version") == 1:
        return False
    now = now or dt_util.utcnow()
    due = _parse_dt(chore.get("due_date"))
    nxt = _parse_dt(chore.get(CHORE_KEY_RECUR_NEXT_DUE))
    offset = int(chore.get(CHORE_KEY_RECUR_DUE_OFFSET_MINUTES) or 0)
    created = _parse_dt(chore.get("created_at")) or now
    baseline = nxt or (due - timedelta(minutes=offset) if due else created)
    chore.update(schedule_version=1, recur_available_time="00:00", expiration_minutes=None,
                 expires_at=None)
    # Old 0 meant an immediate deadline after reset, not the absence of a delay.
    chore[CHORE_KEY_RECUR_DUE_OFFSET_MINUTES] = offset if CHORE_KEY_RECUR_DUE_OFFSET_MINUTES in chore or due else None
    chore["available_at"] = min(created, now).isoformat()
    if chore.get("recur_type"):
        chore["recur_anchor"] = _calendar_at(dt_util.as_local(baseline).date()).isoformat()
        # 2026.12.2 (merging PR #51): a repeating chore keeps its due time. Before, each repeat opened at the start
        # of its day and kept the time of day it was due ("Dishes, due 7 PM" every day); now an occurrence is due
        # "time until overdue" after it opens at 00:00, so that time becomes the time from the start of the day to
        # the old due time (plus any old offset). Without this every existing daily chore was due at midnight.
        # A done one waiting for its next date (no due date yet) was due next date + offset, so the same applies.
        target = due if due is not None else (
            nxt + timedelta(minutes=offset) if nxt is not None and chore.get(CHORE_KEY_RECUR_DUE_OFFSET_MINUTES) is not None else None)
        if target is not None:
            day_start = _calendar_at(dt_util.as_local(target - timedelta(minutes=offset)).date())
            chore[CHORE_KEY_RECUR_DUE_OFFSET_MINUTES] = max(0, int((target - day_start).total_seconds() // 60))
        reference = _parse_dt(chore["recur_anchor"]) - timedelta(microseconds=1) if nxt else now
        future = _calendar_occurrence(chore, reference)
        chore[CHORE_KEY_RECUR_NEXT_DUE] = future.isoformat() if future else None
        # ...and one whose day hasn't come yet waits for it (GitHub #38): it opens on that day, not right away
        if chore.get("status") == CHORE_STATUS_OPEN and not nxt and due is not None and not chore.get(CHORE_KEY_IN_PROGRESS):
            first = _parse_dt(chore["recur_anchor"])
            if first is not None and first > now:
                chore["available_at"] = first.isoformat()
                chore["status"] = CHORE_STATUS_SCHEDULED
                after = _calendar_occurrence(chore, first)  # as _set_occurrence_dates: the one after this
                chore[CHORE_KEY_RECUR_NEXT_DUE] = after.isoformat() if after else None
    return True


def default_chore(**overrides: Any) -> dict[str, Any]:
    """A fully-populated chore record with every schema field defaulted,
    then overridden by whatever the caller actually specified. Used by both
    create_chore (fresh chore) and tests (building fixtures without having
    to restate every field)."""
    chore: dict[str, Any] = {
        "id": overrides.get("id") or new_chore_id(),
        "title": "",
        "assigned_to": None,
        "assignment_mode": CHORE_ASSIGNMENT_MODE_DIRECT,
        "rotation_group": [],
        "rotation_pointer": 0,
        "star_value": 0,
        "due_date": None,
        "overdue_penalty": 0,
        CHORE_KEY_REMINDER_MINUTES: [],
        "notes": "",
        "status": CHORE_STATUS_OPEN,
        "streak_count": 0,
        "dependencies": [],
        "auto_create_trigger": None,
        "auto_complete_trigger": None,
        "recur_type": None,
        "recur_interval_days": 0,
        CHORE_KEY_RECUR_INTERVAL_UNIT: CHORE_RECUR_INTERVAL_UNIT_DAYS,
        "recur_weekdays": [],
        CHORE_KEY_RECUR_MONTH_NTH: None,
        CHORE_KEY_RECUR_DUE_OFFSET_MINUTES: None,
        "schedule_version": 1,
        "available_at": None,
        "recur_anchor": None,
        "recur_available_time": "00:00",
        "expiration_minutes": None,
        "expires_at": None,
        CHORE_KEY_RECUR_NEXT_DUE: None,
        "created_at": _now_iso(),
        CHORE_KEY_UPDATED_AT: _now_iso(),
        CHORE_KEY_OVERDUE_PENALTY_APPLIED: False,
        CHORE_KEY_COMPLETED_BY: None,
        CHORE_KEY_COMPLETED_AT: None,
        CHORE_KEY_APPROVED_BY: None,
        CHORE_KEY_APPROVED_AT: None,
        CHORE_KEY_REJECTED_BY: None,
        CHORE_KEY_REJECTED_AT: None,
        CHORE_KEY_REJECT_REASON: None,
        CHORE_KEY_REMINDERS_FIRED: [],
        CHORE_KEY_NO_APPROVAL_REQUIRED: False,
        CHORE_KEY_QUANTITY_TOTAL: None,
        CHORE_KEY_QUANTITY_REMAINING: None,
        CHORE_KEY_IMPORTANT: False,
        CHORE_KEY_SHOW_ON_CALENDAR: False,
        CHORE_KEY_ROTATION_EVERY_DAYS: 0,
        CHORE_KEY_ROTATION_START: None,
        CHORE_KEY_ROTATION_START_INDEX: 0,
        CHORE_KEY_AWAY_MODE: None,
        CHORE_KEY_AWAY_COVER_FOR: None,
        CHORE_KEY_AWAY_SKIPPED_AT: None,
        CHORE_KEY_IN_PROGRESS: False,
        CHORE_KEY_GROUP_ID: None,
        CHORE_KEY_STAR_REQUEST: False,
        # 2026.11.3.11 daily chores (see daily_chores.py): about how long it takes, whether it waits in its person's own
        # bin until it's dealt to them, and the day it was dealt (None = not dealt / back in the bin)
        "estimate_minutes": 0,
        "in_bin": False,
        "dealt_on": None,
    }
    chore.update(overrides)
    return chore


def _normalize_screen_lock(raw: Any) -> Optional[dict[str, Any]]:
    """2026.11.3: {"on": True, "unlock": "done" | "timer" | "approved"}, or None (see screen_time.py)."""
    if not isinstance(raw, dict) or raw.get("on") is not True:
        return None
    return {"on": True, "unlock": raw.get("unlock") if raw.get("unlock") in ("done", "timer", "approved") else "done"}


def is_waiting_in_bin(chore: dict[str, Any]) -> bool:
    """Daily chores: in its person's own bin and not dealt to them yet, so it isn't theirs to do (or to be reminded
    about, or to lose stars over) yet."""
    return bool(chore.get("in_bin")) and chore.get("assignment_mode") == CHORE_ASSIGNMENT_MODE_DIRECT \
        and not chore.get("dealt_on") and chore.get("status") == CHORE_STATUS_OPEN


def normalize_estimate(value: Any) -> int:
    """About how many minutes a chore takes (0 = not set), 1-600."""
    try:
        n = int(value or 0)
    except (TypeError, ValueError):
        return 0
    return max(0, min(600, n))


def _fire_chore_event(
    hass: HomeAssistant,
    chore: dict[str, Any],
    *,
    previous_status: Optional[str],
    actor: Optional[str] = None,
    extra: Optional[dict[str, Any]] = None,
) -> None:
    payload = {
        "chore_id": chore["id"],
        "title": chore.get("title"),
        "status": chore.get("status"),
        "previous_status": previous_status,
        "assigned_to": chore.get("assigned_to"),
        "actor": actor,
    }
    if extra:
        payload.update(extra)
    try:
        hass.bus.async_fire(CHORE_EVENT_TYPE, payload)
    except Exception as err:  # noqa: BLE001 - a listener misbehaving must never break the chore action itself
        _LOGGER.warning("Family Hub: error firing %s: %s", CHORE_EVENT_TYPE, err)


def _normalize_rotation_every_days(value: Any) -> int:
    try:
        n = int(value or 0)
    except (TypeError, ValueError):
        return 0
    return max(0, min(n, 366))


def _normalize_rotation_start(value: Any) -> Optional[str]:
    """YYYY-MM-DD (the local day the first person's turn starts), or None"""
    if not value:
        return None
    s = str(value)[:10]
    try:
        return date.fromisoformat(s).isoformat()
    except ValueError:
        return None


def _local_date(when: Optional[datetime]) -> date:
    when = when or dt_util.utcnow()
    try:
        return dt_util.as_local(when).date()
    except Exception:  # noqa: BLE001 - a naive datetime in a test
        return when.date()


def _block_rotation_assignee(chore: dict[str, Any], when: Optional[datetime]) -> Optional[tuple[int, str]]:
    """(index, user) whose turn it is on `when` for a chore that rotates in blocks of days (GitHub #27), else None"""
    every = _normalize_rotation_every_days(chore.get(CHORE_KEY_ROTATION_EVERY_DAYS))
    group = chore.get("rotation_group") or []
    if chore.get("assignment_mode") != CHORE_ASSIGNMENT_MODE_AUTO_ROTATION or not every or not group:
        return None
    start = _normalize_rotation_start(chore.get(CHORE_KEY_ROTATION_START))
    start_day = date.fromisoformat(start) if start else _local_date(None)
    blocks = (_local_date(when) - start_day).days // every  # floor, so days before the start count backwards too
    idx = (int(chore.get(CHORE_KEY_ROTATION_START_INDEX) or 0) + blocks) % len(group)
    return idx, group[idx]


def rotation_turn_ends(chore: dict[str, Any], when: Optional[datetime] = None) -> Optional[str]:
    """The last day (YYYY-MM-DD) of the current person's block, for "Emma's turn until Nov 14" - None if it doesn't rotate in blocks"""
    every = _normalize_rotation_every_days(chore.get(CHORE_KEY_ROTATION_EVERY_DAYS))
    if not every or _block_rotation_assignee(chore, when) is None:
        return None
    start = _normalize_rotation_start(chore.get(CHORE_KEY_ROTATION_START))
    start_day = date.fromisoformat(start) if start else _local_date(None)
    blocks = (_local_date(when) - start_day).days // every
    return (start_day + timedelta(days=(blocks + 1) * every - 1)).isoformat()


# ------------------------------------------------------------------ who's home (presence.py)
# __init__.py hands in presence.Presence.is_away once the badge calendars are read; until then nobody is away.
_AWAY_CHECK: Optional[Callable[[str, Optional[datetime]], bool]] = None


def set_away_checker(fn: Optional[Callable[[str, Optional[datetime]], bool]]) -> None:
    global _AWAY_CHECK
    _AWAY_CHECK = fn


def _is_away(user_id: Optional[str], when: Optional[datetime]) -> bool:
    if not _AWAY_CHECK or not user_id or user_id == CHORE_BIN_SENTINEL:
        return False
    try:
        return bool(_AWAY_CHECK(user_id, when))
    except Exception:  # noqa: BLE001 - a presence hiccup must never stop a chore
        return False


def _normalize_away_mode(value: Any) -> Optional[str]:
    return value if value in CHORE_AWAY_MODES else None


def away_mode(chore: dict[str, Any]) -> Optional[str]:
    """What this chore does when its person is away. Unset: a rotation goes to the next person who's home, a chore
    for one person is skipped that day. Chore Bin and first-come chores aren't anyone's, so being away doesn't matter."""
    mode = chore.get("assignment_mode")
    if mode not in (CHORE_ASSIGNMENT_MODE_AUTO_ROTATION, CHORE_ASSIGNMENT_MODE_DIRECT):
        return None
    chosen = _normalize_away_mode(chore.get(CHORE_KEY_AWAY_MODE))
    if chosen == CHORE_AWAY_NEXT and mode == CHORE_ASSIGNMENT_MODE_DIRECT:
        return CHORE_AWAY_BIN  # nobody to pass it on to
    return chosen or (CHORE_AWAY_NEXT if mode == CHORE_ASSIGNMENT_MODE_AUTO_ROTATION else CHORE_AWAY_SKIP)


def _away_outcome(chore: dict[str, Any], assignee: Optional[str], when: Optional[datetime]) -> tuple[str, Optional[str]]:
    """("keep", assignee) when they're home; otherwise ("move", the next home person or the Chore Bin) or ("skip", None)"""
    if not _is_away(assignee, when):
        return "keep", assignee
    mode = away_mode(chore)
    if mode is None:
        return "keep", assignee
    if mode == CHORE_AWAY_SKIP:
        return "skip", None
    if mode == CHORE_AWAY_NEXT:
        group = chore.get("rotation_group") or []
        if assignee in group:
            i = group.index(assignee)
            for step in range(1, len(group)):
                other = group[(i + step) % len(group)]
                if not _is_away(other, when):
                    return "move", other
    return "move", CHORE_BIN_SENTINEL


def apply_away(chore: dict[str, Any], now: Optional[datetime] = None) -> Optional[str]:
    """For an open occurrence: if its person is away on its day, pass it on (or skip it, for a repeating chore).
    Returns "moved", "skipped" or None. Leaves anything someone has started, finished or that's waiting alone."""
    if chore.get("status") != CHORE_STATUS_OPEN or chore.get(CHORE_KEY_IN_PROGRESS) or chore.get(CHORE_KEY_STAR_REQUEST):
        return None
    assignee = chore.get("assigned_to")
    if not assignee or assignee == CHORE_BIN_SENTINEL:
        return None
    now = now or dt_util.utcnow()
    due = _parse_dt(chore.get("due_date"))
    when = _parse_dt(chore.get("available_at")) or due or now
    if _local_date(when) > _local_date(now):
        return None  # a day still to come is decided on the day
    outcome, target = _away_outcome(chore, assignee, when)
    if outcome == "keep":
        return None
    if outcome == "skip":
        if not chore.get("recur_type"):
            return None  # a one-off chore stays theirs for when they're back (and isn't penalized while they're away)
        chore[CHORE_KEY_AWAY_COVER_FOR] = assignee
        chore[CHORE_KEY_AWAY_SKIPPED_AT] = _now_iso()
        chore["status"] = CHORE_STATUS_APPROVED
        chore[CHORE_KEY_APPROVED_BY] = None
        chore[CHORE_KEY_APPROVED_AT] = None
        chore[CHORE_KEY_UPDATED_AT] = _now_iso()
        return "skipped"
    chore[CHORE_KEY_AWAY_COVER_FOR] = assignee
    chore["assigned_to"] = target
    chore[CHORE_KEY_UPDATED_AT] = _now_iso()
    return "moved"


def sweep_away(chores: dict[str, dict[str, Any]], hass: HomeAssistant, now: Optional[datetime] = None) -> list[dict[str, Any]]:
    """Poll-tick sweep: open chores whose person is away today get passed on or skipped (see apply_away)"""
    if not _AWAY_CHECK:
        return []
    changed = []
    for chore in list(chores.values()):
        if not isinstance(chore, dict):
            continue
        previous = chore.get("status")
        result = apply_away(chore, now)
        if result:
            _fire_chore_event(hass, chore, previous_status=previous, extra={"event": "away_" + result, "away": chore.get(CHORE_KEY_AWAY_COVER_FOR)})
            changed.append(chore)
    return changed


def _resolve_initial_assignment(chore: dict[str, Any]) -> None:
    """Mutates chore["assigned_to"] in place based on assignment_mode, at
    creation time only (see reset_recurring_chore for the same resolution
    re-run on every later occurrence of a recurring chore)."""
    mode = chore.get("assignment_mode")
    if mode in (CHORE_ASSIGNMENT_MODE_CHORE_BIN, CHORE_ASSIGNMENT_MODE_FIRST_COME_FIRST_SERVED):
        chore["assigned_to"] = CHORE_BIN_SENTINEL
    elif mode == CHORE_ASSIGNMENT_MODE_AUTO_ROTATION:
        group = chore.get("rotation_group") or []
        pointer = chore.get("rotation_pointer") or 0
        block = _block_rotation_assignee(chore, _parse_dt(chore.get("available_at")) or _parse_dt(chore.get("due_date")))
        if block is not None:
            # turns in blocks of days: whoever's block this occurrence's due day falls in
            chore["rotation_pointer"], chore["assigned_to"] = block
        elif group:
            pointer = pointer % len(group)
            chore["rotation_pointer"] = pointer
            chore["assigned_to"] = group[pointer]
        else:
            chore["assigned_to"] = CHORE_BIN_SENTINEL
    # CHORE_ASSIGNMENT_MODE_DIRECT: leave assigned_to exactly as given - a direct chore with no assigned_to is a data error the caller


def create_chore(
    chores: dict[str, dict[str, Any]],
    hass: HomeAssistant,
    payload: dict[str, Any],
    is_user_enabled: Optional[IsUserEnabled] = None,
) -> dict[str, Any]:
    """Validate + build a new chore record, insert it into `chores` (the
    caller's in-memory dict, saved to the Store afterward), fire the
    creation event, and return the record."""
    title = str(payload.get("title") or "").strip()
    if not title:
        raise ChoreError("invalid_title", "A chore needs a title.")

    mode = payload.get("assignment_mode") or CHORE_ASSIGNMENT_MODE_DIRECT
    if mode not in CHORE_ASSIGNMENT_MODES:
        raise ChoreError("invalid_assignment_mode", f"Unknown assignment_mode: {mode!r}")

    dependencies = [str(d) for d in (payload.get("dependencies") or []) if d]
    unknown_deps = [d for d in dependencies if d not in chores]
    if unknown_deps:
        raise ChoreError(
            "unknown_dependency",
            f"Depends on chore(s) that don't exist: {', '.join(unknown_deps)}",
        )

    # a free-text description, shown in the click-to-open chore detail modal (family-hub-chores-card.js's _openChoreDetailModal)
    notes = str(payload.get("notes") or "").strip()

    rotation_group = [str(u) for u in (payload.get("rotation_group") or []) if u]
    if mode == CHORE_ASSIGNMENT_MODE_DIRECT:
        _check_user_enabled(is_user_enabled, payload.get("assigned_to"))
    elif mode == CHORE_ASSIGNMENT_MODE_AUTO_ROTATION:
        for member in rotation_group:
            _check_user_enabled(is_user_enabled, member)

    recur_type = _normalize_recur_type(payload.get("recur_type"))
    quantity_total = _normalize_quantity_total(payload.get(CHORE_KEY_QUANTITY_TOTAL))
    # optional countdown length.
    timer_minutes = timer_engine.normalize_timer_minutes(payload.get(CHORE_KEY_TIMER_MINUTES))
    # who/what rings when this chore's timer alarms - see const.py's CHORE_KEY_ALARM_AUDIENCE for the full picture.
    alarm_audience = timer_engine.normalize_alarm_audience(payload.get(CHORE_KEY_ALARM_AUDIENCE))

    chore = default_chore(
        id=new_chore_id(),
        title=title,
        assigned_to=payload.get("assigned_to"),
        assignment_mode=mode,
        rotation_group=rotation_group,
        rotation_pointer=int(payload.get("rotation_pointer") or 0),
        star_value=max(0, int(payload.get("star_value") or 0)),
        due_date=payload.get("due_date") or None,
        overdue_penalty=max(0, int(payload.get("overdue_penalty") or 0)),
        reminder_minutes=_normalize_reminder_minutes(payload.get(CHORE_KEY_REMINDER_MINUTES)),
        notes=notes,
        dependencies=dependencies,
        auto_create_trigger=payload.get("auto_create_trigger") or None,
        auto_complete_trigger=payload.get("auto_complete_trigger") or None,
        recur_type=recur_type,
        recur_interval_days=max(0, int(payload.get("recur_interval_days") or 0)),
        recur_weekdays=_normalize_recur_weekdays(payload.get("recur_weekdays")),
        **{CHORE_KEY_RECUR_INTERVAL_UNIT: _normalize_recur_interval_unit(payload.get(CHORE_KEY_RECUR_INTERVAL_UNIT))},
        **{CHORE_KEY_RECUR_MONTH_NTH: _normalize_recur_month_nth(payload.get(CHORE_KEY_RECUR_MONTH_NTH))},
        **{
            CHORE_KEY_NO_APPROVAL_REQUIRED: bool(payload.get(CHORE_KEY_NO_APPROVAL_REQUIRED)),
            CHORE_KEY_QUANTITY_TOTAL: quantity_total,
            # A fresh chore's remaining count always starts equal to its total - there's no partial progress to speak of yet.
            CHORE_KEY_QUANTITY_REMAINING: quantity_total,
            CHORE_KEY_TIMER_MINUTES: timer_minutes,
            CHORE_KEY_ALARM_AUDIENCE: alarm_audience,
            CHORE_KEY_IMPORTANT: bool(payload.get(CHORE_KEY_IMPORTANT)),
            CHORE_KEY_SHOW_ON_CALENDAR: bool(payload.get(CHORE_KEY_SHOW_ON_CALENDAR)),
            CHORE_KEY_ROTATION_EVERY_DAYS: _normalize_rotation_every_days(payload.get(CHORE_KEY_ROTATION_EVERY_DAYS)),
            CHORE_KEY_ROTATION_START: _normalize_rotation_start(payload.get(CHORE_KEY_ROTATION_START)),
            CHORE_KEY_ROTATION_START_INDEX: int(payload.get("rotation_pointer") or 0),
            CHORE_KEY_AWAY_MODE: _normalize_away_mode(payload.get(CHORE_KEY_AWAY_MODE)),
            # set by chores_websocket_api's multi-assignee fan-out (ws_create_chore, when the request names more than one assignee)
            CHORE_KEY_GROUP_ID: payload.get(CHORE_KEY_GROUP_ID) or None,
            # 2026.11.3: lock their devices while it's being done (see screen_time.py)
            "screen_lock": _normalize_screen_lock(payload.get("screen_lock")),
            "estimate_minutes": normalize_estimate(payload.get("estimate_minutes")),
            "in_bin": bool(payload.get("in_bin")) and mode == CHORE_ASSIGNMENT_MODE_DIRECT,
        },
    )
    if mode == CHORE_ASSIGNMENT_MODE_DIRECT and not chore.get("assigned_to"):
        raise ChoreError("missing_assignee", "A direct chore needs someone assigned to it.")
    chore.update(_scheduling_fields(payload))
    _initialize_schedule(chore, dt_util.utcnow(), require_future=bool(payload.get("available_at")))
    # Native to-do callers may still provide an absolute deadline. Convert it once.
    if payload.get("due_date") and "recur_due_offset_minutes" not in payload:
        deadline = _parse_dt(payload["due_date"])
        if deadline is None:
            raise ChoreError("invalid_due_date", "Deadline must be an ISO date/time.")
        chore[CHORE_KEY_RECUR_DUE_OFFSET_MINUTES] = max(0, int((deadline - _parse_dt(chore["available_at"])).total_seconds() / 60))
        chore["due_date"] = deadline.isoformat()
        _scheduling_fields({}, chore)
    if chore[CHORE_KEY_ROTATION_EVERY_DAYS] and not chore[CHORE_KEY_ROTATION_START]:
        chore[CHORE_KEY_ROTATION_START] = _local_date(_parse_dt(chore.get("available_at"))).isoformat()
    _resolve_initial_assignment(chore)

    if chore["status"] != CHORE_STATUS_EXPIRED or chore.get("recur_type") or chore.get("auto_create_trigger"):
        chores[chore["id"]] = chore
    _fire_chore_event(hass, chore, previous_status=None)
    return chore


def create_star_request(
    chores: dict[str, dict[str, Any]],
    hass: HomeAssistant,
    title: str,
    stars: Any,
    for_user: str,
    requested_by: Optional[str],
    notes: str = "",
    is_user_enabled: Optional[IsUserEnabled] = None,
) -> dict[str, Any]:
    """Someone asks for stars for a task that isn't on the chart: a one-off chore for `for_user`,
    already waiting for approval (Pending Verification), worth `stars`."""
    try:
        stars = int(stars)
    except (TypeError, ValueError):
        stars = 0
    if stars < 1 or stars > STAR_REQUEST_MAX_STARS:
        raise ChoreError("invalid_stars", f"Ask for between 1 and {STAR_REQUEST_MAX_STARS} stars.")
    if not for_user or for_user == CHORE_BIN_SENTINEL:
        raise ChoreError("missing_assignee", "Pick who the stars are for.")
    chore = create_chore(
        chores, hass,
        {"title": title, "assigned_to": for_user, "assignment_mode": CHORE_ASSIGNMENT_MODE_DIRECT, "star_value": stars, "notes": notes},
        is_user_enabled,
    )
    previous = chore["status"]
    now = _now_iso()
    chore[CHORE_KEY_STAR_REQUEST] = True
    chore["status"] = CHORE_STATUS_PENDING_VERIFICATION
    chore[CHORE_KEY_COMPLETED_BY] = requested_by or for_user
    chore[CHORE_KEY_COMPLETED_AT] = now
    chore[CHORE_KEY_UPDATED_AT] = now
    _fire_chore_event(hass, chore, previous_status=previous, actor=requested_by, extra={"event": "star_request"})
    return chore


def _get_chore(chores: dict[str, dict[str, Any]], chore_id: str) -> dict[str, Any]:
    chore = chores.get(chore_id)
    if chore is None:
        raise ChoreError("not_found", f"No chore with id {chore_id!r}")
    return chore


def _require_available(chore: dict[str, Any]) -> None:
    now = dt_util.utcnow()
    available = _parse_dt(chore.get("available_at"))
    ends = [_parse_dt(chore.get(key)) for key in ("expires_at", "recur_next_due")]
    if chore.get("status") != CHORE_STATUS_OPEN or (available and available > now) or any(end and end <= now for end in ends):
        raise ChoreError("not_available", "This occurrence is not available. Refresh the chore list.")


def assign_chore(
    chores: dict[str, dict[str, Any]],
    hass: HomeAssistant,
    chore_id: str,
    target: str,
    actor: Optional[str],
    is_user_enabled: Optional[IsUserEnabled] = None,
) -> dict[str, Any]:
    """Move a chore between the Chore Bin and a specific person (or back to the bin, if target is CHORE_BIN_SENTINEL)"""
    chore = _get_chore(chores, chore_id)
    _require_available(chore)
    if chore["status"] != CHORE_STATUS_OPEN:
        raise ChoreError("not_open", "Only an open (not-yet-completed) chore can be reassigned.")
    _check_user_enabled(is_user_enabled, target)
    chore["assigned_to"] = target
    chore[CHORE_KEY_UPDATED_AT] = _now_iso()
    chore[CHORE_KEY_IN_PROGRESS] = False
    _fire_chore_event(hass, chore, previous_status=CHORE_STATUS_OPEN, actor=actor, extra={"event": "assigned"})
    return chore


def claim_chore(
    chores: dict[str, dict[str, Any]],
    hass: HomeAssistant,
    chore_id: str,
    user_id: str,
    is_user_enabled: Optional[IsUserEnabled] = None,
) -> dict[str, Any]:
    """Self-serve claim from the Chore Bin - the action anyone (not just an admin) can take on a first_come_first_served chore"""
    chore = _get_chore(chores, chore_id)
    _require_available(chore)
    if chore["assigned_to"] != CHORE_BIN_SENTINEL:
        raise ChoreError("already_claimed", "Someone already claimed this chore.")
    _check_user_enabled(is_user_enabled, user_id)
    chore["assigned_to"] = user_id
    chore[CHORE_KEY_UPDATED_AT] = _now_iso()
    _fire_chore_event(hass, chore, previous_status=CHORE_STATUS_OPEN, actor=user_id, extra={"event": "claimed"})
    return chore


def set_chore_in_progress(
    chores: dict[str, dict[str, Any]],
    hass: HomeAssistant,
    chore_id: str,
    actor: Optional[str],
    in_progress: bool,
) -> dict[str, Any]:
    """Household ask, verbatim: "Chores should have a button to Mark in
    progress also." Toggles CHORE_KEY_IN_PROGRESS - a lightweight,
    reversible marker, NOT a new state-machine status (see this module's
    own docstring diagram, which stays exactly open -> pending_
    verification -> approved). Only valid while the chore is still
    CHORE_STATUS_OPEN; once complete_chore moves it on, "in progress" is
    meaningless and every exit from "open" (complete_chore, reject_chore's
    redo, reset_recurring_chore's fresh occurrence, assign_chore's
    reassignment) clears it back to False on its own - see each of their
    own comments. Doesn't touch assigned_to, dependencies, or anything
    else; purely a UI signal for "someone's actively working on this
    right now" on the Chores card."""
    chore = _get_chore(chores, chore_id)
    _require_available(chore)
    if chore["status"] != CHORE_STATUS_OPEN:
        raise ChoreError("not_open", "Only an open (not-yet-completed) chore can be marked in progress.")
    chore[CHORE_KEY_IN_PROGRESS] = bool(in_progress)
    chore[CHORE_KEY_UPDATED_AT] = _now_iso()
    _fire_chore_event(
        hass, chore, previous_status=CHORE_STATUS_OPEN, actor=actor,
        extra={"event": "in_progress" if in_progress else "in_progress_cleared"},
    )
    return chore


def chore_skips_verification(chore: dict[str, Any], permissions: Optional[dict[str, dict[str, Any]]] = None) -> bool:
    """True when a completion of THIS chore should go straight from open to approved with no pending_verification stop at all."""
    if chore.get(CHORE_KEY_NO_APPROVAL_REQUIRED):
        return True
    if not permissions:
        return False
    assignee = chore.get("assigned_to")
    if not assignee or assignee == CHORE_BIN_SENTINEL:
        return False
    return bool((permissions.get(assignee) or {}).get(PERMISSION_AUTO_APPROVE))


def _apply_approval(chore: dict[str, Any], rewards: dict[str, Any], approver: Optional[str], *, pay: bool = True) -> int:
    """The state-changing core shared by approve_chore (the normal, human- in-the-loop path) and complete_chore's auto-approve shortcut (chore_skips_verification)"""
    due = _parse_dt(chore.get("due_date"))
    completed = _parse_dt(chore.get(CHORE_KEY_COMPLETED_AT))
    on_time = due is None or completed is None or completed <= due
    chore["streak_count"] = int(chore.get("streak_count") or 0) + 1 if on_time else 0

    chore["status"] = CHORE_STATUS_APPROVED
    chore[CHORE_KEY_APPROVED_BY] = approver
    chore[CHORE_KEY_APPROVED_AT] = _now_iso()
    chore[CHORE_KEY_UPDATED_AT] = chore[CHORE_KEY_APPROVED_AT]
    chore[CHORE_KEY_REJECTED_BY] = None
    chore[CHORE_KEY_REJECTED_AT] = None
    chore[CHORE_KEY_REJECT_REASON] = None

    assignee = chore.get("assigned_to")
    star_value = int(chore.get("star_value") or 0)
    disbursed = 0
    if assignee and assignee != CHORE_BIN_SENTINEL and star_value and pay:
        add_stars(rewards, assignee, star_value, reason=f"Chore approved: {chore.get('title')}", source="chore_approved")
        disbursed = star_value

    covered = bool(chore.get(CHORE_KEY_AWAY_COVER_FOR))
    if chore.get("assignment_mode") == CHORE_ASSIGNMENT_MODE_AUTO_ROTATION and not covered and not _normalize_rotation_every_days(chore.get(CHORE_KEY_ROTATION_EVERY_DAYS)):
        # (someone covering for a person who's away doesn't move the turn on: it's still theirs when they're back)
        group = chore.get("rotation_group") or []
        if group:
            chore["rotation_pointer"] = (int(chore.get("rotation_pointer") or 0) + 1) % len(group)
    # (turns in blocks of days don't move on per completion - the next occurrence's due day decides, see _resolve_initial_assignment)

    return disbursed


def complete_chore(
    chores: dict[str, dict[str, Any]],
    rewards: dict[str, Any],
    hass: HomeAssistant,
    chore_id: str,
    actor: Optional[str],
    permissions: Optional[dict[str, dict[str, Any]]] = None,
) -> dict[str, Any]:
    """Mark a chore done, entering pending_verification - the first half of the verification gate (Completed -> Pending Verification)."""
    chore = _get_chore(chores, chore_id)
    _require_available(chore)
    if chore["status"] != CHORE_STATUS_OPEN:
        raise ChoreError("not_open", "This chore isn't open (already completed, or awaiting approval).")
    if chore.get("assigned_to") in (None, CHORE_BIN_SENTINEL):
        raise ChoreError("unassigned", "This chore has to be claimed/assigned before it can be completed.")

    unmet = [d for d in (chore.get("dependencies") or []) if chores.get(d, {}).get("status") != CHORE_STATUS_APPROVED]
    if unmet:
        raise ChoreError(
            "dependencies_not_met",
            f"Waiting on {len(unmet)} other chore(s) to be approved first.",
        )

    # A late completion must not avoid its penalty merely because the periodic
    # sweep has not run yet. The per-occurrence flag still guarantees one charge.
    sweep_overdue_chores({chore_id: chore}, rewards, hass)
    previous = chore["status"]

    quantity_total = chore.get(CHORE_KEY_QUANTITY_TOTAL)
    if quantity_total:
        remaining = chore.get(CHORE_KEY_QUANTITY_REMAINING)
        if remaining is None:
            remaining = quantity_total
        remaining -= 1
        if remaining > 0:
            # Still units left in this batch ("3 loads of laundry" -> 2 -> 1) - one unit just got done, but the chore stays "open" and nothing else
            chore[CHORE_KEY_QUANTITY_REMAINING] = remaining
            chore[CHORE_KEY_UPDATED_AT] = _now_iso()
            _fire_chore_event(
                hass, chore, previous_status=previous, actor=actor,
                extra={"event": "quantity_decremented", "quantity_remaining": remaining},
            )
            return chore
        # Last unit - record the count hitting zero, then fall through to the normal completion flow right below exactly as if this were an ordinary
        chore[CHORE_KEY_QUANTITY_REMAINING] = 0

    chore["status"] = CHORE_STATUS_PENDING_VERIFICATION
    chore[CHORE_KEY_COMPLETED_BY] = actor or chore.get("assigned_to")
    chore[CHORE_KEY_COMPLETED_AT] = _now_iso()
    chore[CHORE_KEY_UPDATED_AT] = chore[CHORE_KEY_COMPLETED_AT]
    # "In progress" only means anything while the chore is still open -
    # see set_chore_in_progress's own docstring.
    chore[CHORE_KEY_IN_PROGRESS] = False

    if chore_skips_verification(chore, permissions):
        approver = actor or chore.get("assigned_to")
        disbursed = _apply_approval(chore, rewards, approver)
        _fire_chore_event(
            hass, chore, previous_status=previous, actor=actor,
            extra={"auto_approved": True, "stars_disbursed": disbursed},
        )
        return chore

    _fire_chore_event(hass, chore, previous_status=previous, actor=actor)
    return chore


def approve_chore(
    chores: dict[str, dict[str, Any]],
    rewards: dict[str, Any],
    hass: HomeAssistant,
    chore_id: str,
    approver: Optional[str],
) -> dict[str, Any]:
    """The second half of the verification gate: Pending Verification -> Approved -> Stars Disbursed."""
    chore = _get_chore(chores, chore_id)
    if chore["status"] != CHORE_STATUS_PENDING_VERIFICATION:
        raise ChoreError("not_pending", "This chore isn't waiting on approval.")

    previous = chore["status"]
    disbursed = _apply_approval(chore, rewards, approver)
    _fire_chore_event(
        hass, chore, previous_status=previous, actor=approver,
        extra={"stars_disbursed": disbursed},
    )
    return chore


def reject_chore(
    chores: dict[str, dict[str, Any]],
    hass: HomeAssistant,
    chore_id: str,
    rejecter: Optional[str],
    reason: Optional[str] = None,
) -> dict[str, Any]:
    """The other way out of the verification gate: Pending Verification -> back to Open, for the SAME assignee to redo (unlike reset_recurring_chore"""
    chore = _get_chore(chores, chore_id)
    if chore["status"] != CHORE_STATUS_PENDING_VERIFICATION:
        raise ChoreError("not_pending", "This chore isn't waiting on approval.")

    previous = chore["status"]
    chore["status"] = CHORE_STATUS_OPEN
    chore[CHORE_KEY_COMPLETED_BY] = None
    chore[CHORE_KEY_COMPLETED_AT] = None
    # Bounced back to redo - starts fresh, not already "in progress."
    chore[CHORE_KEY_IN_PROGRESS] = False
    chore[CHORE_KEY_REJECTED_BY] = rejecter
    chore[CHORE_KEY_REJECTED_AT] = _now_iso()
    reason = (reason or "").strip()
    chore[CHORE_KEY_REJECT_REASON] = reason or None
    chore[CHORE_KEY_UPDATED_AT] = chore[CHORE_KEY_REJECTED_AT]
    _fire_chore_event(hass, chore, previous_status=previous, actor=rejecter, extra={"event": "rejected", "reason": chore[CHORE_KEY_REJECT_REASON]})
    return chore


def reset_recurring_chore(
    chores: dict[str, dict[str, Any]], hass: HomeAssistant, chore_id: str,
    now: Optional[datetime] = None, scheduled_open: bool = False, emit_event: bool = True,
) -> Optional[dict[str, Any]]:
    """Activate one occurrence. Sensor resets keep the calendar anchor and cursor."""
    chore = _get_chore(chores, chore_id)
    allowed = (CHORE_STATUS_APPROVED, CHORE_STATUS_EXPIRED, CHORE_STATUS_SCHEDULED) if scheduled_open else (CHORE_STATUS_APPROVED, CHORE_STATUS_EXPIRED)
    if chore["status"] not in allowed:
        return None
    now = now or dt_util.utcnow()
    previous = chore["status"]
    available = _parse_dt(chore.get(CHORE_KEY_RECUR_NEXT_DUE)) if scheduled_open else now
    _set_occurrence_dates(chore, available or now)
    expiry = _parse_dt(chore.get("expires_at"))
    chore["status"] = CHORE_STATUS_EXPIRED if expiry and expiry <= now else CHORE_STATUS_OPEN
    for key in (CHORE_KEY_COMPLETED_BY, CHORE_KEY_COMPLETED_AT, CHORE_KEY_APPROVED_BY,
                CHORE_KEY_APPROVED_AT, CHORE_KEY_REJECTED_BY, CHORE_KEY_REJECTED_AT,
                CHORE_KEY_REJECT_REASON, CHORE_KEY_AWAY_COVER_FOR, CHORE_KEY_AWAY_SKIPPED_AT):
        chore[key] = None
    chore[CHORE_KEY_IN_PROGRESS] = False
    chore[CHORE_KEY_OVERDUE_PENALTY_APPLIED] = False
    chore[CHORE_KEY_REMINDERS_FIRED] = []
    if chore.get(CHORE_KEY_QUANTITY_TOTAL):
        chore[CHORE_KEY_QUANTITY_REMAINING] = chore[CHORE_KEY_QUANTITY_TOTAL]
    # daily chores: the next occurrence goes back in the bin (theirs, or the Chore Bin) to be dealt again
    chore["dealt_on"] = None
    chore[CHORE_KEY_UPDATED_AT] = _now_iso()
    _resolve_initial_assignment(chore)
    if chore["status"] == CHORE_STATUS_OPEN:
        if emit_event:
            _fire_chore_event(hass, chore, previous_status=previous,
                              extra={"event": "available" if previous == CHORE_STATUS_SCHEDULED else "recurred"})
        away = apply_away(chore, now)
        if away and emit_event:
            _fire_chore_event(hass, chore, previous_status=CHORE_STATUS_OPEN, extra={"event": "away_" + away})
    if chore["status"] == CHORE_STATUS_EXPIRED and not (chore.get("recur_type") or chore.get("auto_create_trigger")):
        _expire_chore(chores, chore, now, hass)
    return chore


def sweep_due_recurrences(
    chores: dict[str, dict[str, Any]], hass: HomeAssistant, now: Optional[datetime] = None,
    *, rewards: Optional[dict[str, Any]] = None, keep_waiting: bool = False,
) -> list[dict[str, Any]]:
    """Finalize the offered occurrence, then select only the relevant calendar occurrence.

    Never manufacture intermediate missed occurrences, rewards or penalties. A pending
    completion is approved at its next calendar boundary, even after an offline period.
    """
    now = now or dt_util.utcnow()
    changed = []

    def closing_time(chore: dict[str, Any]) -> datetime:
        ends = [_parse_dt(chore.get(key)) for key in ("expires_at", "recur_next_due")]
        return min((end for end in ends if end is not None), default=datetime.max.replace(tzinfo=timezone.utc))

    for chore in sorted((c for c in chores.values() if isinstance(c, dict)), key=closing_time):
        if chore["id"] not in chores:
            continue
        dirty = migrate_chore(chore, now)
        status = chore["status"]
        available = _parse_dt(chore.get("available_at"))
        nxt = _parse_dt(chore.get(CHORE_KEY_RECUR_NEXT_DUE))
        expiry = _parse_dt(chore.get("expires_at"))
        boundary = min(d for d in (nxt, expiry) if d is not None) if nxt or expiry else None
        if status == CHORE_STATUS_OPEN and boundary and boundary <= now:
            # Only this actually offered occurrence can incur an overdue penalty.
            if rewards is not None:
                sweep_overdue_chores({chore["id"]: chore}, rewards, hass, now=boundary)
            changed.extend(_expire_chore(chores, chore, boundary, hass))
            dirty = True
            if chore["id"] not in chores:
                continue
        if nxt and nxt <= now:
            if chore["status"] == CHORE_STATUS_PENDING_VERIFICATION:
                if rewards is None:
                    raise ChoreError("rewards_required", "Calendar rollover needs the shared rewards ledger.")
                if keep_waiting:
                    # 2026.12.4 (#54): the chore moves on to its next day, its stars wait for a grown-up (approvals.py)
                    from . import approvals
                    done_at = _parse_dt(chore.get(CHORE_KEY_COMPLETED_AT))
                    day = dt_util.as_local(done_at).date().isoformat() if done_at else None
                    assignee = chore.get("assigned_to")
                    if assignee and assignee != CHORE_BIN_SENTINEL:
                        approvals.add_waiting(rewards, "chore", chore["id"], assignee, chore.get("title") or "", int(chore.get("star_value") or 0), day)
                    _apply_approval(chore, rewards, None, pay=False)
                    _fire_chore_event(hass, chore, previous_status=CHORE_STATUS_PENDING_VERIFICATION,
                                      extra={"auto_approved": False, "stars_waiting": True, "stars_disbursed": 0})
                else:
                    disbursed = _apply_approval(chore, rewards, None)
                    _fire_chore_event(hass, chore, previous_status=CHORE_STATUS_PENDING_VERIFICATION,
                                      extra={"auto_approved": True, "stars_disbursed": disbursed})
            current = _calendar_occurrence(chore, now, previous=True)
            if current is None:
                continue
            chore[CHORE_KEY_RECUR_NEXT_DUE] = current.isoformat()
            expiration = chore.get("expiration_minutes")
            already_expired = expiration is not None and current + timedelta(minutes=expiration) <= now
            reset_recurring_chore(chores, hass, chore["id"], now=now, scheduled_open=True, emit_event=not already_expired)
            # Catch-up never charges for a newly discovered, already overdue occurrence.
            due = _parse_dt(chore.get("due_date"))
            chore[CHORE_KEY_OVERDUE_PENALTY_APPLIED] = bool(due and due < now)
            expiry = _parse_dt(chore.get("expires_at"))
            if expiry and expiry <= now and chore["status"] == CHORE_STATUS_OPEN:
                # This occurrence was never offered. Keep only the waiting cursor.
                chore["status"] = CHORE_STATUS_EXPIRED
            dirty = True
        elif status == CHORE_STATUS_SCHEDULED and available and available <= now:
            chore[CHORE_KEY_RECUR_NEXT_DUE] = available.isoformat()
            reset_recurring_chore(chores, hass, chore["id"], now=now, scheduled_open=True)
            due = _parse_dt(chore.get("due_date"))
            chore[CHORE_KEY_OVERDUE_PENALTY_APPLIED] = bool(due and due < now)
            dirty = True
        if chore["status"] == CHORE_STATUS_EXPIRED and not (chore.get("recur_type") or chore.get("auto_create_trigger")):
            changed.extend(_expire_chore(chores, chore, now, hass))
            dirty = True
        if dirty:
            chore[CHORE_KEY_UPDATED_AT] = _now_iso()
            changed.append(chore)
    for chore in list(chores.values()):
        if chore["status"] == CHORE_STATUS_EXPIRED:
            changed.extend(_expire_chore(chores, chore, now, hass))
        elif chore["status"] in (CHORE_STATUS_OPEN, CHORE_STATUS_SCHEDULED) and any(
            dep not in chores for dep in (chore.get("dependencies") or [])
        ):
            changed.extend(_expire_chore(chores, chore, now, hass))
    return changed


def sweep_overdue_chores(
    chores: dict[str, dict[str, Any]], rewards: dict[str, Any], hass: HomeAssistant, now: Optional[datetime] = None
) -> list[dict[str, Any]]:
    """Poll-tick sweep (see __init__.py's _poll): applies each open, past- due chore's overdue_penalty exactly once (tracked by CHORE_KEY_OVERDUE_PENALTY_APPLIED"""
    now = now or dt_util.utcnow()
    penalized: list[dict[str, Any]] = []
    for chore in chores.values():
        if chore["status"] != CHORE_STATUS_OPEN:
            continue
        available = _parse_dt(chore.get("available_at"))
        if available and available > now:
            continue
        if chore.get(CHORE_KEY_OVERDUE_PENALTY_APPLIED):
            continue
        due = _parse_dt(chore.get("due_date"))
        ends = [_parse_dt(chore.get(key)) for key in ("expires_at", "recur_next_due")]
        checked_at = min([now] + [end for end in ends if end is not None])
        if due is None or due >= checked_at:
            continue
        penalty = int(chore.get("overdue_penalty") or 0)
        # being away (or covering for someone who is) never costs stars, and nor does a chore still waiting in their bin
        if chore.get(CHORE_KEY_AWAY_COVER_FOR) or _is_away(chore.get("assigned_to"), due) or is_waiting_in_bin(chore):
            penalty = 0
        chore[CHORE_KEY_OVERDUE_PENALTY_APPLIED] = True
        chore[CHORE_KEY_UPDATED_AT] = _now_iso()
        assignee = chore.get("assigned_to")
        if penalty and assignee and assignee != CHORE_BIN_SENTINEL:
            add_stars(rewards, assignee, -penalty, reason=f"Overdue: {chore.get('title')}", source="chore_overdue")
        _fire_chore_event(hass, chore, previous_status=chore["status"], extra={"event": "overdue", "penalty": penalty})
        penalized.append(chore)
    return penalized


async def send_nudge(
    hass: HomeAssistant,
    chore: dict[str, Any],
    *,
    actor: Optional[str],
    notify_targets: list[str],
    split_notify_target,
) -> int:
    """One-click "Nudge" - a lightweight notification poke about a single
    active chore, independent of the Daily Digest/reminders system (no
    Store bookkeeping, nothing to dedupe - a household can nudge the same
    chore as many times as patience requires). `split_notify_target` is
    passed in rather than imported, to reuse __init__.py's existing
    "notify.xxx" -> (domain, service) parser without a circular import
    between this module and __init__.py.

    Always fires CHORE_EVENT_TYPE (so a native automation can react to a
    nudge even with zero notify targets configured), then best-effort sends
    to every resolved notify target. Returns how many sends succeeded.
    """
    _fire_chore_event(hass, chore, previous_status=chore.get("status"), actor=actor, extra={"event": "nudged"})
    sent = 0
    for target in notify_targets:
        split = split_notify_target(target)
        if split is None:
            continue
        domain, service = split
        try:
            await hass.services.async_call(
                domain,
                service,
                {
                    "title": "Family Hub chore nudge",
                    "message": f"Don't forget: {chore.get('title')}",
                },
                blocking=True,
            )
            sent += 1
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Family Hub: failed to send chore nudge via %s: %s", target, err)
    return sent


_EDITABLE_FIELDS = (
    "available_at", "recur_available_time", "expiration_minutes",
    "title",
    "assigned_to",
    "star_value",
    "due_date",
    "overdue_penalty",
    CHORE_KEY_REMINDER_MINUTES,
    "notes",
    "dependencies",
    "rotation_group",
    "auto_create_trigger",
    "auto_complete_trigger",
    "recur_type",
    "recur_interval_days",
    CHORE_KEY_RECUR_INTERVAL_UNIT,
    "recur_weekdays",
    CHORE_KEY_RECUR_MONTH_NTH,
    CHORE_KEY_RECUR_DUE_OFFSET_MINUTES,
    CHORE_KEY_NO_APPROVAL_REQUIRED,
    CHORE_KEY_QUANTITY_TOTAL,
    CHORE_KEY_TIMER_MINUTES,
    CHORE_KEY_ALARM_AUDIENCE,
    CHORE_KEY_IMPORTANT,
    CHORE_KEY_SHOW_ON_CALENDAR,
    CHORE_KEY_ROTATION_EVERY_DAYS,
    CHORE_KEY_ROTATION_START,
    CHORE_KEY_ROTATION_START_INDEX,
    "screen_lock",
)


def update_chore(
    chores: dict[str, dict[str, Any]],
    chore_id: str,
    fields: dict[str, Any],
    is_user_enabled: Optional[IsUserEnabled] = None,
) -> dict[str, Any]:
    """Edit a definition without rewriting a closed occurrence; validate a copy first."""
    original = _get_chore(chores, chore_id)
    chore = deepcopy(original)
    migrate_chore(chore)
    waiting = chore["status"] in (CHORE_STATUS_APPROVED, CHORE_STATUS_EXPIRED) and bool(
        chore.get("recur_type") or chore.get("auto_create_trigger"))
    if chore["status"] not in (CHORE_STATUS_OPEN, CHORE_STATUS_SCHEDULED) and not waiting:
        raise ChoreError("not_open", "Only open, scheduled or recurring waiting chores can be edited.")
    scheduling = _scheduling_fields(fields, chore)
    if "assigned_to" in fields:
        if not waiting or chore.get("assignment_mode") != CHORE_ASSIGNMENT_MODE_DIRECT:
            raise ChoreError("not_waiting", "Use assignment actions for active chores.")
        if fields["assigned_to"] != original.get("assigned_to"):
            _check_user_enabled(is_user_enabled, fields["assigned_to"])
        chore["assigned_to"] = fields["assigned_to"]
    if "title" in fields:
        title = str(fields["title"] or "").strip()
        if not title:
            raise ChoreError("invalid_title", "A chore needs a title.")
        chore["title"] = title
    if "estimate_minutes" in fields:
        chore["estimate_minutes"] = normalize_estimate(fields["estimate_minutes"])
    if "in_bin" in fields:
        on = bool(fields["in_bin"]) and chore.get("assignment_mode") == CHORE_ASSIGNMENT_MODE_DIRECT
        if on and not chore.get("in_bin"):
            chore["dealt_on"] = None  # put in their bin: it waits until it's dealt
        chore["in_bin"] = on
    if CHORE_KEY_TIMER_MINUTES in fields:
        # Normalized (and so clearable back to None) exactly like it is on create - editing a chore's timer to blank must genuinely remove it
        chore[CHORE_KEY_TIMER_MINUTES] = timer_engine.normalize_timer_minutes(fields[CHORE_KEY_TIMER_MINUTES])
    if CHORE_KEY_ALARM_AUDIENCE in fields:
        chore[CHORE_KEY_ALARM_AUDIENCE] = timer_engine.normalize_alarm_audience(fields[CHORE_KEY_ALARM_AUDIENCE])
    if "screen_lock" in fields:
        chore["screen_lock"] = _normalize_screen_lock(fields["screen_lock"])
    if "star_value" in fields:
        chore["star_value"] = max(0, int(fields["star_value"] or 0))
    if "overdue_penalty" in fields:
        chore["overdue_penalty"] = max(0, int(fields["overdue_penalty"] or 0))
    if "due_date" in fields and not waiting:
        chore["due_date"] = fields["due_date"] or None
        # A new deadline is effectively a new reminder schedule - clear any already-fired lead times so the
        chore[CHORE_KEY_REMINDERS_FIRED] = []
    if CHORE_KEY_REMINDER_MINUTES in fields:
        reminders = _normalize_reminder_minutes(fields[CHORE_KEY_REMINDER_MINUTES])
        if not waiting and reminders != chore.get(CHORE_KEY_REMINDER_MINUTES):
            chore[CHORE_KEY_REMINDERS_FIRED] = []
        chore[CHORE_KEY_REMINDER_MINUTES] = reminders
    if "notes" in fields:
        chore["notes"] = str(fields["notes"] or "").strip()
    if CHORE_KEY_QUANTITY_TOTAL in fields:
        new_total = _normalize_quantity_total(fields[CHORE_KEY_QUANTITY_TOTAL])
        chore[CHORE_KEY_QUANTITY_TOTAL] = new_total
        # Editing the count resets progress on the current (still-open, per the guard above) cycle - same "definition changed
        if not waiting and new_total != original.get(CHORE_KEY_QUANTITY_TOTAL):
            chore[CHORE_KEY_QUANTITY_REMAINING] = new_total
    if "dependencies" in fields:
        dependencies = [str(d) for d in (fields["dependencies"] or []) if d and d != chore_id]
        unknown = [d for d in dependencies if d not in chores and d not in (original.get("dependencies") or [])]
        if unknown:
            raise ChoreError("unknown_dependency", f"Depends on chore(s) that don't exist: {', '.join(unknown)}")
        chore["dependencies"] = dependencies
    if "rotation_group" in fields:
        new_group = [str(u) for u in (fields["rotation_group"] or []) if u]
        if chore.get("assignment_mode") == CHORE_ASSIGNMENT_MODE_AUTO_ROTATION:
            for member in new_group:
                _check_user_enabled(is_user_enabled, member)
        chore["rotation_group"] = new_group
    if "auto_create_trigger" in fields:
        chore["auto_create_trigger"] = fields["auto_create_trigger"] or None
    if "auto_complete_trigger" in fields:
        chore["auto_complete_trigger"] = fields["auto_complete_trigger"] or None
    if "recur_type" in fields:
        chore["recur_type"] = _normalize_recur_type(fields["recur_type"])
    if "recur_interval_days" in fields:
        chore["recur_interval_days"] = max(0, int(fields["recur_interval_days"] or 0))
    if CHORE_KEY_RECUR_INTERVAL_UNIT in fields:
        chore[CHORE_KEY_RECUR_INTERVAL_UNIT] = _normalize_recur_interval_unit(fields[CHORE_KEY_RECUR_INTERVAL_UNIT])
    if "recur_weekdays" in fields:
        chore["recur_weekdays"] = _normalize_recur_weekdays(fields["recur_weekdays"])
    if CHORE_KEY_RECUR_MONTH_NTH in fields:
        chore[CHORE_KEY_RECUR_MONTH_NTH] = _normalize_recur_month_nth(fields[CHORE_KEY_RECUR_MONTH_NTH])
    if CHORE_KEY_NO_APPROVAL_REQUIRED in fields:
        chore[CHORE_KEY_NO_APPROVAL_REQUIRED] = bool(fields[CHORE_KEY_NO_APPROVAL_REQUIRED])
    if CHORE_KEY_IMPORTANT in fields:
        chore[CHORE_KEY_IMPORTANT] = bool(fields[CHORE_KEY_IMPORTANT])
    if CHORE_KEY_SHOW_ON_CALENDAR in fields:
        chore[CHORE_KEY_SHOW_ON_CALENDAR] = bool(fields[CHORE_KEY_SHOW_ON_CALENDAR])
    if CHORE_KEY_AWAY_MODE in fields:
        chore[CHORE_KEY_AWAY_MODE] = _normalize_away_mode(fields[CHORE_KEY_AWAY_MODE])
    rotation_changed = False
    if CHORE_KEY_ROTATION_EVERY_DAYS in fields:
        chore[CHORE_KEY_ROTATION_EVERY_DAYS] = _normalize_rotation_every_days(fields[CHORE_KEY_ROTATION_EVERY_DAYS])
        rotation_changed = True
    if CHORE_KEY_ROTATION_START in fields:
        chore[CHORE_KEY_ROTATION_START] = _normalize_rotation_start(fields[CHORE_KEY_ROTATION_START])
        rotation_changed = True
    if CHORE_KEY_ROTATION_START_INDEX in fields:
        group = chore.get("rotation_group") or []
        chore[CHORE_KEY_ROTATION_START_INDEX] = (int(fields[CHORE_KEY_ROTATION_START_INDEX] or 0) % len(group)) if group else 0
        rotation_changed = True
    if rotation_changed or "rotation_group" in fields:
        if chore.get(CHORE_KEY_ROTATION_EVERY_DAYS) and not chore.get(CHORE_KEY_ROTATION_START):
            chore[CHORE_KEY_ROTATION_START] = _local_date(_parse_dt(chore.get("due_date"))).isoformat()
        # an open occurrence follows the new turns right away (a done one picks them up when it comes round again)
        if chore["status"] == CHORE_STATUS_OPEN and chore.get("assignment_mode") == CHORE_ASSIGNMENT_MODE_AUTO_ROTATION:
            block = _block_rotation_assignee(chore, _parse_dt(chore.get("available_at")) or _parse_dt(chore.get("due_date")))
            if block is not None:
                chore["rotation_pointer"], chore["assigned_to"] = block
    # Compare effective rules, so saving UI defaults for an absent legacy field
    # does not silently re-anchor an otherwise unchanged schedule.
    changed_schedule = ("available_at" in fields and scheduling.get("available_at") != original.get("available_at"))
    changed_schedule |= chore.get("recur_type") != original.get("recur_type")
    recur_type = chore.get("recur_type")
    if recur_type:
        changed_schedule |= scheduling.get("recur_available_time", chore.get("recur_available_time") or "00:00") != (original.get("recur_available_time") or "00:00")
    if recur_type == CHORE_RECUR_TYPE_INTERVAL:
        changed_schedule |= max(1, int(chore.get("recur_interval_days") or 1)) != max(1, int(original.get("recur_interval_days") or 1))
        changed_schedule |= _normalize_recur_interval_unit(chore.get(CHORE_KEY_RECUR_INTERVAL_UNIT)) != _normalize_recur_interval_unit(original.get(CHORE_KEY_RECUR_INTERVAL_UNIT))
    if recur_type in (CHORE_RECUR_TYPE_WEEKDAYS, CHORE_RECUR_TYPE_MONTHLY_NTH):
        changed_schedule |= _normalize_recur_weekdays(chore.get("recur_weekdays")) != _normalize_recur_weekdays(original.get("recur_weekdays"))
    if recur_type == CHORE_RECUR_TYPE_MONTHLY_NTH:
        changed_schedule |= chore.get(CHORE_KEY_RECUR_MONTH_NTH) != original.get(CHORE_KEY_RECUR_MONTH_NTH)
    chore.update(scheduling)
    if waiting:
        # available_at/due_date/expires_at describe the closed occurrence. New
        # definitions apply at the next activation, not retroactively to it.
        chore["available_at"] = original.get("available_at")
        if "due_date" in fields:
            raise ChoreError("invalid_due_date", "Edit the deadline delay for the next occurrence instead.")
        if changed_schedule and chore.get("recur_type"):
            now = dt_util.utcnow()
            start = (_parse_dt(scheduling.get("available_at")) if "available_at" in scheduling
                     else _parse_dt(original.get(CHORE_KEY_RECUR_NEXT_DUE)))
            if start is None:
                raise ChoreError("past_availability", "Choose a future next availability.")
            chore["recur_anchor"] = _calendar_at(dt_util.as_local(start).date(), chore.get("recur_available_time") or "00:00").isoformat()
            if _parse_dt(chore["recur_anchor"]) <= now:
                raise ChoreError("past_availability", "Choose a next availability strictly in the future (Home Assistant timezone).")
            nxt = _calendar_occurrence(chore, _parse_dt(chore["recur_anchor"]) - timedelta(microseconds=1))
            if nxt is None:
                raise ChoreError("invalid_recurrence", "Select valid recurrence days.")
            chore[CHORE_KEY_RECUR_NEXT_DUE] = nxt.isoformat()
        elif changed_schedule:
            chore[CHORE_KEY_RECUR_NEXT_DUE] = None
    elif changed_schedule:
        _initialize_schedule(chore, dt_util.utcnow(), require_future=True)
        _resolve_initial_assignment(chore)
    else:
        available = _parse_dt(chore["available_at"])
        if "recur_due_offset_minutes" in scheduling and scheduling["recur_due_offset_minutes"] != original.get("recur_due_offset_minutes"):
            delay = chore.get("recur_due_offset_minutes")
            chore["due_date"] = (available + timedelta(minutes=delay)).isoformat() if delay is not None else None
        if "expiration_minutes" in scheduling and scheduling["expiration_minutes"] != original.get("expiration_minutes"):
            expiration = chore.get("expiration_minutes")
            chore["expires_at"] = (available + timedelta(minutes=expiration)).isoformat() if expiration is not None else None
    if not waiting and "due_date" in fields and "recur_due_offset_minutes" not in fields:
        due = _parse_dt(fields["due_date"])
        if fields["due_date"] and due is None:
            raise ChoreError("invalid_due_date", "Deadline must be an ISO date/time.")
        chore["recur_due_offset_minutes"] = max(0, int((due - _parse_dt(chore["available_at"])).total_seconds() / 60)) if due else None
        chore["due_date"] = due.isoformat() if due else None
        _scheduling_fields({}, chore)
    # In particular, migration may preserve a deadline unrelated to available_at.
    # Validate the actual retained deadline, not merely the old duration field.
    expiry, deadline = _parse_dt(chore.get("expires_at")), _parse_dt(chore.get("due_date"))
    if not waiting and expiry and deadline and expiry <= deadline:
        raise ChoreError("invalid_expiration", "Automatic expiration must be strictly later than the deadline.")
    if not waiting and (_parse_dt(chore.get("due_date")) != _parse_dt(original.get("due_date")) or
            chore.get(CHORE_KEY_REMINDER_MINUTES) != original.get(CHORE_KEY_REMINDER_MINUTES)):
        chore[CHORE_KEY_REMINDERS_FIRED] = []
    chore[CHORE_KEY_UPDATED_AT] = _now_iso()
    original.clear()
    original.update(chore)
    if original["status"] == CHORE_STATUS_EXPIRED and not (original.get("recur_type") or original.get("auto_create_trigger")):
        _expire_chore(chores, original, dt_util.utcnow())
    return original


def _expire_chore(
    chores: dict[str, dict[str, Any]], chore: dict[str, Any], when: datetime,
    hass: Optional[HomeAssistant] = None,
) -> list[dict[str, Any]]:
    """Close this occurrence and its unfinished dependents, without rewards/penalties.

    Future scheduled work can wait for a reusable prerequisite's future activation.
    Missing prerequisite IDs remain unsatisfied on reusable dependents: deleting
    the record must never silently grant permission to complete a later cycle.
    """
    changed, seen, queue = [], set(), [chore]
    while queue:
        current = queue.pop(0)
        chore_id = current["id"]
        if chore_id in seen:
            continue
        seen.add(chore_id)
        if current["status"] in (CHORE_STATUS_APPROVED, CHORE_STATUS_PENDING_VERIFICATION):
            continue
        previous = current["status"]
        if previous != CHORE_STATUS_EXPIRED:
            current["status"] = CHORE_STATUS_EXPIRED
            current["streak_count"] = 0
            current[CHORE_KEY_IN_PROGRESS] = False
            current[CHORE_KEY_UPDATED_AT] = _now_iso()
            changed.append(current)
            if hass is not None:
                _fire_chore_event(hass, current, previous_status=previous, extra={"event": "expired"})
        reusable = bool(current.get("recur_type") or current.get("auto_create_trigger"))
        for dependent in list(chores.values()):
            if chore_id not in (dependent.get("dependencies") or []):
                continue
            available = _parse_dt(dependent.get("available_at"))
            if reusable and available and (available > when or
                    (available == when and _parse_dt(current.get("recur_next_due")) == when)):
                continue
            queue.append(dependent)
        if not reusable and chore_id in chores:
            del chores[chore_id]
            if current not in changed:
                changed.append(current)
    return changed


def delete_chore(chores: dict[str, dict[str, Any]], chore_id: str) -> None:
    """Manual deletion requires explicit unlinking; expiration closes dependents."""
    if chore_id not in chores:
        raise ChoreError("not_found", f"No chore with id {chore_id!r}")
    still_depended_on = [c["id"] for c in chores.values() if chore_id in (c.get("dependencies") or [])]
    if still_depended_on:
        raise ChoreError(
            "has_dependents",
            f"{len(still_depended_on)} other chore(s) still depend on this one - remove that link first.",
        )
    del chores[chore_id]


# ------------------------------------------------------------------ schedule (the Chores card's 📅 view)

SCHEDULE_MAX_PER_CHORE = 120


def _occurrence_assignee(chore: dict[str, Any], steps_ahead: int, when: Optional[datetime] = None) -> Optional[str]:
    """who a chore lands on `steps_ahead` recurrences from now (auto-rotation moves along its group each time, or by
    blocks of days when it rotates that way - then the occurrence's own day decides)"""
    block = _block_rotation_assignee(chore, when) if when is not None else None
    if block is not None:
        return block[1]
    mode = chore.get("assignment_mode")
    if mode in (CHORE_ASSIGNMENT_MODE_CHORE_BIN, CHORE_ASSIGNMENT_MODE_FIRST_COME_FIRST_SERVED):
        return CHORE_BIN_SENTINEL
    if mode == CHORE_ASSIGNMENT_MODE_AUTO_ROTATION:
        group = chore.get("rotation_group") or []
        if group:
            return group[(int(chore.get("rotation_pointer") or 0) + steps_ahead) % len(group)]
        return CHORE_BIN_SENTINEL
    return chore.get("assigned_to")


def project_schedule(
    chores: dict[str, dict[str, Any]], start: datetime, end: datetime, now: Optional[datetime] = None
) -> dict[str, Any]:
    """Project the same anchored calendar used at runtime, without mutating chores.

    The existing `due` display key falls back to availability when no deadline exists;
    `due_date` remains null in that case. Future rotation assumes successful approval.
    """
    now = now or dt_util.utcnow()
    items: list[dict[str, Any]] = []
    undated: list[dict[str, Any]] = []

    def add(chore: dict[str, Any], when: datetime, status: str, projected: bool,
            assignee: Optional[str], availability: Optional[datetime] = None) -> None:
        if start <= when < end:
            away_for = None
            if projected:
                outcome, target = _away_outcome(chore, assignee, availability or when)
                if outcome != "keep":
                    away_for = assignee
                    if outcome == "skip":
                        status = "away"
                    else:
                        assignee = target
            elif chore.get(CHORE_KEY_AWAY_COVER_FOR):
                away_for = chore.get(CHORE_KEY_AWAY_COVER_FOR)
            items.append({
                "away_for": away_for,
                "chore_id": chore.get("id"),
                "title": chore.get("title") or "",
                "assigned_to": assignee,
                "due": when.isoformat(),
                "status": status,
                "projected": projected,
                "star_value": int(chore.get("star_value") or 0),
                "important": bool(chore.get(CHORE_KEY_IMPORTANT)),
                "in_progress": bool(chore.get(CHORE_KEY_IN_PROGRESS)) and not projected,
                "rotation": chore.get("assignment_mode") == CHORE_ASSIGNMENT_MODE_AUTO_ROTATION,
            })

    for source in chores.values():
        if not isinstance(source, dict) or source.get(CHORE_KEY_STAR_REQUEST):
            continue
        chore = deepcopy(source)
        migrate_chore(chore, now)
        available = _parse_dt(chore.get("available_at"))
        due = _parse_dt(chore.get("due_date"))
        status = chore.get("status")
        when = due or available
        if status == CHORE_STATUS_APPROVED and _parse_dt(chore.get("approved_at")):
            when = _parse_dt(chore.get("approved_at"))  # a done one shows when it was done, as before 12.2
        label = {CHORE_STATUS_APPROVED: "done", CHORE_STATUS_EXPIRED: "expired",
                 CHORE_STATUS_PENDING_VERIFICATION: "waiting", CHORE_STATUS_SCHEDULED: "upcoming"}.get(status, "open")
        if status == CHORE_STATUS_OPEN and due and due < now:
            label = "overdue"
        if due is None and status in (CHORE_STATUS_OPEN, CHORE_STATUS_PENDING_VERIFICATION):
            undated.append({"chore_id": chore.get("id"), "title": chore.get("title"),
                            "assigned_to": chore.get("assigned_to"), "status": label,
                            "star_value": int(chore.get("star_value") or 0)})
        elif when:
            add(chore, when, label, False, chore.get("assigned_to"), available)
            if start <= when < end:
                items[-1]["available_at"] = available.isoformat() if available else None
                items[-1]["due_date"] = chore.get("due_date")
        nxt = _parse_dt(chore.get(CHORE_KEY_RECUR_NEXT_DUE))
        for step in range(SCHEDULE_MAX_PER_CHORE):
            if nxt is None or nxt >= end:
                break
            delay = chore.get(CHORE_KEY_RECUR_DUE_OFFSET_MINUTES)
            when = nxt + timedelta(minutes=delay) if delay is not None else nxt
            # Successful approvals already advanced the rotation pointer. Other
            # projected occurrences assume the current task will be approved.
            turns = step + (0 if status == CHORE_STATUS_APPROVED else 1)
            add(chore, when, "upcoming", True, _occurrence_assignee(chore, turns, nxt), nxt)
            if start <= when < end:
                items[-1]["available_at"] = nxt.isoformat()
                items[-1]["due_date"] = when.isoformat() if delay is not None else None
            nxt = _calendar_occurrence(chore, nxt)
    items.sort(key=lambda x: x["due"])
    return {"items": items, "undated": undated}
