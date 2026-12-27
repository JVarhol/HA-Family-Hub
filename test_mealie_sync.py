"""Recipe Box regression tests. Run with aiohttp and voluptuous installed."""
import sys
import unittest
from copy import deepcopy
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

# Load the real sync and websocket handler without installing Home Assistant.
modules = {"homeassistant" + suffix: MagicMock() for suffix in (
    "", ".core", ".components", ".components.calendar", ".components.calendar.const",
    ".components.http", ".components.http.auth", ".config_entries", ".const", ".helpers",
    ".helpers.aiohttp_client", ".helpers.dispatcher", ".helpers.entity", ".helpers.event",
    ".helpers.storage", ".loader", ".util",
)}
for component in ("sensor", "switch", "button", "number", "select", "text"):
    modules[f"homeassistant.components.{component}"] = MagicMock(**{component.title() + "Entity": object})
modules["homeassistant.components.http"].HomeAssistantView = object
modules["homeassistant.const"].__version__ = "2026.12.0"
ws = modules["homeassistant.components"].websocket_api
ws.websocket_command = lambda schema: lambda fn: fn
ws.async_response = lambda fn: fn
dt = modules["homeassistant.util"].dt
dt.utcnow = lambda: datetime.now(timezone.utc)
dt.parse_datetime = datetime.fromisoformat
with patch.dict(sys.modules, modules):
    from custom_components.family_hub import _ws_set_recipes, mealie_ws


class RecipeSync(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.store = AsyncMock()
        self.store.async_load.return_value = {"migrated": True, "recipes": []}
        self.hass = MagicMock()
        self.hass.data = {mealie_ws.DOMAIN: {"entries": {"test": {"recipes_store": self.store}}}}
        self.hass.config_entries.async_entries.return_value = [MagicMock(entry_id="test")]
        self.client = mealie_ws.MealieClient(self.hass, "https://mealie", "test", session=MagicMock())
        self.client.request = AsyncMock(return_value={})
        self.enterContext(patch.object(mealie_ws, "_client", return_value=self.client))

    async def sync(self, *items):
        self.client.request.return_value = {"items": items}
        self.store.async_save.reset_mock()
        changed = await mealie_ws.sync_recipes_to_recipe_box(self.hass)
        if changed:
            self.store.async_load.return_value = deepcopy(self.store.async_save.call_args.args[0])
        else:
            self.store.async_save.assert_not_awaited()
        return changed

    @property
    def recipes(self):
        return self.store.async_load.return_value["recipes"]

    async def test_rename_and_stale_card(self):
        await self.sync(dict(id="a", slug="soup", name="Soup"))
        old, = self.recipes
        old.update(rating=5, category="Lunch", image="local", notes="No salt")
        card = old.copy()
        card.pop("mealieId", None)
        renamed = dict(id="a", slug="stew", name="Stew")
        expected = dict(old, mealieId="a", mealieSlug="stew", name="Stew", link="https://mealie/g/home/r/stew")
        await self.sync(renamed)
        self.assertEqual(self.recipes, [expected])
        self.assertFalse(await self.sync(renamed))
        card["rating"] = 4
        await _ws_set_recipes(self.hass, MagicMock(), {"id": 1, "recipes": [card]})
        self.assertEqual(self.store.async_save.call_args.args[0]["recipes"], [dict(expected, rating=4)])

    async def test_legacy_and_missing_id(self):
        self.recipes.extend([dict(uid="1", mealieSlug="pie"), dict(uid="2", link="https://mealie/recipe/cake")])
        await self.sync(dict(id="a", slug="pie", name="Pie"), dict(id="b", slug="cake", name="Cake"))
        self.assertEqual([(r["uid"], r.get("mealieId")) for r in self.recipes], [("1", "a"), ("2", "b")])
        self.assertFalse(await self.sync(dict(slug="pie", name="Pie")))
        self.assertEqual(self.recipes[0]["mealieId"], "a")

    async def test_explicit_slug_takes_priority_over_link(self):
        manual = dict(uid="2", name="My copy", link="https://mealie/recipe/pie")
        self.recipes.extend([dict(uid="1", mealieSlug="pie"), manual.copy()])
        await self.sync(dict(id="a", slug="pie", name="Pie"))
        self.assertEqual(self.recipes[0].get("mealieId"), "a")
        self.assertEqual(self.recipes[1], manual)

    async def test_reused_slug_and_unmatched_legacy(self):
        self.recipes.extend([dict(uid="1", mealieSlug="pie", mealieId="a"), dict(uid="2", mealieSlug="old", name="Pie")])
        before = deepcopy(self.recipes)
        await self.sync(dict(id="b", slug="pie", name="Pie"))
        self.assertEqual(self.recipes[:2], before)
        self.assertEqual(self.recipes[2]["mealieId"], "b")


if __name__ == "__main__":
    unittest.main()
