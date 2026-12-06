"""Saved shopping lists (2026.11.3.17): lists you buy again and again ("Weekly basics", "Taco night").

Kept in Family Hub's own store (``family_hub_saved_lists``), so there's nothing to set up:
``{"lists": [{"id", "name", "items": ["Milk x2", ...], "updated"}], "ticks": {list_id: ["Milk x2", ...]}}``.

The To-Do Lists card adds a saved list to a shopping list, saves a shopping list as a new saved list, and lets you
shop straight from a saved list ("Open & tick off") without touching the shopping list. Those ticks are shared live
(``family_hub/saved_lists/subscribe``), so two people in the store see each other's ticks.
Everyone in the house can use them, like the shopping list itself.

2026.11.3.18 - on events too (the baseball bag): a saved list can be attached to one event (event checklist mode
"saved"), or set to show under every event whose name contains ``event_match`` ("Baseball"). Each event gets its own
fresh ticks, kept in ``event_ticks`` ({event_key: {list_id: [lines]}}) and dropped a few days after the event.
"""
from __future__ import annotations

import logging
import time
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.storage import Store

_LOGGER = logging.getLogger(__name__)

DOMAIN = "family_hub"
KEY = "saved_lists"
MAX_LISTS = 100
MAX_ITEMS = 200
MAX_LEN = 200
EVENT_TICKS_DAYS = 3
MAX_EVENT_TICKS = 500


def clean_items(raw: Any) -> list[str]:
    """One item per entry, trimmed, no blanks, no repeats (case ignored), at most MAX_ITEMS."""
    if isinstance(raw, str):
        raw = raw.split("\n")
    out: list[str] = []
    seen: set[str] = set()
    for x in raw if isinstance(raw, list) else []:
        s = " ".join(str(x).split())[:MAX_LEN]
        if s and s.lower() not in seen:
            seen.add(s.lower())
            out.append(s)
    return out[:MAX_ITEMS]


def normalize(raw: Any) -> dict[str, Any]:
    r = raw if isinstance(raw, dict) else {}
    lists = []
    ids = set()
    for x in r.get("lists") or []:
        if not isinstance(x, dict):
            continue
        lid = str(x.get("id") or "") or uuid.uuid4().hex[:12]
        name = " ".join(str(x.get("name") or "").split())[:80]
        if not name or lid in ids:
            continue
        ids.add(lid)
        lists.append({"id": lid, "name": name, "items": clean_items(x.get("items")), "updated": x.get("updated") or 0,
                      "event_match": " ".join(str(x.get("event_match") or "").split())[:80]})
    ticks = {}
    for lid, t in (r.get("ticks") or {}).items():
        if lid in ids and isinstance(t, list):
            have = {i.lower(): i for i in next(x for x in lists if x["id"] == lid)["items"]}
            kept = [have[str(i).lower()] for i in t if str(i).lower() in have]
            if kept:
                ticks[lid] = list(dict.fromkeys(kept))
    lists = lists[:MAX_LISTS]
    ids = {x["id"] for x in lists}
    event_ticks = {}
    cutoff = (datetime.now(timezone.utc) - timedelta(days=EVENT_TICKS_DAYS)).timestamp()
    for key, per in (r.get("event_ticks") or {}).items():
        if not isinstance(key, str) or not isinstance(per, dict):
            continue
        parts = key.split("|", 2)
        if len(parts) == 3 and not key.startswith("reminder|"):
            try:
                if int(parts[1]) < cutoff:
                    continue  # that event was days ago
            except ValueError:
                pass
        kept = {lid: list(dict.fromkeys(str(t) for t in v)) for lid, v in per.items() if lid in ids and isinstance(v, list) and v}
        if kept:
            event_ticks[key] = kept
    if len(event_ticks) > MAX_EVENT_TICKS:  # oldest first out
        event_ticks = dict(list(event_ticks.items())[-MAX_EVENT_TICKS:])
    return {"lists": lists, "ticks": ticks, "event_ticks": event_ticks}


class SavedLists:
    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.store = Store(hass, 1, "family_hub_saved_lists")
        self.data: dict[str, Any] = {"lists": [], "ticks": {}, "event_ticks": {}}
        self.loaded = False
        self.subs: list[tuple[Any, int]] = []

    async def load(self) -> None:
        if not self.loaded:
            try:
                self.data = normalize(await self.store.async_load())
            except Exception as err:  # noqa: BLE001
                _LOGGER.warning("Family Hub: couldn't read saved lists: %s", err)
            self.loaded = True

    async def changed(self) -> None:
        self.data = normalize(self.data)
        await self.store.async_save(self.data)
        for conn, mid in list(self.subs):
            try:
                conn.send_message(websocket_api.event_message(mid, self.data))
            except Exception:  # noqa: BLE001 - a closed screen
                pass

    def find(self, lid: str) -> dict | None:
        return next((x for x in self.data["lists"] if x["id"] == lid), None)

    async def save(self, lid: str | None, name: str, items: Any, event_match: Any = None) -> dict:
        name = " ".join(str(name or "").split())[:80]
        if not name:
            raise ValueError("A saved list needs a name.")
        cur = self.find(lid) if lid else None
        if cur is None:
            if len(self.data["lists"]) >= MAX_LISTS:
                raise ValueError("That's the most saved lists there can be.")
            cur = {"id": uuid.uuid4().hex[:12]}
            self.data["lists"].append(cur)
        cur.update({"name": name, "items": clean_items(items), "updated": int(time.time())})
        if event_match is not None:
            cur["event_match"] = " ".join(str(event_match).split())[:80]
        await self.changed()
        return self.find(cur["id"]) or cur

    async def delete(self, lid: str) -> None:
        self.data["lists"] = [x for x in self.data["lists"] if x["id"] != lid]
        self.data["ticks"].pop(lid, None)
        await self.changed()

    async def move(self, lid: str, to: int) -> None:
        arr = self.data["lists"]
        i = next((n for n, x in enumerate(arr) if x["id"] == lid), -1)
        if i < 0:
            return
        x = arr.pop(i)
        arr.insert(max(0, min(len(arr), int(to))), x)
        await self.changed()

    async def event_tick(self, key: str, lid: str, line: str | None, on: bool, reset: bool = False) -> None:
        if self.find(lid) is None:
            raise ValueError("That saved list is gone.")
        per = self.data.setdefault("event_ticks", {}).setdefault(key, {})
        if reset:
            per.pop(lid, None)
        else:
            t = [x for x in per.get(lid, []) if x.lower() != str(line or "").lower()]
            if on and line:
                t.append(str(line))
            per[lid] = t
        await self.changed()

    async def tick(self, lid: str, line: str | None, on: bool, reset: bool = False) -> None:
        if self.find(lid) is None:
            raise ValueError("That saved list is gone.")
        if reset:
            self.data["ticks"].pop(lid, None)
        else:
            t = [x for x in self.data["ticks"].get(lid, []) if x.lower() != str(line or "").lower()]
            if on and line:
                t.append(str(line))
            self.data["ticks"][lid] = t
        await self.changed()


async def _get(hass: HomeAssistant) -> SavedLists:
    root = hass.data.setdefault(DOMAIN, {})
    sl = root.get(KEY)
    if sl is None:
        sl = root[KEY] = SavedLists(hass)
    await sl.load()
    return sl


def _ok(connection, msg, sl: SavedLists) -> None:
    connection.send_result(msg["id"], sl.data)


@websocket_api.websocket_command({vol.Required("type"): "family_hub/saved_lists/get"})
@websocket_api.async_response
async def ws_get(hass, connection, msg):
    _ok(connection, msg, await _get(hass))


@websocket_api.websocket_command({
    vol.Required("type"): "family_hub/saved_lists/save",
    vol.Optional("list_id"): vol.Any(str, None),
    vol.Required("name"): str,
    vol.Required("items"): vol.Any([str], str),
    vol.Optional("event_match"): vol.Any(str, None),
})
@websocket_api.async_response
async def ws_save(hass, connection, msg):
    sl = await _get(hass)
    try:
        saved = await sl.save(msg.get("list_id"), msg["name"], msg["items"], msg.get("event_match"))
    except ValueError as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    connection.send_result(msg["id"], {**sl.data, "saved": saved})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/saved_lists/delete", vol.Required("list_id"): str})
@websocket_api.async_response
async def ws_delete(hass, connection, msg):
    sl = await _get(hass)
    await sl.delete(msg["list_id"])
    _ok(connection, msg, sl)


@websocket_api.websocket_command({vol.Required("type"): "family_hub/saved_lists/move", vol.Required("list_id"): str, vol.Required("to"): int})
@websocket_api.async_response
async def ws_move(hass, connection, msg):
    sl = await _get(hass)
    await sl.move(msg["list_id"], msg["to"])
    _ok(connection, msg, sl)


@websocket_api.websocket_command({
    vol.Required("type"): "family_hub/saved_lists/tick",
    vol.Required("list_id"): str,
    vol.Optional("line"): str,
    vol.Optional("on", default=True): bool,
    vol.Optional("reset", default=False): bool,
})
@websocket_api.async_response
async def ws_tick(hass, connection, msg):
    sl = await _get(hass)
    try:
        await sl.tick(msg["list_id"], msg.get("line"), msg["on"], msg["reset"])
    except ValueError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    _ok(connection, msg, sl)


@websocket_api.websocket_command({
    vol.Required("type"): "family_hub/saved_lists/event_tick",
    vol.Required("key"): str,
    vol.Required("list_id"): str,
    vol.Optional("line"): str,
    vol.Optional("on", default=True): bool,
    vol.Optional("reset", default=False): bool,
})
@websocket_api.async_response
async def ws_event_tick(hass, connection, msg):
    sl = await _get(hass)
    try:
        await sl.event_tick(msg["key"], msg["list_id"], msg.get("line"), msg["on"], msg["reset"])
    except ValueError as err:
        connection.send_error(msg["id"], "not_found", str(err))
        return
    _ok(connection, msg, sl)


@websocket_api.websocket_command({vol.Required("type"): "family_hub/saved_lists/subscribe"})
@websocket_api.async_response
async def ws_subscribe(hass, connection, msg):
    sl = await _get(hass)
    entry = (connection, msg["id"])
    sl.subs.append(entry)

    @callback
    def _unsub() -> None:
        if entry in sl.subs:
            sl.subs.remove(entry)

    connection.subscriptions[msg["id"]] = _unsub
    connection.send_result(msg["id"])
    connection.send_message(websocket_api.event_message(msg["id"], sl.data))


# -- list types (2026.11.3.18 shopping, 2026.11.3.19 event / other) ------------------------------------------------
# Household-wide, like the wish-list flag (which stays in its own store): {entity_id: "shopping" | "event" | "other"}.
# A list with no entry is guessed by the cards (todo.shopping_list, or "shopping"/"groceries" in the name is Shopping),
# so nothing changes until someone sets it. Lists made by other integrations (Bring!, OurGroceries, Local To-do...)
# can be marked too.
LIST_TYPES = ("shopping", "event", "other")


def _norm_types(raw: Any) -> dict[str, str]:
    r = raw if isinstance(raw, dict) else {}
    out: dict[str, str] = {}
    for k, v in (r.get("shopping") or {}).items():  # the 2026.11.3.18 shape: {entity: bool}
        if isinstance(k, str) and k.startswith("todo."):
            out[k] = "shopping" if v else "other"
    for k, v in (r.get("types") or {}).items():
        if isinstance(k, str) and k.startswith("todo.") and v in LIST_TYPES:
            out[k] = v
    return out


async def _types(hass: HomeAssistant) -> tuple[Store, dict]:
    root = hass.data.setdefault(DOMAIN, {})
    st = root.get("list_types_store")
    if st is None:
        st = root["list_types_store"] = Store(hass, 1, "family_hub_list_types")
    if "list_types" not in root:
        root["list_types"] = _norm_types(await st.async_load())
    return st, root["list_types"]


def _types_result(types: dict) -> dict:
    # "shopping" ({entity: bool}) is kept for 2026.11.3.18 cards
    return {"types": dict(types), "shopping": {k: v == "shopping" for k, v in types.items()}}


@websocket_api.websocket_command({vol.Required("type"): "family_hub/list_types/get"})
@websocket_api.async_response
async def ws_types_get(hass, connection, msg):
    _st, types = await _types(hass)
    connection.send_result(msg["id"], _types_result(types))


@websocket_api.websocket_command({
    vol.Required("type"): "family_hub/list_types/set",
    vol.Required("entity_id"): str,
    vol.Optional("shopping"): vol.Any(bool, None),
    vol.Optional("list_type"): vol.Any(vol.In(LIST_TYPES), None),
})
@websocket_api.async_response
async def ws_types_set(hass, connection, msg):
    if not msg["entity_id"].startswith("todo."):
        connection.send_error(msg["id"], "invalid_format", "entity_id must be a todo.* entity")
        return
    st, types = await _types(hass)
    if "list_type" in msg:
        new = msg["list_type"]
    elif "shopping" in msg:
        new = None if msg["shopping"] is None else ("shopping" if msg["shopping"] else "other")
    else:
        connection.send_error(msg["id"], "invalid_format", "list_type is needed")
        return
    if new is None:
        types.pop(msg["entity_id"], None)
    else:
        types[msg["entity_id"]] = new
    await st.async_save({"types": types})
    connection.send_result(msg["id"], _types_result(types))


def register(hass: HomeAssistant) -> None:
    for cmd in (ws_get, ws_save, ws_delete, ws_move, ws_tick, ws_event_tick, ws_subscribe, ws_types_get, ws_types_set):
        websocket_api.async_register_command(hass, cmd)
