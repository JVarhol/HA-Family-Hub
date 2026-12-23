<h1 align="center">Family Hub</h1>

<p align="center">
<a href="https://github.com/JVarhol/HA-Family-Hub/releases/latest"><img src="https://img.shields.io/github/v/release/JVarhol/HA-Family-Hub?style=for-the-badge&color=5da3a6" alt="Release"></a>
<a href="https://github.com/JVarhol/HA-Family-Hub/issues"><img src="https://img.shields.io/github/issues/JVarhol/HA-Family-Hub?style=for-the-badge&color=e8604c" alt="Issues"></a>
<a href="https://github.com/JVarhol/HA-Family-Hub/blob/main/LICENSE"><img src="https://img.shields.io/github/license/JVarhol/HA-Family-Hub?style=for-the-badge&color=3fbf5f" alt="License"></a>
<a href="https://github.com/hacs/integration"><img src="https://img.shields.io/badge/HACS-Custom-41BDF5?style=for-the-badge&logo=homeassistantcommunitystore&logoColor=white" alt="HACS Custom Repository"></a>
</p>

<p align="center">
  A whole family-tablet dashboard for Home Assistant: calendar, meal planning,<br />
  chores, rewards, shopping lists, a screen for every age, and more, in one install.<br />
  Runs entirely on your own Home Assistant, no cloud or subscription.
</p>

<p align="center">
  <a href="#installation">Installation</a> · <a href="#a-look-around">Screenshots</a> · <a href="#features">Features</a> · <a href="#themes">Themes</a> · <a href="https://jvarhol.github.io/HA-Family-Hub/">Website &amp; docs</a> · <a href="https://jvarhol.github.io/HA-Family-Hub/docs/changelog">Changelog</a>
</p>

<p align="center">
  <img src="images/readme/hero-liquid-glass.webp" alt="The Family Week Calendar card in the Liquid Glass theme: a week of family events in colour-coded columns, with meals planned at the top of each day" width="100%" />
</p>

## A look around

### The family calendar

A week of everyone's calendars side by side, with breakfast, lunch and dinner planned at the top of each day. Switch between Week, Month, Planner and Agenda layouts, and tap any event to see details, edit it, duplicate it or turn it into a countdown.

<table>
  <tr>
    <td width="50%"><img src="images/readme/view-month.webp" alt="Month view in the HA Light theme" /><br /><sub><b>Month</b> (HA Light theme)</sub></td>
    <td width="50%"><img src="images/readme/view-planner.webp" alt="Planner view: one row per day, one column per person" /><br /><sub><b>Planner</b>: one row per day, one column per person</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="images/readme/view-agenda.webp" alt="Agenda view in the Liquid Glass Dark theme" /><br /><sub><b>Agenda</b>: a simple list, great for a narrow screen (Liquid Glass Dark)</sub></td>
    <td width="50%"><img src="images/readme/view-event.webp" alt="An event pop-up with reminders, a checklist and meal options" /><br /><sub><b>Event details</b>: reminders, checklists, edit and duplicate (Midnight)</sub></td>
  </tr>
</table>

<p align="center">
  <img src="images/readme/edit-mode.webp" alt="Edit mode: a strip above the calendar, and Duplicate and Delete buttons on each event and meal" width="100%" /><br />
  <sub><b>Edit mode</b>: drag things to another day or time, duplicate, delete, and copy last week's meals</sub>
</p>

### Right Now, at a glance

Who's home, what everyone is doing right now and what's next, either as its own card or built into the top of the calendar.

<p align="center">
  <img src="images/readme/calendar-right-now.webp" alt="The calendar with the Right Now bar along the top showing each person's current event and Home/Away status" width="100%" />
</p>

<p align="center">
  <img src="images/readme/card-rightnow.webp" alt="The Right Now card in the Liquid Glass Dark theme" width="100%" /><br />
  <sub><b>Right Now card</b>: presence, battery and any other sensor per person (Liquid Glass Dark)</sub>
</p>

### Chores, rewards and lists

<table>
  <tr>
    <td width="50%"><img src="images/readme/card-chores.webp" alt="The Chores board with a column per person" /><br /><sub><b>Chores</b>: a column per person, stars for every job, "Mark in progress"</sub></td>
    <td width="50%"><img src="images/readme/card-rewards.webp" alt="The Rewards card with star balances and a reward catalog" /><br /><sub><b>Rewards</b>: spend stars on rewards you set up (Blossom theme)</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="images/readme/card-todo.webp" alt="The To-Do Lists card showing groceries and errands" /><br /><sub><b>To-Do lists</b>: any Home Assistant to-do list, side by side (Slate)</sub></td>
    <td width="50%"><img src="images/readme/more-menu-popup.webp" alt="A Guest Wi-Fi pop-up with a QR code" /><br /><sub><b>Your own buttons</b>: e.g. a Guest Wi-Fi QR code, babysitter info or emergency contacts</sub></td>
  </tr>
</table>

**Daily chores**: load up the chores once and each person is dealt a few every day, a number of chores or a number of minutes, with gentle nudges that look different every time.

<p align="center">
  <img src="images/readme/chores-daily.webp" alt="The Chores card with daily chores: each person's chores for today, what's left in their bin with See and One more, and a Try this one nudge" width="100%" />
</p>

**Shopping lists**: every list is Shopping, Wish list, Event or Other, even lists from Bring! or OurGroceries. Shopping lists get − and + for how many, and saved lists you buy again and again.

<p align="center">
  <img src="images/readme/lists-types.webp" alt="One To-Do Lists card with a shopping list, an ordinary list, an event list, a wish list and a Grocy list" width="100%" /><br />
  <img src="images/readme/lists-saved.webp" alt="Saved lists: Weekly basics, Taco night and Costco run, shopping from one with ticks, editing one, and Clear list asking first" width="100%" />
</p>

### For the kids, and everyone else

Kid-friendly views of the Chores, Rewards and To-Do cards, with big pictures and big buttons, and **Companion**: a screen of their own by the bed or on their phone, with an ok-to-wake clock, their routines, their day, jobs, rewards, wish list, timers and room buttons. It works at any age: **Can't read yet** reads everything aloud, **Teen** and **Adult** get a checklist and a plain look, and **Care** gives a grandparent big words, their medicines and an I need help button.

<table>
  <tr>
    <td width="52%"><img src="images/readme/kid-chores.webp" alt="The Chores card's kid-friendly view: a big column per child with picture tiles, stars and their week" /><br /><sub><b>Kid-friendly Chores</b>: picture tiles, stars, streaks, goals and what they're saving for</sub></td>
    <td width="48%"><img src="images/readme/companion-morning.webp" alt="Companion showing the morning routine one step at a time: Get dressed, then Make bed" /><br /><sub><b>Companion</b>: the morning routine, one step at a time</sub></td>
  </tr>
</table>

<p align="center">
  <img src="images/readme/companion-ages.webp" alt="Companion four ways: a 4-year-old's routine as big pictures, a teen's checklist with what's next, a grandparent's Care screen with their next medicine and appointment, and a medicine reminder with a big Taken button" width="100%" /><br />
  <sub><b>Companion at any age</b>: Can't read yet, Teen, and Care with medicine reminders</sub>
</p>

### Holidays, breaks and birthdays

Mark a calendar as Holidays, Birthdays or Special days and its days become banners, with ages and years. Add your own spring break, work holidays and vacations, and say who's off school or work.

<p align="center">
  <img src="images/readme/family-breaks-week.webp" alt="A week with Fall break, a teacher workday for Leo and a work holiday for Dad as banners under the dates" width="100%" />
</p>

### Today card and phones

<table>
  <tr>
    <td width="40%"><img src="images/readme/card-today.webp" alt="The Today card in the HA Light theme" /><br /><sub><b>Today card</b>: today's events, meals and reminders, for any dashboard (HA Light)</sub></td>
    <td width="60%"><img src="images/readme/phone.webp" alt="The calendar on a phone in the Liquid Glass and HA Dark themes" /><br /><sub><b>On a phone</b>: the calendar stacks into one day at a time (Liquid Glass and HA Dark)</sub></td>
  </tr>
</table>

## Themes

Ten built-in themes, plus every theme you have installed in Home Assistant. Each screen can use its own theme, and the Theme Builder lets you make your own (colours, fonts, glass transparency and blur, background image).

<p align="center">
  <img src="images/readme/themes.webp" alt="The week view in all ten built-in themes: Soft, Slate, Meadow, Blossom, VaultTek, Midnight, HA Light, HA Dark, Liquid Glass and Liquid Glass Dark" width="100%" />
</p>

## Features

**Calendar**
- Week, Month, Planner and Agenda layouts, with a choice of how many days and rows to show.
- Any number of Home Assistant calendars. Each person gets a colour, a main calendar, and as many extra calendars as you like merged into their column.
- Add, edit, duplicate and delete events, including repeating events, on calendars that support it.
- Event reminders, checklists, countdowns, multi-person events, weather on each day, and an option to grey out past events.
- Edit mode: drag events, reminders, chores and meals to another day, drag an event to a new time or length, duplicate and delete in place, and copy last week's meals. Move an event to another calendar.
- Trips, visits and other events over several days are one bar across their days in Week and Month. Drag the end of the bar to change the last day.
- Say it instead of typing it: a 🎤 in Quick Add and Add event turns "Dentist Tuesday at 3 for Emma" into a filled-in event, using Home Assistant's own speech-to-text.
- Holiday, Birthday and Special days calendars as banners (with ages and years), your own holidays, breaks and vacations, and No school / No work days for everyone or just some people.
- Holiday Backgrounds: your own photos (up to 5, a different one each day) and a theme for a holiday's day, week or whole month.
- Tap an event's location for directions in Apple Maps, Google Maps or Waze, and tap links in an event's description.
- Delete just one of a repeating series, import .ics files, and merge an event that's on several people's calendars into one.
- Saved lists under events: the baseball bag list under every game, with fresh ticks each time.

**Meals and recipes**
- One to three meal blocks a day, recurring meals, whole-week templates, and suggestions from dishes you've made before.
- Leftovers on other days, even in a different meal: Monday's dinner can be Tuesday's lunch.
- A Meals card for a kitchen screen: the calendar's Meals view on its own, with the same editor, drag and drop and + button.
- Wish lists that pull in GoWish and Amazon lists, each folded into its own section, with claiming so gifts stay a surprise.

**Lists and shopping**
- Any Home Assistant to-do list (Local To-do, Bring!, OurGroceries and more), marked as Shopping, Wish list, Event or Other, with a search box to find them.
- Shopping lists get − and + for how many, saved lists you buy again and again (shop from one together, with ticks shared live), Clear ticked and Clear list.
- Descriptions under items, Grocy notes, and Woolworths prices in Australia.
- A searchable Recipe Box with ratings (search by ingredient too), and optional [Grocy](https://grocy.info) integration: a recipe viewer with servings scaling, recipe import from a link or pasted text, shopping lists and pantry tracking.
- [Mealie](https://mealie.io) (Beta, off until you turn it on): your Mealie recipes in the Recipe Box, ingredients onto a Mealie shopping list, recipe import straight into Mealie, and the meal plan synced both ways.

**Chores, rewards, goals and routines**
- Assigned, rotating or first-come chores that earn stars, a rewards catalog to spend them on, goals, and morning/afternoon/night routines.
- Nothing slips away unapproved: a chore or routine step nobody checked on the day waits for a grown-up (or approves itself, if you'd rather).
- Daily chores: each person is dealt a few chores a day (a number, or a number of minutes) from their own bin and the shared Chore Bin, with gentle nudges that change every time so they don't get tuned out.
- Rewards that only some people can get, rewards saved for later, kids asking for new rewards or for stars, and grown-ups claiming a reward for a child.
- Medicines for anyone: each dose in their routine to tick off, reminders, a notification when one is missed, and refill counts.
- Screen time with Google Family Link or Microsoft Family Safety: lock a phone until the jobs are done, and give screen time as a reward.
- Per-person permissions, Child and Kiosk accounts, people without a Home Assistant login (moved to one later with everything they have), and a "Just me" view for each person.
- Kid-friendly views of the Chores, Rewards and To-Do cards: big pictures and big buttons a child can use on their own.

**Companion: a screen for every age**
- One card for the screen by someone's bed or on their phone: an ok-to-wake clock, routines, their day, jobs, rewards, wish list, timers they can start, buttons for their room, messages from you and a comfort button. You choose which screens each person gets.
- Can't read yet (read aloud, two taps to finish, routines as big pictures, guided jobs like brushing teeth), Reads on their own, Teen and Adult (a checklist, a plain look, today at a glance), and Care for a grandparent (big words, appointments, medicines and an I need help button).
- Follows your Family Hub theme (or its own per screen), and works with E-ink screens and Accessibility settings.

**Right Now, Today and the More menu**
- Right Now shows each person's current and next event, Home/Away, and any sensors or switches you choose.
- Today shows today's events, meals and reminders in a small card.
- Add your own buttons to the More menu: pop-ups with text, photos, links and QR codes (Wi-Fi, contacts, links and more, including your UniFi network's own Wi-Fi QR code). A pop-up can be locked so only chosen people can open it.

**Timers and alarms**
- Timers and alarms that ring on screens, phones and speakers until someone stops them, a Timer log, and actions and events for your automations.

**For a wall tablet**
- Screen Saver with video, a camera feed or any web page (like an ImmichFrame or a shared photo album), and widgets (clock, weather, Next up and more) in one of 9 spots, full screen or any size you like.
- See-through cards, so an animated dashboard background (like lovelace-animated-background) shows behind them.
- E-ink screens and Accessibility (shapes and patterns for colour blindness, high contrast, text size, easy-to-read fonts, reduce motion, bigger buttons).
- Privacy Mode keeps events behind a PIN lock screen; Discreet Mode hides names and event text but keeps the colours and times.
- Kiosk PIN sign-in, so a shared tablet knows who is using it.

**Also**
- Notifications sent by Home Assistant itself, so they arrive whether or not a dashboard is open: event reminders, reminders, chore due dates and a Daily Digest.
- Settings backups every 12 hours, which you can download and restore.
- Entities for automations: who's home, no school / no work today and tomorrow, privacy mode, timers, and chores as to-do lists.
- Available in English, German, Spanish, French, Italian, Dutch, Polish and Portuguese (Brazil). Each person sees their own Home Assistant language, date format and 12/24-hour clock.

## Installation

Requires a few Home Assistant `todo.*` entities (for the recipe box, meal plan and reminders) and at least one `calendar.*` entity. See [Requirements](https://jvarhol.github.io/HA-Family-Hub/docs/requirements) in the docs.

### Option A: HACS (recommended)

Family Hub isn't in the default HACS store yet, so add it as a custom repository:

1. In Home Assistant, go to HACS → the ⋮ menu (top right) → **Custom repositories**, and add this repository's URL with category **Integration**, or use this one-click link:
   [![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=JVarhol&repository=HA-Family-Hub&category=integration)
2. Find **Family Hub** in HACS and click **Download**.
3. Restart Home Assistant.
4. Settings → Devices & Services → **Add Integration** → search for **Family Hub**, or use this link:
   [![Open your Home Assistant instance and start setting up a new integration.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=family_hub)

### Option B: Manual copy

1. Copy the `custom_components/family_hub` folder into your own `/config/custom_components/` (overwrite an existing install to update it).
2. Restart Home Assistant.
3. Settings → Devices & Services → **Add Integration** → search for **Family Hub**.
4. Add the card(s) you want to a dashboard. Each card has its own page under [Cards](https://jvarhol.github.io/HA-Family-Hub/docs/card-configuration) in the docs, with example YAML.

## Documentation

Everything else is on the **[Family Hub website](https://jvarhol.github.io/HA-Family-Hub/)**: a [getting-started guide](https://jvarhol.github.io/HA-Family-Hub/docs/intro), [installation](https://jvarhol.github.io/HA-Family-Hub/docs/installation), [requirements](https://jvarhol.github.io/HA-Family-Hub/docs/requirements), every feature in detail (starting with [the calendar](https://jvarhol.github.io/HA-Family-Hub/docs/features/calendar-and-layout)), [a page for every card](https://jvarhol.github.io/HA-Family-Hub/docs/card-configuration), [every setting](https://jvarhol.github.io/HA-Family-Hub/docs/settings-modal), [automations and entities](https://jvarhol.github.io/HA-Family-Hub/docs/features/automations-and-entities), [known limitations](https://jvarhol.github.io/HA-Family-Hub/docs/notes) and the [changelog](https://jvarhol.github.io/HA-Family-Hub/docs/changelog). The site has a search box, too.

Questions, ideas or want to show off your setup? Join the **[Family Hub discussion on Discord](https://discord.com/channels/330944238910963714/1543630448800960653)**.

Built to compete with commercial family-hub tablets (Skylight, Dragon Touch and others) while running entirely on your own Home Assistant.

<sub>Screenshots show sample data.</sub>

## License

Copyright (C) 2026 Bordello Labs.

Licensed under the GNU General Public License v3.0 (GPL-3.0); see [LICENSE](LICENSE) for the full text. You're free to use, study, modify, and redistribute this software, provided that any distributed copies (including modified versions) remain under the same license and keep their source available.
