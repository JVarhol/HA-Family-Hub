"""Share my day (2026.12.1.2): share your day with someone who doesn't use Home Assistant.

Each person can make private links ("Grandma", "Dad's work") from their profile. A link is a long random token:

  /api/family_hub/share/<token>       a simple page with today and tomorrow (refreshes itself)
  /api/family_hub/share/<token>.ics   a calendar feed of the next 30 days, to subscribe to in Google, Apple or Outlook

Neither needs a Home Assistant login - whoever has the link can see it, so each link can be turned off or given a new
address at any time. Each link chooses what it shows: event titles (or just "Busy"), the person's chores still to do
today, and today's meals. Only the person's own calendars are read (their main calendar and extra calendars). With
Privacy Mode on, every link shows "Busy" instead of titles. Outside the house it needs Home Assistant to be reachable
from the internet (Home Assistant Cloud or your own address); the card says so.

Store: ``family_hub_share_day`` = {"shares": [{id, token, owner, name, titles, chores, meals, on, created}]}.
"""
from __future__ import annotations

import hashlib
import html
import logging
import secrets
import time
import uuid
from datetime import date, datetime, timedelta
from typing import Any, Optional

import voluptuous as vol
from aiohttp import web

from homeassistant.components import websocket_api
from homeassistant.components.http import HomeAssistantView
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

_LOGGER = logging.getLogger(__name__)

DOMAIN = "family_hub"
KEY = "share_day"
# 2026.12.1.2: built but switched off (Jaret's call) - no websocket commands, no public address, no profile section.
# Set True here and FH_SHARE_DAY in family-week-calendar-card.js to turn it on.
ENABLED = False
MAX_PER_PERSON = 10
ICS_DAYS_AHEAD = 30
ICS_DAYS_BEHIND = 7
URL_BASE = "/api/family_hub/share"

# The page is read by someone without Home Assistant, so its few words live here, in the household's language
WORDS = {
    "en": {"day": "%name%'s day", "today": "Today", "tomorrow": "Tomorrow", "all_day": "All day", "busy": "Busy", "nothing": "Nothing planned",
           "chores": "Still to do", "meals": "Meals", "off": "This link was turned off.", "updated": "Updated %time%", "add_cal": "Add to my calendar"},
    "de": {"day": "Der Tag von %name%", "today": "Heute", "tomorrow": "Morgen", "all_day": "Ganztägig", "busy": "Beschäftigt", "nothing": "Nichts geplant",
           "chores": "Noch zu tun", "meals": "Essen", "off": "Dieser Link wurde ausgeschaltet.", "updated": "Stand %time%", "add_cal": "Zu meinem Kalender hinzufügen"},
    "es": {"day": "El día de %name%", "today": "Hoy", "tomorrow": "Mañana", "all_day": "Todo el día", "busy": "Ocupado", "nothing": "Nada previsto",
           "chores": "Por hacer", "meals": "Comidas", "off": "Este enlace se ha desactivado.", "updated": "Actualizado %time%", "add_cal": "Añadir a mi calendario"},
    "fr": {"day": "La journée de %name%", "today": "Aujourd'hui", "tomorrow": "Demain", "all_day": "Toute la journée", "busy": "Occupé", "nothing": "Rien de prévu",
           "chores": "Reste à faire", "meals": "Repas", "off": "Ce lien a été désactivé.", "updated": "Mis à jour %time%", "add_cal": "Ajouter à mon agenda"},
    "it": {"day": "La giornata di %name%", "today": "Oggi", "tomorrow": "Domani", "all_day": "Tutto il giorno", "busy": "Occupato", "nothing": "Niente in programma",
           "chores": "Ancora da fare", "meals": "Pasti", "off": "Questo link è stato disattivato.", "updated": "Aggiornato %time%", "add_cal": "Aggiungi al mio calendario"},
    "nl": {"day": "De dag van %name%", "today": "Vandaag", "tomorrow": "Morgen", "all_day": "Hele dag", "busy": "Bezet", "nothing": "Niets gepland",
           "chores": "Nog te doen", "meals": "Maaltijden", "off": "Deze link is uitgezet.", "updated": "Bijgewerkt %time%", "add_cal": "Aan mijn agenda toevoegen"},
    "pl": {"day": "Dzień: %name%", "today": "Dziś", "tomorrow": "Jutro", "all_day": "Cały dzień", "busy": "Zajęte", "nothing": "Nic nie zaplanowano",
           "chores": "Do zrobienia", "meals": "Posiłki", "off": "Ten link został wyłączony.", "updated": "Aktualizacja %time%", "add_cal": "Dodaj do mojego kalendarza"},
    "pt": {"day": "O dia de %name%", "today": "Hoje", "tomorrow": "Amanhã", "all_day": "Dia inteiro", "busy": "Ocupado", "nothing": "Nada planejado",
           "chores": "Falta fazer", "meals": "Refeições", "off": "Este link foi desativado.", "updated": "Atualizado %time%", "add_cal": "Adicionar à minha agenda"},
}


def words(lang: str) -> dict[str, str]:
    return WORDS.get((lang or "en").split("-")[0].lower(), WORDS["en"])


def new_token() -> str:
    return secrets.token_urlsafe(24)


def normalize_share(raw: Any) -> Optional[dict[str, Any]]:
    if not isinstance(raw, dict) or not raw.get("token") or not raw.get("owner"):
        return None
    return {
        "id": str(raw.get("id") or uuid.uuid4().hex[:12]),
        "token": str(raw["token"]),
        "owner": str(raw["owner"]),
        "name": " ".join(str(raw.get("name") or "").split())[:60],
        "titles": raw.get("titles") is not False,
        "chores": bool(raw.get("chores")),
        "meals": bool(raw.get("meals")),
        "on": raw.get("on") is not False,
        "created": int(raw.get("created") or 0),
    }


class Shares:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store = Store(hass, 1, "family_hub_share_day")
        self.shares: list[dict[str, Any]] = []
        self.loaded = False

    async def load(self) -> None:
        if not self.loaded:
            raw = await self.store.async_load() or {}
            self.shares = [s for s in (normalize_share(x) for x in (raw.get("shares") or [])) if s]
            self.loaded = True

    async def save(self) -> None:
        await self.store.async_save({"shares": self.shares})

    def by_token(self, token: str) -> Optional[dict[str, Any]]:
        for s in self.shares:
            if secrets.compare_digest(s["token"], token):
                return s
        return None

    def by_id(self, sid: str) -> Optional[dict[str, Any]]:
        return next((s for s in self.shares if s["id"] == sid), None)

    def of(self, owner: str) -> list[dict[str, Any]]:
        return [s for s in self.shares if s["owner"] == owner]


async def _get(hass: HomeAssistant) -> Shares:
    root = hass.data.setdefault(DOMAIN, {})
    sh = root.get(KEY)
    if sh is None:
        sh = root[KEY] = Shares(hass)
    await sh.load()
    return sh


def _entry_data(hass: HomeAssistant) -> Optional[dict[str, Any]]:
    for data in (hass.data.get(DOMAIN, {}).get("entries") or {}).values():
        if isinstance(data, dict) and data.get("settings_store") is not None:
            return data
    return None


async def _settings(entry_data: Optional[dict[str, Any]]) -> dict[str, Any]:
    store = (entry_data or {}).get("settings_store")
    if store is None:
        return {}
    try:
        return await store.async_load() or {}
    except Exception:  # noqa: BLE001
        return {}


def calendars_for(settings: dict[str, Any], owner: str) -> list[str]:
    """The person's own calendars: their main calendar, its extra calendars on the Calendars list, and their profile's extras."""
    prof = ((settings.get("userProfiles") or {}).get(owner)) or {}
    out: list[str] = []
    primary = prof.get("primaryCalendar")
    if isinstance(primary, str) and primary.startswith("calendar."):
        out.append(primary)
        for p in settings.get("people") or []:
            if isinstance(p, dict) and p.get("entity") == primary:
                out += [e for e in (p.get("extraEntities") or []) if isinstance(e, str) and e.startswith("calendar.")]
    out += [e for e in (prof.get("extraCalendars") or []) if isinstance(e, str) and e.startswith("calendar.")]
    return list(dict.fromkeys(out))


def owner_name(settings: dict[str, Any], owner: str, names: dict[str, str]) -> str:
    name = names.get(owner) or ""
    return name.split(" ")[0] if name else ""


async def fetch_events(hass: HomeAssistant, calendars: list[str], start: datetime, end: datetime) -> list[dict[str, Any]]:
    """Events from those calendars, the same event on two of them only once, earliest first, all-day ones first in a day."""
    seen: set[tuple[str, str, str]] = set()
    out: list[dict[str, Any]] = []
    for cal in calendars:
        try:
            resp = await hass.services.async_call(
                "calendar", "get_events",
                {"entity_id": cal, "start_date_time": start.isoformat(), "end_date_time": end.isoformat()},
                blocking=True, return_response=True,
            )
        except Exception as err:  # noqa: BLE001 - one calendar failing doesn't stop the page
            _LOGGER.debug("Family Hub: Share my day couldn't read %s: %s", cal, err)
            continue
        for ev in ((resp or {}).get(cal) or {}).get("events", []) or []:
            key = (str(ev.get("summary") or ""), str(ev.get("start") or ""), str(ev.get("end") or ""))
            if key in seen:
                continue
            seen.add(key)
            parsed = parse_event(ev)
            if parsed:
                out.append(parsed)
    out.sort(key=lambda e: (e["start_day"], 0 if e["all_day"] else 1, e["start"]))
    return out


def parse_event(ev: dict[str, Any]) -> Optional[dict[str, Any]]:
    s, e = str(ev.get("start") or ""), str(ev.get("end") or "")
    if not s:
        return None
    if "T" not in s:
        try:
            sd = date.fromisoformat(s[:10])
            ed = date.fromisoformat(e[:10]) if e else sd + timedelta(days=1)
        except ValueError:
            return None
        return {"summary": str(ev.get("summary") or ""), "all_day": True, "start_day": sd, "end_day": ed,
                "start": datetime.combine(sd, datetime.min.time(), dt_util.get_default_time_zone()), "end": None}
    sdt, edt = dt_util.parse_datetime(s), dt_util.parse_datetime(e) if e else None
    if sdt is None:
        return None
    if sdt.tzinfo is None:
        sdt = sdt.replace(tzinfo=dt_util.get_default_time_zone())
    if edt is not None and edt.tzinfo is None:
        edt = edt.replace(tzinfo=dt_util.get_default_time_zone())
    sdt = dt_util.as_local(sdt)
    edt = dt_util.as_local(edt) if edt else None
    return {"summary": str(ev.get("summary") or ""), "all_day": False, "start_day": sdt.date(), "end_day": (edt or sdt).date(), "start": sdt, "end": edt}


def on_day(events: list[dict[str, Any]], day: date) -> list[dict[str, Any]]:
    out = []
    for e in events:
        if e["all_day"]:
            if e["start_day"] <= day < e["end_day"]:
                out.append(e)
        elif e["start_day"] <= day <= e["end_day"]:
            out.append(e)
    return out


def chores_for(entry_data: Optional[dict[str, Any]], owner: str, today: date) -> list[str]:
    """Their chores still to do today: open, theirs, not waiting in their bin, due today or earlier (or no due date)."""
    from . import chore_engine  # noqa: PLC0415

    out = []
    for c in ((entry_data or {}).get("chores") or {}).values():
        if not isinstance(c, dict) or c.get("assigned_to") != owner or c.get("status") != "open":
            continue
        if chore_engine.is_waiting_in_bin(c):
            continue
        due = c.get("due_date")
        if due:
            d = dt_util.parse_datetime(str(due))
            if d is not None and dt_util.as_local(d).date() > today:
                continue
        out.append(str(c.get("title") or ""))
    return [t for t in out if t]


async def meals_for(hass: HomeAssistant, day: date) -> list[str]:
    import json  # noqa: PLC0415

    entity = None
    for entry in hass.config_entries.async_entries(DOMAIN):
        entity = (entry.options or {}).get("meal_plan_todo_entity") or entity
    if not entity:
        return []
    try:
        resp = await hass.services.async_call("todo", "get_items", {"entity_id": entity, "status": ["needs_action", "completed"]},
                                              blocking=True, return_response=True)
    except Exception:  # noqa: BLE001
        return []
    rows = []
    for item in ((resp or {}).get(entity) or {}).get("items", []) or []:
        if str(item.get("due") or "")[:10] != day.isoformat():
            continue
        try:
            block = int((json.loads(item.get("description") or "{}") or {}).get("block") or 0)
        except (ValueError, TypeError, AttributeError):
            block = 0
        rows.append((block, str(item.get("summary") or "")))
    return [t for _b, t in sorted(rows) if t]


def _hour12(lang: str) -> bool:
    return (lang or "en").lower() in ("en", "en-us", "en-ca", "en-au")


def fmt_time(dt: datetime, lang: str) -> str:
    if _hour12(lang):
        h = dt.hour % 12 or 12
        return f"{h}:{dt.minute:02d} {'AM' if dt.hour < 12 else 'PM'}"
    return f"{dt.hour:02d}:{dt.minute:02d}"


def fmt_date(d: date, lang: str) -> str:
    """Short date in the household's language without needing locale data: Mon, Dec 7 / 7.12. / 7/12."""
    lg = (lang or "en").split("-")[0].lower()
    if lg == "en":
        return f"{d:%a}, {d:%b} {d.day}" if _hour12(lang) else f"{d:%a} {d.day} {d:%b}"
    if lg in ("de", "nl", "pl"):
        return f"{d.day}.{d.month}."
    return f"{d.day}/{d.month}"


def render_page(share: dict[str, Any], name: str, lang: str, days: list[tuple[str, date, list[dict[str, Any]], list[str], list[str]]],
                busy_only: bool, ics_url: str) -> str:
    w = words(lang)

    def esc(t: str) -> str:  # text and double-quoted attributes: & < > " (an apostrophe is fine)
        return html.escape(str(t), quote=False).replace('"', "&quot;")

    sections = []
    for label, day, evs, chores, meals in days:
        rows = []
        for e in evs:
            title = w["busy"] if busy_only else (e["summary"] or w["busy"])
            if e["all_day"]:
                when = w["all_day"]
            else:
                when = fmt_time(e["start"], lang) + (" – " + fmt_time(e["end"], lang) if e["end"] and e["end"].date() == e["start"].date() else "")
            rows.append(f'<li><span class="t">{esc(when)}</span><span class="s">{esc(title)}</span></li>')
        body = "".join(rows) or f'<li class="none">{esc(w["nothing"])}</li>'
        extra = ""
        if chores:
            extra += f'<h3>{esc(w["chores"])}</h3><ul class="c">' + "".join(f"<li>{esc(c)}</li>" for c in chores) + "</ul>"
        if meals:
            extra += f'<h3>{esc(w["meals"])}</h3><ul class="c">' + "".join(f"<li>{esc(m)}</li>" for m in meals) + "</ul>"
        sections.append(f'<section><h2>{esc(label)} <small>{esc(fmt_date(day, lang))}</small></h2><ul class="e">{body}</ul>{extra}</section>')
    title = w["day"].replace("%name%", name or "")
    now = fmt_time(dt_util.now(), lang)
    return f"""<!doctype html><html lang="{esc((lang or 'en')[:5])}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex, nofollow">
<meta http-equiv="refresh" content="300"><title>{esc(title)}</title>
<style>
:root{{color-scheme:light dark;--bg:#f6f3ec;--card:#fff;--text:#2d2a26;--muted:#7a736a;--accent:#8a5a00}}
@media (prefers-color-scheme:dark){{:root{{--bg:#1d1c1a;--card:#2a2826;--text:#f1ede6;--muted:#a59e94;--accent:#e0a84a}}}}
body{{margin:0;background:var(--bg);color:var(--text);font:16px/1.4 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif}}
main{{max-width:560px;margin:0 auto;padding:20px 16px 32px}}
h1{{font-size:24px;margin:4px 0 16px}}
section{{background:var(--card);border-radius:16px;padding:14px 16px;margin-bottom:14px;box-shadow:0 1px 3px rgba(0,0,0,.08)}}
h2{{font-size:18px;margin:0 0 8px}} h2 small{{font-weight:500;color:var(--muted);font-size:14px;margin-left:6px}}
h3{{font-size:14px;color:var(--muted);margin:12px 0 4px;text-transform:uppercase;letter-spacing:.04em}}
ul{{list-style:none;margin:0;padding:0}} .e li{{display:flex;gap:12px;padding:7px 0;border-top:1px solid rgba(127,127,127,.15)}}
.e li:first-child{{border-top:0}} .t{{flex:0 0 auto;min-width:5.5em;color:var(--accent);font-weight:700;font-variant-numeric:tabular-nums}}
.s{{flex:1;overflow-wrap:anywhere}} .none{{color:var(--muted)}} .c li{{padding:3px 0}} .c li::before{{content:"• ";color:var(--accent)}}
footer{{color:var(--muted);font-size:13px;text-align:center;margin-top:8px}} footer a{{color:var(--accent)}}
</style></head><body><main><h1>{esc(title)}</h1>{''.join(sections)}
<footer>{esc(w["updated"].replace("%time%", now))} · <a href="{esc(ics_url)}">{esc(w["add_cal"])}</a></footer></main></body></html>"""


def _ics_escape(s: str) -> str:
    return s.replace("\\", "\\\\").replace(";", "\\;").replace(",", "\\,").replace("\n", "\\n")


def _fold(line: str) -> str:
    out, b = [], line.encode("utf-8")
    while len(b) > 74:
        cut = 74
        while cut > 0 and (b[cut] & 0xC0) == 0x80:
            cut -= 1
        out.append(b[:cut].decode("utf-8"))
        b = b" " + b[cut:]
    out.append(b.decode("utf-8"))
    return "\r\n".join(out)


def render_ics(share: dict[str, Any], name: str, lang: str, events: list[dict[str, Any]], busy_only: bool) -> str:
    w = words(lang)
    stamp = dt_util.utcnow().strftime("%Y%m%dT%H%M%SZ")
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Family Hub//Share my day//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
             "X-WR-CALNAME:" + _ics_escape(w["day"].replace("%name%", name or "")), "X-PUBLISHED-TTL:PT1H", "REFRESH-INTERVAL;VALUE=DURATION:PT1H"]
    for e in events:
        title = w["busy"] if busy_only else (e["summary"] or w["busy"])
        uid = hashlib.sha256(f'{share["id"]}|{e["summary"]}|{e["start"].isoformat()}'.encode()).hexdigest()[:24] + "@family-hub"
        lines += ["BEGIN:VEVENT", "UID:" + uid, "DTSTAMP:" + stamp]
        if e["all_day"]:
            lines += ["DTSTART;VALUE=DATE:" + e["start_day"].strftime("%Y%m%d"), "DTEND;VALUE=DATE:" + e["end_day"].strftime("%Y%m%d")]
        else:
            lines.append("DTSTART:" + dt_util.as_utc(e["start"]).strftime("%Y%m%dT%H%M%SZ"))
            if e["end"]:
                lines.append("DTEND:" + dt_util.as_utc(e["end"]).strftime("%Y%m%dT%H%M%SZ"))
        lines += ["SUMMARY:" + _ics_escape(title), "TRANSP:OPAQUE", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return "\r\n".join(_fold(l) for l in lines) + "\r\n"


def _off_page(lang: str) -> str:
    w = words(lang)
    return f'<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Family Hub</title></head><body style="font:16px system-ui;padding:40px;text-align:center;color:#555">{html.escape(w["off"])}</body></html>'


NO_STORE = {"Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer"}


class FamilyHubShareDayView(HomeAssistantView):
    """No login: the token in the address is the key. A wrong or turned-off token gets the same plain answer."""

    url = URL_BASE + "/{token}"
    name = "api:family_hub:share_day"
    requires_auth = False

    async def get(self, request: web.Request, token: str) -> web.Response:
        hass: HomeAssistant = request.app["hass"]
        lang = hass.config.language or "en"
        ics = token.endswith(".ics")
        token = token[:-4] if ics else token
        sh = await _get(hass)
        share = sh.by_token(token) if len(token) >= 20 else None
        if share is None or not share["on"]:
            return web.Response(status=404, text=_off_page(lang), content_type="text/html", headers=NO_STORE)
        entry_data = _entry_data(hass)
        settings = await _settings(entry_data)
        from . import people as people_mod  # noqa: PLC0415

        try:
            users = await people_mod.async_get_users(hass)
            names = {u.id: (u.name or "") for u in users}
        except Exception:  # noqa: BLE001
            names = {}
        name = owner_name(settings, share["owner"], names)
        busy_only = (not share["titles"]) or bool(((entry_data or {}).get("privacy_mode") or {}).get("enabled"))
        cals = calendars_for(settings, share["owner"])
        tz = dt_util.get_default_time_zone()
        today = dt_util.now().date()
        if ics:
            start = datetime.combine(today - timedelta(days=ICS_DAYS_BEHIND), datetime.min.time(), tz)
            end = datetime.combine(today + timedelta(days=ICS_DAYS_AHEAD), datetime.min.time(), tz)
            events = await fetch_events(hass, cals, start, end)
            return web.Response(text=render_ics(share, name, lang, events, busy_only), content_type="text/calendar", charset="utf-8", headers=NO_STORE)
        start = datetime.combine(today, datetime.min.time(), tz)
        end = datetime.combine(today + timedelta(days=2), datetime.min.time(), tz)
        events = await fetch_events(hass, cals, start, end)
        w = words(lang)
        days = []
        for label, d in ((w["today"], today), (w["tomorrow"], today + timedelta(days=1))):
            chores = chores_for(entry_data, share["owner"], d) if share["chores"] and d == today else []
            meals = await meals_for(hass, d) if share["meals"] else []
            days.append((label, d, on_day(events, d), chores, meals))
        page = render_page(share, name, lang, days, busy_only, f"{URL_BASE}/{share['token']}.ics")
        return web.Response(text=page, content_type="text/html", headers=NO_STORE)


# -- websocket: make and manage your links ---------------------------------------------------------------------------
async def _actor(hass: HomeAssistant, connection: Any, msg: dict) -> tuple[Optional[str], bool]:
    entry_data = _entry_data(hass)
    if entry_data is None:
        return (connection.user.id if connection.user else None), bool(connection.user and connection.user.is_admin)
    from .chores_websocket_api import _effective_actor  # noqa: PLC0415

    return await _effective_actor(hass, connection, entry_data, msg)


async def _may_manage(hass: HomeAssistant, actor: Optional[str], admin: bool, owner: str) -> bool:
    """Your own links (unless yours is a child account), or anyone's for an admin."""
    if admin:
        return True
    if not actor or actor != owner:
        return False
    prof = ((await _settings(_entry_data(hass))).get("userProfiles") or {}).get(owner) or {}
    return not prof.get("isChildAccount") and not prof.get("isKioskAccount")


def base_url(hass: HomeAssistant) -> tuple[str, bool]:
    """(address, reachable from outside the house)."""
    from homeassistant.helpers.network import get_url  # noqa: PLC0415

    try:
        return get_url(hass, allow_internal=False, allow_ip=False), True
    except Exception:  # noqa: BLE001 - NoURLAvailableError: no outside address set up
        pass
    try:
        return get_url(hass), False
    except Exception:  # noqa: BLE001
        return "", False


def _view(s: dict[str, Any]) -> dict[str, Any]:
    return {k: s[k] for k in ("id", "owner", "name", "titles", "chores", "meals", "on", "created")} | {
        "path": f"{URL_BASE}/{s['token']}", "ics_path": f"{URL_BASE}/{s['token']}.ics"}


async def _result(hass: HomeAssistant, connection: Any, msg: dict, sh: Shares, owner: str) -> None:
    url, outside = base_url(hass)
    cals = calendars_for(await _settings(_entry_data(hass)), owner)
    connection.send_result(msg["id"], {"shares": [_view(s) for s in sh.of(owner)], "base_url": url, "outside": outside, "has_calendar": bool(cals)})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/share/list", vol.Required("user_id"): str, vol.Optional("elevation_token"): str})
@websocket_api.async_response
async def ws_list(hass, connection, msg):
    actor, admin = await _actor(hass, connection, msg)
    if not await _may_manage(hass, actor, admin, msg["user_id"]):
        connection.send_error(msg["id"], "forbidden", "Only they or an admin can see their shared links.")
        return
    await _result(hass, connection, msg, await _get(hass), msg["user_id"])


@websocket_api.websocket_command({
    vol.Required("type"): "family_hub/share/create",
    vol.Required("user_id"): str,
    vol.Optional("name", default=""): str,
    vol.Optional("titles", default=True): bool,
    vol.Optional("chores", default=False): bool,
    vol.Optional("meals", default=False): bool,
    vol.Optional("elevation_token"): str,
})
@websocket_api.async_response
async def ws_create(hass, connection, msg):
    actor, admin = await _actor(hass, connection, msg)
    owner = msg["user_id"]
    if not await _may_manage(hass, actor, admin, owner):
        connection.send_error(msg["id"], "forbidden", "Only they or an admin can share their day.")
        return
    sh = await _get(hass)
    if len(sh.of(owner)) >= MAX_PER_PERSON:
        connection.send_error(msg["id"], "too_many", "That's the most links one person can have.")
        return
    share = normalize_share({"token": new_token(), "owner": owner, "name": msg["name"], "titles": msg["titles"], "chores": msg["chores"],
                             "meals": msg["meals"], "on": True, "created": int(time.time())})
    sh.shares.append(share)
    await sh.save()
    await _result(hass, connection, msg, sh, owner)


@websocket_api.websocket_command({
    vol.Required("type"): "family_hub/share/update",
    vol.Required("id"): str,
    vol.Optional("name"): str,
    vol.Optional("titles"): bool,
    vol.Optional("chores"): bool,
    vol.Optional("meals"): bool,
    vol.Optional("on"): bool,
    vol.Optional("new_link"): bool,
    vol.Optional("delete"): bool,
    vol.Optional("elevation_token"): str,
})
@websocket_api.async_response
async def ws_update(hass, connection, msg):
    actor, admin = await _actor(hass, connection, msg)
    sh = await _get(hass)
    share = sh.by_id(msg["id"])
    if share is None:
        connection.send_error(msg["id"], "not_found", "That link is gone.")
        return
    owner = share["owner"]
    if not await _may_manage(hass, actor, admin, owner):
        connection.send_error(msg["id"], "forbidden", "Only they or an admin can change their shared links.")
        return
    if msg.get("delete"):
        sh.shares = [s for s in sh.shares if s["id"] != share["id"]]
    else:
        for k in ("name", "titles", "chores", "meals", "on"):
            if k in msg:
                share[k] = msg[k]
        if msg.get("new_link"):
            share["token"] = new_token()  # the old address stops working at once
        share.update(normalize_share(share) or {})
    await sh.save()
    await _result(hass, connection, msg, sh, owner)


def register(hass: HomeAssistant) -> None:
    if not ENABLED:
        return
    for cmd in (ws_list, ws_create, ws_update):
        websocket_api.async_register_command(hass, cmd)
    root = hass.data.setdefault(DOMAIN, {})
    if getattr(hass, "http", None) is not None and not root.get("_share_day_view"):
        hass.http.register_view(FamilyHubShareDayView())
        root["_share_day_view"] = True
