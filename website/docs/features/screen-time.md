---
title: Screen Time (Family Link & Family Safety)
description: Lock a child's phone while they do a chore or until today's jobs are done, give screen time as a reward, and show what's left - through Google Family Link or Microsoft Family Safety in Home Assistant.
---

Family Hub can work with a child's phone, tablet, Xbox or PC through two community integrations for Home Assistant
(2026.12.1):

- **Google Family Link** (Android phones and tablets, Chromebooks): [HAFamilyLink](https://github.com/noiwid/HAFamilyLink)
- **Microsoft Family Safety** (Windows, Xbox, and Android with the Microsoft app): [HAFamilySafety](https://github.com/noiwid/HAFamilySafety)

Install one (or both) in Home Assistant first. Family Hub finds them by itself, and everything on this page stays
hidden until one is installed. Family Hub never talks to Google or Microsoft itself: it uses the integration's own
switches and actions.

:::caution Unofficial
Both integrations use unofficial Google and Microsoft APIs, so a change on their side can stop something working until
the integration is updated. Their own pages explain the risks and the sign-in setup.
:::

## Link each child

**Settings → Users → their profile → 📱 Screen time.** Each service has a picker: **Same first name** (the default:
"Emma" in Family Hub is "Emma" in Family Link), the child by hand, or **Not linked**. A child can be linked on both
services.

![Screen time in a profile](/img/screenshots/screen-time-profile.webp)

- **Show screen time left**: minutes left today on their [Companion](/docs/cards/companion) screen, in the Rewards
  [kid view](/docs/features/kid-friendly-views) and on their [Right Now](/docs/cards/right-now) tile.
- **Lock their phone until today's jobs are done**: from the time you pick (3:00 PM by default), their devices lock while
  they still have open jobs for today, and unlock as soon as the last one is done.
- **Safety unlock after** (30 minutes to 4 hours, 2 hours by default): every lock Family Hub makes lets go after this,
  whatever happens, so a forgotten job never leaves a phone locked all night.

## Lock while a chore is done

In a chore's form, tick **🔒 Lock their phone while doing this** and pick when it unlocks:

- **They tap Done**
- **The timer runs out** (for a chore with a [timer](/docs/features/timers))
- **A grown-up approves it**

It locks when they start the chore's timer or tap **Mark in progress**. While it's locked, their Companion says
"🔒 Phone locked till it's done".

![The chore form](/img/screenshots/screen-time-chore.webp)

![Companion while the job is going](/img/screenshots/screen-time-companion.webp)

## Only what Family Hub locked

Family Hub only ever unlocks what it locked itself. A device that was already locked when Family Hub wanted to lock it
(bedtime, school time, a parent in the Family Link app) is left alone, and stays locked afterwards too.

A grown-up can unlock early from the Chores card: the person's column shows **🔒 Unlock** while Family Hub has their
phone locked. That also turns off "until today's jobs are done" for the rest of the day.

![Unlock on the Chores card](/img/screenshots/screen-time-unlock.webp)

## Screen time as a reward

In a reward's form (Rewards card → Manage catalog), tick **📱 Adds screen time on their phone** and set the
minutes. The time is added the moment they get the reward (or when a grown-up marks it done, if it needs one), and when
they use a saved one.

- **Family Link** adds a time bonus on each of their devices.
- **Family Safety** has no bonus, so Family Hub raises today's limit and puts it back the next day.

![The reward form](/img/screenshots/screen-time-reward.webp)

## For automations

Family Hub fires `family_hub_screen_time_event` with `type` `locked`, `unlocked`, `safety_unlock` or `time_added`, and
the `user_id`. A reward event (`family_hub_reward_event`) includes `screen_minutes` for a screen-time reward.
