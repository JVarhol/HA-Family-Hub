"""Mealie (Beta, 2026.12.4): websocket commands, Recipe Box sync and the two-way meal plan sync. See mealie.py."""
from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from datetime import date, timedelta
from typing import Any, Optional

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import CONF_MEAL_PLAN_ENTITY, CONF_MEALIE_SYNC_MEALPLAN, DOMAIN
from .mealie import ENTRY_TYPES, MealieClient, MealieError, enabled, recipe_detail, slug_from_link

_LOGGER = logging.getLogger(__name__)
DEFAULT_MEAL_PLAN_ENTITY = "todo.meal_plan"
SYNC_PAST_DAYS = 1
SYNC_DAYS_AHEAD = 28


def _entry(hass: HomeAssistant):
    entries = hass.config_entries.async_entries(DOMAIN)
    return entries[0] if entries else None


def _entry_data(hass: HomeAssistant) -> Optional[dict[str, Any]]:
    entry = _entry(hass)
    return hass.data.get(DOMAIN, {}).get("entries", {}).get(entry.entry_id) if entry else None


def _client(hass: HomeAssistant) -> Optional[MealieClient]:
    entry = _entry(hass)
    return MealieClient.from_entry(hass, entry) if entry is not None and enabled(entry) else None


async def _about(hass: HomeAssistant, client: MealieClient) -> dict[str, Any]:
    """Mealie's version and group, cached 10 minutes."""
    data = _entry_data(hass) or {}
    cached = data.get("mealie_about")
    if cached and cached.get("url") == client.url and time.monotonic() - cached.get("at", 0) < 600:
        return cached
    about = await client.about()
    about.update({"url": client.url, "at": time.monotonic()})
    data["mealie_about"] = about
    return about


def _off(connection, msg_id) -> None:
    connection.send_result(msg_id, {"enabled": False})


# --- websocket ----------------------------------------------------------------------------------------------------------

@websocket_api.websocket_command({vol.Required("type"): "family_hub/mealie/status"})
@websocket_api.async_response
async def ws_status(hass, connection, msg) -> None:
    entry = _entry(hass)
    client = _client(hass)
    if client is None:
        _off(connection, msg["id"])
        return
    result = {"enabled": True, "beta": True, "url": client.url,
              "sync_mealplan": bool((entry.options or {}).get(CONF_MEALIE_SYNC_MEALPLAN))}
    try:
        about = await _about(hass, client)
        result.update({"version": about.get("version"), "group_slug": about.get("group_slug")})
    except MealieError as err:
        result["error"] = str(err)
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({vol.Required("type"): "family_hub/mealie/recipe", vol.Required("slug"): str})
@websocket_api.async_response
async def ws_recipe(hass, connection, msg) -> None:
    client = _client(hass)
    if client is None:
        _off(connection, msg["id"])
        return
    try:
        about = await _about(hass, client)
        raw = await client.recipe(msg["slug"])
        image = await client.image_data_url(str(raw.get("id") or ""))
        connection.send_result(msg["id"], {"enabled": True, "recipe": recipe_detail(client, raw, about.get("group_slug") or "home", about.get("major") or 2, image)})
    except MealieError as err:
        connection.send_result(msg["id"], {"enabled": True, "error": str(err)})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/mealie/search", vol.Required("query"): str})
@websocket_api.async_response
async def ws_search(hass, connection, msg) -> None:
    """Mealie's own search (names, descriptions, ingredients) - the Recipe Box adds what it finds to its own matches."""
    client = _client(hass)
    query = msg["query"].strip()
    if client is None or len(query) < 2:
        connection.send_result(msg["id"], {"enabled": client is not None, "slugs": []})
        return
    try:
        items = await client.recipes(search=query)
        connection.send_result(msg["id"], {"enabled": True, "slugs": [i.get("slug") for i in items if i.get("slug")][:500]})
    except MealieError as err:
        connection.send_result(msg["id"], {"enabled": True, "slugs": [], "error": str(err)})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/mealie/shopping_lists"})
@websocket_api.async_response
async def ws_shopping_lists(hass, connection, msg) -> None:
    client = _client(hass)
    if client is None:
        _off(connection, msg["id"])
        return
    try:
        connection.send_result(msg["id"], {"enabled": True, "lists": await client.shopping_lists()})
    except MealieError as err:
        connection.send_result(msg["id"], {"enabled": True, "lists": [], "error": str(err)})


@websocket_api.websocket_command({
    vol.Required("type"): "family_hub/mealie/add_to_list",
    vol.Required("list_id"): str,
    vol.Required("slug"): str,
    vol.Optional("scale"): vol.All(vol.Coerce(float), vol.Range(min=0.1, max=50)),
})
@websocket_api.async_response
async def ws_add_to_list(hass, connection, msg) -> None:
    """A recipe's ingredients onto a Mealie shopping list (scale = how many times the recipe)."""
    client = _client(hass)
    if client is None:
        _off(connection, msg["id"])
        return
    try:
        raw = await client.recipe(msg["slug"])
        await client.add_recipe_to_list(msg["list_id"], str(raw.get("id")), float(msg.get("scale") or 1))
        connection.send_result(msg["id"], {"enabled": True, "success": True})
    except MealieError as err:
        connection.send_result(msg["id"], {"enabled": True, "success": False, "error": str(err)})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/mealie/import_url", vol.Required("url"): str})
@websocket_api.async_response
async def ws_import_url(hass, connection, msg) -> None:
    """Saves a recipe link straight into Mealie (Mealie reads the page), then puts it in the Recipe Box."""
    client = _client(hass)
    if client is None:
        _off(connection, msg["id"])
        return
    url = msg["url"].strip()
    if not url.lower().startswith(("http://", "https://")):
        connection.send_result(msg["id"], {"enabled": True, "success": False, "error": "That isn't a web link."})
        return
    try:
        slug = await client.import_url(url)
        raw = await client.recipe(slug)
        about = await _about(hass, client)
        await sync_recipes_to_recipe_box(hass)
        connection.send_result(msg["id"], {"enabled": True, "success": True, "slug": slug, "name": raw.get("name") or slug,
                                           "link": client.recipe_link(slug, about.get("group_slug") or "home", about.get("major") or 2)})
    except MealieError as err:
        connection.send_result(msg["id"], {"enabled": True, "success": False, "error": str(err)})


@websocket_api.websocket_command({vol.Required("type"): "family_hub/mealie/sync_mealplan"})
@websocket_api.async_response
async def ws_sync_mealplan(hass, connection, msg) -> None:
    entry = _entry(hass)
    if _client(hass) is None or not (entry.options or {}).get(CONF_MEALIE_SYNC_MEALPLAN):
        connection.send_result(msg["id"], {"enabled": False})
        return
    result = await sync_mealplan(hass)
    connection.send_result(msg["id"], {"enabled": True, **result})


ALL_COMMANDS = (ws_status, ws_recipe, ws_search, ws_shopping_lists, ws_add_to_list, ws_import_url, ws_sync_mealplan)


def async_register_all(hass: HomeAssistant) -> None:
    for command in ALL_COMMANDS:
        websocket_api.async_register_command(hass, command)


# --- Recipe Box ---------------------------------------------------------------------------------------------------------

async def sync_recipes_to_recipe_box(hass: HomeAssistant) -> bool:
    """Every Mealie recipe in the Recipe Box, matched by Mealie id - adds and renames only, like Grocy's sync: the
    household's own rating, category, picture and notes are never touched, and nothing is deleted."""
    client = _client(hass)
    data = _entry_data(hass)
    if client is None or data is None or "recipes_store" not in data:
        return False
    try:
        about = await _about(hass, client)
        items = await client.recipes()
    except MealieError as err:
        _LOGGER.debug("Family Hub: Mealie recipe sync skipped: %s", err)
        return False
    store: Store = data["recipes_store"]
    stored = await store.async_load() or {}
    if not stored.get("migrated"):
        return False
    recipes = list(stored.get("recipes", []))
    by_id = {}
    by_slug = {}
    for r in recipes:
        if not isinstance(r, dict):
            continue
        if r.get("mealieId"):
            by_id[r["mealieId"]] = r
        if r.get("mealieSlug"):
            by_slug[r["mealieSlug"]] = r
        elif slug := slug_from_link(client.url, str(r.get("link") or "")):
            by_slug.setdefault(slug, r)
    changed = False
    for it in items:
        slug, name = it.get("slug"), str(it.get("name") or "").strip()
        if not slug or not name:
            continue
        link = client.recipe_link(slug, about.get("group_slug") or "home", about.get("major") or 2)
        # Mealie changes the slug on rename. Only use it to adopt older entries or when the API omits the id.
        recipe_id = it.get("id")
        existing = by_id.get(recipe_id)
        if existing is None:
            candidate = by_slug.get(slug)
            if candidate and (not recipe_id or not candidate.get("mealieId")):
                existing = candidate
        if existing is None:
            cats = it.get("recipeCategory") or []
            existing = {
                "uid": f"rcp_{uuid.uuid4().hex[:12]}", "description": str(it.get("description") or "")[:500],
                "rating": None, "grocyRecipeId": None,
                "category": (cats[0].get("name") if cats and isinstance(cats[0], dict) else "") or "",
                "image": client.image_url(str(it.get("id") or "")) if it.get("image") else "",
                "syncedAt": dt_util.utcnow().isoformat(),
            }
            recipes.append(existing)
        fields = {"name": name, "link": link, "mealieSlug": slug}
        if recipe_id:
            fields["mealieId"] = recipe_id
            by_id[recipe_id] = existing
        old_slug = existing.get("mealieSlug")
        if old_slug != slug and by_slug.get(old_slug) is existing:
            del by_slug[old_slug]
        by_slug[slug] = existing
        if any(existing.get(key) != value for key, value in fields.items()):
            existing.update(fields)
            changed = True
    if changed:
        await store.async_save({"recipes": recipes, "migrated": True})
    return changed


# --- meal plan ----------------------------------------------------------------------------------------------------------

def blocks_for_day(settings: dict[str, Any], day: date) -> list[str]:
    """Python twin of the calendar card's _getBlocksForDay: the meal blocks shown on one day."""
    blocks = [b for b in (settings.get("blocks") or ["Breakfast", "Lunch", "Dinner"]) if isinstance(b, str)]
    js_weekday = (day.weekday() + 1) % 7
    if blocks and settings.get("weekendBreakfast") and js_weekday in (0, 6) and not any("breakfast" in b.lower() for b in blocks):
        blocks.insert(0, "Breakfast")

    def add(names):
        for name in names or []:
            if isinstance(name, str) and len(blocks) < 10 and not any(b.lower() == name.lower() for b in blocks):
                blocks.append(name)

    add((settings.get("weekdayBlocks") or {}).get(str(js_weekday)))
    add((settings.get("dateBlocks") or {}).get(day.isoformat()))
    return blocks


def _type_for_block(name: str) -> Optional[str]:
    n = (name or "").strip().lower()
    return n if n in ENTRY_TYPES else None


def _sig(day: str, entry_type: str, what: str) -> str:
    return f"{day}|{entry_type}|{(what or '').strip().lower()}"


async def _links_store(hass: HomeAssistant, data: dict[str, Any]) -> Store:
    if "mealie_links_store" not in data:
        entry = _entry(hass)
        data["mealie_links_store"] = Store(hass, 1, f"family_hub_mealie_links_{entry.entry_id}")
    return data["mealie_links_store"]


# a run that would remove more than this many meals because one side came back empty is stopped (a list that's still
# loading, a Mealie hiccup) - see _looks_empty
MAX_REMOVALS_FROM_EMPTY = 2


async def sync_mealplan(hass: HomeAssistant, today: Optional[date] = None) -> dict[str, Any]:
    """One meal plan sync at a time: the regular poll and a dashboard edit can ask at once, and two runs side by side
    would both copy the same new meal."""
    data = _entry_data(hass)
    if data is None:
        return {"ran": False}
    lock = data.get("mealie_sync_lock")
    if lock is None:
        lock = data["mealie_sync_lock"] = asyncio.Lock()
    async with lock:
        return await _sync_mealplan(hass, today)


async def _sync_mealplan(hass: HomeAssistant, today: Optional[date] = None) -> dict[str, Any]:
    """Two-way sync between Family Hub's meal plan and Mealie's, for yesterday through four weeks ahead.

    Meals in a block named like a Mealie meal type (Breakfast, Lunch, Dinner, Side, Snack, Drink, Dessert) sync; other
    blocks stay Family Hub's own. A Family Hub meal linked to a Mealie recipe (its link is the recipe's Mealie page) goes
    over as that recipe, anything else as a note with the meal's name. Each pair is remembered by the Family Hub item and
    the Mealie entry id: a change on one side goes to the other (Family Hub wins if both changed), and removing one
    removes the other. Weekly repeats and leftovers stay Family Hub's own (only the day a meal is planned on syncs)."""
    client = _client(hass)
    data = _entry_data(hass)
    entry = _entry(hass)
    if client is None or data is None or not (entry.options or {}).get(CONF_MEALIE_SYNC_MEALPLAN):
        return {"ran": False}
    from . import _encode_dish_description
    settings = (await data["settings_store"].async_load() or {}) if data.get("settings_store") else {}
    entity = (settings.get("mealPlanEntity") or "").strip() or (entry.options or {}).get(CONF_MEAL_PLAN_ENTITY) or DEFAULT_MEAL_PLAN_ENTITY
    list_state = hass.states.get(entity)
    if not list_state or getattr(list_state, "state", "") in ("unavailable", "unknown"):
        return {"ran": False, "error": "the meal plan list isn't available"}
    today = today or dt_util.now().date()
    start, end = today - timedelta(days=SYNC_PAST_DAYS), today + timedelta(days=SYNC_DAYS_AHEAD)
    in_window = lambda d: bool(d) and start.isoformat() <= d <= end.isoformat()  # noqa: E731
    try:
        about = await _about(hass, client)
        mealie_entries = await client.mealplans(start.isoformat(), end.isoformat())
    except MealieError as err:
        return {"ran": False, "error": str(err)}
    group_slug, major = about.get("group_slug") or "home", about.get("major") or 2

    response = await hass.services.async_call("todo", "get_items", {"entity_id": entity, "status": ["needs_action", "completed"]},
                                              blocking=True, return_response=True)
    fh: dict[str, dict] = {}
    for it in ((response or {}).get(entity) or {}).get("items", []) or []:
        day = str(it.get("due") or "")[:10]
        if not in_window(day) or not it.get("uid"):
            continue
        try:
            payload = json.loads(it.get("description") or "{}")
        except (ValueError, TypeError):
            payload = {}
        if not isinstance(payload, dict):
            payload = {}
        name = str(it.get("summary") or "").strip()
        if not name or name == "Skipped":
            continue
        idx = int(payload.get("block") or 0)
        blocks = blocks_for_day(settings, date.fromisoformat(day))
        etype = _type_for_block(blocks[idx]) if 0 <= idx < len(blocks) else None
        slug = slug_from_link(client.url, payload.get("link") or "")
        fh[it["uid"]] = {"uid": it["uid"], "day": day, "type": etype, "name": name, "slug": slug, "payload": payload,
                         "sig": _sig(day, etype or "", slug or name)}
    me: dict[str, dict] = {}
    for m in mealie_entries:
        mid = str(m.get("id") or "")
        recipe = m.get("recipe") if isinstance(m.get("recipe"), dict) else {}
        etype = str(m.get("entryType") or "").lower()
        day = str(m.get("date") or "")[:10]
        if not mid or not in_window(day) or etype not in ENTRY_TYPES:
            continue
        slug = recipe.get("slug")
        name = str(recipe.get("name") or m.get("title") or "").strip()
        if not name:
            continue
        me[mid] = {"id": mid, "raw": m, "day": day, "type": etype, "slug": slug, "name": name, "recipe_id": m.get("recipeId"),
                   "sig": _sig(day, etype, slug or name)}

    store = await _links_store(hass, data)
    stored = await store.async_load() or {}
    links: dict[str, dict] = dict(stored.get("links") or {})
    # Safety stop: when every paired meal in the window is missing from ONE side at once, that side most likely didn't
    # load (not that someone cleared it) - don't mirror that as removals.
    in_window_links = [l for l in links.values() if in_window(str(l.get("fh") or "").split("|")[0])]
    fh_gone = sum(1 for uid, l in links.items() if uid not in fh and in_window(str(l.get("fh") or "").split("|")[0]))
    me_gone = sum(1 for l in links.values() if str(l.get("mealie_id")) not in me and in_window(str(l.get("mealie") or "").split("|")[0]))
    if len(in_window_links) > MAX_REMOVALS_FROM_EMPTY and (fh_gone == len(in_window_links) or me_gone == len(in_window_links)):
        _LOGGER.warning("Family Hub: Mealie meal plan sync stopped - every synced meal seems to be gone from %s at once, "
                        "which looks like it didn't load. Nothing was changed.", "Family Hub" if fh_gone == len(in_window_links) else "Mealie")
        return {"ran": False, "error": "one side looked empty - nothing changed"}
    counts = {"to_mealie": 0, "to_family_hub": 0, "removed": 0}
    recipe_ids: dict[str, str] = {}

    async def recipe_id_for(slug: Optional[str]) -> Optional[str]:
        if not slug:
            return None
        if slug not in recipe_ids:
            try:
                recipe_ids[slug] = str((await client.recipe(slug)).get("id") or "")
            except MealieError:
                recipe_ids[slug] = ""
        return recipe_ids[slug] or None

    async def push(f: dict, existing: Optional[dict]) -> Optional[dict]:
        rid = await recipe_id_for(f["slug"])
        if existing is not None:
            return await client.update_mealplan(existing, f["day"], f["type"], f["name"], rid)
        return await client.create_mealplan(f["day"], f["type"], f["name"], rid)

    def block_index(day: str, etype: str) -> Optional[int]:
        blocks = blocks_for_day(settings, date.fromisoformat(day))
        return next((i for i, b in enumerate(blocks) if b.strip().lower() == etype), None)

    async def write_fh(uid: Optional[str], m: dict, base_payload: Optional[dict] = None) -> Optional[str]:
        idx = block_index(m["day"], m["type"])
        if idx is None:
            return None
        link = client.recipe_link(m["slug"], group_slug, major) if m["slug"] else ""
        if base_payload is not None:
            payload = dict(base_payload, block=idx, link=link or base_payload.get("link") or "")
            desc = json.dumps(payload)
        else:
            desc = _encode_dish_description(description="", link=link, color="", block_index=idx)
        if uid:
            await hass.services.async_call("todo", "update_item", {"entity_id": entity, "item": uid, "rename": m["name"],
                                                                   "description": desc, "due_date": m["day"]}, blocking=True)
            return uid
        await hass.services.async_call("todo", "add_item", {"entity_id": entity, "item": m["name"], "description": desc,
                                                            "due_date": m["day"]}, blocking=True)
        after = await hass.services.async_call("todo", "get_items", {"entity_id": entity, "status": ["needs_action"]},
                                               blocking=True, return_response=True)
        for it in ((after or {}).get(entity) or {}).get("items", []) or []:
            if str(it.get("due") or "")[:10] == m["day"] and it.get("summary") == m["name"] and it.get("uid") not in fh and it.get("uid") not in links:
                return it.get("uid")
        return None

    try:
        # 1. pairs we already know
        for uid, link in list(links.items()):
            f, m = fh.get(uid), me.get(str(link.get("mealie_id")))
            if f and m:
                fh_changed, me_changed = f["sig"] != link.get("fh"), m["sig"] != link.get("mealie")
                if fh_changed:
                    if not f["type"]:
                        await client.delete_mealplan(m["id"])
                        links.pop(uid)
                        counts["removed"] += 1
                        continue
                    await push(f, m["raw"])
                    counts["to_mealie"] += 1
                    link.update({"fh": f["sig"], "mealie": _sig(f["day"], f["type"], f["slug"] or f["name"])})
                elif me_changed:
                    if await write_fh(uid, m, f["payload"]):
                        counts["to_family_hub"] += 1
                        link.update({"fh": m["sig"], "mealie": m["sig"]})
                me.pop(m["id"], None)
                fh.pop(uid, None)
            elif f and not m:
                if in_window(str(link.get("mealie") or "").split("|")[0]):
                    await hass.services.async_call("todo", "remove_item", {"entity_id": entity, "item": uid}, blocking=True)
                    counts["removed"] += 1
                links.pop(uid)
                fh.pop(uid, None)
            elif m and not f:
                if in_window(str(link.get("fh") or "").split("|")[0]):
                    await client.delete_mealplan(m["id"])
                    counts["removed"] += 1
                    me.pop(m["id"], None)
                links.pop(uid)
            else:
                if not in_window(str(link.get("fh") or "").split("|")[0]):
                    continue  # out of the window - keep the pair for later
                links.pop(uid)
        # 2. the same meal on both sides but not paired yet
        for uid, f in list(fh.items()):
            match = next((m for m in me.values() if m["day"] == f["day"] and m["type"] == f["type"]
                          and (m["slug"] and m["slug"] == f["slug"] or m["name"].lower() == f["name"].lower())), None)
            if match:
                links[uid] = {"mealie_id": match["id"], "fh": f["sig"], "mealie": match["sig"]}
                fh.pop(uid)
                me.pop(match["id"])
        # 3. new in Family Hub -> Mealie
        for uid, f in list(fh.items()):
            if not f["type"]:
                continue
            created = await push(f, None) or {}
            if created.get("id"):
                links[uid] = {"mealie_id": str(created["id"]), "fh": f["sig"], "mealie": _sig(f["day"], f["type"], f["slug"] or f["name"])}
                counts["to_mealie"] += 1
        # 4. new in Mealie -> Family Hub (only into a free slot)
        taken = {(f["day"], f["type"]) for f in fh.values() if f["type"]} | {
            (str(l.get("fh") or "").split("|")[0], str(l.get("fh") or "").split("|")[1] if "|" in str(l.get("fh") or "") else "") for l in links.values()}
        for m in list(me.values()):
            if (m["day"], m["type"]) in taken:
                continue
            uid = await write_fh(None, m)
            if uid:
                links[uid] = {"mealie_id": m["id"], "fh": m["sig"], "mealie": m["sig"]}
                taken.add((m["day"], m["type"]))
                counts["to_family_hub"] += 1
    except MealieError as err:
        await store.async_save({"links": links})
        return {"ran": True, "error": str(err), **counts}
    await store.async_save({"links": links})
    return {"ran": True, **counts}
