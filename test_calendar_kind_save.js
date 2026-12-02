// jsdom test: Settings > Calendars "What this calendar holds" (Events /
// Holidays / Birthdays / Special days) must survive Save (issue #48).
//
//   node test_calendar_kind_save.js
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

const CARD = process.env.CARD || path.join(__dirname, "custom_components", "family_hub", "card", "family-week-calendar-card.js");
const src = fs.readFileSync(CARD, "utf8");

function check(cond, msg) {
  if (!cond) throw new Error("FAIL: " + msg);
}

const PEOPLE = [
  { entity: "calendar.person_a", name: "Alex" },
  { entity: "calendar.trash", name: "Trash pickup" },
  { entity: "calendar.school_breaks", name: "School breaks" },
  { entity: "calendar.birthdays", name: "Birthdays" },
  { entity: "calendar.public_holidays", name: "Public holidays" },
];

function makeHass(sent) {
  return {
    states: {},
    language: "en",
    locale: { language: "en" },
    user: { id: "u1", is_admin: true, name: "Test" },
    callApi: async () => [],
    callWS: async () => ({}),
    callService: async () => ({}),
    connection: {
      sendMessagePromise: async (msg) => {
        if (sent) sent.push(msg);
        return {};
      },
      subscribeEvents: async () => () => {},
    },
  };
}

async function makeCard(sent) {
  const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window;
  w.eval(src);
  const el = w.document.createElement("family-week-calendar-card");
  w.document.body.appendChild(el);
  el.setConfig({ people: PEOPLE });
  el.hass = makeHass(sent);
  await new Promise((r) => setTimeout(r, 300));
  return { w, el };
}

// Opens Settings > Calendars, picks a kind per row the way a click would, saves,
// and returns the people list sent with family_hub/set_settings.
async function saveWithKinds(kinds) {
  const sent = [];
  const { w, el } = await makeCard(sent);
  el._openSettingsToCalendars(false);
  await new Promise((r) => setTimeout(r, 50));
  const rows = [...el._root.querySelectorAll(".person-row")].filter((r) => r.querySelector("select.person-entity"));
  for (const row of rows) {
    const entity = row.querySelector("select.person-entity").value;
    if (!(entity in kinds)) continue;
    const sel = row.querySelector(".person-kind-select");
    check(sel, "row for " + entity + " has the kind picker");
    sel.value = kinds[entity];
    sel.dispatchEvent(new w.Event("change", { bubbles: true }));
  }
  await el._saveSettings();
  const msg = sent.filter((m) => m.type === "family_hub/set_settings").pop();
  check(msg, "Save sent family_hub/set_settings");
  return { el, people: msg.settings.people };
}

const scenarios = {
  async "the picked kind is saved for every special-days kind"() {
    const { people } = await saveWithKinds({
      "calendar.person_a": "",
      "calendar.trash": "special",
      "calendar.school_breaks": "holiday",
      "calendar.birthdays": "birthday",
    });
    const by = Object.fromEntries(people.map((p) => [p.entity, p]));
    check(by["calendar.trash"].kind === "special", "Special days saved, got " + JSON.stringify(by["calendar.trash"]));
    check(by["calendar.school_breaks"].holiday === true, "Holidays saved, got " + JSON.stringify(by["calendar.school_breaks"]));
    check(by["calendar.birthdays"].kind === "birthday", "Birthdays saved, got " + JSON.stringify(by["calendar.birthdays"]));
    check(by["calendar.person_a"].holiday === false && !("kind" in by["calendar.person_a"]), "Events stays an ordinary calendar, got " + JSON.stringify(by["calendar.person_a"]));
  },

  async "Events overrides the name guess"() {
    // "Public holidays" is guessed as a holiday from its name until someone picks a kind
    const { people } = await saveWithKinds({ "calendar.public_holidays": "" });
    const row = people.find((p) => p.entity === "calendar.public_holidays");
    check(row.holiday === false, "an explicit Events choice is saved as holiday:false, got " + JSON.stringify(row));
  },

  async "a profile's extra calendar keeps its saved kind through the next Save"() {
    const sent = [];
    const { el } = await makeCard(sent);
    // calendar.trash is only an extra calendar of a user profile, with Special days already saved for it
    el._settingsCache = {
      ...el._getSettings(),
      people: [{ entity: "calendar.person_a", name: "Alex" }, { entity: "calendar.trash", name: "Trash pickup", holiday: false, kind: "special" }],
      userProfiles: { u1: { primaryCalendar: "calendar.person_a", extraCalendars: ["calendar.trash"] } },
    };
    el._openSettingsToCalendars(false);
    await new Promise((r) => setTimeout(r, 50));
    const row = [...el._root.querySelectorAll(".person-row")].find((r) => r.querySelector("select.person-entity") && r.querySelector("select.person-entity").value === "calendar.trash");
    check(row, "Settings lists the extra calendar");
    check(row.querySelector(".person-kind-select").value === "special", "its picker shows the saved Special days, got " + JSON.stringify(row.querySelector(".person-kind-select").value));
    await el._saveSettings();
    const msg = sent.filter((m) => m.type === "family_hub/set_settings").pop();
    const saved = msg.settings.people.find((p) => p.entity === "calendar.trash");
    check(saved && saved.kind === "special", "Save keeps it, got " + JSON.stringify(saved));
  },

  async "a saved kind is read back as a special-days calendar"() {
    const { el, people } = await saveWithKinds({ "calendar.trash": "special" });
    el._settingsCache = { ...el._getSettings(), people };
    const trash = people.find((p) => p.entity === "calendar.trash");
    check(el._calendarKind(trash) === "special", "_calendarKind reads the saved row as special");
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
