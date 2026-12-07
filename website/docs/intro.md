---
title: Introduction
sidebar_position: 0
---

# Family Hub

Family Hub is a Home Assistant custom integration that bundles a whole family-tablet dashboard into one install: calendar, meal planning, chores, rewards, goals, routines, and more. It runs entirely on your own Home Assistant instance, with no cloud service required.

## Why Family Hub exists

For years, the idea was a nagging itch: put a digital calendar on the wall. Nothing wildly complex, just a clean display that actually shows what's going on in the family's lives. A magnetic chalkboard worked for a while, but swapping meal dates meant erasing and rewriting, historical planning was impossible, and the whole thing lived completely separate from the rest of the smart home.

Commercial smart displays like Skylight solve the display problem. They don't solve the price or the lock-in: often around $300 for an Android tablet running closed-source software you can't modify or extend, with no idea your lights, thermostat, or anything else in your home even exists. Paying that much for something you can't tinker with didn't make sense when Home Assistant was already running the rest of the house.

Family Hub is the Home Assistant-native answer: a **13-card ecosystem** built from the ground up for Home Assistant, modular and fully configurable, deployable across wall tablets, desktops, and phones. It's built to compete with commercial family-hub tablets (Skylight, Dragon Touch, Cozyla, Nori, and similar) while running entirely on infrastructure you already own and control.

![The Family Hub Week Calendar in Week view, with meals, weather and colored person pills](/img/screenshots/calendar-week.webp)

*The Family Hub Week Calendar on a 1280×800 wall tablet (demo household, made-up data).*

## What's included

- **Family Hub Week Calendar**: the centerpiece, a full-screen, tablet-friendly Week/Month calendar with per-day meal planning, a recipe box, weather, a countdown banner, and a Daily Digest.
- **Family Hub Today**: a small single-day companion card for any dashboard, sharing the main card's config automatically.
- **Right Now**: who's home, what everyone is doing right now, and what's next. Use it as its own card, or turn it on as a bar across the top (or down the side) of the calendar.
- **Chores, Rewards, Goals & Routines**: assignable/rotating/first-come chores with a star economy, a redeemable rewards catalog, one-off goals, and Morning/Afternoon/Night routine checklists. Chores, Rewards and To-Do Lists each have a [kid-friendly view](/docs/features/kid-friendly-views) with big pictures and big buttons. **Daily chores** deal each person a few chores a day (a number, or a number of minutes) from their own bin and the shared Chore Bin, with gentle nudges that look different every time so they don't get tuned out. See [Daily chores](/docs/features/chores-rewards-goals-routines#daily-chores).
- **Companion**: a screen of their own for anyone in the family, by their bed or on their phone: an ok-to-wake clock, their routines, their day, jobs, rewards, wish list, timers, room buttons and readings, messages from you and an "I need a hug" button. Pick how it works for each person: **Can't read yet** (everything read aloud, two taps to finish a job, routines as big pictures, guided jobs like brushing teeth), **Reads on their own**, **Teen** or **Adult** (a checklist, a plain grown-up look and today at a glance). For a grandparent, a **Care** account gets big words, their appointments, their medicines and an "I need help" button. See [Companion](/docs/cards/companion).
- **Medicines**: for anyone. Each dose shows up in their routine to tick off, with reminders on their Companion, a notification to you when a dose is missed, and a heads-up when it's time for a refill. Only they and the grown-ups can see them. See [Medicines](/docs/settings-modal).
- **To-Do Lists, Recipe Box & Pantry**: any Home Assistant to-do list (Local To-do, Bring!, OurGroceries and others), sorted into Shopping, Wish list, Event and Other lists. Shopping lists get − / + for how many, **saved lists** you buy again and again (which can also show under calendar events, like the baseball bag list under every game), and Woolworths prices in Australia. Plus a searchable recipe box, and pantry/grocery tracking via an optional [Grocy](https://grocy.info) connection. See [To-Do Lists](/docs/features/todo-lists-and-wishlists).
- **Active Timers & Screen Saver**: a household-wide timers board, plus an idle-triggered full-screen screen saver (video, camera feed, clock, weather, or photos).
- **Quick Add**: type or say one line, like "Soccer Tuesday 5pm for Emma" or "tacos for dinner Friday", and it lands in the right place. Works in the calendar and with Assist chat and voice. See [Quick Add](/docs/features/quick-add).
- **Screen time**: with Google Family Link or Microsoft Family Safety in Home Assistant, lock a child's phone while they do a chore or until today's jobs are done (only ever unlocking what Family Hub locked), give screen time as a reward, and show what's left. See [Screen Time](/docs/features/screen-time).
- **Holidays, birthdays and days off**: mark a calendar as Holidays, Birthdays or Special days and its days become banners, with ages and years; add your own spring break, work holidays and vacations, and say who's off school or work (Companion sleeps in, and there are entities for automations). See [Holidays and breaks](/docs/features/calendar-and-layout#holiday-calendars).
- **Everyone, even without a login**: Child and Kiosk accounts, PIN sign-in on a shared tablet, and people who don't have a Home Assistant login at all. See [People & Sign-in](/docs/features/people-and-logins).
- **Your own buttons**: add pop-ups to the calendar's More menu with text, photos, links and QR codes (guest Wi-Fi, including UniFi's own QR code, contacts and more), optionally locked to chosen people.
- **Accessibility and e-ink**: shapes and patterns for color blindness, high contrast, text size, easy-to-read fonts, reduce motion and bigger buttons, on every card, for the household or one device; and an [E-ink screen](/docs/features/eink-screens) setting for e-ink frames and tablets. See [Accessibility](/docs/features/accessibility).
- **Themes and languages**: 10 built-in themes (including Liquid Glass and two that match Home Assistant's own look), a Theme Builder for your own, and translations into English, German, Spanish, French, Italian, Dutch, Polish and Portuguese (Brazil). See [Theming](/docs/features/theming-and-more).

See [Calendar & Layout](/docs/features/calendar-and-layout) and the rest of the Features section in the sidebar for the full list, browse [all 13 cards](/docs/card-configuration), or jump straight to [Installation](/docs/installation).

## Status

Family Hub is in active beta development. Source, issue tracker, and releases all live on [GitHub](https://github.com/JVarhol/HA-Family-Hub). Come say hi, ask questions and share your setup in the [Family Hub discussion on Discord](https://discord.com/channels/330944238910963714/1543630448800960653) or the [Home Assistant Community thread](https://community.home-assistant.io/t/ha-family-hub-a-ha-focused-alternative-to-skylight-nori-cozyla-etc/1025747). Bugs and feature requests go on [GitHub Issues](https://github.com/JVarhol/HA-Family-Hub/issues).
