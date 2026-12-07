---
title: Meals
description: The meal plan on its own card, like a photo frame's Meals page.
---

The meal plan on a card of its own (2026.12.2+), for a kitchen screen that should only show meals. It isn't a copy: it's the [calendar card](/docs/cards/family-week-calendar) locked to its **Meals** view, so everything in [Meal Planning](/docs/features/meal-planning) works the same here and stays in step with the calendar.

![The Meals card](/img/screenshots/meals-card.webp)

## YAML

```yaml
type: custom:family-hub-meals-card
title: Meals
```

## Options

| Option | Default | Description |
|---|---|---|
| `title` | `Meals` | Card title. |
| `hide_fab` | `false` | Hide the **+** button. |
| `fab_position` | `dashboard` | `dashboard` puts the **+** button in the dashboard's corner, `card` inside this card. |

Other calendar card options (like `theme_override`) work here too. It uses the household's meal plan, menu blocks, Recipe Box and Grocy settings; there's nothing to point it at.

## On the card

- The week's meals by day and menu block (Breakfast, Lunch, Dinner and any of your own). The arrows change week; **Today** jumps back.
- **Tap a meal** to edit it: recipe, sides, who's cooking, color, leftovers and **Repeat every week**. Tap an empty block to plan one.
- **Edit** mode drags meals between days and blocks.
- The **+** button has the meal items only: **Meal Suggestion**, **Meal Block** and **Recipe**.
- **More** keeps the meal tools: the Recipe Box, Suggestions, Templates and the Grocy shopping list. **Settings** is there too, since meal settings live in it.

The calendar parts are hidden: the view menu, the people filter, Right now, and calendar entries and reminders in the **+** menu.
