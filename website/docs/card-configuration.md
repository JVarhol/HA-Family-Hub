---
title: All Cards
sidebar_label: All Cards
description: Every Family Hub card, what it's for, and the options every card shares.
---

Family Hub ships **13 dashboard cards**. Add any of them from **Edit dashboard → Add card** and search "Family", or paste the YAML from each card's page. Every card has a visual editor, so YAML is optional.

| Card | Type | What it's for |
|---|---|---|
| [Family Hub Week Calendar](/docs/cards/family-week-calendar) | `custom:family-week-calendar-card` | The main card: Week/Month/Planner/Agenda calendar, meals, reminders, and **⚙️ Settings for all of Family Hub** |
| [Family Hub Today](/docs/cards/family-today) | `custom:family-today-card` | Today's events, meals and reminders, for a phone or a corner of any dashboard |
| [Right Now](/docs/cards/right-now) | `custom:family-right-now-card` | Who's home, what everyone is doing now, and what's next |
| [Companion](/docs/cards/companion) | `custom:family-hub-companion-card` | A child's own screen by their bed or on their phone: an ok-to-wake clock, routines step by step, their day, jobs, rewards, wish list, timers, room buttons and readings, messages |
| [Chores](/docs/cards/chores) | `custom:family-hub-chores-card` | The chore board, the Chore Bin, routines and star requests |
| [Rewards](/docs/cards/rewards) | `custom:family-hub-rewards-card` | Star balances, the reward catalog, suggestions and history |
| [Goals](/docs/cards/goals) | `custom:family-hub-goals-card` | One-off goals with progress and a reward |
| [To-Do Lists](/docs/cards/todo-lists) | `custom:family-hub-todo-card` | Your Home Assistant to-do lists as columns, wish lists, Grocy shopping lists |
| [Recipe Box](/docs/cards/recipe-box) | `custom:family-hub-recipe-box-card` | The Recipe Box ("Loved Dishes") pinned open as its own card |
| [Meals](/docs/cards/meals) | `custom:family-hub-meals-card` | The meal plan on its own: the calendar's Meals view, with its editor, drag and drop and **+** button |
| [My Pantry](/docs/cards/my-pantry) | `custom:family-hub-pantry-card` | Grocy stock, plus anything else you want to keep an eye on |
| [Active Timers](/docs/cards/active-timers) | `custom:family-hub-active-timers-card` | Every timer running in the house, and quick timers |
| [Screen Saver](/docs/cards/screen-saver) | `custom:family-hub-screensaver-card` | Brings the screen saver to a dashboard with no other Family Hub card |
| [Theme Selector](/docs/cards/theme-selector) | `custom:theme-selector-card` | A small gear that picks this device's theme |

:::tip Start with the calendar
Settings for the whole household live behind the **⚙️** on the **Family Hub Week Calendar** card, and it's the only place to change them. Add that card first, even on a dashboard you don't use much.
:::

## Options every card shares

| Option | Cards | Default | Description |
|---|---|---|---|
| `title` | all | the card's name | Card title. Left at its default, it's translated into each person's Home Assistant language. |
| `theme_override` | all except the calendar and Theme Selector | device theme | Pin this one card to a theme, whatever the device or household uses. In the visual editor: **Theme** → "Use device settings (default)" or any theme. Companion also has `companion`, its own warm colours. |
| `fab_position` | Calendar, Chores, Rewards, Goals, To-Do Lists | `dashboard` | Where the card's **+** button sits. See below. |

### The + button position

`dashboard` (the default) pins the card's **+** button to the bottom-right corner of the screen. When several Family Hub cards share a dashboard, their buttons stack neatly in that corner instead of sitting on top of each other.

`card` anchors the button to the bottom-right of **this card's own box** instead. Use it on a sections or grid dashboard where the card shares a row with other cards, so the button sits under the card it belongs to. A card-corner button leaves the shared stack, but the Chores and Rewards cards still hide the standalone Goals card's button when they already offer a Goal tab.

The calendar card can also hide its button entirely with `hide_fab` (see [Family Hub Week Calendar](/docs/cards/family-week-calendar)).

### Hiding the + button on Chores and Rewards

The easiest way: make a **Toggle** helper (Settings → Devices & services → Helpers) named **Chores Fab Enabled**, so it's `input_boolean.chores_fab_enabled`. When it's off, the Chores card hides its **+** button; when it's on (or there's no such helper), the button shows. The Rewards card uses **Rewards Fab Enabled** (`input_boolean.rewards_fab_enabled`) the same way. Turn them on and off with an automation or a schedule. Nothing to add to the card's YAML.

Or use `hide_add_button` in the card's YAML. It can be:

- `true`: always hidden.
- A helper such as `input_boolean.kids_mode`: hidden while it's on. Turn it on and off with an automation, a schedule helper or a button.
- A time window such as `"08:00-17:00"`: hidden between those times. A window can run past midnight (`"20:00-07:00"`).
- A list of these: hidden when any one of them matches.

```yaml
type: custom:family-hub-chores-card
hide_add_button:
  - "07:00-19:00"
  - input_boolean.kids_mode
```

A grown-up who logs in on the board with their PIN still gets the button. Grown-ups can also add chores and rewards from any other screen.

### Where card data lives

Most cards need no entities at all. Chores, Rewards, Goals, Routines, timers and the pantry's extra items all live in Family Hub's own storage. The calendar, Today and Recipe Box cards read and write Home Assistant `todo` lists (meal plan, reminders, recipes), and Family Hub creates the ones it needs automatically. See [Requirements](/docs/requirements).

Cards on a dashboard refresh their data every 60 seconds while they're open, and right away for changes made on that same screen.
