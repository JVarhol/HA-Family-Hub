// jsdom test for the screensaver widgets on a dashboard without the calendar card, where the controller shared by the
// Chores and Rewards cards shows the screensaver.
//
//   node test_screensaver_shared_widgets.js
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

const CARD_DIR = path.join(__dirname, "custom_components", "family_hub", "card");
const ENGINE = "family-screensaver-card.js";

function check(cond, msg) {
  if (!cond) throw new Error("FAIL: " + msg);
}

const settle = () => new Promise((r) => setTimeout(r, 100));

const WIDGETS = [
  { id: "w1", kind: "clock", anchor: "tl", size: "xl", color: "light", config: { type: "fh-clock", style: "digits", seconds: false, date: true, format: "24" } },
  { id: "w2", kind: "weather", anchor: "tr", size: "l", color: "light", config: { type: "fh-weather", entity: "weather.home", show: "days3" } },
  { id: "w3", kind: "nextup", anchor: "bl", size: "l", color: "light", config: { type: "fh-nextup", count: 3, calendars: [] } },
];

async function show(files, { widgets = WIDGETS, screenSaver = {}, hidden } = {}) {
  const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window;
  if (hidden) w.localStorage.setItem("familyCalendarScreenSaverHiddenWidgetIdsLocal", JSON.stringify(hidden));
  const created = [];
  w.loadCardHelpers = async () => ({
    createCardElement: (config) => {
      created.push(config.type);
      return w.document.createElement("div");
    },
  });
  files.forEach((f) => w.eval(fs.readFileSync(path.join(CARD_DIR, f), "utf8")));
  const settings = {
    screenSaver: { sourceType: "iframe", iframeUrl: "/saver", idleSeconds: 120, usersEnabled: { u1: true }, ...screenSaver },
    screenSaverWidgets: widgets,
  };
  const hass = {
    states: { "weather.home": { entity_id: "weather.home", state: "sunny", attributes: { temperature: 20 } } },
    language: "en",
    locale: { language: "en" },
    user: { id: "u1", is_admin: true, name: "Test" },
    callApi: async () => [],
    callWS: async () => ({}),
    callService: async () => ({}),
    connection: {
      sendMessagePromise: async (msg) => (msg.type === "family_hub/get_settings" ? { settings } : {}),
      subscribeEvents: async () => () => {},
      subscribeMessage: async () => () => {},
    },
  };
  const client = w.document.body.appendChild(w.document.createElement("div"));
  const controller = w.__familyHubScreenSaver;
  controller.registerClient(client, hass);
  await settle();
  controller._test.showScreenSaver();
  await settle();
  return { w, controller, client, created, overlay: controller._test.overlayEl };
}

const scenarios = {
  async "clock, weather and next up are drawn at their anchors"(card) {
    for (const files of [[card, ENGINE], [ENGINE, card]]) {
      const { overlay, created } = await show(files);
      check(created.length === 0, `no Lovelace card for a built-in widget, got ${created}`);
      check(overlay.querySelector(".z-tl .fh-ss-k-clock .fh-ss-time").textContent, "clock with a time, top left");
      check(overlay.querySelector(".z-tl .fh-ss-k-clock .fh-ss-date").textContent, "clock with a date");
      check(overlay.querySelector(".z-tr .fh-ss-k-weather"), "weather, top right");
      check(overlay.querySelector(".z-bl .fh-ss-k-nextup"), "next up, bottom left");
    }
  },

  async "a widget saved in the old format still shows its Lovelace card"(card) {
    const { overlay, created } = await show([card, ENGINE], { widgets: [{ id: "old", config: { type: "gauge", entity: "sensor.x" }, x: 60, y: 70, w: 30, h: 20 }] });
    check(created.join() === "gauge", `one gauge card, got ${created}`);
    check(overlay.querySelector(".z-br .fh-ss-k-card"), "placed bottom right");
  },

  async "widgets hidden on this device stay hidden"(card) {
    const { overlay } = await show([card, ENGINE], { hidden: ["w2"] });
    check(overlay.querySelector(".fh-ss-k-clock") && !overlay.querySelector(".fh-ss-k-weather"), "clock only");
  },

  async "night mode and shade options reach the widgets"(card) {
    const night = { enabled: true, start: "00:00", end: "23:59", dim: 40, red: true };
    const { overlay } = await show([card, ENGINE], { screenSaver: { night, scrim: false } });
    check(overlay.querySelector(".fh-ss-layer.night"), "red at night");
    check(overlay.querySelector(".fh-ss-veil").style.opacity === "0.6", "dimmed to 40%");
    check(!overlay.querySelector(".fh-ss-scrim").style.background, "no shade");
  },

  async "nothing is drawn without the widget engine"(card) {
    const { overlay, created } = await show([card]);
    check(overlay.style.display === "flex", "screensaver still shows");
    check(created.length === 0, `no error cards, got ${created}`);
  },

  async "leaving the dashboard removes the layer and a later start draws it again"(card) {
    const { w, controller, client } = await show([card, ENGINE]);
    controller.unregisterClient(client);
    check(!w.document.querySelector(".fh-ss-layer"), "layer removed");
    controller.registerClient(client);
    await settle();
    controller._test.showScreenSaver();
    check(w.document.querySelectorAll(".fh-ss-layer .fh-ss-k-clock").length === 1, "one clock again");
  },
};

(async () => {
  let failed = 0;
  for (const card of ["family-hub-chores-card.js", "family-hub-rewards-card.js"]) {
    for (const [name, fn] of Object.entries(scenarios)) {
      try {
        await fn(card);
        console.log(`ok   - ${card}: ${name}`);
      } catch (e) {
        failed++;
        console.log(`FAIL - ${card}: ${name}\n       ${e.message}`);
      }
    }
  }
  console.log(failed ? `${failed} scenario(s) failed` : "all scenarios passed");
  process.exit(failed ? 1 : 0);
})();
