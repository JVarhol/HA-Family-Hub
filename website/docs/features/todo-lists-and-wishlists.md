---
title: To-Do Lists & Wish Lists
sidebar_position: 9
---

The **To-Do Lists card** (`family-hub-todo-card`) is a separate, optional card: a themed, kanban-style board over your Home Assistant to-do lists. It doesn't store anything of its own; every list it shows is a real `todo.*` entity (or, optionally, one of Grocy's own shopping lists), read and written through the normal `todo` domain services Home Assistant already provides.

## Multiple lists as columns

![Two to-do lists side by side](/img/screenshots/todo-lists.webp)


Each list you add shows up as its own column: shopping lists, reminders lists, project lists, whatever `todo.*` entities you have. Pick which ones show (and in what order) from the card's **+** button → **List(s)** tab (no YAML editing needed after the card is placed). See [To-Do Lists card](/docs/cards/todo-lists). The board layout is adjustable too: stack 1 to 4 rows of columns, and optionally turn on "Fit to screen" so everything scales to fit without scrolling.

## Descriptions

An item's description shows under its name, smaller and greyed out, so a wall panel shows "Milk · 2 x 1 l" without opening each item (2026.12.1+). Links in it can be tapped. Long descriptions stop after two lines; tap the item for the whole thing.

The **+** button's **Add Item** tab has **Description (optional)** for lists that can hold one (Bring!, Local To-do, Google Tasks, CalDAV and others; it's hidden for lists that can't). On a Bring! list it becomes the item's specification, so the name stays "Milk" and Bring!'s own matching and icons keep working.

To show names only, turn on **Hide item descriptions** in the card's settings (`hide_descriptions: true`).

![A Bring! list with Milch 2 x 1 l, Äpfel 1 kg, Braeburn and Butter 250 g](/img/screenshots/todo-descriptions.webp)

## How many (- / + buttons) {#how-many}

On shopping lists each item has **−** and **+** buttons with the amount between them (2026.12.1+). Tap to change how many. The amount is kept the same way you'd type it: in the name ("Milk x3") if the item already has an x in its name or the list has no descriptions, otherwise as a number in the description. Back to 1 removes it. An item with a real note keeps the note and gets the x in its name.

**Shopping** is a list type. On the card's **List(s)** tab, every list has a type: **Shopping**, **Wish list**, **Event** or **Other**. Set it once and it's that type on every screen, with a tag on the list (SHOPPING, WISH LIST, EVENT). It works for lists other integrations make too: mark a Bring! or OurGroceries list as Shopping and it gets − / +, saved lists and prices. A list you haven't set is guessed: `todo.shopping_list`, or "shopping" or "groceries" in its name. Event lists come first (with 📅) when you attach an existing list to a calendar event. One card can still pick its own shopping lists with `shopping_lists`. To hide the − / + buttons, use `quantity_buttons: false`.

![One card with all five kinds of list: a shopping list, an ordinary list, an event list, a wish list and a Grocy list](/img/screenshots/todo-list-types.webp)

### Picking lists

The **List(s)** tab has a search box for all your lists, and groups you can open: **Shopping lists**, **Wish lists**, **Event lists**, **Other lists**, **Grocy lists** and **All lists**. Each shows how many of its lists are on this card. Tick a list to put it on the card, and change its type right there.

Grocy lists get − and + too. They change Grocy's own amount and keep its unit, so "Chicken breast (2 lb)" becomes "(3 lb)".

![The List(s) tab: a search box, then Shopping lists, Wish lists, Event lists, Other lists, Grocy lists and All lists, each list with its type](/img/screenshots/todo-lists-tab.webp)

## Saved lists

Saved lists are the lists you buy again and again: "Weekly basics", "Taco night", "Costco run". They're kept by Family Hub, so there's nothing to set up, and everyone in the house shares them. Tap **⋯** in the header of a shopping list or Grocy list (2026.12.1+):

- **📋 Saved lists** opens them. For each one:
  - **Add to (your list)** puts its items on the list. Anything already on the list is skipped. On a Grocy list, "Milk x2" is added as Milk with an amount of 2.
  - **Open & tick off** lets you shop straight from the saved list without changing your shopping list. The ticks are shared live, so two people in the store see each other's ticks. **Untick all** starts it fresh.
  - **Edit** changes the name and items (one per line, "Milk x2" for two), or deletes it. ▲ ▼ change the order.
- **💾 Save as a list** saves what's on the list now as a new saved list.
![The ⋯ menu on a shopping list: Saved lists, Save as a list, Clear ticked and Clear list](/img/screenshots/todo-shop-menu.webp)

![Saved lists: the list of saved lists, shopping from Taco night with 3 of 6 ticked, editing Weekly basics, and Clear list asking first](/img/screenshots/todo-saved-lists.webp)

- **Clear ticked** removes everything ticked off. **🧹 Clear list** empties the list. Both ask first.

A saved list can also show under calendar events, like a baseball bag list under every game. See [Saved lists on events](/docs/features/reminders-and-countdown).

To hide the ⋯ menu on a card, use `saved_lists: false`.

## Woolworths prices

If you're in Australia and have the **Woolworths prices** integration (`woolies`, installed separately in `custom_components/woolies`), the To-Do Lists card uses it on your shopping lists (2026.12.1+):

![A shopping list with a price on each item, a Special in red, Sam picking a product for the eggs, and About at Woolworths $21.10](/img/screenshots/todo-woolies.webp)

- **A price on each item**, times how many: "Milk x2" in the name, or just a number in the description ("6" bananas). Specials get 🔥.
- **About at Woolworths** under the list adds it up, with how many were priced, not found and on special.
- **Tap a price** to search Woolworths and tap the product you buy. It's remembered for that item on every screen, and its picture shows next to the item (tap it to open it on Woolworths). The item keeps its own name, so Bring! and other lists aren't affected. **Forget my choice** goes back to the best match.
- **🔒 Sam**: while someone is picking a product for an item, nobody else can.

![Picking a product for Milk: four Woolworths milks with their prices and price per litre](/img/screenshots/todo-woolies-pick.webp)

Prices show on `todo.shopping_list` and on any list with "shopping" or "groceries" in its name. To pick the lists yourself, set **Woolworths prices on these lists** in the card's settings (`woolies_lists`), or turn it off with `woolies: false`. Prices are asked again every half hour. If Woolworths doesn't answer, the list just shows no prices and keeps working.

## Drag and drop

Items can be dragged within a column to reorder them, or dragged onto a different column to move them to that list entirely; both update the real `todo.*` entity immediately (no separate save step). This works across however many rows your board layout uses.

## Wish Lists

A wish list is an ordinary Home Assistant to-do list that Family Hub shows as a gift list: each item gets a picture, a note and a link, and other people can quietly **claim** things so two people don't buy the same present. The person whose list it is never sees what's been claimed.

### Getting one

- **Everyone gets one automatically.** Adding someone under Settings → Users creates their own wish list (for example `todo.emma_wish_list`) and marks it as theirs. There's no switch to turn this off, and kiosk accounts don't get one. To use a list they already have instead, change **Their wish list** in their profile; that list is then marked as their wish list.
- **Any other list can be one too.** In the To-Do Lists card, **+** button → **List(s)** tab, tick **Wish list** next to it. Whoever ticks the box becomes the list's **owner**. Untick it to make it a normal list again.
- The wish-list mark belongs to the list, so every To-Do Lists card in the house shows it the same way. It doesn't change the list in Home Assistant.
- Add the list to a To-Do Lists card (List(s) tab) to see it. It gets a **Wish List** tag on its column.

### Adding items

The **+** button's **Add Item** tab (pick the wish list under **List**):

- **What do you need to do/get?**: the item's name.
- **Link** (optional): where to buy it. It shows as **🔗 View** on the item.
- **Image URL** (optional), or **Upload photo…** to take or pick a picture. Uploaded photos are shrunk to at most 1600 pixels and stored in Home Assistant's own image storage.

Tap an item later to change its name, note, link or picture. Items without a picture show a 🎁.

The link, picture and claim are saved inside the to-do item's description, so a wish list needs a to-do list that supports descriptions. Home Assistant's **Local To-do** lists do, and Family Hub's own wish lists are Local To-do lists.

### Linked GoWish and Amazon lists

If someone already keeps a wish list on **GoWish** or **Amazon**, link it to their
profile and everything on it shows up on their Family Hub wish list too, with its
picture, price and link. Their own wish list is where it goes, so claiming and
star values work on these wishes like on any other.

<img src="/HA-Family-Hub/img/screenshots/wishlist-linked-items.webp" alt="A wish list with wishes from GoWish and Amazon showing their pictures, prices and a GoWish or Amazon tag, next to one added by hand" width="460" />

To link one: Settings → Users → their profile → **Lists** → **Linked wish lists** →
**➕ Add a link**, paste the link and tap **Save**. A person can have as many links
as they like, from either site.

<img src="/HA-Family-Hub/img/screenshots/settings-linked-wishlists.webp" alt="Linked wish lists in a person's profile: a GoWish link and two Amazon links, each with how many wishes it has, or why it couldn't be read" width="460" />

- **GoWish:** in the GoWish app, open the list, tap **Share** and **Copy link**.
  Links that look like `gowish.com/s/…`, `gowish.com/share/…`, `gowish.com/wishlists/…` and a
  creator's `gowish.com/creator/…/wishlist/…` all work.
- **Amazon:** the list has to be **Public** (in Amazon: the list's **⋯** menu →
  **Manage list** → **Privacy: Public**). Copy its address
  (`amazon.com/hz/wishlist/ls/…`, any Amazon country) or the short
  `a.co/…` link from **Send list to others**. Things already bought from the list
  on Amazon are left out.
- **Staying up to date:** new wishes come in every 6 hours, and straight away
  when you save a new link. **↻ Sync now** checks again on the spot. A wish
  that's taken off GoWish or Amazon goes from here too, unless someone has
  already claimed it or tied a reward to it. Delete one here and it stays
  deleted. Prices and pictures follow the original; a name or note you change
  here is kept.
- Each link shows how many wishes it has, or why it couldn't be read (a private
  list, a deleted one, or Amazon asking for a robot check, which Family Hub
  simply tries again later).
- Remove a link and its wishes go from their list, except the claimed ones.
- Wishes added by hand are never touched.

#### Each linked list is its own section

A linked list can be a hundred wishes or more, so on the card each one folds up
into its own section under the wishes added by hand: **▸ 🎁 Christmas 112**.
Tap it to open or close it. The column's count still includes everything.

<img src="/HA-Family-Hub/img/screenshots/wishlist-sections.webp" alt="A wish list with two wishes added by hand, then folded-up sections: Christmas (112) and Birthday ideas (14)" width="640" />

Give each link a **Name** in the profile (like "Christmas" or "Lego"). With no
name, the section uses the list's own title from GoWish or Amazon, or
"GoWish list" / "Amazon list". Renaming doesn't need a sync.

### Full screen

**Double-tap a list's name** (or tap the **⤢** next to it) and the list fills the
screen, with its wishes in a grid. Everything works there: claiming, ticking off,
editing, and the **+** button, which adds to that list. Close it with **✕**, a tap
outside, or Back. This works for any list, not just wish lists.

![A wish list full screen: its wishes in a grid, with the Christmas section open](/img/screenshots/wishlist-full-screen.webp)

### Hiding prices

Turn on **Hide prices on wish lists** in the To-Do Lists card's settings
(`hide_prices: true`) and wish lists on that card show no prices. The prices are
kept, so turning it off brings them back. The kid view never shows prices.

### Claiming

- **Claim** on an item marks it as yours ("I'll get this one"). Everyone allowed to see claims then sees **Claimed by Dad**, and the button is greyed out for them.
- **Claimed by you – tap to release** lets you give it back. Only the person who claimed something can release it.
- **The owner never sees claims.** On their own list there are no Claim buttons and nothing shows as claimed, on any screen.
- **Who can claim and see claims** is the **See claim status** permission (Settings → Users → their profile → Permissions → Wish Lists). Without it, someone sees the list but no Claim buttons and no claims. People who were already in Family Hub when this permission arrived got it switched on; **anyone added since starts with it off**, so an admin needs to tick it for them. Admins always have it.
- **Kiosk accounts can never see claims**, even if the kiosk login is a Home Assistant admin, because anyone could be standing at a shared screen. To claim from a kiosk tablet, tap **🔒 Login** on the card and enter your Kiosk PIN: you then claim as yourself, with your own permission. Signed in as the kiosk itself, the card shows **Log in to claim**.

:::caution Claims can be seen outside Family Hub
Claims are stored in the item's description, so they're readable in Home Assistant's own To-do page and in the to-do list's raw data. Family Hub hides them; Home Assistant doesn't. If the owner uses Home Assistant's To-do page, they could spot a claim there.
:::

### Turning an item into a reward

Someone who can add rewards to the catalog (the **Add to catalog** permission, or an admin) sees **Add star value** on a wish-list item:

- Give it a star cost. The item now shows **⭐ cost** on the wish list, and a one-time reward with the same name appears in the Rewards catalog.
- Claiming it, from either place, **spends the stars** of whoever is signed in (or PIN-logged-in) and removes it from both the wish list and the catalog. If they don't have enough stars yet, nothing happens and it stays put.
- If the reward is deleted from the catalog, the item disappears from the wish list too.
- An item tied to a reward has no ordinary Claim button, since claiming it means earning it.

This works well for a child's list: put the things they're saving up for on their wish list, give each a star cost, and they can claim one once they've earned enough.

## Grocy shopping lists

When a Grocy instance is connected (Settings → Devices & Services → Family Hub → Configure → Grocy), the same board can also show Grocy's own shopping list(s) as columns alongside your ordinary `todo.*` lists, picked the same way, from the **+** button → List(s). These are read and written directly against Grocy, not mirrored into a `todo.*` entity.

- **Put Away**: checking off a Grocy shopping-list item offers a Put Away action that fuzzy-matches it against your actual Grocy products (the same matching approach used elsewhere in Family Hub for recipe ingredients), so a shopping-list row that was never explicitly linked to a product can still be added to your stock correctly.
- A Grocy item's **note** shows under its name, like a description (2026.12.1.1+). **Hide item descriptions** hides these too.
- Dragging items between a Grocy list and a regular `todo.*` list works the same as dragging between any two columns on the board.
