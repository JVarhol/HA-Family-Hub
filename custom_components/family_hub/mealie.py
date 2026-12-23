"""Mealie (Beta, 2026.12.4): recipes, shopping lists, meal plan and recipe import through Mealie's own API.

Off unless switched on under Configure > Mealie (Beta), with the Mealie URL and an API token (Mealie > your profile >
API Tokens). Works with Mealie 1.x (``/api/groups/...``) and 2.x and later (``/api/households/...``): the version is
read once from ``/api/app/about``.

- Recipes: every Mealie recipe is in the Recipe Box (``mealieSlug``, link back to Mealie), kept in step by the same
  poll as Grocy's (only adds and renames, never deletes). The Recipe Viewer shows a Mealie recipe in the same shape as
  a Grocy one (``recipe_detail``). Searching the Recipe Box asks Mealie too (Mealie searches ingredients).
- Shopping: a recipe's ingredients go onto a Mealie shopping list (``add_recipe_to_list``).
- Import: a recipe link is saved straight into Mealie, which reads the page itself (``import_url``).
- Meal plan: see mealie_sync.py.

Everything is best-effort: a Mealie that's down or misconfigured gives an error result, never an exception into the
rest of Family Hub.
"""
from __future__ import annotations

import base64
import html
import logging
import re
from typing import Any, Optional

import aiohttp

from homeassistant.core import HomeAssistant
from homeassistant.helpers.aiohttp_client import async_get_clientsession

from .const import (
    CONF_MEALIE_ENABLED,
    CONF_MEALIE_TOKEN,
    CONF_MEALIE_URL,
    CONF_MEALIE_VERIFY_SSL,
)

_LOGGER = logging.getLogger(__name__)
TIMEOUT = aiohttp.ClientTimeout(total=15)
# Mealie's own meal types; a Family Hub meal block syncs when its name is one of these (case doesn't matter)
ENTRY_TYPES = ("breakfast", "lunch", "dinner", "side", "snack", "drink", "dessert")


class MealieError(Exception):
    pass


def options_of(entry: Any) -> dict[str, Any]:
    return dict(getattr(entry, "options", None) or {})


def enabled(entry: Any) -> bool:
    o = options_of(entry)
    return bool(o.get(CONF_MEALIE_ENABLED)) and bool((o.get(CONF_MEALIE_URL) or "").strip()) and bool((o.get(CONF_MEALIE_TOKEN) or "").strip())


class MealieClient:
    """One Mealie connection. ``base`` is the households/groups prefix for this Mealie's version."""

    _versions: dict[str, tuple[int, str]] = {}

    def __init__(self, hass: HomeAssistant, url: str, token: str, verify_ssl: bool = True, session: Any = None) -> None:
        self.hass = hass
        self.url = (url or "").strip().rstrip("/")
        self.token = (token or "").strip()
        self.session = session or (async_get_clientsession(hass) if verify_ssl else async_get_clientsession(hass, verify_ssl=False))

    @classmethod
    def from_entry(cls, hass: HomeAssistant, entry: Any) -> "MealieClient":
        o = options_of(entry)
        return cls(hass, o.get(CONF_MEALIE_URL) or "", o.get(CONF_MEALIE_TOKEN) or "", o.get(CONF_MEALIE_VERIFY_SSL, True) is not False)

    @property
    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self.token}", "Accept": "application/json"}

    async def request(self, method: str, path: str, *, json: Any = None, params: Optional[dict] = None, ok404: bool = False) -> Any:
        try:
            async with self.session.request(method, f"{self.url}{path}", headers=self._headers, json=json, params=params, timeout=TIMEOUT) as resp:
                if resp.status == 404 and ok404:
                    return None
                if resp.status in (401, 403):
                    raise MealieError("Mealie didn't accept the API token")
                if resp.status >= 400:
                    text = (await resp.text())[:200]
                    raise MealieError(f"Mealie answered {resp.status} for {path}: {text}")
                if resp.status == 204:
                    return None
                ctype = resp.headers.get("Content-Type", "")
                if "json" in ctype:
                    return await resp.json(content_type=None)
                return await resp.text()
        except MealieError:
            raise
        except Exception as err:  # noqa: BLE001
            raise MealieError(f"Couldn't reach Mealie: {err}") from err

    async def version(self) -> tuple[int, str]:
        """(major version, raw version) - cached per Mealie URL."""
        if self.url in self._versions:
            return self._versions[self.url]
        about = await self.request("GET", "/api/app/about")
        raw = str((about or {}).get("version") or "") if isinstance(about, dict) else ""
        m = re.search(r"(\d+)", raw)
        major = int(m.group(1)) if m else 2
        self._versions[self.url] = (major, raw)
        return major, raw

    async def base(self) -> str:
        major, _ = await self.version()
        return "/api/households" if major >= 2 else "/api/groups"

    async def about(self) -> dict[str, Any]:
        """Connection check: version and who the token belongs to."""
        major, raw = await self.version()
        me = await self.request("GET", "/api/users/self")
        me = me if isinstance(me, dict) else {}
        return {"version": raw, "major": major, "user": me.get("fullName") or me.get("username") or "",
                "group_slug": me.get("groupSlug") or "home"}

    def recipe_link(self, slug: str, group_slug: str = "home", major: int = 2) -> str:
        return f"{self.url}/g/{group_slug}/r/{slug}" if major >= 2 else f"{self.url}/recipe/{slug}"

    def image_url(self, recipe_id: str) -> str:
        return f"{self.url}/api/media/recipes/{recipe_id}/images/min-original.webp" if recipe_id else ""

    async def _paged(self, path: str, params: Optional[dict] = None, limit: int = 2000) -> list[dict]:
        out: list[dict] = []
        page = 1
        while len(out) < limit:
            data = await self.request("GET", path, params={**(params or {}), "page": page, "perPage": 200})
            items = (data or {}).get("items") if isinstance(data, dict) else data
            items = [i for i in (items or []) if isinstance(i, dict)]
            out.extend(items)
            total_pages = int((data or {}).get("total_pages") or (data or {}).get("totalPages") or 1) if isinstance(data, dict) else 1
            if page >= total_pages or not items:
                break
            page += 1
        return out

    async def recipes(self, search: str = "") -> list[dict]:
        params = {"orderBy": "name", "orderDirection": "asc"}
        if search:
            params["search"] = search
        return await self._paged("/api/recipes", params)

    async def recipe(self, slug: str) -> dict:
        data = await self.request("GET", f"/api/recipes/{slug}")
        if not isinstance(data, dict):
            raise MealieError("Recipe not found in Mealie")
        return data

    async def image_data_url(self, recipe_id: str, max_bytes: int = 3 * 1024 * 1024) -> Optional[str]:
        if not recipe_id:
            return None
        for name in ("min-original.webp", "original.webp"):
            try:
                async with self.session.get(f"{self.url}/api/media/recipes/{recipe_id}/images/{name}", headers=self._headers, timeout=TIMEOUT) as resp:
                    if resp.status != 200:
                        continue
                    body = await resp.read()
                    if not body or len(body) > max_bytes:
                        continue
                    ctype = resp.headers.get("Content-Type", "image/webp").split(";")[0]
                    return f"data:{ctype};base64,{base64.b64encode(body).decode()}"
            except Exception:  # noqa: BLE001
                continue
        return None

    async def shopping_lists(self) -> list[dict]:
        base = await self.base()
        return [{"id": i.get("id"), "name": i.get("name") or ""} for i in await self._paged(f"{base}/shopping/lists") if i.get("id")]

    async def add_recipe_to_list(self, list_id: str, recipe_id: str, scale: float = 1.0) -> None:
        base = await self.base()
        major, _ = await self.version()
        if major >= 2:
            try:
                await self.request("POST", f"{base}/shopping/lists/{list_id}/recipe",
                                   json=[{"recipeId": recipe_id, "recipeIncrementQuantity": scale}])
                return
            except MealieError as err:
                if not re.search(r"\b(404|405|422)\b", str(err)):
                    raise
        await self.request("POST", f"{base}/shopping/lists/{list_id}/recipe/{recipe_id}", json={"recipeIncrementQuantity": scale})

    async def import_url(self, url: str) -> str:
        """Saves the recipe at ``url`` into Mealie; returns its slug."""
        last: Optional[Exception] = None
        for path in ("/api/recipes/create/url", "/api/recipes/create-url"):
            try:
                slug = await self.request("POST", path, json={"url": url, "includeTags": True})
                slug = slug.strip().strip('"') if isinstance(slug, str) else (slug or {}).get("slug") if isinstance(slug, dict) else None
                if slug:
                    return slug
            except MealieError as err:
                last = err
                if not re.search(r"\b(404|405)\b", str(err)):
                    raise
        raise MealieError(str(last) if last else "Mealie couldn't import that link")

    async def mealplans(self, start: str, end: str) -> list[dict]:
        base = await self.base()
        return await self._paged(f"{base}/mealplans", {"start_date": start, "end_date": end})

    async def create_mealplan(self, day: str, entry_type: str, title: str = "", recipe_id: Optional[str] = None) -> dict:
        base = await self.base()
        body: dict[str, Any] = {"date": day, "entryType": entry_type, "title": title if not recipe_id else "", "text": ""}
        if recipe_id:
            body["recipeId"] = recipe_id
        data = await self.request("POST", f"{base}/mealplans", json=body)
        return data if isinstance(data, dict) else {}

    async def update_mealplan(self, existing: dict, day: str, entry_type: str, title: str = "", recipe_id: Optional[str] = None) -> dict:
        base = await self.base()
        body = {k: existing.get(k) for k in ("id", "groupId", "householdId", "userId", "text") if existing.get(k) is not None}
        body.update({"date": day, "entryType": entry_type, "title": title if not recipe_id else "", "recipeId": recipe_id})
        data = await self.request("PUT", f"{base}/mealplans/{existing['id']}", json=body)
        return data if isinstance(data, dict) else body

    async def delete_mealplan(self, mealplan_id: Any) -> None:
        base = await self.base()
        await self.request("DELETE", f"{base}/mealplans/{mealplan_id}", ok404=True)


# --- shapes --------------------------------------------------------------------------------------------------------------

def _num(v: Any) -> Optional[float]:
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    return f if f == f else None


def _fmt_qty(q: Optional[float]) -> str:
    if q is None or q == 0:
        return ""
    whole = int(q)
    frac = q - whole
    if abs(frac) < 1e-6:
        return str(whole)
    for value, sym in ((1 / 4, "¼"), (1 / 3, "⅓"), (1 / 2, "½"), (2 / 3, "⅔"), (3 / 4, "¾")):
        if abs(frac - value) < 0.01:
            return f"{whole}{sym}" if whole else sym
    return f"{q:.2f}".rstrip("0").rstrip(".")


def _duration(v: Any) -> str:
    s = str(v or "").strip()
    m = re.fullmatch(r"P(?:T)?(?:(\d+)H)?(?:(\d+)M)?", s)
    if m and (m.group(1) or m.group(2)):
        h, mi = int(m.group(1) or 0), int(m.group(2) or 0)
        return " ".join(x for x in (f"{h} hr" if h else "", f"{mi} min" if mi else "") if x)
    return s


def recipe_detail(client: MealieClient, r: dict, group_slug: str = "home", major: int = 2, image: Optional[str] = None) -> dict:
    """A Mealie recipe in the Recipe Viewer's shape (the same keys as a Grocy recipe from get_grocy_recipe_detail)."""
    ingredients = []
    group = ""
    disable_amount = bool((r.get("settings") or {}).get("disableAmount"))
    for ing in r.get("recipeIngredient") or []:
        if not isinstance(ing, dict):
            continue
        if ing.get("title"):
            group = str(ing.get("title")).strip()
        qty = _num(ing.get("quantity"))
        unit = ing.get("unit") if isinstance(ing.get("unit"), dict) else {}
        food = ing.get("food") if isinstance(ing.get("food"), dict) else {}
        note = str(ing.get("note") or "").strip()
        product = str(food.get("name") or "").strip()
        if disable_amount or (not product and not unit):
            text = str(ing.get("display") or ing.get("originalText") or note or "").strip()
            if not text:
                continue
            ingredients.append({"amount": "", "product": text, "note": "", "group": group, "amount_value": None, "unit_name": "",
                                "unit_name_plural": "", "variable_amount": "", "product_id": None, "qu_id": None,
                                "not_check_stock_fulfillment": True, "plain": True})
            continue
        unit_name = str(unit.get("abbreviation") if unit.get("useAbbreviation") and unit.get("abbreviation") else unit.get("name") or "").strip()
        unit_plural = str(unit.get("pluralName") or unit_name).strip()
        amount = " ".join(x for x in (_fmt_qty(qty), unit_plural if qty and qty > 1 else unit_name) if x)
        ingredients.append({"amount": amount, "product": product or note, "note": note if product else "", "group": group,
                            "amount_value": qty if qty else None, "unit_name": unit_name, "unit_name_plural": unit_plural,
                            "variable_amount": "", "product_id": None, "qu_id": None, "not_check_stock_fulfillment": True})
    parts = []
    desc = str(r.get("description") or "").strip()
    if desc:
        parts.append("<p>" + html.escape(desc).replace("\n", "<br>") + "</p>")
    steps = [s for s in (r.get("recipeInstructions") or []) if isinstance(s, dict) and str(s.get("text") or "").strip()]
    if steps:
        # the viewer's step list reads a "Preparation" section: <h4> section titles and one <p> per step
        parts.append("<p><strong>Preparation</strong></p>")
        for s in steps:
            title = str(s.get("title") or "").strip()
            if title:
                parts.append(f"<h4>{html.escape(title)}</h4>")
            parts.append("<p>" + html.escape(str(s.get("text") or "").strip()).replace("\n", "<br>") + "</p>")
    servings = _num(r.get("recipeServings")) or _num(re.sub(r"[^\d.]", "", str(r.get("recipeYield") or ""))) or 1
    return {
        "id": "mealie:" + str(r.get("slug") or ""),
        "source": "mealie",
        "mealie_id": r.get("id"),
        "slug": r.get("slug"),
        "name": str(r.get("name") or "").strip(),
        "description": "".join(parts),
        "prep_time": _duration(r.get("prepTime")),
        "cook_time": _duration(r.get("performTime") or r.get("cookTime")),
        "total_time": _duration(r.get("totalTime")),
        "servings": servings,
        "base_servings": servings,
        "link": client.recipe_link(str(r.get("slug") or ""), group_slug, major),
        "ingredients": ingredients,
        "image": image,
    }


def slug_from_link(base_url: str, link: str) -> Optional[str]:
    """The recipe slug in a Mealie recipe link ({url}/g/<group>/r/<slug> or {url}/recipe/<slug>), else None."""
    base = (base_url or "").strip().rstrip("/")
    link = (link or "").strip()
    if not base or not link.startswith(base + "/"):
        return None
    m = re.match(r"(?:g/[^/]+/r|recipe)/([^/?#]+)", link[len(base) + 1:])
    return m.group(1) if m else None
