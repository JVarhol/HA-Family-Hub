// jsdom test: To-Do Lists card - description in the Add item dialog and in the item row (issue #49).
//
//   node test_todo_description.js
//
// jsdom is not vendored; install it anywhere and point JSDOM_PATH at it if
// a plain require("jsdom") does not resolve.
const fs = require("fs");
const path = require("path");
let JSDOM;
try {
  ({ JSDOM } = require("jsdom"));
} catch (e) {
  ({ JSDOM } = require(process.env.JSDOM_PATH || "jsdom"));
}

const CARD = process.env.CARD || path.join(__dirname, "custom_components", "family_hub", "card", "family-hub-todo-card.js");
const src = fs.readFileSync(CARD, "utf8");

function check(cond, msg) {
  if (!cond) throw new Error("FAIL: " + msg);
}

// supported_features: CREATE 1 | DELETE 2 | UPDATE 4 | MOVE 8 | DUE_DATE 16 | DUE_DATETIME 32 | DESCRIPTION 64
const STATES = {
  "todo.shopping": { entity_id: "todo.shopping", state: "0", attributes: { friendly_name: "Shopping", supported_features: 1 | 2 | 4 | 64 } },
  "todo.plain": { entity_id: "todo.plain", state: "0", attributes: { friendly_name: "Plain", supported_features: 1 | 2 | 4 } },
  "todo.wishes": { entity_id: "todo.wishes", state: "0", attributes: { friendly_name: "Wishes", supported_features: 1 | 2 | 4 | 64 } },
};

function makeHass(calls) {
  return {
    states: STATES,
    language: "en",
    locale: { language: "en" },
    user: { id: "u1", is_admin: true, name: "Test" },
    callApi: async () => [],
    callWS: async () => ({ items: [] }),
    callService: async (domain, service, data, target) => {
      calls.push({ domain, service, data, target });
      return {};
    },
    connection: {
      sendMessagePromise: async () => ({}),
      subscribeEvents: async () => () => {},
    },
  };
}

async function makeCard(calls, config) {
  const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window;
  w.eval(src);
  const el = w.document.createElement("family-hub-todo-card");
  w.document.body.appendChild(el);
  el.setConfig(Object.assign({ entities: ["todo.shopping", "todo.plain", "todo.wishes"] }, config || {}));
  el.hass = makeHass(calls);
  await new Promise((r) => setTimeout(r, 300));
  // the wish list flag normally comes from the backend settings
  el._wishlistConfig = { "todo.wishes": { ownerUserId: "u1" } };
  el._grocyLists = [{ id: 5, name: "Market" }];
  return { w, el };
}

// Opens Add item, picks a list, and returns the panel plus a helper that fills and submits it
function openAdd(w, el, listKey) {
  el._openCreateModal();
  const panel = el._root.querySelector('[data-tab-panel="add"]');
  const sel = panel.querySelector(".f-list");
  sel.value = listKey;
  sel.dispatchEvent(new w.Event("change"));
  return panel;
}

function descLabel(panel) {
  const input = panel.querySelector(".f-description");
  return input ? input.closest("label") : null;
}

const scenarios = {
  async "Add item offers a description only for lists that support one"() {
    const { w, el } = await makeCard([], { include_grocy_shopping_lists: true, grocy_list_ids: [5] });
    let panel = openAdd(w, el, "todo.shopping");
    check(descLabel(panel), "Add item has a description field");
    check(!descLabel(panel).hidden, "shown for a list with SET_DESCRIPTION");
    panel = openAdd(w, el, "todo.plain");
    check(descLabel(panel).hidden, "hidden for a list without SET_DESCRIPTION");
    panel = openAdd(w, el, "grocy:5");
    check(descLabel(panel).hidden, "hidden for a Grocy list");
  },

  async "the typed description is sent with todo.add_item"() {
    const calls = [];
    const { w, el } = await makeCard(calls);
    const panel = openAdd(w, el, "todo.shopping");
    panel.querySelector(".f-summary").value = "Milk";
    panel.querySelector(".f-description").value = "  2 litres  ";
    panel.querySelector(".save-btn").click();
    await new Promise((r) => setTimeout(r, 50));
    const add = calls.find((c) => c.service === "add_item");
    check(add, "todo.add_item was called");
    check(add.data.item === "Milk" && add.data.description === "2 litres", "item and trimmed description sent, got " + JSON.stringify(add.data));
  },

  async "an empty description is not sent"() {
    const calls = [];
    const { w, el } = await makeCard(calls);
    const panel = openAdd(w, el, "todo.shopping");
    panel.querySelector(".f-summary").value = "Bread";
    panel.querySelector(".save-btn").click();
    await new Promise((r) => setTimeout(r, 50));
    const add = calls.find((c) => c.service === "add_item");
    check(add && !("description" in add.data), "no description key, got " + JSON.stringify(add && add.data));
  },

  async "on a wish list the description becomes the wish's note next to its link"() {
    const calls = [];
    const { w, el } = await makeCard(calls);
    const panel = openAdd(w, el, "todo.wishes");
    check(!descLabel(panel).hidden, "shown for a wish list");
    panel.querySelector(".f-summary").value = "Bike";
    panel.querySelector(".f-description").value = "red, 26 inch";
    panel.querySelector(".f-wishlist-link").value = "https://example.com/bike";
    panel.querySelector(".save-btn").click();
    await new Promise((r) => setTimeout(r, 50));
    const add = calls.find((c) => c.service === "add_item");
    const parsed = w._parseWishlistDescription(add.data.description);
    check(parsed.note === "red, 26 inch", "note kept, got " + JSON.stringify(parsed));
    check(parsed.link === "https://example.com/bike", "link kept, got " + JSON.stringify(parsed));
  },

  async "the item row shows the description"() {
    const { el } = await makeCard([]);
    const html = el._itemHtml("todo.shopping", { uid: "a", summary: "Milk", status: "needs_action", description: "2 litres" });
    check(/class="todo-item-description"[^>]*>2 litres</.test(html), "row shows the description, got " + html);
    const none = el._itemHtml("todo.shopping", { uid: "b", summary: "Bread", status: "needs_action" });
    check(!/todo-item-description/.test(none), "no empty description line");
  },

  async "the row shows only the plain text of a description carrying wish-list data"() {
    const { w, el } = await makeCard([]);
    // e.g. an item moved from a wish list to an ordinary list keeps its encoded description
    const description = w._buildWishlistDescription("for the party", { link: "https://example.com/x" });
    const html = el._itemHtml("todo.shopping", { uid: "c", summary: "Balloons", status: "needs_action", description });
    check(/class="todo-item-description"[^>]*>for the party</.test(html), "row shows the plain note, got " + html);
    check(!html.includes("example.com"), "no encoded wish-list data in the row");
  },

  async "a Grocy row shows its note"() {
    const { el } = await makeCard([], { include_grocy_shopping_lists: true, grocy_list_ids: [5] });
    const html = el._itemHtml("grocy:5", { uid: "7", summary: "Flour (1 kg)", status: "needs_action", note: "the organic one" });
    check(/class="todo-item-description"[^>]*>the organic one</.test(html), "Grocy note in the row, got " + html);
  },
};

(async () => {
  let failed = 0;
  for (const [name, fn] of Object.entries(scenarios)) {
    try {
      await fn();
      console.log("ok   - " + name);
    } catch (e) {
      failed++;
      console.log("FAIL - " + name + "\n       " + (e && e.message));
    }
  }
  if (failed) {
    console.log(failed + " scenario(s) failed");
    process.exit(1);
  }
  console.log("all passed");
  process.exit(0); // jsdom timers would keep node alive
})();
