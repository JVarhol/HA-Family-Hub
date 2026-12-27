"""Family Hub integration."""
from __future__ import annotations

import asyncio
import base64
import calendar
import difflib
import contextlib
import hashlib
import html
import html as html_lib
import ipaddress
import itertools
import json
import logging
import math
import os
import re
import secrets
import time
import uuid
from datetime import date, datetime, timedelta, timezone
from collections.abc import Iterable
from typing import Any, Optional
from urllib.parse import quote, urljoin, urlsplit

import aiohttp
import voluptuous as vol

from homeassistant.components import panel_custom, websocket_api
from homeassistant.components.http import HomeAssistantView, StaticPathConfig
from aiohttp import web
from homeassistant.config_entries import ConfigEntry
from homeassistant.const import __version__ as HA_CORE_VERSION
from homeassistant.core import HomeAssistant, ServiceCall
# CalendarEntityFeature/DATA_COMPONENT - needed to delete/update/create calendar events directly against the entity
from homeassistant.components.calendar import CalendarEntityFeature
from homeassistant.components.calendar.const import DATA_COMPONENT
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.aiohttp_client import async_get_clientsession
from homeassistant.helpers.event import async_call_later, async_track_time_change, async_track_time_interval
from homeassistant.helpers.storage import Store
from homeassistant.loader import async_get_integration
from homeassistant.util import dt as dt_util
from homeassistant.util import slugify

# Chores/Rewards/Permissions - kept in their own modules (see each file's docstring) rather than folded into this already-huge file.
from . import chore_engine
from . import presence as presence_mod
from . import pantry_engine
from . import reward_engine
from . import timer_engine
from . import wishlist_links
from . import people as people_mod
from . import days_off as days_off_mod
from . import companion
from . import medications
from . import screen_time
from . import daily_chores
from . import saved_lists
from . import share_day
from . import routine_engine
from . import store as chores_store
from . import chores_websocket_api as chores_ws_api
from . import device_settings_websocket_api as device_settings_ws_api
from . import device_settings_entity_shared as device_settings_shared
from . import approvals
from . import mealie_ws
from . import quick_add_ha

from .const import (
    DEFAULT_REMINDERS_LIST_NAME,
    DEFAULT_REMINDERS_ENTITY,
    CARD_JS_URL,
    CONF_CALENDARS,
    CONF_DAILY_DIGEST_ENABLED,
    CONF_DAILY_DIGEST_TIME,
    CONF_DEFAULT_NOTIFY,
    CONF_GROCY_API_KEY,
    CONF_GROCY_EXPIRING_ENABLED,
    CONF_GROCY_LOW_STOCK_ENABLED,
    CONF_GROCY_URL,
    CONF_GROCY_VERIFY_SSL,
    CONF_INITIAL_GOALS_IN_CHORES,
    CONF_INITIAL_CALENDARS,
    CONF_INITIAL_GOALS_IN_REWARDS,
    CONF_INITIAL_MEMBER_USER_IDS,
    CONF_INITIAL_ROUTINES_ENABLED,
    CONF_INITIAL_USER_PROFILES,
    CONF_MEAL_PLAN_ENTITY,
    CONF_NOTIFICATION_CLICK_PATH,
    CONF_OVERRIDES_TEXT,
    CONF_POLL_MINUTES,
    DAILY_DIGEST_NOTIFY_KEY,
    DAILY_DIGEST_STORAGE_KEY_PREFIX,
    DAILY_DIGEST_STORAGE_VERSION,
    DEFAULT_LOOKAHEAD_HOURS,
    DEFAULT_POLL_MINUTES,
    DOMAIN,
    EVENT_PEOPLE_OVERRIDES_STORAGE_KEY_PREFIX,
    EVENT_PEOPLE_OVERRIDES_STORAGE_VERSION,
    EVENT_CATEGORIES_STORAGE_KEY_PREFIX,
    EVENT_CATEGORIES_STORAGE_VERSION,
    EVENT_CHECKLISTS_STORAGE_KEY_PREFIX,
    EVENT_CHECKLISTS_STORAGE_VERSION,
    EVENT_CHECKLIST_PASSED_GRACE_HOURS,
    ICON_URL,
    MAX_THEMES,
    NOTIFIED_RETENTION_HOURS,
    PANEL_ICON,
    PANEL_JS_URL,
    PANEL_TITLE,
    PANEL_URL,
    CONF_REMINDERS_ENTITY,
    POLL_QUERY_GRACE_MINUTES,
    REMINDER_MARKER_PATTERN,
    REMINDER_NOTIFY_KEY,
    REMINDER_OVERRIDES_STORAGE_KEY_PREFIX,
    REMINDER_OVERRIDES_STORAGE_VERSION,
    REMINDER_ROLLOVER_DAYS_MARKER_PATTERN,
    REMINDER_ROLLOVER_MARKER_PATTERN,
    REMINDER_REPEAT_MARKER_PATTERN,
    REMINDER_SUBSCRIPTION_CALENDAR_ALERT,
    REMINDER_SUBSCRIPTION_LEVELS,
    REMINDER_TYPE_MARKER_PATTERN,
    REMINDERS_STORAGE_KEY_PREFIX,
    REMINDERS_STORAGE_VERSION,
    SETTINGS_KEY_USER_PROFILES,
    SETTINGS_KEY_NOTIFY_PROFILES_MIGRATED,
    SETTINGS_KEY_MEMBER_USER_IDS,
    SETTINGS_KEY_WISHLIST_CLAIMS_PERMISSION_MIGRATED,
    SETTINGS_KEY_ROUTINES_ENABLED,
    SETTINGS_KEY_GOALS_IN_CHORES,
    SETTINGS_KEY_GOALS_IN_REWARDS,
    SETTINGS_BACKUP_DIR_NAME,
    SETTINGS_BACKUP_FILENAME,
    SETTINGS_HISTORY_MAX_SNAPSHOTS,
    DEFAULT_DIGEST_SECTIONS,
    CHORE_BIN_SENTINEL,
    CHORE_KEY_REMINDER_MINUTES,
    CHORE_KEY_REMINDERS_FIRED,
    CHORE_STATUS_OPEN,
    CHORES_CARD_JS_URL,
    MY_CHORES_CARD_JS_URL,
    REWARDS_CARD_JS_URL,
    GOALS_CARD_JS_URL,
    PANTRY_CARD_JS_URL,
    TODO_CARD_JS_URL,
    ACTIVE_TIMERS_CARD_JS_URL,
    RECIPE_BOX_CARD_JS_URL,
    MEALS_CARD_JS_URL,
    RIGHT_NOW_CARD_JS_URL,
    COMPANION_CARD_JS_URL,
    SERVICE_CREATE_CHORE,
    SERVICE_COMPLETE_CHORE,
    SERVICE_APPROVE_CHORE,
    SERVICE_REJECT_CHORE,
    SERVICE_NUDGE_USER,
    SERVICE_CANCEL_TIMER,
    SERVICE_START_TIMER,
    SERVICE_STOP_TIMER_ALARM,
    GROCERY_PUSHED_STORAGE_KEY_PREFIX,
    GROCERY_PUSHED_STORAGE_VERSION,
    RECIPE_PLAIN_INGREDIENTS_STORAGE_KEY_PREFIX,
    RECIPE_PLAIN_INGREDIENTS_STORAGE_VERSION,
    GROCY_CONVERSIONS_SYNC_GENERATION,
    GROCY_CONVERSIONS_SYNC_STORAGE_KEY_PREFIX,
    GROCY_CONVERSIONS_SYNC_STORAGE_VERSION,
    SETTINGS_STORAGE_KEY_PREFIX,
    SETTINGS_STORAGE_VERSION,
    RECIPES_STORAGE_KEY_PREFIX,
    RECIPES_STORAGE_VERSION,
    MENU_SUGGESTIONS_STORAGE_KEY_PREFIX,
    MENU_SUGGESTIONS_STORAGE_VERSION,
    NATIVE_TIMER_EVENT_CANCELLED,
    NATIVE_TIMER_EVENT_FINISHED,
    TIMER_SWEEP_SECONDS,
    TIMERS_STORAGE_KEY_PREFIX,
    TIMERS_STORAGE_VERSION,
    PERMISSION_EDIT_MENU,
    PERMISSION_SEE_WISHLIST_CLAIMS,
    PERMISSION_DELETE_EVENT,
    PERMISSION_EDIT_EVENT,
    CALENDAR_ENTITY_FEATURE_CREATE_EVENT,
    CALENDAR_ENTITY_FEATURE_DELETE_EVENT,
    CALENDAR_ENTITY_FEATURE_UPDATE_EVENT,
    CALENDAR_PLATFORM_FRIENDLY_NAMES,
    SCREENSAVER_CARD_JS_URL,
    SUGGESTIONS_STORAGE_KEY_PREFIX,
    SUGGESTIONS_STORAGE_VERSION,
    TODO_CARD_CONFIG_STORAGE_KEY_PREFIX,
    TODO_CARD_CONFIG_STORAGE_VERSION,
    TODO_CARD_MAX_BOARD_ROWS,
    TODO_WISHLIST_CONFIG_STORAGE_KEY_PREFIX,
    TODO_WISHLIST_CONFIG_STORAGE_VERSION,
    THEME_SELECTOR_CARD_JS_URL,
    THEME_STORAGE_KEY,
    THEME_STORAGE_VERSION,
    TODAY_CARD_JS_URL,
)
from .grocery_reference import GROCERY_REFERENCE

_LOGGER = logging.getLogger(__name__)


# -------------------------------------------------------------------------- Theme Builder

# Old calendar-card-flavored color keys -> new generic slot names.
LEGACY_COLOR_KEY_MAP = {
    "gold": "accent",
    "goldText": "accentText",
    "green": "accent2",
    "terracotta": "accent3",
    "chipBg": "surfaceAlt",
    "blockBg": "surface2",
}

DEFAULT_SHADOW = {
    "enabled": True,
    "color": "#000000",
    "opacity": 0.16,
    "blurRadius": 8,
    "spreadRadius": 0,
    "offsetX": 0,
    "offsetY": 2,
}

DEFAULT_GLOW = {
    "enabled": False,
    "color": "#ffd21a",
    "opacity": 0.6,
    "blurRadius": 16,
}

DEFAULT_BACKGROUND = {
    "image": "",
    "size": "cover",
    "position": "center",
    "opacity": 1,
    "blur": 0,
    "overlayColor": "#000000",
    "overlayOpacity": 0,
}

# Prefix used when registering Theme Builder themes as native HA themes
HA_THEME_PREFIX = "Theme Builder - "

# A theme's fontFamily is a CSS font-family list: letters, digits, spaces, commas, quotes and hyphens only
FONT_FAMILY_RE = re.compile(r"""[\w\s,'"\-]{1,200}""")


def _theme(
    theme_id: str,
    name: str,
    *,
    bg: str,
    card: str,
    border: str,
    text: str,
    text_secondary: str,
    accent: str,
    accent_text: str,
    accent2: str,
    accent3: str,
    surface_alt: str,
    surface2: str,
    border_width: int = 1,
    accent_border_width: int = 2,
    card_opacity: int = 100,
    glass_blur: int = 0,
    bg_image: str = "",
    font_family: str = "",
) -> dict:
    """Build a theme dict with the standard (generic) shape."""
    return {
        "id": theme_id,
        "name": name,
        "colors": {
            "bg": bg,
            "card": card,
            "border": border,
            "text": text,
            "textSecondary": text_secondary,
            "accent": accent,
            "accentText": accent_text,
            "accent2": accent2,
            "accent3": accent3,
            "surfaceAlt": surface_alt,
            "surface2": surface2,
        },
        "fonts": {
            "dayName": 13,
            "dayNumber": 22,
            "wxTemp": 14,
            "event": 14,
            "chip": 13,
            "headerTitle": 15,
            "countdown": 11,
            "blockLabel": 9,
            "blockMeal": 13,
        },
        "fontFamily": font_family,
        "borderWidth": border_width,
        "accentBorderWidth": accent_border_width,
        "cardOpacity": card_opacity,
        "glassBlur": glass_blur,
        "effects": {
            "shadow": dict(DEFAULT_SHADOW),
            "glow": {**DEFAULT_GLOW, "color": accent},
        },
        "background": {**DEFAULT_BACKGROUND, "image": bg_image} if bg_image else dict(DEFAULT_BACKGROUND),
    }


def _liquid_glass_bg_image(dark: bool) -> str:
    """A small embedded "aurora mesh" backdrop for the two Liquid Glass

    presets - soft blurred color blobs behind a base fill, purely so a
    household that picks Liquid Glass sees an actual frosted-glass effect
    immediately (translucent cards blurring *something* colorful) rather
    than just dimmed flat cards over a plain background the moment they
    haven't also picked their own photo. Plain inline SVG (base64 data URI,
    same embedding style as HALLOWEEN_BG_IMAGE on the card side) - no
    network fetch, no bundled binary asset, consistent with this project's
    "no build step" single-file philosophy.
    """
    base = "#0b0f1a" if dark else "#eef3f8"
    blobs = (
        ("#2f6fb0", "#6a4fc9", "#1f8f82", "#a3315f")
        if dark
        else ("#7fc4ff", "#b79bff", "#7de8d0", "#ffb8d9")
    )
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">'
        '<defs><filter id="b" x="-50%" y="-50%" width="200%" height="200%">'
        '<feGaussianBlur stdDeviation="70"/></filter></defs>'
        f'<rect width="800" height="600" fill="{base}"/>'
        f'<circle cx="120" cy="120" r="220" fill="{blobs[0]}" filter="url(#b)" opacity="0.55"/>'
        f'<circle cx="650" cy="180" r="200" fill="{blobs[1]}" filter="url(#b)" opacity="0.5"/>'
        f'<circle cx="700" cy="520" r="240" fill="{blobs[2]}" filter="url(#b)" opacity="0.5"/>'
        f'<circle cx="150" cy="520" r="200" fill="{blobs[3]}" filter="url(#b)" opacity="0.45"/>'
        '</svg>'
    )
    encoded = base64.b64encode(svg.encode("utf-8")).decode("ascii")
    return f"data:image/svg+xml;base64,{encoded}"


def _seed_themes() -> list[dict]:
    """The built-in preset themes. First entry mirrors the original default colors."""
    return [
        _theme(
            "default", "Soft",
            bg="#fbf7e5", card="#f5f3f0", border="#e6ddc4", text="#423d34",
            text_secondary="#96877a", accent="#8f5a00", accent_text="#fff8ea",
            accent2="#305545", accent3="#b5583c", surface_alt="#efe6cf", surface2="#f2eede",
        ),
        _theme(
            "slate", "Slate",
            bg="#eef1f4", card="#f7f9fa", border="#d7dde3", text="#2e3742",
            text_secondary="#7a8794", accent="#3d6b8f", accent_text="#f4f8fb",
            accent2="#2f5a5a", accent3="#a1503c", surface_alt="#dde6ee", surface2="#e7ecf1",
        ),
        _theme(
            "meadow", "Meadow",
            bg="#f1f7ea", card="#fbfdf7", border="#d7e6c4", text="#33402a",
            text_secondary="#7c8a6a", accent="#7a8f3c", accent_text="#fbfdf0",
            accent2="#3f6b3a", accent3="#b5583c", surface_alt="#e3edd3", surface2="#eaf2df",
        ),
        _theme(
            "vaulttek", "VaultTek",
            bg="#0b1712", card="#122019", border="#22402f", text="#7cffb2",
            text_secondary="#4a8f6c", accent="#ffd21a", accent_text="#1a1400",
            accent2="#2ecc71", accent3="#d9822b", surface_alt="#17281f", surface2="#142a20",
        ),
        _theme(
            "midnight", "Midnight",
            bg="#12141c", card="#1a1d29", border="#2a2f42", text="#e4e6f0",
            text_secondary="#8b90a8", accent="#c9a227", accent_text="#1a1400",
            accent2="#3ea67a", accent3="#b5583c", surface_alt="#232739", surface2="#1f2333",
        ),
        _theme(
            "blossom", "Blossom",
            bg="#fdf1f0", card="#fffafa", border="#f3d9d6", text="#4a2e2c",
            text_secondary="#a67d78", accent="#c9789a", accent_text="#fff5f7",
            accent2="#6b8f6a", accent3="#d98a6a", surface_alt="#f7e3e0", surface2="#faeae8",
        ),
        # Apple-style "liquid glass": bright, translucent, blurred panels (cardOpacity + glassBlur
        _theme(
            "liquidglass", "Liquid Glass",
            bg="#eef3f8", card="#ffffff", border="#d7e3f0", text="#1c2733",
            text_secondary="#66758a", accent="#0a84ff", accent_text="#ffffff",
            accent2="#30b0c7", accent3="#ff3b30", surface_alt="#eef4fb", surface2="#e4edf7",
            card_opacity=62, glass_blur=16, bg_image=_liquid_glass_bg_image(dark=False),
        ),
        _theme(
            "liquidglassdark", "Liquid Glass Dark",
            bg="#0b0f1a", card="#1c2230", border="#3a4257", text="#eef2f8",
            text_secondary="#9aa7bd", accent="#409cff", accent_text="#04101f",
            accent2="#32d1e0", accent3="#ff6961", surface_alt="#242c3d", surface2="#20283a",
            card_opacity=55, glass_blur=18, bg_image=_liquid_glass_bg_image(dark=True),
        ),
        _ha_flat(_theme(
            "halight", "HA Light",
            bg="#fafafa", card="#ffffff", border="#e0e0e0", text="#212121",
            text_secondary="#727272", accent="#03a9f4", accent_text="#ffffff",
            accent2="#43a047", accent3="#ff9800", surface_alt="#f2f2f2", surface2="#f6f6f6",
        )),
        _ha_flat(_theme(
            "hadark", "HA Dark",
            bg="#111111", card="#1c1c1c", border="#2e2e2e", text="#e1e1e1",
            text_secondary="#9b9b9b", accent="#03a9f4", accent_text="#ffffff",
            accent2="#66bb6a", accent3="#ffa726", surface_alt="#262626", surface2="#222222",
        )),
    ]


def _ha_flat(theme: dict) -> dict:
    """Home Assistant's own card look: no drop shadow, 1px border."""
    theme["effects"]["shadow"] = {**theme["effects"]["shadow"], "enabled": False}
    theme["borderWidth"] = 1
    return theme


def _migrate_theme(theme: dict) -> dict:
    """Normalize a (possibly legacy-shaped) theme dict to the current schema.

    Safe to call repeatedly / on already-current themes (idempotent).
    """
    theme = dict(theme or {})
    colors = dict(theme.get("colors") or {})
    for old_key, new_key in LEGACY_COLOR_KEY_MAP.items():
        if old_key in colors:
            if new_key not in colors:
                colors[new_key] = colors[old_key]
            del colors[old_key]
    theme["colors"] = colors

    effects = theme.get("effects") or {}
    theme["effects"] = {
        "shadow": {**DEFAULT_SHADOW, **(effects.get("shadow") or {})},
        "glow": {**DEFAULT_GLOW, **(effects.get("glow") or {})},
    }
    theme["background"] = {**DEFAULT_BACKGROUND, **(theme.get("background") or {})}
    theme.setdefault("borderWidth", 1)
    theme.setdefault("accentBorderWidth", 2)
    theme.setdefault("cardOpacity", 100)
    theme.setdefault("glassBlur", 0)
    font_family = theme.get("fontFamily")
    font_family = font_family.strip() if isinstance(font_family, str) else ""
    theme["fontFamily"] = font_family if FONT_FAMILY_RE.fullmatch(font_family) else ""
    return theme


async def _load_themes(hass: HomeAssistant) -> list[dict]:
    """Load themes from storage, seeding presets and migrating legacy shapes."""
    store: Store = hass.data[DOMAIN]["theme_store"]
    data = await store.async_load()
    raw_themes = (data or {}).get("themes") or []

    if not raw_themes:
        themes = _seed_themes()
        await store.async_save({"themes": themes})
        return themes

    changed = False
    if (
        len(raw_themes) == 1
        and raw_themes[0].get("id") == "default"
        and raw_themes[0].get("name") == "Default"
    ):
        raw_themes[0]["name"] = "Soft"
        changed = True

    migrated = []
    for t in raw_themes:
        m = _migrate_theme(t)
        if m != t:
            changed = True
        migrated.append(m)

    existing_ids = {t.get("id") for t in migrated}
    for preset in _seed_themes()[1:]:
        if preset["id"] not in existing_ids and len(migrated) < MAX_THEMES:
            migrated.append(preset)
            changed = True

    if changed:
        await store.async_save({"themes": migrated})
    return migrated


def _hex_to_rgba(hex_color: str, alpha: float) -> str:
    """Convert a #rrggbb string + 0-1 alpha into an rgba() CSS string."""
    h = (hex_color or "#000000").lstrip("#")
    if len(h) != 6:
        h = "000000"
    try:
        r, g, b = int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16)
    except ValueError:
        r, g, b = 0, 0, 0
    a = max(0, min(1, alpha if isinstance(alpha, (int, float)) else 1))
    return f"rgba({r}, {g}, {b}, {a})"


def _build_box_shadow(effects: dict) -> str | None:
    """Combine shadow + glow into a single CSS box-shadow value."""
    shadow = (effects or {}).get("shadow") or {}
    glow = (effects or {}).get("glow") or {}
    layers = []
    if shadow.get("enabled", True):
        layers.append(
            f"{shadow.get('offsetX', 0)}px {shadow.get('offsetY', 2)}px "
            f"{shadow.get('blurRadius', 8)}px {shadow.get('spreadRadius', 0)}px "
            f"{_hex_to_rgba(shadow.get('color', '#000000'), shadow.get('opacity', 0.16))}"
        )
    if glow.get("enabled"):
        layers.append(
            f"0 0 {glow.get('blurRadius', 16)}px 0 "
            f"{_hex_to_rgba(glow.get('color', '#ffd21a'), glow.get('opacity', 0.6))}"
        )
    return ", ".join(layers) if layers else None


def _theme_to_ha_vars(theme: dict) -> dict:
    """Map a Theme Builder theme onto Home Assistant's native theme variables."""
    colors = theme.get("colors") or {}
    box_shadow = _build_box_shadow(theme.get("effects") or {})
    accent = colors.get("accent", "#8f5a00")
    accent_text = colors.get("accentText", "#fff8ea")
    ha_vars = {
        "primary-color": accent,
        "text-primary-color": accent_text,
        "primary-background-color": colors.get("bg", "#fbf7e5"),
        "secondary-background-color": colors.get("surfaceAlt", "#efe6cf"),
        "card-background-color": colors.get("card", "#f5f3f0"),
        "primary-text-color": colors.get("text", "#423d34"),
        "secondary-text-color": colors.get("textSecondary", "#96877a"),
        "divider-color": colors.get("border", "#e6ddc4"),
        "accent-color": colors.get("accent2", accent),
        "warning-color": colors.get("accent3", "#b5583c"),
        "app-header-background-color": accent,
        "app-header-text-color": accent_text,
        "ha-card-background": colors.get("card", "#f5f3f0"),
        "ha-card-border-width": f"{theme.get('borderWidth', 1)}px",
    }
    if box_shadow:
        ha_vars["ha-card-box-shadow"] = box_shadow
    return ha_vars


def _register_ha_themes(hass: HomeAssistant, themes: list[dict]) -> None:
    """Best-effort: expose each Theme Builder theme as a selectable HA theme."""
    try:
        frontend_themes = hass.data.get("frontend_themes")
        if frontend_themes is None:
            return
        stale = [name for name in frontend_themes if name.startswith(HA_THEME_PREFIX)]
        current_names = set()
        for theme in themes:
            name = f"{HA_THEME_PREFIX}{theme.get('name') or theme.get('id')}"
            current_names.add(name)
            frontend_themes[name] = _theme_to_ha_vars(theme)
        for name in stale:
            if name not in current_names:
                frontend_themes.pop(name, None)
        hass.bus.async_fire("themes_updated")
    except Exception:  # noqa: BLE001 - defensive against internal HA changes
        _LOGGER.debug(
            "Could not register Family Hub themes as native HA themes", exc_info=True
        )


@websocket_api.websocket_command({vol.Required("type"): "theme_builder/list"})
@websocket_api.async_response
async def _ws_list_themes(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Return every saved theme (seeding/migrating as needed)."""
    themes = await _load_themes(hass)
    _register_ha_themes(hass, themes)
    connection.send_result(msg["id"], {"themes": themes})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "theme_builder/save",
        vol.Required("themes"): list,
    }
)
@websocket_api.async_response
async def _ws_save_themes(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Persist the full theme list (capped at MAX_THEMES), normalizing shape."""
    themes = [_migrate_theme(t) for t in msg["themes"][:MAX_THEMES]]
    store: Store = hass.data[DOMAIN]["theme_store"]
    await store.async_save({"themes": themes})
    _register_ha_themes(hass, themes)
    connection.send_result(msg["id"], {"themes": themes})


# -------------------------------------------------------------------------- Family Calendar Reminders

REMINDER_RE = re.compile(REMINDER_MARKER_PATTERN)
REMINDER_TYPE_RE = re.compile(REMINDER_TYPE_MARKER_PATTERN)
REMINDER_ROLLOVER_RE = re.compile(REMINDER_ROLLOVER_MARKER_PATTERN)
REMINDER_ROLLOVER_DAYS_RE = re.compile(REMINDER_ROLLOVER_DAYS_MARKER_PATTERN)
REMINDER_REPEAT_RE = re.compile(REMINDER_REPEAT_MARKER_PATTERN)


def _is_reminder_type_event(description: str) -> bool:
    """True if this event was created from the Add Event modal's Reminder
    tab (tagged with <!--type:reminder-->), as opposed to an ordinary
    calendar event that happens to carry a "remind me N minutes before"
    marker."""
    return bool(REMINDER_TYPE_RE.search(description or ""))


def _parse_overrides(text: str) -> dict[str, list[str]]:
    """Parse 'calendar.entity = notify.service_one,notify.service_two' lines into a dict."""
    overrides: dict[str, list[str]] = {}
    for raw_line in (text or "").splitlines():
        line = raw_line.strip()
        if not line or "=" not in line:
            continue
        entity, _, targets_raw = line.partition("=")
        entity = entity.strip()
        targets = [t.strip() for t in targets_raw.split(",") if t.strip()]
        if entity and targets:
            overrides[entity] = targets
    return overrides


def _split_notify_target(target: str) -> tuple[str, str] | None:
    """Turn 'notify.mobile_app_x' into ('notify', 'mobile_app_x')."""
    target = (target or "").strip()
    if not target.startswith("notify."):
        return None
    service = target[len("notify."):]
    if not service:
        return None
    return "notify", service


def _overrides_to_text(overrides: dict[str, list[str]]) -> str:
    """The inverse of _parse_overrides - back to 'calendar.entity = notify.a,notify.b' lines."""
    return "\n".join(
        f"{entity} = {','.join(targets)}" for entity, targets in sorted(overrides.items()) if targets
    )


def _calendar_entities_from_people(people: Any) -> set[str]:
    """Every calendar.* entity a people[] list references - each row's own primary `entity` plus any of its `extraEntities`"""
    result: set[str] = set()
    if not isinstance(people, list):
        return result
    for p in people:
        if not isinstance(p, dict):
            continue
        entity = p.get("entity")
        if isinstance(entity, str) and entity.strip():
            result.add(entity.strip())
        extras = p.get("extraEntities")
        if isinstance(extras, list):
            for extra_entity in extras:
                if isinstance(extra_entity, str) and extra_entity.strip():
                    result.add(extra_entity.strip())
    return result


async def _cleanup_removed_calendar_entity(
    hass: HomeAssistant, entry: ConfigEntry, entry_data: dict[str, Any], entity_id: str
) -> None:
    """Household ask: a calendar deleted/removed from Home Assistant should stop being referenced by Family Hub's own notification config"""
    changed_options = False
    new_options = dict(entry.options)
    calendars = list(new_options.get(CONF_CALENDARS, []))
    if entity_id in calendars:
        calendars.remove(entity_id)
        new_options[CONF_CALENDARS] = calendars
        changed_options = True
    overrides = _parse_overrides(new_options.get(CONF_OVERRIDES_TEXT, ""))
    if entity_id in overrides:
        del overrides[entity_id]
        new_options[CONF_OVERRIDES_TEXT] = _overrides_to_text(overrides)
        changed_options = True
    if changed_options:
        hass.config_entries.async_update_entry(entry, options=new_options)

    settings_store: Store | None = entry_data.get("settings_store")
    if settings_store is None:
        return
    settings = await settings_store.async_load()
    if not isinstance(settings, dict):
        return
    profiles = settings.get("userProfiles")
    if not isinstance(profiles, dict):
        return
    settings_changed = False
    for profile in profiles.values():
        if not isinstance(profile, dict):
            continue
        subscribed = profile.get("subscribedCalendars")
        if isinstance(subscribed, list) and entity_id in subscribed:
            profile["subscribedCalendars"] = [e for e in subscribed if e != entity_id]
            settings_changed = True
    if settings_changed:
        await settings_store.async_save(settings)
        await _backup_settings(hass, settings)


async def _handle_renamed_calendar_entity(
    hass: HomeAssistant, entry: ConfigEntry, entry_data: dict[str, Any], old_entity_id: str, new_entity_id: str
) -> None:
    """Household gap: _cleanup_removed_calendar_entity only ever heard
    about a calendar.* entity being deleted (action=="remove"). Home
    Assistant lets you rename an entity_id from Settings > Devices &
    Services without deleting it, which fires the SAME entity_registry_
    updated bus event but with action=="update" and an old_entity_id
    field instead - a case nothing was listening for, so every place
    that stored the old entity_id (CONF_CALENDARS, CONF_OVERRIDES_TEXT,
    every profile's subscribedCalendars, AND people/extraEntities) kept
    pointing at an id that no longer resolves to anything, silently
    breaking both notifications and the dashboard column for that
    calendar until someone noticed and re-added it by hand under its
    new name. This is that listener's other half: same four places,
    but SWAP old_entity_id -> new_entity_id in each rather than just
    deleting old_entity_id, since the calendar is still wanted, it just
    has a new address.

    people/extraEntities is deliberately included here (unlike the
    removal cleanup, which explicitly leaves it alone) - a rename isn't
    a household decision to stop showing that calendar, so the dashboard
    column should keep working across the rename exactly like every
    other config, not be the one thing left broken.
    """
    changed_options = False
    new_options = dict(entry.options)
    calendars = list(new_options.get(CONF_CALENDARS, []))
    if old_entity_id in calendars:
        if new_entity_id in calendars:
            calendars = [e for e in calendars if e != old_entity_id]
        else:
            calendars = [new_entity_id if e == old_entity_id else e for e in calendars]
        new_options[CONF_CALENDARS] = calendars
        changed_options = True
    overrides = _parse_overrides(new_options.get(CONF_OVERRIDES_TEXT, ""))
    if old_entity_id in overrides:
        old_targets = overrides.pop(old_entity_id)
        existing_targets = overrides.get(new_entity_id, [])
        merged_targets = list(existing_targets)
        for target in old_targets:
            if target not in merged_targets:
                merged_targets.append(target)
        overrides[new_entity_id] = merged_targets
        new_options[CONF_OVERRIDES_TEXT] = _overrides_to_text(overrides)
        changed_options = True
    if changed_options:
        hass.config_entries.async_update_entry(entry, options=new_options)

    settings_store: Store | None = entry_data.get("settings_store")
    if settings_store is None:
        return
    settings = await settings_store.async_load()
    if not isinstance(settings, dict):
        return
    settings_changed = False

    profiles = settings.get("userProfiles")
    if isinstance(profiles, dict):
        for profile in profiles.values():
            if not isinstance(profile, dict):
                continue
            subscribed = profile.get("subscribedCalendars")
            if isinstance(subscribed, list) and old_entity_id in subscribed:
                if new_entity_id in subscribed:
                    profile["subscribedCalendars"] = [e for e in subscribed if e != old_entity_id]
                else:
                    profile["subscribedCalendars"] = [
                        new_entity_id if e == old_entity_id else e for e in subscribed
                    ]
                settings_changed = True
            # primaryCalendar/extraCalendars are also calendar.* entity ids now (see _defaultUserProfile's own comment on extraCalendars
            if profile.get("primaryCalendar") == old_entity_id:
                profile["primaryCalendar"] = new_entity_id
                settings_changed = True
            extra_calendars = profile.get("extraCalendars")
            if isinstance(extra_calendars, list) and old_entity_id in extra_calendars:
                if new_entity_id in extra_calendars:
                    profile["extraCalendars"] = [e for e in extra_calendars if e != old_entity_id]
                else:
                    profile["extraCalendars"] = [
                        new_entity_id if e == old_entity_id else e for e in extra_calendars
                    ]
                settings_changed = True

    people = settings.get("people")
    if isinstance(people, list):
        for person in people:
            if not isinstance(person, dict):
                continue
            if person.get("entity") == old_entity_id:
                person["entity"] = new_entity_id
                settings_changed = True
            extras = person.get("extraEntities")
            if isinstance(extras, list) and old_entity_id in extras:
                if new_entity_id in extras:
                    person["extraEntities"] = [e for e in extras if e != old_entity_id]
                else:
                    person["extraEntities"] = [
                        new_entity_id if e == old_entity_id else e for e in extras
                    ]
                settings_changed = True

    if settings_changed:
        await settings_store.async_save(settings)
        await _backup_settings(hass, settings)


# -- Per-user notification profiles ----------------------------------------- See the big comment above SETTINGS_KEY_USER_PROFILES in


def _default_user_profile() -> dict[str, Any]:
    """A brand new user - nothing subscribed, nothing enabled - so adding someone to Home Assistant never silently opts them into notifications they never asked for."""
    return {
        "notifyTargets": [],
        "subscribedCalendars": [],
        "remindersEnabled": False,
        "digestEnabled": False,
        "digestSections": dict(DEFAULT_DIGEST_SECTIONS),
        "notifyRewardClaimed": False,
        "notifyChoreApproved": False,
        # alarm-style (Android alarm-stream/iOS critical) instead of the plain push whenever one of THIS person's own timers goes off
        "notifyTimerAlarm": False,
        # see SETTINGS_KEY_USER_PROFILES's own comment in const.py for the full picture of why these three exist alongside the older
        "remindersEntity": "",
        "additionalRemindersEntities": [],
        "wishlistEntity": "",
        "badges": [],
    }


def _get_user_profiles(settings: dict[str, Any] | None) -> dict[str, dict[str, Any]]:
    """Defensively pull settings['userProfiles'] out of the (schema-free, card-owned) Settings blob."""
    if not isinstance(settings, dict):
        return {}
    raw = settings.get(SETTINGS_KEY_USER_PROFILES)
    if not isinstance(raw, dict):
        return {}
    profiles: dict[str, dict[str, Any]] = {}
    for user_id, profile in raw.items():
        if not isinstance(profile, dict):
            continue
        targets = profile.get("notifyTargets")
        calendars = profile.get("subscribedCalendars")
        sections = profile.get("digestSections")
        primary_calendar = profile.get("primaryCalendar")
        reminder_subs = profile.get("remindersSubscriptions")
        reminders_entity = profile.get("remindersEntity")
        additional_reminders_raw = profile.get("additionalRemindersEntities")
        wishlist_entity = profile.get("wishlistEntity")
        badges_raw = profile.get("badges")
        profiles[str(user_id)] = {
            "notifyTargets": [str(t).strip() for t in targets if str(t).strip()] if isinstance(targets, list) else [],
            "subscribedCalendars": [str(c).strip() for c in calendars if str(c).strip()] if isinstance(calendars, list) else [],
            # a kiosk account (shared tablet login) never gets reminders
            "remindersEnabled": bool(profile.get("remindersEnabled")) and not profile.get("isKioskAccount"),
            "digestEnabled": bool(profile.get("digestEnabled")),
            "digestSections": {
                key: bool(sections.get(key, default)) if isinstance(sections, dict) else default
                for key, default in DEFAULT_DIGEST_SECTIONS.items()
            },
            "notifyRewardClaimed": bool(profile.get("notifyRewardClaimed")),
            "notifyChoreApproved": bool(profile.get("notifyChoreApproved")),
            # Purely cosmetic on the backend (never read by any notify logic here) but carried through so _get_settings_and_profiles callers that need it
            "primaryCalendar": str(primary_calendar).strip() if isinstance(primary_calendar, str) else "",
            # who this person has opted to see/be alerted about among OTHER people's individual reminders lists
            "remindersSubscriptions": {
                str(person_entity).strip(): level
                for person_entity, level in reminder_subs.items()
                if isinstance(reminder_subs, dict) and str(person_entity).strip() and level in REMINDER_SUBSCRIPTION_LEVELS
            } if isinstance(reminder_subs, dict) else {},
            # see SETTINGS_KEY_USER_PROFILES's own comment in const.py.
            "remindersEntity": (reminders_entity.strip() if isinstance(reminders_entity, str) else ""),
            # see _default_user_profile's own comment - extra lists alongside the primary just above.
            "additionalRemindersEntities": _normalize_additional_reminders_entities(
                additional_reminders_raw, reminders_entity.strip() if isinstance(reminders_entity, str) else ""
            ),
            "wishlistEntity": wishlist_entity.strip() if isinstance(wishlist_entity, str) else "",
            "badges": _normalize_badges(badges_raw),
        }
    # 2026.11.2: someone without a Home Assistant login has no phone of their own - their notifications go to the
    # account that added them (an admin), unless they've been given phones of their own
    notify_from = str(settings.get(people_mod.NOTIFY_FROM_KEY) or "")
    admin_targets = (profiles.get(notify_from) or {}).get("notifyTargets") or []
    for _lp in people_mod.normalize(settings.get(people_mod.SETTINGS_KEY)):
        prof = profiles.get(_lp["id"])
        if prof is not None and not prof.get("notifyTargets") and admin_targets:
            prof["notifyTargets"] = list(admin_targets)
            prof["notifyVia"] = notify_from
    return profiles


def _normalize_additional_reminders_entities(raw: Any, primary_entity: str) -> list[str]:
    """Shared defensive normalization for a profile's additionalRemindersEntities - see _default_user_profile's own comment for what this field is."""
    if not isinstance(raw, list):
        return []
    result: list[str] = []
    seen: set[str] = set()
    for entity in raw:
        if not isinstance(entity, str):
            continue
        entity = entity.strip()
        if not entity or entity == primary_entity or entity in seen:
            continue
        seen.add(entity)
        result.append(entity)
    return result


def _normalize_badges(raw: Any) -> list[dict[str, Any]]:
    """Defensively normalize a raw `badges` list (from either a settings.people[] row or a userProfiles[uid] entry - same {text, match, hideMatch"""
    if not isinstance(raw, list):
        return []
    return [
        {
            "text": str(b.get("text", "")).strip(),
            "match": str(b.get("match", "")).strip(),
            "hideMatch": str(b.get("hideMatch", "")).strip(),
            "digestHide": bool(b.get("digestHide")),
        }
        for b in raw
        if isinstance(b, dict)
    ]


def _effective_badges_by_entity(settings: dict[str, Any] | None) -> dict[str, list[dict[str, Any]]]:
    """{calendar entity: effective badges list}, mirroring the card's own _primaryCalendarBadgesByEntity: each calendar's own settings.people[] row badges"""
    if not isinstance(settings, dict):
        return {}
    result: dict[str, list[dict[str, Any]]] = {}
    raw_people = settings.get("people")
    if isinstance(raw_people, list):
        for p in raw_people:
            if not isinstance(p, dict):
                continue
            entity = p.get("entity")
            if isinstance(entity, str) and entity.strip():
                result[entity.strip()] = _normalize_badges(p.get("badges"))
    raw_profiles = settings.get(SETTINGS_KEY_USER_PROFILES)
    if isinstance(raw_profiles, dict):
        for profile in raw_profiles.values():
            if not isinstance(profile, dict):
                continue
            entity = profile.get("primaryCalendar")
            if not isinstance(entity, str) or not entity.strip():
                continue
            normalized = _normalize_badges(profile.get("badges"))
            if normalized:
                result[entity.strip()] = normalized
    return result


async def _user_display_names(hass: HomeAssistant) -> dict[str, str]:
    """{user_id: name} for every real (non-system-generated) Home Assistant user - used to give a profile-only individual reminders list (v1.131.0+"""
    try:
        users = await people_mod.async_get_users(hass)
    except Exception:  # noqa: BLE001 - never block a poll tick over a display name
        return {}
    return {u.id: (u.name or u.id) for u in users if not getattr(u, "system_generated", False)}


def _resolve_profile_reminders_entity(profile: dict[str, Any] | None, people: list[dict[str, str]]) -> str:
    """The one place "this profile's own individual Reminders list" gets
    resolved, for every backend call site that needs it (reminders polling,
    Daily Digest) - see SETTINGS_KEY_USER_PROFILES's own comment in const.py
    for why there are two possible sources. Prefers the profile's own
    remindersEntity (v1.131.0+, set/created directly from the Users tab);
    falls back to the legacy settings.people[i].remindersEntity belonging to
    whichever people[] row this profile's primaryCalendar points at, so a
    household that set things up the old way before this version keeps
    working unchanged. Returns "" (never None) when neither source has one -
    "this person has no individual reminders list," same as always."""
    if not isinstance(profile, dict):
        return ""
    own = profile.get("remindersEntity")
    if isinstance(own, str) and own.strip():
        return own.strip()
    primary_calendar = profile.get("primaryCalendar")
    if not isinstance(primary_calendar, str) or not primary_calendar.strip():
        return ""
    for person in people:
        if person.get("entity") == primary_calendar and person.get("remindersEntity"):
            return person["remindersEntity"]
    return ""


def _resolve_profile_additional_reminders_entities(profile: dict[str, Any] | None) -> list[str]:
    """Sibling of _resolve_profile_reminders_entity just above, for
    "multi reminder list" - a profile's EXTRA individual Reminders lists
    alongside its primary. Unlike the primary, these have no legacy
    settings.people[]-based fallback (they're a brand new field - see
    _default_user_profile's own comment), so this is just a defensive
    read of profile['additionalRemindersEntities'], already normalized by
    _get_user_profiles for any profile that came from there. Returns []
    (never None) for a profile with none, same "no individual lists"
    default as the primary resolver above."""
    if not isinstance(profile, dict):
        return []
    additional = profile.get("additionalRemindersEntities")
    if not isinstance(additional, list):
        return []
    return [e.strip() for e in additional if isinstance(e, str) and e.strip()]


def _get_people(settings: dict[str, Any] | None) -> list[dict[str, str]]:
    """Defensively pull settings["people"] out of the (schema-free, card-
    owned) Settings blob, keeping only the two fields the backend itself
    ever needs: each person's own calendar entity (their identity for
    primaryCalendar/remindersSubscriptions matching) and their optional
    individual reminders to-do list. Mirrors _get_user_profiles' own
    defensiveness - a malformed people list just means "nobody's individual
    reminders get polled," never a crash."""
    if not isinstance(settings, dict):
        return []
    raw = settings.get("people")
    if not isinstance(raw, list):
        return []
    people: list[dict[str, str]] = []
    for p in raw:
        if not isinstance(p, dict):
            continue
        entity = p.get("entity")
        if not isinstance(entity, str) or not entity.strip():
            continue
        name = p.get("name")
        reminders_entity = p.get("remindersEntity")
        people.append(
            {
                "entity": entity.strip(),
                "name": str(name).strip() if isinstance(name, str) and name.strip() else entity.strip(),
                "remindersEntity": reminders_entity.strip() if isinstance(reminders_entity, str) else "",
            }
        )
    return people


def _get_member_user_ids(settings: dict[str, Any] | None) -> set[str]:
    """Defensively pull settings['memberUserIds'] out of the Settings blob as a set of ids, mirroring _get_user_profiles' own defensiveness"""
    if not isinstance(settings, dict):
        return set()
    raw = settings.get(SETTINGS_KEY_MEMBER_USER_IDS)
    if not isinstance(raw, list):
        return set()
    return {str(uid) for uid in raw if str(uid).strip()}


async def _maybe_seed_settings_from_setup_wizard(
    hass: HomeAssistant, entry: ConfigEntry, settings_store: Store
) -> None:
    """One-time seed of memberUserIds/userProfiles/routinesEnabled/ goalsShowInChores/goalsShowInRewards straight from the first-time setup wizard's own"""
    settings = await settings_store.async_load() or {}
    if SETTINGS_KEY_MEMBER_USER_IDS in settings:
        return
    member_ids = entry.options.get(CONF_INITIAL_MEMBER_USER_IDS)
    if member_ids is None:
        return

    settings[SETTINGS_KEY_MEMBER_USER_IDS] = sorted(set(member_ids))

    initial_profiles = entry.options.get(CONF_INITIAL_USER_PROFILES) or {}
    if initial_profiles:
        profiles = dict(settings.get(SETTINGS_KEY_USER_PROFILES) or {})
        for user_id, partial in initial_profiles.items():
            if not isinstance(partial, dict):
                continue
            profiles[user_id] = {**_default_user_profile(), **partial}
        settings[SETTINGS_KEY_USER_PROFILES] = profiles

    if CONF_INITIAL_ROUTINES_ENABLED in entry.options:
        settings[SETTINGS_KEY_ROUTINES_ENABLED] = bool(entry.options[CONF_INITIAL_ROUTINES_ENABLED])
    if CONF_INITIAL_GOALS_IN_CHORES in entry.options:
        settings[SETTINGS_KEY_GOALS_IN_CHORES] = bool(entry.options[CONF_INITIAL_GOALS_IN_CHORES])
    if CONF_INITIAL_GOALS_IN_REWARDS in entry.options:
        settings[SETTINGS_KEY_GOALS_IN_REWARDS] = bool(entry.options[CONF_INITIAL_GOALS_IN_REWARDS])

    await settings_store.async_save(settings)
    await _backup_settings(hass, settings)


_SEED_CALENDAR_PALETTE = ["#a9c6c2", "#dba99c", "#d9bf7e", "#a8bd93", "#b9a7c9", "#cf8f6c", "#a89a83"]


def _normalize_hex_color(value: Any) -> str:
    """'#RGB'/'#RRGGBB' (any case) -> '#rrggbb', anything else -> ''."""
    if not isinstance(value, str):
        return ""
    v = value.strip().lower()
    if len(v) == 4 and v.startswith("#") and all(c in "0123456789abcdef" for c in v[1:]):
        v = "#" + "".join(c * 2 for c in v[1:])
    if len(v) == 7 and v.startswith("#") and all(c in "0123456789abcdef" for c in v[1:]):
        return v
    return ""


def _calendar_entity_colors(hass: HomeAssistant) -> dict[str, str]:
    """v1.168.75: each calendar entity's own color from Home Assistant
    (Home Assistant 2026.2+ keeps one per calendar in the entity registry
    options; the Google Calendar integration fills it in from Google)."""
    colors: dict[str, str] = {}
    try:
        registry = er.async_get(hass)
        entries = list(getattr(registry, "entities", {}).values())
    except Exception:  # noqa: BLE001
        return colors
    for entry in entries:
        entity_id = getattr(entry, "entity_id", "") or ""
        if not entity_id.startswith("calendar."):
            continue
        options = getattr(entry, "options", None) or {}
        color = _normalize_hex_color(((options.get("calendar") or {}) if isinstance(options, dict) else {}).get("color"))
        if color:
            colors[entity_id] = color
    return colors


async def _maybe_seed_calendar_rows_from_setup_wizard(
    hass: HomeAssistant, entry: ConfigEntry, settings_store: Store
) -> None:
    """One-time seed of Settings > Calendars rows (settings["people"]) from
    the setup wizard's Calendars step (CONF_INITIAL_CALENDARS - the picked
    calendars that aren't a member's own calendar; see config_flow.py's
    async_step_calendars).

    v1.168.60 (calendar UX review): before this, nothing the wizard asked
    about calendars ever reached the calendar card, so every fresh install
    opened on "No Calendar Configured".

    Only ever seeds a household whose settings have NO "people" key at all.
    The card's own Settings save always writes that key (even as []), so
    its absence reliably means "nobody has configured calendars yet" - this
    can never overwrite, re-add or duplicate anything a household set up
    (or deliberately removed) themselves. Each row is named from Home
    Assistant's own name for the calendar, in the same row shape the card
    writes.
    """
    entities = entry.options.get(CONF_INITIAL_CALENDARS)
    if not entities:
        return
    settings = await settings_store.async_load() or {}
    if "people" in settings:
        return
    profiles = settings.get(SETTINGS_KEY_USER_PROFILES) or {}
    member_calendars = {
        p.get("primaryCalendar") for p in profiles.values() if isinstance(p, dict) and p.get("primaryCalendar")
    }
    rows: list[dict[str, Any]] = []
    ha_colors = _calendar_entity_colors(hass)
    for entity in entities:
        if not isinstance(entity, str) or not entity.startswith("calendar.") or entity in member_calendars:
            continue
        if any(r["entity"] == entity for r in rows):
            continue
        state = hass.states.get(entity) if hasattr(hass, "states") else None
        friendly = ""
        if state is not None:
            friendly = str((getattr(state, "attributes", None) or {}).get("friendly_name") or "")
        name = (friendly or entity.split(".", 1)[1].replace("_", " ").title()).strip()
        if len(name) > 20:
            cut = name[:20]
            name = (cut[: cut.rfind(" ")] if cut.rfind(" ") > 8 else cut).strip()
        rows.append(
            {
                "entity": entity,
                "name": name,
                # v1.168.75: the calendar's own color (from Google) when it has one
                "color": ha_colors.get(entity) or _SEED_CALENDAR_PALETTE[len(rows) % len(_SEED_CALENDAR_PALETTE)],
                "colorLockedToProfile": True,
                "countdown": False,
                "badges": [],
                "remindersEntity": "",
            }
        )
    if not rows:
        return
    settings["people"] = rows
    await settings_store.async_save(settings)
    await _backup_settings(hass, settings)


async def _maybe_migrate_member_user_ids(
    hass: HomeAssistant, settings_store: Store, permissions: dict[str, Any]
) -> None:
    """One-time backfill of settings['memberUserIds'] (see its docstring in const.py) for a household that's used Family Hub before this version - without this"""
    settings = await settings_store.async_load() or {}
    if SETTINGS_KEY_MEMBER_USER_IDS in settings:
        return

    profiles = settings.get(SETTINGS_KEY_USER_PROFILES)
    profile_ids = set(profiles.keys()) if isinstance(profiles, dict) else set()
    permission_ids = set(permissions.keys()) if isinstance(permissions, dict) else set()
    settings[SETTINGS_KEY_MEMBER_USER_IDS] = sorted(profile_ids | permission_ids)
    await settings_store.async_save(settings)
    await _backup_settings(hass, settings)


async def _maybe_migrate_wishlist_claims_permission_default(
    hass: HomeAssistant,
    settings_store: Store,
    permissions_store: Store,
    permissions: dict[str, Any],
) -> None:
    """One-time grandfathering of PERMISSION_SEE_WISHLIST_CLAIMS (see its docstring in const.py) for every household member who already existed at upgrade time."""
    settings = await settings_store.async_load() or {}
    if settings.get(SETTINGS_KEY_WISHLIST_CLAIMS_PERMISSION_MIGRATED):
        return

    member_ids = settings.get(SETTINGS_KEY_MEMBER_USER_IDS)
    member_ids = member_ids if isinstance(member_ids, list) else []

    changed = False
    for user_id in member_ids:
        entry = permissions.get(user_id)
        if not isinstance(entry, dict):
            entry = {}
            permissions[user_id] = entry
        if entry.get(PERMISSION_SEE_WISHLIST_CLAIMS) is not True:
            entry[PERMISSION_SEE_WISHLIST_CLAIMS] = True
            changed = True

    if changed:
        await permissions_store.async_save(permissions)
        await chores_store.backup_permissions(hass, permissions)

    settings[SETTINGS_KEY_WISHLIST_CLAIMS_PERMISSION_MIGRATED] = True
    await settings_store.async_save(settings)
    await _backup_settings(hass, settings)


async def _refresh_presence(hass: HomeAssistant, entry_data: dict[str, Any], sweep: bool = True) -> None:
    """Re-read the badge calendars (at most every 15 minutes unless Settings changed) and tell the chore engine who's away.
    With sweep, also move today's chores off anyone who turned out to be away (the poll does that itself)."""
    presence = entry_data.get("presence")
    if not isinstance(presence, presence_mod.Presence):
        return
    chore_engine.set_away_checker(presence.is_away)
    if not presence.stale():
        return
    store = entry_data.get("settings_store")
    try:
        settings = (await store.async_load() or {}) if store is not None else {}
        changed = await presence.refresh(hass, settings)
    except Exception as err:  # noqa: BLE001 - who's-home must never break the poll
        _LOGGER.debug("Family Hub: who's-home refresh failed: %s", err)
        return
    if changed:
        hass.bus.async_fire(f"{DOMAIN}_presence_updated", presence.as_dict())
    if changed and sweep and entry_data.get("chores") is not None:
        moved = chore_engine.sweep_away(entry_data["chores"], hass)
        if moved and entry_data.get("chores_store") is not None:
            await entry_data["chores_store"].async_save(entry_data["chores"])


async def _refresh_days_off(hass: HomeAssistant, entry_data: dict[str, Any], force: bool = False) -> None:
    """Re-read the calendars that have no school / no work holidays (at most every 15 minutes unless forced)."""
    days = entry_data.get("days_off")
    if not isinstance(days, days_off_mod.DaysOff):
        return
    companion.set_days_off_checker(days.is_off)
    if not force and not days.stale():
        return
    store = entry_data.get("settings_store")
    try:
        settings = (await store.async_load() or {}) if store is not None else {}
        changed = await days.refresh(hass, settings)
    except Exception as err:  # noqa: BLE001 - days off must never break the poll
        _LOGGER.debug("Family Hub: days off refresh failed: %s", err)
        return
    if changed:
        hass.bus.async_fire(f"{DOMAIN}_days_off_updated", days.as_dict())
        companion.settings_changed(hass)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/days_off/set",
        vol.Required("calendar"): str,
        vol.Required("name"): str,
        vol.Optional("off"): vol.Any(None, "", "school", "work", "both"),
    }
)
@websocket_api.async_response
async def _ws_set_day_off(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Mark a holiday (by name, on its calendar) as no school, no work or both, every year - or a regular day again."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not chores_ws_api._has_permission(entry_data, connection, PERMISSION_EDIT_EVENT):
        connection.send_error(msg["id"], "forbidden", "You don't have permission to change calendar events.")
        return
    cal = msg["calendar"].strip()
    if not cal.startswith("calendar.") or not days_off_mod.norm_name(msg["name"]):
        connection.send_error(msg["id"], "invalid_format", "That isn't a holiday on a calendar.")
        return
    store: Store = entry_data["settings_store"]
    settings = dict(await store.async_load() or {})
    rules = days_off_mod.set_rule(settings.get(days_off_mod.SETTINGS_KEY) or [], cal, msg["name"], msg.get("off") or None)
    settings[days_off_mod.SETTINGS_KEY] = rules
    await store.async_save(settings)
    await _refresh_days_off(hass, entry_data, force=True)
    connection.send_result(msg["id"], {"days_off": rules})


@websocket_api.websocket_command(
    {vol.Required("type"): "family_hub/days_off/set_breaks", vol.Required("breaks"): list}
)
@websocket_api.async_response
async def _ws_set_family_breaks(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """The family's own holidays and breaks (spring break, a work holiday, a vacation), replaced as a whole."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not chores_ws_api._has_permission(entry_data, connection, PERMISSION_EDIT_EVENT):
        connection.send_error(msg["id"], "forbidden", "You don't have permission to change calendar events.")
        return
    store: Store = entry_data["settings_store"]
    settings = dict(await store.async_load() or {})
    breaks = days_off_mod.normalize_breaks(msg["breaks"])
    settings[days_off_mod.BREAKS_KEY] = breaks
    await store.async_save(settings)
    await _refresh_days_off(hass, entry_data, force=True)
    connection.send_result(msg["id"], {"breaks": breaks})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/days_off/get"})
@websocket_api.async_response
async def _ws_get_days_off(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    entry_data = _get_family_hub_entry_data(hass)
    days = entry_data.get("days_off") if entry_data else None
    if not isinstance(days, days_off_mod.DaysOff):
        connection.send_result(msg["id"], {"days": {}, "rules": []})
        return
    await _refresh_days_off(hass, entry_data)
    connection.send_result(msg["id"], days.as_dict())


@websocket_api.websocket_command({vol.Required("type"): "family_hub/presence/get"})
@websocket_api.async_response
async def _ws_get_presence(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Who's away which days (from badges marked "home" or "away") - the Chores card greys out people who are away."""
    entry_data = _get_family_hub_entry_data(hass)
    presence = entry_data.get("presence") if entry_data else None
    if not isinstance(presence, presence_mod.Presence):
        connection.send_result(msg["id"], {"away": {}, "from": None, "to": None, "has_rules": False})
        return
    await _refresh_presence(hass, entry_data)
    connection.send_result(msg["id"], presence.as_dict())


async def _get_settings_and_profiles(hass: HomeAssistant, entry_data: dict[str, Any]) -> tuple[dict[str, Any], dict[str, dict[str, Any]]]:
    """Load the Settings store once and return (settings, profiles) together - every notify-resolution call site needs both"""
    store: Store | None = entry_data.get("settings_store")
    if store is None:
        return {}, {}
    settings = await store.async_load() or {}
    return settings, _get_user_profiles(settings)


def _settings_backup_path(hass: HomeAssistant) -> str:
    """Where the durable Settings backup file lives - see
    SETTINGS_BACKUP_DIR_NAME/SETTINGS_BACKUP_FILENAME in const.py for why."""
    return hass.config.path(SETTINGS_BACKUP_DIR_NAME, SETTINGS_BACKUP_FILENAME)


def _write_settings_backup_file(path: str, settings: dict[str, Any]) -> None:
    """Blocking file write - always call via hass.async_add_executor_job."""
    directory = os.path.dirname(path)
    os.makedirs(directory, exist_ok=True)
    tmp_path = path + ".tmp"
    with open(tmp_path, "w", encoding="utf-8") as f:
        json.dump(settings, f)
    os.replace(tmp_path, path)


def _read_settings_backup_file(path: str) -> dict[str, Any] | None:
    """Blocking file read - always call via hass.async_add_executor_job.

    Never raises: a missing file, or one that somehow isn't valid JSON,
    just means "nothing usable to restore" rather than crashing setup.
    """
    if not os.path.isfile(path):
        return None
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
    except (OSError, ValueError):
        return None
    return data if isinstance(data, dict) else None


async def _backup_settings(hass: HomeAssistant, settings: dict[str, Any]) -> None:
    """Best-effort durable copy of the full Settings blob (people, calendars, badges, screen saver settings, notification profiles"""
    if not settings:
        return
    try:
        await hass.async_add_executor_job(_write_settings_backup_file, _settings_backup_path(hass), settings)
    except Exception as err:  # noqa: BLE001 - a backup failure is not fatal
        _LOGGER.warning("Family Hub: could not write settings backup file: %s", err)


DEFAULT_GLOBAL_THEME_ID = "slate"
PREVIOUS_DEFAULT_GLOBAL_THEME_ID = "liquidglass"


async def _pin_default_global_theme(hass: HomeAssistant, settings_store: Store) -> None:
    settings = await settings_store.async_load()
    if isinstance(settings, dict) and "globalThemeId" in settings:
        return
    is_new_install = not settings
    settings = dict(settings) if isinstance(settings, dict) else {}
    settings["globalThemeId"] = DEFAULT_GLOBAL_THEME_ID if is_new_install else PREVIOUS_DEFAULT_GLOBAL_THEME_ID
    await settings_store.async_save(settings)
    await _backup_settings(hass, settings)


async def _maybe_restore_settings_backup(hass: HomeAssistant, settings_store: Store) -> None:
    """If this entry's Settings Store loads completely empty - the signature of a brand-new entry_id that's never been written to"""
    existing = await settings_store.async_load()
    if existing:
        return
    try:
        backup = await hass.async_add_executor_job(_read_settings_backup_file, _settings_backup_path(hass))
    except Exception as err:  # noqa: BLE001 - never block setup over this
        _LOGGER.warning("Family Hub: could not read settings backup file: %s", err)
        return
    if not backup:
        return
    await settings_store.async_save(backup)
    _LOGGER.info(
        "Family Hub: this install's settings store was empty, so notification "
        "profiles and other card settings were restored from the backup at %s "
        "(most likely because the Family Hub integration entry was removed and "
        "re-added at some point).",
        _settings_backup_path(hass),
    )


async def _capture_settings_history_snapshot(hass: HomeAssistant, entry_data: dict[str, Any]) -> dict[str, Any]:
    """Builds one Settings-history snapshot from this entry's current live data - the Settings Store, the Permissions Store, and the Device Settings Store"""
    settings_store: Store | None = entry_data.get("settings_store")
    permissions_store: Store | None = entry_data.get("permissions_store")
    device_settings_store: Store | None = entry_data.get("device_settings_store")
    settings = (await settings_store.async_load() if settings_store is not None else None) or {}
    permissions = (await permissions_store.async_load() if permissions_store is not None else None) or {}
    device_settings = (
        await chores_store.async_load_device_settings(device_settings_store)
        if device_settings_store is not None
        else chores_store.default_device_settings()
    )
    return {
        "timestamp": dt_util.utcnow().isoformat(),
        "settings": settings,
        "permissions": permissions,
        "device_settings": device_settings,
    }


def _settings_history_snapshot_unchanged(previous: dict[str, Any] | None, candidate: dict[str, Any]) -> bool:
    """True when `candidate` would be a pointless duplicate of the most recent snapshot already on file - same settings, same permissions, AND same device settings."""
    if previous is None:
        return False
    return (
        previous.get("settings") == candidate.get("settings")
        and previous.get("permissions") == candidate.get("permissions")
        and previous.get("device_settings") == candidate.get("device_settings")
    )


async def _maybe_snapshot_settings_history(hass: HomeAssistant, entry_data: dict[str, Any]) -> None:
    """On-the-hour capture (see async_setup_entry's own async_track_time_change(hass, _snapshot_settings_history, minute=0, second=0) call"""
    history_store: Store | None = entry_data.get("settings_history_store")
    if history_store is None:
        return
    history = await chores_store.async_load_settings_history(history_store)
    snapshots = history.get("snapshots") or []
    candidate = await _capture_settings_history_snapshot(hass, entry_data)
    if _settings_history_snapshot_unchanged(snapshots[0] if snapshots else None, candidate):
        return
    snapshots.insert(0, candidate)
    del snapshots[SETTINGS_HISTORY_MAX_SNAPSHOTS:]
    history["snapshots"] = snapshots
    await history_store.async_save(history)


async def _manual_backup_settings_history(hass: HomeAssistant, entry_data: dict[str, Any]) -> dict[str, Any]:
    """Manual counterpart to _maybe_snapshot_settings_history's hourly
    automatic capture - powers the Settings panel's "Back up now" button
    (see _ws_backup_settings_now). Always saves a new snapshot, even if
    nothing's changed since the last one: unlike the hourly timer's own
    dedup (_settings_history_snapshot_unchanged), a household that
    explicitly presses "Back up now" - most likely right before making a
    risky change - wants a guaranteed restore point at this exact moment,
    not to be silently told "nothing changed, skipped." Still respects
    SETTINGS_HISTORY_MAX_SNAPSHOTS (a manual backup can push out the
    oldest automatic one), and raises if this entry has no settings-
    history store yet (an older, not-yet-updated entry_data shape) so the
    websocket command can report a clear error rather than pretending it
    worked."""
    history_store: Store | None = entry_data.get("settings_history_store")
    if history_store is None:
        raise RuntimeError("Settings history isn't available on this install yet")
    history = await chores_store.async_load_settings_history(history_store)
    snapshots = history.get("snapshots") or []
    candidate = await _capture_settings_history_snapshot(hass, entry_data)
    snapshots.insert(0, candidate)
    del snapshots[SETTINGS_HISTORY_MAX_SNAPSHOTS:]
    history["snapshots"] = snapshots
    await history_store.async_save(history)
    return candidate


_DEVICE_ID_RE = re.compile(r"^dev-[a-z0-9]{6,40}$")


class FamilyHubDeviceIdView(HomeAssistantView):
    """2026.12.3 (#56): a browser's Family Hub device id, kept in a cookie Home Assistant itself sets.

    Safari, and the iPhone/iPad/Mac apps built on it, wipe what a page saves for itself (local storage, and cookies made
    by the page's own script) after about a week without a visit - so a screen came back as a new device with a new set
    of settings entities. A cookie sent by the server isn't wiped that way. The card asks here first: an id in the cookie
    wins (unless prefer=1, when Home Assistant has just matched this browser to a device it already knew by its login);
    otherwise the id the card already has (?id=) is kept in the cookie, or a new one is made. The id is anonymous
    and says nothing about who is signed in, so this needs no sign-in (the card can ask before it has a connection)."""

    url = "/api/family_hub/device_id"
    name = "api:family_hub:device_id"
    requires_auth = False

    async def get(self, request: "web.Request") -> "web.Response":
        cookie = request.cookies.get("fh_device_id") or ""
        asked = request.query.get("id") or ""
        prefer = request.query.get("prefer") == "1"
        if _DEVICE_ID_RE.match(cookie) and not (prefer and _DEVICE_ID_RE.match(asked)):
            device_id = cookie
        elif _DEVICE_ID_RE.match(asked):
            device_id = asked
        else:
            device_id = "dev-" + secrets.token_hex(6)
        resp = web.json_response({"device_id": device_id})
        resp.set_cookie(
            "fh_device_id", device_id, max_age=10 * 365 * 24 * 3600, path="/api/family_hub/",
            httponly=True, samesite="Lax", secure=request.secure,
        )
        resp.headers["Cache-Control"] = "no-store"
        return resp


class FamilyHubSettingsHistoryExportView(HomeAssistantView):
    """Serves one Settings-history snapshot as a downloadable .json file - the real browser-download counterpart to config_flow.py's _write_backup_export_file"""

    url = "/api/family_hub/settings_history_export/{entry_id}/{index}"
    name = "api:family_hub:settings_history_export"
    requires_auth = True

    async def get(self, request: "web.Request", entry_id: str, index: str) -> "web.Response":
        hass: HomeAssistant = request.app["hass"]
        hass_user = request.get("hass_user")
        if hass_user is None or not hass_user.is_admin:
            return web.Response(status=403)
        entry_data = hass.data.get(DOMAIN, {}).get("entries", {}).get(entry_id)
        if entry_data is None:
            return web.Response(status=404)
        history_store: Store | None = entry_data.get("settings_history_store")
        if history_store is None:
            return web.Response(status=404)
        history = await chores_store.async_load_settings_history(history_store)
        snapshots = history.get("snapshots") or []
        try:
            idx = int(index)
        except ValueError:
            return web.Response(status=400)
        if idx < 0 or idx >= len(snapshots):
            return web.Response(status=404)
        snapshot = snapshots[idx]
        raw_timestamp = snapshot.get("timestamp")
        safe_timestamp = re.sub(r"[^0-9A-Za-z]+", "-", str(raw_timestamp or "unknown")).strip("-")
        filename = f"family_hub_backup_{safe_timestamp}.json"
        body = json.dumps(snapshot, indent=2, sort_keys=True).encode("utf-8")
        return web.Response(
            body=body,
            content_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{filename}"'},
        )



@websocket_api.websocket_command({vol.Required("type"): "family_hub/backup_settings_now"})
@websocket_api.async_response
async def _ws_backup_settings_now(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Settings panel's "Back up now" button - see
    _manual_backup_settings_history's own docstring. Not server-side
    admin-gated, same as _ws_set_settings/_ws_get_settings just above
    (every Settings-panel write in this project is frontend-hidden from
    non-admins via .admin-only-setting, not backend-enforced - see that
    CSS class's own comment on why) - the card only shows this button to
    an admin in the first place."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    try:
        snapshot = await _manual_backup_settings_history(hass, entry_data)
    except Exception as err:  # noqa: BLE001 - surface the real reason to the card, don't crash the connection
        connection.send_error(msg["id"], "backup_failed", str(err))
        return
    connection.send_result(msg["id"], {"timestamp": snapshot.get("timestamp")})


async def _restore_settings_history_snapshot(
    hass: HomeAssistant,
    entry_data: dict[str, Any],
    snapshot: dict[str, Any],
    *,
    push_device_settings: bool,
) -> None:
    """Restores Settings + Permissions immediately and unconditionally from `snapshot` (see FamilyHubOptionsFlow.async_step_restore_backup, the only caller"""
    settings_store: Store | None = entry_data.get("settings_store")
    permissions_store: Store | None = entry_data.get("permissions_store")
    if settings_store is not None:
        restored_settings = dict(snapshot.get("settings") or {})
        await settings_store.async_save(restored_settings)
        await _backup_settings(hass, restored_settings)
    if permissions_store is not None:
        restored_permissions = dict(snapshot.get("permissions") or {})
        await permissions_store.async_save(restored_permissions)
        await chores_store.backup_permissions(hass, restored_permissions)
        entry_data["permissions"] = restored_permissions

    if not push_device_settings:
        return

    device_settings_store: Store | None = entry_data.get("device_settings_store")
    restored_blob = snapshot.get("device_settings")
    if not isinstance(restored_blob, dict):
        return
    devices = restored_blob.get("devices")
    if isinstance(devices, dict):
        for device_id, record in devices.items():
            if not isinstance(record, dict):
                continue
            device_settings = {
                k: v
                for k, v in (record.get("settings") or {}).items()
                if k in device_settings_ws_api.DEVICE_SCOPED_SETTINGS_FIELDS
            }
            if device_settings:
                device_settings_ws_api._push_settings(hass, entry_data, device_id, device_settings)
            instances = record.get("instances")
            if isinstance(instances, dict):
                for instance_id, instance_record in instances.items():
                    if not isinstance(instance_record, dict):
                        continue
                    instance_settings = {
                        k: v
                        for k, v in (instance_record.get("settings") or {}).items()
                        if k in device_settings_ws_api.INSTANCE_SCOPED_SETTINGS_FIELDS
                    }
                    if instance_settings:
                        device_settings_ws_api._push_instance_settings(
                            hass, entry_data, device_id, instance_id, instance_settings
                        )
    if device_settings_store is not None:
        await device_settings_store.async_save(entry_data["device_settings"])


def _targets_for_calendar(profiles: dict[str, dict[str, Any]], calendar_entity: str) -> list[str]:
    """Union (deduped, order-stable) of every subscribed user's notify
    targets for one calendar - replaces the old single override list."""
    seen: list[str] = []
    for profile in profiles.values():
        if calendar_entity in profile.get("subscribedCalendars", []):
            for target in profile.get("notifyTargets", []):
                if target not in seen:
                    seen.append(target)
    return seen


def _targets_for_reminders(profiles: dict[str, dict[str, Any]]) -> list[str]:
    """Union of every reminders-opted-in user's notify targets."""
    seen: list[str] = []
    for profile in profiles.values():
        if profile.get("remindersEnabled"):
            for target in profile.get("notifyTargets", []):
                if target not in seen:
                    seen.append(target)
    return seen


def _targets_for_individual_reminders(profiles: dict[str, dict[str, Any]], person_entity: str) -> list[str]:
    """Union (deduped, order-stable) of notify targets that should be alerted about ONE person's individual reminders to-do list"""
    seen: list[str] = []
    for profile in profiles.values():
        if profile.get("primaryCalendar") == person_entity and profile.get("remindersEnabled"):
            for target in profile.get("notifyTargets", []):
                if target not in seen:
                    seen.append(target)
    for profile in profiles.values():
        if profile.get("remindersSubscriptions", {}).get(person_entity) == REMINDER_SUBSCRIPTION_CALENDAR_ALERT:
            for target in profile.get("notifyTargets", []):
                if target not in seen:
                    seen.append(target)
    return seen


def _digest_recipients(profiles: dict[str, dict[str, Any]]) -> list[tuple[str, dict[str, Any]]]:
    """(user_id, profile) pairs for every user who wants the Daily Digest,
    in a stable order (sorted by user id) so repeated polls/tests are
    deterministic."""
    return sorted(
        ((user_id, profile) for user_id, profile in profiles.items() if profile.get("digestEnabled")),
        key=lambda pair: pair[0],
    )


async def _detect_user_notify_targets(hass: HomeAssistant, user_id: str) -> list[str]:
    """Best-effort: find notify.* targets that plausibly belong to this HA login, via person.<x> whose attributes.user_id matches"""
    targets: list[str] = []
    notify_services = set((hass.services.async_services().get("notify") or {}).keys())
    for state in hass.states.async_all("person"):
        if state.attributes.get("user_id") != user_id:
            continue
        for tracker_entity in state.attributes.get("device_trackers", []) or []:
            if not isinstance(tracker_entity, str) or "." not in tracker_entity:
                continue
            slug = tracker_entity.split(".", 1)[1]
            candidate = f"mobile_app_{slug}"
            if candidate in notify_services:
                target = f"notify.{candidate}"
                if target not in targets:
                    targets.append(target)
    return targets


async def _migrate_notify_profiles(hass: HomeAssistant, entry: ConfigEntry, settings_store: Store) -> None:
    """One-time conversion of the old flat CONF_DEFAULT_NOTIFY/ CONF_OVERRIDES_TEXT system into per-user profiles, the first time a household upgrades to this version."""
    settings = await settings_store.async_load() or {}
    if settings.get(SETTINGS_KEY_NOTIFY_PROFILES_MIGRATED):
        return

    # Second, independent safety net (see _ws_set_settings's own docstring for the full story of how this flag could go missing even for a
    existing_profiles = settings.get(SETTINGS_KEY_USER_PROFILES)
    if isinstance(existing_profiles, dict) and existing_profiles:
        settings[SETTINGS_KEY_NOTIFY_PROFILES_MIGRATED] = True
        await settings_store.async_save(settings)
        await _backup_settings(hass, settings)
        _LOGGER.info(
            "Family Hub: found existing per-user notification profiles without "
            "the migrated flag set (see _ws_set_settings for how that can "
            "happen) - left them untouched and just re-stamped the flag."
        )
        return

    options = entry.options
    default_target = options.get(CONF_DEFAULT_NOTIFY, "")
    overrides = _parse_overrides(options.get(CONF_OVERRIDES_TEXT, ""))
    calendars = options.get(CONF_CALENDARS, [])
    reminders_entity = options.get(CONF_REMINDERS_ENTITY)

    users = [u for u in await hass.auth.async_get_users() if not getattr(u, "system_generated", False)]

    def _targets_for_key(key: str | None) -> list[str]:
        if key and overrides.get(key):
            return overrides[key]
        return [default_target] if default_target else []

    profiles: dict[str, dict[str, Any]] = {}
    all_matched_targets: set[str] = set()
    for user in users:
        detected = await _detect_user_notify_targets(hass, user.id)
        detected_set = set(detected)
        all_matched_targets |= detected_set

        subscribed_calendars = [
            cal for cal in calendars if detected_set & set(_targets_for_key(cal))
        ]
        reminders_enabled = bool(detected_set & set(_targets_for_key(reminders_entity))) or bool(
            detected_set & set(_targets_for_key(REMINDER_NOTIFY_KEY))
        )
        digest_enabled = bool(detected_set & set(_targets_for_key(DAILY_DIGEST_NOTIFY_KEY)))

        profile = _default_user_profile()
        profile["notifyTargets"] = detected
        profile["subscribedCalendars"] = subscribed_calendars
        profile["remindersEnabled"] = reminders_enabled
        profile["digestEnabled"] = digest_enabled
        profiles[user.id] = profile

    # Anything referenced by the old config that no detected user's targets matched - can't attribute it automatically
    all_old_targets: set[str] = set(overrides.get(reminders_entity, []) if reminders_entity else [])
    all_old_targets |= set(overrides.get(REMINDER_NOTIFY_KEY, []))
    all_old_targets |= set(overrides.get(DAILY_DIGEST_NOTIFY_KEY, []))
    for cal in calendars:
        all_old_targets |= set(overrides.get(cal, []))
    if default_target:
        all_old_targets.add(default_target)
    unmatched = sorted(all_old_targets - all_matched_targets)
    if unmatched:
        _LOGGER.warning(
            "Family Hub: switching to per-user notifications - could not automatically "
            "match these existing notify target(s) to a Home Assistant login, so they "
            "were NOT carried over: %s. Add them back to the right person from the "
            "card's Settings > Users tab if they should still get notified.",
            ", ".join(unmatched),
        )

    settings[SETTINGS_KEY_USER_PROFILES] = profiles
    settings[SETTINGS_KEY_NOTIFY_PROFILES_MIGRATED] = True
    await settings_store.async_save(settings)
    await _backup_settings(hass, settings)
    _LOGGER.info(
        "Family Hub: migrated notification settings to %d per-user profile(s)", len(profiles)
    )


def _get_family_hub_entry(hass: HomeAssistant) -> ConfigEntry | None:
    """Family Hub is single-instance (config_flow sets unique_id=DOMAIN), so
    there is at most one config entry to find."""
    entries = hass.config_entries.async_entries(DOMAIN)
    return entries[0] if entries else None


def _get_family_hub_entry_data(hass: HomeAssistant) -> dict[str, Any] | None:
    """Return the hass.data[DOMAIN]['entries'][entry_id] runtime bucket
    (reminder overrides, the notified-dedup store, etc.) for the single
    Family Hub config entry, or None if it isn't set up yet."""
    entry = _get_family_hub_entry(hass)
    if entry is None:
        return None
    return hass.data.get(DOMAIN, {}).get("entries", {}).get(entry.entry_id)


async def _build_debug_info(hass: HomeAssistant, entry: ConfigEntry, entry_data: dict[str, Any]) -> dict[str, Any]:
    """Assembles a full, server-side snapshot of this install for the card's Debug Info panel (see _renderDebug in the card's JS"""
    try:
        integration = await async_get_integration(hass, DOMAIN)
        version = str(integration.version) if integration.version else "unknown"
    except Exception:  # noqa: BLE001 - a version lookup failure must never break the whole panel
        version = "unknown"

    settings = (await entry_data["settings_store"].async_load()) if entry_data.get("settings_store") else None
    settings = settings or {}
    profiles = _get_user_profiles(settings)
    permissions = entry_data.get("permissions") or {}
    chores = entry_data.get("chores") or {}
    rewards = entry_data.get("rewards") or {}
    routines = entry_data.get("routines") or {}
    goals = entry_data.get("goals") or {}
    pantry_extras = entry_data.get("pantry_extras") or {}
    device_settings = entry_data.get("device_settings") or {}
    privacy_mode = entry_data.get("privacy_mode") or {}
    event_checklists = entry_data.get("event_checklists") or {}
    timers = entry_data.get("timers") or {}

    history_store: Store | None = entry_data.get("settings_history_store")
    history = await chores_store.async_load_settings_history(history_store) if history_store is not None else {}
    snapshots = history.get("snapshots") or []

    options = dict(entry.options) if entry is not None else {}

    return {
        "generated_at": dt_util.utcnow().isoformat(),
        "family_hub_version": version,
        "home_assistant_version": HA_CORE_VERSION,
        "entry_id": entry.entry_id if entry is not None else None,
        "members": {
            "member_user_ids_count": len(settings.get(SETTINGS_KEY_MEMBER_USER_IDS) or []),
            "user_profiles": [
                {
                    "user_id": user_id,
                    "name": profile.get("name") if isinstance(profile, dict) else None,
                    "included_in_chores": (
                        bool(profile.get("includeInChores", True)) if isinstance(profile, dict) else None
                    ),
                    "kiosk_login_enabled": (
                        user_id in (settings.get("kioskLoginEnabledUserIds") or [])
                    ),
                }
                for user_id, profile in profiles.items()
            ],
        },
        "permissions_granted_count": len(permissions),
        "chores_feature": {
            "chores_count": len(chores),
            "rewards_catalog_count": len(rewards.get("catalog") or []),
            "rewards_balances_count": len(rewards.get("balances") or {}),
            "routines_enabled": bool(settings.get(SETTINGS_KEY_ROUTINES_ENABLED)),
            "routines_items_count": len((routines or {}).get("items") or {}),
            "goals_count": len(goals),
            "goals_shown_in_chores": bool(settings.get(SETTINGS_KEY_GOALS_IN_CHORES)),
            "goals_shown_in_rewards": bool(settings.get(SETTINGS_KEY_GOALS_IN_REWARDS)),
            "timers_running": sum(1 for t in timers.values() if isinstance(t, dict) and t.get("status") == "running"),
        },
        "pantry": {
            "grocy_configured": bool(options.get(CONF_GROCY_URL)),
            "pantry_extras_count": len(pantry_extras),
        },
        "device_settings": {
            "devices_known": len(device_settings.get("devices") or {}),
            "presets_saved": len(device_settings.get("presets") or {}),
        },
        "privacy_mode_enabled": bool(privacy_mode.get("enabled")),
        "settings_history": {
            "snapshots_kept": len(snapshots),
            "newest_snapshot": snapshots[0].get("timestamp") if snapshots else None,
            "oldest_snapshot": snapshots[-1].get("timestamp") if snapshots else None,
        },
        "reminders": {
            "calendars_monitored": len(options.get(CONF_CALENDARS) or []),
            "poll_minutes": options.get(CONF_POLL_MINUTES, DEFAULT_POLL_MINUTES),
        },
        "daily_digest_enabled": bool(options.get(CONF_DAILY_DIGEST_ENABLED)),
        "event_checklists_count": len(event_checklists),
    }


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_debug_info"})
@websocket_api.async_response
async def _ws_get_debug_info(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Powers the card's Debug Info panel + its "Export to file" button -
    see _build_debug_info's own docstring for exactly what's included and
    why. Not admin-gated: same reasoning as _ws_get_settings just below -
    this is read-only, diagnostic, and the existing client-side half of
    the same panel (connection state, fetch errors) was never gated
    either."""
    entry = _get_family_hub_entry(hass)
    entry_data = _get_family_hub_entry_data(hass)
    if entry is None or entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    connection.send_result(msg["id"], {"info": await _build_debug_info(hass, entry, entry_data)})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_notify_config"})
@websocket_api.async_response
async def _ws_get_notify_config(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Return the reminders default target + per-calendar overrides, for the
    card's Settings > Calendars notify picker."""
    entry = _get_family_hub_entry(hass)
    options = entry.options if entry else {}
    connection.send_result(
        msg["id"],
        {
            "default_notify": options.get(CONF_DEFAULT_NOTIFY, ""),
            "overrides": _parse_overrides(options.get(CONF_OVERRIDES_TEXT, "")),
        },
    )


def _add_monitored_calendars(existing: list[str], new_entities: Iterable[str]) -> list[str]:
    """Return existing + any of new_entities not already present, order-preserving."""
    result = list(existing)
    for entity in new_entities:
        if entity not in result:
            result.append(entity)
    return result


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_notify_overrides",
        vol.Required("overrides"): dict,
    }
)
@websocket_api.async_response
async def _ws_set_notify_overrides(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Replace the full per-calendar notify override map in one shot."""
    entry = _get_family_hub_entry(hass)
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    overrides: dict[str, list[str]] = {}
    for entity, targets in (msg.get("overrides") or {}).items():
        raw_list = targets if isinstance(targets, list) else [targets]
        cleaned = [str(t).strip() for t in raw_list if str(t).strip()]
        if cleaned:
            overrides[str(entity)] = cleaned
    # The overrides map can also contain the reminders to-do entity (a real entity, but a todo.* one, not a calendar.* one
    calendars = _add_monitored_calendars(
        entry.options.get(CONF_CALENDARS, []),
        [e for e in overrides.keys() if e.startswith("calendar.")],
    )
    new_options = {
        **entry.options,
        CONF_OVERRIDES_TEXT: _overrides_to_text(overrides),
        CONF_CALENDARS: calendars,
    }
    hass.config_entries.async_update_entry(entry, options=new_options)
    connection.send_result(msg["id"], {"overrides": overrides, "calendars": calendars})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_reminders_entity",
        vol.Required("entity_id"): str,
    }
)
@websocket_api.async_response
async def _ws_set_reminders_entity(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Record which Home Assistant to-do list holds standalone reminders."""
    entry = _get_family_hub_entry(hass)
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    entity_id = str(msg["entity_id"]).strip()
    if entity_id and entry.options.get(CONF_REMINDERS_ENTITY) != entity_id:
        hass.config_entries.async_update_entry(
            entry, options={**entry.options, CONF_REMINDERS_ENTITY: entity_id}
        )
    # the card's list may not exist yet (new install, or deleted): make it
    if entity_id and hass.states.get(entity_id) is None:
        created = await _ensure_family_reminders_list(hass, entry)
        if created:
            entity_id = created
    connection.send_result(msg["id"], {"entity_id": entity_id})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_notification_click_path",
        vol.Required("path"): str,
    }
)
@websocket_api.async_response
async def _ws_set_notification_click_path(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Record the relative dashboard/view path to open when a notification this backend sent is tapped on a phone."""
    entry = _get_family_hub_entry(hass)
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    path = str(msg["path"]).strip()
    if entry.options.get(CONF_NOTIFICATION_CLICK_PATH, "") != path:
        hass.config_entries.async_update_entry(
            entry, options={**entry.options, CONF_NOTIFICATION_CLICK_PATH: path}
        )
    connection.send_result(msg["id"], {"path": path})


def _migrate_people_reminders_into_profiles(settings: dict[str, Any]) -> bool:
    """

    The Calendars tab's per-calendar "their own Reminders list" field
    (settings.people[i].remindersEntity) is gone from the card's UI as of
    this version - a person's individual Reminders list now lives ONLY
    under their own Users tab profile (settings.userProfiles[user_id].
    remindersEntity, added in v1.131.0). This is the migration that moves
    data forward: for every people[] row that still has its own
    remindersEntity set, find every userProfile whose primaryCalendar
    points at that same calendar entity (v1.131.0's "this is my calendar"
    star button) and - if that profile doesn't already have its own
    remindersEntity - copy the people[] row's value onto it. The people[]
    row's remindersEntity is then cleared, since the whole point is to MOVE
    it, not duplicate it, and the Calendars tab has no UI left to edit or
    clear it by hand.

    A people[] row whose calendar entity isn't anybody's primaryCalendar is
    left completely untouched (there's nowhere to move it TO) - it keeps
    working exactly as it does today for the "Other people's reminder
    lists" subscription picker in the Users tab (see
    _renderNotifyProfileRemindersLists in the card's JS), just without any
    remaining way to set one up for a brand new calendar that way.

    Idempotent and cheap to call unconditionally: once every matched row
    has been cleared, every later call is a no-op (nothing left to find).
    Called both when settings are loaded (so existing installs self-heal
    the very first time they're read after upgrading) and when they're
    saved (so a stale, not-yet-reloaded browser tab that still posts an old
    people[] row's remindersEntity gets folded in immediately rather than
    silently sitting there unused). Mutates `settings` in place (people[]
    entries and userProfiles entries alike) and returns True if it changed
    anything, so the caller knows whether the mutated dict needs saving.
    """
    people = settings.get("people")
    profiles = settings.get(SETTINGS_KEY_USER_PROFILES)
    if not isinstance(people, list) or not isinstance(profiles, dict):
        return False
    changed = False
    for person in people:
        if not isinstance(person, dict):
            continue
        entity = person.get("entity")
        reminders_entity = person.get("remindersEntity")
        if not isinstance(entity, str) or not entity.strip():
            continue
        if not isinstance(reminders_entity, str) or not reminders_entity.strip():
            continue
        entity = entity.strip()
        reminders_entity = reminders_entity.strip()
        matched = False
        for profile in profiles.values():
            if not isinstance(profile, dict) or profile.get("primaryCalendar") != entity:
                continue
            matched = True
            existing = profile.get("remindersEntity")
            if not (isinstance(existing, str) and existing.strip()):
                profile["remindersEntity"] = reminders_entity
                changed = True
        if matched:
            person["remindersEntity"] = ""
            changed = True
    return changed


def _migrate_people_extra_calendars_into_profiles(settings: dict[str, Any]) -> bool:
    """Household ask, verbatim: "you should add the person's
    additional calendar under their user." Same move
    _migrate_people_reminders_into_profiles already made for
    remindersEntity, just for the "also show events from" overlay
    calendars: settings.people[i].extraEntities (the OLD per-calendar-
    row editor, gone from the card's UI as of this version) moves onto
    settings.userProfiles[user_id].extraCalendars (the Users tab's new
    field) for every people[] row that's some profile's primaryCalendar.

    A people[] row whose calendar entity isn't anybody's primaryCalendar
    is left untouched (same as the reminders migration) - there's
    nowhere to move it TO, so it keeps being read directly off that row
    (see the card's own _getPeople, which only prefers a profile's
    extraCalendars when that profile's primaryCalendar actually claims
    this entity).

    Idempotent, called both on load and on save - see
    _migrate_people_reminders_into_profiles's own docstring for why.
    Mutates `settings` in place and returns True if it changed
    anything.
    """
    people = settings.get("people")
    profiles = settings.get(SETTINGS_KEY_USER_PROFILES)
    if not isinstance(people, list) or not isinstance(profiles, dict):
        return False
    changed = False
    for person in people:
        if not isinstance(person, dict):
            continue
        entity = person.get("entity")
        extra_entities = person.get("extraEntities")
        if not isinstance(entity, str) or not entity.strip():
            continue
        if not isinstance(extra_entities, list) or not extra_entities:
            continue
        entity = entity.strip()
        cleaned_extra = [e.strip() for e in extra_entities if isinstance(e, str) and e.strip()]
        if not cleaned_extra:
            continue
        matched = False
        for profile in profiles.values():
            if not isinstance(profile, dict) or profile.get("primaryCalendar") != entity:
                continue
            matched = True
            existing = profile.get("extraCalendars")
            if not (isinstance(existing, list) and existing):
                profile["extraCalendars"] = cleaned_extra
                changed = True
        if matched:
            person["extraEntities"] = []
            changed = True
    return changed


# -------------------------------------------------------------------------- Holiday themes
# A holiday background can also switch the theme while it's showing. Every card asks for this
# schedule (family_hub/holiday_themes/get) and checks today's date against it, so the dates are
# worked out once, here, the same way the calendar card does (HOLIDAY_PREDEFINED_DEFS there).


def _nth_weekday_of_month(year: int, month: int, weekday_sun0: int, n: int) -> tuple[int, int]:
    first = date(year, month, 1)
    first_sun0 = (first.weekday() + 1) % 7
    return month, 1 + ((weekday_sun0 - first_sun0 + 7) % 7) + (n - 1) * 7


def _easter_date(year: int) -> tuple[int, int]:
    a = year % 19
    b, c = divmod(year, 100)
    d, e = divmod(b, 4)
    f = (b + 8) // 25
    g = (b - f + 1) // 3
    h = (19 * a + b - d - g + 15) % 30
    i, k = divmod(c, 4)
    l = (32 + 2 * e + 2 * i - h - k) % 7
    m = (a + 11 * h + 22 * l) // 451
    month = (h + l - 7 * m + 114) // 31
    day = ((h + l - 7 * m + 114) % 31) + 1
    return month, day


_HOLIDAY_DATES = {
    "new_years": lambda y: (1, 1),
    "valentines": lambda y: (2, 14),
    "st_patricks": lambda y: (3, 17),
    "easter": _easter_date,
    "july4th": lambda y: (7, 4),
    "halloween": lambda y: (10, 31),
    "thanksgiving": lambda y: _nth_weekday_of_month(y, 11, 4, 4),
    "christmas": lambda y: (12, 25),
}


def _holiday_theme_schedule(settings: Any, today: date) -> list[dict[str, str]]:
    """[{start, end, theme_id}] (ISO dates, inclusive) for this year's and next year's enabled
    holiday backgrounds that change the theme. A holiday covers its day, or - when it's set to
    fill the screen for its week or month - that Sunday-Saturday week or that month."""
    entries = settings.get("holidayBackgrounds") if isinstance(settings, dict) else None
    out: list[dict[str, str]] = []
    for entry in entries if isinstance(entries, list) else []:
        if not isinstance(entry, dict) or not entry.get("enabled"):
            continue
        theme_id = entry.get("themeId")
        if not isinstance(theme_id, str) or not theme_id.strip():
            continue
        # how long it lasts (2026.11.2.10: its own setting; before, only a full-screen photo had a week or month)
        scope = entry.get("span") if entry.get("span") in ("day", "week", "month") else (entry.get("expandScope") if entry.get("expandFullDay") else "day")
        for year in (today.year - 1, today.year, today.year + 1):
            if entry.get("source") == "custom":
                # a custom entry can have several dates (e.g. everyone's birthday); older ones have one at the top level
                raw_dates = entry.get("dates") if isinstance(entry.get("dates"), list) and entry.get("dates") else [entry]
                month_days = []
                for d in raw_dates:
                    if not isinstance(d, dict) or (d.get("recurring") is False and d.get("year") != year):
                        continue
                    try:
                        month_days.append((int(d.get("month")), int(d.get("day"))))
                    except (TypeError, ValueError):
                        continue
            else:
                compute = _HOLIDAY_DATES.get(entry.get("predefinedKey"))
                if compute is None:
                    continue
                month_days = [compute(year)]
            for month, day in month_days:
                _add_holiday_span(out, entry, scope, theme_id, year, month, day, today)
    return out


def _add_holiday_span(out: list, entry: dict, scope: Any, theme_id: str, year: int, month: int, day: int, today: date) -> None:
    """One holiday date's span (its day, Sunday-Saturday week or month) unless it's already over."""
    try:
        anchor = date(year, month, min(day, calendar.monthrange(year, month)[1]))
    except ValueError:
        return
    if scope == "month":
        start = anchor.replace(day=1)
        end = anchor.replace(day=calendar.monthrange(year, month)[1])
    elif scope == "week":
        start = anchor - timedelta(days=(anchor.weekday() + 1) % 7)
        end = start + timedelta(days=6)
    else:
        start = end = anchor
    if end < today - timedelta(days=1):
        return
    out.append({"start": start.isoformat(), "end": end.isoformat(), "theme_id": theme_id.strip()[:120]})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/holiday_themes/get"})
@websocket_api.async_response
async def _ws_get_holiday_themes(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    entry_data = _get_family_hub_entry_data(hass)
    settings = None
    if entry_data is not None and entry_data.get("settings_store") is not None:
        settings = await entry_data["settings_store"].async_load()
    connection.send_result(msg["id"], {"schedule": _holiday_theme_schedule(settings, dt_util.now().date())})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_settings"})
@websocket_api.async_response
async def _ws_get_settings(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Return the card's Settings blob from its Store-backed home."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    store: Store = entry_data["settings_store"]
    # move any kiosk PIN hash still in the settings blob into its private store first (see chores_websocket_api's "kiosk PIN storage" section)
    await chores_ws_api.async_load_pins(hass, entry_data)
    settings = await store.async_load()
    migrated = False
    if isinstance(settings, dict):
        if _migrate_people_reminders_into_profiles(settings):
            migrated = True
        if _migrate_people_extra_calendars_into_profiles(settings):
            migrated = True
    if migrated:
        await store.async_save(settings)
    if isinstance(settings, dict):
        chores_ws_api._strip_pins_from_settings(settings)
    connection.send_result(msg["id"], {"settings": settings})


CALENDAR_CARD_ENTITIES_KEY = "calendarCardEntities"
_CALENDAR_CARD_ENTITY_FIELDS = {
    "meal_plan_entity": "todo",
    "reminders_entity": "todo",
    "weather_entity": "weather",
}


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/calendar_card/remember_entities",
        vol.Required("entities"): dict,
    }
)
@websocket_api.async_response
async def _ws_remember_calendar_card_entities(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """v1.168.85: household ask - the Today card "should just grab the
    settings from a family hub card that's already set up". The main
    calendar card's reminders list (and its meal plan / weather when they
    come from its own dashboard config) live only in that card's YAML, so
    the card reports them here and the Today card reads them back from
    Settings (calendarCardEntities). Only known keys, only real entities of
    the right domain; anything else is ignored. Merged in, not replaced."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    clean: dict[str, str] = {}
    for key, domain in _CALENDAR_CARD_ENTITY_FIELDS.items():
        value = msg["entities"].get(key)
        if isinstance(value, str) and re.fullmatch(rf"{domain}\.[a-z0-9_]+", value) and hass.states.get(value) is not None:
            clean[key] = value
    store: Store = entry_data["settings_store"]
    settings = await store.async_load() or {}
    current = settings.get(CALENDAR_CARD_ENTITIES_KEY) if isinstance(settings.get(CALENDAR_CARD_ENTITIES_KEY), dict) else {}
    merged = {**current, **clean}
    if clean and merged != current:
        settings[CALENDAR_CARD_ENTITIES_KEY] = merged
        await store.async_save(settings)
        await _backup_settings(hass, settings)
    connection.send_result(msg["id"], {"entities": merged})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_settings",
        vol.Required("settings"): dict,
    }
)
@websocket_api.async_response
async def _ws_set_settings(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Persist the full Settings blob to its Store-backed home."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    store: Store = entry_data["settings_store"]
    new_settings = dict(msg["settings"])
    # PIN hashes are never accepted from a client (that was the "plant a PIN" half of issue #2)
    if isinstance(new_settings.get("userProfiles"), dict):
        new_settings["userProfiles"] = {k: (dict(v) if isinstance(v, dict) else v) for k, v in new_settings["userProfiles"].items()}
    chores_ws_api._strip_pins_from_settings(new_settings)
    await chores_ws_api.async_load_pins(hass, entry_data)
    # v1.168.71: a locked More-menu pop-up's content never sits in this
    # readable blob (see chores_websocket_api's locked pop-ups section)
    chores_ws_api.strip_locked_popup_content(new_settings)
    needs_existing = (
        SETTINGS_KEY_NOTIFY_PROFILES_MIGRATED not in new_settings
        or SETTINGS_KEY_WISHLIST_CLAIMS_PERMISSION_MIGRATED not in new_settings
        or CALENDAR_CARD_ENTITIES_KEY not in new_settings
        or "accessibility" not in new_settings
        or "userProfiles" in new_settings
        or "people" in new_settings
    )
    if needs_existing:
        existing = await store.async_load() or {}
        # v1.168.85: written only by _ws_remember_calendar_card_entities;
        # the card's own Settings save doesn't know about it, so keep it.
        if CALENDAR_CARD_ENTITIES_KEY not in new_settings and isinstance(existing.get(CALENDAR_CARD_ENTITIES_KEY), dict):
            new_settings[CALENDAR_CARD_ENTITIES_KEY] = existing[CALENDAR_CARD_ENTITIES_KEY]
        # 2026.11.1.16: the household Accessibility settings - a save that doesn't know about them (the Chores card's) keeps them
        if "accessibility" not in new_settings and isinstance(existing.get("accessibility"), dict):
            new_settings["accessibility"] = existing["accessibility"]
        # 2026.11.1: a person's linked GoWish / Amazon lists - a save from a card that doesn't know about them keeps them
        _old_profiles = existing.get("userProfiles") if isinstance(existing.get("userProfiles"), dict) else {}
        if isinstance(new_settings.get("userProfiles"), dict):
            for _uid, _prof in new_settings["userProfiles"].items():
                _old = _old_profiles.get(_uid)
                if isinstance(_prof, dict) and "wishlistLinks" not in _prof and isinstance(_old, dict) and isinstance(_old.get("wishlistLinks"), list):
                    _prof["wishlistLinks"] = list(_old["wishlistLinks"])
                if isinstance(_prof, dict) and "wishlistLinkNames" not in _prof and isinstance(_old, dict) and isinstance(_old.get("wishlistLinkNames"), dict):
                    _prof["wishlistLinkNames"] = dict(_old["wishlistLinkNames"])
                # 2026.11.1: the child's Companion settings, the same way
                if isinstance(_prof, dict) and "companion" not in _prof and isinstance(_old, dict) and isinstance(_old.get("companion"), dict):
                    _prof["companion"] = dict(_old["companion"])
                # 2026.11.3: their medicines and Care account, the same way
                if isinstance(_prof, dict) and "meds" not in _prof and isinstance(_old, dict) and isinstance(_old.get("meds"), dict):
                    _prof["meds"] = dict(_old["meds"])
                if isinstance(_prof, dict) and "careAccount" not in _prof and isinstance(_old, dict) and "careAccount" in _old:
                    _prof["careAccount"] = bool(_old["careAccount"])
                # 2026.11.3: their screen time (Family Link / Family Safety), the same way
                if isinstance(_prof, dict) and "screenTime" not in _prof and isinstance(_old, dict) and isinstance(_old.get("screenTime"), dict):
                    _prof["screenTime"] = dict(_old["screenTime"])
        if SETTINGS_KEY_NOTIFY_PROFILES_MIGRATED not in new_settings and existing.get(SETTINGS_KEY_NOTIFY_PROFILES_MIGRATED):
            new_settings[SETTINGS_KEY_NOTIFY_PROFILES_MIGRATED] = True
        # Root cause: the exact same class of bug this handler's own docstring already describes for SETTINGS_KEY_NOTIFY_PROFILES_MIGRATED and kiosk
        if SETTINGS_KEY_WISHLIST_CLAIMS_PERMISSION_MIGRATED not in new_settings and existing.get(
            SETTINGS_KEY_WISHLIST_CLAIMS_PERMISSION_MIGRATED
        ):
            new_settings[SETTINGS_KEY_WISHLIST_CLAIMS_PERMISSION_MIGRATED] = True
        existing_profiles = existing.get("userProfiles")
        new_profiles = new_settings.get("userProfiles")
        # (v1.168.71: the PIN-hash carry-forward that used to be here is gone
        if isinstance(new_profiles, dict):
            await _sync_profile_wishlist_flags(
                hass, entry_data, existing_profiles if isinstance(existing_profiles, dict) else {}, new_profiles
            )
            _sync_subscribed_calendars_monitored(hass, new_profiles)
        if "people" in new_settings:
            removed_calendar_entities = _calendar_entities_from_people(
                existing.get("people")
            ) - _calendar_entities_from_people(new_settings.get("people"))
            if removed_calendar_entities:
                cleanup_entry = _get_family_hub_entry(hass)
                if cleanup_entry is not None:
                    for removed_entity_id in sorted(removed_calendar_entities):
                        await _cleanup_removed_calendar_entity(hass, cleanup_entry, entry_data, removed_entity_id)
    # also self-heal on every save, not just on load (see _migrate_people_reminders_into_profiles's own docstring) - covers a stale
    _migrate_people_reminders_into_profiles(new_settings)
    _migrate_people_extra_calendars_into_profiles(new_settings)
    # 2026.11.2: Family Hub-only people (no Home Assistant login) are only ever changed by family_hub/people/*; a save
    # from any card keeps the stored list, and they stay household members
    _stored_for_people = await store.async_load() or {}
    _locals = people_mod.normalize(_stored_for_people.get(people_mod.SETTINGS_KEY))
    if _locals or people_mod.SETTINGS_KEY in _stored_for_people:
        new_settings[people_mod.SETTINGS_KEY] = _locals
    else:
        new_settings.pop(people_mod.SETTINGS_KEY, None)
    # 2026.11.2: no school / no work days are only changed by family_hub/days_off/set
    if days_off_mod.SETTINGS_KEY in _stored_for_people:
        new_settings[days_off_mod.SETTINGS_KEY] = days_off_mod.normalize(_stored_for_people.get(days_off_mod.SETTINGS_KEY))
    else:
        new_settings.pop(days_off_mod.SETTINGS_KEY, None)
    # 2026.11.2.8: so are the family's own holidays and breaks (family_hub/days_off/set_breaks)
    if days_off_mod.BREAKS_KEY in _stored_for_people:
        new_settings[days_off_mod.BREAKS_KEY] = days_off_mod.normalize_breaks(_stored_for_people.get(days_off_mod.BREAKS_KEY))
    else:
        new_settings.pop(days_off_mod.BREAKS_KEY, None)
    if _stored_for_people.get(people_mod.NOTIFY_FROM_KEY):
        new_settings[people_mod.NOTIFY_FROM_KEY] = _stored_for_people[people_mod.NOTIFY_FROM_KEY]
    if _locals and isinstance(new_settings.get("memberUserIds"), list):
        for _lp in _locals:
            if _lp["id"] not in new_settings["memberUserIds"]:
                new_settings["memberUserIds"].append(_lp["id"])
    await store.async_save(new_settings)
    # 2026.11.1: someone's linked wish lists changed - bring them in now rather than at the next 6-hourly sync
    if needs_existing and "wishlist_links_store" in entry_data:
        for _uid in wishlist_links.changed_users(existing, new_settings):
            wishlist_links.schedule_sync(hass, entry_data, _uid)
    # 2026.11.1: Companion screens fetch their (maybe new) schedule again
    companion.settings_changed(hass)
    # badges may have changed what "who's home" means - read the calendars again on the next poll
    if isinstance(entry_data.get("presence"), presence_mod.Presence):
        entry_data["presence"].fetched_at = None
        hass.async_create_task(_refresh_presence(hass, entry_data))
    await _backup_settings(hass, new_settings)
    await chores_ws_api.async_prune_locked_popups(entry_data, new_settings)
    try:  # someone new in the household gets their own chores list
        from .todo import async_sync_person_chore_lists

        await async_sync_person_chore_lists(hass, entry_data)
    except Exception as err:  # noqa: BLE001
        _LOGGER.debug("Family Hub: couldn't update the chores to-do lists: %s", err)
    connection.send_result(msg["id"], {"success": True})


def _sync_subscribed_calendars_monitored(hass: HomeAssistant, new_profiles: dict[str, Any]) -> None:
    """Household report: a person could subscribe to a calendar (Settings
    > Users > that person > Calendars) without it ever being added to
    "Calendars to monitor" (CONF_CALENDARS) under Settings > General -
    those are two separate lists, and only CONF_CALENDARS is what
    _run_poll/_build_upcoming_summary actually fetch events from. A
    calendar in the first list but not the second shows up fine in the
    person's own subscription picker, but its reminders/digest entries
    silently never fire - exactly the mismatch the Users tab's own
    Notification debug accordion flags per-person as "not monitored"
    (see _build_user_notify_debug).

    Rather than make the household remember to do both, this runs on
    every family_hub/set_settings save that touches userProfiles (see
    its own call site, right next to _sync_profile_wishlist_flags) and
    auto-adds any newly-subscribed calendar.* entity, across every
    profile in the save, straight into CONF_CALENDARS - same
    "subscribing clearly means you want it to work" reasoning
    _ws_set_notify_overrides already applies when a calendar gets a
    notify target. Uses the same _add_monitored_calendars helper (never
    removes anything - see its own docstring) and the same
    config_entries.async_update_entry call shape as that handler.
    """
    entry = _get_family_hub_entry(hass)
    if entry is None:
        return
    subscribed_entities: set[str] = set()
    for profile in new_profiles.values():
        if not isinstance(profile, dict):
            continue
        calendars = profile.get("subscribedCalendars")
        if not isinstance(calendars, list):
            continue
        for entity in calendars:
            entity = str(entity).strip()
            # Only real calendar entities belong in CONF_CALENDARS - a subscription list can't actually contain anything else today
            if entity.startswith("calendar."):
                subscribed_entities.add(entity)
    if not subscribed_entities:
        return
    existing = entry.options.get(CONF_CALENDARS, [])
    updated = _add_monitored_calendars(existing, sorted(subscribed_entities))
    if updated != existing:
        hass.config_entries.async_update_entry(entry, options={**entry.options, CONF_CALENDARS: updated})


async def _sync_profile_wishlist_flags(
    hass: HomeAssistant,
    entry_data: dict[str, Any],
    old_profiles: dict[str, Any],
    new_profiles: dict[str, Any],
) -> None:
    """Keep the wish-list flag store (see _ws_set_wishlist_flag's own docstring for its shape) in sync with each profile's own wishlistEntity field"""
    store: Store | None = entry_data.get("todo_wishlist_config_store")
    if store is None:
        return
    changes: list[tuple[str, str, str]] = []  # (user_id, old_entity, new_entity)
    for user_id, new_profile in new_profiles.items():
        if not isinstance(new_profile, dict):
            continue
        new_entity = new_profile.get("wishlistEntity")
        new_entity = new_entity.strip() if isinstance(new_entity, str) else ""
        old_profile = old_profiles.get(user_id)
        old_entity = old_profile.get("wishlistEntity") if isinstance(old_profile, dict) else ""
        old_entity = old_entity.strip() if isinstance(old_entity, str) else ""
        if old_entity != new_entity:
            changes.append((str(user_id), old_entity, new_entity))
    if not changes:
        return
    still_wanted_entities = {new_profiles[uid].get("wishlistEntity", "").strip() for uid in new_profiles if isinstance(new_profiles.get(uid), dict)}
    saved = await store.async_load()
    wishlists = dict(saved) if isinstance(saved, dict) else {}
    changed_store = False
    for user_id, old_entity, new_entity in changes:
        if old_entity and old_entity not in still_wanted_entities and old_entity in wishlists:
            del wishlists[old_entity]
            changed_store = True
        if new_entity:
            wishlists[new_entity] = {"ownerUserId": user_id}
            changed_store = True
    if changed_store:
        await store.async_save(wishlists)


def _todo_card_cards_map(saved: dict, card_id: str | None) -> tuple[dict, bool]:
    """Return (cards_dict, did_migrate) from the raw store payload."""
    if not isinstance(saved, dict):
        return {}, False
    cards = saved.get("cards")
    if isinstance(cards, dict):
        return cards, False
    legacy_entities = saved.get("entities")
    legacy_grocy = saved.get("grocy_list_ids")
    legacy_rows = saved.get("rows")
    has_legacy = (
        isinstance(legacy_entities, list) or isinstance(legacy_grocy, list) or isinstance(legacy_rows, int)
    )
    if has_legacy and card_id:
        return {
            card_id: {
                "entities": legacy_entities if isinstance(legacy_entities, list) else None,
                "grocy_list_ids": legacy_grocy if isinstance(legacy_grocy, list) else None,
                "rows": legacy_rows if isinstance(legacy_rows, int) else None,
            }
        }, True
    return {}, False


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/get_todo_card_config",
        # identifies WHICH To-Do Lists card instance is asking, so two cards on two different views no longer share one record.
        vol.Optional("card_id"): str,
    }
)
@websocket_api.async_response
async def _ws_get_todo_card_config(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Return ONE To-Do Lists card instance's own list selection (v146.5+, per-instance since v1.110.5)"""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    store: Store = entry_data["todo_card_config_store"]
    saved = await store.async_load()
    card_id = msg.get("card_id")
    cards, did_migrate = _todo_card_cards_map(saved, card_id)
    if did_migrate:
        await store.async_save({"cards": cards})
    record = cards.get(card_id) if card_id else None
    if not isinstance(record, dict):
        record = {}
    entities = record.get("entities")
    grocy_list_ids = record.get("grocy_list_ids")
    rows = record.get("rows")
    valid_rows = rows if isinstance(rows, int) and 1 <= rows <= TODO_CARD_MAX_BOARD_ROWS else None
    fit_to_screen = record.get("fit_to_screen")
    row_heights = record.get("row_heights")
    # per-row height weights for the "fit to screen" layout - see _ws_set_todo_card_config's own comment on why these are only ever returned when
    effective_rows = valid_rows if valid_rows is not None else 1
    valid_row_heights = (
        row_heights
        if isinstance(row_heights, list)
        and len(row_heights) == effective_rows
        and all(isinstance(v, (int, float)) and v > 0 for v in row_heights)
        else None
    )
    connection.send_result(
        msg["id"],
        {
            "entities": entities if isinstance(entities, list) else None,
            "grocy_list_ids": grocy_list_ids if isinstance(grocy_list_ids, list) else None,
            # how many stacked rows the board arranges its list columns across - "so you can have your lists shown how you want a line of lists
            "rows": valid_rows,
            "fit_to_screen": fit_to_screen if isinstance(fit_to_screen, bool) else None,
            "row_heights": valid_row_heights,
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_todo_card_config",
        vol.Required("entities"): [str],
        vol.Required("grocy_list_ids"): [vol.Coerce(int)],
        # see _ws_get_todo_card_config - which card instance's record this save belongs to.
        vol.Optional("card_id"): str,
        # optional, NOT required - an older card build (or any other caller) that predates the board-layout control still saves its list selection
        vol.Optional("rows"): vol.Coerce(int),
        # same merge-on-omit reasoning as `rows` above - a card build that predates "fit to screen"/row resizing still saves through this same
        vol.Optional("fit_to_screen"): bool,
        # A drag-resize save sends ONLY this (plus the required entities/ grocy_list_ids/rows the endpoint always needs)
        vol.Optional("row_heights"): [vol.Coerce(float)],
    }
)
@websocket_api.async_response
async def _ws_set_todo_card_config(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Persist ONE To-Do Lists card instance's list selection (v146.5+, per-instance since v1.110.5) - see _ws_get_todo_card_config's own docstring."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    store: Store = entry_data["todo_card_config_store"]
    card_id = msg.get("card_id") or "__default__"
    saved = await store.async_load()
    cards, _did_migrate = _todo_card_cards_map(saved, card_id)
    existing = cards.get(card_id)
    if not isinstance(existing, dict):
        existing = {}
    # `rows` is merge-on-omit, unlike the two list fields, which stay a plain full replace.
    previous_rows = existing.get("rows")
    if "rows" in msg:
        rows = max(1, min(TODO_CARD_MAX_BOARD_ROWS, int(msg["rows"])))
    elif isinstance(previous_rows, int):
        rows = max(1, min(TODO_CARD_MAX_BOARD_ROWS, previous_rows))
    else:
        rows = None
    # `fit_to_screen`/`row_heights` are merge-on-omit too, same reasoning as `rows` just above.
    if "fit_to_screen" in msg:
        fit_to_screen = bool(msg["fit_to_screen"])
    elif isinstance(existing.get("fit_to_screen"), bool):
        fit_to_screen = existing["fit_to_screen"]
    else:
        fit_to_screen = None
    if "row_heights" in msg:
        row_heights = list(msg["row_heights"])
    else:
        row_heights = existing.get("row_heights")
    record = {"entities": msg["entities"], "grocy_list_ids": msg["grocy_list_ids"]}
    if rows is not None:
        record["rows"] = rows
    if fit_to_screen is not None:
        record["fit_to_screen"] = fit_to_screen
    if isinstance(row_heights, list):
        record["row_heights"] = row_heights
    cards[card_id] = record
    await store.async_save({"cards": cards})
    connection.send_result(msg["id"], {"success": True})


# Deliberately the literal string rather than `homeassistant.components.local_todo.const.CONF_TODO_LIST_NAME`
_LOCAL_TODO_DOMAIN = "local_todo"
_LOCAL_TODO_LIST_NAME_FIELD = "todo_list_name"


async def _create_local_todo_list(hass: HomeAssistant, name: str) -> str | None:
    """Create a new to-do list via the built-in Local To-do integration and
    return the entity_id it ends up with, e.g. "todo.family_meal_plan".

    Home Assistant's own async_init for a config flow is fully awaited end
    to end - by the time it returns a create_entry result, local_todo's
    async_setup_entry (and the todo.* entity it registers) has already run,
    not just been scheduled - so the entity registry is looked up directly
    rather than guessed at. This used to just predict the entity_id as
    f"todo.{slugify(name)}" and stop there; that prediction is *usually*
    right (local_todo does slugify the name for its own storage key) but
    isn't guaranteed - Home Assistant silently appends _2/_3 to the object_id
    on a collision with any *other* integration's existing todo.* entity
    (local_todo's own create_entry only guards against colliding with
    another local_todo list, not a global entity_id collision), which used
    to mean this could hand back an entity_id that doesn't actually exist,
    silently pointing the caller at nothing. Now the registry is the source
    of truth - local_todo's entity sets its unique_id to the new config
    entry's entry_id, so async_get_entity_id("todo", "local_todo", entry_id)
    resolves the *real* entity_id every time. The slugify prediction is kept
    only as a last-resort fallback for the unlikely case the registry lookup
    itself comes back empty.

    Best-effort: if the flow doesn't come back as a fresh create_entry for
    any reason (local_todo isn't available, a future Home Assistant release
    changes its config flow shape), this returns None and the caller falls
    back to leaving that entity unset - never raises.

    Self-heals the "list already exists" case: local_todo's own
    config flow guards against a second list with the same storage key
    (slugify(name)) by *aborting* rather than returning create_entry - which
    happens whenever the "+ Add list" button on a person's profile is
    clicked twice (e.g. the household clicked it, the modal was closed
    without hitting Save, and they opened it again later and clicked it a
    second time). The list from the first click is genuinely sitting there
    the whole time; treating the second click's abort as a hard failure told
    the household to go create it by hand when it already existed. Now, on
    anything other than create_entry, this looks for an existing local_todo
    config entry whose storage_key matches slugify(name) and, if found,
    resolves and returns *that* entry's entity_id instead of giving up.
    """
    try:
        result = await hass.config_entries.flow.async_init(
            _LOCAL_TODO_DOMAIN,
            context={"source": "user"},
            data={_LOCAL_TODO_LIST_NAME_FIELD: name},
        )
    except Exception:  # noqa: BLE001 - local_todo missing/unavailable is not fatal here
        return None
    if isinstance(result, dict) and result.get("type") == "create_entry":
        entry = result.get("result")
    else:
        storage_key = slugify(name)
        entry = next(
            (
                existing
                for existing in hass.config_entries.async_entries(_LOCAL_TODO_DOMAIN)
                if existing.data.get("storage_key") == storage_key
            ),
            None,
        )
        if entry is None:
            return None
    entry_id = getattr(entry, "entry_id", None)
    if entry_id:
        try:
            registry = er.async_get(hass)
            entity_id = registry.async_get_entity_id("todo", _LOCAL_TODO_DOMAIN, entry_id)
        except Exception:  # noqa: BLE001 - the registry lookup is a nice-to-have, not required
            entity_id = None
        if entity_id:
            return entity_id
    return f"todo.{slugify(name)}"


_REMINDERS_LIST_RETRY_SECONDS = 3600


async def _ensure_family_reminders_list(hass: HomeAssistant, entry: ConfigEntry) -> str | None:
    """Makes sure the family reminders list exists, creating it (a Local To-do list) when it
    doesn't: on a new install, or after it was deleted. Uses the list reminders are set to
    (CONF_REMINDERS_ENTITY), else todo.family_reminders. A list Home Assistant knows about but
    hasn't loaded yet (still in the entity registry) counts as existing. A failed attempt is
    retried at most once an hour. Returns the list's entity_id, or None if it couldn't be made."""
    entity_id = (entry.options.get(CONF_REMINDERS_ENTITY) or DEFAULT_REMINDERS_ENTITY).strip()
    if not entity_id.startswith("todo."):
        return None
    if hass.states.get(entity_id) is not None:
        return entity_id
    try:
        if er.async_get(hass).async_get(entity_id) is not None:
            return entity_id
    except Exception:  # noqa: BLE001 - no registry: fall through and try to create it
        pass
    attempts: dict[str, float] = hass.data.setdefault(DOMAIN, {}).setdefault("reminders_list_attempts", {})
    now = time.monotonic()
    if now - attempts.get(entity_id, -_REMINDERS_LIST_RETRY_SECONDS) < _REMINDERS_LIST_RETRY_SECONDS:
        return None
    attempts[entity_id] = now
    object_id = entity_id.split(".", 1)[1]
    name = DEFAULT_REMINDERS_LIST_NAME if entity_id == DEFAULT_REMINDERS_ENTITY else object_id.replace("_", " ").title()
    created = await _create_local_todo_list(hass, name)
    if not created:
        _LOGGER.warning(
            "Family Hub: the family reminders list %s doesn't exist and couldn't be created; "
            "add a Local To-do list named %r to use reminders",
            entity_id,
            name,
        )
        return None
    _LOGGER.info("Family Hub: created the family reminders list %s", created)
    if entry.options.get(CONF_REMINDERS_ENTITY) != created:
        hass.config_entries.async_update_entry(entry, options={**entry.options, CONF_REMINDERS_ENTITY: created})
    return created


def _schedule_ensure_family_reminders_list(hass: HomeAssistant, entry: ConfigEntry) -> None:
    """Once Home Assistant has finished starting (so existing lists are loaded), or right away on a reload."""
    async def _run(_hass: HomeAssistant | None = None) -> None:
        try:
            await _ensure_family_reminders_list(hass, entry)
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Family Hub: couldn't check the family reminders list: %s", err)

    try:
        from homeassistant.helpers.start import async_at_started

        async_at_started(hass, _run)
    except Exception as err:  # noqa: BLE001
        _LOGGER.debug("Family Hub: couldn't schedule the family reminders list check: %s", err)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/create_todo_list",
        vol.Required("name"): str,
    }
)
@websocket_api.async_response
async def _ws_create_todo_list(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """the "+ Add list" button behind a person's own Reminders
    list / Wish List fields on the Users tab (family-week-calendar-card.js's
    _openNotifyProfileModal) - The card builds that
    `<name>_<Reminders|Wish List>` string itself and sends it here verbatim;
    this handler is just a thin websocket wrapper around
    _create_local_todo_list; it does not persist the resulting entity_id
    anywhere itself - the card does that via its normal family_hub/
    set_settings save, exactly as if the household had typed an existing
    entity id into that same field by hand.

    A blank/whitespace-only name is rejected outright (nothing sensible to
    create); any other failure (local_todo unavailable, a future config flow
    shape change) comes back as entity_id: null rather than a hard error -
    the card falls back to leaving the field empty and telling the
    household to add a list by hand, same as today's Settings wizard does
    for Meal Plan/Reminders.
    """
    name = msg["name"].strip()
    if not name:
        connection.send_error(msg["id"], "invalid_name", "A list name is required")
        return
    entity_id = await _create_local_todo_list(hass, name)
    connection.send_result(msg["id"], {"entity_id": entity_id})


# -------------------------------------------------------------------------- Wish Lists


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_wishlist_config"})
@websocket_api.async_response
async def _ws_get_wishlist_config(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Return every todo.* entity currently flagged as a wish list,
    household-wide ("Global, per todo entity" was the
    household's own explicit choice), as `{"wishlists": {entity_id:
    {"owner_user_id": "..."}}}`. An entity with no key in the result is not
    a wish list - see TODO_WISHLIST_CONFIG_STORAGE_KEY_PREFIX's own
    "absent key = default" comment in const.py.
    """
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    store: Store = entry_data["todo_wishlist_config_store"]
    saved = await store.async_load()
    wishlists = saved if isinstance(saved, dict) else {}
    result: dict[str, dict] = {}
    for entity_id, record in wishlists.items():
        if not isinstance(entity_id, str) or not entity_id.startswith("todo."):
            continue
        owner_user_id = record.get("ownerUserId") if isinstance(record, dict) else None
        result[entity_id] = {"owner_user_id": owner_user_id if isinstance(owner_user_id, str) else None}
    connection.send_result(msg["id"], {"wishlists": result})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_wishlist_flag",
        vol.Required("entity_id"): str,
        vol.Required("is_wishlist"): bool,
    }
)
@websocket_api.async_response
async def _ws_set_wishlist_flag(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Flip one todo.* entity's wish-list flag on or off (v1.122.0+, from the To-Do Lists card's List(s) tab - see _renderListsTab's wishlist checkbox)."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    entity_id = msg["entity_id"]
    if not entity_id.startswith("todo."):
        connection.send_error(msg["id"], "invalid_format", "entity_id must be a todo.* entity")
        return
    store: Store = entry_data["todo_wishlist_config_store"]
    saved = await store.async_load()
    wishlists = dict(saved) if isinstance(saved, dict) else {}
    if msg["is_wishlist"]:
        owner_user_id = connection.user.id if getattr(connection, "user", None) else None
        wishlists[entity_id] = {"ownerUserId": owner_user_id}
    else:
        wishlists.pop(entity_id, None)
    await store.async_save(wishlists)
    connection.send_result(msg["id"], {"success": True})


# -------------------------------------------------------------------------- Menu suggestions - "need a permission to edit menu


def _encode_dish_description(
    description: str = "",
    link: str = "",
    color: str = "",
    block_index: int = 0,
    grocy_recipe_id: Any = None,
    servings: Any = None,
) -> str:
    """Python twin of the calendar card's own meal-plan description encoder (see _upsertMealPlan in family-week-calendar-card.js"""
    return json.dumps(
        {
            "description": description or "",
            "link": link or "",
            "color": color or "",
            "block": int(block_index or 0),
            "recur": None,
            "grocyRecipeId": grocy_recipe_id if grocy_recipe_id else None,
            "servings": servings if isinstance(servings, int) else None,
            "spanDays": 1,
            "additionalRecipes": [],
            "leftoverDates": [],
        }
    )


async def _load_menu_suggestions(entry_data: dict[str, Any]) -> list[dict[str, Any]]:
    """Read the pending menu-suggestion queue out of its Store, always as a
    plain list - an empty/never-written store loads as None, and a
    hand-edited one could be anything, so both degrade to []."""
    store: Store = entry_data["menu_suggestions_store"]
    saved = await store.async_load()
    if isinstance(saved, dict):
        items = saved.get("suggestions")
    else:
        items = saved
    return [s for s in items if isinstance(s, dict)] if isinstance(items, list) else []


async def _save_menu_suggestions(entry_data: dict[str, Any], suggestions: list[dict[str, Any]]) -> None:
    store: Store = entry_data["menu_suggestions_store"]
    await store.async_save({"suggestions": suggestions})


def _actor_display_name(hass: HomeAssistant, connection: websocket_api.ActiveConnection) -> str:
    """Best-effort human name for whoever's on the connection, for the
    "suggested by Emma" label. Falls back to the raw id (then "Someone")
    rather than failing - a suggestion with an unresolvable name is still
    a perfectly usable suggestion."""
    user = getattr(connection, "user", None)
    if user is None:
        return "Someone"
    return getattr(user, "name", None) or getattr(user, "id", None) or "Someone"


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_menu_suggestions"})
@websocket_api.async_response
async def _ws_get_menu_suggestions(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Every pending menu suggestion for this config entry. Open to any
    authenticated connection on purpose - a kid needs to see (and be able
    to retract) their own pending suggestion, and there is nothing private
    in the queue: it's a list of dinner ideas."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    connection.send_result(msg["id"], {"suggestions": await _load_menu_suggestions(entry_data)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/add_menu_suggestion",
        vol.Required("date_key"): str,
        vol.Required("block_index"): vol.Coerce(int),
        vol.Required("name"): str,
        vol.Optional("description"): str,
        vol.Optional("link"): str,
        vol.Optional("grocy_recipe_id"): vol.Any(int, str, None),
        vol.Optional("servings"): vol.Any(int, None),
    }
)
@websocket_api.async_response
async def _ws_add_menu_suggestion(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """"Anyone can suggest" - this is the one command in the set with no
    permission gate at all (beyond being an authenticated HA user), which
    is the entire point of the feature.

    suggested_by / suggested_by_name / created_at / uid are all stamped
    SERVER-SIDE and any client-supplied values for them are ignored (they
    aren't even in the schema) - identity fields are never trusted from
    the client, same rule every other handler in this integration follows.
    """
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    name = (msg.get("name") or "").strip()
    date_key = (msg.get("date_key") or "").strip()
    if not name or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", date_key):
        connection.send_error(
            msg["id"], "invalid_format", "A menu suggestion needs a name and a YYYY-MM-DD date_key."
        )
        return
    suggestion = {
        "uid": uuid.uuid4().hex,
        "date_key": date_key,
        "block_index": int(msg.get("block_index") or 0),
        "name": name,
        "description": (msg.get("description") or "").strip(),
        "link": (msg.get("link") or "").strip(),
        "grocy_recipe_id": msg.get("grocy_recipe_id") or None,
        "servings": msg.get("servings") if isinstance(msg.get("servings"), int) else None,
        "suggested_by": chores_ws_api._actor_id(connection),
        "suggested_by_name": _actor_display_name(hass, connection),
        "created_at": dt_util.utcnow().isoformat(),
    }
    suggestions = await _load_menu_suggestions(entry_data)
    suggestions.append(suggestion)
    await _save_menu_suggestions(entry_data, suggestions)
    connection.send_result(msg["id"], {"suggestion": suggestion})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/apply_menu_suggestion",
        vol.Required("uid"): str,
    }
)
@websocket_api.async_response
async def _ws_apply_menu_suggestion(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Commit a pending suggestion into the real meal plan."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not chores_ws_api._has_permission(entry_data, connection, PERMISSION_EDIT_MENU):
        connection.send_error(
            msg["id"],
            "forbidden",
            "You don't have permission to edit the menu - ask someone who does to apply this suggestion.",
        )
        return
    entry = _get_family_hub_entry(hass)
    meal_plan_entity = (entry.options if entry else {}).get(CONF_MEAL_PLAN_ENTITY)
    if not meal_plan_entity:
        connection.send_error(msg["id"], "not_found", "No meal plan to-do list is configured.")
        return
    suggestions = await _load_menu_suggestions(entry_data)
    suggestion = next((s for s in suggestions if s.get("uid") == msg["uid"]), None)
    if suggestion is None:
        connection.send_error(msg["id"], "not_found", "That menu suggestion no longer exists.")
        return
    date_key = suggestion.get("date_key") or ""
    block_index = int(suggestion.get("block_index") or 0)
    payload = _encode_dish_description(
        description=suggestion.get("description") or "",
        link=suggestion.get("link") or "",
        # No color: a suggestion has never had one to propose, and the card's own _parseDishDescription treats a falsy color as "use the theme
        color="",
        block_index=block_index,
        grocy_recipe_id=suggestion.get("grocy_recipe_id"),
        servings=suggestion.get("servings"),
    )
    # Is something already planned for this exact day + block?
    existing_uid = None
    try:
        response = await hass.services.async_call(
            "todo",
            "get_items",
            {"entity_id": meal_plan_entity, "status": ["needs_action", "completed"]},
            blocking=True,
            return_response=True,
        )
        for item in ((response or {}).get(meal_plan_entity) or {}).get("items", []) or []:
            if str(item.get("due") or "")[:10] != date_key:
                continue
            try:
                parsed = json.loads(item.get("description") or "{}")
            except (ValueError, TypeError):
                parsed = {}
            item_block = parsed.get("block") if isinstance(parsed, dict) else None
            if int(item_block or 0) == block_index:
                existing_uid = item.get("uid")
                break
    except Exception as err:  # noqa: BLE001 - a list we can't read just means "add a new item"
        _LOGGER.debug("Family Hub: could not read meal plan %s before applying suggestion: %s", meal_plan_entity, err)

    try:
        if existing_uid:
            await hass.services.async_call(
                "todo",
                "update_item",
                {
                    "entity_id": meal_plan_entity,
                    "item": existing_uid,
                    "rename": suggestion.get("name") or "",
                    "description": payload,
                    "due_date": date_key,
                },
                blocking=True,
            )
        else:
            await hass.services.async_call(
                "todo",
                "add_item",
                {
                    "entity_id": meal_plan_entity,
                    "item": suggestion.get("name") or "",
                    "description": payload,
                    "due_date": date_key,
                },
                blocking=True,
            )
    except Exception as err:  # noqa: BLE001 - surfaced to the caller, suggestion kept for a retry
        _LOGGER.warning("Family Hub: failed to apply menu suggestion to %s: %s", meal_plan_entity, err)
        connection.send_error(msg["id"], "unknown_error", f"Could not update the meal plan: {err}")
        return

    remaining = [s for s in suggestions if s.get("uid") != msg["uid"]]
    await _save_menu_suggestions(entry_data, remaining)
    connection.send_result(msg["id"], {"applied": suggestion, "suggestions": remaining})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/remove_menu_suggestion",
        vol.Required("uid"): str,
    }
)
@websocket_api.async_response
async def _ws_remove_menu_suggestion(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Dismiss (or retract) a pending suggestion without applying it."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    suggestions = await _load_menu_suggestions(entry_data)
    suggestion = next((s for s in suggestions if s.get("uid") == msg["uid"]), None)
    if suggestion is None:
        connection.send_error(msg["id"], "not_found", "That menu suggestion no longer exists.")
        return
    is_own = bool(suggestion.get("suggested_by")) and suggestion.get("suggested_by") == chores_ws_api._actor_id(connection)
    if not is_own and not chores_ws_api._has_permission(entry_data, connection, PERMISSION_EDIT_MENU):
        connection.send_error(
            msg["id"], "forbidden", "You can only remove your own menu suggestions."
        )
        return
    remaining = [s for s in suggestions if s.get("uid") != msg["uid"]]
    await _save_menu_suggestions(entry_data, remaining)
    connection.send_result(msg["id"], {"suggestions": remaining})


# ---------------------------------------------------------------------------
def _coerce_calendar_datetime(value: str, *, is_date_only: bool):
    """Turn one of the card's own ISO-ish strings into a real Python date/datetime object - CalendarEntity.async_create_event/ async_update_event"""
    if is_date_only:
        return date.fromisoformat(value)
    parsed = datetime.fromisoformat(value.replace(" ", "T", 1))
    # give a timed event Home Assistant's own time zone, the same as HA's own calendar service and frontend do.
    if parsed.tzinfo is None:
        get_tz = getattr(dt_util, "get_default_time_zone", None)
        tz = get_tz() if get_tz else dt_util.DEFAULT_TIME_ZONE
        parsed = parsed.replace(tzinfo=tz)
    return parsed


def _build_entity_event_fields(raw: dict) -> dict:
    """Shared by _ws_update_calendar_event and _ws_create_calendar_event -
    see the module comment just above this function for why the
    translation from the card's own flat field names to dtstart/dtend
    exists at all."""
    fields: dict[str, Any] = {}
    if raw.get("summary"):
        fields["summary"] = raw["summary"]
    # 2026.11.1: an empty description is sent on purpose when an edit clears it
    if isinstance(raw.get("description"), str):
        fields["description"] = raw["description"]
    if raw.get("location"):
        fields["location"] = raw["location"]
    if raw.get("start_date_time") and raw.get("end_date_time"):
        fields["dtstart"] = _coerce_calendar_datetime(raw["start_date_time"], is_date_only=False)
        fields["dtend"] = _coerce_calendar_datetime(raw["end_date_time"], is_date_only=False)
    elif raw.get("start_date") and raw.get("end_date"):
        fields["dtstart"] = _coerce_calendar_datetime(raw["start_date"], is_date_only=True)
        fields["dtend"] = _coerce_calendar_datetime(raw["end_date"], is_date_only=True)
    if raw.get("rrule"):
        fields["rrule"] = raw["rrule"]
    return fields


# Calendar event deletion (v1.132.43+, ) Two commands, deliberately split: family-week-calendar-card.js's own _openEventInfo popup calls


@websocket_api.websocket_command({vol.Required("type"): "family_hub/calendar/colors"})
@websocket_api.async_response
async def _ws_get_calendar_colors(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """v1.168.75: {entity_id: "#rrggbb"} for every calendar that has a color
    in Home Assistant (for Google calendars, Google's own color). Settings
    uses it for a newly added calendar and for "Reset to calendar color".
    Read-only, open to any member."""
    connection.send_result(msg["id"], {"colors": _calendar_entity_colors(hass)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/calendar/delete_support",
        vol.Required("entity_id"): str,
    }
)
@websocket_api.async_response
async def _ws_get_calendar_delete_support(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Whether `entity_id` (one of this household's configured calendar people) can have an event deleted from it at all, and if not"""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    entity_id = msg["entity_id"]
    platform = None
    try:
        registry = er.async_get(hass)
        entry = registry.async_get(entity_id)
        if entry is not None:
            platform = entry.platform
    except Exception:  # noqa: BLE001 - the registry lookup is a nice-to-have, not required
        platform = None
    state = hass.states.get(entity_id)
    supported_features = 0
    if state is not None:
        try:
            supported_features = int(state.attributes.get("supported_features") or 0)
        except (TypeError, ValueError):
            supported_features = 0
    supported = bool(supported_features & CALENDAR_ENTITY_FEATURE_DELETE_EVENT)
    # Same bit-check, same state attribute, just the UPDATE_EVENT bit instead of DELETE_EVENT
    update_supported = bool(supported_features & CALENDAR_ENTITY_FEATURE_UPDATE_EVENT)
    # Same bit-check again, CREATE_EVENT this time - what the Add Event modal's own Repeat accordion (family-week-calendar-card.js) gates on
    create_supported = bool(supported_features & CALENDAR_ENTITY_FEATURE_CREATE_EVENT)
    integration_name = CALENDAR_PLATFORM_FRIENDLY_NAMES.get(platform) if platform else None
    if integration_name is None:
        integration_name = platform.replace("_", " ").title() if platform else "your calendar's own app"
    connection.send_result(
        msg["id"],
        {
            "supported": supported,
            "update_supported": update_supported,
            "create_supported": create_supported,
            "platform": platform,
            "integration_name": integration_name,
            # while Home Assistant is still starting (or the calendar's integration is reloading) the entity has no state yet
            "unavailable": state is None or state.state == "unavailable",
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/calendar/delete_event",
        vol.Required("entity_id"): str,
        vol.Required("uid"): str,
        vol.Optional("recurrence_id"): vol.Any(str, None),
        # 2026.11.3: "THISANDFUTURE" deletes this one and every later one in the series (like editing does)
        vol.Optional("recurrence_range"): vol.Any(str, None),
    }
)
@websocket_api.async_response
async def _ws_delete_calendar_event(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The genuinely-enforced half of calendar event deletion - see the section comment above."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not chores_ws_api._has_permission(entry_data, connection, PERMISSION_DELETE_EVENT):
        connection.send_error(
            msg["id"],
            "forbidden",
            "You don't have permission to delete calendar events - ask someone who does.",
        )
        return
    # There is no public `calendar.delete_event` SERVICE to call - confirmed against a live instance's own ha_list_services
    entity = hass.data[DATA_COMPONENT].get_entity(msg["entity_id"])
    if entity is None:
        connection.send_error(msg["id"], "not_found", "That calendar entity isn't available right now.")
        return
    if not entity.supported_features or not (entity.supported_features & CalendarEntityFeature.DELETE_EVENT):
        connection.send_error(msg["id"], "not_supported", "This calendar doesn't support deleting events.")
        return
    try:
        rng = msg.get("recurrence_range") if msg.get("recurrence_range") == "THISANDFUTURE" and msg.get("recurrence_id") else None
        if rng:
            await entity.async_delete_event(msg["uid"], recurrence_id=msg.get("recurrence_id"), recurrence_range=rng)
        else:
            await entity.async_delete_event(msg["uid"], recurrence_id=msg.get("recurrence_id"))
    except Exception as err:  # noqa: BLE001 - surfaced to the caller as-is, nothing here to recover
        _LOGGER.warning("Family Hub: failed to delete calendar event on %s: %s", msg["entity_id"], err)
        connection.send_error(msg["id"], "unknown_error", f"Could not delete this event: {err}")
        return
    connection.send_result(msg["id"], {"deleted": True})


# -------------------------------------------------------------------------- _ws_update_calendar_event


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/calendar/update_event",
        vol.Required("entity_id"): str,
        vol.Required("uid"): str,
        vol.Optional("recurrence_id"): vol.Any(str, None),
        vol.Optional("recurrence_range"): vol.Any(str, None),
        vol.Required("event"): dict,
    }
)
@websocket_api.async_response
async def _ws_update_calendar_event(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Move/edit a single calendar event - see the section comment above."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not chores_ws_api._has_permission(entry_data, connection, PERMISSION_EDIT_EVENT):
        connection.send_error(
            msg["id"],
            "forbidden",
            "You don't have permission to edit calendar events - ask someone who does.",
        )
        return
    raw_event_fields = msg.get("event") or {}
    if not raw_event_fields:
        connection.send_error(msg["id"], "invalid_format", "Nothing to update.")
        return
    # Same "no public service for this" situation as delete above - only reachable via the entity itself, not hass.services.async_call.
    entity = hass.data[DATA_COMPONENT].get_entity(msg["entity_id"])
    if entity is None:
        connection.send_error(msg["id"], "not_found", "That calendar entity isn't available right now.")
        return
    if not entity.supported_features or not (entity.supported_features & CalendarEntityFeature.UPDATE_EVENT):
        connection.send_error(msg["id"], "not_supported", "This calendar doesn't support editing events.")
        return
    try:
        event_fields = _build_entity_event_fields(raw_event_fields)
        await entity.async_update_event(
            msg["uid"],
            event_fields,
            recurrence_id=msg.get("recurrence_id"),
            recurrence_range=msg.get("recurrence_range"),
        )
    except Exception as err:  # noqa: BLE001 - surfaced to the caller as-is, nothing here to recover
        _LOGGER.warning("Family Hub: failed to update calendar event on %s: %s", msg["entity_id"], err)
        connection.send_error(msg["id"], "unknown_error", f"Could not update this event: {err}")
        return
    connection.send_result(msg["id"], {"updated": True})


# -------------------------------------------------------------------------- _ws_move_calendar_event (2026.11.2)
# Moving an event to another calendar: Home Assistant has no "move", so the event is added to the new calendar first
# and only then removed from the old one - if the second step fails the event is on both, never on neither.


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/calendar/move_event",
        vol.Required("from_entity_id"): str,
        vol.Required("to_entity_id"): str,
        vol.Required("uid"): str,
        # a repeating event: just this one (recurrence_id), or this and the following ones (+ THISANDFUTURE); the
        # copy's own rrule rides in `event` when the series moves
        vol.Optional("recurrence_id"): vol.Any(str, None),
        vol.Optional("recurrence_range"): vol.Any(str, None),
        vol.Required("event"): dict,
    }
)
@websocket_api.async_response
async def _ws_move_calendar_event(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Move an event (with any edits made in the same form) from one calendar to another."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not chores_ws_api._has_permission(entry_data, connection, PERMISSION_EDIT_EVENT):
        connection.send_error(msg["id"], "forbidden", "You don't have permission to edit calendar events - ask someone who does.")
        return
    from_id, to_id = msg["from_entity_id"], msg["to_entity_id"]
    if from_id == to_id:
        connection.send_error(msg["id"], "invalid_format", "It's already on that calendar.")
        return
    raw_event_fields = msg.get("event") or {}
    if not raw_event_fields.get("summary"):
        connection.send_error(msg["id"], "invalid_format", "An event needs a title.")
        return
    component = hass.data[DATA_COMPONENT]
    source = component.get_entity(from_id)
    target = component.get_entity(to_id)
    if source is None or target is None:
        connection.send_error(msg["id"], "not_found", "That calendar isn't available right now.")
        return
    if not target.supported_features or not (target.supported_features & CalendarEntityFeature.CREATE_EVENT):
        connection.send_error(msg["id"], "not_supported", "That calendar doesn't support adding events.")
        return
    if not source.supported_features or not (source.supported_features & CalendarEntityFeature.DELETE_EVENT):
        connection.send_error(msg["id"], "not_supported", "Events can't be removed from this calendar, so they can't be moved off it.")
        return
    try:
        event_fields = _build_entity_event_fields(raw_event_fields)
        if "dtstart" not in event_fields:
            connection.send_error(msg["id"], "invalid_format", "An event needs a start and an end.")
            return
        await target.async_create_event(**event_fields)
    except Exception as err:  # noqa: BLE001 - surfaced to the caller as-is; nothing has changed yet
        _LOGGER.warning("Family Hub: failed to move a calendar event to %s: %s", to_id, err)
        connection.send_error(msg["id"], "unknown_error", f"Could not move this event: {err}")
        return
    try:
        await source.async_delete_event(
            msg["uid"], recurrence_id=msg.get("recurrence_id"), recurrence_range=msg.get("recurrence_range")
        )
    except Exception as err:  # noqa: BLE001 - the copy is already on the new calendar; say so plainly
        _LOGGER.warning("Family Hub: moved an event to %s but couldn't remove it from %s: %s", to_id, from_id, err)
        connection.send_error(
            msg["id"], "partly_moved",
            f"It's on the new calendar now, but it couldn't be removed from the old one ({err}). Delete it there.",
        )
        return
    connection.send_result(msg["id"], {"moved": True})


# -------------------------------------------------------------------------- _ws_create_calendar_event - ONLY used for a recurring event


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/calendar/create_event",
        vol.Required("entity_id"): str,
        vol.Required("event"): dict,
    }
)
@websocket_api.async_response
async def _ws_create_calendar_event(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Create a (recurring) calendar event - see the section comment
    above for why this exists alongside the still-unchanged plain
    create_event service call for a non-recurring event."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    raw_event_fields = msg.get("event") or {}
    if not raw_event_fields.get("summary"):
        connection.send_error(msg["id"], "invalid_format", "An event needs a title.")
        return
    entity = hass.data[DATA_COMPONENT].get_entity(msg["entity_id"])
    if entity is None:
        connection.send_error(msg["id"], "not_found", "That calendar entity isn't available right now.")
        return
    if not entity.supported_features or not (entity.supported_features & CalendarEntityFeature.CREATE_EVENT):
        connection.send_error(msg["id"], "not_supported", "This calendar doesn't support adding events.")
        return
    try:
        event_fields = _build_entity_event_fields(raw_event_fields)
        await entity.async_create_event(**event_fields)
    except Exception as err:  # noqa: BLE001 - surfaced to the caller as-is, nothing here to recover
        _LOGGER.warning("Family Hub: failed to create calendar event on %s: %s", msg["entity_id"], err)
        connection.send_error(msg["id"], "unknown_error", f"Could not save this event: {err}")
        return
    connection.send_result(msg["id"], {"created": True})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/list_users"})
@websocket_api.async_response
async def _ws_list_users(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Return the Home Assistant user accounts someone can actually log in as, for the Settings > Screen Saver per-user toggle

    2026.11.2: and the household's Family Hub-only people (no Home Assistant login), marked local: true."""
    users = await people_mod.async_get_users(hass)
    result = sorted(
        (
            dict({"id": u.id, "name": u.name or u.id}, **({"local": True} if getattr(u, "local", False) else {}))
            for u in users
            if not getattr(u, "system_generated", False)
        ),
        key=lambda u: u["name"].lower(),
    )
    connection.send_result(msg["id"], {"users": result})


# -------------------------------------------------------------------------- Family Hub-only people (2026.11.2)


def _people_admin_or_error(connection: websocket_api.ActiveConnection, msg: dict) -> bool:
    if connection.user is not None and connection.user.is_admin:
        return True
    connection.send_error(msg["id"], "forbidden", "Only a Home Assistant admin can add or change people.")
    return False


@websocket_api.websocket_command(
    {vol.Required("type"): "family_hub/people/add_local", vol.Required("name"): str, vol.Optional("child"): bool}
)
@websocket_api.async_response
async def _ws_people_add_local(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Add someone without a Home Assistant login. They become a household member with PIN login turned on (that's how
    they act on a shared screen), and a Child account if `child`."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not _people_admin_or_error(connection, msg):
        return
    name = people_mod.clean_name(msg["name"])
    if not name:
        connection.send_error(msg["id"], "invalid_format", "They need a name.")
        return
    store: Store = entry_data["settings_store"]
    settings = dict(await store.async_load() or {})
    current = people_mod.normalize(settings.get(people_mod.SETTINGS_KEY))
    if len(current) >= people_mod.MAX_LOCAL_PEOPLE:
        connection.send_error(msg["id"], "too_many", "That's as many people without a login as Family Hub can hold.")
        return
    person = {"id": people_mod.new_id(), "name": name}
    settings[people_mod.SETTINGS_KEY] = current + [person]
    # their notifications go to this admin's phone (see _get_user_profiles); the first admin to add someone stays it
    if not settings.get(people_mod.NOTIFY_FROM_KEY) and connection.user is not None:
        settings[people_mod.NOTIFY_FROM_KEY] = connection.user.id
    members = list(settings.get("memberUserIds") or [])
    members.append(person["id"])
    settings["memberUserIds"] = members
    kiosk = list(settings.get("kioskLoginEnabledUserIds") or [])
    kiosk.append(person["id"])
    settings["kioskLoginEnabledUserIds"] = kiosk
    profiles = dict(settings.get("userProfiles") or {})
    profiles[person["id"]] = dict(profiles.get(person["id"]) or {}, isChildAccount=bool(msg.get("child")))
    settings["userProfiles"] = profiles
    await store.async_save(settings)
    connection.send_result(msg["id"], {"person": person, "settings": settings})


@websocket_api.websocket_command(
    {vol.Required("type"): "family_hub/people/rename_local", vol.Required("user_id"): str, vol.Required("name"): str}
)
@websocket_api.async_response
async def _ws_people_rename_local(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not _people_admin_or_error(connection, msg):
        return
    name = people_mod.clean_name(msg["name"])
    if not name:
        connection.send_error(msg["id"], "invalid_format", "They need a name.")
        return
    store: Store = entry_data["settings_store"]
    settings = dict(await store.async_load() or {})
    current = people_mod.normalize(settings.get(people_mod.SETTINGS_KEY))
    if not any(p["id"] == msg["user_id"] for p in current):
        connection.send_error(msg["id"], "not_found", "There's nobody like that without a login.")
        return
    settings[people_mod.SETTINGS_KEY] = [dict(p, name=name) if p["id"] == msg["user_id"] else p for p in current]
    await store.async_save(settings)
    connection.send_result(msg["id"], {"person": {"id": msg["user_id"], "name": name}})


@websocket_api.websocket_command(
    {vol.Required("type"): "family_hub/people/move_to_login", vol.Required("user_id"): str, vol.Required("to_user_id"): str}
)
@websocket_api.async_response
async def _ws_people_move_to_login(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Someone added without a Home Assistant login now has one: everything Family Hub has for them (profile, PIN,
    chores, stars, rewards, routines, goals, timers, Companion, permissions) moves to that login, and they stop being
    a Family Hub-only person. The login must be a real (not system) Home Assistant user who isn't in Family Hub yet."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not _people_admin_or_error(connection, msg):
        return
    old, new = msg["user_id"], msg["to_user_id"]
    store: Store = entry_data["settings_store"]
    settings = dict(await store.async_load() or {})
    current = people_mod.normalize(settings.get(people_mod.SETTINGS_KEY))
    person = next((p for p in current if p["id"] == old), None)
    if person is None:
        connection.send_error(msg["id"], "not_found", "There's nobody like that without a login.")
        return
    ha_user = None if people_mod.is_local(new) else await hass.auth.async_get_user(new)
    if ha_user is None or getattr(ha_user, "system_generated", False):
        connection.send_error(msg["id"], "not_found", "That Home Assistant login wasn't found.")
        return
    if new in (settings.get("memberUserIds") or []):
        connection.send_error(msg["id"], "already_member", "That login is already in Family Hub - remove them from Family Hub first, or pick another login.")
        return
    companion_obj = entry_data.get("companion")
    extra = [companion_obj.store] if companion_obj is not None and getattr(companion_obj, "store", None) is not None else []
    meds_obj = entry_data.get("meds")
    if meds_obj is not None and getattr(meds_obj, "store", None) is not None:
        extra.append(meds_obj.store)
    screen_obj = entry_data.get("screen_time")
    if screen_obj is not None and getattr(screen_obj, "store", None) is not None:
        extra.append(screen_obj.store)
    await people_mod.async_move_to_user(hass, entry_data, old, new, extra_stores=extra)
    # settings: everything already says `new`; they're just not Family Hub-only any more
    settings = dict(await store.async_load() or {})
    settings[people_mod.SETTINGS_KEY] = [p for p in people_mod.normalize(settings.get(people_mod.SETTINGS_KEY)) if p["id"] not in (old, new)]
    members = [u for u in (settings.get("memberUserIds") or []) if u != old]
    if new not in members:
        members.append(new)
    settings["memberUserIds"] = members
    profiles = dict(settings.get("userProfiles") or {})
    profile = dict(profiles.get(new) or {})
    # their own phones from now on, when Home Assistant can tell which are theirs
    if not profile.get("notifyTargets"):
        try:
            detected = await _detect_user_notify_targets(hass, new)
        except Exception:  # noqa: BLE001 - they can still pick their phones in their profile
            detected = []
        if detected:
            profile["notifyTargets"] = detected
    profiles[new] = profile
    settings["userProfiles"] = profiles
    await store.async_save(settings)
    connection.send_result(msg["id"], {"user_id": new, "name": ha_user.name or person["name"], "notify_targets": profile.get("notifyTargets") or []})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/people/remove_local", vol.Required("user_id"): str})
@websocket_api.async_response
async def _ws_people_remove_local(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Take a Family Hub-only person out of the household (their PIN, profile and membership; their history of chores
    and stars stays, like anyone removed from Family Hub)."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    if not _people_admin_or_error(connection, msg):
        return
    uid = msg["user_id"]
    store: Store = entry_data["settings_store"]
    settings = dict(await store.async_load() or {})
    current = people_mod.normalize(settings.get(people_mod.SETTINGS_KEY))
    if not any(p["id"] == uid for p in current):
        connection.send_error(msg["id"], "not_found", "There's nobody like that without a login.")
        return
    settings[people_mod.SETTINGS_KEY] = [p for p in current if p["id"] != uid]
    settings["memberUserIds"] = [u for u in (settings.get("memberUserIds") or []) if u != uid]
    settings["kioskLoginEnabledUserIds"] = [u for u in (settings.get("kioskLoginEnabledUserIds") or []) if u != uid]
    profiles = dict(settings.get("userProfiles") or {})
    profiles.pop(uid, None)
    settings["userProfiles"] = profiles
    await store.async_save(settings)
    try:
        await chores_ws_api.async_set_pin(hass, entry_data, uid, None)
    except Exception as err:  # noqa: BLE001 - the person is gone either way; a stale PIN can't log in as nobody
        _LOGGER.debug("Family Hub: couldn't clear a removed person's PIN: %s", err)
    connection.send_result(msg["id"], {"removed": uid})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/detect_notify_target"})
@websocket_api.async_response
async def _ws_detect_notify_target(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Power the Users tab's "Auto-detect" button: best-effort find
    notify.* target(s) for the CALLER's own login (connection.user.id) via
    person/device_tracker matching (see _detect_user_notify_targets).

    Deliberately only ever resolves the caller's own id - the whole point
    of auto-detect is "here's what we found for the device you're looking
    at Settings on right now"; suggesting a target for someone else's login
    would be a guess Family Hub has no way to safely make (see the "manual
    override always available, never silently assumed" note on the profile
    editor itself).
    """
    user_id = connection.user.id if connection.user else None
    if not user_id:
        connection.send_result(msg["id"], {"targets": []})
        return
    targets = await _detect_user_notify_targets(hass, user_id)
    connection.send_result(msg["id"], {"targets": targets})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_recipes"})
@websocket_api.async_response
async def _ws_get_recipes(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Return the Recipe Box's Store-backed list, plus a "migrated" flag.

    The flag - not just an empty list - is what tells the card (see
    _fetchRecipes in the JS) whether it's safe to treat "nothing here yet"
    as "this household genuinely has zero recipes" versus "this store has
    never been written to, go read the legacy todo.recipe_box list once."
    Without it, deleting every recipe down to zero would look identical to
    an unmigrated store and silently resurrect whatever's still sitting in
    the old to-do list on the next load.
    """
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    store: Store = entry_data["recipes_store"]
    # 2026.11.1.10: a recipe just added in Grocy shows up the next time the Recipe Box loads, not up to a poll later
    last = entry_data.get("grocy_recipe_sync_at")
    if last is None or (dt_util.utcnow() - last).total_seconds() > GROCY_RECIPE_SYNC_ON_OPEN_SECONDS:
        try:
            await asyncio.wait_for(_sync_grocy_recipes_to_recipe_box(hass, _get_family_hub_entry(hass)), timeout=8)
        except Exception:  # noqa: BLE001 - never hold up the Recipe Box over Grocy
            pass
    data = await store.async_load() or {}
    connection.send_result(
        msg["id"], {"recipes": data.get("recipes", []), "migrated": bool(data.get("migrated"))}
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_recipes",
        vol.Required("recipes"): [dict],
        # Grocy recipe ids this card deleted from the Recipe Box on purpose (so they aren't kept below)
        vol.Optional("removed_grocy_ids"): [vol.Any(int, str)],
    }
)
@websocket_api.async_response
async def _ws_set_recipes(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Persist the full Recipe Box list, marking the store migrated."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    store: Store = entry_data["recipes_store"]
    recipes = list(msg["recipes"])
    # A card sends its whole list back, so a Grocy recipe the sync added since that card last loaded would be lost.
    # Keep any recently synced one it doesn't mention (unless it removed that one on purpose).
    try:
        stored = await store.async_load() or {}
        sent_ids = {str(r.get("grocyRecipeId")) for r in recipes if isinstance(r, dict) and r.get("grocyRecipeId") is not None}
        removed = {str(x) for x in (msg.get("removed_grocy_ids") or [])}
        cutoff = dt_util.utcnow() - timedelta(minutes=30)
        for r in stored.get("recipes", []) or []:
            if not isinstance(r, dict) or r.get("grocyRecipeId") is None:
                continue
            gid = str(r.get("grocyRecipeId"))
            synced = dt_util.parse_datetime(str(r.get("syncedAt") or ""))
            if gid in sent_ids or gid in removed or synced is None or synced < cutoff:
                continue
            recipes.append(r)
            sent_ids.add(gid)
        # A card loaded before a Mealie rename or id backfill can still send the old slug or no id.
        sent_by_uid = {r["uid"]: r for r in recipes if isinstance(r, dict) and r.get("uid")}
        sent_by_id = {r["mealieId"]: r for r in recipes if isinstance(r, dict) and r.get("mealieId")}
        sent_by_slug = {r["mealieSlug"]: r for r in recipes if isinstance(r, dict) and r.get("mealieSlug")}
        for r in stored.get("recipes", []) or []:
            if not isinstance(r, dict) or not r.get("mealieSlug"):
                continue
            mid = r.get("mealieId")
            sent = sent_by_id.get(mid) or sent_by_uid.get(r.get("uid")) or sent_by_slug.get(r["mealieSlug"])
            if sent and (not mid or not sent.get("mealieId") or sent["mealieId"] == mid):
                if mid:
                    sent["mealieId"] = mid
                    if sent.get("mealieSlug") != r["mealieSlug"]:
                        sent.update(mealieSlug=r["mealieSlug"], name=r["name"], link=r["link"])
                continue
            synced = dt_util.parse_datetime(str(r.get("syncedAt") or ""))
            if synced is None or synced < cutoff:
                continue
            recipes.append(r)
            sent_by_slug[r["mealieSlug"]] = r
    except Exception:  # noqa: BLE001 - saving what was sent is still right
        pass
    await store.async_save({"recipes": recipes, "migrated": True})
    connection.send_result(msg["id"], {"success": True})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_suggestions"})
@websocket_api.async_response
async def _ws_get_suggestions(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Return Meal Suggestions' Store-backed list, plus a "migrated" flag -
    same reasoning as _ws_get_recipes just above."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    store: Store = entry_data["suggestions_store"]
    data = await store.async_load() or {}
    connection.send_result(
        msg["id"], {"suggestions": data.get("suggestions", []), "migrated": bool(data.get("migrated"))}
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_suggestions",
        vol.Required("suggestions"): [dict],
    }
)
@websocket_api.async_response
async def _ws_set_suggestions(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Persist the full Meal Suggestions list, marking the store migrated -
    same reasoning as _ws_set_recipes just above."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    store: Store = entry_data["suggestions_store"]
    await store.async_save({"suggestions": msg["suggestions"], "migrated": True})
    connection.send_result(msg["id"], {"success": True})


async def _grocy_error_detail(resp) -> str:
    """Best-effort extraction of *why* Grocy rejected a request, for a non-2xx response - Grocy's GenericEntityApiController responds to a validation failure"""
    try:
        body = await resp.json(content_type=None)
    except Exception:  # noqa: BLE001 - a non-JSON error body is common (proxies, PHP fatals)
        return ""
    if not isinstance(body, dict):
        return ""
    detail = body.get("error_message") or body.get("message") or body.get("Message")
    return str(detail).strip() if detail else ""


async def _grocy_http_error(resp, path: str) -> RuntimeError:
    detail = await _grocy_error_detail(resp)
    message = f"Grocy returned HTTP {resp.status} for {path}"
    if detail:
        message += f": {detail}"
    return RuntimeError(message)


def _grocy_session(hass: HomeAssistant, entry: Any):
    """The web session for talking to Grocy. 2026.12.3 (#11): with Configure > Grocy's "Check Grocy's certificate" off, a
    Grocy on HTTPS with its own self-signed certificate works too (every request failed before, so its lists never showed)."""
    options = getattr(entry, "options", None) or {}
    verify = options.get(CONF_GROCY_VERIFY_SSL, True) is not False
    return async_get_clientsession(hass) if verify else async_get_clientsession(hass, verify_ssl=False)


async def _grocy_api_get(session, url: str, api_key: str, path: str):
    """GET a Grocy REST API path (e.g. '/api/objects/recipes/5') and return the parsed JSON body."""
    async with session.get(
        f"{url}{path}",
        headers={"GROCY-API-KEY": api_key},
        timeout=aiohttp.ClientTimeout(total=10),
    ) as resp:
        if resp.status != 200:
            raise await _grocy_http_error(resp, path)
        return await resp.json(content_type=None)


async def _grocy_api_post(session, url: str, api_key: str, path: str, body: dict | None = None):
    """POST to a Grocy REST API path - either an action endpoint like '/api/recipes/5/add-not-fulfilled-products-to-shoppinglist'"""
    async with session.post(
        f"{url}{path}",
        headers={"GROCY-API-KEY": api_key, "Content-Type": "application/json"},
        json=body or {},
        timeout=aiohttp.ClientTimeout(total=10),
    ) as resp:
        if resp.status not in (200, 204):
            raise await _grocy_http_error(resp, path)
        if resp.status == 204:
            return None
        try:
            return await resp.json(content_type=None)
        except (ValueError, TypeError):
            return None


async def _grocy_api_put(session, url: str, api_key: str, path: str, body: dict | None = None):
    """PUT to a Grocy REST API path - used for editing an existing generic entity object, e.g. '/api/objects/quantity_unit_conversions/5'"""
    async with session.put(
        f"{url}{path}",
        headers={"GROCY-API-KEY": api_key, "Content-Type": "application/json"},
        json=body or {},
        timeout=aiohttp.ClientTimeout(total=10),
    ) as resp:
        if resp.status not in (200, 204):
            raise await _grocy_http_error(resp, path)
        if resp.status == 204:
            return None
        try:
            return await resp.json(content_type=None)
        except (ValueError, TypeError):
            return None


async def _grocy_api_delete(session, url: str, api_key: str, path: str):
    """DELETE a Grocy REST API path, e.g. '/api/objects/shopping_list/5'
    (GenericEntityApiController::DeleteObject, which responds 204 with no
    body on success). Same raise-on-non-2xx convention as _grocy_api_get/
    _grocy_api_post/_grocy_api_put - callers wrap this in a try/except.
    """
    async with session.delete(
        f"{url}{path}",
        headers={"GROCY-API-KEY": api_key},
        timeout=aiohttp.ClientTimeout(total=10),
    ) as resp:
        if resp.status not in (200, 204):
            raise await _grocy_http_error(resp, path)


async def _grocy_api_upload_file(
    session, url: str, api_key: str, group: str, file_name: str, data: bytes, content_type: str | None = None
) -> None:
    """PUT raw file bytes to Grocy's file storage (FilesApiController::
    UploadFile) - e.g. group="recipepictures" for a recipe's photo. Grocy
    expects the *filename itself* base64-encoded as the URL path segment
    (it decodes + validates that server-side), NOT the file contents - the
    body of the request is the raw bytes, no multipart/form wrapping.

    Grocy opens the destination file with PHP's 'xb' (exclusive create)
    mode, so re-uploading the exact same filename a second time fails
    outright rather than overwriting - callers should pick a filename
    that's unique per use (e.g. embedding the recipe id), and treat a
    failure here as recoverable/non-fatal rather than retryable as-is.
    """
    b64name = base64.b64encode(file_name.encode()).decode()
    async with session.put(
        f"{url}/api/files/{group}/{quote(b64name, safe='')}",
        headers={"GROCY-API-KEY": api_key, "Content-Type": content_type or "application/octet-stream"},
        data=data,
        timeout=aiohttp.ClientTimeout(total=20),
    ) as resp:
        if resp.status not in (200, 204):
            raise RuntimeError(f"Grocy returned HTTP {resp.status} uploading {file_name}")


async def _grocy_api_get_file_bytes(
    session, url: str, api_key: str, group: str, file_name: str
) -> tuple[bytes, str | None]:
    """GET raw file bytes back out of Grocy's file storage (mirrors _grocy_api_upload_file's PUT, same base64-encoded-filename-in-the-URL convention)"""
    b64name = base64.b64encode(file_name.encode()).decode()
    async with session.get(
        f"{url}/api/files/{group}/{quote(b64name, safe='')}",
        headers={"GROCY-API-KEY": api_key},
        timeout=aiohttp.ClientTimeout(total=20),
    ) as resp:
        if resp.status != 200:
            raise RuntimeError(f"Grocy returned HTTP {resp.status} downloading {file_name}")
        data = await resp.read()
        return data, resp.headers.get("Content-Type")


def _guess_image_extension(image_url: str, content_type: str | None) -> str:
    """Best-effort file extension for a fetched recipe photo, preferring
    the HTTP response's Content-Type over the URL's own path (a CDN URL
    often has no extension, or a misleading one, e.g. a query-string-only
    image endpoint)."""
    ct = (content_type or "").lower()
    if "png" in ct:
        return ".png"
    if "webp" in ct:
        return ".webp"
    if "gif" in ct:
        return ".gif"
    if "jpeg" in ct or "jpg" in ct:
        return ".jpg"
    path = urlsplit(image_url).path.lower()
    for ext in (".jpg", ".jpeg", ".png", ".webp", ".gif"):
        if path.endswith(ext):
            return ".jpg" if ext == ".jpeg" else ext
    return ".jpg"


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_grocy_recipes"})
@websocket_api.async_response
async def _ws_get_grocy_recipes(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Fetch the recipe list from a self-hosted Grocy instance for the Meal
    Suggestions box's "Add from Grocy" picker (see CONF_GROCY_URL/
    CONF_GROCY_API_KEY - set via Settings > Devices & Services > Family Hub
    > Configure > Grocy, not the card).

    Only name + a link back to the recipe in Grocy are returned -
    ingredients/instructions stay in Grocy rather than being duplicated into
    Family Hub's own storage, matching what the card actually does with
    them (adds a suggestion with a name and an optional "open in Grocy"
    link, same as any hand-typed suggestion).

    Result shape is always `{"configured": bool, "recipes": [...], "error"?:
    str}` - never an error response - so the card can render a friendly
    empty/error state in the picker instead of a raised exception.
    """
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "recipes": []})
        return

    session = _grocy_session(hass, entry)
    try:
        async with session.get(
            f"{url}/api/objects/recipes",
            headers={"GROCY-API-KEY": api_key},
            timeout=aiohttp.ClientTimeout(total=10),
        ) as resp:
            if resp.status != 200:
                connection.send_result(
                    msg["id"],
                    {
                        "configured": True,
                        "recipes": [],
                        "error": f"Grocy returned HTTP {resp.status}",
                    },
                )
                return
            data = await resp.json(content_type=None)
    except Exception as err:  # noqa: BLE001 - surface a friendly error, don't crash the dashboard
        connection.send_result(
            msg["id"], {"configured": True, "recipes": [], "error": str(err)}
        )
        return

    recipes = []
    for item in data if isinstance(data, list) else []:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "").strip()
        recipe_id = item.get("id")
        if not name or recipe_id is None:
            continue
        # Grocy's own frontend route for a recipe page is singular (/recipe/{id}) even though the API list endpoint above is plural
        recipes.append({"id": recipe_id, "name": name, "link": f"{url}/recipe/{recipe_id}"})
    recipes.sort(key=lambda r: r["name"].lower())
    connection.send_result(msg["id"], {"configured": True, "recipes": recipes})


async def _sync_grocy_recipes_to_recipe_box(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """"Grocy recipes should always sync to the recipe box -
    a user should not have to 'import a recipe' using the 'Add from Grocy'
    button, it should just always be there and always work and always stay
    updated." Called from _poll (every poll_minutes, plus once at startup -
    see async_setup_entry) so a recipe added or renamed in Grocy shows up
    in the Recipe Box on its own, no button press required.

    Writes the exact same "just a name + a link back to Grocy" shape the
    manual Add-from-Grocy picker has always written (see the JS's own
    _upsertDish) - ingredients/instructions are still never duplicated in,
    they stay fetched on demand by the Recipe Viewer via
    get_grocy_recipe_detail, completely unchanged by this.

    Matching is by grocyRecipeId, not name - a household may have already
    renamed their own Recipe Box copy of a Grocy recipe, and this must
    never stomp on that. A recipe whose grocyRecipeId isn't seen among
    Grocy's own list only has its name/link touched (kept in step with
    Grocy); everything else about it - rating, category, image,
    description - is the household's own and is never overwritten here. A
    Grocy recipe with no existing match gets a brand new Recipe Box entry,
    unrated (see the v143+ "recipes come in hearted" bug fix - this must
    start unrated same as the manual picker does). A Recipe Box entry
    whose Grocy recipe has since been deleted is deliberately left alone -
    this only ever adds/updates, never deletes, same caution every other
    sync job in this file (_sync_standard_unit_conversions) already
    follows.

    Best-effort and silent: an unconfigured or unreachable Grocy is a
    normal, common state (most poll cycles, for a household that hasn't
    set Grocy up at all) - this must never raise or block the rest of
    _poll's own work over it.
    """
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        return False
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        return False
    # 2026.11.1.10: remembered so opening the Recipe Box can sync right away when it's been a while (see _ws_get_recipes)
    entry_data["grocy_recipe_sync_at"] = dt_util.utcnow()

    session = _grocy_session(hass, entry)
    try:
        async with session.get(
            f"{url}/api/objects/recipes",
            headers={"GROCY-API-KEY": api_key},
            timeout=aiohttp.ClientTimeout(total=10),
        ) as resp:
            if resp.status != 200:
                return False
            data = await resp.json(content_type=None)
    except Exception:  # noqa: BLE001 - best-effort background sync, never raise
        return False

    grocy_recipes = []
    for item in data if isinstance(data, list) else []:
        if not isinstance(item, dict):
            continue
        name = str(item.get("name") or "").strip()
        recipe_id = item.get("id")
        if not name or recipe_id is None:
            continue
        # Grocy keeps its own meal plan as hidden "recipes" (type mealplan-day / mealplan-week / mealplan-shadow, negative ids) - not real recipes
        if str(item.get("type") or "normal") != "normal":
            continue
        try:
            if int(recipe_id) < 0:
                continue
        except (TypeError, ValueError):
            pass
        grocy_recipes.append({"id": recipe_id, "name": name, "link": f"{url}/recipe/{recipe_id}"})
    if not grocy_recipes:
        return False

    store: Store = entry_data["recipes_store"]
    stored = await store.async_load() or {}
    if not stored.get("migrated"):
        # The Recipe Box store hasn't run its own one-time legacy todo.
        return False
    recipe_list = list(stored.get("recipes", []))
    by_grocy_id = {
        r.get("grocyRecipeId"): r
        for r in recipe_list
        if isinstance(r, dict) and r.get("grocyRecipeId") is not None
    }
    changed = False
    for g in grocy_recipes:
        existing = by_grocy_id.get(g["id"])
        if existing is None:
            recipe_list.append(
                {
                    "uid": f"rcp_{uuid.uuid4().hex[:12]}",
                    "name": g["name"],
                    "description": "",
                    "link": g["link"],
                    "rating": None,
                    "grocyRecipeId": g["id"],
                    "category": "",
                    "image": "",
                    # when the sync added it - set_recipes keeps a freshly synced recipe a card hadn't loaded yet (see _ws_set_recipes)
                    "syncedAt": dt_util.utcnow().isoformat(),
                }
            )
            changed = True
        elif existing.get("name") != g["name"] or existing.get("link") != g["link"]:
            existing["name"] = g["name"]
            existing["link"] = g["link"]
            changed = True
    if changed:
        await store.async_save({"recipes": recipe_list, "migrated": True})
    return changed


GROCY_RECIPE_SYNC_ON_OPEN_SECONDS = 45


def _format_grocy_ingredient_amount(pos: dict, unit: dict) -> str:
    """Turn a recipes_pos row + its resolved quantity_unit into a display
    string like "500 g" or "2 cloves" - or the recipe's own free-text
    "variable_amount" (e.g. "to taste") when that's set instead of a
    numeric amount, matching how Grocy's own recipe view chooses between
    the two.
    """
    variable_amount = str(pos.get("variable_amount") or "").strip()
    if variable_amount:
        return variable_amount

    try:
        amount = float(pos.get("amount") or 0)
    except (TypeError, ValueError):
        amount = 0
    amount_str = str(int(amount)) if amount == int(amount) else str(amount)
    unit_name = (unit.get("name_plural") or unit.get("name")) if amount != 1 else unit.get("name")
    unit_name = str(unit_name or "").strip()
    return f"{amount_str} {unit_name}".strip()


# A recipe imported via family_hub/parse_recipe_url that had a published prep/cook time gets it baked into the created Grocy recipe's
_RECIPE_PREP_TIME_RE = re.compile(r"<strong>Prep:</strong>\s*([^<&]+)", re.IGNORECASE)
_RECIPE_COOK_TIME_RE = re.compile(r"<strong>Cook:</strong>\s*([^<&]+)", re.IGNORECASE)


async def _fetch_one_grocy_recipe_detail(
    session, url: str, api_key: str, recipe_id: int, get_products_units
) -> tuple[dict | None, str | None]:
    """Fetches and assembles ONE recipe's full detail - instructions and a resolved ingredients list - shared by both `_ws_get_grocy_recipe_detail` (a single recipe"""
    try:
        recipe = await _grocy_api_get(session, url, api_key, f"/api/objects/recipes/{recipe_id}")
    except Exception as err:  # noqa: BLE001 - surface a friendly error, don't crash the dashboard
        return None, str(err)

    if not isinstance(recipe, dict) or not recipe.get("name"):
        return None, "Recipe not found in Grocy"

    # Only fetch the rest once the recipe itself is confirmed to exist
    try:
        positions = await _grocy_api_get(
            session, url, api_key, f"/api/objects/recipes_pos?query[]=recipe_id={recipe_id}"
        )
        products_by_id, units_by_id = await get_products_units()
    except Exception as err:  # noqa: BLE001 - surface a friendly error, don't crash the dashboard
        return None, str(err)

    ingredients = []
    for pos in positions if isinstance(positions, list) else []:
        if not isinstance(pos, dict):
            continue
        product = products_by_id.get(pos.get("product_id"), {})
        unit = units_by_id.get(pos.get("qu_id"), {})
        variable_amount = str(pos.get("variable_amount") or "").strip()
        amount_value = None
        if not variable_amount:
            try:
                amount_value = float(pos.get("amount") or 0)
            except (TypeError, ValueError):
                amount_value = 0.0
        ingredients.append({
            # Pre-formatted display string, unchanged from before this feature - anything not aware of live scaling can keep using this as-is.
            "amount": _format_grocy_ingredient_amount(pos, unit),
            "product": str(product.get("name") or "").strip(),
            "note": str(pos.get("note") or "").strip(),
            "group": str(pos.get("ingredient_group") or "").strip(),
            # Raw fields for the Recipe Viewer's live servings scaler () to recompute "amount" client-side against a different serving count
            "amount_value": amount_value,
            "unit_name": str(unit.get("name") or "").strip(),
            "unit_name_plural": str(unit.get("name_plural") or unit.get("name") or "").strip(),
            "variable_amount": variable_amount,
            # Raw ids, additive for the recipe editor (/#ingredient-editor) to prefill an editable row keyed the same way the import review screen's own
            "product_id": pos.get("product_id"),
            "qu_id": pos.get("qu_id"),
            # surfaced purely as informational metadata - "don't count toward stock" (_ws_create_grocy_recipe's not_check_stock
            "not_check_stock_fulfillment": bool(pos.get("not_check_stock_fulfillment")),
        })

    # The recipe's photo (see _ws_create_grocy_recipe's picture upload and picture_file_name write) lives entirely inside Grocy's own file
    image_data_url = None
    picture_file_name = str(recipe.get("picture_file_name") or "").strip()
    if picture_file_name:
        try:
            image_bytes, content_type = await _grocy_api_get_file_bytes(
                session, url, api_key, "recipepictures", picture_file_name
            )
            # A generous but bounded cap - this gets base64-embedded in the websocket response (~33% larger than the raw bytes)
            if len(image_bytes) <= 5 * 1024 * 1024:
                b64_image = base64.b64encode(image_bytes).decode()
                image_data_url = f"data:{content_type or 'image/jpeg'};base64,{b64_image}"
            else:
                _LOGGER.warning(
                    "Family Hub: recipe %s's photo (%s) is %d bytes, over the 5 MB "
                    "embed cap - not showing it in the card",
                    recipe_id, picture_file_name, len(image_bytes),
                )
        except Exception as err:  # noqa: BLE001 - non-fatal, see comment above -
            # but still worth a log line since this used to fail completely silently
            _LOGGER.warning(
                "Family Hub: couldn't fetch recipe %s's photo (%s) from Grocy: %s",
                recipe_id, picture_file_name, err,
            )
            image_data_url = None

    servings = recipe.get("desired_servings") or recipe.get("base_servings") or 1
    try:
        base_servings = float(recipe.get("base_servings") or servings or 1)
    except (TypeError, ValueError):
        base_servings = 1.0
    if base_servings <= 0:
        base_servings = 1.0
    description_html = recipe.get("description") or ""
    prep_match = _RECIPE_PREP_TIME_RE.search(description_html)
    cook_match = _RECIPE_COOK_TIME_RE.search(description_html)
    prep_time = prep_match.group(1).strip() if prep_match else ""
    cook_time = cook_match.group(1).strip() if cook_match else ""
    # Only sum the two into a total when both are present AND both parse cleanly back into minutes - if either is missing
    total_time = ""
    if prep_time and cook_time:
        prep_minutes = _friendly_duration_to_minutes(prep_time)
        cook_minutes = _friendly_duration_to_minutes(cook_time)
        if prep_minutes is not None and cook_minutes is not None:
            total_time = _minutes_to_friendly_duration(prep_minutes + cook_minutes)
    detail = {
        "id": recipe_id,
        "name": str(recipe.get("name") or "").strip(),
        # Grocy stores this as HTML (already sanitized by Grocy's own
        # HTMLPurifier on save) - rendered directly in the card's viewer.
        "description": description_html,
        # Parsed back out of the description above (see the regexes' own
        # comment) - "" when this recipe has neither line.
        "prep_time": prep_time,
        "cook_time": cook_time,
        # Sum of the two above, only when both are present and parseable -
        # see the comment where this is computed. "" otherwise.
        "total_time": total_time,
        "servings": servings,
        # The serving count the ingredient amounts above are actually calibrated for (Grocy's own "base_servings" on the recipe)
        "base_servings": base_servings,
        "link": f"{url}/recipe/{recipe_id}",
        "ingredients": ingredients,
        "image": image_data_url,
    }
    return detail, None


def _make_grocy_products_units_loader(session, url: str, api_key: str):
    """Returns an async `() -> (products_by_id, units_by_id)` closure that fetches Grocy's products/quantity_units lists on its FIRST call and caches the result for"""
    cache: list = []
    lock = asyncio.Lock()

    async def load():
        if not cache:
            async with lock:
                if not cache:  # re-check: another task may have filled it while this one waited on the lock
                    products = await _grocy_api_get(session, url, api_key, "/api/objects/products")
                    quantity_units = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_units")
                    products_by_id = {p["id"]: p for p in products if isinstance(p, dict) and "id" in p}
                    units_by_id = {u["id"]: u for u in quantity_units if isinstance(u, dict) and "id" in u}
                    cache.append((products_by_id, units_by_id))
        return cache[0]

    return load


def _plain_entry_data(hass: HomeAssistant) -> dict | None:
    try:
        entry = _get_family_hub_entry(hass)
        entry_id = getattr(entry, "entry_id", None)
        return hass.data.get(DOMAIN, {}).get("entries", {}).get(entry_id) if entry_id else None
    except Exception:  # noqa: BLE001 - plain ingredients are extra; never fail a recipe call over them
        return None


async def _plain_ingredients_all(entry_data: dict | None) -> dict[str, list[str]]:
    """{recipe id: [ingredient lines]} - a Grocy recipe's ingredients that aren't linked to a Grocy product (2026.11.1.9)"""
    store = (entry_data or {}).get("recipe_plain_ingredients_store")
    if store is None:
        return {}
    data = await store.async_load() or {}
    recipes = data.get("recipes") if isinstance(data, dict) else None
    return recipes if isinstance(recipes, dict) else {}


def _plain_item(x: Any) -> dict | None:
    """One unlinked ingredient as {"text", "group"} - accepts a plain string (as stored before sections) or a dict"""
    if isinstance(x, dict):
        text = str(x.get("text") or x.get("raw") or "").strip()
        group = str(x.get("group") or "").strip()
    else:
        text, group = str(x or "").strip(), ""
    return {"text": text, "group": group} if text else None


def _plain_lines_from(msg: dict) -> list[dict]:
    """The unlinked lines of a create/update: everything sent as plain, plus rows without a Grocy product"""
    out = [_plain_item(x) for x in (msg.get("plain_ingredients") or [])]
    out += [_plain_item({"text": ing.get("raw"), "group": ing.get("group")}) for ing in msg.get("ingredients") or [] if not ing.get("product_id")]
    return [x for x in out if x]


async def _plain_ingredients_set(entry_data: dict | None, recipe_id: Any, lines: list | None) -> None:
    store = (entry_data or {}).get("recipe_plain_ingredients_store")
    if store is None:
        return
    recipes = dict(await _plain_ingredients_all(entry_data))
    # a line without a section is stored as plain text, the same as before sections existed
    clean = [x if x["group"] else x["text"] for x in (_plain_item(y) for y in (lines or [])) if x]
    if clean:
        recipes[str(recipe_id)] = clean
    else:
        recipes.pop(str(recipe_id), None)
    await store.async_save({"recipes": recipes})


def _with_plain_ingredients(detail: dict | None, lines: list | None) -> dict | None:
    """Adds the recipe's unlinked ingredients to its ingredient list, as plain lines (no amount to scale) - each one
    after the last ingredient of its own section when it has one, so the sections stay together"""
    if not detail or not lines:
        return detail
    ingredients = list(detail.get("ingredients") or [])
    for item in (_plain_item(x) for x in lines):
        if not item:
            continue
        row = {
            "amount": "", "product": item["text"], "note": "", "group": item["group"], "amount_value": None, "unit_name": "",
            "unit_name_plural": "", "variable_amount": "", "product_id": None, "qu_id": None,
            "not_check_stock_fulfillment": True, "plain": True,
        }
        last = max((i for i, ing in enumerate(ingredients) if (ing.get("group") or "") == item["group"]), default=None)
        if last is None:
            ingredients.append(row)
        else:
            ingredients.insert(last + 1, row)
    detail = dict(detail)
    detail["ingredients"] = ingredients
    return detail


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/get_grocy_recipe_detail",
        vol.Required("recipe_id"): vol.Coerce(int),
    }
)
@websocket_api.async_response
async def _ws_get_grocy_recipe_detail(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Fetch a single recipe's full detail - instructions and a resolved ingredients list - for the card's Recipe Viewer"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "recipe": None})
        return

    session = _grocy_session(hass, entry)
    detail, error = await _fetch_one_grocy_recipe_detail(
        session, url, api_key, msg["recipe_id"], _make_grocy_products_units_loader(session, url, api_key)
    )
    if error is not None:
        connection.send_result(msg["id"], {"configured": True, "recipe": None, "error": error})
        return
    plain = (await _plain_ingredients_all(_plain_entry_data(hass))).get(str(msg["recipe_id"]))
    connection.send_result(msg["id"], {"configured": True, "recipe": _with_plain_ingredients(detail, plain)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/get_grocy_recipe_details",
        vol.Required("recipe_ids"): [vol.Coerce(int)],
    }
)
@websocket_api.async_response
async def _ws_get_grocy_recipe_details(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """batch counterpart to `_ws_get_grocy_recipe_detail` above, for the Recipe Viewer's multi-recipe tabs"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "recipes": {}, "errors": {}})
        return

    # De-duplicate while preserving first-seen order - a meal block could in principle list the same recipe id twice
    recipe_ids: list[int] = []
    for rid in msg["recipe_ids"]:
        if rid not in recipe_ids:
            recipe_ids.append(rid)

    session = _grocy_session(hass, entry)
    # One shared, lazily-fetched-once loader for every recipe in this batch (see `_make_grocy_products_units_loader`'s own docstring)
    get_products_units = _make_grocy_products_units_loader(session, url, api_key)
    results = await asyncio.gather(
        *(
            _fetch_one_grocy_recipe_detail(session, url, api_key, rid, get_products_units)
            for rid in recipe_ids
        )
    )

    recipes: dict[str, dict] = {}
    errors: dict[str, str] = {}
    plain_all = await _plain_ingredients_all(_plain_entry_data(hass))
    for rid, (detail, error) in zip(recipe_ids, results):
        if error is not None:
            errors[str(rid)] = error
        else:
            recipes[str(rid)] = _with_plain_ingredients(detail, plain_all.get(str(rid)))
    connection.send_result(msg["id"], {"configured": True, "recipes": recipes, "errors": errors})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_grocy_recipe_ingredient_index"})
@websocket_api.async_response
async def _ws_get_grocy_recipe_ingredient_index(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """2026.12.4 (#61): {recipe id: [ingredient words]} for every Grocy recipe, so the Recipe Box (and Pick a Recipe) can
    search by ingredient - "capsicum" finds every recipe that uses it. Three Grocy calls for the whole box: the
    recipes' ingredient rows, the products they point at, and Family Hub's own unlinked ingredient lines."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "recipes": {}})
        return
    session = _grocy_session(hass, entry)
    try:
        positions = await _grocy_api_get(session, url, api_key, "/api/objects/recipes_pos")
        products = await _grocy_api_get(session, url, api_key, "/api/objects/products")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "recipes": {}, "error": str(err)})
        return
    names = {p.get("id"): str(p.get("name") or "").strip() for p in (products if isinstance(products, list) else []) if isinstance(p, dict)}
    index: dict[str, list[str]] = {}
    for pos in positions if isinstance(positions, list) else []:
        if not isinstance(pos, dict) or pos.get("recipe_id") is None:
            continue
        words = [names.get(pos.get("product_id")) or "", str(pos.get("note") or "").strip(), str(pos.get("ingredient_group") or "").strip()]
        bucket = index.setdefault(str(pos["recipe_id"]), [])
        bucket.extend(w for w in words if w and w not in bucket)
    for rid, lines in (await _plain_ingredients_all(_plain_entry_data(hass))).items():
        bucket = index.setdefault(str(rid), [])
        for line in lines or []:
            item = _plain_item(line)
            if item and item["text"] not in bucket:
                bucket.append(item["text"])
    connection.send_result(msg["id"], {"configured": True, "recipes": index})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/delete_grocy_recipe",
        vol.Required("recipe_id"): vol.Coerce(int),
    }
)
@websocket_api.async_response
async def _ws_delete_grocy_recipe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Delete a recipe from Grocy outright (DELETE /api/objects/recipes/{id}) - the other half of Recipe Box deletion for a dish that was imported from Grocy"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    session = _grocy_session(hass, entry)
    await _plain_ingredients_set(_plain_entry_data(hass), msg["recipe_id"], None)
    try:
        await _grocy_api_delete(session, url, api_key, f"/api/objects/recipes/{msg['recipe_id']}")
    except Exception as err:  # noqa: BLE001
        if "HTTP 404" in str(err):
            connection.send_result(msg["id"], {"configured": True, "success": True})
            return
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


async def _load_grocery_pushed_week(entry_data: dict, week_start: str) -> set[int]:
    """Return the set of Grocy recipe ids already pushed for this planning week (ISO date of that week's Sunday/Monday, whatever the card uses as its week key)"""
    store: Store = entry_data["grocery_pushed_store"]
    data: dict = await store.async_load() or {}
    return set(data.get(week_start) or [])


async def _mark_grocery_pushed(entry_data: dict, week_start: str, recipe_ids) -> None:
    store: Store = entry_data["grocery_pushed_store"]
    data: dict = await store.async_load() or {}
    existing = set(data.get(week_start) or [])
    existing.update(recipe_ids)
    data[week_start] = sorted(existing)
    await store.async_save(data)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/get_grocery_list_status",
        vol.Required("week_start"): str,
        vol.Required("recipe_ids"): [vol.Coerce(int)],
    }
)
@websocket_api.async_response
async def _ws_get_grocery_list_status(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Report which of this week's distinct Grocy recipes have already had
    their ingredients pushed onto Grocy's shopping list, so the card can
    show "Added" vs "Not added yet" per meal before the person taps
    anything - see _openGroceryList in the JS."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    pushed = await _load_grocery_pushed_week(entry_data, msg["week_start"])
    connection.send_result(msg["id"], {"pushed_recipe_ids": sorted(pushed)})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/push_grocery_list",
        vol.Required("week_start"): str,
        vol.Required("recipe_ids"): [vol.Coerce(int)],
        vol.Optional("force", default=False): bool,
        vol.Optional("servings_overrides", default={}): dict,
    }
)
@websocket_api.async_response
async def _ws_push_grocery_list(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Push a batch of Grocy-sourced recipes' missing ingredients onto Grocy's own shopping list"""
    entry_data = _get_family_hub_entry_data(hass)
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "results": []})
        return

    week_start = msg["week_start"]
    force = msg["force"]
    servings_overrides = msg["servings_overrides"]
    already_pushed = (
        set() if entry_data is None else await _load_grocery_pushed_week(entry_data, week_start)
    )

    session = _grocy_session(hass, entry)
    results = []
    newly_pushed = []
    # Sequential on purpose - see the docstring above for why.
    for recipe_id in sorted(set(msg["recipe_ids"])):
        if not force and recipe_id in already_pushed:
            results.append({"recipe_id": recipe_id, "success": True, "skipped": True})
            continue
        desired_servings = servings_overrides.get(str(recipe_id))
        try:
            if desired_servings:
                await _grocy_api_put(
                    session, url, api_key, f"/api/objects/recipes/{recipe_id}", {"desired_servings": desired_servings}
                )
            await _grocy_api_post(
                session, url, api_key, f"/api/recipes/{recipe_id}/add-not-fulfilled-products-to-shoppinglist"
            )
            results.append({"recipe_id": recipe_id, "success": True, "skipped": False})
            newly_pushed.append(recipe_id)
        except Exception as err:  # noqa: BLE001 - one bad recipe must not block the rest
            results.append({"recipe_id": recipe_id, "success": False, "error": str(err)})

    if entry_data is not None and newly_pushed:
        await _mark_grocery_pushed(entry_data, week_start, newly_pushed)

    # Polish pass: Grocy just wrote each pushed recipe's missing ingredients onto the shopping list in their own *stock* unit
    unit_adjustments = 0
    if newly_pushed:
        product_ids: set[int] = set()
        for recipe_id in newly_pushed:
            try:
                positions = await _grocy_api_get(
                    session, url, api_key, f"/api/objects/recipes_pos?query[]=recipe_id={recipe_id}"
                )
            except Exception:  # noqa: BLE001 - see comment above
                continue
            for pos in positions if isinstance(positions, list) else []:
                if isinstance(pos, dict) and pos.get("product_id"):
                    product_ids.add(pos["product_id"])
        if product_ids:
            unit_adjustments = await _round_up_shopping_list_amounts_to_purchase_units(
                session, url, api_key, product_ids
            )

    connection.send_result(
        msg["id"], {"configured": True, "results": results, "unit_adjustments": unit_adjustments}
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/consume_grocy_recipe",
        vol.Required("recipe_id"): vol.Coerce(int),
        vol.Optional("servings"): vol.Coerce(int),
    }
)
@websocket_api.async_response
async def _ws_consume_grocy_recipe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """"I made this" button (Recipe Viewer) - calls Grocy's own POST
    /api/recipes/{id}/consume (RecipesApiController::Consume), which is a
    real stock transaction: it deducts every ingredient's recipes_pos
    amount from Grocy stock (whatever's actually in stock if a product is
    only partially available - it doesn't error out or roll back for a
    partial match), the exact same effect as clicking "Consume all
    ingredients needed" on the recipe's own page in Grocy. There's no
    "undo" here beyond manually re-adding stock in Grocy afterward, so this
    is meant to be a deliberate tap, not something fired automatically when
    a planned meal's day arrives.

    An optional "servings" (the Recipe Viewer's own scaler value, when it
    differs from the recipe's last-saved desired_servings) updates the
    recipe's desired_servings in Grocy immediately before consuming - same
    "persist it, then act" pattern _ws_push_grocery_list uses before its
    own add-not-fulfilled-products call, since Grocy computes every
    ingredient's needed amount off desired_servings/base_servings and that
    ratio lives on the recipe row itself, not as a parameter of /consume.
    """
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    recipe_id = msg["recipe_id"]
    servings = msg.get("servings")
    session = _grocy_session(hass, entry)
    try:
        if servings:
            await _grocy_api_put(
                session, url, api_key, f"/api/objects/recipes/{recipe_id}", {"desired_servings": servings}
            )
        await _grocy_api_post(session, url, api_key, f"/api/recipes/{recipe_id}/consume")
    except Exception as err:  # noqa: BLE001 - surfaced to the card as a friendly error string
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


def _format_shopping_list_amount(amount: float, qu: dict | None) -> str:
    """Turn a shopping_list row's amount + its resolved quantity_unit into a
    display string like "2 lbs" - same singular/plural + integer-trim
    convention as _format_grocy_ingredient_amount above, just without the
    recipe-position-specific "variable_amount" free-text case (the shopping
    list itself has no equivalent field)."""
    amount_str = str(int(amount)) if amount == int(amount) else str(amount)
    if not qu:
        return amount_str
    unit_name = (qu.get("name_plural") or qu.get("name")) if amount != 1 else qu.get("name")
    unit_name = str(unit_name or "").strip()
    return f"{amount_str} {unit_name}".strip()


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/get_grocy_shopping_list",
        vol.Optional("list_id", default=1): vol.Coerce(int),
    }
)
@websocket_api.async_response
async def _ws_get_grocy_shopping_list(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Fetch one of Grocy's shopping lists (list_id, default 1 - the same default list _ws_push_grocery_list adds recipe ingredients to) for the card's in-card Grocy"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "items": []})
        return

    list_id = msg.get("list_id", 1)
    session = _grocy_session(hass, entry)
    try:
        rows = await _grocy_api_get(
            session, url, api_key, f"/api/objects/shopping_list?query[]=shopping_list_id={list_id}"
        )
        products = await _grocy_api_get(session, url, api_key, "/api/objects/products")
        units = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_units")
    except Exception as err:  # noqa: BLE001 - surface a friendly error, don't crash the dashboard
        connection.send_result(msg["id"], {"configured": True, "items": [], "error": str(err)})
        return

    products_by_id = {p["id"]: p for p in (products if isinstance(products, list) else []) if isinstance(p, dict)}
    units_by_id = {u["id"]: u for u in (units if isinstance(units, list) else []) if isinstance(u, dict)}

    # Best-effort per-product price lookup - one call per distinct product-based product on this list (small for a household-scale list)
    distinct_product_ids = {
        row.get("product_id")
        for row in (rows if isinstance(rows, list) else [])
        if isinstance(row, dict) and row.get("product_id")
    }
    prices_by_product_id: dict = {}
    for pid in distinct_product_ids:
        try:
            details = await _grocy_api_get(session, url, api_key, f"/api/stock/products/{pid}")
            raw_price = (details or {}).get("last_price") if isinstance(details, dict) else None
            prices_by_product_id[pid] = float(raw_price) if raw_price not in (None, "") else None
        except Exception:  # noqa: BLE001
            prices_by_product_id[pid] = None

    items = []
    estimated_total = 0.0
    has_any_price = False
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        row_id = row.get("id")
        if row_id is None:
            continue
        try:
            amount = float(row.get("amount") or 0)
        except (TypeError, ValueError):
            amount = 0.0
        note = str(row.get("note") or "").strip()
        done = str(row.get("done") or "0") not in ("0", "", "None")
        product_id = row.get("product_id")
        if product_id:
            product = products_by_id.get(product_id) or {}
            name = str(product.get("name") or f"Product #{product_id}")
            qu_id = row.get("qu_id") or product.get("qu_id_purchase")
            qu = units_by_id.get(qu_id) if qu_id else None
            amount_display = _format_shopping_list_amount(amount, qu)
        else:
            name = note or "Item"
            amount_display = _format_shopping_list_amount(amount, None) if amount and amount != 1 else ""
        # default_best_before_days/location_id are the product's own default shelf-life-in-days and default stock location, if set in Grocy
        default_best_before_days = None
        default_location_id = None
        if product_id:
            product = products_by_id.get(product_id) or {}
            try:
                raw_days = product.get("default_best_before_days")
                default_best_before_days = int(raw_days) if raw_days not in (None, "") else None
            except (TypeError, ValueError):
                default_best_before_days = None
            default_location_id = product.get("location_id")
        # Estimated cost for this row - last-purchase price (per stock unit) times the row's amount.
        estimated_price = None
        if product_id:
            unit_price = prices_by_product_id.get(product_id)
            if unit_price is not None:
                estimated_price = round(unit_price * amount, 2)
                estimated_total += estimated_price
                has_any_price = True
        items.append(
            {
                "id": row_id,
                "product_id": product_id,
                "name": name,
                "amount": amount,
                "amount_display": amount_display,
                "note": note if product_id else "",
                "done": done,
                "default_best_before_days": default_best_before_days,
                "default_location_id": default_location_id,
                "estimated_price": estimated_price,
            }
        )

    items.sort(key=lambda it: (it["done"], it["name"].lower()))
    connection.send_result(
        msg["id"],
        {
            "configured": True,
            "items": items,
            "estimated_total": round(estimated_total, 2) if has_any_price else None,
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/add_grocy_shopping_list_item",
        vol.Required("text"): str,
        vol.Optional("amount", default=1): vol.Coerce(float),
        vol.Optional("list_id", default=1): vol.Coerce(int),
    }
)
@websocket_api.async_response
async def _ws_add_grocy_shopping_list_item(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Add one arbitrary item to Grocy's shopping list from the card's in-card viewer"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    text = msg["text"].strip()
    if not text:
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "No item text was given"})
        return
    amount = msg["amount"] or 1
    list_id = msg.get("list_id", 1)

    session = _grocy_session(hass, entry)
    try:
        products = await _grocy_api_get(session, url, api_key, "/api/objects/products")
        matched_id = None
        for product in products if isinstance(products, list) else []:
            if isinstance(product, dict) and str(product.get("name") or "").strip().lower() == text.lower():
                matched_id = product.get("id")
                break

        if matched_id is not None:
            await _grocy_api_post(
                session,
                url,
                api_key,
                "/api/stock/shoppinglist/add-product",
                {"product_id": matched_id, "product_amount": amount, "list_id": list_id},
            )
        else:
            await _grocy_api_post(
                session,
                url,
                api_key,
                "/api/objects/shopping_list",
                {"note": text, "amount": amount, "shopping_list_id": list_id},
            )
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return

    connection.send_result(msg["id"], {"configured": True, "success": True, "matched_product": matched_id is not None})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/remove_grocy_shopping_list_item",
        vol.Required("item_id"): vol.Coerce(int),
    }
)
@websocket_api.async_response
async def _ws_remove_grocy_shopping_list_item(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Delete one row (product-based or freetext) from Grocy's shopping list outright - DELETE /api/objects/shopping_list/{id} - for the card's per-item remove button."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    session = _grocy_session(hass, entry)
    try:
        await _grocy_api_delete(session, url, api_key, f"/api/objects/shopping_list/{msg['item_id']}")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/toggle_grocy_shopping_list_item",
        vol.Required("item_id"): vol.Coerce(int),
        vol.Required("done"): bool,
    }
)
@websocket_api.async_response
async def _ws_toggle_grocy_shopping_list_item(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Check/uncheck one shopping list item - PUT /api/objects/shopping_list/
    {id} with {"done": 0 or 1} - matching Grocy's own shopping list page,
    where checking an item off marks it done rather than deleting it (the
    row stays until Grocy's own "clear" action or this card's remove
    button removes it)."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    session = _grocy_session(hass, entry)
    try:
        await _grocy_api_put(
            session,
            url,
            api_key,
            f"/api/objects/shopping_list/{msg['item_id']}",
            {"done": 1 if msg["done"] else 0},
        )
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/update_grocy_shopping_list_item",
        vol.Required("item_id"): vol.Coerce(int),
        vol.Optional("name"): str,
        vol.Optional("note"): str,
        vol.Optional("amount"): vol.Coerce(float),
    }
)
@websocket_api.async_response
async def _ws_update_grocy_shopping_list_item(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Edits a shopping-list row's own plain fields directly - PUT /api/objects/shopping_list/{id} (GenericEntityApiController::EditObject)"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    body: dict[str, Any] = {}
    if "name" in msg:
        body["name"] = msg["name"]
    if "note" in msg:
        body["note"] = msg["note"]
    if "amount" in msg:
        body["amount"] = msg["amount"]
    if not body:
        connection.send_result(msg["id"], {"configured": True, "success": True})
        return

    session = _grocy_session(hass, entry)
    try:
        await _grocy_api_put(session, url, api_key, f"/api/objects/shopping_list/{msg['item_id']}", body)
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_grocy_shopping_lists"})
@websocket_api.async_response
async def _ws_get_grocy_shopping_lists(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """GET /api/objects/shopping_lists for the card's shopping-list picker -
    Grocy supports more than one named list (e.g. "Costco" vs. a regular
    grocery run), each with its own id used as `list_id` everywhere else in
    this file's shopping-list handlers. Sorted by id so the default list
    (id 1, always present in a fresh Grocy install) comes first."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "lists": []})
        return

    session = _grocy_session(hass, entry)
    try:
        rows = await _grocy_api_get(session, url, api_key, "/api/objects/shopping_lists")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "lists": [], "error": str(err)})
        return

    lists = [
        {"id": row.get("id"), "name": str(row.get("name") or f"List #{row.get('id')}")}
        for row in (rows if isinstance(rows, list) else [])
        if isinstance(row, dict) and row.get("id") is not None
    ]
    lists.sort(key=lambda lst: lst["id"])
    connection.send_result(msg["id"], {"configured": True, "lists": lists})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/create_grocy_shopping_list",
        vol.Required("name"): str,
    }
)
@websocket_api.async_response
async def _ws_create_grocy_shopping_list(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """POST /api/objects/shopping_lists - lets the card's shopping-list
    picker offer "+ New list" instead of only ever switching between lists
    that already exist in Grocy. Returns the new list's id so the card can
    immediately switch the picker to it, the same shape
    _ws_get_grocy_shopping_lists uses per-list ({"id", "name"})."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    name = msg["name"].strip()
    if not name:
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "Give the list a name first"})
        return

    session = _grocy_session(hass, entry)
    try:
        result = await _grocy_api_post(session, url, api_key, "/api/objects/shopping_lists", {"name": name})
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return

    new_id = (result or {}).get("created_object_id") if isinstance(result, dict) else None
    try:
        new_id = int(new_id) if new_id is not None else None
    except (TypeError, ValueError):
        new_id = None
    connection.send_result(
        msg["id"],
        {"configured": True, "success": True, "list": {"id": new_id, "name": name}},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/move_grocy_shopping_list_item",
        vol.Required("item_id"): vol.Coerce(int),
        vol.Required("list_id"): vol.Coerce(int),
    }
)
@websocket_api.async_response
async def _ws_move_grocy_shopping_list_item(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Move one row to a different shopping list - PUT /api/objects/shopping_list/{id} with just its shopping_list_id column changed."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    session = _grocy_session(hass, entry)
    try:
        await _grocy_api_put(
            session,
            url,
            api_key,
            f"/api/objects/shopping_list/{msg['item_id']}",
            {"shopping_list_id": msg["list_id"]},
        )
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_grocy_locations"})
@websocket_api.async_response
async def _ws_get_grocy_locations(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """GET /api/objects/locations for the shopping list's "Put Away" panel
    location picker (e.g. Pantry, Fridge, Freezer - whatever locations
    exist in this Grocy instance)."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "locations": []})
        return

    session = _grocy_session(hass, entry)
    try:
        rows = await _grocy_api_get(session, url, api_key, "/api/objects/locations")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "locations": [], "error": str(err)})
        return

    locations = [
        {"id": row.get("id"), "name": str(row.get("name") or f"Location #{row.get('id')}")}
        for row in (rows if isinstance(rows, list) else [])
        if isinstance(row, dict) and row.get("id") is not None
    ]
    locations.sort(key=lambda loc: loc["name"].lower())
    connection.send_result(msg["id"], {"configured": True, "locations": locations})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/create_grocy_location",
        vol.Required("name"): str,
    }
)
@websocket_api.async_response
async def _ws_create_grocy_location(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """POST /api/objects/locations - lets a location picker (Put Away panel"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    name = msg["name"].strip()
    if not name:
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "Give the location a name first"})
        return

    session = _grocy_session(hass, entry)
    try:
        result = await _grocy_api_post(session, url, api_key, "/api/objects/locations", {"name": name})
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return

    new_id = (result or {}).get("created_object_id") if isinstance(result, dict) else None
    try:
        new_id = int(new_id) if new_id is not None else None
    except (TypeError, ValueError):
        new_id = None
    connection.send_result(
        msg["id"],
        {"configured": True, "success": True, "location": {"id": new_id, "name": name}},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/create_grocy_quantity_unit",
        vol.Required("name"): str,
        vol.Optional("name_plural"): str,
    }
)
@websocket_api.async_response
async def _ws_create_grocy_quantity_unit(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """POST /api/objects/quantity_units - lets a unit picker (the recipe importer's per-ingredient unit select"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    name = msg["name"].strip()
    if not name:
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "Give the unit a name first"})
        return
    name_plural = str(msg.get("name_plural") or "").strip()

    body = {"name": name}
    if name_plural:
        body["name_plural"] = name_plural

    session = _grocy_session(hass, entry)
    try:
        result = await _grocy_api_post(session, url, api_key, "/api/objects/quantity_units", body)
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return

    new_id = (result or {}).get("created_object_id") if isinstance(result, dict) else None
    try:
        new_id = int(new_id) if new_id is not None else None
    except (TypeError, ValueError):
        new_id = None
    connection.send_result(
        msg["id"],
        {"configured": True, "success": True, "unit": {"id": new_id, "name": name}},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/put_away_grocy_shopping_list_item",
        vol.Required("item_id"): vol.Coerce(int),
        vol.Required("product_id"): vol.Coerce(int),
        vol.Required("amount"): vol.Coerce(float),
        vol.Required("location_id"): vol.Coerce(int),
        vol.Optional("best_before_date"): str,
        vol.Optional("price"): vol.Coerce(float),
        vol.Optional("list_id", default=1): vol.Coerce(int),
        # (To-Do card put-away): true when product_id here came from _ws_match_grocy_product's fuzzy suggestion rather than a genuine Grocy-native
        vol.Optional("unlink_by_row_id", default=False): bool,
    }
)
@websocket_api.async_response
async def _ws_put_away_grocy_shopping_list_item(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The "Scan" / put-away flow: a shopping list item just carried home
    gets added into Grocy stock at a chosen location, expiration date, and
    optionally a purchase price - POST /api/stock/products/{id}/add
    (StockApiController::AddProduct, same endpoint Grocy's own
    barcode-scan-to-purchase flow uses, transaction_type "purchase";
    `price` there is the same per-stock-unit purchase price field Grocy's
    own UI records, which is what feeds the shopping list's own cost
    estimate and each product's `last_price` elsewhere in this file).

    Removing the row afterward then branches on `unlink_by_row_id`:
      - False (the original/default behavior, still what the calendar
        card's own Grocy Shopping List viewer always sends): POST
        /api/stock/shoppinglist/remove-product
        (StockApiController::RemoveProductFromShoppingList) - matches by
        product_id/list_id and decrements the row's own amount, so a
        partially-fulfilled put-away decrements correctly instead of
        always removing the whole row. Only correct when the row genuinely
        carries that product_id in Grocy's own data, which is why this
        stays the default.
      - True (the To-Do card's put-away flow, when product_id was
        resolved via a fuzzy match rather than a real link on the row):
        remove-product would silently find nothing to match (the row has
        no real product_id of its own) and leave a stale row on the list
        even though stock was just added - so this deletes the specific
        row directly by its own id instead (DELETE
        /api/objects/shopping_list/{item_id}, the same call
        _ws_remove_grocy_shopping_list_item makes), which works regardless
        of whether Grocy itself ever linked this row to a product.

    item_id isn't used in the stock-add call (product_id/amount from the
    shopping list row the card already has locally are what that needs) -
    it's carried in the message so a failure response can be matched back
    to the right row in the card's list, and so the row-id-delete branch
    above has something to delete.
    """
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    body: dict[str, Any] = {
        "amount": msg["amount"],
        "location_id": msg["location_id"],
        "transaction_type": "purchase",
    }
    best_before_date = str(msg.get("best_before_date") or "").strip()
    if best_before_date:
        body["best_before_date"] = best_before_date
    if msg.get("price") is not None:
        body["price"] = msg["price"]

    session = _grocy_session(hass, entry)
    try:
        await _grocy_api_post(session, url, api_key, f"/api/stock/products/{msg['product_id']}/add", body)
        if msg.get("unlink_by_row_id"):
            await _grocy_api_delete(session, url, api_key, f"/api/objects/shopping_list/{msg['item_id']}")
        else:
            await _grocy_api_post(
                session,
                url,
                api_key,
                "/api/stock/shoppinglist/remove-product",
                {"product_id": msg["product_id"], "product_amount": msg["amount"], "list_id": msg.get("list_id", 1)},
            )
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


def _match_grocy_products(query: str, candidates: list[tuple[int, str]], limit: int = 6, cutoff: float = 0.35):
    """Fuzzy-ranks `candidates` (id, name) against `query`, returning up to `limit` results as [{product_id, name, score}], best first, score >= `cutoff`."""
    query_lower = (query or "").strip().lower()
    if not query_lower:
        return []
    scored = []
    for candidate_id, name in candidates:
        score = difflib.SequenceMatcher(None, query_lower, (name or "").strip().lower()).ratio()
        scored.append((candidate_id, name, score))
    scored.sort(key=lambda t: t[2], reverse=True)

    results = []
    seen_ids = set()
    whole = _whole_word_product_match(query, candidates)
    if whole and whole[0] not in seen_ids:
        results.append({"product_id": whole[0], "name": whole[1], "score": round(whole[2], 3)})
        seen_ids.add(whole[0])
    for candidate_id, name, score in scored:
        if len(results) >= limit:
            break
        if score < cutoff or candidate_id in seen_ids:
            continue
        results.append({"product_id": candidate_id, "name": name, "score": round(score, 3)})
        seen_ids.add(candidate_id)
    return results


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/match_grocy_product",
        vol.Required("text"): str,
    }
)
@websocket_api.async_response
async def _ws_match_grocy_product(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Fuzzy-matches free text (typically a Grocy shopping-list freetext row's own name - one added via Grocy's own site"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "matches": []})
        return

    session = _grocy_session(hass, entry)
    try:
        products = await _grocy_api_get(session, url, api_key, "/api/objects/products")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "matches": [], "error": str(err)})
        return

    candidates = [(p["id"], p.get("name", "")) for p in products if isinstance(p, dict) and "id" in p]
    matches = _match_grocy_products(msg["text"], candidates)
    connection.send_result(msg["id"], {"configured": True, "matches": matches})


async def _fetch_grocy_expiring_stock(
    session: aiohttp.ClientSession, url: str, api_key: str, days: int = 30
) -> list[dict]:
    """Products currently in stock whose best_before_date falls within the next `days` days and hasn't passed yet - GET /api/stock/volatile?"""
    data = await _grocy_api_get(session, url, api_key, f"/api/stock/volatile?due_soon_days={days}")
    rows = (data or {}).get("due_products") if isinstance(data, dict) else []
    today = dt_util.now().date()

    items = []
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        best_before_raw = row.get("best_before_date")
        best_before = dt_util.parse_date(str(best_before_raw)) if best_before_raw else None
        if best_before is None:
            continue
        try:
            amount = float(row.get("amount") or 0)
        except (TypeError, ValueError):
            amount = 0.0
        product = row.get("product") or {}
        items.append(
            {
                "product_id": row.get("product_id"),
                "name": str(product.get("name") or f"Product #{row.get('product_id')}"),
                "amount": amount,
                "best_before_date": best_before.isoformat(),
                "days_until": (best_before - today).days,
            }
        )
    items.sort(key=lambda it: it["days_until"])
    return items


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_grocy_expiring_soon"})
@websocket_api.async_response
async def _ws_get_grocy_expiring_soon(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Powers the card's "Expiring Soon" list. Opt-in (CONF_GROCY_EXPIRING_
    ENABLED, off by default) - checked here rather than just leaving it to
    the card to decide whether to open this view, matching the file's
    established "always show the entry point, explain what's missing
    inside" pattern (see _ws_get_grocy_recipes and friends): the menu item
    is always there, this result's "enabled" flag is what the card uses to
    show a "turn this on in Settings" hint instead of the list.
    """
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    enabled = bool(entry.options.get(CONF_GROCY_EXPIRING_ENABLED)) if entry else False
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "enabled": enabled, "items": []})
        return
    if not enabled:
        connection.send_result(msg["id"], {"configured": True, "enabled": False, "items": []})
        return

    session = _grocy_session(hass, entry)
    try:
        items = await _fetch_grocy_expiring_stock(session, url, api_key, days=30)
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "enabled": True, "items": [], "error": str(err)})
        return

    # Recipe suggestions ("cook this before it goes bad") are a nice-to-have layered on top - a failure here must not take down the list itself
    if items:
        try:
            product_ids = {it["product_id"] for it in items if it.get("product_id") is not None}
            suggestions = await _fetch_grocy_recipe_suggestions(session, url, api_key, product_ids)
            for it in items:
                it["recipes"] = suggestions.get(it.get("product_id"), [])
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Family Hub: could not fetch recipe suggestions for expiring stock: %s", err)
            for it in items:
                it.setdefault("recipes", [])

    connection.send_result(msg["id"], {"configured": True, "enabled": True, "items": items})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_grocy_expiring_enabled",
        vol.Required("enabled"): bool,
    }
)
@websocket_api.async_response
async def _ws_set_grocy_expiring_enabled(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Turn the opt-in "Expiring Soon" feature (card list) on/off. Stored in
    the config entry's options rather than the Settings Store, same
    reasoning as CONF_DAILY_DIGEST_ENABLED: the always-running Daily
    Digest poller needs to see this independent of anyone having the
    dashboard open. Whether it also contributes a line to the Daily Digest
    is now decided per-person by their own profile checkbox alone (see
    digestSections.grocyExpiring) - there is no household-level digest
    gate anymore."""
    entry = _get_family_hub_entry(hass)
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    enabled = bool(msg["enabled"])
    new_options = {
        **entry.options,
        CONF_GROCY_EXPIRING_ENABLED: enabled,
    }
    hass.config_entries.async_update_entry(entry, options=new_options)
    connection.send_result(msg["id"], {"enabled": enabled})


async def _fetch_grocy_low_stock(session: aiohttp.ClientSession, url: str, api_key: str) -> list[dict]:
    """Products currently below their own "minimum stock amount" - the
    mirror of _fetch_grocy_expiring_stock, but for restocking rather than
    expiration. Same /api/stock/volatile endpoint (StockApiController::
    CurrentVolatileStock), reading its `missing_products` list this time
    instead of `due_products` - verified against Grocy's own source
    (StockService::GetMissingProducts, which selects from the
    `stock_missing_products` DB view and attaches the full product row as
    `.product` on each result). `due_soon_days` is irrelevant to this list
    (missing-stock status doesn't depend on it) so the default is used.

    Used both for the card's "Low Stock" list and the Daily Digest's
    restock count, so both always agree with each other - same reasoning
    as the expiring-stock helper.
    """
    data = await _grocy_api_get(session, url, api_key, "/api/stock/volatile")
    rows = (data or {}).get("missing_products") if isinstance(data, dict) else []

    items = []
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        product_id = row.get("id")
        if product_id is None:
            continue
        try:
            amount_missing = float(row.get("amount_missing") or 0)
        except (TypeError, ValueError):
            amount_missing = 0.0
        product = row.get("product") or {}
        try:
            raw_min = product.get("min_stock_amount")
            min_stock_amount = float(raw_min) if raw_min not in (None, "") else None
        except (TypeError, ValueError):
            min_stock_amount = None
        items.append(
            {
                "product_id": product_id,
                "name": str(product.get("name") or f"Product #{product_id}"),
                "amount_missing": amount_missing,
                "min_stock_amount": min_stock_amount,
            }
        )
    items.sort(key=lambda it: it["name"].lower())
    return items


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_grocy_low_stock"})
@websocket_api.async_response
async def _ws_get_grocy_low_stock(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Powers the card's "Low Stock" list - the restock-focused mirror of
    _ws_get_grocy_expiring_soon, opt-in via CONF_GROCY_LOW_STOCK_ENABLED
    (off by default), same "always show the entry point, its own enabled
    flag decides what's shown inside" pattern."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    enabled = bool(entry.options.get(CONF_GROCY_LOW_STOCK_ENABLED)) if entry else False
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "enabled": enabled, "items": []})
        return
    if not enabled:
        connection.send_result(msg["id"], {"configured": True, "enabled": False, "items": []})
        return

    session = _grocy_session(hass, entry)
    try:
        items = await _fetch_grocy_low_stock(session, url, api_key)
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "enabled": True, "items": [], "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "enabled": True, "items": items})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_grocy_low_stock_enabled",
        vol.Required("enabled"): bool,
    }
)
@websocket_api.async_response
async def _ws_set_grocy_low_stock_enabled(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Turn the opt-in "Low Stock" feature (card list) on/off - stored in
    config entry options, same reasoning as
    CONF_GROCY_EXPIRING_ENABLED/CONF_DAILY_DIGEST_ENABLED. Whether it also
    contributes a line to the Daily Digest is now decided per-person by
    their own profile checkbox alone (see digestSections.grocyLowStock) -
    there is no household-level digest gate anymore."""
    entry = _get_family_hub_entry(hass)
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    enabled = bool(msg["enabled"])
    new_options = {
        **entry.options,
        CONF_GROCY_LOW_STOCK_ENABLED: enabled,
    }
    hass.config_entries.async_update_entry(entry, options=new_options)
    connection.send_result(msg["id"], {"enabled": enabled})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/add_missing_grocy_products_to_shopping_list",
        vol.Optional("list_id", default=1): vol.Coerce(int),
    }
)
@websocket_api.async_response
async def _ws_add_missing_grocy_products_to_shopping_list(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """One-tap "add everything low to the shopping list" button on the Low
    Stock list - POST /api/stock/shoppinglist/add-missing-products
    (StockService::AddMissingProductsToShoppingList), Grocy's own native
    endpoint for exactly this (merges into an existing shopping list entry
    for a product rather than duplicating it, same as adding one product at
    a time)."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    session = _grocy_session(hass, entry)
    try:
        await _grocy_api_post(
            session,
            url,
            api_key,
            "/api/stock/shoppinglist/add-missing-products",
            {"list_id": msg.get("list_id", 1)},
        )
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


async def _fetch_grocy_recipe_suggestions(
    session: aiohttp.ClientSession, url: str, api_key: str, product_ids: set
) -> dict:
    """For a set of product ids (e.g. everything currently expiring soon), find Grocy recipes that use them"""
    try:
        positions = await _grocy_api_get(session, url, api_key, "/api/objects/recipes_pos")
        recipes = await _grocy_api_get(session, url, api_key, "/api/objects/recipes")
    except Exception:  # noqa: BLE001
        return {}

    recipes_by_id = {}
    for r in recipes if isinstance(recipes, list) else []:
        if not isinstance(r, dict):
            continue
        rid = r.get("id")
        name = str(r.get("name") or "").strip()
        if rid is None or not name:
            continue
        recipes_by_id[rid] = {"id": rid, "name": name, "link": f"{url}/recipe/{rid}"}

    suggestions: dict = {pid: [] for pid in product_ids}
    for pos in positions if isinstance(positions, list) else []:
        if not isinstance(pos, dict):
            continue
        pid = pos.get("product_id")
        if pid not in suggestions:
            continue
        recipe = recipes_by_id.get(pos.get("recipe_id"))
        if recipe is None:
            continue
        existing = suggestions[pid]
        if len(existing) >= 2 or any(r["id"] == recipe["id"] for r in existing):
            continue
        existing.append(recipe)
    return suggestions


# -------------------------------------------------------------------------- Web recipe importer: paste a link


def _schema_text(value: Any) -> str:
    """Coerce a schema.org value that might be a plain string or an object
    with its own "name"/"text" field (e.g. an Organization as author, or a
    HowToStep) down to a plain string."""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, dict):
        return str(value.get("text") or value.get("name") or "").strip()
    return ""


def _schema_image(value: Any) -> str:
    """schema.org "image" can be a plain URL string, an ImageObject dict
    with its own "url", or a list of either - just want one URL back."""
    if isinstance(value, str):
        return value.strip()
    if isinstance(value, dict):
        return str(value.get("url") or "").strip()
    if isinstance(value, list) and value:
        return _schema_image(value[0])
    return ""


_ISO8601_DURATION_RE = re.compile(
    r"^P(?:(?P<days>\d+)D)?(?:T(?:(?P<hours>\d+)H)?(?:(?P<minutes>\d+)M)?(?:(?P<seconds>\d+)S)?)?$"
)


def _format_iso_duration(value: Any) -> str:
    """schema.org prepTime/cookTime are published as ISO 8601 durations
    (e.g. "PT15M", "PT1H30M", "P0DT2H") - turn one into a short, friendly
    string like "15 min" or "1 hr 30 min" for the day editor's meal card.

    Returns "" for anything missing, blank, or not a recognizable ISO 8601
    duration - a handful of sites publish plain text here instead (e.g.
    "15 minutes") and rather than guess at parsing arbitrary text, this
    quietly gives up and the field just doesn't show, same as a recipe
    with no prep/cook time published at all.
    """
    text = _schema_text(value)
    if not text:
        return ""
    match = _ISO8601_DURATION_RE.match(text.strip().upper())
    if not match:
        return ""
    days = int(match.group("days") or 0)
    hours = int(match.group("hours") or 0) + days * 24
    minutes = int(match.group("minutes") or 0)
    if not hours and not minutes:
        return ""
    parts = []
    if hours:
        parts.append(f"{hours} hr" if hours == 1 else f"{hours} hrs")
    if minutes:
        parts.append(f"{minutes} min")
    return " ".join(parts)


# Matches the two pieces _format_iso_duration can produce ("1 hr"/"2 hrs" and "30 min"), in either order and either alone or together
_FRIENDLY_DURATION_RE = re.compile(
    r"^\s*(?:(?P<hours>\d+)\s*hrs?)?\s*(?:(?P<minutes>\d+)\s*min)?\s*$",
    re.IGNORECASE,
)


def _friendly_duration_to_minutes(text: str) -> Optional[int]:
    """Reverse _format_iso_duration: turn "15 min" / "1 hr 30 min" / "2 hrs"
    back into a total minute count, or None if the text isn't in exactly
    that format. Used to sum prep_time + cook_time into a total_time without
    fabricating a number from text we can't confidently parse.
    """
    text = (text or "").strip()
    if not text:
        return None
    match = _FRIENDLY_DURATION_RE.match(text)
    if not match or not (match.group("hours") or match.group("minutes")):
        return None
    hours = int(match.group("hours") or 0)
    minutes = int(match.group("minutes") or 0)
    return hours * 60 + minutes


def _minutes_to_friendly_duration(total_minutes: int) -> str:
    """Format a total minute count the same way _format_iso_duration does,
    so total_time reads consistently with prep_time/cook_time."""
    if total_minutes <= 0:
        return ""
    hours, minutes = divmod(total_minutes, 60)
    parts = []
    if hours:
        parts.append(f"{hours} hr" if hours == 1 else f"{hours} hrs")
    if minutes:
        parts.append(f"{minutes} min")
    return " ".join(parts)


_SECTION_FOR_RE = re.compile(r"^(?:for|to make)\s+(?:the\s+)?", re.IGNORECASE)
_SECTION_WORDS_MAX = 6


def _clean_section_name(text: Any) -> str:
    """ "For the Sauce:" / "**SAUCE**" / "## Sauce" -> "Sauce" (2026.11.1.10)"""
    name = re.sub(r"<[^>]+>", " ", str(text or ""))
    name = html_lib.unescape(name)
    name = re.sub(r"\s+", " ", name).strip()
    name = name.lstrip("#").strip()
    name = re.sub(r"^(\*\*|__)(.*)\1$", r"\2", name).strip()
    name = name.rstrip(":").strip()
    name = _SECTION_FOR_RE.sub("", name).strip()
    name = name.rstrip(":").strip()
    if name and name.isupper():
        name = name.title()
    elif name and name[0].islower():
        name = name[0].upper() + name[1:]
    return name[:60]


def _section_heading(line: str) -> str | None:
    """The section name when a pasted line is a section heading rather than an ingredient or a step:
    "Chicken:", "For the sauce", "## Pasta", "**Sauce**", "SAUCE". None for anything else (2026.11.1.10)."""
    raw = line.strip()
    if not raw or len(raw) > 60:
        return None
    marked = False
    body = raw
    if body.startswith("#"):
        body, marked = body.lstrip("#").strip(), True
    m = re.match(r"^(\*\*|__)(.+)\1:?$", body)
    if m:
        body, marked = m.group(2).strip(), True
    if body.endswith(":"):
        marked = True
    if _SECTION_FOR_RE.match(body) and not re.search(r"[.!?]$", body):
        marked = True
    letters = re.sub(r"[^A-Za-z]", "", body)
    if not marked and len(letters) >= 3 and body.isupper():
        marked = True
    if not marked:
        return None
    if re.search(r"\d", body) or re.search(r"[,;()]", body):
        return None
    if len(body.rstrip(":").split()) > _SECTION_WORDS_MAX:
        return None
    name = _clean_section_name(body)
    if not name or _INGREDIENTS_HEADER_RE.match(name) or _INSTRUCTIONS_HEADER_RE.match(name):
        return None
    return name


_SECTION_INGREDIENTS_RE = re.compile(r"^(?:ingredients\s+for\s+(?:the\s+)?(?P<a>.+?)|(?P<b>.+?)\s+ingredients)\s*:?$", re.IGNORECASE)
_SECTION_INSTRUCTIONS_RE = re.compile(
    r"^(?:(?:instructions|directions|method|steps)\s+for\s+(?:the\s+)?(?P<a>.+?)|(?P<b>.+?)\s+(?:instructions|directions|method|steps))\s*:?$",
    re.IGNORECASE,
)


_BARE_HEADING_RE = re.compile(r"^[A-Z][A-Za-z'&/\- ]{1,39}$")
_NOT_HEADING_WORDS_RE = re.compile(r"\b(?:to taste|optional|as needed|if desired|divided|plus more)\b", re.IGNORECASE)
_QUANTITY_START_RE = re.compile(r"^\s*(?:[-*•]\s*)?(?:\d|[¼½¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞]|a\s|an\s|one\s|two\s|three\s|half\s)", re.IGNORECASE)


def _bare_heading(text: str) -> bool:
    """Could this ingredient line be a heading written without any marking ("Chicken", "Sauce", "Pasta")?"""
    text = (text or "").strip()
    return bool(_BARE_HEADING_RE.match(text)) and len(text.split()) <= 4 and not _NOT_HEADING_WORDS_RE.search(text)


def _split_ingredient_headings(items: list[dict]) -> tuple[list[str], list[str]]:
    """Takes the headings out of an ingredient list and turns them into sections (2026.11.1.10).
    items: [{"text", "group", "bulleted" (True/False, None when unknown), "blank_before" (same)}].
    Marked headings ("For the sauce:", "SAUCE", "**Sauce**") always count. A bare one ("Sauce") counts only when the
    list starts with one, it's followed by a real ingredient (one with an amount, or a bullet when it has none),
    nothing says otherwise (a blank line before it, when the text has blank lines) and there are at least two -
    so a stray "Salt" or "Fresh basil" line between ingredients stays an ingredient."""
    rows = []
    marked_any = False
    for it in items:
        text = str(it.get("text") or "").strip()
        if not text:
            continue
        name = _section_heading(text) if not it.get("bulleted") else None
        if name:
            marked_any = True
        rows.append({**it, "text": text, "marked": name})
    cand = [bool(not r["marked"] and not r.get("bulleted") and _bare_heading(r["text"])) for r in rows]

    def follows_ok(i: int) -> bool:
        if i + 1 >= len(rows) or cand[i + 1] or rows[i + 1]["marked"]:
            return False
        nxt = rows[i + 1]
        return bool(_QUANTITY_START_RE.match(nxt["text"])) or (nxt.get("bulleted") is True)

    first_real = next((i for i, r in enumerate(rows) if not r["marked"]), None)
    bare_mode = marked_any or (first_real is not None and cand[first_real] and (first_real == 0 or rows[first_real - 1]["marked"]))
    accepted: set[int] = set()
    if bare_mode:
        uses_blanks = any(r.get("blank_before") for r in rows)
        for i, ok in enumerate(cand):
            if not ok or not follows_ok(i):
                continue
            if uses_blanks and i > 0 and not rows[i - 1]["marked"] and not rows[i].get("blank_before"):
                continue
            accepted.add(i)
        if not marked_any and len(accepted) < 2:
            accepted = set()
    texts: list[str] = []
    groups: list[str] = []
    current = None
    for i, r in enumerate(rows):
        if r["marked"]:
            current = r["marked"]
            continue
        if i in accepted:
            current = _clean_section_name(r["text"])
            continue
        texts.append(r["text"])
        groups.append(current if current is not None else str(r.get("group") or ""))
    return texts, groups


def _html_text(fragment: str) -> str:
    text = re.sub(r"<[^>]+>", " ", fragment or "")
    return re.sub(r"\s+", " ", html_lib.unescape(text)).strip()


_LI_NOISE_RE = re.compile(
    r"<(label|button|script|style)\b.*?</\1>|<input\b[^>]*>|<(span|div)\b[^>]*class=[\"'][^\"']*(?:screen-reader-text|sr-only|visually-hidden)[^\"']*[\"'][^>]*>.*?</\2>",
    re.IGNORECASE | re.DOTALL,
)


def _li_text(fragment: str) -> str:
    """A list item's own words - without the checkbox label or screen-reader copy some recipe cards repeat it in"""
    return _html_text(_LI_NOISE_RE.sub(" ", fragment or ""))


def _ingredient_key(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "", _li_text(text).lower())


def _ingredient_same(li_text: str, ingredient: str) -> bool:
    a, b = _ingredient_key(li_text), _ingredient_key(ingredient)
    if not a or not b:
        return False
    if a == b:
        return True
    shorter, longer = (a, b) if len(a) <= len(b) else (b, a)
    # a list item often adds a note or a checkbox label around the same words
    return len(shorter) >= 6 and shorter in longer and len(shorter) >= 0.6 * len(longer)


_HTML_GROUP_TOKEN_RES = [
    ("li", re.compile(r"<li\b[^>]*>(.*?)</li>", re.IGNORECASE | re.DOTALL)),
    ("h", re.compile(r"<h[1-6]\b[^>]*>(.*?)</h[1-6]>", re.IGNORECASE | re.DOTALL)),
    ("h", re.compile(
        r"<(?:p|div|span|strong)\b[^>]*class=[\"'][^\"']*(?:group-name|group-title|group-header|section-title|ingredients-section)[^\"']*[\"'][^>]*>(.*?)</(?:p|div|span|strong)>",
        re.IGNORECASE | re.DOTALL,
    )),
    ("h", re.compile(r"<p\b[^>]*>\s*<(?:strong|b)\b[^>]*>(.*?)</(?:strong|b)>\s*:?\s*</p>", re.IGNORECASE | re.DOTALL)),
]


def _html_ingredient_groups(html: str, ingredients: list[str]) -> list[str]:
    """The section each JSON-LD ingredient sits under on the page itself ("Chicken", "Sauce", "Pasta").
    schema.org has no ingredient sections, but the page's own list usually does (WP Recipe Maker, Tasty Recipes,
    Mediavine Create, or plain headings): walk the page's list items and headings in order, find the run of list
    items that are these ingredients, and note the heading before each one. [] when the page has no sections."""
    if not html or len(ingredients) < 2:
        return []
    page = re.sub(r"<(script|style|noscript)\b.*?</\1>", " ", html, flags=re.IGNORECASE | re.DOTALL)
    tokens: list[tuple[int, str, str]] = []
    for kind, rx in _HTML_GROUP_TOKEN_RES:
        for m in rx.finditer(page):
            tokens.append((m.start(), kind, m.group(1)))
    tokens.sort(key=lambda t: (t[0], 0 if t[1] == "h" else 1))
    starts = [i for i, t in enumerate(tokens) if t[1] == "li" and _ingredient_same(t[2], ingredients[0])]
    best: tuple[int, list[str]] | None = None  # (how many tokens the run spans, its groups) - the tightest run is the recipe's own list
    for start in starts[:8]:
        # the heading right above the first ingredient names its section (unless it's just "Ingredients")
        group = ""
        for k in range(start - 1, max(-1, start - 4), -1):
            if tokens[k][1] == "li":
                break
            name = _section_heading(_html_text(tokens[k][2]) + ":") if tokens[k][1] == "h" else None
            group = name or ""
            break
        groups: list[str] = []
        j = 0
        span = 0
        for kind, text in ((t[1], t[2]) for t in tokens[start:]):
            if j >= len(ingredients):
                break
            span += 1
            if kind == "h":
                name = _section_heading(_html_text(text) + ":")
                if name:
                    group = name
                continue
            if _ingredient_same(text, ingredients[j]):
                groups.append(group)
                j += 1
        if j >= len(ingredients) and (best is None or span < best[0]):
            best = (span, groups)
    if best is None:
        return []
    groups = best[1]
    # one heading over the whole list is usually just the recipe's title or "Ingredients", not a section
    return groups if len({g for g in groups if g}) >= 2 else []


_CARD_INGREDIENTS_RE = re.compile(
    r"<(?:div|section|ul)\b[^>]*class=[\"'][^\"']*(?:tasty-recipes-ingredients|wprm-recipe-ingredients-container|mv-create-ingredients|"
    r"recipe-ingredients|ingredients-list|recipe-card-ingredients|ingredients)[^\"']*[\"'][^>]*>",
    re.IGNORECASE,
)
_CARD_INSTRUCTIONS_RE = re.compile(
    r"<(?:div|section|ol|ul)\b[^>]*class=[\"'][^\"']*(?:tasty-recipes-instructions|wprm-recipe-instructions-container|mv-create-instructions|"
    r"recipe-instructions|recipe-directions|recipe-method|instructions|directions)[^\"']*[\"'][^>]*>",
    re.IGNORECASE,
)
_CARD_END_RE = re.compile(
    r"<(?:div|section|h[1-6])\b[^>]*class=[\"'][^\"']*(?:notes|nutrition|equipment|keywords|tasty-recipes-entry-footer|wprm-recipe-notes)[^\"']*[\"']",
    re.IGNORECASE,
)


def _card_tokens(region: str) -> list[tuple[str, str]]:
    tokens: list[tuple[int, str, str]] = []
    for kind, rx in _HTML_GROUP_TOKEN_RES:
        for m in rx.finditer(region):
            tokens.append((m.start(), kind, m.group(1)))
    tokens.sort(key=lambda t: (t[0], 0 if t[1] == "h" else 1))
    return [(k, t) for _, k, t in tokens]


def _meta_content(html: str, prop: str) -> str:
    m = re.search(r"<meta\b[^>]*(?:property|name)=[\"']" + re.escape(prop) + r"[\"'][^>]*content=[\"']([^\"']*)[\"']", html, re.IGNORECASE)
    if not m:
        m = re.search(r"<meta\b[^>]*content=[\"']([^\"']*)[\"'][^>]*(?:property|name)=[\"']" + re.escape(prop) + r"[\"']", html, re.IGNORECASE)
    return html_lib.unescape(m.group(1)).strip() if m else ""


def _extract_html_recipe(html: str) -> dict | None:
    """2026.11.1.10: a recipe read from the recipe card itself, for pages without schema.org data - a recipe plugin's
    print page (Tasty Recipes, WP Recipe Maker, Mediavine Create) or a site that never added it. Ingredients keep their
    sections (the card's headings), instructions their section headings as "## Name" lines. None when there's no card."""
    if not html:
        return None
    page = re.sub(r"<(script|style|noscript)\b.*?</\1>", " ", html, flags=re.IGNORECASE | re.DOTALL)
    # a recipe plugin's own card first, then any list marked as ingredients
    ing_m = None
    for marker in ("tasty-recipes-ingredients", "wprm-recipe-ingredients-container", "mv-create-ingredients", "recipe-ingredients", ""):
        ing_m = next((m for m in _CARD_INGREDIENTS_RE.finditer(page) if marker in m.group(0).lower()), None)
        if ing_m:
            break
    if not ing_m:
        return None
    ins_m = _CARD_INSTRUCTIONS_RE.search(page, ing_m.end())
    ing_end = ins_m.start() if ins_m else ing_m.end() + 60000
    end_m = _CARD_END_RE.search(page, ing_m.end(), ing_end)
    if end_m:
        ing_end = end_m.start()
    items: list[dict] = []
    group = ""
    for kind, text in _card_tokens(page[ing_m.start():ing_end]):
        if kind == "h":
            name = _section_heading(_html_text(text) + ":")
            if name:
                group = name
            continue
        line = _li_text(text)
        if line:
            items.append({"text": line, "group": group, "bulleted": True, "blank_before": None})
    ingredients, groups = _split_ingredient_headings(items)
    if not ingredients:
        return None
    instructions: list[str] = []
    if ins_m:
        ins_end_m = _CARD_END_RE.search(page, ins_m.end(), ins_m.end() + 80000)
        ins_end = ins_end_m.start() if ins_end_m else ins_m.end() + 80000
        region = page[ins_m.start():ins_end]
        if re.search(r"<ol\b", region, re.IGNORECASE):
            # the steps are the numbered list(s) - leave out share buttons, ratings and the like after it
            region = " ".join(m.group(0) for m in re.finditer(
                r"<h[1-6]\b[^>]*>.*?</h[1-6]>|<p\b[^>]*>\s*<(?:strong|b)\b[^>]*>.*?</(?:strong|b)>\s*:?\s*</p>|<ol\b.*?</ol>",
                region, re.IGNORECASE | re.DOTALL,
            ))
        for kind, text in _card_tokens(region):
            if kind == "h":
                name = _section_heading(_html_text(text) + ":")
                if name:
                    instructions.append(f"## {name}")
                continue
            step = _li_text(text)
            if step:
                instructions.append(step)
        while instructions and instructions[-1].startswith("## "):
            instructions.pop()
    title = ""
    for rx in (
        r"<h[1-3]\b[^>]*class=[\"'][^\"']*(?:tasty-recipes-title|wprm-recipe-name|mv-create-title|recipe-title|recipe-name)[^\"']*[\"'][^>]*>(.*?)</h[1-3]>",
        r"<h1\b[^>]*>(.*?)</h1>",
    ):
        m = re.search(rx, page, re.IGNORECASE | re.DOTALL)
        if m and _html_text(m.group(1)):
            title = _html_text(m.group(1))
            break
    title = title or _meta_content(html, "og:title")
    servings = ""
    m = re.search(r"class=[\"'][^\"']*(?:tasty-recipes-yield|wprm-recipe-servings|mv-create-yield|recipe-yield)[^\"']*[\"'][^>]*>(.*?)</", page, re.IGNORECASE | re.DOTALL)
    if m:
        num = re.search(r"\d+", _html_text(m.group(1)))
        servings = num.group(0) if num else ""
    image = _meta_content(html, "og:image")
    if not image:
        m = re.search(r"<img\b[^>]*class=[\"'][^\"']*(?:tasty-recipes-image|wprm-recipe-image|mv-create-image)[^\"']*[\"'][^>]*src=[\"']([^\"']+)", page, re.IGNORECASE)
        if not m:
            m = re.search(r"class=[\"'][^\"']*(?:tasty-recipes-image|wprm-recipe-image)[^\"']*[\"'][^>]*>\s*<img\b[^>]*src=[\"']([^\"']+)", page, re.IGNORECASE)
        image = m.group(1) if m else ""
    return {
        "name": title, "ingredients": ingredients, "ingredient_groups": groups if any(groups) else [],
        "instructions": instructions, "servings": servings, "image": image,
    }


def _schema_instructions(value: Any) -> list[str]:
    """Flatten schema.org "recipeInstructions" into a plain list of step
    strings. Can be a single string (the whole method as one blob), a list
    of strings, a list of HowToStep objects (each with its own "text"), or
    a list of HowToSection objects that each nest their own steps under
    "itemListElement" - walked recursively so nested sections don't get
    lost or collapsed into one run-on step.
    """
    steps: list[str] = []

    def walk(v: Any) -> None:
        if isinstance(v, str):
            text = v.strip()
            if text:
                steps.append(text)
        elif isinstance(v, list):
            for item in v:
                walk(item)
        elif isinstance(v, dict):
            item_type = str(v.get("@type") or "").lower()
            if item_type == "howtosection":
                # 2026.11.1.10: a named section ("Sauce") becomes a "## Sauce" line - the Recipe Viewer shows it as a heading
                section_name = _clean_section_name(_schema_text(v.get("name")))
                if section_name:
                    steps.append(f"## {section_name}")
                for item in v.get("itemListElement") or []:
                    walk(item)
            else:
                text = _schema_text(v)
                if text:
                    steps.append(text)

    walk(value)
    return steps


def _extract_json_ld_recipe(html: str) -> dict | None:
    """Find the first schema.org Recipe object embedded as JSON-LD in a
    page's <script type="application/ld+json"> tags.

    Handles the common shapes: a single Recipe object, a top-level array of
    objects (one of which is the Recipe), and a single object wrapping
    everything in "@graph" (also an array). @type itself can be a plain
    string or a list of strings, since a page can mark something as both
    e.g. "Recipe" and "NewsArticle".
    """
    for match in re.finditer(
        r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        html,
        re.DOTALL | re.IGNORECASE,
    ):
        raw = match.group(1).strip()
        if not raw:
            continue
        try:
            data = json.loads(raw)
        except (json.JSONDecodeError, ValueError):
            continue
        candidates: list[Any] = []
        if isinstance(data, list):
            candidates.extend(data)
        elif isinstance(data, dict):
            graph = data.get("@graph")
            if isinstance(graph, list):
                candidates.extend(graph)
            else:
                candidates.append(data)
        for item in candidates:
            if not isinstance(item, dict):
                continue
            item_type = item.get("@type")
            types = item_type if isinstance(item_type, list) else [item_type]
            if any(str(t).strip().lower() == "recipe" for t in types if t):
                return item
    return None


_RECIPE_URL_MAX_REDIRECTS = 5


async def _recipe_url_block_reason(url: str, allow_private: bool) -> str | None:
    """Why parse_recipe_url must refuse to fetch this URL, or None if it's fine."""
    try:
        parts = urlsplit(url)
    except ValueError:
        return "That doesn't look like a valid web address."
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return "Only http:// or https:// web addresses can be imported."
    if allow_private:
        return None
    host = parts.hostname.strip("[]")
    addresses: list[str] = []
    try:
        addresses = [str(ipaddress.ip_address(host))]
    except ValueError:
        if host.lower() == "localhost" or host.lower().endswith((".local", ".localhost", ".lan", ".home.arpa", ".internal")):
            return "Importing from addresses on your home network needs a Home Assistant admin account."
        try:
            infos = await asyncio.get_running_loop().getaddrinfo(host, parts.port or (443 if parts.scheme == "https" else 80))
            addresses = [info[4][0] for info in infos]
        except OSError:
            return None
    for addr in addresses:
        try:
            ip = ipaddress.ip_address(addr.split("%", 1)[0])
        except ValueError:
            continue
        if not ip.is_global:
            return "Importing from addresses on your home network needs a Home Assistant admin account."
    return None


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/parse_recipe_url",
        vol.Required("url"): str,
    }
)
@websocket_api.async_response
async def _ws_parse_recipe_url(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Fetch a recipe webpage and pull out its name/ingredients/instructions
    from schema.org Recipe metadata, for the card's "Import from a link"
    flow. Independent of Grocy being configured at all - this step just
    reads the page; Grocy only comes in at the ingredient-matching and
    create-recipe steps that follow.
    """
    url = str(msg["url"]).strip()
    if not url:
        connection.send_result(msg["id"], {"success": False, "error": "No URL given"})
        return

    # see _recipe_url_block_reason - only an admin may point this at the home network (e.g. a self-hosted recipe server)
    user = getattr(connection, "user", None)
    allow_private = bool(user is not None and getattr(user, "is_admin", False))
    session = async_get_clientsession(hass)
    try:
        html = None
        for _hop in range(_RECIPE_URL_MAX_REDIRECTS + 1):
            block_reason = await _recipe_url_block_reason(url, allow_private)
            if block_reason:
                connection.send_result(msg["id"], {"success": False, "error": block_reason})
                return
            async with session.get(
                url,
                headers={"User-Agent": "Mozilla/5.0 (compatible; FamilyHub-RecipeImport/1.0)"},
                timeout=aiohttp.ClientTimeout(total=15),
                allow_redirects=False,
            ) as resp:
                location = (getattr(resp, "headers", None) or {}).get("Location")
                if resp.status in (301, 302, 303, 307, 308) and location:
                    url = urljoin(url, location)
                    continue
                if resp.status != 200:
                    connection.send_result(msg["id"], {"success": False, "error": f"That page returned HTTP {resp.status}"})
                    return
                html = await resp.text(errors="ignore")
                break
        if html is None:
            connection.send_result(msg["id"], {"success": False, "error": "That page redirected too many times."})
            return
    except Exception as err:  # noqa: BLE001 - any network failure becomes a friendly message
        connection.send_result(msg["id"], {"success": False, "error": f"Couldn't reach that page: {err}"})
        return

    recipe_data = _extract_json_ld_recipe(html)
    if not recipe_data:
        # 2026.11.1.10: no schema.org data (a recipe plugin's print page, say) - read the recipe card itself
        card = _extract_html_recipe(html)
        if card:
            connection.send_result(
                msg["id"],
                {
                    "success": True,
                    "recipe": {
                        "name": card["name"] or "Imported Recipe",
                        "ingredients": card["ingredients"],
                        "ingredient_groups": card["ingredient_groups"],
                        "instructions": card["instructions"],
                        "servings": card["servings"],
                        "image": card["image"],
                        "source_url": url,
                        "prep_time": "",
                        "cook_time": "",
                    },
                },
            )
            return
    if not recipe_data:
        connection.send_result(
            msg["id"],
            {
                "success": False,
                "error": "Couldn't find recipe data on that page - it may not use the standard format most recipe sites include for Google/Pinterest. Try a different page, or enter the recipe by hand.",
            },
        )
        return

    ingredients_raw = recipe_data.get("recipeIngredient") or recipe_data.get("ingredients") or []
    if isinstance(ingredients_raw, str):
        ingredients_raw = [ingredients_raw]
    ingredients = [str(i).strip() for i in ingredients_raw if str(i).strip()]
    # 2026.11.1.10: many sites put their section headings ("For the sauce:", "SAUCE", or just "Sauce") straight into
    # the ingredient list - those become sections instead of ingredients. Otherwise the page's own list is checked.
    ingredients, ingredient_groups = _split_ingredient_headings(
        [{"text": _html_text(i), "group": "", "bulleted": None, "blank_before": None} for i in ingredients]
    )
    if not any(ingredient_groups):
        ingredient_groups = _html_ingredient_groups(html, ingredients)

    servings_raw = recipe_data.get("recipeYield") or recipe_data.get("yield")
    if isinstance(servings_raw, list) and servings_raw:
        servings_raw = servings_raw[0]
    servings = str(servings_raw).strip() if servings_raw is not None else ""

    connection.send_result(
        msg["id"],
        {
            "success": True,
            "recipe": {
                "name": _schema_text(recipe_data.get("name")) or "Imported Recipe",
                "ingredients": ingredients,
                "instructions": _schema_instructions(recipe_data.get("recipeInstructions")),
                "ingredient_groups": ingredient_groups,
                "servings": servings,
                "image": _schema_image(recipe_data.get("image")),
                "source_url": url,
                "prep_time": _format_iso_duration(recipe_data.get("prepTime")),
                "cook_time": _format_iso_duration(recipe_data.get("cookTime")),
            },
        },
    )


_SERVINGS_TEXT_RE = re.compile(r"(?:serves|servings?)\s*:?\s*(\d+)", re.IGNORECASE)
_INGREDIENTS_HEADER_RE = re.compile(r"^ingredients\s*:?$", re.IGNORECASE)
_INSTRUCTIONS_HEADER_RE = re.compile(r"^(instructions|directions|method|steps|preparation)\s*:?$", re.IGNORECASE)
_TEXT_LEADING_BULLET_RE = re.compile(r"^\s*(?:[-*•]|\d+[\.\)])\s*")


def _parse_recipe_text(text: str) -> dict:
    """Best-effort split of a hand-pasted recipe (no structured schema.org metadata available the way parse_recipe_url gets from a page"""
    name = ""
    servings = ""
    ingredients: list[str] = []
    ingredient_groups: list[str] = []
    ingredient_items: list[dict] = []
    blank_seen = False
    group = ""
    instructions: list[str] = []
    section: str | None = None  # None | "ingredients" | "instructions"
    instruction_buffer: list[str] = []

    def flush_instruction() -> None:
        if instruction_buffer:
            instructions.append(" ".join(instruction_buffer).strip())
            instruction_buffer.clear()

    for raw_line in text.splitlines():
        line = raw_line.strip()
        if not line:
            blank_seen = True
            # Flush on blank lines once we're past the title, whether that's inside a real "Instructions:" section or the no-header fallback below
            if section != "ingredients" and name:
                flush_instruction()
            continue
        blank_before, blank_seen = blank_seen, False
        if _INGREDIENTS_HEADER_RE.match(line):
            section = "ingredients"
            group = ""
            continue
        if _INSTRUCTIONS_HEADER_RE.match(line):
            flush_instruction()
            section = "instructions"
            continue
        # 2026.11.1.10: sections - "Sauce Ingredients" / "Ingredients for the sauce", "Sauce Instructions", and
        # plain headings ("Chicken:", "For the sauce", "## Pasta") inside either list
        sec_ing = _SECTION_INGREDIENTS_RE.match(line) if name else None
        if sec_ing and not re.search(r"\d", line) and len(line.split()) <= _SECTION_WORDS_MAX + 1:
            section = "ingredients"
            group = _clean_section_name(sec_ing.group("a") or sec_ing.group("b"))
            continue
        sec_ins = _SECTION_INSTRUCTIONS_RE.match(line) if name else None
        if sec_ins and not re.search(r"\d", line) and len(line.split()) <= _SECTION_WORDS_MAX + 1:
            flush_instruction()
            section = "instructions"
            heading = _clean_section_name(sec_ins.group("a") or sec_ins.group("b"))
            if heading:
                instructions.append(f"## {heading}")
            continue
        heading = _section_heading(line) if name else None
        if heading:
            if section == "ingredients":
                group = heading
            else:
                flush_instruction()
                instructions.append(f"## {heading}")
            continue
        servings_match = _SERVINGS_TEXT_RE.search(line)
        if servings_match and not servings and len(line) <= len(servings_match.group(0)) + 12:
            # A standalone "Serves 4" / "Servings: 4" line - captured, not
            # also kept as part of the name/ingredients/instructions text.
            servings = servings_match.group(1)
            continue
        if section is None and not name:
            name = _TEXT_LEADING_BULLET_RE.sub("", line)
            continue
        # No "Ingredients:" header ever showed up (section still None, past the title line)
        effective_section = section or "instructions"
        if effective_section == "ingredients":
            ingredient_items.append({
                "text": _TEXT_LEADING_BULLET_RE.sub("", line), "group": group,
                "bulleted": bool(_TEXT_LEADING_BULLET_RE.match(raw_line)), "blank_before": blank_before,
            })
        else:
            if _TEXT_LEADING_BULLET_RE.match(raw_line) or not instruction_buffer:
                flush_instruction()
                instruction_buffer.append(_TEXT_LEADING_BULLET_RE.sub("", line))
            else:
                # An unbulleted continuation line - almost always the same step wrapped onto multiple lines by whatever it was copied from, not a new step.
                instruction_buffer.append(line)
    flush_instruction()

    # bare headings ("Chicken" on a line of its own) inside the ingredients
    ingredients, ingredient_groups = _split_ingredient_headings(ingredient_items)
    if not any(ingredient_groups):
        ingredient_groups = []
    return {
        "name": name, "ingredients": ingredients, "ingredient_groups": ingredient_groups,
        "instructions": instructions, "servings": servings,
    }


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/parse_recipe_text",
        vol.Required("text"): str,
    }
)
@websocket_api.async_response
async def _ws_parse_recipe_text(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Best-effort parse of hand-pasted recipe text into the same shape family_hub/parse_recipe_url returns"""
    text = str(msg["text"])
    if not text.strip():
        connection.send_result(msg["id"], {"success": False, "error": "Paste some recipe text first."})
        return

    parsed = _parse_recipe_text(text)
    connection.send_result(
        msg["id"],
        {
            "success": True,
            "recipe": {
                "name": parsed["name"] or "Pasted Recipe",
                "ingredients": parsed["ingredients"],
                "instructions": parsed["instructions"],
                "ingredient_groups": parsed["ingredient_groups"],
                "servings": parsed["servings"],
                "image": "",
                "source_url": "",
            },
        },
    )


# Known unit words recognized when splitting a raw ingredient line like "2 cups all-purpose flour" into an amount/unit prefix and the
_INGREDIENT_UNIT_WORDS = {
    "cups", "cup", "c", "tablespoons", "tablespoon", "tbsp", "tbsps",
    "teaspoons", "teaspoon", "tsp", "tsps", "ounces", "ounce", "oz",
    "pounds", "pound", "lbs", "lb", "grams", "gram", "g", "kilograms",
    "kilogram", "kg", "liters", "liter", "l", "milliliters", "milliliter",
    "ml", "pinch", "pinches", "cloves", "clove", "cans", "can", "packages",
    "package", "pkg", "slices", "slice", "pieces", "piece", "dozen", "dz",
}
_INGREDIENT_LEAD_RE = re.compile(
    r"^\s*(?P<amount>\d+\s+\d/\d|\d+/\d+|\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?)"
    r"\s*(?P<unit>[a-zA-Z]+)?\.?\s+(?P<rest>\S.*)$"
)

def _fully_unescape_html(text: str) -> str:
    """Repeatedly html.unescape()s `text` until a pass makes no further change, instead of assuming a single pass is enough."""
    for _ in range(5):
        unescaped = html.unescape(text)
        if unescaped == text:
            return text
        text = unescaped
    return text


# The "Salt and Pepper Problem": both link-imported (schema.org recipeIngredient array) and hand-pasted recipes overwhelmingly list these two
_AND_JOINER_RE = re.compile(r"\s*(?:,\s*)?(?:\band\b|&)\s*", re.IGNORECASE)
_SALT_WORD_RE = re.compile(r"\bsalt\b", re.IGNORECASE)
_PEPPER_WORD_RE = re.compile(r"\bpepper\b", re.IGNORECASE)
_SEASONING_TRAILING_QUALIFIER_RE = re.compile(
    r",?\s*(to taste|for seasoning|for taste|as needed|to season)\s*$", re.IGNORECASE
)


def _split_combined_salt_pepper_line(raw: str) -> list[str]:
    """Splits a single "salt and pepper"-style combined line into two
    independent ingredient lines, one per seasoning, so each can be
    tracked/matched on its own instead of collapsing into one mismatched
    row.

    Deliberately narrow: only triggers when the line has exactly one
    and/& joiner with a "salt" word on one side and a "pepper" word on the
    other, so it won't touch unrelated "X and Y" lines (like "macaroni and
    cheese") or longer multi-item lists (like "salt, pepper, and paprika") -
    both of those are left exactly as typed rather than guessed at. Any
    non-matching or ambiguous line is returned unchanged as a single-item
    list, so callers can always just `.extend()` the result.
    """
    text = raw.strip()
    if not text or not (_SALT_WORD_RE.search(text) and _PEPPER_WORD_RE.search(text)):
        return [raw]
    parts = _AND_JOINER_RE.split(text)
    if len(parts) != 2:
        return [raw]
    left, right = (p.strip(" ,") for p in parts)
    if not left or not right:
        return [raw]
    has_salt_left, has_pepper_left = bool(_SALT_WORD_RE.search(left)), bool(_PEPPER_WORD_RE.search(left))
    has_salt_right, has_pepper_right = bool(_SALT_WORD_RE.search(right)), bool(_PEPPER_WORD_RE.search(right))
    # Exactly one side must carry "salt" and the other "pepper" - if both words ended up on the same side
    if not (
        (has_salt_left and has_pepper_right and not has_pepper_left and not has_salt_right)
        or (has_pepper_left and has_salt_right and not has_salt_left and not has_pepper_right)
    ):
        return [raw]
    # A trailing qualifier like "to taste" is usually only written once, attached to the second half after the and/& split
    trailing = _SEASONING_TRAILING_QUALIFIER_RE.search(right) or _SEASONING_TRAILING_QUALIFIER_RE.search(left)
    if trailing:
        qualifier = trailing.group(0).strip(" ,")
        left = f"{_SEASONING_TRAILING_QUALIFIER_RE.sub('', left).strip(' ,')}, {qualifier}"
        right = f"{_SEASONING_TRAILING_QUALIFIER_RE.sub('', right).strip(' ,')}, {qualifier}"
    return [left, right]


def _parse_ingredient_line(raw: str) -> dict:
    """Best-effort split of a raw ingredient line into an amount prefix, a recognized unit word (if any)"""
    text = raw.strip()
    match = _INGREDIENT_LEAD_RE.match(text)
    if not match:
        return {"amount_text": "", "unit_text": "", "product_text": text}
    unit = (match.group("unit") or "").strip().lower()
    rest = match.group("rest").strip()
    if unit and unit not in _INGREDIENT_UNIT_WORDS:
        # E.g. "2 large eggs" - "large" isn't a real unit, so it belongs
        # with the product text, not thrown away as a misread unit.
        return {"amount_text": match.group("amount").strip(), "unit_text": "", "product_text": f"{unit} {rest}".strip()}
    return {"amount_text": match.group("amount").strip(), "unit_text": unit, "product_text": rest}


_QUANTITY_FRACTION_MAP = {
    "¼": 0.25, "½": 0.5, "¾": 0.75,
    "⅓": 1 / 3, "⅔": 2 / 3,
    "⅕": 0.2, "⅖": 0.4, "⅗": 0.6, "⅘": 0.8,
    "⅙": 1 / 6, "⅚": 5 / 6,
    "⅛": 0.125, "⅜": 0.375, "⅝": 0.625, "⅞": 0.875,
}
_QUANTITY_MIXED_RE = re.compile(r"^(\d+)\s+(\d+)/(\d+)$")
_QUANTITY_FRACTION_RE = re.compile(r"^(\d+)/(\d+)$")
_QUANTITY_DECIMAL_FRACTION_RE = re.compile(
    r"^(\d+(?:\.\d+)?)?([¼½¾⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞])?$"
)
_QUANTITY_RANGE_RE = re.compile(r"^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$")


def _parse_quantity_token(token: str) -> float | None:
    """"1 1/2" / "1/2" / "1½" / "½" / "2" / "2.5" / "1-2" -> a plain float,
    the same conversion the card's own _parseQuantityToken does client-side
    for the Recipe Viewer's servings scaler - kept in sync deliberately so a
    quantity that scales cleanly there also gets a real numeric `amount` on
    import instead of being discarded as pure display text.

    A plain range ("1-2 potatoes", "3-4 cloves garlic") resolves to its
    upper bound rather than being given up on as unparseable - the old
    behavior left very ordinary countable ingredients
    ("1-2 russet potatoes") defaulting to "Don't count toward stock"
    every time, since the card's own no_stock default is just "did the
    backend hand back a usable number or not" (see
    family-week-calendar-card.js). Picking the upper bound errs toward
    having enough stock counted rather than running short - the same
    "when in doubt, round up" choice already made elsewhere for a recipe
    planned more than once with different Servings values (see
    _groupWeekGrocyRecipes in the card).

    Returns None for anything else that isn't a single clean quantity or
    range - no leading number at all ("a pinch of salt"), or blank input -
    so the caller knows to leave the ingredient's Grocy stock-math amount
    unset (via not_check_stock_fulfillment) rather than invent a number
    that isn't actually in the recipe.
    """
    token = (token or "").strip()
    if not token:
        return None
    match = _QUANTITY_MIXED_RE.match(token)
    if match:
        return int(match.group(1)) + int(match.group(2)) / int(match.group(3))
    match = _QUANTITY_FRACTION_RE.match(token)
    if match:
        return int(match.group(1)) / int(match.group(2))
    match = _QUANTITY_DECIMAL_FRACTION_RE.match(token)
    if match and (match.group(1) or match.group(2)):
        whole = float(match.group(1)) if match.group(1) else 0.0
        frac = _QUANTITY_FRACTION_MAP.get(match.group(2), 0.0) if match.group(2) else 0.0
        return whole + frac
    match = _QUANTITY_RANGE_RE.match(token)
    if match:
        return float(match.group(2))
    return None


def _has_grocy_unit_conversion(
    from_qu_id: int, to_qu_id: int, product_id: int | None, conversions: list[dict]
) -> bool:
    """Whether Grocy has a way to convert an ingredient's chosen unit into the amount its matched product is actually tracked in (qu_id_stock)"""
    if from_qu_id == to_qu_id:
        return True
    for conv in conversions:
        if not isinstance(conv, dict):
            continue
        conv_product_id = conv.get("product_id")
        if conv_product_id is not None and int(conv_product_id) != int(product_id or -1):
            continue
        pair = {conv.get("from_qu_id"), conv.get("to_qu_id")}
        if pair == {from_qu_id, to_qu_id}:
            return True
    return False


def _resolve_grocy_unit_conversion_factor(
    from_qu_id: int, to_qu_id: int, product_id: int | None, conversions: list[dict]
) -> float | None:
    """The numeric factor to multiply an amount expressed in from_qu_id by, to get the equivalent amount in to_qu_id - unlike _has_grocy_unit_ conversion above"""
    if from_qu_id == to_qu_id:
        return 1.0
    best: tuple[float, bool] | None = None
    for conv in conversions:
        if not isinstance(conv, dict):
            continue
        conv_product_id = conv.get("product_id")
        is_specific = conv_product_id is not None
        if is_specific and int(conv_product_id) != int(product_id or -1):
            continue
        try:
            factor = float(conv.get("factor"))
        except (TypeError, ValueError):
            continue
        if factor <= 0:
            continue
        c_from, c_to = conv.get("from_qu_id"), conv.get("to_qu_id")
        if c_from == from_qu_id and c_to == to_qu_id:
            candidate = factor
        elif c_from == to_qu_id and c_to == from_qu_id:
            candidate = 1.0 / factor
        else:
            continue
        if best is None or (is_specific and not best[1]):
            best = (candidate, is_specific)
    return best[0] if best else None


# Standard cooking-measurement conversions family_hub can compute itself, with no help from Grocy's own
_STANDARD_UNIT_CONVERSIONS = {
    # Volume, base unit = milliliter.
    "teaspoon": ("volume", 4.92892),
    "tablespoon": ("volume", 14.7868),
    "fluid ounce": ("volume", 29.5735),
    "cup": ("volume", 236.588),
    "pint": ("volume", 473.176),
    "quart": ("volume", 946.353),
    "gallon": ("volume", 3785.41),
    "milliliter": ("volume", 1.0),
    "liter": ("volume", 1000.0),
    # Weight, base unit = gram.
    "ounce": ("weight", 28.3495),
    "pound": ("weight", 453.592),
    "gram": ("weight", 1.0),
    "kilogram": ("weight", 1000.0),
    # Count - "dozen" is the one count word with a fixed, universal size (always 12)
    "dozen": ("count", 12.0),
    "each": ("count", 1.0),
    "piece": ("count", 1.0),
}
# Maps common abbreviations/spellings/plurals seen in both recipe text and a household's own Grocy unit names onto the canonical names used
_UNIT_NAME_ALIASES = {
    # the single-letter "t"/"T" entries this dict used to have (t -> teaspoon, T -> tablespoon) are deliberately gone.
    "tsp": "teaspoon", "tsps": "teaspoon", "teaspoons": "teaspoon",
    "tbsp": "tablespoon", "tbsps": "tablespoon", "tbs": "tablespoon", "tablespoons": "tablespoon",
    "fl oz": "fluid ounce", "fl. oz.": "fluid ounce", "fluid ounces": "fluid ounce",
    "c": "cup", "cups": "cup",
    "pt": "pint", "pints": "pint",
    "qt": "quart", "quarts": "quart",
    "gal": "gallon", "gallons": "gallon",
    "ml": "milliliter", "milliliters": "milliliter", "millilitre": "milliliter", "millilitres": "milliliter",
    "l": "liter", "liters": "liter", "litre": "liter", "litres": "liter",
    "oz": "ounce", "ounces": "ounce",
    "lb": "pound", "lbs": "pound", "pounds": "pound",
    "g": "gram", "grams": "gram",
    "kg": "kilogram", "kilograms": "kilogram",
    "dz": "dozen", "doz": "dozen", "dozens": "dozen",
    "ea": "each", "eaches": "each",
    "pieces": "piece", "pcs": "piece", "pc": "piece",
}


def _normalize_unit_name_for_conversion(name: str) -> str:
    """Turns a Grocy quantity unit's own "name" field (whatever a household
    happened to type in when they set it up - "Tbsp", "TABLESPOON",
    "tablespoons") into the canonical key used in _STANDARD_UNIT_CONVERSIONS,
    so a match isn't missed purely over capitalization or an abbreviation."""
    key = (name or "").strip().lower()
    return _UNIT_NAME_ALIASES.get(key, key)


def _match_unit_text_against_existing(
    unit_text: str, units: list[dict]
) -> tuple[int, str, float] | None:
    """matches a recipe ingredient line's own raw unit text (e.g.
    "tsp", "Tsp.", "TSPs") against a household's EXISTING Grocy quantity
    units, preferring the same alias-based canonical matching
    _sync_standard_unit_conversions already uses for conversions
    (_normalize_unit_name_for_conversion/_UNIT_NAME_ALIASES) over plain
    difflib character-similarity (_best_text_match).

    This exists because _best_text_match alone was missing exactly this
    case: "tsp" vs "teaspoon" only scores ~0.55 on difflib's ratio (well
    under its 0.6 cutoff) since the two strings barely overlap character-
    for-character, even though they obviously mean the same thing to a
    person. A household that already had a "Teaspoon" unit in Grocy but
    wrote "tsp"/"Tsp"/"TSPs" in their own recipes got no match at all -
    which fed into "+ Add new unit" and could create a near-duplicate
    ("tsp" AND "Teaspoon" both existing as separate real Grocy units) for
    a household that already had the real thing.

    Tries, in order: (1) exact case-insensitive name match (unchanged fast
    path, same as before this existed); (2) alias-canonical match - both
    the query and every candidate's name normalize to the same
    _UNIT_NAME_ALIASES canonical key (first candidate to reach a given
    canonical key wins if a household happens to have two units that
    normalize the same way - a genuinely ambiguous setup with no safe way
    to pick between them, same reasoning _sync_standard_unit_conversions
    uses for its own "ambiguous_units" skip, just resolved here by
    priority-order instead of skipping outright, since this call site
    always needs to return its single best guess or nothing); (3) falls
    back to the existing plain fuzzy match for anything neither of those
    catches (typos, partial words, multi-word unit phrases) - this never
    makes matching MORE conservative than before, only fixes the specific
    known-abbreviation gap.
    """
    query = (unit_text or "").strip()
    if not query:
        return None
    unit_rows = [u for u in units if isinstance(u, dict) and "id" in u]
    query_lower = query.lower()
    for u in unit_rows:
        if str(u.get("name") or "").strip().lower() == query_lower:
            return (u["id"], u.get("name", ""), 1.0)
    query_canonical = _normalize_unit_name_for_conversion(query)
    if query_canonical:
        for u in unit_rows:
            candidate_canonical = _normalize_unit_name_for_conversion(u.get("name", ""))
            if candidate_canonical and candidate_canonical == query_canonical:
                return (u["id"], u.get("name", ""), 1.0)
    candidates = [(u["id"], u.get("name", "")) for u in unit_rows]
    return _best_text_match(query, candidates, cutoff=0.6)


def _resolve_standard_unit_conversion_factor(from_name: str, to_name: str) -> float | None:
    """The factor to multiply an amount in from_name's unit by to get the equivalent amount in to_name's unit, using nothing but fixed"""
    from_key = _normalize_unit_name_for_conversion(from_name)
    to_key = _normalize_unit_name_for_conversion(to_name)
    from_entry = _STANDARD_UNIT_CONVERSIONS.get(from_key)
    to_entry = _STANDARD_UNIT_CONVERSIONS.get(to_key)
    if not from_entry or not to_entry:
        return None
    from_category, from_factor = from_entry
    to_category, to_factor = to_entry
    if from_category != to_category:
        return None
    return from_factor / to_factor


def _standard_unit_conversion_pairs() -> list[tuple[str, str, float]]:
    """Every DIRECT pairwise combination of family_hub's own standard English/metric units within the same measurement category - teaspoon to tablespoon"""
    pairs: list[tuple[str, str, float]] = []
    measurement_units = {
        name: entry for name, entry in _STANDARD_UNIT_CONVERSIONS.items() if entry[0] in ("volume", "weight")
    }
    for (name_a, (category_a, factor_a)), (name_b, (category_b, factor_b)) in itertools.combinations(
        measurement_units.items(), 2
    ):
        if category_a != category_b:
            continue
        pairs.append((name_a, name_b, factor_a / factor_b))
    return pairs


async def _sync_standard_unit_conversions(session, url: str, api_key: str) -> dict:
    """Ensure this household's own Grocy instance has a real, direct, global quantity_unit_conversions row for every standard English/metric unit pair it actually has"""
    summary = {"checked": 0, "added": 0, "fixed": 0, "unchanged": 0, "errors": 0, "ambiguous_units": []}
    try:
        units = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_units")
        conversions = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_unit_conversions")
    except Exception:  # noqa: BLE001 - see docstring, this must never block integration startup
        summary["errors"] += 1
        return summary

    unit_rows = [u for u in units if isinstance(u, dict) and "id" in u] if isinstance(units, list) else []
    canonical_to_id: dict[str, int] = {}
    ambiguous: set[str] = set()
    for u in unit_rows:
        canonical = _normalize_unit_name_for_conversion(u.get("name", ""))
        if canonical not in _STANDARD_UNIT_CONVERSIONS:
            continue
        if canonical in canonical_to_id and canonical_to_id[canonical] != u["id"]:
            ambiguous.add(canonical)
            continue
        canonical_to_id[canonical] = u["id"]
    for name in ambiguous:
        canonical_to_id.pop(name, None)
    summary["ambiguous_units"] = sorted(ambiguous)

    global_rows = [
        c for c in conversions if isinstance(c, dict) and c.get("product_id") is None
    ] if isinstance(conversions, list) else []
    # Keyed by the unordered pair of ids, since a conversion row could have been entered in either direction
    global_rows_by_pair: dict[frozenset, dict] = {}
    for row in global_rows:
        from_id, to_id = row.get("from_qu_id"), row.get("to_qu_id")
        if from_id is None or to_id is None:
            continue
        global_rows_by_pair[frozenset((from_id, to_id))] = row

    for name_a, name_b, factor_a_to_b in _standard_unit_conversion_pairs():
        id_a = canonical_to_id.get(name_a)
        id_b = canonical_to_id.get(name_b)
        if id_a is None or id_b is None or id_a == id_b:
            continue
        summary["checked"] += 1
        existing = global_rows_by_pair.get(frozenset((id_a, id_b)))
        if existing is None:
            try:
                await _grocy_api_post(
                    session,
                    url,
                    api_key,
                    "/api/objects/quantity_unit_conversions",
                    {"from_qu_id": id_a, "to_qu_id": id_b, "factor": factor_a_to_b},
                )
                summary["added"] += 1
            except Exception:  # noqa: BLE001 - one bad pair must not abort the rest
                summary["errors"] += 1
            continue
        # The row could have been written in either direction - the factor
        # it should hold depends on which side its own from_qu_id lands on.
        expected_factor = factor_a_to_b if existing.get("from_qu_id") == id_a else (1 / factor_a_to_b)
        try:
            stored_factor = float(existing.get("factor"))
        except (TypeError, ValueError):
            stored_factor = None
        # A relative tolerance (not an absolute one) since these range from tiny (teaspoon->gallon is a factor of ~0.00065) to large (the reverse)
        if stored_factor is not None and expected_factor and abs(stored_factor - expected_factor) / abs(expected_factor) < 0.005:
            summary["unchanged"] += 1
            continue
        try:
            await _grocy_api_put(
                session,
                url,
                api_key,
                f"/api/objects/quantity_unit_conversions/{existing.get('id')}",
                {"factor": expected_factor},
            )
            summary["fixed"] += 1
        except Exception:  # noqa: BLE001 - one bad pair must not abort the rest
            summary["errors"] += 1

    return summary


async def _maybe_sync_standard_unit_conversions(
    hass: HomeAssistant, entry: ConfigEntry, store: Store
) -> None:
    """Runs family_hub's standard-unit-conversion sync against this
    household's Grocy once per _STANDARD_UNIT_CONVERSIONS "generation" (see
    GROCY_CONVERSIONS_SYNC_GENERATION's own docstring in const.py) - called
    from async_setup_entry, but scheduled as its own background task (see
    hass.async_create_task at the call site) so a slow or unreachable Grocy
    can never delay the rest of the integration's own startup.

    The generation marker is only advanced on a clean run (no errors at
    all) - a run that hit any POST/PUT failures (a flaky connection, Grocy
    mid-restart) is left to retry again on the next Home Assistant restart
    rather than being marked done and silently leaving some pairs unfixed
    until the next code change happens to bump the generation number again.
    """
    url = entry.options.get(CONF_GROCY_URL) or ""
    api_key = entry.options.get(CONF_GROCY_API_KEY) or ""
    if not url or not api_key:
        return
    state = await store.async_load() or {}
    if state.get("generation") == GROCY_CONVERSIONS_SYNC_GENERATION:
        return
    session = _grocy_session(hass, entry)
    summary = await _sync_standard_unit_conversions(session, url, api_key)
    if summary["errors"]:
        _LOGGER.warning(
            "Family Hub: standard unit conversion sync to Grocy hit %d error(s) (added %d, fixed %d) - will retry next restart",
            summary["errors"],
            summary["added"],
            summary["fixed"],
        )
        return
    if summary["added"] or summary["fixed"]:
        _LOGGER.info(
            "Family Hub: synced standard unit conversions to Grocy (added %d, fixed %d, already correct %d)",
            summary["added"],
            summary["fixed"],
            summary["unchanged"],
        )
    if summary["ambiguous_units"]:
        _LOGGER.warning(
            "Family Hub: skipped standard unit conversions for ambiguous Grocy unit name(s) matching more than one of your own units: %s",
            ", ".join(summary["ambiguous_units"]),
        )
    await store.async_save({"generation": GROCY_CONVERSIONS_SYNC_GENERATION})


async def _round_up_shopping_list_amounts_to_purchase_units(
    session, url: str, api_key: str, product_ids: set[int], list_id: int = 1
) -> int:
    """After Grocy's own add-not-fulfilled-products-to-shoppinglist writes shopping-list rows for a recipe's missing ingredients"""
    try:
        rows = await _grocy_api_get(
            session, url, api_key, f"/api/objects/shopping_list?query[]=shopping_list_id={list_id}"
        )
        products = await _grocy_api_get(session, url, api_key, "/api/objects/products")
        conversions = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_unit_conversions")
    except Exception:  # noqa: BLE001 - see docstring, never blocks the push itself
        return 0

    products_by_id = (
        {p["id"]: p for p in products if isinstance(p, dict) and "id" in p} if isinstance(products, list) else {}
    )
    conversion_rows = [c for c in conversions if isinstance(c, dict)] if isinstance(conversions, list) else []

    adjusted = 0
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict):
            continue
        product_id = row.get("product_id")
        if product_id not in product_ids:
            continue
        product = products_by_id.get(product_id)
        if not product:
            continue
        purchase_qu_id = product.get("qu_id_purchase") or product.get("qu_id_stock")
        current_qu_id = row.get("qu_id") or product.get("qu_id_stock")
        if not purchase_qu_id or not current_qu_id or current_qu_id == purchase_qu_id:
            continue
        try:
            current_amount = float(row.get("amount") or 0)
        except (TypeError, ValueError):
            continue
        if current_amount <= 0:
            continue
        factor = _resolve_grocy_unit_conversion_factor(current_qu_id, purchase_qu_id, product_id, conversion_rows)
        if not factor:
            continue
        # round() first to absorb float noise (e.g. 2.0000000002) before ceil
        new_amount = math.ceil(round(current_amount * factor, 6))
        if new_amount <= 0 or row.get("id") is None:
            continue
        try:
            await _grocy_api_put(
                session,
                url,
                api_key,
                f"/api/objects/shopping_list/{row['id']}",
                {"amount": new_amount, "qu_id": purchase_qu_id},
            )
            adjusted += 1
        except Exception:  # noqa: BLE001 - one row failing to convert shouldn't block the rest
            continue
    return adjusted


def _best_text_match(query: str, candidates: list[tuple[int, str]], cutoff: float = 0.5):
    """Plain case-insensitive text-similarity match (stdlib difflib, no extra dependency) of `query` against a list of (id, name) candidates."""
    query_lower = query.strip().lower()
    if not query_lower:
        return None
    best = None
    for candidate_id, name in candidates:
        score = difflib.SequenceMatcher(None, query_lower, (name or "").strip().lower()).ratio()
        if best is None or score > best[2]:
            best = (candidate_id, name, score)
    if best and best[2] >= cutoff:
        return best
    return None


def _whole_word_product_match(query: str, candidates: list[tuple[int, str]]):
    """A second-chance match for short, generic single-word ingredients
    ("Salt", "Pepper", "Sugar", "Butter", ...) that _best_text_match's
    difflib ratio misses purely because they're so much shorter than the
    specific real product name that already covers them - "salt" vs.
    "Table Salt" scores only ~0.57 (2*overlap/combined-length), just under
    the 0.6 cutoff, even though "Table Salt" is obviously the same product.
    A concrete case: the review screen offered the
    curated reference-list suggestion ("Looks like Table Salt...") instead
    of matching their own already-existing "Table Salt"/"Black Pepper"
    Grocy products directly.

    Deliberately narrow to avoid reintroducing the shared-word false match
    the 0.6 cutoff above was raised to prevent (see that cutoff's own
    comment - "chicken or vegetable stock" wrongly matching "Vegetable
    Oil"): only fires for a single-word query (a multi-word phrase already
    gets a fair shot from the ratio-based match, and carries the same
    false-positive risk that raised the cutoff in the first place), and
    only counts a match where that whole word appears as its own word in
    the candidate name (not as part of a different word). Among multiple
    hits the shortest candidate name wins - "Salt" over "Salted Butter" for
    a query of "salt" - since fewer extra words means it's more likely the
    plain product rather than a different one that merely shares the word.
    Only ever pre-fills the review screen's dropdown, never anything
    final - the existing manual picker is still right there to correct it.
    """
    words = [w for w in re.findall(r"[a-zA-Z']+", query.lower())]
    if len(words) != 1 or len(words[0]) < 3:
        return None
    word = words[0]
    word_re = re.compile(rf"\b{re.escape(word)}\b", re.IGNORECASE)
    hits = [(cid, name) for cid, name in candidates if name and word_re.search(name)]
    if not hits:
        return None
    best_id, best_name = min(hits, key=lambda h: len(h[1]))
    return (best_id, best_name, 0.6)


_PEPPER_VEGETABLE_WORDS = {
    "bell", "sweet", "chili", "chile", "banana", "poblano", "jalapeno",
    "jalapeño", "habanero", "cubanelle", "shishito", "serrano", "anaheim",
    "cherry", "pepperoncini", "pimento", "pimiento", "capsicum",
}


def _pepper_kind(text: str) -> str | None:
    """Whether `text` refers to the pepper *vegetable* or the pepper *spice* - see _PEPPER_VEGETABLE_WORDS above for why that distinction needs its own check."""
    words = set(re.findall(r"[a-zA-Z']+", text.lower()))
    if "peppercorn" in words or "peppercorns" in words:
        return "spice"
    if "pepper" not in words and "peppers" not in words:
        return None
    if words & _PEPPER_VEGETABLE_WORDS:
        return "vegetable"
    return "spice"


# A recipe ingredient often names a *processed form* of something that also exists as a genuinely different
_PROCESSED_FORM_WORDS = {
    "powder", "powdered", "granulated", "ground", "dried", "dehydrated", "minced",
}
_WHOLE_FORM_WORDS = {"whole", "fresh"}
_BASE_INGREDIENT_WORDS = {
    # herbs - dried vs. fresh
    "basil", "oregano", "thyme", "parsley", "rosemary", "sage", "tarragon",
    "marjoram", "chives",
    # produce / aromatics - dried or powdered vs. fresh
    "garlic", "ginger", "onion", "onions", "cranberry", "cranberries", "mango",
    # spice / condiment - a bare product name could plausibly be either form
    "mustard", "clove", "cloves",
    # meat - ground vs. whole animal or a specific whole cut
    "chicken", "beef", "turkey", "pork", "lamb", "veal", "venison", "duck",
}


def _ingredient_form_kind(text: str) -> str | None:
    """Whether `text` explicitly signals the *processed* form (ground, powdered, dried"""
    words = set(re.findall(r"[a-zA-Z']+", text.lower()))
    if not words & _BASE_INGREDIENT_WORDS:
        return None
    if words & _PROCESSED_FORM_WORDS:
        return "processed"
    if words & _WHOLE_FORM_WORDS:
        return "whole"
    return None


_GROCERY_REFERENCE_CANDIDATES: list[tuple[int, str]] | None = None

# Words real recipes routinely wrap around the actual grocery item - prep/cut instructions ("diced", "minced"), doneness/state ("cooked"
_INGREDIENT_DESCRIPTOR_WORDS = _INGREDIENT_UNIT_WORDS | {
    "diced", "chopped", "minced", "sliced", "shredded", "grated", "crushed",
    "cubed", "julienned", "peeled", "seeded", "cored", "trimmed", "torn",
    "melted", "softened", "room", "temperature", "cooked", "raw", "fresh",
    "frozen", "dried", "canned", "large", "medium", "small", "extra",
    "ripe", "ground", "boneless", "skinless", "lean", "coarse", "coarsely",
    "fine", "finely", "roughly", "thinly", "thickly", "kosher", "table",
    "packed", "divided", "optional", "into", "pieces", "cubes", "strips",
    "wedges", "halves", "quarters", "cloves", "clove", "plus", "more",
    "taste", "to", "for", "a", "an", "the", "of", "and", "or", "with",
    "such", "as", "one", "about", "approximately", "each",
}


def _strip_ingredient_asides(text: str) -> str:
    """Strips just the structural noise real recipes wrap around a
    grocery item: a parenthetical aside ("(thinly sliced)",
    "(roughly one large onion)") and everything after the first comma
    (usually a prep note, e.g. "onion, diced"). Deliberately does NOT
    also drop individual descriptor words like _clean_ingredient_
    reference_text below does for the reference-suggestion matcher -
    words like "or"/"and" carry real information about how different an
    ingredient line is from an unrelated product (see
    _ws_match_recipe_ingredients' real-product cutoff comment: dropping
    them shortens the string enough to inflate difflib's overlap ratio
    for things that aren't actually alike, e.g. "chicken or vegetable
    stock" scoring falsely close to "Vegetable Oil" once "or" is gone).
    Parens/trailing-comma noise alone is enough to recover a real match
    like "cooked deli ham (thinly sliced)" against an existing "Deli
    Ham" product, without that side effect.
    """
    text = re.sub(r"\([^)]*\)", " ", text)
    text = text.split(",")[0]
    return re.sub(r"\s+", " ", text).strip()


# For example, "2 tablespoons extra virgin olive oil" would not match an existing "Olive Oil" product at all
_OIL_GRADE_WORDS = {"extra", "extra-virgin", "virgin"}


def _strip_oil_grade_words(text: str) -> str:
    words = [w for w in text.split() if w.lower().strip("-") not in _OIL_GRADE_WORDS]
    return " ".join(words).strip()


# For example, "boneless skinless chicken breasts" would not tie to an existing "Chicken Breast" product at all
_MEAT_CUT_WORDS = {"boneless", "skinless", "bone-in", "skin-on", "skin-off"}


def _strip_meat_cut_words(text: str) -> str:
    words = [w for w in text.split() if w.lower().strip("-") not in _MEAT_CUT_WORDS]
    return " ".join(words).strip()


# _ingredient_form_kind (above) treats an unqualified product name as neither "processed" nor "whole" - correct for garlic/onion/herbs
_BARE_PRODUCT_IS_PROCESSED_WORDS = {"mustard"}


def _clean_ingredient_reference_text(text: str) -> str:
    """Strips the descriptive noise real recipes put around a grocery item
    before reference-matching: a parenthetical aside
    ("(roughly one large onion)"), everything after the first comma
    (usually a prep note, e.g. "onion, diced" or "garlic cloves, (minced)"),
    and _INGREDIENT_DESCRIPTOR_WORDS. Only feeds _match_grocery_reference -
    the ingredient text shown to the person and matched against their own
    real Grocy products is untouched.
    """
    text = _strip_ingredient_asides(text)
    words = [w for w in re.findall(r"[a-zA-Z']+", text.lower()) if w not in _INGREDIENT_DESCRIPTOR_WORDS]
    return " ".join(words).strip()


def _match_grocery_reference(query: str) -> dict | None:
    """Fuzzy-matches free ingredient text (the already-stripped "product"
    portion of a parsed ingredient line, e.g. "flour" out of "2 cups
    flour") against the curated GROCERY_REFERENCE list (grocery_reference.
    py) - for an ingredient that doesn't match anything already in this
    household's own Grocy, this is what powers the "+ Add new product"
    mini-form's suggested name/units on the recipe import review screen
    (see _ws_match_recipe_ingredients below).

    Matches against every item's name AND its aliases (candidates built
    once and cached at module scope - GROCERY_REFERENCE is static data, so
    there's no reason to rebuild this list on every ingredient of every
    recipe import), since a recipe is far more likely to say "flour" or
    "chicken breasts" than an item's own canonical reference name. Reuses
    _best_text_match's plain difflib scoring - same simple, no-dependency
    approach as every other fuzzy match in this file - with a
    deliberately higher cutoff than the 0.5 used for matching against a
    household's own real Grocy products, since a wrong suggestion here is
    worse than no suggestion at all (the person didn't ask for this one,
    it's just a convenience prefill they can also simply ignore).

    Tries the cleaned phrase as a whole first (so a multi-word reference
    name/alias like "garlic clove" or "chicken breast" still matches), then
    falls back to each of its remaining individual words on their own -
    "sweet onion" doesn't match "Onion" well as a whole string (difflib
    penalizes the extra word "sweet" quite a bit even though "onion" is a
    clean hit), but the word "onion" by itself matches perfectly. Keeps
    whichever of these scores best, so a real ingredient line with several
    descriptive words around the item still gets a confident suggestion.
    """
    global _GROCERY_REFERENCE_CANDIDATES
    if _GROCERY_REFERENCE_CANDIDATES is None:
        candidates: list[tuple[int, str]] = []
        for i, entry in enumerate(GROCERY_REFERENCE):
            candidates.append((i, entry["name"]))
            for alias in entry.get("aliases") or []:
                candidates.append((i, alias))
        _GROCERY_REFERENCE_CANDIDATES = candidates
    # Structural noise only (parens, everything after the first comma)
    asides_stripped = _strip_ingredient_asides(query)
    cleaned = _clean_ingredient_reference_text(query)
    best = None
    for text in (asides_stripped, cleaned):
        if not text or len(text) < 3:
            continue
        match = _best_text_match(text, _GROCERY_REFERENCE_CANDIDATES, cutoff=0.72)
        if match and (best is None or match[2] > best[2]):
            best = match
    # Single leftover words get a much higher cutoff than the phrase-level checks above
    for word in cleaned.split():
        if len(word) < 3:
            continue
        match = _best_text_match(word, _GROCERY_REFERENCE_CANDIDATES, cutoff=0.85)
        if not match:
            continue
        if best is None:
            best = match
        elif match[2] > best[2] and word not in best[1].lower():
            best = match
    if not best:
        return None
    idx, _matched_text, _score = best
    return GROCERY_REFERENCE[idx]


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/match_recipe_ingredients",
        vol.Required("ingredients"): [str],
        # 2026.11.1.10: the section each line is in ("Chicken", "Sauce"...), same order as ingredients; "" for none
        vol.Optional("groups"): [str],
    }
)
@websocket_api.async_response
async def _ws_match_recipe_ingredients(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Fuzzy-match a parsed recipe's raw ingredient lines against Grocy's existing product list"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(
            msg["id"], {"configured": False, "matches": [], "products": [], "units": [], "locations": []}
        )
        return

    session = _grocy_session(hass, entry)
    try:
        products = await _grocy_api_get(session, url, api_key, "/api/objects/products")
        units = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_units")
        locations = await _grocy_api_get(session, url, api_key, "/api/objects/locations")
        conversions = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_unit_conversions")
    except Exception as err:  # noqa: BLE001
        connection.send_result(
            msg["id"],
            {"configured": True, "matches": [], "products": [], "units": [], "locations": [], "error": str(err)},
        )
        return

    product_candidates = [(p["id"], p.get("name", "")) for p in products if isinstance(p, dict) and "id" in p]
    unit_candidates = [(u["id"], u.get("name", "")) for u in units if isinstance(u, dict) and "id" in u]
    location_candidates = [
        {"id": loc["id"], "name": loc.get("name", "")} for loc in locations if isinstance(loc, dict) and "id" in loc
    ]
    units_by_id = {u["id"]: u for u in units if isinstance(u, dict) and "id" in u}
    products_by_id = {p["id"]: p for p in products if isinstance(p, dict) and "id" in p}
    conversion_rows = [c for c in conversions if isinstance(c, dict)]
    # Resolves the reference list's plain unit NAMES ("pound", "cup"
    units_by_name_lower = {
        str(u.get("name") or "").strip().lower(): u["id"] for u in units if isinstance(u, dict) and "id" in u
    }

    # Some recipe sites' own schema.org JSON-LD embeds already-HTML-escaped (sometimes doubly so - "Salt &amp;amp
    expanded_ingredients: list[str] = []
    expanded_groups: list[str] = []
    in_groups = list(msg.get("groups") or [])
    for i, raw in enumerate(msg["ingredients"]):
        parts = _split_combined_salt_pepper_line(_fully_unescape_html(str(raw)))
        expanded_ingredients.extend(parts)
        expanded_groups.extend([str(in_groups[i] if i < len(in_groups) else "" or "").strip()] * len(parts))

    matches = []
    for raw_index, raw in enumerate(expanded_ingredients):
        parsed = _parse_ingredient_line(str(raw))
        # For example, an existing "Deli Ham" product would not be matched at all for an ingredient line like "cooked deli ham (thinly sliced)"
        cleaned_product_text = _strip_ingredient_asides(parsed["product_text"])
        if cleaned_product_text.lower() == parsed["product_text"].strip().lower():
            cleaned_product_text = ""
        # A narrower second chance for oil-grade noise words ("extra virgin olive oil" -> "olive oil") - see _strip_oil_grade_words - and
        _base_text = cleaned_product_text or parsed["product_text"]
        oil_grade_stripped = _strip_oil_grade_words(_base_text)
        if oil_grade_stripped.lower() == _base_text.strip().lower():
            oil_grade_stripped = ""
        meat_cut_stripped = _strip_meat_cut_words(_base_text)
        if meat_cut_stripped.lower() == _base_text.strip().lower():
            meat_cut_stripped = ""
        variant_texts = [
            t for t in (parsed["product_text"], cleaned_product_text, oil_grade_stripped, meat_cut_stripped) if t
        ]

        # An ingredient whose (possibly cleaned) text is an EXACT, case-insensitive name match for one of this household's own real Grocy products
        product_match = None
        for text in variant_texts:
            hit = next(
                (c for c in product_candidates if (c[1] or "").strip().lower() == text.strip().lower()), None
            )
            if hit:
                product_match = (hit[0], hit[1], 1.0)
                break

        if product_match is None:
            # Fuzzy tiers, retried against the next-best remaining candidate whenever the pepper-kind/ingredient-form-kind guards below reject the
            excluded_ids: set[int] = set()
            while True:
                candidates = [c for c in product_candidates if c[0] not in excluded_ids]
                if not candidates:
                    break
                # Raised from the plain _best_text_match default (0.5) - for example
                candidate = None
                for text in variant_texts:
                    text_match = _best_text_match(text, candidates, cutoff=0.6)
                    if text_match and (candidate is None or text_match[2] > candidate[2]):
                        candidate = text_match
                # Still nothing?
                if candidate is None:
                    candidate = _whole_word_product_match(cleaned_product_text or parsed["product_text"], candidates)
                if candidate is None:
                    break
                # Reject a match where the ingredient and the matched product are talking about different kinds of pepper
                rejected = False
                query_pepper_kind = _pepper_kind(cleaned_product_text or parsed["product_text"])
                match_pepper_kind = _pepper_kind(candidate[1])
                if query_pepper_kind and match_pepper_kind and query_pepper_kind != match_pepper_kind:
                    rejected = True
                # Same idea, one guard down, but for the broader fresh/ whole-vs-processed collision (garlic powder vs. Garlic, dried oregano vs. Oregano
                if not rejected:
                    query_form = _ingredient_form_kind(cleaned_product_text or parsed["product_text"])
                    match_form = _ingredient_form_kind(candidate[1])
                    match_words = set(re.findall(r"[a-zA-Z']+", candidate[1].lower()))
                    bare_counts_as_processed = match_form is None and bool(
                        match_words & _BARE_PRODUCT_IS_PROCESSED_WORDS
                    )
                    if query_form == "processed" and match_form != "processed" and not bare_counts_as_processed:
                        rejected = True
                    elif query_form == "whole" and match_form == "processed":
                        rejected = True
                if rejected:
                    excluded_ids.add(candidate[0])
                    continue
                product_match = candidate
                break

        # the direct fix for "the lookup table recognizes this ingredient AND it already exists in Grocy under that exact name
        if product_match is None:
            reference_entry = _match_grocery_reference(parsed["product_text"])
            if reference_entry:
                reference_names = [reference_entry["name"], *(reference_entry.get("aliases") or [])]
                crosscheck_match = None
                for name in reference_names:
                    hit = next(
                        (c for c in product_candidates if (c[1] or "").strip().lower() == name.strip().lower()),
                        None,
                    )
                    if hit:
                        crosscheck_match = (hit[0], hit[1], 1.0)
                        break
                if crosscheck_match is not None:
                    rejected = False
                    query_pepper_kind = _pepper_kind(cleaned_product_text or parsed["product_text"])
                    match_pepper_kind = _pepper_kind(crosscheck_match[1])
                    if query_pepper_kind and match_pepper_kind and query_pepper_kind != match_pepper_kind:
                        rejected = True
                    if not rejected:
                        query_form = _ingredient_form_kind(cleaned_product_text or parsed["product_text"])
                        match_form = _ingredient_form_kind(crosscheck_match[1])
                        match_words = set(re.findall(r"[a-zA-Z']+", crosscheck_match[1].lower()))
                        bare_counts_as_processed = match_form is None and bool(
                            match_words & _BARE_PRODUCT_IS_PROCESSED_WORDS
                        )
                        if query_form == "processed" and match_form != "processed" and not bare_counts_as_processed:
                            rejected = True
                        elif query_form == "whole" and match_form == "processed":
                            rejected = True
                    if not rejected:
                        product_match = crosscheck_match

        # was a plain _best_text_match call - see _match_unit_text_against_existing's own docstring for the real household abbreviation cases
        unit_match = _match_unit_text_against_existing(parsed["unit_text"], units) if parsed["unit_text"] else None
        amount_value = _parse_quantity_token(parsed["amount_text"])
        unit_id = unit_match[0] if unit_match else None
        product_id = product_match[0] if product_match else None
        # A conversion warning only means anything once there's both a real product to check against and a unit chosen to check it in
        unit_conversion_warning = None
        stock_unit_id = None
        stock_unit_name = None
        if product_id and unit_id:
            product = products_by_id.get(product_id) or {}
            stock_unit_id = product.get("qu_id_stock")
            stock_unit = units_by_id.get(stock_unit_id) if stock_unit_id else None
            stock_unit_name = stock_unit.get("name") if stock_unit else None
            if stock_unit_id and not _has_grocy_unit_conversion(unit_id, stock_unit_id, product_id, conversion_rows):
                chosen_unit_name = (unit_match[1] if unit_match else "") or "that unit"
                unit_conversion_warning = (
                    f"Grocy has no conversion from {chosen_unit_name} to {stock_unit_name or 'this product’s stock unit'} "
                    f"for {product_match[1]} - the amount may not be usable for stock math until you add one in Grocy, "
                    "or pick a different unit below."
                )
        # A reference suggestion is only worth computing (and only makes sense) when there's no real Grocy product already matched
        suggested_new_product = None
        if not product_id:
            reference_entry = _match_grocery_reference(parsed["product_text"])
            if reference_entry:
                suggested_new_product = {
                    "name": reference_entry["name"],
                    "purchase_unit_name": reference_entry["purchase_unit"],
                    "stock_unit_name": reference_entry["stock_unit"],
                    "purchase_unit_id": units_by_name_lower.get(reference_entry["purchase_unit"].lower()),
                    "stock_unit_id": units_by_name_lower.get(reference_entry["stock_unit"].lower()),
                    "factor": reference_entry["factor"],
                }
        matches.append(
            {
                "raw": raw,
                "amount_text": parsed["amount_text"],
                "amount_value": amount_value,
                "product_id": product_id,
                "product_name": product_match[1] if product_match else None,
                "score": round(product_match[2], 2) if product_match else 0,
                "unit_id": unit_id,
                "unit_name": unit_match[1] if unit_match else None,
                "stock_unit_id": stock_unit_id,
                "stock_unit_name": stock_unit_name,
                "unit_conversion_warning": unit_conversion_warning,
                "suggested_new_product": suggested_new_product,
                "group": expanded_groups[raw_index] if raw_index < len(expanded_groups) else "",
            }
        )

    connection.send_result(
        msg["id"],
        {
            "configured": True,
            "matches": matches,
            "products": [{"id": cid, "name": name} for cid, name in product_candidates],
            "units": [{"id": cid, "name": name} for cid, name in unit_candidates],
            "locations": location_candidates,
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/create_grocy_product",
        vol.Required("name"): str,
        vol.Required("location_id"): vol.Coerce(int),
        vol.Required("qu_id"): vol.Coerce(int),
        vol.Optional("qu_id_purchase"): vol.Coerce(int),
        vol.Optional("qty_per_container", default=1): vol.Coerce(float),
    }
)
@websocket_api.async_response
async def _ws_create_grocy_product(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Create a brand new Grocy product from the recipe import review screen, for an ingredient that doesn't match anything already in Grocy"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    name = msg["name"].strip()
    if not name:
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "A product name is required."})
        return

    stock_qu_id = msg["qu_id"]
    purchase_qu_id = msg.get("qu_id_purchase") or stock_qu_id
    qty_per_container = msg["qty_per_container"]
    if qty_per_container <= 0:
        connection.send_result(
            msg["id"], {"configured": True, "success": False, "error": "Quantity per container must be greater than 0."}
        )
        return

    session = _grocy_session(hass, entry)
    try:
        created = await _grocy_api_post(
            session,
            url,
            api_key,
            "/api/objects/products",
            {
                "name": name,
                "location_id": msg["location_id"],
                "qu_id_stock": stock_qu_id,
                "qu_id_purchase": purchase_qu_id,
            },
        )
    except Exception as err:  # noqa: BLE001 - surfaced verbatim, see docstring
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return

    product_id = created.get("created_object_id") if isinstance(created, dict) else None
    if not product_id:
        connection.send_result(
            msg["id"], {"configured": True, "success": False, "error": "Grocy didn't return the new product's id"}
        )
        return

    conversion_error = None
    if purchase_qu_id != stock_qu_id:
        try:
            existing = await _grocy_api_get(
                session,
                url,
                api_key,
                f"/api/objects/quantity_unit_conversions?query[]=product_id={product_id}"
                f"&query[]=from_qu_id={purchase_qu_id}&query[]=to_qu_id={stock_qu_id}",
            )
            existing_id = None
            if isinstance(existing, list):
                for row in existing:
                    if isinstance(row, dict) and "id" in row:
                        existing_id = row["id"]
                        break
            if existing_id is not None:
                await _grocy_api_put(
                    session, url, api_key, f"/api/objects/quantity_unit_conversions/{existing_id}", {"factor": qty_per_container}
                )
            else:
                await _grocy_api_post(
                    session,
                    url,
                    api_key,
                    "/api/objects/quantity_unit_conversions",
                    {
                        "product_id": product_id,
                        "from_qu_id": purchase_qu_id,
                        "to_qu_id": stock_qu_id,
                        "factor": qty_per_container,
                    },
                )
        except Exception as err:  # noqa: BLE001 - the product itself still exists, see docstring
            conversion_error = str(err)

    result = {"configured": True, "success": True, "product_id": product_id, "name": name}
    if conversion_error:
        result["conversion_error"] = (
            f"Product created, but couldn't set the quantity-per-container conversion in Grocy ({conversion_error}) - "
            "set it under that product's Quantity unit conversions in Grocy."
        )
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_grocy_categories"})
@websocket_api.async_response
async def _ws_get_grocy_categories(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """GET /api/objects/product_groups - Grocy's "Categories" (its own name
    for what this project calls category everywhere else, e.g. the recipe
    box), for the My Pantry card's product editor's Category picker and its
    stock-list category badge/sort. Same {"configured"/list-of-{id,name}}
    shape as _ws_get_grocy_locations just above it."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "categories": []})
        return

    session = _grocy_session(hass, entry)
    try:
        rows = await _grocy_api_get(session, url, api_key, "/api/objects/product_groups")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "categories": [], "error": str(err)})
        return

    categories = [
        {"id": row.get("id"), "name": str(row.get("name") or f"Category #{row.get('id')}")}
        for row in (rows if isinstance(rows, list) else [])
        if isinstance(row, dict) and row.get("id") is not None
    ]
    categories.sort(key=lambda c: c["name"].lower())
    connection.send_result(msg["id"], {"configured": True, "categories": categories})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/create_grocy_category",
        vol.Required("name"): str,
    }
)
@websocket_api.async_response
async def _ws_create_grocy_category(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """POST /api/objects/product_groups - lets the My Pantry card's product
    editor offer "+ New category" without a trip to Grocy's own admin UI
    first, same reasoning/shape as _ws_create_grocy_location and
    _ws_create_grocy_quantity_unit."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    name = msg["name"].strip()
    if not name:
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "Give the category a name first"})
        return

    session = _grocy_session(hass, entry)
    try:
        result = await _grocy_api_post(session, url, api_key, "/api/objects/product_groups", {"name": name})
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return

    new_id = (result or {}).get("created_object_id") if isinstance(result, dict) else None
    try:
        new_id = int(new_id) if new_id is not None else None
    except (TypeError, ValueError):
        new_id = None
    connection.send_result(
        msg["id"],
        {"configured": True, "success": True, "category": {"id": new_id, "name": name}},
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/get_grocy_product_details",
        vol.Required("product_id"): vol.Coerce(int),
    }
)
@websocket_api.async_response
async def _ws_get_grocy_product_details(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """GET /api/objects/products/{id} - the My Pantry card's "Edit product"
    modal's own Read, alongside _ws_create_grocy_product (Create),
    _ws_update_grocy_product (Update, just below) and _ws_delete_grocy_
    product (Delete) rounding out full CRUD on a Grocy product's core
    fields - as opposed to _ws_get_grocy_stock_entries just above, which is
    that product's individual stock purchases, not the product record
    itself."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "product": None})
        return

    session = _grocy_session(hass, entry)
    try:
        product = await _grocy_api_get(session, url, api_key, f"/api/objects/products/{msg['product_id']}")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "product": None, "error": str(err)})
        return
    if not isinstance(product, dict):
        connection.send_result(msg["id"], {"configured": True, "product": None, "error": "Product not found."})
        return

    try:
        min_stock_amount = float(product.get("min_stock_amount") or 0)
    except (TypeError, ValueError):
        min_stock_amount = 0.0
    connection.send_result(
        msg["id"],
        {
            "configured": True,
            "product": {
                "id": product.get("id"),
                "name": str(product.get("name") or ""),
                "location_id": product.get("location_id"),
                "qu_id_stock": product.get("qu_id_stock"),
                "qu_id_purchase": product.get("qu_id_purchase"),
                "product_group_id": product.get("product_group_id"),
                "min_stock_amount": min_stock_amount,
                "description": str(product.get("description") or ""),
            },
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/update_grocy_product",
        vol.Required("product_id"): vol.Coerce(int),
        vol.Required("name"): str,
        vol.Required("location_id"): vol.Coerce(int),
        vol.Required("qu_id_stock"): vol.Coerce(int),
        vol.Optional("qu_id_purchase"): vol.Coerce(int),
        vol.Optional("product_group_id"): vol.Any(vol.Coerce(int), None),
        vol.Optional("min_stock_amount", default=0): vol.Coerce(float),
        vol.Optional("description", default=""): str,
    }
)
@websocket_api.async_response
async def _ws_update_grocy_product(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """PUT /api/objects/products/{id} (GenericEntityApiController::
    EditObject) - the My Pantry card's "Edit product" modal Save button,
    the Update in full CRUD on a product's own core fields (name, default
    location, category, stock/purchase quantity unit, min stock amount,
    description) - as opposed to _ws_update_grocy_stock_entry, which edits
    one specific purchase's amount/best-before/price/location, not the
    product record.

    Unlike _ws_create_grocy_product, this never touches quantity_unit_
    conversions - changing a product's stock or purchase unit after it
    already has real stock behaves the same as doing it by hand on Grocy's
    own product edit screen (Grocy doesn't retroactively convert existing
    stock entries just because the units changed), so that stays a Grocy/
    household concern same as it would be through Grocy's own UI."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    name = msg["name"].strip()
    if not name:
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "A product name is required."})
        return

    body: dict[str, Any] = {
        "name": name,
        "location_id": msg["location_id"],
        "qu_id_stock": msg["qu_id_stock"],
        "qu_id_purchase": msg.get("qu_id_purchase") or msg["qu_id_stock"],
        "product_group_id": msg.get("product_group_id"),
        "min_stock_amount": msg["min_stock_amount"],
        "description": msg["description"],
    }

    session = _grocy_session(hass, entry)
    try:
        await _grocy_api_put(session, url, api_key, f"/api/objects/products/{msg['product_id']}", body)
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/delete_grocy_product",
        vol.Required("product_id"): vol.Coerce(int),
    }
)
@websocket_api.async_response
async def _ws_delete_grocy_product(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """DELETE /api/objects/products/{id} - the My Pantry card's "Edit
    product" modal Delete button, the Delete in full CRUD on a product.
    Grocy itself refuses (with its own real error message, surfaced as-is
    per this file's usual convention - see _ws_create_grocy_product's own
    docstring on why errors are never guessed at or swallowed) to delete a
    product still referenced elsewhere it can't cascade (e.g. an existing
    recipe ingredient) - that error comes back to the card exactly as
    Grocy phrased it."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    session = _grocy_session(hass, entry)
    try:
        await _grocy_api_delete(session, url, api_key, f"/api/objects/products/{msg['product_id']}")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


async def _fetch_pantry_stock(session, url: str, api_key: str) -> list[dict]:
    """GET /api/stock (StockApiController::GetCurrentStock) - every product currently in stock"""
    stock_rows = await _grocy_api_get(session, url, api_key, "/api/stock")
    products = await _grocy_api_get(session, url, api_key, "/api/objects/products")
    products_by_id = {p["id"]: p for p in products if isinstance(p, dict) and "id" in p}

    locations_by_id: dict[int, str] = {}
    categories_by_id: dict[int, str] = {}
    units_by_id: dict[int, str] = {}
    try:
        locations = await _grocy_api_get(session, url, api_key, "/api/objects/locations")
        locations_by_id = {loc["id"]: str(loc.get("name") or "") for loc in locations if isinstance(loc, dict) and "id" in loc}
    except Exception:  # noqa: BLE001 - best-effort, see docstring
        pass
    try:
        categories = await _grocy_api_get(session, url, api_key, "/api/objects/product_groups")
        categories_by_id = {c["id"]: str(c.get("name") or "") for c in categories if isinstance(c, dict) and "id" in c}
    except Exception:  # noqa: BLE001 - best-effort, see docstring
        pass
    try:
        units = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_units")
        units_by_id = {u["id"]: str(u.get("name") or "") for u in units if isinstance(u, dict) and "id" in u}
    except Exception:  # noqa: BLE001 - best-effort, see docstring
        pass

    items = []
    for row in stock_rows if isinstance(stock_rows, list) else []:
        if not isinstance(row, dict):
            continue
        try:
            amount = float(row.get("amount") or 0)
        except (TypeError, ValueError):
            amount = 0.0
        if amount <= 0:
            continue
        product_id = row.get("product_id")
        product = products_by_id.get(product_id, {})
        best_before_raw = row.get("best_before_date")
        best_before = dt_util.parse_date(str(best_before_raw)) if best_before_raw else None
        location_id = product.get("location_id")
        category_id = product.get("product_group_id")
        unit_id = product.get("qu_id_stock")
        try:
            min_stock_amount = float(product.get("min_stock_amount") or 0)
        except (TypeError, ValueError):
            min_stock_amount = 0.0
        items.append(
            {
                "product_id": product_id,
                "name": str(product.get("name") or f"Product #{product_id}"),
                "amount": amount,
                "best_before_date": best_before.isoformat() if best_before else None,
                "location_id": location_id,
                "location_name": locations_by_id.get(location_id) if location_id is not None else None,
                "category_id": category_id,
                "category_name": categories_by_id.get(category_id) if category_id is not None else None,
                "unit_name": units_by_id.get(unit_id) if unit_id is not None else None,
                "min_stock_amount": min_stock_amount,
                "low_stock": min_stock_amount > 0 and amount < min_stock_amount,
            }
        )
    items.sort(key=lambda it: it["name"].lower())
    return items


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_pantry_stock"})
@websocket_api.async_response
async def _ws_get_pantry_stock(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Powers the My Pantry card's main "Grocy Stock" list - see this file's
    other Grocy passthrough handlers (_ws_get_grocy_locations and friends)
    for the same configured/error-handling shape."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "stock": []})
        return

    session = _grocy_session(hass, entry)
    try:
        items = await _fetch_pantry_stock(session, url, api_key)
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "stock": [], "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "stock": items})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/get_grocy_stock_entries",
        vol.Required("product_id"): vol.Coerce(int),
    }
)
@websocket_api.async_response
async def _ws_get_grocy_stock_entries(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """GET /api/stock/products/{id}/entries (StockApiController::
    GetProductEntries) for the My Pantry card's per-product "Edit entries"
    modal - each individual stock entry (a distinct purchase/best-before
    date) rather than the product's single summed amount."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "entries": []})
        return

    session = _grocy_session(hass, entry)
    try:
        rows = await _grocy_api_get(session, url, api_key, f"/api/stock/products/{msg['product_id']}/entries")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "entries": [], "error": str(err)})
        return

    entries = []
    for row in rows if isinstance(rows, list) else []:
        if not isinstance(row, dict) or row.get("id") is None:
            continue
        try:
            amount = float(row.get("amount") or 0)
        except (TypeError, ValueError):
            amount = 0.0
        try:
            price = float(row["price"]) if row.get("price") not in (None, "") else None
        except (TypeError, ValueError):
            price = None
        entries.append(
            {
                "id": row.get("id"),
                "amount": amount,
                "best_before_date": row.get("best_before_date"),
                # full-CRUD pass - price/location_id are real columns on Grocy's own stock entry rows
                "price": price,
                "location_id": row.get("location_id"),
            }
        )
    connection.send_result(msg["id"], {"configured": True, "entries": entries})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_pantry_picker_data"})
@websocket_api.async_response
async def _ws_get_pantry_picker_data(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Products + quantity units for the My Pantry card's "Add stock" modal
    (its existing-product picker, and the stock-unit select shown once
    someone checks "this isn't in Grocy yet") - same {"id", "name"} shape
    _ws_match_recipe_ingredients already returns per-candidate."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "products": [], "units": []})
        return

    session = _grocy_session(hass, entry)
    try:
        products = await _grocy_api_get(session, url, api_key, "/api/objects/products")
        units = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_units")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "products": [], "units": [], "error": str(err)})
        return

    product_list = sorted(
        (
            {"id": p["id"], "name": str(p.get("name") or f"Product #{p['id']}")}
            for p in (products if isinstance(products, list) else [])
            if isinstance(p, dict) and "id" in p
        ),
        key=lambda p: p["name"].lower(),
    )
    unit_list = sorted(
        (
            {"id": u["id"], "name": str(u.get("name") or f"Unit #{u['id']}")}
            for u in (units if isinstance(units, list) else [])
            if isinstance(u, dict) and "id" in u
        ),
        key=lambda u: u["name"].lower(),
    )
    connection.send_result(msg["id"], {"configured": True, "products": product_list, "units": unit_list})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/pantry_add_stock",
        vol.Required("product_id"): vol.Coerce(int),
        vol.Required("amount"): vol.Coerce(float),
        vol.Optional("location_id"): vol.Coerce(int),
        vol.Optional("best_before_date"): str,
    }
)
@websocket_api.async_response
async def _ws_pantry_add_stock(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The My Pantry card's "Add stock" modal - POST
    /api/stock/products/{id}/add, transaction_type "purchase", same body
    shape as _ws_put_away_grocy_shopping_list_item just without the
    shopping-list-removal half of that flow (there's no shopping list item
    behind an Add Stock click here). location_id is optional - Grocy falls
    back to the product's own default location when it's omitted, same as
    leaving Grocy's own "Purchase" form's location picker on its default."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    if msg["amount"] <= 0:
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "Amount must be greater than 0."})
        return

    body: dict[str, Any] = {"amount": msg["amount"], "transaction_type": "purchase"}
    if msg.get("location_id") is not None:
        body["location_id"] = msg["location_id"]
    best_before_date = str(msg.get("best_before_date") or "").strip()
    if best_before_date:
        body["best_before_date"] = best_before_date

    session = _grocy_session(hass, entry)
    try:
        await _grocy_api_post(session, url, api_key, f"/api/stock/products/{msg['product_id']}/add", body)
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/pantry_consume_stock",
        vol.Required("product_id"): vol.Coerce(int),
        vol.Required("amount"): vol.Coerce(float),
    }
)
@websocket_api.async_response
async def _ws_pantry_consume_stock(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The My Pantry card's stock-row "&minus;" (remove) button - POST
    /api/stock/products/{id}/consume, transaction_type "consume",
    spoiled=false (StockApiController::ConsumeProduct - the same call
    Grocy's own "Consume" button on a product's stock page makes)."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    if msg["amount"] <= 0:
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "Amount must be greater than 0."})
        return

    session = _grocy_session(hass, entry)
    try:
        await _grocy_api_post(
            session,
            url,
            api_key,
            f"/api/stock/products/{msg['product_id']}/consume",
            {"amount": msg["amount"], "transaction_type": "consume", "spoiled": False},
        )
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/update_grocy_stock_entry",
        vol.Required("entry_id"): vol.Coerce(int),
        vol.Required("amount"): vol.Coerce(float),
        vol.Optional("best_before_date"): vol.Any(str, None),
        vol.Optional("price"): vol.Any(vol.Coerce(float), None),
        vol.Optional("location_id"): vol.Any(vol.Coerce(int), None),
    }
)
@websocket_api.async_response
async def _ws_update_grocy_stock_entry(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The My Pantry card's "Edit entries" modal Save button - PUT
    /api/stock/entry/{id} (StockApiController::EditEntry), one call per
    edited entry row (the card itself loops over its rows and awaits each
    of these in turn - see family-hub-pantry-card.js's _submitEditStock).

    price and location_id are optional on top of the original
    amount/best_before_date - both are only sent to Grocy when the caller
    actually included them (same "only touch what was passed" spirit as
    pantry_engine.py's update_extra), so older callers that only ever sent
    amount/best_before_date keep behaving exactly as before."""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False, "success": False})
        return

    if msg["amount"] < 0:
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "Amount can't be negative."})
        return

    body: dict[str, Any] = {"amount": msg["amount"], "best_before_date": msg.get("best_before_date") or None}
    if msg.get("price") is not None:
        body["price"] = msg["price"]
    if msg.get("location_id") is not None:
        body["location_id"] = msg["location_id"]

    session = _grocy_session(hass, entry)
    try:
        await _grocy_api_put(session, url, api_key, f"/api/stock/entry/{msg['entry_id']}", body)
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    connection.send_result(msg["id"], {"configured": True, "success": True})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/pantry_extras/list"})
@websocket_api.async_response
async def _ws_pantry_extras_list(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """The My Pantry card's "Also Tracking" list - see pantry_engine.py's
    own module docstring for what an extra is."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    extras = entry_data["pantry_extras"]
    connection.send_result(msg["id"], {"extras": list(extras.values())})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/pantry_extras/create",
        vol.Required("name"): str,
        vol.Optional("quantity", default=""): str,
        vol.Optional("location", default=""): str,
        vol.Optional("expiration_date"): vol.Any(str, None),
        vol.Optional("notes", default=""): str,
    }
)
@websocket_api.async_response
async def _ws_pantry_extras_create(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    extras = entry_data["pantry_extras"]
    try:
        extra = pantry_engine.create_extra(extras, msg)
    except pantry_engine.PantryError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    await entry_data["pantry_extras_store"].async_save(extras)
    await chores_store.backup_pantry_extras(hass, extras)
    connection.send_result(msg["id"], {"extra": extra})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/pantry_extras/update",
        vol.Required("extra_id"): str,
        vol.Optional("name"): str,
        vol.Optional("quantity"): str,
        vol.Optional("location"): str,
        vol.Optional("expiration_date"): vol.Any(str, None),
        vol.Optional("notes"): str,
    }
)
@websocket_api.async_response
async def _ws_pantry_extras_update(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    extras = entry_data["pantry_extras"]
    fields = {k: v for k, v in msg.items() if k not in ("type", "id", "extra_id")}
    try:
        extra = pantry_engine.update_extra(extras, msg["extra_id"], fields)
    except pantry_engine.PantryError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    await entry_data["pantry_extras_store"].async_save(extras)
    await chores_store.backup_pantry_extras(hass, extras)
    connection.send_result(msg["id"], {"extra": extra})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/pantry_extras/delete",
        vol.Required("extra_id"): str,
    }
)
@websocket_api.async_response
async def _ws_pantry_extras_delete(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    extras = entry_data["pantry_extras"]
    try:
        pantry_engine.delete_extra(extras, msg["extra_id"])
    except pantry_engine.PantryError as err:
        connection.send_error(msg["id"], err.code, str(err))
        return
    await entry_data["pantry_extras_store"].async_save(extras)
    await chores_store.backup_pantry_extras(hass, extras)
    connection.send_result(msg["id"], {"success": True})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/create_grocy_recipe",
        vol.Required("name"): str,
        vol.Optional("description", default=""): str,
        vol.Optional("servings", default=1): vol.Coerce(int),
        vol.Optional("image", default=""): str,
        vol.Required("ingredients"): [dict],
        # 2026.11.1.9: ingredient lines that aren't linked to Grocy products (Manage Ingredients with Grocy turned off)
        vol.Optional("plain_ingredients", default=[]): [vol.Any(str, dict)],
    }
)
@websocket_api.async_response
async def _ws_create_grocy_recipe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Create a new recipe in Grocy from an imported (and hand-reviewed)
    ingredient list - the last step of the "Import from a link" flow.

    Only ingredients carrying a real, existing Grocy product id (matched
    automatically or picked manually in the review screen) become a
    recipes_pos row; anything left unresolved is skipped and reported back
    in "skipped" so the person knows what to add by hand afterward, rather
    than silently dropped or blocking the whole import.

    Each ingredient carries a real numeric "amount" (parsed from the
    recipe's own text by family_hub/match_recipe_ingredients, editable in
    the review screen) in whatever unit the person picked there ("qu_id") -
    Grocy converts that into the product's own stock unit itself using its
    quantity_unit_conversions table when it computes what's missing/
    consumed, the same way its own recipe editor works. An ingredient with
    no confident/editable amount (a range like "3-4 cloves", "a pinch of
    salt", or a person deliberately checking "Don't count toward stock")
    gets Grocy's own "not_check_stock_fulfillment" flag instead of a
    fabricated number - that keeps it out of the shopping-list "missing"
    math and the recipe's "fulfilled" indicator, which is the documented,
    intended way to handle an ingredient that can't be quantified, rather
    than silently guessing at "1" the way this used to work. "amount" still
    gets *some* value in that case (1, or whatever the field happened to
    hold) purely because Grocy's recipes_pos row requires one - it isn't
    meant to be read once not_check_stock_fulfillment is set.

    "variable_amount" is stored alongside regardless - it's a purely
    cosmetic display override in Grocy (shows in place of the numeric
    amount on the recipe page) with no effect on any of this math, so
    keeping the recipe's original wording ("2 cups", "a pinch") visible
    costs nothing.
    """
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False})
        return

    session = _grocy_session(hass, entry)
    try:
        units = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_units")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    units_by_id = {u["id"]: u for u in units if isinstance(u, dict) and "id" in u}
    fallback_unit_id = next((u["id"] for u in units if isinstance(u, dict) and "id" in u), None)
    if fallback_unit_id is None:
        connection.send_result(
            msg["id"],
            {"configured": True, "success": False, "error": "Grocy has no quantity units set up yet - add at least one in Grocy first."},
        )
        return

    try:
        # desired_servings has its own separate column default (1) in Grocy, independent of base_servings
        servings = msg.get("servings") or 1
        created = await _grocy_api_post(
            session,
            url,
            api_key,
            "/api/objects/recipes",
            {
                "name": msg["name"],
                "description": msg.get("description") or "",
                "base_servings": servings,
                "desired_servings": servings,
            },
        )
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return

    recipe_id = created.get("created_object_id") if isinstance(created, dict) else None
    if not recipe_id:
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "Grocy didn't return the new recipe's id"})
        return

    # Attaching the recipe's photo (if the source page had a schema.org "image") is a non-fatal, best-effort extra
    picture_error = None
    image_url = msg["image"]
    if image_url:
        try:
            async with session.get(image_url, timeout=aiohttp.ClientTimeout(total=15)) as img_resp:
                if img_resp.status != 200:
                    raise RuntimeError(f"couldn't download the recipe photo (HTTP {img_resp.status})")
                content_type = img_resp.content_type or ""
                image_bytes = await img_resp.read()
            if len(image_bytes) > 8 * 1024 * 1024:
                raise RuntimeError("the recipe photo was too large to import (over 8 MB)")
            file_name = f"family_hub_recipe_{recipe_id}{_guess_image_extension(image_url, content_type)}"
            await _grocy_api_upload_file(session, url, api_key, "recipepictures", file_name, image_bytes, content_type)
            await _grocy_api_put(session, url, api_key, f"/api/objects/recipes/{recipe_id}", {"picture_file_name": file_name})
        except Exception as err:  # noqa: BLE001 - the recipe itself already exists; don't undo that over a photo
            picture_error = str(err)

    # Grocy's own recipes_pos insert rejects a qu_id outright (a hard SQLite integrity-constraint 400
    try:
        products = await _grocy_api_get(session, url, api_key, "/api/objects/products")
        conversions = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_unit_conversions")
    except Exception:  # noqa: BLE001 - fall back to the pre-existing (unverified) behavior rather than abort the import
        products = []
        conversions = []
    products_by_id = {p["id"]: p for p in products if isinstance(p, dict) and "id" in p} if isinstance(products, list) else {}
    conversion_rows = [c for c in conversions if isinstance(c, dict)] if isinstance(conversions, list) else []

    skipped = []
    added = 0
    for ing in msg["ingredients"]:
        product_id = ing.get("product_id")
        raw_text = str(ing.get("raw") or "").strip()
        if not product_id:
            skipped.append(raw_text or "(unnamed ingredient)")
            continue
        raw_amount = ing.get("amount")
        amount_value = raw_amount if isinstance(raw_amount, (int, float)) and raw_amount > 0 else 1
        chosen_qu_id = ing.get("unit_id") or fallback_unit_id
        not_check_stock = bool(ing.get("not_check_stock_fulfillment"))
        product = products_by_id.get(product_id)
        stock_qu_id = product.get("qu_id_stock") if product else None
        if (
            stock_qu_id
            and chosen_qu_id != stock_qu_id
            and not _has_grocy_unit_conversion(chosen_qu_id, stock_qu_id, product_id, conversion_rows)
        ):
            standard_factor = _resolve_standard_unit_conversion_factor(
                (units_by_id.get(chosen_qu_id) or {}).get("name", ""),
                (units_by_id.get(stock_qu_id) or {}).get("name", ""),
            )
            if standard_factor is not None:
                # A real, computable conversion (e.g. cup -> tablespoon) - convert the amount itself and send it in the product's stock unit
                final_qu_id = stock_qu_id
                amount_value = round(amount_value * standard_factor, 6)
            else:
                # No way (Grocy's own config, or a standard ratio) to relate the recipe's own unit to this product's stock unit
                final_qu_id = stock_qu_id
                not_check_stock = True
        else:
            final_qu_id = chosen_qu_id
        # Grocy shows variable_amount in place of the numeric amount
        amount_text = str(ing.get("amount_text") or "").strip()
        original_unit_name = str((units_by_id.get(ing.get("unit_id")) or {}).get("name", "")).strip() if ing.get("unit_id") else ""
        if amount_text and original_unit_name:
            variable_amount = f"{amount_text} {original_unit_name}"
        else:
            variable_amount = amount_text or raw_text
        try:
            await _grocy_api_post(
                session,
                url,
                api_key,
                "/api/objects/recipes_pos",
                {
                    "recipe_id": recipe_id,
                    "product_id": product_id,
                    "amount": amount_value,
                    "qu_id": final_qu_id,
                    "variable_amount": variable_amount,
                    "note": raw_text,
                    "not_check_stock_fulfillment": not_check_stock,
                    # 2026.11.1.10: the recipe's sections ("Chicken", "Sauce") - Grocy shows its ingredients grouped by this
                    "ingredient_group": str(ing.get("group") or "").strip(),
                },
            )
            added += 1
        except Exception as err:  # noqa: BLE001 - one bad line must not abort the whole import
            skipped.append(f"{raw_text} ({err})")

    # anything not linked to a Grocy product still belongs on the recipe's ingredient list - kept by Family Hub (2026.11.1.9)
    plain_lines = _plain_lines_from(msg)
    if plain_lines:
        await _plain_ingredients_set(_plain_entry_data(hass), recipe_id, plain_lines)

    # a recipe made here goes straight into the Recipe Box too, rather than waiting for the next sync
    try:
        await asyncio.wait_for(_sync_grocy_recipes_to_recipe_box(hass, _get_family_hub_entry(hass)), timeout=8)
    except Exception:  # noqa: BLE001
        pass

    result = {
        "configured": True,
        "success": True,
        "recipe_id": recipe_id,
        "link": f"{url}/recipe/{recipe_id}",
        "added": added,
        "skipped": skipped,
        "plain": len(plain_lines),
    }
    if picture_error:
        result["picture_error"] = (
            f"Recipe created, but couldn't import its photo ({picture_error}) - "
            "add one manually under that recipe's picture in Grocy if you'd like."
        )
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/update_grocy_recipe",
        vol.Required("recipe_id"): vol.Coerce(int),
        vol.Required("name"): str,
        vol.Optional("description", default=""): str,
        vol.Optional("servings", default=1): vol.Coerce(int),
        # None (the default, via vol.Optional with no "default") means "leave the existing photo alone" - unlike creation
        vol.Optional("image"): str,
        vol.Required("ingredients"): [dict],
        vol.Optional("plain_ingredients", default=[]): [vol.Any(str, dict)],
    }
)
@websocket_api.async_response
async def _ws_update_grocy_recipe(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Saves edits to an EXISTING Grocy recipe's name/description/servings/ photo and its full ingredient list - the save step of the recipe editor's ingredients tab"""
    entry = _get_family_hub_entry(hass)
    url = (entry.options.get(CONF_GROCY_URL) if entry else "") or ""
    api_key = (entry.options.get(CONF_GROCY_API_KEY) if entry else "") or ""
    if not url or not api_key:
        connection.send_result(msg["id"], {"configured": False})
        return

    session = _grocy_session(hass, entry)
    recipe_id = msg["recipe_id"]

    try:
        existing = await _grocy_api_get(session, url, api_key, f"/api/objects/recipes/{recipe_id}")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    if not isinstance(existing, dict) or not existing.get("id"):
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": "That recipe no longer exists in Grocy."})
        return

    try:
        units = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_units")
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    units_by_id = {u["id"]: u for u in units if isinstance(u, dict) and "id" in u}
    fallback_unit_id = next((u["id"] for u in units if isinstance(u, dict) and "id" in u), None)
    if fallback_unit_id is None:
        connection.send_result(
            msg["id"],
            {"configured": True, "success": False, "error": "Grocy has no quantity units set up yet - add at least one in Grocy first."},
        )
        return

    servings = msg.get("servings") or 1
    try:
        await _grocy_api_put(
            session,
            url,
            api_key,
            f"/api/objects/recipes/{recipe_id}",
            {
                "name": msg["name"],
                "description": msg.get("description") or "",
                "base_servings": servings,
                "desired_servings": servings,
            },
        )
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return

    # Photo: only touched when the editor actually supplied one - "image" being absent entirely (None
    picture_error = None
    image_url = msg.get("image")
    if image_url:
        try:
            async with session.get(image_url, timeout=aiohttp.ClientTimeout(total=15)) as img_resp:
                if img_resp.status != 200:
                    raise RuntimeError(f"couldn't download the recipe photo (HTTP {img_resp.status})")
                content_type = img_resp.content_type or ""
                image_bytes = await img_resp.read()
            if len(image_bytes) > 8 * 1024 * 1024:
                raise RuntimeError("the recipe photo was too large to import (over 8 MB)")
            # A fresh filename per save (not reused from creation) - Grocy's file store opens for exclusive create
            file_name = f"family_hub_recipe_{recipe_id}_{int(dt_util.utcnow().timestamp())}{_guess_image_extension(image_url, content_type)}"
            await _grocy_api_upload_file(session, url, api_key, "recipepictures", file_name, image_bytes, content_type)
            await _grocy_api_put(session, url, api_key, f"/api/objects/recipes/{recipe_id}", {"picture_file_name": file_name})
        except Exception as err:  # noqa: BLE001 - the rest of the edit already saved; don't undo that over a photo
            picture_error = str(err)

    # Delete every existing ingredient row for this recipe before re-creating the submitted list
    try:
        existing_positions = await _grocy_api_get(
            session, url, api_key, f"/api/objects/recipes_pos?query[]=recipe_id={recipe_id}"
        )
    except Exception as err:  # noqa: BLE001
        connection.send_result(msg["id"], {"configured": True, "success": False, "error": str(err)})
        return
    for pos in existing_positions if isinstance(existing_positions, list) else []:
        if not isinstance(pos, dict) or not pos.get("id"):
            continue
        try:
            await _grocy_api_delete(session, url, api_key, f"/api/objects/recipes_pos/{pos['id']}")
        except Exception:  # noqa: BLE001 - best-effort; a row that fails to delete just gets recreated alongside, harmless duplicate rather than a blocked save
            pass

    # Same unit-conversion resolution as _ws_create_grocy_recipe's own ingredient loop - see that function's docstring for the full reasoning
    try:
        products = await _grocy_api_get(session, url, api_key, "/api/objects/products")
        conversions = await _grocy_api_get(session, url, api_key, "/api/objects/quantity_unit_conversions")
    except Exception:  # noqa: BLE001
        products = []
        conversions = []
    products_by_id = {p["id"]: p for p in products if isinstance(p, dict) and "id" in p} if isinstance(products, list) else {}
    conversion_rows = [c for c in conversions if isinstance(c, dict)] if isinstance(conversions, list) else []

    skipped = []
    added = 0
    for ing in msg["ingredients"]:
        product_id = ing.get("product_id")
        raw_text = str(ing.get("raw") or "").strip()
        if not product_id:
            skipped.append(raw_text or "(unnamed ingredient)")
            continue
        raw_amount = ing.get("amount")
        amount_value = raw_amount if isinstance(raw_amount, (int, float)) and raw_amount > 0 else 1
        chosen_qu_id = ing.get("unit_id") or fallback_unit_id
        not_check_stock = bool(ing.get("not_check_stock_fulfillment"))
        product = products_by_id.get(product_id)
        stock_qu_id = product.get("qu_id_stock") if product else None
        if (
            stock_qu_id
            and chosen_qu_id != stock_qu_id
            and not _has_grocy_unit_conversion(chosen_qu_id, stock_qu_id, product_id, conversion_rows)
        ):
            standard_factor = _resolve_standard_unit_conversion_factor(
                (units_by_id.get(chosen_qu_id) or {}).get("name", ""),
                (units_by_id.get(stock_qu_id) or {}).get("name", ""),
            )
            if standard_factor is not None:
                final_qu_id = stock_qu_id
                amount_value = round(amount_value * standard_factor, 6)
            else:
                final_qu_id = stock_qu_id
                not_check_stock = True
        else:
            final_qu_id = chosen_qu_id
        amount_text = str(ing.get("amount_text") or "").strip()
        original_unit_name = str((units_by_id.get(ing.get("unit_id")) or {}).get("name", "")).strip() if ing.get("unit_id") else ""
        if amount_text and original_unit_name:
            variable_amount = f"{amount_text} {original_unit_name}"
        else:
            variable_amount = amount_text or raw_text
        try:
            await _grocy_api_post(
                session,
                url,
                api_key,
                "/api/objects/recipes_pos",
                {
                    "recipe_id": recipe_id,
                    "product_id": product_id,
                    "amount": amount_value,
                    "qu_id": final_qu_id,
                    "variable_amount": variable_amount,
                    "note": raw_text,
                    "not_check_stock_fulfillment": not_check_stock,
                    # 2026.11.1.10: the recipe's sections ("Chicken", "Sauce") - Grocy shows its ingredients grouped by this
                    "ingredient_group": str(ing.get("group") or "").strip(),
                },
            )
            added += 1
        except Exception as err:  # noqa: BLE001 - one bad line must not abort the whole save
            skipped.append(f"{raw_text} ({err})")

    # the edited list replaces the recipe's unlinked lines too: rows without a Grocy product, plus any sent as plain
    plain_lines = _plain_lines_from(msg)
    await _plain_ingredients_set(_plain_entry_data(hass), recipe_id, plain_lines)

    result = {
        "configured": True,
        "success": True,
        "recipe_id": recipe_id,
        "added": added,
        "skipped": skipped,
    }
    if picture_error:
        result["picture_error"] = (
            f"Saved, but couldn't update the recipe photo ({picture_error})."
        )
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_daily_digest",
        vol.Required("enabled"): bool,
        vol.Required("time"): str,
        vol.Optional("meal_plan_entity"): str,
    }
)
@websocket_api.async_response
async def _ws_set_daily_digest(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Record whether the Daily Digest is on and what local time to send it at."""
    entry = _get_family_hub_entry(hass)
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    enabled = bool(msg["enabled"])
    time_str = str(msg["time"]).strip()
    if not re.match(r"^\d{2}:\d{2}$", time_str):
        time_str = entry.options.get(CONF_DAILY_DIGEST_TIME, "07:00")
    new_options = {
        **entry.options,
        CONF_DAILY_DIGEST_ENABLED: enabled,
        CONF_DAILY_DIGEST_TIME: time_str,
    }
    meal_plan_entity = str(msg.get("meal_plan_entity") or "").strip()
    if meal_plan_entity:
        new_options[CONF_MEAL_PLAN_ENTITY] = meal_plan_entity
    hass.config_entries.async_update_entry(entry, options=new_options)
    connection.send_result(
        msg["id"],
        {
            "enabled": enabled,
            "time": time_str,
            "meal_plan_entity": new_options.get(CONF_MEAL_PLAN_ENTITY, ""),
        },
    )


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/send_daily_digest_now",
        vol.Required("user_id"): str,
        # Both optional and, when given, used as-is instead of looking up settings["userProfiles"][user_id]
        vol.Optional("notify_targets"): [str],
        vol.Optional("digest_sections"): dict,
    }
)
@websocket_api.async_response
async def _ws_send_daily_digest_now(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Send one person's Daily Digest right now, on demand."""
    entry = _get_family_hub_entry(hass)
    entry_data = _get_family_hub_entry_data(hass)
    if entry is None or entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return

    user_id = str(msg["user_id"]).strip()
    if not user_id:
        connection.send_error(msg["id"], "invalid_user", "No user specified")
        return

    # Always loaded once up front now (used to be conditional on notify_targets/digest_sections not being explicitly overridden in the message)
    settings, profiles = await _get_settings_and_profiles(hass, entry_data)
    profile_for_digest = profiles.get(user_id) or _default_user_profile()
    people = _get_people(settings)

    raw_targets = msg.get("notify_targets")
    if isinstance(raw_targets, list) and raw_targets:
        targets = [str(t).strip() for t in raw_targets if str(t).strip()]
    else:
        targets = profile_for_digest.get("notifyTargets", [])

    if not targets:
        connection.send_result(msg["id"], {"success": False, "sent": 0, "failed": 0, "error": "no_notify_target"})
        return

    raw_sections = msg.get("digest_sections")
    if isinstance(raw_sections, dict):
        digest_sections = {key: bool(raw_sections.get(key, default)) for key, default in DEFAULT_DIGEST_SECTIONS.items()}
    else:
        digest_sections = profile_for_digest.get("digestSections")

    message = await _build_daily_digest_message(
        hass, entry, digest_sections, user_id, people=people, profile_for_digest=profile_for_digest, badges_by_entity=_effective_badges_by_entity(settings)
    )

    sent = 0
    failed = 0
    for target in targets:
        split_target = _split_notify_target(target)
        if not split_target:
            _LOGGER.warning(
                "Family Hub: invalid notify target %r for on-demand Daily Digest - skipping this device", target
            )
            failed += 1
            continue
        notify_domain, notify_service = split_target
        try:
            await hass.services.async_call(
                notify_domain,
                notify_service,
                {
                    "title": "Good morning! Today's Family Hub digest",
                    "message": message,
                    "data": _notification_click_data(entry),
                },
                blocking=True,
            )
            sent += 1
        except Exception as err:  # noqa: BLE001 - one failed device must not fail the whole request
            _LOGGER.warning("Family Hub: failed to send on-demand Daily Digest via %s: %s", target, err)
            failed += 1

    connection.send_result(msg["id"], {"success": sent > 0, "sent": sent, "failed": failed})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_daily_digest"})
@websocket_api.async_response
async def _ws_get_daily_digest(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Power the v1.133.5+ Daily Digest modal - Returns the CALLING user's (connection.user.id) own digest, live, as structured sections"""
    entry = _get_family_hub_entry(hass)
    entry_data = _get_family_hub_entry_data(hass)
    if entry is None or entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    user_id = connection.user.id if connection.user else None
    if not user_id:
        connection.send_error(msg["id"], "invalid_user", "No signed-in user")
        return
    settings, profiles = await _get_settings_and_profiles(hass, entry_data)
    profile_for_digest = profiles.get(user_id) or _default_user_profile()
    people = _get_people(settings)
    sections = await _build_daily_digest_sections(
        hass,
        entry,
        profile_for_digest.get("digestSections"),
        user_id,
        people=people,
        profile_for_digest=profile_for_digest,
        badges_by_entity=_effective_badges_by_entity(settings),
    )
    connection.send_result(msg["id"], {"sections": sections})


def _event_override_key(calendar_entity: str, start_ts: int, summary: str) -> str:
    # Matches identity the same way _dedup_key does (calendar + when + what it's called
    return f"{calendar_entity}|{int(start_ts)}|{summary}"


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_reminder_overrides"})
@websocket_api.async_response
async def _ws_get_reminder_overrides(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Return every per-event reminder override, for the card's event-info
    popup to look up by (calendar, start, summary) when it opens."""
    entry_data = _get_family_hub_entry_data(hass)
    overrides = (entry_data or {}).get("reminder_overrides", {})
    connection.send_result(msg["id"], {"overrides": overrides})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_reminder_override",
        vol.Required("calendar_entity"): str,
        vol.Required("start"): vol.Any(int, float),
        vol.Required("summary"): str,
        vol.Required("minutes"): [vol.Any(int, float)],
    }
)
@websocket_api.async_response
async def _ws_set_reminder_override(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Add, change, or remove the reminder on one existing event, without touching the event itself - most calendar platforms only expose create_event/get_events"""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    minutes = sorted({int(m) for m in msg["minutes"] if m and int(m) > 0})
    calendar_entity = msg["calendar_entity"]
    key = _event_override_key(calendar_entity, int(msg["start"]), msg["summary"])
    overrides: dict[str, list[int]] = entry_data.setdefault("reminder_overrides", {})
    overrides[key] = minutes
    store: Store | None = entry_data.get("reminder_overrides_store")
    if store is not None:
        await store.async_save(overrides)

    calendars_result = None
    if minutes:
        entry = _get_family_hub_entry(hass)
        if entry is not None and calendar_entity not in entry.options.get(CONF_CALENDARS, []):
            calendars_result = _add_monitored_calendars(entry.options.get(CONF_CALENDARS, []), [calendar_entity])
            hass.config_entries.async_update_entry(
                entry, options={**entry.options, CONF_CALENDARS: calendars_result}
            )

    result = {"key": key, "minutes": minutes}
    if calendars_result is not None:
        result["calendars"] = calendars_result
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_event_people_overrides"})
@websocket_api.async_response
async def _ws_get_event_people_overrides(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Return every per-event "who else is this event also for" override,
    for the card to look up by (calendar, start, summary) - same shape and
    same reason as _ws_get_reminder_overrides above, just a different value
    (a list of extra person calendar entity ids instead of reminder
    minutes)."""
    entry_data = _get_family_hub_entry_data(hass)
    overrides = (entry_data or {}).get("event_people_overrides", {})
    connection.send_result(msg["id"], {"overrides": overrides})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_event_people_override",
        vol.Required("calendar_entity"): str,
        vol.Required("start"): vol.Any(int, float),
        vol.Required("summary"): str,
        vol.Required("people"): [str],
    }
)
@websocket_api.async_response
async def _ws_set_event_people_override(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Mark an existing event (already created on ONE calendar - see calendar_entity) as also involving other people"""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    people = sorted({str(p) for p in msg["people"] if p and str(p) != msg["calendar_entity"]})
    calendar_entity = msg["calendar_entity"]
    key = _event_override_key(calendar_entity, int(msg["start"]), msg["summary"])
    overrides: dict[str, list[str]] = entry_data.setdefault("event_people_overrides", {})
    if people:
        overrides[key] = people
    else:
        overrides.pop(key, None)
    store: Store | None = entry_data.get("event_people_overrides_store")
    if store is not None:
        await store.async_save(overrides)

    connection.send_result(msg["id"], {"key": key, "people": people})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/event_categories/get"})
@websocket_api.async_response
async def _ws_get_event_categories(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Which category each calendar event was given in Family Hub (the categories themselves live in Settings)."""
    entry_data = _get_family_hub_entry_data(hass)
    connection.send_result(msg["id"], {"assignments": (entry_data or {}).get("event_categories", {})})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/event_categories/set",
        vol.Required("key"): vol.All(str, vol.Length(min=1, max=400)),
        vol.Required("category"): vol.Any(None, vol.All(str, vol.Length(max=40))),
        vol.Optional("clear_keys"): [vol.All(str, vol.Length(max=400))],
    }
)
@websocket_api.async_response
async def _ws_set_event_category(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """category: an id, "" for explicitly none, or None to forget the choice. clear_keys drops
    older keys for the same event (e.g. a one-off key once the whole series has one)."""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    assignments: dict[str, str] = entry_data.setdefault("event_categories", {})
    for old_key in msg.get("clear_keys") or []:
        assignments.pop(old_key, None)
    if msg["category"] is None:
        assignments.pop(msg["key"], None)
    else:
        assignments.pop(msg["key"], None)  # re-insert so it counts as the newest
        assignments[msg["key"]] = msg["category"]
    while len(assignments) > 5000:  # oldest choices go first
        assignments.pop(next(iter(assignments)))
    store: Store | None = entry_data.get("event_categories_store")
    if store is not None:
        await store.async_save(assignments)
    connection.send_result(msg["id"], {"key": msg["key"], "category": msg["category"]})


def _checklist_target_key(msg: dict) -> str | None:
    """Same composite-identity idea as _event_override_key, extended to also address a standalone Reminder (a Home Assistant to-do item"""
    calendar_entity = msg.get("calendar_entity")
    start = msg.get("start")
    summary = msg.get("summary")
    if calendar_entity and start is not None and summary:
        return _event_override_key(calendar_entity, int(start), summary)
    todo_entity = msg.get("todo_entity")
    item_uid = msg.get("item_uid")
    if todo_entity and item_uid:
        return f"reminder|{todo_entity}|{item_uid}"
    return None


@websocket_api.websocket_command({vol.Required("type"): "family_hub/checklist/list_todo_candidates"})
@websocket_api.async_response
async def _ws_list_todo_candidates(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Every todo.* entity currently in Home Assistant, for the Add Event
    modal's "use an existing list" picker. Same hass.states.async_all
    (domain) idiom as chores_websocket_api.py's own
    ws_list_alarm_device_candidates (media_player/assist_satellite/tts),
    just for the todo domain - nothing scoped this list to Family Hub's
    own todo.family_hub_chores entity or the household's configured
    reminders_entity, since attaching either of THOSE to an event is a
    perfectly reasonable (if unusual) thing for a household to want."""
    candidates = [
        {"entity_id": s.entity_id, "name": s.attributes.get("friendly_name") or s.entity_id}
        for s in hass.states.async_all("todo")
    ]
    candidates.sort(key=lambda c: c["name"].lower())
    connection.send_result(msg["id"], {"todo_lists": candidates})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/get_event_checklists"})
@websocket_api.async_response
async def _ws_get_event_checklists(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Return every checklist currently attached to an event or reminder"""
    entry_data = _get_family_hub_entry_data(hass)
    checklists = (entry_data or {}).get("event_checklists", {})
    connection.send_result(msg["id"], {"checklists": checklists})


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/set_event_checklist",
        vol.Optional("calendar_entity"): str,
        vol.Optional("start"): vol.Any(int, float),
        vol.Optional("summary"): str,
        vol.Optional("todo_entity"): str,
        vol.Optional("item_uid"): str,
        vol.Optional("checklist"): vol.Any(None, dict),
    }
)
@websocket_api.async_response
async def _ws_set_event_checklist(
    hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict
) -> None:
    """Attach, replace, or remove the checklist on one event/reminder, without touching the event/reminder itself"""
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    key = _checklist_target_key(msg)
    if key is None:
        connection.send_error(
            msg["id"],
            "invalid_format",
            "Need either (calendar_entity, start, summary) or (todo_entity, item_uid)",
        )
        return

    checklists: dict[str, dict] = entry_data.setdefault("event_checklists", {})
    checklist = msg.get("checklist")
    if checklist:
        mode = checklist.get("mode")
        if mode == "existing":
            entity_id = str(checklist.get("entity_id") or "")
            if not entity_id:
                connection.send_error(msg["id"], "invalid_format", '"existing" mode needs entity_id')
                return
            checklists[key] = {"mode": "existing", "entity_id": entity_id}
        elif mode == "saved":
            # 2026.11.3.18: a saved list (see saved_lists.py); its ticks for this event live with the saved lists
            list_id = str(checklist.get("list_id") or "")
            if not list_id:
                connection.send_error(msg["id"], "invalid_format", '"saved" mode needs list_id')
                return
            checklists[key] = {"mode": "saved", "list_id": list_id}
        elif mode == "custom":
            items = []
            for raw in checklist.get("items") or []:
                text = str((raw or {}).get("text") or "").strip()
                if not text:
                    continue
                items.append(
                    {
                        "id": str((raw or {}).get("id") or uuid.uuid4().hex[:12]),
                        # Same 200-char guard as other free-text fields elsewhere (e.g. chore/goal names) - a packing-list item is a short phrase, not a paragraph.
                        "text": text[:200],
                        "done": bool((raw or {}).get("done")),
                    }
                )
            if items:
                checklists[key] = {"mode": "custom", "items": items}
            else:
                checklists.pop(key, None)
        else:
            connection.send_error(msg["id"], "invalid_format", 'checklist.mode must be "existing", "custom" or "saved"')
            return
    else:
        checklists.pop(key, None)

    store: Store | None = entry_data.get("event_checklists_store")
    if store is not None:
        await store.async_save(checklists)

    connection.send_result(msg["id"], {"key": key, "checklist": checklists.get(key)})


async def _sweep_expired_event_checklists(
    hass: HomeAssistant, entry_data: dict, checklists: dict[str, dict]
) -> bool:
    """Detach (for "existing" pointers) or delete (for "custom" items)
    every checklist whose parent event/reminder is done or has passed -
    Called every _poll tick
    (see its own call site), same cadence as the reminder-notification
    sweep this rides alongside - a checklist lingering up to one extra
    poll_minutes interval past its parent's real end is an acceptable
    trade for not running a second, tighter interval timer just for this
    (contrast the Active Timers countdown sweep, which DOES need
    second-level precision because someone is actively watching it hit
    zero - nobody is watching a checklist expire in real time).

    A calendar-event key (see _event_override_key) has no stable uid to
    re-fetch by, so "has passed" is judged purely from the start
    timestamp baked into the key itself, past EVENT_CHECKLIST_PASSED_
    GRACE_HOURS - see that constant's own comment for why. A reminder key
    ("reminder|<entity>|<uid>") DOES have a stable to-do item uid, so
    "done" is judged by actually asking Home Assistant for that item's
    current status - both entirely and needs_action removed both count as
    "gone", not just an explicit "completed" status, since a household
    deleting the to-do item outright should just as surely release its
    checklist.

    Returns True if anything changed (caller decides whether/when to
    persist - see its own call site in _poll).
    """
    if not checklists:
        return False

    now = dt_util.utcnow()
    passed_cutoff = timedelta(hours=EVENT_CHECKLIST_PASSED_GRACE_HOURS)

    # Group reminder-kind keys by their to-do entity so a household with several checklist-carrying reminders on the same list only costs one
    reminder_keys_by_entity: dict[str, list[tuple[str, str]]] = {}
    expired_event_keys: list[str] = []
    for key in list(checklists.keys()):
        if key.startswith("reminder|"):
            _prefix, todo_entity, item_uid = key.split("|", 2)
            reminder_keys_by_entity.setdefault(todo_entity, []).append((key, item_uid))
            continue
        # Event key shape: "<calendar_entity>|<start_ts>|<summary>" - the start timestamp is always the middle field, see _event_override_key.
        parts = key.split("|", 2)
        if len(parts) != 3:
            continue
        try:
            start_ts = int(parts[1])
        except (TypeError, ValueError):
            continue
        event_start = datetime.fromtimestamp(start_ts, tz=timezone.utc)
        if now >= event_start + passed_cutoff:
            expired_event_keys.append(key)

    expired_reminder_keys: list[str] = []
    for todo_entity, entries in reminder_keys_by_entity.items():
        try:
            response = await hass.services.async_call(
                "todo",
                "get_items",
                {"entity_id": todo_entity},
                blocking=True,
                return_response=True,
            )
        except Exception as err:  # noqa: BLE001 - one bad to-do list must not stop the rest
            _LOGGER.debug(
                "Family Hub: could not check %s for checklist cleanup: %s", todo_entity, err
            )
            continue
        live_items = ((response or {}).get(todo_entity) or {}).get("items", [])
        live_open_uids = {
            item.get("uid") for item in live_items if item.get("status") == "needs_action"
        }
        for key, item_uid in entries:
            if item_uid not in live_open_uids:
                expired_reminder_keys.append(key)

    changed = False
    for key in expired_event_keys + expired_reminder_keys:
        checklists.pop(key, None)
        changed = True
    return changed


def _parse_reminder_minutes(description: str) -> list[int]:
    """Parse the (possibly multi-value) reminder marker into a sorted list of minutes."""
    match = REMINDER_RE.search(description or "")
    if not match:
        return []
    minutes = []
    for part in match.group(1).split(","):
        try:
            n = int(part)
        except (TypeError, ValueError):
            continue
        if n > 0:
            minutes.append(n)
    return sorted(set(minutes))


def _notification_click_data(entry: ConfigEntry) -> dict[str, str]:
    """Build the notify.* `data` fields that make tapping a push notification open the configured dashboard/view instead of just launching the Companion app to"""
    path = (entry.options.get(CONF_NOTIFICATION_CLICK_PATH) or "").strip()
    if not path:
        return {}
    return {"url": path, "clickAction": path}


def _dedup_key(calendar_entity: str, event: dict[str, Any], lead_minutes: int) -> str:
    # calendar.get_events does not return a stable uid, so identity is built from what it does return: which calendar, when it starts
    return f"{calendar_entity}|{event.get('start')}|{event.get('summary')}|{lead_minutes}"


async def _run_poll(
    hass: HomeAssistant,
    entry: ConfigEntry,
    store: Store,
    notified: dict[str, str],
    reminder_overrides: dict[str, list[int]] | None = None,
    settings_store: Store | None = None,
) -> None:
    options = entry.options
    calendars = options.get(CONF_CALENDARS, [])
    reminder_overrides = reminder_overrides if reminder_overrides is not None else {}
    # Per-user notification profiles (see const.py's SETTINGS_KEY_USER_ PROFILES comment) are the source of truth for who gets notified
    profiles: dict[str, dict[str, Any]] = {}
    if settings_store is not None:
        _settings, profiles = await _get_settings_and_profiles(hass, {"settings_store": settings_store})

    if not calendars:
        return

    now = dt_util.utcnow()
    # Standalone reminders fire AT their own start time rather than strictly before it, so a forward-looking-only window
    query_start = now - timedelta(minutes=POLL_QUERY_GRACE_MINUTES)
    window_end = now + timedelta(hours=DEFAULT_LOOKAHEAD_HOURS)
    changed = False

    for calendar_entity in calendars:
        try:
            response = await hass.services.async_call(
                "calendar",
                "get_events",
                {
                    "entity_id": calendar_entity,
                    "start_date_time": query_start.isoformat(),
                    "end_date_time": window_end.isoformat(),
                },
                blocking=True,
                return_response=True,
            )
        except Exception as err:  # noqa: BLE001 - one bad calendar must not stop the rest
            _LOGGER.debug(
                "Family Hub: could not fetch events for %s: %s", calendar_entity, err
            )
            continue

        events = ((response or {}).get(calendar_entity) or {}).get("events", [])
        for event in events:
            start_raw = event.get("start")
            if not start_raw or "T" not in str(start_raw):
                # All-day events have no specific time to count down from;
                # reminders are only supported for timed events.
                continue

            event_start = dt_util.parse_datetime(str(start_raw))
            if event_start is None:
                continue
            if event_start.tzinfo is None:
                event_start = dt_util.as_utc(event_start)

            summary = event.get("summary") or "(untitled)"
            description = event.get("description") or ""
            is_reminder_type = _is_reminder_type_event(description)

            if is_reminder_type:
                # A standalone reminder always fires exactly at its own start time - it has no "N minutes before" concept
                lead_minutes_list = [0]
            else:
                # A per-event override (set from the card's event-info popup) takes priority over the description marker
                override_key = _event_override_key(calendar_entity, int(event_start.timestamp()), summary)
                if override_key in reminder_overrides:
                    lead_minutes_list = reminder_overrides[override_key]
                else:
                    lead_minutes_list = _parse_reminder_minutes(description)
            if not lead_minutes_list:
                continue

            if now >= event_start and not is_reminder_type:
                # Missed window - none of this event's reminders fire late.
                continue

            if is_reminder_type:
                targets = _targets_for_reminders(profiles)
            else:
                targets = _targets_for_calendar(profiles, calendar_entity)
            local_start = dt_util.as_local(event_start)

            # An event can carry several lead times (e.g. 10 and 30 minutes before) - each is tracked and fired independently.
            for lead_minutes in lead_minutes_list:
                reminder_time = event_start - timedelta(minutes=lead_minutes)
                if now < reminder_time:
                    continue

                key = _dedup_key(calendar_entity, event, lead_minutes)
                if key in notified:
                    continue

                if not targets:
                    _LOGGER.warning(
                        "Family Hub: nobody is subscribed to %s - skipping this %s",
                        "Reminders" if is_reminder_type else calendar_entity,
                        "reminder" if is_reminder_type else "event's reminder",
                    )
                    notified[key] = now.isoformat()
                    changed = True
                    continue

                # Every configured device gets its own notification.
                any_success = False
                any_transient_failure = False
                for target in targets:
                    split_target = _split_notify_target(target)
                    if not split_target:
                        _LOGGER.warning(
                            "Family Hub: invalid notify target %r for %s - skipping this device",
                            target,
                            calendar_entity,
                        )
                        continue
                    notify_domain, notify_service = split_target
                    try:
                        if is_reminder_type:
                            title = f"Reminder: {summary}"
                            message = f"{summary} - {local_start.strftime('%-I:%M %p')}"
                        else:
                            title = f"Upcoming: {summary}"
                            message = f"{summary} starts at {local_start.strftime('%-I:%M %p')}"
                        await hass.services.async_call(
                            notify_domain,
                            notify_service,
                            {
                                "title": title,
                                "message": message,
                                "data": _notification_click_data(entry),
                            },
                            blocking=True,
                        )
                        any_success = True
                    except Exception as err:  # noqa: BLE001 - a failed notify must not crash the poll
                        _LOGGER.warning(
                            "Family Hub: failed to send notification via %s: %s", target, err
                        )
                        any_transient_failure = True

                if any_success or not any_transient_failure:
                    notified[key] = now.isoformat()
                    changed = True
                # else: at least one device failed transiently and none succeeded -
                # leave undedup'd so the whole set is retried next poll.

    if _prune_notified(notified, now):
        changed = True

    if changed:
        await store.async_save(notified)


def _prune_notified(notified: dict[str, str], now) -> bool:
    """Drop dedup entries older than the retention window. Returns True if anything changed."""
    cutoff = now - timedelta(hours=NOTIFIED_RETENTION_HOURS)
    stale = []
    for key, notified_at in notified.items():
        parsed = dt_util.parse_datetime(notified_at) if notified_at else None
        if parsed is None or parsed < cutoff:
            stale.append(key)
    for key in stale:
        del notified[key]
    return bool(stale)


_RRULE_DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]


def _parse_reminder_rrule(rule: str) -> dict:
    parts = {}
    for chunk in (rule or "").split(";"):
        if "=" in chunk:
            k, v = chunk.split("=", 1)
            parts[k.strip().upper()] = v.strip().upper()
    return parts


def _add_months(dt, months: int, day: int):
    month0 = dt.month - 1 + months
    year = dt.year + month0 // 12
    month = month0 % 12 + 1
    last = calendar.monthrange(year, month)[1]
    return dt.replace(year=year, month=month, day=min(day, last))


def _next_reminder_occurrence(due_local, rule: str):
    """The next date after `due_local` (a local, tz-aware datetime) under a FREQ/INTERVAL/BYDAY/
    BYMONTHDAY rule, keeping the time of day. Same logic as the card's _nextReminderOccurrence."""
    parts = _parse_reminder_rrule(rule)
    freq = parts.get("FREQ")
    try:
        interval = max(1, int(parts.get("INTERVAL", "1")))
    except ValueError:
        interval = 1
    if freq == "DAILY":
        return due_local + timedelta(days=interval)
    if freq == "WEEKLY":
        days = sorted({_RRULE_DAYS.index(d) for d in parts.get("BYDAY", "").split(",") if d in _RRULE_DAYS}) or [due_local.weekday()]
        later = [d for d in days if d > due_local.weekday()]
        if later:
            return due_local + timedelta(days=later[0] - due_local.weekday())
        week_start = due_local - timedelta(days=due_local.weekday())
        return week_start + timedelta(weeks=interval, days=days[0])
    if freq == "MONTHLY":
        try:
            day = int(parts.get("BYMONTHDAY", due_local.day))
        except ValueError:
            day = due_local.day
        return _add_months(due_local, interval, day)
    if freq == "YEARLY":
        return _add_months(due_local, 12 * interval, due_local.day)
    return None


def _advance_repeating_reminder(due_local, rule: str, now_local):
    """Where a repeating reminder goes when it's marked done: its next date that's still ahead
    (missed ones are skipped), and the rule to store with it (COUNT counts down). (None, rule) when
    the series is over."""
    parts = _parse_reminder_rrule(rule)
    count = None
    if "COUNT" in parts:
        try:
            count = int(parts["COUNT"])
        except ValueError:
            count = None
    until = None
    if parts.get("UNTIL"):
        raw = parts["UNTIL"]
        try:
            if len(raw) == 8:
                until = dt_util.as_local(datetime.strptime(raw, "%Y%m%d").replace(hour=23, minute=59, second=59, tzinfo=dt_util.get_default_time_zone()))
            else:
                until = dt_util.as_local(datetime.strptime(raw.rstrip("Z"), "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc))
        except ValueError:
            until = None
    nxt = due_local
    for _ in range(1000):
        if count is not None:
            if count <= 1:
                return None, rule
            count -= 1
        nxt = _next_reminder_occurrence(nxt, rule)
        if nxt is None or (until is not None and nxt > until):
            return None, rule
        if nxt > now_local:
            break
    else:
        return None, rule
    if count is not None:
        rule = ";".join(f"{k}={count if k == 'COUNT' else v}" for k, v in parts.items())
    return nxt, rule


async def _advance_completed_repeating_reminder(hass: HomeAssistant, entity_id: str, item: dict) -> bool:
    """A completed reminder with a repeat rule goes back to open on its next date."""
    description = item.get("description") or ""
    match = REMINDER_REPEAT_RE.search(description)
    due_dt = dt_util.parse_datetime(str(item.get("due") or ""))
    if not match or due_dt is None or not item.get("uid"):
        return False
    if due_dt.tzinfo is None:
        due_dt = due_dt.replace(tzinfo=dt_util.get_default_time_zone())
    nxt, new_rule = _advance_repeating_reminder(dt_util.as_local(due_dt), match.group(1), dt_util.now())
    if nxt is None:
        return False
    new_description = description.replace(match.group(0), f"<!--repeat:{new_rule}-->")
    try:
        await hass.services.async_call(
            "todo",
            "update_item",
            {
                "entity_id": entity_id,
                "item": item["uid"],
                "status": "needs_action",
                "due_datetime": nxt.strftime("%Y-%m-%dT%H:%M:%S"),
                "description": new_description,
            },
            blocking=True,
        )
        return True
    except Exception as err:  # noqa: BLE001 - must not crash the poll
        _LOGGER.warning("Family Hub: couldn't move repeating reminder %r to its next date: %s", item.get("summary"), err)
        return False


async def _poll_one_reminders_todo_list(
    hass: HomeAssistant,
    entry: ConfigEntry,
    notified: dict[str, str],
    reminders_entity: str,
    targets: list[str],
    list_label: str | None = None,
) -> bool:
    """Fire notifications for standalone reminders - Home Assistant to-do items on ONE to-do list entity, not calendar events."""
    if not reminders_entity:
        return False

    try:
        response = await hass.services.async_call(
            "todo",
            "get_items",
            {"entity_id": reminders_entity, "status": ["needs_action", "completed"]},
            blocking=True,
            return_response=True,
        )
    except Exception as err:  # noqa: BLE001 - the to-do list may not exist (yet)
        _LOGGER.debug(
            "Family Hub: could not fetch reminders from %s: %s", reminders_entity, err
        )
        return False

    items = ((response or {}).get(reminders_entity) or {}).get("items", [])
    now = dt_util.utcnow()
    changed = False
    title_prefix = f"Reminder ({list_label})" if list_label else "Reminder"

    for item in items:
        if item.get("status") == "completed":
            # marked done somewhere: a repeating one moves to its next date (notified again then)
            await _advance_completed_repeating_reminder(hass, reminders_entity, item)
            continue
        uid = item.get("uid")
        due_raw = item.get("due")
        summary = item.get("summary") or "(untitled)"
        description_raw = item.get("description") or ""
        is_rollover = bool(REMINDER_ROLLOVER_RE.search(description_raw))
        # Absent marker (every reminder from before this existed) means unrestricted
        rollover_days_match = REMINDER_ROLLOVER_DAYS_RE.search(description_raw)
        allowed_rollover_weekdays: set[int] = set()
        if rollover_days_match and rollover_days_match.group(1):
            allowed_rollover_weekdays = {
                int(d) for d in rollover_days_match.group(1).split(",") if d.isdigit() and 0 <= int(d) <= 6
            }
        if not uid or not due_raw:
            continue

        due_dt = dt_util.parse_datetime(str(due_raw))
        if due_dt is None:
            # A due DATE with no time component parses to None here (it's not a valid datetime string)
            continue
        if due_dt.tzinfo is None:
            due_dt = dt_util.as_utc(due_dt)

        # A "roll over if not completed" reminder that's still sitting on a PAST calendar day gets carried forward onto today the moment the day
        if is_rollover and dt_util.as_local(due_dt).date() < dt_util.now().date():
            due_dt = await _roll_reminder_to_today(
                hass, reminders_entity, uid, due_dt, summary, allowed_rollover_weekdays
            )

        if now < due_dt:
            continue

        key = f"{reminders_entity}|{uid}|{int(due_dt.timestamp())}"
        if key in notified:
            continue

        if not targets:
            _LOGGER.warning(
                "Family Hub: no notify device configured for reminders (%s) - "
                "skipping this reminder",
                reminders_entity,
            )
            notified[key] = now.isoformat()
            changed = True
            continue

        local_due = dt_util.as_local(due_dt)
        any_success = False
        any_transient_failure = False
        for target in targets:
            split_target = _split_notify_target(target)
            if not split_target:
                _LOGGER.warning(
                    "Family Hub: invalid notify target %r for reminders - skipping this device",
                    target,
                )
                continue
            notify_domain, notify_service = split_target
            try:
                await hass.services.async_call(
                    notify_domain,
                    notify_service,
                    {
                        "title": f"{title_prefix}: {summary}",
                        "message": f"{summary} - {local_due.strftime('%-I:%M %p')}",
                        "data": _notification_click_data(entry),
                    },
                    blocking=True,
                )
                any_success = True
            except Exception as err:  # noqa: BLE001 - a failed notify must not crash the poll
                _LOGGER.warning(
                    "Family Hub: failed to send reminder notification via %s: %s", target, err
                )
                any_transient_failure = True

        if any_success or not any_transient_failure:
            notified[key] = now.isoformat()
            changed = True
        # else: at least one device failed transiently and none succeeded -
        # leave undedup'd so it's retried next poll.

    return changed


async def _poll_reminders_todo(
    hass: HomeAssistant,
    entry: ConfigEntry,
    store: Store,
    notified: dict[str, str],
    settings_store: Store | None = None,
) -> None:
    """Orchestrates _poll_one_reminders_todo_list across every reminders
    list that exists: the single shared "family" list (CONF_REMINDERS_ENTITY,
    exactly the original single-list behavior this function always had) plus,
    v130+, one call per person who's configured their own individual list
    (settings["people"][i]["remindersEntity"] - see _get_people/const.py's
    own docstring), each with its own owner-plus-alert-subscriber target
    list (see _targets_for_individual_reminders).

    A person's individual list that happens to be configured to the exact
    same entity as the family list is skipped (not double-polled/double-
    notified) - an unlikely misconfiguration, but harmless to guard for.
    """
    options = entry.options
    family_entity = options.get(CONF_REMINDERS_ENTITY)

    settings: dict[str, Any] = {}
    profiles: dict[str, dict[str, Any]] = {}
    if settings_store is not None:
        settings, profiles = await _get_settings_and_profiles(hass, {"settings_store": settings_store})

    changed = False
    if family_entity:
        family_targets = _targets_for_reminders(profiles)
        if await _poll_one_reminders_todo_list(hass, entry, notified, family_entity, family_targets):
            changed = True

    covered_entities = {family_entity} if family_entity else set()
    people = _get_people(settings)
    for person in people:
        person_reminders_entity = person["remindersEntity"]
        if not person_reminders_entity or person_reminders_entity in covered_entities:
            continue
        covered_entities.add(person_reminders_entity)
        person_targets = _targets_for_individual_reminders(profiles, person["entity"])
        if await _poll_one_reminders_todo_list(
            hass, entry, notified, person_reminders_entity, person_targets, list_label=person["name"]
        ):
            changed = True

    # a profile can now set its own remindersEntity directly (see SETTINGS_KEY_USER_PROFILES's own comment in const.py)
    if profiles and settings_store is not None:
        user_names = await _user_display_names(hass)
        for user_id, profile in profiles.items():
            resolved_entity = _resolve_profile_reminders_entity(profile, people)
            if not resolved_entity or resolved_entity in covered_entities:
                continue
            covered_entities.add(resolved_entity)
            owner_targets = list(profile.get("notifyTargets", [])) if profile.get("remindersEnabled") else []
            if await _poll_one_reminders_todo_list(
                hass, entry, notified, resolved_entity, owner_targets, list_label=user_names.get(user_id, user_id)
            ):
                changed = True
            for extra_entity in _resolve_profile_additional_reminders_entities(profile):
                if not extra_entity or extra_entity in covered_entities:
                    continue
                covered_entities.add(extra_entity)
                if await _poll_one_reminders_todo_list(
                    hass, entry, notified, extra_entity, owner_targets, list_label=user_names.get(user_id, user_id)
                ):
                    changed = True

    if _prune_notified(notified, dt_util.utcnow()):
        changed = True

    if changed:
        await store.async_save(notified)


async def _poll_chore_due_reminders(
    hass: HomeAssistant,
    entry: ConfigEntry,
    chores: dict[str, dict[str, Any]],
    profiles: dict[str, dict[str, Any]],
    now=None,
) -> bool:
    """Poll-tick sweep (see _poll below, alongside sweep_overdue_chores/ sweep_due_recurrences) for chore due-date reminders"""
    now = now or dt_util.utcnow()
    changed = False
    for chore in chores.values():
        if chore.get("status") != CHORE_STATUS_OPEN or chore_engine.is_waiting_in_bin(chore):
            continue
        due = dt_util.parse_datetime(str(chore.get("due_date"))) if chore.get("due_date") else None
        if due is None:
            continue
        if due.tzinfo is None:
            due = dt_util.as_utc(due)
        lead_minutes_list = chore.get(CHORE_KEY_REMINDER_MINUTES) or []
        if not lead_minutes_list:
            continue
        assignee = chore.get("assigned_to")
        if not assignee or assignee == CHORE_BIN_SENTINEL:
            continue
        profile = profiles.get(assignee) or {}
        if not profile.get("notifyChoreDue"):
            continue
        targets = profile.get("notifyTargets") or []
        if not targets:
            continue

        fired = set(chore.get(CHORE_KEY_REMINDERS_FIRED) or [])
        chore_changed = False
        local_due = dt_util.as_local(due)
        title_text = chore.get("title") or "(untitled)"
        for lead_minutes in lead_minutes_list:
            if lead_minutes in fired:
                continue
            reminder_time = due - timedelta(minutes=lead_minutes)
            if now < reminder_time:
                continue
            if now >= due:
                # Missed window - same rule _run_poll applies to ordinary calendar-event reminders: a lead time nobody caught in time simply never fires
                fired.add(lead_minutes)
                chore_changed = True
                continue

            any_success = False
            any_transient_failure = False
            for target in targets:
                split_target = _split_notify_target(target)
                if not split_target:
                    _LOGGER.warning(
                        "Family Hub: invalid notify target %r for chore %r - skipping this device",
                        target, title_text,
                    )
                    continue
                notify_domain, notify_service = split_target
                try:
                    await hass.services.async_call(
                        notify_domain,
                        notify_service,
                        {
                            "title": f"Chore due soon: {title_text}",
                            "message": f"{title_text} is due at {local_due.strftime('%-I:%M %p')}",
                            "data": _notification_click_data(entry),
                        },
                        blocking=True,
                    )
                    any_success = True
                except Exception as err:  # noqa: BLE001 - a failed notify must not crash the poll
                    _LOGGER.warning(
                        "Family Hub: failed to send chore-due notification via %s: %s", target, err
                    )
                    any_transient_failure = True

            if any_success or not any_transient_failure:
                fired.add(lead_minutes)
                chore_changed = True
            # else: every device failed transiently - leave undedup'd so
            # this lead time is retried next poll, same as _run_poll.

        if chore_changed:
            chore[CHORE_KEY_REMINDERS_FIRED] = sorted(fired)
            changed = True

    return changed


def _next_allowed_rollover_date(today_local_date, allowed_weekdays: "set[int]"):
    """An empty `allowed_weekdays` means unrestricted (every
    pre-v185 reminder, and any new one left at its "every day" default) -
    today's own date, exactly the old behavior. Otherwise scans forward
    from today (today itself counts if its weekday is allowed) for the
    nearest allowed weekday, capped at 7 days out since every weekday
    recurs at least once a week."""
    if not allowed_weekdays:
        return today_local_date
    for offset in range(7):
        candidate = today_local_date + timedelta(days=offset)
        if candidate.weekday() in allowed_weekdays:
            return candidate
    return today_local_date  # unreachable (some weekday always matches within 7 days), belt-and-suspenders


async def _roll_reminder_to_today(
    hass: HomeAssistant,
    reminders_entity: str,
    uid: str,
    due_dt,
    summary: str,
    allowed_rollover_weekdays: "set[int] | None" = None,
):
    """Carry a "roll over if not completed" reminder that's still sitting on
    a past calendar day forward onto TODAY (same local time of day), rather
    than a flat +1 day - so it lands on today's date the moment the day
    actually changes, however many days it's been sitting there (e.g. after
    Home Assistant was offline over a weekend), instead of needing one poll
    cycle per missed day to slowly catch up. Computed in local time so the
    wall-clock time of day is preserved across DST transitions.

    when `allowed_rollover_weekdays` is non-empty, "today" isn't
    always the target anymore - a reminder restricted to (say) Friday/
    Saturday/Sunday that goes stale on a Monday rolls forward to the coming
    Friday instead, not to Monday itself (see _next_allowed_rollover_date).
    An empty/None set keeps the original "always today" behavior.

    Returns the new due datetime (UTC-aware) so the caller can immediately
    continue evaluating today's due-ness/notification with it, without
    waiting for the next poll to notice the change it just wrote.
    """
    local_due = dt_util.as_local(due_dt)
    today_local = dt_util.now()
    target_date = _next_allowed_rollover_date(today_local.date(), allowed_rollover_weekdays or set())
    next_local_due = local_due.replace(
        year=target_date.year, month=target_date.month, day=target_date.day
    )
    next_due_str = next_local_due.strftime("%Y-%m-%dT%H:%M:%S")
    try:
        # entity_id MUST be included - todo.update_item is an entity-targeted service
        await hass.services.async_call(
            "todo",
            "update_item",
            {"entity_id": reminders_entity, "item": uid, "due_datetime": next_due_str},
            blocking=True,
        )
        return dt_util.as_utc(next_local_due)
    except Exception as err:  # noqa: BLE001 - a failed roll-over must not crash the poll
        _LOGGER.warning(
            "Family Hub: failed to roll reminder %r over to today: %s", summary, err
        )
        return due_dt


async def _todo_summaries_due_today(hass: HomeAssistant, entity_id: str, today_start_utc, today_end_utc) -> list[str]:
    """Summaries of every needs_action item on one to-do list whose due time falls within [today_start_utc, today_end_utc)"""
    try:
        response = await hass.services.async_call(
            "todo",
            "get_items",
            {"entity_id": entity_id, "status": ["needs_action"]},
            blocking=True,
            return_response=True,
        )
    except Exception as err:  # noqa: BLE001 - a missing to-do list must not stop the digest
        _LOGGER.debug("Family Hub: digest could not fetch reminders from %s: %s", entity_id, err)
        return []
    items = ((response or {}).get(entity_id) or {}).get("items", [])
    summaries: list[str] = []
    for item in items:
        due_raw = item.get("due")
        if not due_raw:
            continue
        due_dt = dt_util.parse_datetime(str(due_raw))
        if due_dt is None:
            continue
        if due_dt.tzinfo is None:
            due_dt = dt_util.as_utc(due_dt)
        if today_start_utc <= due_dt < today_end_utc:
            summaries.append(item.get("summary") or "(untitled)")
    return summaries


async def _build_daily_digest_sections(
    hass: HomeAssistant,
    entry: ConfigEntry,
    digest_sections: dict[str, bool] | None = None,
    user_id: str | None = None,
    people: list[dict[str, str]] | None = None,
    profile_for_digest: dict[str, Any] | None = None,
    badges_by_entity: dict[str, list[dict[str, Any]]] | None = None,
) -> list[dict[str, Any]]:
    """Build the "good morning" summary as structured data: today's calendar
    events, today's due reminders, today's planned meals, and that
    recipient's own pending chores - each section is skipped entirely (not
    shown as "none") if there's nothing to say, so a light day gets a short
    message instead of a wall of empty headers.

    split out of what used to be _build_daily_digest_message
    itself ) - this now returns the sections as data rather than a joined
    string, so the new family_hub/get_daily_digest websocket command (see
    that handler's own docstring) can hand the card's modal something it
    can render as real markup instead of parsing a notification-formatted
    string back apart. Each entry is
    {"key": digest_sections-style key, "title": str | None, "flat": bool,
    "items": [str, ...]} - "flat" means "items" are already-complete
    standalone lines with no section header and no bullet formatting (only
    grocyLowStock is ever flat, since it was always a single bare sentence
    rather than a "Header:\\n  - item" block - see that section below).
    _build_daily_digest_message (the original text/notify-push shape,
    unchanged byte-for-byte, and what test_daily_digest.py's own assertions
    still check) is now a thin wrapper joining these sections back into
    that exact same text.

    digest_sections is the per-user content customization from that
    person's notification profile (settings["userProfiles"][uid][
    "digestSections"], see const.py) - each key gates whether that
    section is built AT ALL for this particular recipient, on top of
    whatever global feature toggle (e.g. CONF_GROCY_EXPIRING_ENABLED)
    already gates it being available to anyone. None means "no per-user
    profile to consult" (e.g. the Configure options-flow preview) and
    behaves as if every section were on, same as the digest always did
    before per-user customization existed.

    user_id is who the "pending chores" section is built for - unlike every
    other section, it's inherently personal (whose chores, not the
    household's), so it's None (section skipped, regardless of
    digest_sections) for any caller that doesn't have a specific recipient
    in hand.

    people (v130+, from _get_people) and profile_for_digest (this
    recipient's own already-resolved profile dict, the same one
    digest_sections/user_id were pulled from) together drive which
    individual reminders lists - settings["people"][i]["remindersEntity"] -
    join the "Due today" section alongside the family list: this
    recipient's own list (profile_for_digest["primaryCalendar"]) plus
    every other person's list they're subscribed to at either tier (see
    REMINDER_SUBSCRIPTION_LEVELS - the digest is a "can I see it" surface,
    same as the calendar grid, not a "should I be alerted" one, so the
    plain "calendar" tier counts here same as "calendar_alert"). Both
    default None/skip entirely for any caller that doesn't have a specific
    recipient's own profile in hand (e.g. the Configure options-flow
    preview, same reasoning as user_id above).

    badges_by_entity (v183+, from _effective_badges_by_entity) drives the
    new "Hide from digest" badge checkbox - An event is dropped from the "Today's events"
    section below when ANY of that calendar's badges has digestHide=True
    AND either its `match` (the text that makes the badge show) or its
    `hideMatch` (the text that hides the event from the calendar grid
    entirely) is found in the event's summary - "the event showing the
    badge" and "the event not showing the badge" respectively. None (the
    default) skips this filtering entirely, same as every other optional
    param here.
    """
    sections = digest_sections if digest_sections is not None else dict(DEFAULT_DIGEST_SECTIONS)
    options = entry.options
    now_local = dt_util.now()
    today_start_local = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end_local = today_start_local + timedelta(days=1)
    today_start_utc = dt_util.as_utc(today_start_local)
    today_end_utc = dt_util.as_utc(today_end_local)

    built_sections: list[dict[str, Any]] = []

    # -- Today's calendar events --- de-duplicated, both at the calendar-entity level and the individual-event level.
    event_lines: list[str] = []
    seen_calendar_entities: set[str] = set()
    seen_events: set[tuple[str, str, str]] = set()
    for calendar_entity in (options.get(CONF_CALENDARS, []) if sections.get("calendar", True) else []):
        if calendar_entity in seen_calendar_entities:
            continue
        seen_calendar_entities.add(calendar_entity)
        try:
            response = await hass.services.async_call(
                "calendar",
                "get_events",
                {
                    "entity_id": calendar_entity,
                    "start_date_time": today_start_utc.isoformat(),
                    "end_date_time": today_end_utc.isoformat(),
                },
                blocking=True,
                return_response=True,
            )
        except Exception as err:  # noqa: BLE001 - one bad calendar must not stop the digest
            _LOGGER.debug(
                "Family Hub: digest could not fetch events for %s: %s", calendar_entity, err
            )
            continue
        events = ((response or {}).get(calendar_entity) or {}).get("events", [])
        entity_badges = (badges_by_entity or {}).get(calendar_entity, [])
        for event in events:
            summary = event.get("summary") or "(untitled)"
            summary_lower = summary.lower()
            if any(
                b.get("digestHide")
                and ((b.get("match") and b["match"].lower() in summary_lower) or (b.get("hideMatch") and b["hideMatch"].lower() in summary_lower))
                for b in entity_badges
            ):
                continue
            event_key = (summary, str(event.get("start") or ""), str(event.get("end") or ""))
            if event_key in seen_events:
                continue
            seen_events.add(event_key)
            start_raw = event.get("start")
            if start_raw and "T" in str(start_raw):
                start_dt = dt_util.parse_datetime(str(start_raw))
                if start_dt is not None:
                    if start_dt.tzinfo is None:
                        start_dt = dt_util.as_utc(start_dt)
                    event_lines.append(f"{dt_util.as_local(start_dt).strftime('%-I:%M %p')} - {summary}")
                    continue
            event_lines.append(summary)  # all-day event, no specific time
    if event_lines:
        built_sections.append({"key": "calendar", "title": "Today's events", "flat": False, "items": sorted(event_lines)})

    # --- Today's due reminders ---
    reminders_entity = options.get(CONF_REMINDERS_ENTITY)
    reminder_lines: list[str] = []
    if sections.get("reminders", True):
        if reminders_entity:
            reminder_lines.extend(
                await _todo_summaries_due_today(hass, reminders_entity, today_start_utc, today_end_utc)
            )
        # this recipient's OWN individual reminders list, plus every other person's list they're subscribed to (either tier
        own_calendar = (profile_for_digest or {}).get("primaryCalendar") or ""
        subs = (profile_for_digest or {}).get("remindersSubscriptions") or {}
        digest_covered_entities = {reminders_entity} if reminders_entity else set()
        for person in people or []:
            person_entity = person.get("entity", "")
            person_reminders_entity = person.get("remindersEntity", "")
            if not person_reminders_entity or person_reminders_entity in digest_covered_entities:
                continue
            is_own = person_entity == own_calendar
            if not is_own and person_entity not in subs:
                continue
            digest_covered_entities.add(person_reminders_entity)
            person_lines = await _todo_summaries_due_today(hass, person_reminders_entity, today_start_utc, today_end_utc)
            label = person.get("name") or person_entity
            reminder_lines.extend(f"{line} ({label})" for line in person_lines)
        # this recipient's own reminders list may now be set DIRECTLY on their profile with no settings.people[] row at all
        own_resolved_entity = _resolve_profile_reminders_entity(profile_for_digest, people or [])
        own_additional_entities = _resolve_profile_additional_reminders_entities(profile_for_digest)
        if (own_resolved_entity and own_resolved_entity not in digest_covered_entities) or own_additional_entities:
            own_label = "Me"
            if user_id:
                try:
                    ha_user = await people_mod.async_get_user(hass, user_id)
                except Exception:  # noqa: BLE001 - a display-name lookup must never break the digest
                    ha_user = None
                if ha_user is not None and getattr(ha_user, "name", None):
                    own_label = ha_user.name
            if own_resolved_entity and own_resolved_entity not in digest_covered_entities:
                digest_covered_entities.add(own_resolved_entity)
                own_lines = await _todo_summaries_due_today(hass, own_resolved_entity, today_start_utc, today_end_utc)
                reminder_lines.extend(f"{line} ({own_label})" for line in own_lines)
            for extra_entity in own_additional_entities:
                if not extra_entity or extra_entity in digest_covered_entities:
                    continue
                digest_covered_entities.add(extra_entity)
                extra_lines = await _todo_summaries_due_today(hass, extra_entity, today_start_utc, today_end_utc)
                reminder_lines.extend(f"{line} ({own_label})" for line in extra_lines)
    if reminder_lines:
        built_sections.append({"key": "reminders", "title": "Due today", "flat": False, "items": sorted(reminder_lines)})

    # --- Today's planned meals ---
    meal_plan_entity = options.get(CONF_MEAL_PLAN_ENTITY)
    if meal_plan_entity and sections.get("meals", True):
        try:
            response = await hass.services.async_call(
                "todo",
                "get_items",
                {"entity_id": meal_plan_entity, "status": ["needs_action", "completed"]},
                blocking=True,
                return_response=True,
            )
            items = ((response or {}).get(meal_plan_entity) or {}).get("items", [])
            meal_lines = []
            for item in items:
                due_raw = item.get("due")
                if not due_raw:
                    continue
                # Meal-plan to-do items store their date as a due DATE (no time component), unlike reminders
                due_date_str = str(due_raw)[:10]
                if due_date_str == today_start_local.strftime("%Y-%m-%d"):
                    meal_lines.append(item.get("summary") or "(untitled)")
            if meal_lines:
                built_sections.append({"key": "meals", "title": "On the menu today", "flat": False, "items": meal_lines})
        except Exception as err:  # noqa: BLE001 - a missing to-do list must not stop the digest
            _LOGGER.debug(
                "Family Hub: digest could not fetch meal plan from %s: %s", meal_plan_entity, err
            )

    # -- Grocy: items expiring soon (opt-in, off by default - see CONF_GROCY_EXPIRING_ENABLED).
    if (
        options.get(CONF_GROCY_EXPIRING_ENABLED)
        and sections.get("grocyExpiring", True)
    ):
        grocy_url = options.get(CONF_GROCY_URL) or ""
        grocy_api_key = options.get(CONF_GROCY_API_KEY) or ""
        if grocy_url and grocy_api_key:
            try:
                session = _grocy_session(hass, entry)
                expiring = await _fetch_grocy_expiring_stock(session, grocy_url, grocy_api_key, days=30)
                count_7 = sum(1 for it in expiring if it["days_until"] <= 7)
                count_30 = len(expiring)
                if count_30:
                    built_sections.append({
                        "key": "grocyExpiring",
                        "title": "Grocy stock",
                        "flat": False,
                        "items": [
                            f"{count_7} item{'' if count_7 == 1 else 's'} expiring in 7 days",
                            f"{count_30} item{'' if count_30 == 1 else 's'} expiring in 30 days",
                        ],
                    })
            except Exception as err:  # noqa: BLE001 - a Grocy hiccup must not stop the digest
                _LOGGER.debug("Family Hub: digest could not fetch Grocy expiring stock: %s", err)

    # -- Grocy: items running low (opt-in, off by default - see CONF_GROCY_LOW_STOCK_ENABLED).
    if (
        options.get(CONF_GROCY_LOW_STOCK_ENABLED)
        and sections.get("grocyLowStock", True)
    ):
        grocy_url = options.get(CONF_GROCY_URL) or ""
        grocy_api_key = options.get(CONF_GROCY_API_KEY) or ""
        if grocy_url and grocy_api_key:
            try:
                session = _grocy_session(hass, entry)
                low_stock = await _fetch_grocy_low_stock(session, grocy_url, grocy_api_key)
                if low_stock:
                    count = len(low_stock)
                    built_sections.append({
                        "key": "grocyLowStock",
                        "title": None,
                        "flat": True,
                        "items": [f"{count} item{'' if count == 1 else 's'} running low in Grocy stock"],
                    })
            except Exception as err:  # noqa: BLE001 - a Grocy hiccup must not stop the digest
                _LOGGER.debug("Family Hub: digest could not fetch Grocy low stock: %s", err)

    # -- That person's own pending chores (v112+, opt-in via digestSections.
    if user_id and sections.get("chores", True):
        entry_data = _get_family_hub_entry_data(hass)
        chores = (entry_data or {}).get("chores") or {}
        pending = [
            c for c in chores.values()
            if c.get("status") == CHORE_STATUS_OPEN and c.get("assigned_to") == user_id and not chore_engine.is_waiting_in_bin(c)
        ]
        if pending:
            built_sections.append({
                "key": "chores",
                "title": "Your pending chores",
                "flat": False,
                "items": [c.get("title") or "(untitled)" for c in sorted(pending, key=lambda c: c.get("title") or "")],
            })

    return built_sections


async def _build_daily_digest_message(
    hass: HomeAssistant,
    entry: ConfigEntry,
    digest_sections: dict[str, bool] | None = None,
    user_id: str | None = None,
    people: list[dict[str, str]] | None = None,
    profile_for_digest: dict[str, Any] | None = None,
    badges_by_entity: dict[str, list[dict[str, Any]]] | None = None,
) -> str:
    """Text (notify-push) rendering of _build_daily_digest_sections - see that function's own docstring for the full explanation of every parameter and what each"""
    sections = await _build_daily_digest_sections(
        hass,
        entry,
        digest_sections,
        user_id,
        people=people,
        profile_for_digest=profile_for_digest,
        badges_by_entity=badges_by_entity,
    )
    if not sections:
        return "Nothing on the calendar, no reminders due, and no meals planned for today."
    lines: list[str] = []
    for section in sections:
        if section["flat"]:
            lines.extend(section["items"])
        else:
            lines.append(f"{section['title']}:")
            lines.extend(f"  - {item}" for item in section["items"])
    return "\n".join(lines)


def _digest_state_key(entry_id: str, user_id: str) -> str:
    """digest_state entries used to be keyed by entry_id alone (one
    household-wide digest); now each recipient has their own "already sent
    today" flag, since content and send eligibility are per-user."""
    return f"{entry_id}:{user_id}"


async def _maybe_send_daily_digest(
    hass: HomeAssistant,
    entry: ConfigEntry,
    digest_store: Store,
    digest_state: dict[str, str],
    settings_store: Store | None = None,
) -> None:
    """Fire the Daily Digest once per day, the first poll cycle at or after its configured local send time - not a separately-scheduled callback"""
    options = entry.options
    if not options.get(CONF_DAILY_DIGEST_ENABLED):
        return
    digest_time = options.get(CONF_DAILY_DIGEST_TIME, "07:00")
    match = re.match(r"^(\d{2}):(\d{2})$", str(digest_time))
    if not match:
        return
    target_hour, target_minute = int(match.group(1)), int(match.group(2))

    now_local = dt_util.now()
    today_str = now_local.strftime("%Y-%m-%d")
    if (now_local.hour, now_local.minute) < (target_hour, target_minute):
        return  # not time yet today

    settings: dict[str, Any] = {}
    profiles: dict[str, dict[str, Any]] = {}
    if settings_store is not None:
        settings, profiles = await _get_settings_and_profiles(hass, {"settings_store": settings_store})
    people = _get_people(settings)
    badges_by_entity = _effective_badges_by_entity(settings)
    recipients = _digest_recipients(profiles)
    if not recipients:
        # Nobody has opted in yet (e.g. right after migration, before anyone has visited the new Users tab) - nothing to send
        return

    changed = False
    for user_id, profile in recipients:
        state_key = _digest_state_key(entry.entry_id, user_id)
        if digest_state.get(state_key) == today_str:
            continue  # already sent to this person today

        targets = profile.get("notifyTargets", [])
        if not targets:
            _LOGGER.warning(
                "Family Hub: Daily Digest is enabled for a user with no notify target "
                "configured - skipping today's digest for them"
            )
            digest_state[state_key] = today_str
            changed = True
            continue

        message = await _build_daily_digest_message(
            hass, entry, profile.get("digestSections"), user_id, people=people, profile_for_digest=profile, badges_by_entity=badges_by_entity
        )
        any_success = False
        any_transient_failure = False
        for target in targets:
            split_target = _split_notify_target(target)
            if not split_target:
                _LOGGER.warning(
                    "Family Hub: invalid notify target %r for Daily Digest - skipping this device", target
                )
                continue
            notify_domain, notify_service = split_target
            try:
                await hass.services.async_call(
                    notify_domain,
                    notify_service,
                    {
                        "title": "Good morning! Today's Family Hub digest",
                        "message": message,
                        "data": _notification_click_data(entry),
                    },
                    blocking=True,
                )
                any_success = True
            except Exception as err:  # noqa: BLE001 - a failed notify must not crash the poll
                _LOGGER.warning("Family Hub: failed to send Daily Digest via %s: %s", target, err)
                any_transient_failure = True

        if any_success or not any_transient_failure:
            digest_state[state_key] = today_str
            changed = True
        # else: every device failed transiently - leave this person unmarked so their digest is retried next poll rather than silently skipped for

    if changed:
        await digest_store.async_save(digest_state)


async def _build_upcoming_summary(
    hass: HomeAssistant,
    entry: ConfigEntry,
    reminder_overrides: dict[str, list[int]],
    notified: dict[str, str],
) -> str:
    """Preview what reminders are scheduled to fire, without sending or marking anything - a read-only dry run of the same event/override resolution _run_poll uses"""
    options = entry.options
    calendars = options.get(CONF_CALENDARS, [])

    # Reminders can be added to any event via the card's event-info popup, on any calendar
    monitored = set(calendars)
    override_calendars = {key.split("|", 1)[0] for key in reminder_overrides if "|" in key}
    unmonitored_with_overrides = sorted(override_calendars - monitored)
    warning = ""
    if unmonitored_with_overrides:
        warning = (
            "Note: reminder(s) are set on "
            + ", ".join(unmonitored_with_overrides)
            + ", but that calendar isn't in \"Calendars to monitor\" below, so those reminders will never fire. "
            "Add it under Calendar reminders to include it.\n\n"
        )

    profiles: dict[str, dict[str, Any]] = {}
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is not None:
        _settings, profiles = await _get_settings_and_profiles(hass, entry_data)
    now = dt_util.utcnow()
    query_start = now - timedelta(minutes=POLL_QUERY_GRACE_MINUTES)
    window_end = now + timedelta(hours=DEFAULT_LOOKAHEAD_HOURS)

    # Standalone reminders (to-do items) don't depend on "Calendars to monitor" at all, so - unlike the calendar-event loop below
    rows: list[tuple[Any, str]] = []
    for calendar_entity in calendars:
        try:
            response = await hass.services.async_call(
                "calendar",
                "get_events",
                {
                    "entity_id": calendar_entity,
                    "start_date_time": query_start.isoformat(),
                    "end_date_time": window_end.isoformat(),
                },
                blocking=True,
                return_response=True,
            )
        except Exception:  # noqa: BLE001 - one bad calendar must not blank the whole preview
            continue

        events = ((response or {}).get(calendar_entity) or {}).get("events", [])
        for event in events:
            start_raw = event.get("start")
            if not start_raw or "T" not in str(start_raw):
                continue
            event_start = dt_util.parse_datetime(str(start_raw))
            if event_start is None:
                continue
            if event_start.tzinfo is None:
                event_start = dt_util.as_utc(event_start)

            summary = event.get("summary") or "(untitled)"
            description = event.get("description") or ""
            is_reminder_type = _is_reminder_type_event(description)
            if is_reminder_type:
                lead_minutes_list = [0]
            else:
                override_key = _event_override_key(calendar_entity, int(event_start.timestamp()), summary)
                lead_minutes_list = (
                    reminder_overrides[override_key] if override_key in reminder_overrides else _parse_reminder_minutes(description)
                )
            if not lead_minutes_list:
                continue

            if is_reminder_type:
                targets = _targets_for_reminders(profiles)
            else:
                targets = _targets_for_calendar(profiles, calendar_entity)
            target_text = ", ".join(targets) if targets else "(nobody subscribed)"

            for lead_minutes in lead_minutes_list:
                reminder_time = event_start - timedelta(minutes=lead_minutes)
                key = _dedup_key(calendar_entity, event, lead_minutes)
                status = "sent" if key in notified else "pending"
                local_time = dt_util.as_local(reminder_time)
                lead_text = "reminder" if is_reminder_type else f"{lead_minutes}m before"
                rows.append(
                    (
                        reminder_time,
                        f'{local_time.strftime("%a %b %-d, %-I:%M %p")} - "{summary}" '
                        f"({lead_text}) -> {target_text} [{status}]",
                    )
                )

    # Standalone reminders (to-do items on CONF_REMINDERS_ENTITY) are a separate source from the calendar-event reminders above
    reminders_entity = options.get(CONF_REMINDERS_ENTITY)
    if reminders_entity:
        try:
            reminder_response = await hass.services.async_call(
                "todo",
                "get_items",
                {"entity_id": reminders_entity, "status": ["needs_action"]},
                blocking=True,
                return_response=True,
            )
            reminder_items = ((reminder_response or {}).get(reminders_entity) or {}).get("items", [])
        except Exception:  # noqa: BLE001 - the to-do list may not exist (yet)
            reminder_items = []
        reminder_targets = _targets_for_reminders(profiles)
        reminder_target_text = ", ".join(reminder_targets) if reminder_targets else "(nobody subscribed)"
        for item in reminder_items:
            uid = item.get("uid")
            due_raw = item.get("due")
            summary = item.get("summary") or "(untitled)"
            if not uid or not due_raw:
                continue
            due_dt = dt_util.parse_datetime(str(due_raw))
            if due_dt is None:
                continue
            if due_dt.tzinfo is None:
                due_dt = dt_util.as_utc(due_dt)
            key = f"{reminders_entity}|{uid}|{int(due_dt.timestamp())}"
            status = "sent" if key in notified else "pending"
            local_time = dt_util.as_local(due_dt)
            rows.append(
                (
                    due_dt,
                    f'{local_time.strftime("%a %b %-d, %-I:%M %p")} - "{summary}" '
                    f"(reminder to-do) -> {reminder_target_text} [{status}]",
                )
            )

    if not rows:
        return warning + f"No upcoming reminders in the next {DEFAULT_LOOKAHEAD_HOURS} hours."

    rows.sort(key=lambda r: r[0])
    max_rows = 25
    lines = [text for _, text in rows[:max_rows]]
    if len(rows) > max_rows:
        lines.append(f"...and {len(rows) - max_rows} more.")
    return warning + "\n".join(lines)


async def _build_user_notify_debug(
    hass: HomeAssistant,
    entry: ConfigEntry,
    entry_data: dict[str, Any],
    user_id: str,
) -> dict[str, Any]:
    """Per-person notification debug data for the Users tab's own Notification debug accordion - a scoped, structured sibling of _build_upcoming_summary above"""
    options = entry.options
    calendars = options.get(CONF_CALENDARS, [])
    _settings, profiles = await _get_settings_and_profiles(hass, entry_data)
    profile = profiles.get(user_id) or {}
    subscribed = set(profile.get("subscribedCalendars", []))
    reminders_enabled = bool(profile.get("remindersEnabled"))
    notify_targets = list(profile.get("notifyTargets", []))

    settings = _settings if isinstance(_settings, dict) else {}
    raw_people = settings.get("people")
    name_by_entity: dict[str, str] = {}
    if isinstance(raw_people, list):
        for person in raw_people:
            if isinstance(person, dict) and isinstance(person.get("entity"), str) and person["entity"].strip():
                name_by_entity[person["entity"]] = person.get("name") or person["entity"]

    subscribed_calendars = [
        {
            "entity": entity,
            "name": name_by_entity.get(entity, entity),
            "monitored": entity in calendars,
        }
        for entity in sorted(subscribed)
    ]

    reminder_overrides = entry_data.get("reminder_overrides", {}) if entry_data else {}
    notified = entry_data.get("notified", {}) if entry_data else {}

    now = dt_util.utcnow()
    query_start = now - timedelta(minutes=POLL_QUERY_GRACE_MINUTES)
    window_end = now + timedelta(hours=DEFAULT_LOOKAHEAD_HOURS)
    pending: list[dict[str, Any]] = []

    for calendar_entity in calendars:
        if calendar_entity not in subscribed:
            continue
        try:
            response = await hass.services.async_call(
                "calendar",
                "get_events",
                {
                    "entity_id": calendar_entity,
                    "start_date_time": query_start.isoformat(),
                    "end_date_time": window_end.isoformat(),
                },
                blocking=True,
                return_response=True,
            )
        except Exception:  # noqa: BLE001 - one bad calendar must not blank the whole debug view
            continue
        events = ((response or {}).get(calendar_entity) or {}).get("events", [])
        for event in events:
            start_raw = event.get("start")
            if not start_raw or "T" not in str(start_raw):
                continue
            event_start = dt_util.parse_datetime(str(start_raw))
            if event_start is None:
                continue
            if event_start.tzinfo is None:
                event_start = dt_util.as_utc(event_start)
            summary = event.get("summary") or "(untitled)"
            description = event.get("description") or ""
            if _is_reminder_type_event(description):
                # standalone reminders are a separate household-wide source, handled below via remindersEnabled rather than per-calendar subscription
                continue
            override_key = _event_override_key(calendar_entity, int(event_start.timestamp()), summary)
            lead_minutes_list = (
                reminder_overrides[override_key] if override_key in reminder_overrides else _parse_reminder_minutes(description)
            )
            if not lead_minutes_list:
                continue
            if now >= event_start:
                continue
            local_start = dt_util.as_local(event_start)
            for lead_minutes in lead_minutes_list:
                reminder_time = event_start - timedelta(minutes=lead_minutes)
                key = _dedup_key(calendar_entity, event, lead_minutes)
                status = "sent" if key in notified else "pending"
                pending.append(
                    {
                        "calendar": name_by_entity.get(calendar_entity, calendar_entity),
                        "summary": summary,
                        "when": local_start.strftime("%a %b %-d, %-I:%M %p"),
                        "fireAt": reminder_time.isoformat(),
                        "leadMinutes": lead_minutes,
                        "status": status,
                    }
                )

    if reminders_enabled:
        reminders_entity = options.get(CONF_REMINDERS_ENTITY)
        if reminders_entity:
            try:
                reminder_response = await hass.services.async_call(
                    "todo",
                    "get_items",
                    {"entity_id": reminders_entity, "status": ["needs_action"]},
                    blocking=True,
                    return_response=True,
                )
                reminder_items = ((reminder_response or {}).get(reminders_entity) or {}).get("items", [])
            except Exception:  # noqa: BLE001 - the to-do list may not exist (yet)
                reminder_items = []
            for item in reminder_items:
                uid = item.get("uid")
                due_raw = item.get("due")
                summary = item.get("summary") or "(untitled)"
                if not uid or not due_raw:
                    continue
                due_dt = dt_util.parse_datetime(str(due_raw))
                if due_dt is None:
                    continue
                if due_dt.tzinfo is None:
                    due_dt = dt_util.as_utc(due_dt)
                key = f"{reminders_entity}|{uid}|{int(due_dt.timestamp())}"
                status = "sent" if key in notified else "pending"
                local_time = dt_util.as_local(due_dt)
                pending.append(
                    {
                        "calendar": "Reminders",
                        "summary": summary,
                        "when": local_time.strftime("%a %b %-d, %-I:%M %p"),
                        "fireAt": due_dt.isoformat(),
                        "leadMinutes": 0,
                        "status": status,
                    }
                )

    pending.sort(key=lambda r: r["fireAt"])

    return {
        "subscribedCalendars": subscribed_calendars,
        "notifyTargets": notify_targets,
        "remindersEnabled": reminders_enabled,
        "pending": pending[:50],
        "pendingTotal": len(pending),
    }


@websocket_api.websocket_command(
    {
        vol.Required("type"): "family_hub/get_notify_debug",
        vol.Required("user_id"): str,
    }
)
@websocket_api.async_response
async def _ws_get_notify_debug(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict) -> None:
    """Backs the Users tab's own per-person Notification debug accordion - admin-only (real hass.user.is_admin"""
    if not (connection.user and getattr(connection.user, "is_admin", False)):
        connection.send_error(msg["id"], "forbidden", "Only a Home Assistant admin account can view notification debug info.")
        return
    entry_data = _get_family_hub_entry_data(hass)
    if entry_data is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    entry = _get_family_hub_entry(hass)
    if entry is None:
        connection.send_error(msg["id"], "not_found", "Family Hub is not set up")
        return
    debug = await _build_user_notify_debug(hass, entry, entry_data, msg["user_id"])
    connection.send_result(msg["id"], debug)


# -------------------------------------------------------------------------- Chores + Routines: sensor-driven triggers + native services


def _sensor_trigger_matches(trigger: Optional[dict], entity_id: str, old_state: Optional[str], new_state: Optional[str]) -> bool:
    """Shared by chores (auto_create_trigger/auto_complete_trigger) and, as
    of v1.132.41+, routine items (auto_complete_trigger) - same
    {"entity_id": ..., "from_state": ..., "to_state": ...} matcher shape
    either way. from_state/to_state of None/""/"*" means "don't care" (e.g.
    a trigger that only cares the dryer is now "off", regardless of what it
    was before). Named generically (was _chore_trigger_matches) once
    routines started using it too - no behavior change, just a name that no
    longer implies chore-only."""
    if not isinstance(trigger, dict):
        return False
    if trigger.get("entity_id") != entity_id:
        return False
    from_state = trigger.get("from_state")
    to_state = trigger.get("to_state")
    if from_state not in (None, "", "*") and old_state != from_state:
        return False
    if to_state not in (None, "", "*") and new_state != to_state:
        return False
    return True


async def _async_handle_chore_sensor_trigger(
    hass: HomeAssistant, entry_data: dict[str, Any], entity_id: str, old_state: Optional[str], new_state: Optional[str]
) -> None:
    """The actual matching/reset/complete logic behind "Dryer finished
    creates chore" / "Dishwasher opened marks complete" - given plain
    entity_id/old_state/new_state strings so it's directly unit-testable
    without needing real HA State/Event objects. See
    _async_setup_chore_sensor_listener for the thin real-event-bus wiring
    that calls this.

    Deliberately scans every chore rather than maintaining a dynamic
    per-entity subscription list: chores (and therefore which entity_ids
    matter) can be created/edited/deleted at any time from three different
    cards plus the websocket API and native services, and re-subscribing
    homeassistant.helpers.event.async_track_state_change_event on every
    single one of those changes would be a lot of bookkeeping for what is,
    in practice, a handful of chores with sensor triggers configured at
    all - a plain dict scan on every state_changed event is cheap enough
    not to matter, and it means a chore's trigger fields take effect the
    moment they're saved with no separate "apply" step.
    """
    await chores_ws_api.async_update_chore_schedule(hass, entry_data)
    chores = entry_data["chores"]
    changed = False
    rewards_changed = False
    for chore_id in list(chores.keys()):
        chore = chores.get(chore_id)
        if chore is None:
            continue
        if _sensor_trigger_matches(chore.get("auto_create_trigger"), entity_id, old_state, new_state):
            try:
                if chore_engine.reset_recurring_chore(chores, hass, chore_id) is not None:
                    changed = True
            except chore_engine.ChoreError as err:
                _LOGGER.debug("Family Hub: auto_create_trigger fired for chore %s but couldn't reset it: %s", chore_id, err)
        chore = chores.get(chore_id)
        if chore is None:
            continue
        if chore["status"] == CHORE_STATUS_OPEN and _sensor_trigger_matches(
            chore.get("auto_complete_trigger"), entity_id, old_state, new_state
        ):
            try:
                chore_engine.complete_chore(
                    chores, entry_data["rewards"], hass, chore_id, chore.get("assigned_to"),
                    permissions=entry_data.get("permissions"),
                )
                changed = True
                rewards_changed = True
            except chore_engine.ChoreError as err:
                _LOGGER.debug("Family Hub: auto_complete_trigger fired for chore %s but couldn't complete it: %s", chore_id, err)
    if changed:
        await entry_data["chores_store"].async_save(chores)
        await chores_store.backup_chores(hass, chores)
        if rewards_changed:
            await entry_data["rewards_store"].async_save(entry_data["rewards"])
            await chores_store.backup_rewards(hass, entry_data["rewards"])
        from .todo import async_sync_person_chore_lists

        await async_sync_person_chore_lists(hass, entry_data)


async def _async_handle_routine_sensor_trigger(
    hass: HomeAssistant, entry_data: dict[str, Any], entity_id: str, old_state: Optional[str], new_state: Optional[str]
) -> None:
    """The routine-item mirror of _async_handle_chore_sensor_trigger just above (v1.132.41+, )."""
    routines = entry_data["routines"]
    items = routines.get("items", {})
    changed = False
    rewards_changed = False
    for item_id in list(items.keys()):
        item = items.get(item_id)
        if item is None or item.get("done"):
            continue
        if not _sensor_trigger_matches(item.get("auto_complete_trigger"), entity_id, old_state, new_state):
            continue
        try:
            toggled = routine_engine.toggle_item(routines, entry_data["rewards"], item_id, True, actor=None)
        except routine_engine.RoutineError as err:
            _LOGGER.debug("Family Hub: auto_complete_trigger fired for routine item %s but couldn't complete it: %s", item_id, err)
            continue
        changed = True
        if toggled.get("stars_disbursed_today"):
            rewards_changed = True
        chores_ws_api._fire_routine_event(hass, event="item_toggled", item=toggled, actor=None, done=True)
        if routine_engine.is_routine_complete(routines, toggled["user_id"], toggled["category"]):
            chores_ws_api._fire_routine_event(
                hass, event="routine_completed", user_id=toggled["user_id"], category=toggled["category"], actor=None
            )
    if changed:
        await entry_data["routines_store"].async_save(routines)
        await chores_store.backup_routines(hass, routines)
        if rewards_changed:
            await entry_data["rewards_store"].async_save(entry_data["rewards"])


def _async_setup_chore_sensor_listener(hass: HomeAssistant, entry_data: dict[str, Any]):
    """A single hass.bus listener for every state_changed event, filtering internally"""

    async def _handler(event) -> None:
        entity_id = event.data.get("entity_id") if hasattr(event, "data") else None
        if not entity_id:
            return
        old_state = event.data.get("old_state")
        new_state = event.data.get("new_state")
        old_state_str = getattr(old_state, "state", None)
        new_state_str = getattr(new_state, "state", None)
        await _async_handle_chore_sensor_trigger(hass, entry_data, entity_id, old_state_str, new_state_str)
        await _async_handle_routine_sensor_trigger(hass, entry_data, entity_id, old_state_str, new_state_str)

    return hass.bus.async_listen("state_changed", _handler)


async def _notify_chore_approved_native(hass: HomeAssistant, entry_data: dict[str, Any], chore: dict[str, Any]) -> None:
    """mirrors chores_websocket_api.py's own _notify_chore_approved - an instant push to the chore's own assignee, gated by their profile's notifyChoreApproved flag"""
    assignee = chore.get("assigned_to") if chore else None
    if not assignee:
        return
    settings_store = entry_data.get("settings_store")
    settings = await settings_store.async_load() or {} if settings_store else {}
    profile = (settings.get(SETTINGS_KEY_USER_PROFILES) or {}).get(assignee) or {}
    if not profile.get("notifyChoreApproved"):
        return
    notify_targets = profile.get("notifyTargets") or []
    if not notify_targets:
        return
    entry = _get_family_hub_entry(hass)
    data = _notification_click_data(entry) if entry else {}
    stars = int(chore.get("star_value") or 0)
    stars_note = f" (+{stars} star{'s' if stars != 1 else ''})" if stars else ""
    message = f"\"{chore.get('title')}\" was approved{stars_note}!"
    for target in notify_targets:
        split_target = _split_notify_target(target)
        if not split_target:
            continue
        notify_domain, notify_service = split_target
        try:
            await hass.services.async_call(
                notify_domain, notify_service,
                {"title": "Family Hub chore approved", "message": message, "data": data},
                blocking=True,
            )
        except Exception as err:  # noqa: BLE001 - a failed notify must never break approval itself
            _LOGGER.warning("Family Hub: failed to send chore-approved notification via %s: %s", target, err)


async def _notify_chore_rejected_native(hass: HomeAssistant, entry_data: dict[str, Any], chore: dict[str, Any]) -> None:
    """the reject-side twin of _notify_chore_approved_native right
    above - same "gated by the assignee's own profile flag, duplicated
    rather than imported to avoid a circular import" shape, mirroring
    chores_websocket_api.py's own _notify_chore_rejected. Includes the
    verifier's optional reject_reason note in the message when one was
    given (see const.py's CHORE_KEY_REJECT_REASON docstring)."""
    assignee = chore.get("assigned_to") if chore else None
    if not assignee:
        return
    settings_store = entry_data.get("settings_store")
    settings = await settings_store.async_load() or {} if settings_store else {}
    profile = (settings.get(SETTINGS_KEY_USER_PROFILES) or {}).get(assignee) or {}
    if not profile.get("notifyChoreRejected"):
        return
    notify_targets = profile.get("notifyTargets") or []
    if not notify_targets:
        return
    entry = _get_family_hub_entry(hass)
    data = _notification_click_data(entry) if entry else {}
    reason = (chore.get("reject_reason") or "").strip()
    reason_note = f" - {reason}" if reason else ""
    message = f"\"{chore.get('title')}\" was sent back, not approved{reason_note}."
    for target in notify_targets:
        split_target = _split_notify_target(target)
        if not split_target:
            continue
        notify_domain, notify_service = split_target
        try:
            await hass.services.async_call(
                notify_domain, notify_service,
                {"title": "Family Hub chore sent back", "message": message, "data": data},
                blocking=True,
            )
        except Exception as err:  # noqa: BLE001 - a failed notify must never break rejection itself
            _LOGGER.warning("Family Hub: failed to send chore-rejected notification via %s: %s", target, err)


async def _async_register_chore_services(hass: HomeAssistant) -> None:
    """Native family_hub.* services (see services.yaml) - the same four actions the websocket API exposes to the cards"""
    if hass.services.has_service(DOMAIN, SERVICE_CREATE_CHORE):
        return

    async def _handle_create_chore(call: ServiceCall) -> None:
        entry_data = _get_family_hub_entry_data(hass)
        if entry_data is None:
            _LOGGER.warning("Family Hub: %s called but Family Hub isn't set up", SERVICE_CREATE_CHORE)
            return
        # A native service call isn't permission-gated (see this function's own docstring), but Family Hub membership isn't a permission
        settings, _profiles = await _get_settings_and_profiles(hass, entry_data)
        member_ids = _get_member_user_ids(settings)
        try:
            chore_engine.create_chore(
                entry_data["chores"], hass, dict(call.data),
                lambda uid: uid in member_ids,
            )
        except chore_engine.ChoreError as err:
            _LOGGER.warning("Family Hub: %s failed: %s", SERVICE_CREATE_CHORE, err)
            return
        await entry_data["chores_store"].async_save(entry_data["chores"])
        await chores_store.backup_chores(hass, entry_data["chores"])

    async def _handle_complete_chore(call: ServiceCall) -> None:
        entry_data = _get_family_hub_entry_data(hass)
        if entry_data is None:
            _LOGGER.warning("Family Hub: %s called but Family Hub isn't set up", SERVICE_COMPLETE_CHORE)
            return
        await chores_ws_api.async_update_chore_schedule(hass, entry_data)
        chore = entry_data["chores"].get(call.data.get("chore_id"))
        try:
            chore_engine.complete_chore(
                entry_data["chores"], entry_data["rewards"], hass, call.data["chore_id"],
                chore.get("assigned_to") if chore else None,
                permissions=entry_data.get("permissions"),
            )
        except chore_engine.ChoreError as err:
            _LOGGER.warning("Family Hub: %s failed: %s", SERVICE_COMPLETE_CHORE, err)
            return
        await entry_data["chores_store"].async_save(entry_data["chores"])
        await chores_store.backup_chores(hass, entry_data["chores"])
        # Also persist any penalty applied by a late completion pending approval.
        await entry_data["rewards_store"].async_save(entry_data["rewards"])
        await chores_store.backup_rewards(hass, entry_data["rewards"])

    async def _handle_approve_chore(call: ServiceCall) -> None:
        entry_data = _get_family_hub_entry_data(hass)
        if entry_data is None:
            _LOGGER.warning("Family Hub: %s called but Family Hub isn't set up", SERVICE_APPROVE_CHORE)
            return
        await chores_ws_api.async_update_chore_schedule(hass, entry_data)
        try:
            chore = chore_engine.approve_chore(entry_data["chores"], entry_data["rewards"], hass, call.data["chore_id"], None)
        except chore_engine.ChoreError as err:
            _LOGGER.warning("Family Hub: %s failed: %s", SERVICE_APPROVE_CHORE, err)
            return
        await entry_data["chores_store"].async_save(entry_data["chores"])
        await chores_store.backup_chores(hass, entry_data["chores"])
        await entry_data["rewards_store"].async_save(entry_data["rewards"])
        await chores_store.backup_rewards(hass, entry_data["rewards"])
        # same notifyChoreApproved push chores_websocket_api.py's own ws_approve_chore sends - a native-service-triggered approval (an automation
        await _notify_chore_approved_native(hass, entry_data, chore)

    async def _handle_reject_chore(call: ServiceCall) -> None:
        entry_data = _get_family_hub_entry_data(hass)
        if entry_data is None:
            _LOGGER.warning("Family Hub: %s called but Family Hub isn't set up", SERVICE_REJECT_CHORE)
            return
        await chores_ws_api.async_update_chore_schedule(hass, entry_data)
        try:
            chore = chore_engine.reject_chore(
                entry_data["chores"], hass, call.data["chore_id"], None, call.data.get("reason")
            )
        except chore_engine.ChoreError as err:
            _LOGGER.warning("Family Hub: %s failed: %s", SERVICE_REJECT_CHORE, err)
            return
        await entry_data["chores_store"].async_save(entry_data["chores"])
        await chores_store.backup_chores(hass, entry_data["chores"])
        # same notifyChoreRejected push chores_websocket_api.py's own ws_reject_chore sends - a native-service-triggered rejection (an automation
        await _notify_chore_rejected_native(hass, entry_data, chore)

    async def _handle_nudge_user(call: ServiceCall) -> None:
        entry_data = _get_family_hub_entry_data(hass)
        if entry_data is None:
            _LOGGER.warning("Family Hub: %s called but Family Hub isn't set up", SERVICE_NUDGE_USER)
            return
        chore = entry_data["chores"].get(call.data.get("chore_id"))
        if chore is None:
            _LOGGER.warning("Family Hub: %s called for unknown chore %r", SERVICE_NUDGE_USER, call.data.get("chore_id"))
            return
        settings = await entry_data["settings_store"].async_load() or {}
        profile = (settings.get(SETTINGS_KEY_USER_PROFILES) or {}).get(chore.get("assigned_to")) or {}
        await chore_engine.send_nudge(
            hass, chore, actor=None, notify_targets=profile.get("notifyTargets") or [], split_notify_target=_split_notify_target
        )

    hass.services.async_register(DOMAIN, SERVICE_CREATE_CHORE, _handle_create_chore)
    hass.services.async_register(DOMAIN, SERVICE_COMPLETE_CHORE, _handle_complete_chore)
    hass.services.async_register(DOMAIN, SERVICE_APPROVE_CHORE, _handle_approve_chore)
    hass.services.async_register(DOMAIN, SERVICE_REJECT_CHORE, _handle_reject_chore)
    hass.services.async_register(DOMAIN, SERVICE_NUDGE_USER, _handle_nudge_user)

    # v1.168.74: timers from automations, scripts and voice.
    async def _resolve_user(value: Any) -> str:
        """A user id, or a person's name (case-insensitive) - "" if none."""
        text = str(value or "").strip()
        if not text:
            return ""
        try:
            users = await people_mod.async_get_users(hass)
        except Exception:  # noqa: BLE001
            users = []
        for u in users:
            if u.id == text:
                return u.id
        for u in users:
            if (u.name or "").strip().lower() == text.lower():
                return u.id
        _LOGGER.warning("Family Hub: no Home Assistant user called %r - starting the timer unassigned", text)
        return ""

    async def _handle_start_timer(call: ServiceCall) -> None:
        entry_data = _get_family_hub_entry_data(hass)
        if entry_data is None:
            _LOGGER.warning("Family Hub: %s called but Family Hub isn't set up", SERVICE_START_TIMER)
            return
        minutes = float(call.data.get("minutes") or 0) + float(call.data.get("seconds") or 0) / 60 + float(call.data.get("hours") or 0) * 60
        speakers = call.data.get("speakers") or []
        if isinstance(speakers, str):
            speakers = [speakers]
        try:
            await chores_ws_api.async_start_standalone_timer(
                hass, entry_data,
                minutes=minutes,
                label=call.data.get("label"),
                user_id=await _resolve_user(call.data.get("user")),
                actor_id=getattr(call.context, "user_id", None),
                alarm_audience=call.data.get("alarm_audience"),
                alarm_device_ids=[str(x) for x in speakers],
                source="automation",
            )
        except timer_engine.TimerError as err:
            _LOGGER.warning("Family Hub: %s failed: %s", SERVICE_START_TIMER, err)

    async def _handle_cancel_timer(call: ServiceCall) -> None:
        entry_data = _get_family_hub_entry_data(hass)
        if entry_data is None:
            return
        user_id = await _resolve_user(call.data.get("user")) if call.data.get("user") else None
        await chores_ws_api.async_cancel_timer_by_service(
            hass, entry_data, uid=call.data.get("uid"), user_id=user_id, title=call.data.get("label"),
        )

    async def _handle_stop_timer_alarm(call: ServiceCall) -> None:
        entry_data = _get_family_hub_entry_data(hass)
        if entry_data is None:
            return
        uid = call.data.get("uid")
        uids = [uid] if uid else list(chores_ws_api._active_alarms(entry_data))
        for one in uids:
            await chores_ws_api.async_stop_alarm(
                hass, entry_data, one, by_user_id=getattr(call.context, "user_id", None), via="automation",
            )

    hass.services.async_register(DOMAIN, SERVICE_START_TIMER, _handle_start_timer)
    hass.services.async_register(DOMAIN, SERVICE_CANCEL_TIMER, _handle_cancel_timer)
    hass.services.async_register(DOMAIN, SERVICE_STOP_TIMER_ALARM, _handle_stop_timer_alarm)


# -------------------------------------------------------------------------- Dashboard resource auto-registration


def _precompress_card_files(card_dir: str) -> int:
    """Speed (2026.11.1): keep a gzip copy next to every card file.

    Home Assistant's web server (aiohttp) sends ``x.js.gz`` instead of ``x.js`` to any browser that accepts gzip, so a
    dashboard downloads about 0.8 MB instead of 3.1 MB of Family Hub cards. A copy is remade whenever its card file's
    contents change (tracked by hash in ``.fh-gzip.json``, not by file times - an update unzipped over the old files can
    leave the cards *older* than their copies), and a copy that can't be remade is removed so a stale one is never sent.
    Returns how many copies were (re)made. Runs in the executor.
    """
    import gzip  # noqa: PLC0415

    manifest_path = os.path.join(card_dir, ".fh-gzip.json")
    try:
        with open(manifest_path, encoding="utf-8") as f:
            manifest = json.load(f)
        if not isinstance(manifest, dict):
            manifest = {}
    except (OSError, ValueError):
        manifest = {}
    made = 0
    try:
        names = sorted(n for n in os.listdir(card_dir) if n.endswith(".js"))
    except OSError:
        return 0
    for name in names:
        src = os.path.join(card_dir, name)
        dst = src + ".gz"
        try:
            with open(src, "rb") as f:
                data = f.read()
            digest = hashlib.sha256(data).hexdigest()[:16]
            if manifest.get(name) == digest and os.path.isfile(dst):
                continue
            tmp = dst + ".tmp"
            with open(tmp, "wb") as f:
                f.write(gzip.compress(data, compresslevel=9, mtime=0))
            os.replace(tmp, dst)
            manifest[name] = digest
            made += 1
        except OSError as err:
            manifest.pop(name, None)
            with contextlib.suppress(OSError):
                os.remove(dst)
            _LOGGER.debug("Family Hub: couldn't make a gzip copy of %s: %s", name, err)
    for gz_name in [n for n in os.listdir(card_dir) if n.endswith(".js.gz")]:
        if gz_name[:-3] not in names:
            with contextlib.suppress(OSError):
                os.remove(os.path.join(card_dir, gz_name))
    with contextlib.suppress(OSError):
        with open(manifest_path, "w", encoding="utf-8") as f:
            json.dump(manifest, f)
    return made


def _file_content_hash(path: str) -> str:
    """Short, stable hash of a file's bytes - used to cache-bust the card URL."""
    try:
        with open(path, "rb") as f:
            return hashlib.sha256(f.read()).hexdigest()[:10]
    except OSError:
        return "0"


def _load_card_everywhere(hass: HomeAssistant, versioned_url: str, why: str) -> None:
    """Fallback when the card can't be added as a dashboard resource (GitHub #22): load it on every
    frontend page instead, so it still shows in the card picker. Same URL as the resource would use,
    so a browser that also has it as a resource loads it only once."""
    try:
        from homeassistant.components.frontend import add_extra_js_url  # noqa: PLC0415

        add_extra_js_url(hass, versioned_url)
        _LOGGER.info("Family Hub: %s - loading %s on every page instead", why, versioned_url.split("?", 1)[0])
    except Exception as err:  # noqa: BLE001
        _LOGGER.warning(
            "Family Hub: couldn't make %s available to dashboards (%s; %s). Add it by hand under "
            "Settings > Dashboards > (three dots) > Resources as a JavaScript module.",
            versioned_url.split("?", 1)[0], why, err,
        )


def _register_dashboard_resource(hass: HomeAssistant, versioned_url: str) -> None:
    """Best-effort: ensure the card is registered as a dashboard resource (or, when that can't be done, loaded on every page)."""
    base_path = versioned_url.split("?", 1)[0]
    try:
        lovelace_data = hass.data.get("lovelace")
        if lovelace_data is None:
            _load_card_everywhere(hass, versioned_url, "dashboards aren't loaded")
            return
        resource_collection = getattr(lovelace_data, "resources", None)
        if resource_collection is None:
            _load_card_everywhere(hass, versioned_url, "no dashboard resources")
            return
        if not hasattr(resource_collection, "async_create_item") or not hasattr(
            resource_collection, "store"
        ):
            # YAML-mode resources (lovelace: resource_mode: yaml) can't be added to from here
            _load_card_everywhere(hass, versioned_url, "dashboard resources are set in YAML")
            return

        async def _ensure() -> None:
            try:
                if not getattr(resource_collection, "loaded", True):
                    await resource_collection.async_load()
                    resource_collection.loaded = True
                existing = resource_collection.async_items()
                match = next(
                    (item for item in existing if (item.get("url") or "").split("?", 1)[0] == base_path),
                    None,
                )
                if match is None:
                    await resource_collection.async_create_item(
                        {"res_type": "module", "url": versioned_url}
                    )
                    _LOGGER.info("Family Hub: registered %s as a dashboard resource", versioned_url)
                    return
                if (match.get("url") or "") == versioned_url:
                    return
                if hasattr(resource_collection, "async_update_item"):
                    await resource_collection.async_update_item(match["id"], {"url": versioned_url})
                    _LOGGER.info(
                        "Family Hub: card changed, updated dashboard resource to %s", versioned_url
                    )
                else:
                    _LOGGER.debug(
                        "Family Hub: card changed but this HA version's resource collection has no "
                        "update method - update the resource URL by hand in Settings > Dashboards > "
                        "Resources to %s",
                        versioned_url,
                    )
            except Exception as err:  # noqa: BLE001
                _LOGGER.debug(
                    "Family Hub: could not auto-register/update dashboard resource: %s", err
                )
                _load_card_everywhere(hass, versioned_url, f"couldn't add the dashboard resource ({err})")

        hass.async_create_task(_ensure())
    except Exception as err:  # noqa: BLE001
        _LOGGER.debug("Family Hub: dashboard resource auto-registration skipped: %s", err)
        _load_card_everywhere(hass, versioned_url, "dashboard resource registration failed")


# -------------------------------------------------------------------------- v1.168.66: retire the My Chores card

MY_CHORES_CARD_TYPE = "custom:family-hub-my-chores-card"
CHORES_CARD_TYPE = "custom:family-hub-chores-card"


def _my_chores_to_chores_config(card: dict) -> dict:
    """Return the Chores card config that replaces one My Chores card."""
    out = {key: value for key, value in card.items() if key != "type"}
    out = {"type": CHORES_CARD_TYPE, **out}
    out["title"] = card.get("title") or "My Chores"
    out["people"] = ["me", "chore_bin"]
    out["show_waiting_to_recur"] = False
    return out


def _replace_my_chores_cards(node: Any) -> tuple[Any, int]:
    """Walk any dashboard config (views, sections, stacks, conditional
    cards, pop-ups...) and swap every My Chores card. Returns the new node
    and how many cards were replaced."""
    if isinstance(node, dict):
        if node.get("type") == MY_CHORES_CARD_TYPE:
            return _my_chores_to_chores_config(node), 1
        total = 0
        out: dict = {}
        for key, value in node.items():
            new_value, count = _replace_my_chores_cards(value)
            out[key] = new_value
            total += count
        return out, total
    if isinstance(node, list):
        total = 0
        items = []
        for value in node:
            new_value, count = _replace_my_chores_cards(value)
            items.append(new_value)
            total += count
        return items, total
    return node, 0


async def _migrate_my_chores_cards(hass: HomeAssistant) -> int:
    """Rewrite My Chores cards on every saved dashboard. Best-effort: any
    unexpected Home Assistant internals just skip that dashboard."""
    lovelace_data = hass.data.get("lovelace")
    dashboards = getattr(lovelace_data, "dashboards", None)
    if dashboards is None and isinstance(lovelace_data, dict):
        dashboards = lovelace_data.get("dashboards")
    if not dashboards:
        return 0
    changed: list[str] = []
    replaced_total = 0
    for url_path, dashboard in list(dashboards.items()):
        try:
            if getattr(dashboard, "mode", None) != "storage":
                continue
            config = await dashboard.async_load(False)
            if not isinstance(config, dict) or "strategy" in config:
                continue
            new_config, count = _replace_my_chores_cards(config)
            if not count:
                continue
            await dashboard.async_save(new_config)
            replaced_total += count
            changed.append(str(url_path or "lovelace"))
            _LOGGER.info(
                "Family Hub: switched %s My Chores card(s) on dashboard %s to the Chores card (Just me)",
                count,
                url_path or "lovelace",
            )
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Family Hub: My Chores migration skipped dashboard %s: %s", url_path, err)
    if replaced_total:
        try:
            await hass.services.async_call(
                "persistent_notification",
                "create",
                {
                    "notification_id": "family_hub_my_chores_retired",
                    "title": "Family Hub: My Chores is now part of Chores",
                    "message": (
                        f"{replaced_total} My Chores card(s) on your dashboards ({', '.join(changed)}) "
                        "were switched to the Chores card set to \"Just me\" plus the Chore Bin - "
                        "they show the same chores as before. Edit the card to change who it shows."
                    ),
                },
                blocking=False,
            )
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Family Hub: could not post the My Chores notice: %s", err)
    return replaced_total


def _schedule_my_chores_migration(hass: HomeAssistant) -> None:
    """Run the My Chores migration once Home Assistant has finished starting
    (dashboards are loaded by then), or right away on a reload."""
    async def _run(_hass: HomeAssistant | None = None) -> None:
        try:
            await _migrate_my_chores_cards(hass)
        except Exception as err:  # noqa: BLE001
            _LOGGER.debug("Family Hub: My Chores migration failed: %s", err)

    try:
        from homeassistant.helpers.start import async_at_started

        async_at_started(hass, _run)
    except Exception as err:  # noqa: BLE001
        _LOGGER.debug("Family Hub: could not schedule the My Chores migration: %s", err)


# -------------------------------------------------------------------------- Integration setup / teardown


async def async_setup(hass: HomeAssistant, config: dict) -> bool:
    """Register the theme storage and websocket commands (once, at startup)."""
    hass.data.setdefault(DOMAIN, {})
    hass.data[DOMAIN]["theme_store"] = Store(hass, THEME_STORAGE_VERSION, THEME_STORAGE_KEY)
    hass.data[DOMAIN].setdefault("entries", {})

    websocket_api.async_register_command(hass, _ws_list_themes)
    websocket_api.async_register_command(hass, _ws_get_presence)
    websocket_api.async_register_command(hass, _ws_set_day_off)
    websocket_api.async_register_command(hass, _ws_set_family_breaks)
    websocket_api.async_register_command(hass, _ws_get_days_off)
    websocket_api.async_register_command(hass, _ws_save_themes)
    websocket_api.async_register_command(hass, _ws_get_notify_config)
    websocket_api.async_register_command(hass, _ws_set_notify_overrides)
    websocket_api.async_register_command(hass, _ws_get_reminder_overrides)
    websocket_api.async_register_command(hass, _ws_get_notify_debug)
    websocket_api.async_register_command(hass, _ws_set_reminder_override)
    websocket_api.async_register_command(hass, _ws_get_event_people_overrides)
    websocket_api.async_register_command(hass, _ws_set_event_people_override)
    websocket_api.async_register_command(hass, _ws_get_event_categories)
    websocket_api.async_register_command(hass, _ws_set_event_category)
    websocket_api.async_register_command(hass, _ws_list_todo_candidates)
    websocket_api.async_register_command(hass, _ws_get_event_checklists)
    websocket_api.async_register_command(hass, _ws_set_event_checklist)
    websocket_api.async_register_command(hass, _ws_set_reminders_entity)
    websocket_api.async_register_command(hass, _ws_get_holiday_themes)
    websocket_api.async_register_command(hass, _ws_set_notification_click_path)
    websocket_api.async_register_command(hass, _ws_get_grocy_recipes)
    websocket_api.async_register_command(hass, _ws_get_grocy_recipe_detail)
    websocket_api.async_register_command(hass, _ws_get_grocy_recipe_details)
    websocket_api.async_register_command(hass, _ws_get_grocy_recipe_ingredient_index)
    websocket_api.async_register_command(hass, _ws_delete_grocy_recipe)
    websocket_api.async_register_command(hass, _ws_get_grocery_list_status)
    websocket_api.async_register_command(hass, _ws_push_grocery_list)
    websocket_api.async_register_command(hass, _ws_consume_grocy_recipe)
    websocket_api.async_register_command(hass, _ws_get_grocy_shopping_list)
    websocket_api.async_register_command(hass, _ws_add_grocy_shopping_list_item)
    websocket_api.async_register_command(hass, _ws_remove_grocy_shopping_list_item)
    websocket_api.async_register_command(hass, _ws_toggle_grocy_shopping_list_item)
    websocket_api.async_register_command(hass, _ws_update_grocy_shopping_list_item)
    websocket_api.async_register_command(hass, _ws_get_grocy_locations)
    websocket_api.async_register_command(hass, _ws_put_away_grocy_shopping_list_item)
    websocket_api.async_register_command(hass, _ws_match_grocy_product)
    websocket_api.async_register_command(hass, _ws_get_grocy_expiring_soon)
    websocket_api.async_register_command(hass, _ws_set_grocy_expiring_enabled)
    websocket_api.async_register_command(hass, _ws_get_grocy_low_stock)
    websocket_api.async_register_command(hass, _ws_set_grocy_low_stock_enabled)
    websocket_api.async_register_command(hass, _ws_add_missing_grocy_products_to_shopping_list)
    websocket_api.async_register_command(hass, _ws_get_grocy_shopping_lists)
    websocket_api.async_register_command(hass, _ws_create_grocy_shopping_list)
    websocket_api.async_register_command(hass, _ws_move_grocy_shopping_list_item)
    websocket_api.async_register_command(hass, _ws_create_grocy_location)
    websocket_api.async_register_command(hass, _ws_create_grocy_quantity_unit)
    websocket_api.async_register_command(hass, _ws_parse_recipe_url)
    websocket_api.async_register_command(hass, _ws_parse_recipe_text)
    websocket_api.async_register_command(hass, _ws_match_recipe_ingredients)
    websocket_api.async_register_command(hass, _ws_create_grocy_product)
    websocket_api.async_register_command(hass, _ws_get_grocy_categories)
    websocket_api.async_register_command(hass, _ws_create_grocy_category)
    websocket_api.async_register_command(hass, _ws_get_grocy_product_details)
    websocket_api.async_register_command(hass, _ws_update_grocy_product)
    websocket_api.async_register_command(hass, _ws_delete_grocy_product)
    websocket_api.async_register_command(hass, _ws_get_pantry_stock)
    websocket_api.async_register_command(hass, _ws_get_grocy_stock_entries)
    websocket_api.async_register_command(hass, _ws_get_pantry_picker_data)
    websocket_api.async_register_command(hass, _ws_pantry_add_stock)
    websocket_api.async_register_command(hass, _ws_pantry_consume_stock)
    websocket_api.async_register_command(hass, _ws_update_grocy_stock_entry)
    websocket_api.async_register_command(hass, _ws_pantry_extras_list)
    websocket_api.async_register_command(hass, _ws_pantry_extras_create)
    websocket_api.async_register_command(hass, _ws_pantry_extras_update)
    websocket_api.async_register_command(hass, _ws_pantry_extras_delete)
    websocket_api.async_register_command(hass, _ws_create_grocy_recipe)
    websocket_api.async_register_command(hass, _ws_update_grocy_recipe)
    websocket_api.async_register_command(hass, _ws_set_daily_digest)
    websocket_api.async_register_command(hass, _ws_send_daily_digest_now)
    websocket_api.async_register_command(hass, _ws_get_daily_digest)
    websocket_api.async_register_command(hass, _ws_get_settings)
    websocket_api.async_register_command(hass, _ws_set_settings)
    websocket_api.async_register_command(hass, _ws_get_debug_info)
    websocket_api.async_register_command(hass, _ws_backup_settings_now)
    websocket_api.async_register_command(hass, _ws_get_todo_card_config)
    websocket_api.async_register_command(hass, _ws_set_todo_card_config)
    # on-demand Local To-do list creation - see its own docstring.
    websocket_api.async_register_command(hass, _ws_create_todo_list)
    # Wish Lists - see _ws_get_wishlist_config's own docstring.
    websocket_api.async_register_command(hass, _ws_get_wishlist_config)
    websocket_api.async_register_command(hass, _ws_set_wishlist_flag)
    # 2026.11.1: linked GoWish / Amazon wish lists - see wishlist_links.py
    wishlist_links.register(hass)
    # 2026.11.1: Family Hub Companion - a child's bedside screen (see companion.py)
    companion.register(hass)
    # 2026.11.3: medicines (see medications.py)
    medications.register(hass)
    # 2026.11.3: screen time through Google Family Link / Microsoft Family Safety (see screen_time.py)
    screen_time.register(hass)
    # 2026.11.3.11: daily chores - each person dealt their amount every day (see daily_chores.py)
    daily_chores.register(hass)
    # 2026.11.3.17: saved shopping lists (see saved_lists.py)
    saved_lists.register(hass)
    # 2026.12.1.2: Share my day - private links to a person's day for someone without Home Assistant (see share_day.py)
    share_day.register(hass)
    # menu suggestions / can_edit_menu - see the design note above _encode_dish_description for which of these is genuinely backend-enforced and
    websocket_api.async_register_command(hass, _ws_get_menu_suggestions)
    websocket_api.async_register_command(hass, _ws_add_menu_suggestion)
    websocket_api.async_register_command(hass, _ws_apply_menu_suggestion)
    websocket_api.async_register_command(hass, _ws_remove_menu_suggestion)
    websocket_api.async_register_command(hass, _ws_get_calendar_delete_support)
    websocket_api.async_register_command(hass, _ws_get_calendar_colors)
    websocket_api.async_register_command(hass, _ws_remember_calendar_card_entities)
    websocket_api.async_register_command(hass, _ws_create_calendar_event)
    # Quick Add: the More menu box, the family_hub.quick_add action, and Assist (chat and voice) sentences
    quick_add_ha.register(hass)
    try:
        from homeassistant.helpers.start import async_at_started

        async def _register_quick_add_assist(_hass: HomeAssistant | None = None) -> None:
            if not hass.data[DOMAIN].get("quick_add_assist"):
                hass.data[DOMAIN]["quick_add_assist"] = quick_add_ha.register_assist(hass)

        async_at_started(hass, _register_quick_add_assist)
    except Exception as err:  # noqa: BLE001
        _LOGGER.debug("Family Hub: could not schedule the Quick Add Assist sentences: %s", err)
    websocket_api.async_register_command(hass, _ws_delete_calendar_event)
    websocket_api.async_register_command(hass, _ws_update_calendar_event)
    websocket_api.async_register_command(hass, _ws_move_calendar_event)
    websocket_api.async_register_command(hass, _ws_list_users)
    websocket_api.async_register_command(hass, _ws_people_add_local)
    websocket_api.async_register_command(hass, _ws_people_rename_local)
    websocket_api.async_register_command(hass, _ws_people_remove_local)
    websocket_api.async_register_command(hass, _ws_people_move_to_login)
    websocket_api.async_register_command(hass, _ws_detect_notify_target)
    websocket_api.async_register_command(hass, _ws_get_recipes)
    websocket_api.async_register_command(hass, _ws_set_recipes)
    websocket_api.async_register_command(hass, _ws_get_suggestions)
    websocket_api.async_register_command(hass, _ws_set_suggestions)

    # Chores/Rewards/Permissions - see chores_websocket_api.py's own module docstring for why these 17 commands are registered as a batch from
    chores_ws_api.async_register_all(hass)
    # Device Settings admin dashboard - same batch-registration idiom as chores_ws_api just above, see device_settings_websocket_api.
    device_settings_ws_api.async_register_all(hass)
    # 2026.12.4: Mealie (Beta) - every command answers {"enabled": False} until it's switched on (see mealie.py)
    mealie_ws.async_register_all(hass)

    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Serve the panel + card, register the resource, sync themes, start polling."""
    integration_dir = hass.config.path("custom_components", DOMAIN)
    panel_path = f"{integration_dir}/panel/theme-builder-panel.js"
    card_path = f"{integration_dir}/card/family-week-calendar-card.js"
    theme_selector_path = f"{integration_dir}/panel/theme-selector-card.js"
    today_card_path = f"{integration_dir}/card/family-today-card.js"
    screensaver_card_path = f"{integration_dir}/card/family-screensaver-card.js"
    chores_card_path = f"{integration_dir}/card/family-hub-chores-card.js"
    my_chores_card_path = f"{integration_dir}/card/family-hub-my-chores-card.js"
    rewards_card_path = f"{integration_dir}/card/family-hub-rewards-card.js"
    goals_card_path = f"{integration_dir}/card/family-hub-goals-card.js"
    # the My Pantry card (, shipped v140-v142/1.107.0) was never actually wired into this whole registration block
    pantry_card_path = f"{integration_dir}/card/family-hub-pantry-card.js"
    # the To-Do Lists card (see family-hub-todo-card.js's own module docstring / const.py's TODO_CARD_JS_URL comment).
    todo_card_path = f"{integration_dir}/card/family-hub-todo-card.js"
    # the Active Timers card (see that file's own module docstring / const.py's ACTIVE_TIMERS_CARD_JS_URL comment).
    active_timers_card_path = f"{integration_dir}/card/family-hub-active-timers-card.js"
    # the standalone Recipe Box card (see family-hub-recipe-box-card.js's own module docstring / const.py's RECIPE_BOX_CARD_JS_URL comment).
    recipe_box_card_path = f"{integration_dir}/card/family-hub-recipe-box-card.js"
    meals_card_path = f"{integration_dir}/card/family-hub-meals-card.js"
    # the standalone Right Now card (see family-right-now-card.js's own module docstring / const.py's RIGHT_NOW_CARD_JS_URL comment).
    right_now_card_path = f"{integration_dir}/card/family-right-now-card.js"
    companion_card_path = f"{integration_dir}/card/family-hub-companion-card.js"
    icon_path = f"{integration_dir}/icon.png"

    # 2026.11.1: gzip copies of the cards, so dashboards download a quarter as much (see _precompress_card_files)
    try:
        _made = await hass.async_add_executor_job(_precompress_card_files, f"{integration_dir}/card")
        if _made:
            _LOGGER.debug("Family Hub: made %s compressed card file(s)", _made)
    except Exception as err:  # noqa: BLE001 - the plain files still work
        _LOGGER.debug("Family Hub: compressing the card files failed: %s", err)

    static_paths = [
        # 2026.11.1.16: the Accessibility fonts (Atkinson Hyperlegible, Lexend - SIL Open Font License), served from the
        # integration itself so they work without the internet
        StaticPathConfig("/family_hub_fonts", f"{integration_dir}/card/fonts", True),
        StaticPathConfig(PANEL_JS_URL, panel_path, False),
        StaticPathConfig(CARD_JS_URL, card_path, False),
        StaticPathConfig(THEME_SELECTOR_CARD_JS_URL, theme_selector_path, False),
        StaticPathConfig(TODAY_CARD_JS_URL, today_card_path, False),
        StaticPathConfig(SCREENSAVER_CARD_JS_URL, screensaver_card_path, False),
        StaticPathConfig(CHORES_CARD_JS_URL, chores_card_path, False),
        StaticPathConfig(MY_CHORES_CARD_JS_URL, my_chores_card_path, False),
        StaticPathConfig(REWARDS_CARD_JS_URL, rewards_card_path, False),
        StaticPathConfig(GOALS_CARD_JS_URL, goals_card_path, False),
        StaticPathConfig(PANTRY_CARD_JS_URL, pantry_card_path, False),
        StaticPathConfig(TODO_CARD_JS_URL, todo_card_path, False),
        StaticPathConfig(ACTIVE_TIMERS_CARD_JS_URL, active_timers_card_path, False),
        StaticPathConfig(RECIPE_BOX_CARD_JS_URL, recipe_box_card_path, False),
        StaticPathConfig(MEALS_CARD_JS_URL, meals_card_path, False),
        StaticPathConfig(RIGHT_NOW_CARD_JS_URL, right_now_card_path, False),
        StaticPathConfig(COMPANION_CARD_JS_URL, companion_card_path, False),
    ]
    icon_exists = await hass.async_add_executor_job(os.path.isfile, icon_path)
    if icon_exists:
        static_paths.append(StaticPathConfig(ICON_URL, icon_path, False))
    await hass.http.async_register_static_paths(static_paths)

    # Cache-bust both URLs off the files' actual contents, so a plain file replace + restart is picked up by an already-open browser tab without
    panel_hash = await hass.async_add_executor_job(_file_content_hash, panel_path)
    card_hash = await hass.async_add_executor_job(_file_content_hash, card_path)
    theme_selector_hash = await hass.async_add_executor_job(_file_content_hash, theme_selector_path)
    today_card_hash = await hass.async_add_executor_job(_file_content_hash, today_card_path)
    screensaver_card_hash = await hass.async_add_executor_job(_file_content_hash, screensaver_card_path)
    chores_card_hash = await hass.async_add_executor_job(_file_content_hash, chores_card_path)
    my_chores_card_hash = await hass.async_add_executor_job(_file_content_hash, my_chores_card_path)
    rewards_card_hash = await hass.async_add_executor_job(_file_content_hash, rewards_card_path)
    goals_card_hash = await hass.async_add_executor_job(_file_content_hash, goals_card_path)
    pantry_card_hash = await hass.async_add_executor_job(_file_content_hash, pantry_card_path)
    todo_card_hash = await hass.async_add_executor_job(_file_content_hash, todo_card_path)
    active_timers_card_hash = await hass.async_add_executor_job(_file_content_hash, active_timers_card_path)
    recipe_box_card_hash = await hass.async_add_executor_job(_file_content_hash, recipe_box_card_path)
    meals_card_hash = await hass.async_add_executor_job(_file_content_hash, meals_card_path)
    right_now_card_hash = await hass.async_add_executor_job(_file_content_hash, right_now_card_path)
    companion_card_hash = await hass.async_add_executor_job(_file_content_hash, companion_card_path)
    panel_url_versioned = f"{PANEL_JS_URL}?v={panel_hash}"
    card_url_versioned = f"{CARD_JS_URL}?v={card_hash}"
    theme_selector_url_versioned = f"{THEME_SELECTOR_CARD_JS_URL}?v={theme_selector_hash}"
    today_card_url_versioned = f"{TODAY_CARD_JS_URL}?v={today_card_hash}"
    screensaver_card_url_versioned = f"{SCREENSAVER_CARD_JS_URL}?v={screensaver_card_hash}"
    chores_card_url_versioned = f"{CHORES_CARD_JS_URL}?v={chores_card_hash}"
    my_chores_card_url_versioned = f"{MY_CHORES_CARD_JS_URL}?v={my_chores_card_hash}"
    rewards_card_url_versioned = f"{REWARDS_CARD_JS_URL}?v={rewards_card_hash}"
    goals_card_url_versioned = f"{GOALS_CARD_JS_URL}?v={goals_card_hash}"
    pantry_card_url_versioned = f"{PANTRY_CARD_JS_URL}?v={pantry_card_hash}"
    todo_card_url_versioned = f"{TODO_CARD_JS_URL}?v={todo_card_hash}"
    active_timers_card_url_versioned = f"{ACTIVE_TIMERS_CARD_JS_URL}?v={active_timers_card_hash}"
    recipe_box_card_url_versioned = f"{RECIPE_BOX_CARD_JS_URL}?v={recipe_box_card_hash}"
    meals_card_url_versioned = f"{MEALS_CARD_JS_URL}?v={meals_card_hash}"
    right_now_card_url_versioned = f"{RIGHT_NOW_CARD_JS_URL}?v={right_now_card_hash}"
    companion_card_url_versioned = f"{COMPANION_CARD_JS_URL}?v={companion_card_hash}"
    icon_url_versioned = ""
    if icon_exists:
        icon_hash = await hass.async_add_executor_job(_file_content_hash, icon_path)
        icon_url_versioned = f"{ICON_URL}?v={icon_hash}"

    try:
        await panel_custom.async_register_panel(
            hass,
            frontend_url_path=PANEL_URL,
            webcomponent_name="theme-builder-panel",
            sidebar_title=PANEL_TITLE,
            sidebar_icon=PANEL_ICON,
            module_url=panel_url_versioned,
            embed_iframe=False,
            trust_external=False,
            require_admin=False,
            config={"iconUrl": icon_url_versioned},
        )
    except ValueError:
        # Panel path already registered (e.g. a reload) - safe to ignore.
        _LOGGER.debug("Family Hub panel already registered")

    _register_dashboard_resource(hass, card_url_versioned)
    _register_dashboard_resource(hass, theme_selector_url_versioned)
    _register_dashboard_resource(hass, today_card_url_versioned)
    _register_dashboard_resource(hass, screensaver_card_url_versioned)
    _register_dashboard_resource(hass, chores_card_url_versioned)
    _register_dashboard_resource(hass, my_chores_card_url_versioned)
    _register_dashboard_resource(hass, rewards_card_url_versioned)
    _register_dashboard_resource(hass, goals_card_url_versioned)
    _register_dashboard_resource(hass, pantry_card_url_versioned)
    _register_dashboard_resource(hass, todo_card_url_versioned)
    _register_dashboard_resource(hass, active_timers_card_url_versioned)
    _register_dashboard_resource(hass, recipe_box_card_url_versioned)
    _register_dashboard_resource(hass, meals_card_url_versioned)
    _register_dashboard_resource(hass, right_now_card_url_versioned)
    _register_dashboard_resource(hass, companion_card_url_versioned)
    _schedule_my_chores_migration(hass)
    _schedule_ensure_family_reminders_list(hass, entry)

    themes = await _load_themes(hass)
    _register_ha_themes(hass, themes)

    # 2026.12.4 (from matthai5's fork): frontend.reload_themes rebuilds
    # hass.data["frontend_themes"] from the /config/themes YAML files only, so
    # every Family Hub theme vanished until Family Hub reloaded or HA
    # restarted. HA fires "themes_updated" afterwards - put ours back when any
    # are missing. _register_ha_themes fires the same event again, but by then
    # nothing is missing, so the second pass does nothing (no loop).
    async def _on_themes_updated(_event) -> None:
        # unload pops our entry before it removes our themes (which fires this
        # event) - don't bring them back while tearing down
        if entry.entry_id not in hass.data.get(DOMAIN, {}).get("entries", {}):
            return
        frontend_themes = hass.data.get("frontend_themes")
        if frontend_themes is None:
            return
        try:
            current = await _load_themes(hass)
        except Exception:  # noqa: BLE001 - never break HA's own theme reload
            _LOGGER.debug("Could not reload Family Hub themes after a theme reload", exc_info=True)
            return
        expected = {f"{HA_THEME_PREFIX}{t.get('name') or t.get('id')}" for t in current}
        if expected - set(frontend_themes):
            _register_ha_themes(hass, current)

    entry.async_on_unload(hass.bus.async_listen("themes_updated", _on_themes_updated))

    reminders_store: Store = Store(
        hass, REMINDERS_STORAGE_VERSION, f"{REMINDERS_STORAGE_KEY_PREFIX}_{entry.entry_id}"
    )
    notified: dict[str, str] = await reminders_store.async_load() or {}

    reminder_overrides_store: Store = Store(
        hass,
        REMINDER_OVERRIDES_STORAGE_VERSION,
        f"{REMINDER_OVERRIDES_STORAGE_KEY_PREFIX}_{entry.entry_id}",
    )
    reminder_overrides: dict[str, list[int]] = await reminder_overrides_store.async_load() or {}

    event_people_overrides_store: Store = Store(
        hass,
        EVENT_PEOPLE_OVERRIDES_STORAGE_VERSION,
        f"{EVENT_PEOPLE_OVERRIDES_STORAGE_KEY_PREFIX}_{entry.entry_id}",
    )
    event_people_overrides: dict[str, list[str]] = await event_people_overrides_store.async_load() or {}
    event_categories_store: Store = Store(hass, EVENT_CATEGORIES_STORAGE_VERSION, f"{EVENT_CATEGORIES_STORAGE_KEY_PREFIX}_{entry.entry_id}")
    event_categories: dict[str, str] = await event_categories_store.async_load() or {}

    # attachable checklists - see EVENT_CHECKLISTS_STORAGE_KEY_ PREFIX's own comment in const.py for the record shape and why this is its own
    event_checklists_store: Store = Store(
        hass,
        EVENT_CHECKLISTS_STORAGE_VERSION,
        f"{EVENT_CHECKLISTS_STORAGE_KEY_PREFIX}_{entry.entry_id}",
    )
    event_checklists: dict[str, dict] = await event_checklists_store.async_load() or {}

    digest_store: Store = Store(
        hass, DAILY_DIGEST_STORAGE_VERSION, f"{DAILY_DIGEST_STORAGE_KEY_PREFIX}_{entry.entry_id}"
    )
    digest_state: dict[str, str] = await digest_store.async_load() or {}

    settings_store: Store = Store(
        hass, SETTINGS_STORAGE_VERSION, f"{SETTINGS_STORAGE_KEY_PREFIX}_{entry.entry_id}"
    )
    # Must run before _migrate_notify_profiles: that function's own settings_store.async_load() would otherwise see the same empty store and
    await _maybe_restore_settings_backup(hass, settings_store)
    # Must run right after the restore above and before anything else writes to the store
    await _pin_default_global_theme(hass, settings_store)
    await _migrate_notify_profiles(hass, entry, settings_store)
    # One-time catch-up for households that already had a calendar subscribed-but-not-monitored before this version
    _startup_settings = await settings_store.async_load()
    if isinstance(_startup_settings, dict):
        _startup_profiles = _get_user_profiles(_startup_settings)
        if _startup_profiles:
            _sync_subscribed_calendars_monitored(hass, _startup_profiles)

    recipes_store: Store = Store(
        hass, RECIPES_STORAGE_VERSION, f"{RECIPES_STORAGE_KEY_PREFIX}_{entry.entry_id}"
    )

    suggestions_store: Store = Store(
        hass, SUGGESTIONS_STORAGE_VERSION, f"{SUGGESTIONS_STORAGE_KEY_PREFIX}_{entry.entry_id}"
    )

    todo_card_config_store: Store = Store(
        hass, TODO_CARD_CONFIG_STORAGE_VERSION, f"{TODO_CARD_CONFIG_STORAGE_KEY_PREFIX}_{entry.entry_id}"
    )

    # Wish Lists - see TODO_WISHLIST_CONFIG_STORAGE_KEY_PREFIX's
    # own comment in const.py for the full shape/rationale.
    todo_wishlist_config_store: Store = Store(
        hass, TODO_WISHLIST_CONFIG_STORAGE_VERSION, f"{TODO_WISHLIST_CONFIG_STORAGE_KEY_PREFIX}_{entry.entry_id}"
    )

    # pending menu suggestions ("anyone can suggest, only can_edit_menu can apply")
    timers_store: Store = Store(
        hass, TIMERS_STORAGE_VERSION, f"{TIMERS_STORAGE_KEY_PREFIX}_{entry.entry_id}"
    )
    timers_state = await timers_store.async_load()
    if not isinstance(timers_state, dict):
        timers_state = {"timers": []}

    menu_suggestions_store: Store = Store(
        hass, MENU_SUGGESTIONS_STORAGE_VERSION, f"{MENU_SUGGESTIONS_STORAGE_KEY_PREFIX}_{entry.entry_id}"
    )

    grocy_conversions_sync_store: Store = Store(
        hass,
        GROCY_CONVERSIONS_SYNC_STORAGE_VERSION,
        f"{GROCY_CONVERSIONS_SYNC_STORAGE_KEY_PREFIX}_{entry.entry_id}",
    )

    grocery_pushed_store: Store = Store(
        hass, GROCERY_PUSHED_STORAGE_VERSION, f"{GROCERY_PUSHED_STORAGE_KEY_PREFIX}_{entry.entry_id}"
    )

    # Chores/Rewards/Permissions - see store.py's own module docstring for why these are three separate Store-backed files rather than more keys
    chores_store_obj = chores_store.create_chores_store(hass, entry)
    await chores_store.maybe_restore_chores_backup(hass, chores_store_obj)
    chores = await chores_store.async_load_chores(chores_store_obj)
    rewards_store_obj = chores_store.create_rewards_store(hass, entry)
    await chores_store.maybe_restore_rewards_backup(hass, rewards_store_obj)
    rewards = await chores_store.async_load_rewards(rewards_store_obj)
    permissions_store_obj = chores_store.create_permissions_store(hass, entry)
    await chores_store.maybe_restore_permissions_backup(hass, permissions_store_obj)
    permissions = await chores_store.async_load_permissions(permissions_store_obj)
    routines_store_obj = chores_store.create_routines_store(hass, entry)
    await chores_store.maybe_restore_routines_backup(hass, routines_store_obj)
    routines = await chores_store.async_load_routines(routines_store_obj)
    # Goals - see goal_engine.py's own module docstring. Same
    # restore-before-load treatment as the four stores just above.
    goals_store_obj = chores_store.create_goals_store(hass, entry)
    await chores_store.maybe_restore_goals_backup(hass, goals_store_obj)
    goals = await chores_store.async_load_goals(goals_store_obj)
    # Pantry "extras" - see pantry_engine.py's own module
    # docstring. Same restore-before-load treatment as Goals just above.
    pantry_extras_store_obj = chores_store.create_pantry_extras_store(hass, entry)
    await chores_store.maybe_restore_pantry_extras_backup(hass, pantry_extras_store_obj)
    pantry_extras = await chores_store.async_load_pantry_extras(pantry_extras_store_obj)
    # Device Settings admin dashboard - see const.py's DEVICE_SETTINGS_STORAGE_KEY_PREFIX docstring and device_settings_ websocket_api.py's own
    device_settings_store_obj = chores_store.create_device_settings_store(hass, entry)
    device_settings = await chores_store.async_load_device_settings(device_settings_store_obj)
    # Privacy mode - see const.py's PRIVACY_MODE_EVENT_CHANGED docstring for why this is its own tiny store
    privacy_mode_store_obj = chores_store.create_privacy_mode_store(hass, entry)
    privacy_mode = await chores_store.async_load_privacy_mode(privacy_mode_store_obj)
    # Settings history - see const.py's SETTINGS_HISTORY_STORAGE_KEY_PREFIX docstring.
    settings_history_store_obj = chores_store.create_settings_history_store(hass, entry)
    # Catches the "Home Assistant was off/restarted overnight" case
    if routine_engine.maybe_reset_daily(
        routines, rewards=rewards, keep_waiting=approvals.wait_enabled(await settings_store.async_load())
    ):
        await routines_store_obj.async_save(routines)
        await chores_store.backup_routines(hass, routines)
        await rewards_store_obj.async_save(rewards)
        await chores_store.backup_rewards(hass, rewards)

    # Must run before _maybe_migrate_member_user_ids just below
    await _maybe_seed_settings_from_setup_wizard(hass, entry, settings_store)
    await _maybe_seed_calendar_rows_from_setup_wizard(hass, entry, settings_store)
    # Must run after both userProfiles (in settings_store) and permissions (just loaded above) exist
    await _maybe_migrate_member_user_ids(hass, settings_store, permissions)
    # Must run after memberUserIds has just been finalized above
    await _maybe_migrate_wishlist_claims_permission_default(
        hass, settings_store, permissions_store_obj, permissions
    )

    async def _poll(_now=None) -> None:
        await _run_poll(hass, entry, reminders_store, notified, reminder_overrides, settings_store)
        await _poll_reminders_todo(hass, entry, reminders_store, notified, settings_store)
        if hass.is_running:
            try:  # recreate the family reminders list if it's gone (rate-limited inside)
                await _ensure_family_reminders_list(hass, entry)
            except Exception as err:  # noqa: BLE001
                _LOGGER.debug("Family Hub: family reminders list check failed: %s", err)
        entry_data_for_checklists = hass.data.get(DOMAIN, {}).get("entries", {}).get(entry.entry_id)
        if entry_data_for_checklists is not None:
            try:
                checklists_changed = await _sweep_expired_event_checklists(
                    hass, entry_data_for_checklists, event_checklists
                )
            except Exception as err:  # noqa: BLE001 - a sweep failure must never kill the rest of _poll
                _LOGGER.warning("Family Hub: checklist cleanup sweep failed: %s", err)
                checklists_changed = False
            if checklists_changed:
                await event_checklists_store.async_save(event_checklists)
        await _maybe_send_daily_digest(hass, entry, digest_store, digest_state, settings_store)
        await _sync_grocy_recipes_to_recipe_box(hass, entry)
        # 2026.12.4: Mealie (Beta) - recipes into the Recipe Box every 30 minutes, the meal plan every poll; never fails the poll
        mealie_data = hass.data.get(DOMAIN, {}).get("entries", {}).get(entry.entry_id)
        if mealie_data is not None and mealie_ws._client(hass) is not None:
            try:
                if time.monotonic() - mealie_data.get("mealie_recipes_synced", -1e9) > 1800:
                    mealie_data["mealie_recipes_synced"] = time.monotonic()
                    await mealie_ws.sync_recipes_to_recipe_box(hass)
                await mealie_ws.sync_mealplan(hass)
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("Family Hub: Mealie sync failed: %s", err)
        poll_presence_data = hass.data.get(DOMAIN, {}).get("entries", {}).get(entry.entry_id)
        if poll_presence_data is not None:
            await _refresh_presence(hass, poll_presence_data, sweep=False)
            await _refresh_days_off(hass, poll_presence_data)
        _approval_settings = await settings_store.async_load() or {}
        recurred = chore_engine.sweep_due_recurrences(chores, hass, rewards=rewards, keep_waiting=approvals.wait_enabled(_approval_settings))
        # who's home: a chore whose person is away today goes to the next person who's home, the Chore Bin, or is skipped
        away_changed = chore_engine.sweep_away(chores, hass)
        penalized = chore_engine.sweep_overdue_chores(chores, rewards, hass)
        _chore_settings, chore_profiles = await _get_settings_and_profiles(hass, {"settings_store": settings_store})
        reminded = await _poll_chore_due_reminders(hass, entry, chores, chore_profiles)
        if penalized or recurred or reminded or away_changed:
            await chores_store_obj.async_save(chores)
            await chores_store.backup_chores(hass, chores)
            poll_entry_data = hass.data.get(DOMAIN, {}).get("entries", {}).get(entry.entry_id)
            if poll_entry_data is not None:
                from .todo import async_sync_person_chore_lists

                await async_sync_person_chore_lists(hass, poll_entry_data)
        if penalized or recurred:
            await rewards_store_obj.async_save(rewards)
            await chores_store.backup_rewards(hass, rewards)
        if routine_engine.maybe_reset_daily(routines, rewards=rewards, keep_waiting=approvals.wait_enabled(_approval_settings)):
            await routines_store_obj.async_save(routines)
            await chores_store.backup_routines(hass, routines)
            await rewards_store_obj.async_save(rewards)
            await chores_store.backup_rewards(hass, rewards)

    poll_minutes = entry.options.get(CONF_POLL_MINUTES, DEFAULT_POLL_MINUTES)
    cancel = async_track_time_interval(hass, _poll, timedelta(minutes=poll_minutes))

    # chore/reward timers get their own, much tighter sweep rather than riding _poll above.
    async def _sweep_timers(_now=None) -> None:
        entry_data = hass.data.get(DOMAIN, {}).get("entries", {}).get(entry.entry_id)
        if not entry_data:
            return
        try:
            fired = await chores_ws_api._expire_due_timers(hass, entry_data)
        except Exception as err:  # noqa: BLE001 - a sweep failure must never kill the interval
            _LOGGER.warning("Family Hub: timer sweep failed: %s", err)
            return
        if fired:
            from .todo import refresh_chore_todo_lists

            refresh_chore_todo_lists(entry_data)
        # same tick, right after firing any newly-due timer - re-announce every still-ringing household timer alarm (speakers, Assist satellites
        try:
            await chores_ws_api._reannounce_active_alarms(hass, entry_data)
        except Exception as err:  # noqa: BLE001 - a sweep failure must never kill the interval
            _LOGGER.warning("Family Hub: alarm re-announce sweep failed: %s", err)

    cancel_timer_sweep = async_track_time_interval(
        hass, _sweep_timers, timedelta(seconds=TIMER_SWEEP_SECONDS)
    )

    # Settings history - capture of Settings+Permissions+Device Settings together, ON THE HOUR
    async def _snapshot_settings_history(_now=None) -> None:
        entry_data_for_history = hass.data.get(DOMAIN, {}).get("entries", {}).get(entry.entry_id)
        if entry_data_for_history is None:
            return
        try:
            await _maybe_snapshot_settings_history(hass, entry_data_for_history)
        except Exception as err:  # noqa: BLE001 - a snapshot failure must never kill the schedule
            _LOGGER.warning("Family Hub: settings history snapshot failed: %s", err)

    cancel_settings_history = async_track_time_change(
        hass, _snapshot_settings_history, hour=[0, 12], minute=0, second=0
    )

    async def _on_native_timer_event(event) -> None:
        await chores_ws_api.handle_native_timer_event(hass, event)

    cancel_timer_finished = hass.bus.async_listen(NATIVE_TIMER_EVENT_FINISHED, _on_native_timer_event)
    cancel_timer_cancelled = hass.bus.async_listen(NATIVE_TIMER_EVENT_CANCELLED, _on_native_timer_event)

    # v1.168.74: the Stop button on a timer alarm phone notification.
    async def _on_mobile_action(event) -> None:
        try:
            await chores_ws_api.handle_mobile_notification_action(hass, event)
        except Exception as err:  # noqa: BLE001
            _LOGGER.warning("Family Hub: alarm Stop from a phone failed: %s", err)

    cancel_alarm_phone_action = hass.bus.async_listen("mobile_app_notification_action", _on_mobile_action)

    hass.data[DOMAIN]["entries"][entry.entry_id] = {
        "presence": presence_mod.Presence(),
        "days_off": days_off_mod.DaysOff(),
        "cancel": cancel,
        "cancel_timer_sweep": cancel_timer_sweep,
        "cancel_timer_finished": cancel_timer_finished,
        "cancel_timer_cancelled": cancel_timer_cancelled,
        "cancel_alarm_phone_action": cancel_alarm_phone_action,
        # v1.168.74: the timer log (see chores_websocket_api.async_load_timer_log)
        "timer_log_store": Store(hass, 1, f"family_hub_timer_log_{entry.entry_id}"),
        "notified": notified,
        "reminders_store": reminders_store,
        "reminder_overrides": reminder_overrides,
        "reminder_overrides_store": reminder_overrides_store,
        "event_people_overrides": event_people_overrides,
        "event_people_overrides_store": event_people_overrides_store,
        "event_categories": event_categories,
        "event_categories_store": event_categories_store,
        "event_checklists": event_checklists,
        "event_checklists_store": event_checklists_store,
        "digest_store": digest_store,
        "digest_state": digest_state,
        "settings_store": settings_store,
        # v1.168.71: kiosk PIN hashes and locked More-menu pop-up contents,
        # each in its own Store that family_hub/get_settings never returns
        "pins_store": Store(hass, 1, f"family_hub_kiosk_pins_{entry.entry_id}"),
        "locked_popups_store": Store(hass, 1, f"family_hub_locked_popups_{entry.entry_id}"),
        "libraries_store": Store(hass, 1, f"family_hub_libraries_{entry.entry_id}"),
        "recipes_store": recipes_store,
        "suggestions_store": suggestions_store,
        "todo_card_config_store": todo_card_config_store,
        "todo_wishlist_config_store": todo_wishlist_config_store,
        "menu_suggestions_store": menu_suggestions_store,
        "timers_store": timers_store,
        "timers": timers_state,
        "grocery_pushed_store": grocery_pushed_store,
        "recipe_plain_ingredients_store": Store(
            hass, RECIPE_PLAIN_INGREDIENTS_STORAGE_VERSION, f"{RECIPE_PLAIN_INGREDIENTS_STORAGE_KEY_PREFIX}_{entry.entry_id}"
        ),
        "chores_store": chores_store_obj,
        "chores": chores,
        "rewards_store": rewards_store_obj,
        "rewards": rewards,
        "permissions_store": permissions_store_obj,
        "permissions": permissions,
        "routines_store": routines_store_obj,
        "routines": routines,
        "goals_store": goals_store_obj,
        "goals": goals,
        "pantry_extras_store": pantry_extras_store_obj,
        "pantry_extras": pantry_extras,
        "device_settings_store": device_settings_store_obj,
        "device_settings": device_settings,
        "privacy_mode_store": privacy_mode_store_obj,
        "privacy_mode": privacy_mode,
        "settings_history_store": settings_history_store_obj,
        "cancel_settings_history": cancel_settings_history,
        # 2026.11.1: linked GoWish / Amazon wish lists (what was added, and each link's last result)
        "wishlist_links_store": wishlist_links.store_for(hass, entry.entry_id),
    }

    _wl_entry_data = hass.data[DOMAIN]["entries"][entry.entry_id]

    async def _sync_linked_wishlists(_now=None) -> None:
        try:
            await wishlist_links.async_sync(hass, _wl_entry_data)
        except Exception as err:  # noqa: BLE001 - a sync failure must never kill the schedule
            _LOGGER.warning("Family Hub: linked wish list sync failed: %s", err)

    _wl_entry_data["cancel_wishlist_links"] = async_track_time_interval(
        hass, _sync_linked_wishlists, timedelta(hours=wishlist_links.wi.SYNC_EVERY_HOURS)
    )
    _wl_entry_data["cancel_wishlist_links_first"] = async_call_later(hass, 120, _sync_linked_wishlists)

    # 2026.11.1: Family Hub Companion - each child's part of the day, their room light, and messages (see companion.py)
    _companion = companion.Companion(hass, _wl_entry_data, companion.store_for(hass, entry.entry_id))
    await _companion.async_load()
    _wl_entry_data["companion"] = _companion
    _wl_entry_data["cancel_companion_tick"] = async_track_time_change(hass, _companion.tick, second=5)
    # 2026.11.3: medicines - what's been taken, and the every-minute due / missed check (see medications.py)
    _meds = medications.Medications(hass, _wl_entry_data, medications.store_for(hass, entry.entry_id))
    await _meds.async_load()
    _wl_entry_data["meds"] = _meds
    _wl_entry_data["cancel_meds_tick"] = async_track_time_change(hass, _meds.tick, second=20)
    # 2026.11.3: screen time - locks while a chore is done or until today's jobs are, extra time from rewards
    _screen = screen_time.ScreenTime(hass, _wl_entry_data, screen_time.store_for(hass, entry.entry_id))
    await _screen.async_load()
    _wl_entry_data["screen_time"] = _screen
    _wl_entry_data["cancel_screen_time_tick"] = async_track_time_change(hass, _screen.tick, second=35)
    _wl_entry_data["screen_time_unsubs"] = screen_time.listen(hass, _screen)
    # 2026.11.3.11: daily chores - checked every minute, dealt once a day at the deal time
    _daily = daily_chores.DailyChores(hass, _wl_entry_data, daily_chores.store_for(hass, entry.entry_id))
    await _daily.async_load()
    _wl_entry_data["daily_chores"] = _daily
    _wl_entry_data["cancel_daily_chores_tick"] = async_track_time_change(hass, _daily.tick, second=50)
    # 2026.11.3.12: gentle nudges - a chore finished, or a button tapped on a nudge (see nudges.py)
    from . import nudges as _nudges  # noqa: PLC0415

    _wl_entry_data["nudge_unsubs"] = _nudges.listen(hass, _daily)

    # v1.168.74: every stored timer fires on its exact second again after a
    # restart (the sweep is only the backstop).
    for _running in list((timers_state or {}).get("timers") or []):
        chores_ws_api.schedule_timer(hass, hass.data[DOMAIN]["entries"][entry.entry_id], _running)

    # Registered once per Home Assistant run, not once per config entry - register_view adds a route to the shared aiohttp app
    if not hass.data[DOMAIN].get("_settings_history_export_view_registered"):
        hass.http.register_view(FamilyHubSettingsHistoryExportView())
        hass.http.register_view(FamilyHubDeviceIdView())
        hass.data[DOMAIN]["_settings_history_export_view_registered"] = True

    # Root cause: v186 added the family_hub_routine_event bus event
    device_registry = dr.async_get(hass)
    device_registry.async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, entry.entry_id)},
        name="Family Hub",
        manufacturer="Family Hub",
        model="Family Hub",
    )

    cancel_chore_sensor_listener = _async_setup_chore_sensor_listener(
        hass, hass.data[DOMAIN]["entries"][entry.entry_id]
    )
    hass.data[DOMAIN]["entries"][entry.entry_id]["cancel_chore_sensor_listener"] = cancel_chore_sensor_listener
    await _async_register_chore_services(hass)
    await hass.config_entries.async_forward_entry_setups(entry, PLATFORMS)

    # 2026.12.3 (#56): devices (browsers) and dashboard placements not seen for 30 days are forgotten, with their
    # settings entities - once a day, the first time a day after Home Assistant starts so every screen can check in.
    _dc_entry_data = hass.data[DOMAIN]["entries"][entry.entry_id]

    async def _device_cleanup(_now=None) -> None:
        try:
            result = await device_settings_shared.async_forget_stale(hass, _dc_entry_data)
            if result["devices"] or result["instances"]:
                _LOGGER.info("Family Hub: forgot %d device(s) and %d dashboard placement(s) not seen for %d days",
                             len(result["devices"]), sum(len(v) for v in result["instances"].values()), device_settings_shared.FORGET_AFTER_DAYS)
        except Exception:  # noqa: BLE001
            _LOGGER.exception("Family Hub: device clean-up failed")

    _dc_entry_data["cancel_device_cleanup"] = async_track_time_interval(hass, _device_cleanup, timedelta(days=1))

    entry.async_on_unload(entry.add_update_listener(_async_options_updated))

    async def _on_entity_registry_removed(event) -> None:
        action = event.data.get("action")
        if action == "remove":
            entity_id = event.data.get("entity_id")
            if isinstance(entity_id, str) and entity_id.startswith("calendar."):
                await _cleanup_removed_calendar_entity(
                    hass, entry, hass.data[DOMAIN]["entries"][entry.entry_id], entity_id
                )
            return
        if action == "update":
            # A rename shows up here as action=="update" with old_entity_id present
            new_entity_id = event.data.get("entity_id")
            old_entity_id = event.data.get("old_entity_id")
            if (
                isinstance(new_entity_id, str)
                and isinstance(old_entity_id, str)
                and new_entity_id != old_entity_id
                and new_entity_id.startswith("calendar.")
            ):
                await _handle_renamed_calendar_entity(
                    hass, entry, hass.data[DOMAIN]["entries"][entry.entry_id], old_entity_id, new_entity_id
                )

    entry.async_on_unload(hass.bus.async_listen("entity_registry_updated", _on_entity_registry_removed))

    # Run once shortly after setup/restart rather than waiting a full poll
    # interval before the first reminder check.
    hass.async_create_task(_poll())

    # Best-effort, backgrounded on purpose (see _maybe_sync_standard_unit_ conversions's own docstring)
    hass.async_create_task(
        _maybe_sync_standard_unit_conversions(hass, entry, grocy_conversions_sync_store)
    )

    return True


PLATFORMS = ["todo", "sensor", "button", "select", "number", "text", "switch", "binary_sensor"]


async def async_remove_config_entry_device(hass: HomeAssistant, entry: ConfigEntry, device_entry: dr.DeviceEntry) -> bool:
    """2026.12.3 (#56): Delete on a Family Hub screen's device page forgets that screen. The Family Hub device itself stays."""
    device_id = device_settings_shared.device_id_from_identifiers(getattr(device_entry, "identifiers", None))
    if not device_id:
        return False
    entry_data = hass.data.get(DOMAIN, {}).get("entries", {}).get(entry.entry_id)
    if entry_data is not None:
        await device_settings_shared.async_forget_devices(hass, entry_data, [device_id], from_registry=False)
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Cancel polling and remove the sidebar panel + any native themes we registered."""
    # every platform set up above (it used to unload only three, so reloading Family Hub left select/number/text/switch
    # behind and Home Assistant logged "has already been setup!" for them)
    await hass.config_entries.async_unload_platforms(entry, PLATFORMS)

    entry_data = hass.data.get(DOMAIN, {}).get("entries", {}).pop(entry.entry_id, None)
    if entry_data and entry_data.get("cancel"):
        entry_data["cancel"]()
    # the timers sweep is its own interval and needs its own
    # cancel, or it keeps firing against a torn-down entry after unload.
    if entry_data and entry_data.get("cancel_timer_sweep"):
        entry_data["cancel_timer_sweep"]()
    # the settings-history snapshot timer is its own interval and needs its
    # own cancel, or it keeps firing against a torn-down entry after unload.
    if entry_data and entry_data.get("cancel_settings_history"):
        entry_data["cancel_settings_history"]()
    # the two native timer.* bus listeners need their own
    # unsubscribes, or they keep firing against a torn-down entry.
    for key in ("cancel_timer_finished", "cancel_timer_cancelled", "cancel_alarm_phone_action", "cancel_wishlist_links", "cancel_wishlist_links_first", "cancel_companion_tick", "cancel_meds_tick", "cancel_screen_time_tick", "cancel_daily_chores_tick", "cancel_device_cleanup"):
        if entry_data and entry_data.get(key):
            entry_data[key]()
    for unsub in list((entry_data or {}).get("screen_time_unsubs") or []) + list((entry_data or {}).get("nudge_unsubs") or []):
        try:
            unsub()
        except Exception:  # noqa: BLE001
            pass
    # v1.168.74: per-timer exact-second schedules
    for unsub in list(((entry_data or {}).get("timer_unsubs") or {}).values()):
        try:
            unsub()
        except Exception:  # noqa: BLE001
            pass
    if entry_data and entry_data.get("cancel_chore_sensor_listener"):
        entry_data["cancel_chore_sensor_listener"]()

    try:
        from homeassistant.components.frontend import async_remove_panel

        async_remove_panel(hass, PANEL_URL)
    except (ImportError, KeyError, ValueError):
        pass

    try:
        frontend_themes = hass.data.get("frontend_themes")
        if frontend_themes is not None:
            for name in [n for n in frontend_themes if n.startswith(HA_THEME_PREFIX)]:
                frontend_themes.pop(name, None)
            hass.bus.async_fire("themes_updated")
    except Exception:  # noqa: BLE001 - defensive
        _LOGGER.debug("Could not clean up native HA themes on unload", exc_info=True)

    return True


async def _async_options_updated(hass: HomeAssistant, entry: ConfigEntry) -> None:
    await hass.config_entries.async_reload(entry.entry_id)
