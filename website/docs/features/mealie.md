---
title: Mealie (Beta)
sidebar_position: 3
description: Your Mealie recipes in the Recipe Box, ingredients onto a Mealie shopping list, recipe import and two-way meal plan sync.
---

:::warning Beta
Mealie support is new (2026.12.4) and off until you switch it on. **Back up first**: with meal plan sync on, a change
or a removed meal on either side is copied to the other. Please report anything odd on
[GitHub](https://github.com/JVarhol/HA-Family-Hub/issues) or [Discord](https://discord.com/channels/330944238910963714/1543630448800960653).
:::

[Mealie](https://mealie.io) is a self-hosted recipe manager. Family Hub can use it alongside the Recipe Box, with or
without [Grocy](/docs/features/grocy-integration).

## Turning it on

1. In Mealie, open your profile → **API Tokens** and create a token.
2. In Home Assistant: **Settings → Devices & Services → Family Hub → Configure → Mealie (Beta)**.
3. Switch on **Enable Mealie (Beta)**, enter your **Mealie URL** (for example `http://homeassistant.local:9925`) and the token.
   Turn off **Check Mealie's security certificate** if your Mealie uses a self-signed one.
4. Choose whether to **Sync the meal plan both ways** (below), and submit. Family Hub checks it can reach Mealie before saving.

Works with Mealie 1.x and 2.x. The token stays in the integration and is never sent to a dashboard.

## What it does

- **Recipes**: every Mealie recipe shows up in the Recipe Box and in **Pick a Recipe**, and stays up to date (checked
  every 30 minutes). It opens in the Recipe Viewer with its ingredients, steps and servings scaling. The Recipe Box
  search looks through Mealie's ingredients too.
- **Shopping**: in the Recipe Viewer, **🛒 Add ingredients to this Mealie list** puts the recipe's ingredients on a
  Mealie shopping list you pick, scaled to the servings you chose.
- **Import**: in **Import a Recipe**, **🥕 Save straight to Mealie** hands the link to Mealie, which reads the page
  itself. The recipe then appears in the Recipe Box.
- **Meal plan sync** (its own switch): meals in blocks named Breakfast, Lunch, Dinner, Side, Snack, Drink or Dessert
  sync both ways, from yesterday to four weeks ahead.
  - A meal added, changed or removed on either side is added, changed or removed on the other.
  - If both sides changed the same meal, Family Hub's version wins.
  - Weekly repeating meals and leftover days stay Family Hub's own and aren't sent to Mealie.
  - If either side suddenly looks empty (Mealie down, a list unavailable), the sync stops instead of removing meals.
