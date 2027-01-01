// jsdom test for the badge "In description" checkbox: a hide keyword checks
// event titles only, unless the badge also opts in to descriptions.
//
//   node test_hide_keyword_description.js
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

const CARDS = path.join(__dirname, "custom_components", "family_hub", "card");
const load = (name) => fs.readFileSync(path.join(CARDS, name), "utf8");

function check(cond, msg) {
  if (!cond) throw new Error("FAIL: " + msg);
}

const ENTITY = "calendar.person_a";
const EVENTS = [
  ["TitleTagged #HIDE", null],
  ["DescTagged", "bring snacks\n#Hide"],
  ["Untagged", "bring snacks"],
];

function makeHass(events = []) {
  return {
    states: {},
    language: "en",
    locale: { language: "en" },
    user: { id: "u1", is_admin: true, name: "Test" },
    callApi: async () => events,
    callWS: async () => ({}),
    callService: async () => ({}),
    connection: { sendMessagePromise: async () => ({}), subscribeEvents: async () => () => {} },
  };
}

async function makeCard(file, tag, events) {
  const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window;
  w.eval(load(file));
  const el = w.document.createElement(tag);
  w.document.body.appendChild(el);
  el.setConfig({ people: [{ entity: ENTITY, name: "Alex" }] });
  el.hass = makeHass(events);
  await new Promise((r) => setTimeout(r, 300));
  return { w, el };
}

function todayEvents() {
  const s = new Date();
  s.setHours(12, 0, 0, 0);
  const e = new Date(s);
  e.setHours(13);
  return EVENTS.map(([summary, description]) => ({ summary, description, start: { dateTime: s.toISOString() }, end: { dateTime: e.toISOString() }, uid: summary }));
}

const person = (hideDesc) => ({ entity: ENTITY, name: "Alex", color: "#336699", badges: [{ text: "", match: "", hideMatch: "#hide", hideDesc }] });

function checkShown(text, hideDesc, where) {
  check(!text.includes("TitleTagged"), where + ": a title match is always hidden");
  check(text.includes("DescTagged") === !hideDesc, where + ": a description match is hidden only when opted in (hideDesc=" + hideDesc + ")");
  check(text.includes("Untagged"), where + ": other events stay");
}

const scenarios = {
  async "every calendar view follows the checkbox"() {
    const { el } = await makeCard("family-week-calendar-card.js", "family-week-calendar-card");
    el._events = { [ENTITY]: todayEvents() };
    for (const hideDesc of [false, true]) {
      el._getPeople = () => [person(hideDesc)];
      for (const mode of ["week", "month", "split", "planner", "day"]) {
        el._viewMode = mode;
        el._weekOffset = 0;
        el._renderGrid();
        checkShown(el._root.querySelector(".grid").textContent, hideDesc, mode);
      }
    }
  },

  async "the Today and Right Now cards follow it too"() {
    for (const hideDesc of [false, true]) {
      const right = (await makeCard("family-right-now-card.js", "family-right-now-card", todayEvents())).el;
      right._getPeople = () => [person(hideDesc)];
      await right._fetchEvents();
      checkShown(right._personEvents[ENTITY].map((e) => e.summary).join("|"), hideDesc, "right now");

      const today = (await makeCard("family-today-card.js", "family-today-card", todayEvents())).el;
      today._getPeople = () => [person(hideDesc)];
      await today._fetchTodayEvents();
      checkShown(JSON.stringify(today._events || today._todayEvents), hideDesc, "today");
    }
  },

  async "the checkbox is off for existing badges and survives a save"() {
    const { el } = await makeCard("family-week-calendar-card.js", "family-week-calendar-card");
    const norm = (b) => el._normalizeBadges({ badges: [b] })[0].hideDesc;
    check(norm({ hideMatch: "#hide" }) === false, "off when the badge predates the setting");
    check(norm({ hideMatch: "#hide", hideDesc: true }) === true, "kept when set");

    el._settingsUserProfilesDraft = { u1: { badges: el._normalizeBadges({ badges: [{ hideMatch: "#hide" }] }) } };
    if (!el._root.querySelector(".notify-profile-own-calendar-badges")) {
      const box = el._root.ownerDocument.createElement("div");
      box.className = "notify-profile-own-calendar-badges";
      el._root.appendChild(box);
    }
    el._renderNotifyProfileBadges("u1");
    el._root.querySelector(".notify-profile-own-calendar-badges .person-badge-hide-desc").click();
    const saved = el._settingsUserProfilesDraft.u1.badges[0];
    check(saved.hideDesc === true && saved.digestHide === false, "ticking it changes only hideDesc");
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
  console.log(failed ? failed + " scenario(s) failed" : "all scenarios passed");
  process.exit(failed ? 1 : 0);
})();
