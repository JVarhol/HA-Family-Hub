// jsdom test for arming the screensaver idle timer from the settings poll.
//
//   node test_screensaver_idle_arm.js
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
const CARDS = [
  { tag: "family-week-calendar-card", config: { people: [{ entity: "calendar.person_a", name: "Alex" }] } },
  { tag: "family-hub-screensaver-card", file: "family-screensaver-card.js", config: {} },
];

function check(cond, msg) {
  if (!cond) throw new Error("FAIL: " + msg);
}

const settle = () => new Promise((r) => setTimeout(r, 100));

function makeHass(store, user) {
  return {
    states: {},
    language: "en",
    locale: { language: "en" },
    user,
    callApi: async () => [],
    callWS: async () => ({}),
    callService: async () => ({}),
    connection: {
      sendMessagePromise: async (msg) => (msg.type === "family_hub/get_settings" ? { settings: { screenSaver: { ...store } } } : {}),
      subscribeEvents: async () => () => {},
      subscribeMessage: async () => () => {},
    },
  };
}

async function makeCard(card, user) {
  const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window;
  w.eval(fs.readFileSync(path.join(CARD_DIR, card.file || card.tag + ".js"), "utf8"));
  const store = { sourceType: "iframe", iframeUrl: "/saver", idleSeconds: 120, usersEnabled: { u1: true } };
  const el = w.document.createElement(card.tag);
  w.document.body.appendChild(el);
  el.setConfig(card.config);
  el.hass = makeHass(store, user);
  await settle();
  return { w, el, store };
}

const USER = { id: "u1", is_admin: true, name: "Test" };

const scenarios = {
  async "arms on the next poll when the user was not known on the first load"(card) {
    const { el, store } = await makeCard(card, undefined);
    check(!el._screenSaverTimer, "not armed without a user");
    el.hass = makeHass(store, USER);
    await el._fetchSettings();
    check(el._screenSaverTimer, "armed once the user is known");
  },

  async "is armed again after the card was removed and re-added"(card) {
    const { w, el } = await makeCard(card, USER);
    check(el._screenSaverTimer, "armed after the first load");
    el.remove();
    check(!el._screenSaverTimer, "cleared while off the page");
    w.document.body.appendChild(el);
    await settle();
    await el._fetchSettings();
    check(el._screenSaverTimer, "armed after coming back");
  },

  async "a poll leaves a running countdown alone"(card) {
    const { el } = await makeCard(card, USER);
    const timer = el._screenSaverTimer;
    await el._fetchSettings();
    await el._fetchSettings();
    check(timer && el._screenSaverTimer === timer, "same timer after two polls");
  },

  async "a changed setting restarts the countdown"(card) {
    const { el, store } = await makeCard(card, USER);
    const timer = el._screenSaverTimer;
    store.idleSeconds = 300;
    await el._fetchSettings();
    check(el._screenSaverTimer && el._screenSaverTimer !== timer, "new timer for the new idle time");
  },

  async "a poll does not arm while the screensaver is showing"(card) {
    const { w, el } = await makeCard(card, USER);
    w.clearTimeout(el._screenSaverTimer);
    el._screenSaverTimer = null;
    el._showScreenSaver();
    await el._fetchSettings();
    check(!el._screenSaverTimer, "no countdown behind the overlay");
  },

  async "never arms for a login that is not enabled"(card) {
    const { el } = await makeCard(card, { ...USER, id: "u2" });
    await el._fetchSettings();
    check(!el._screenSaverTimer, "stays off");
  },
};

// The Chores and Rewards cards share one controller (window.__familyHubScreenSaver) instead of a timer per card. Its
// timer isn't exposed, so count the countdowns it starts.
async function makeController(file, user) {
  const dom = new JSDOM("<!doctype html><body></body>", { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window;
  w.eval(`window.__armed = 0; window.__polls = [];
    const st = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...a) => { if (ms === 120000) window.__armed++; return st(fn, ms, ...a); };
    const si = window.setInterval.bind(window);
    window.setInterval = (fn, ms, ...a) => { if (ms === 60000) window.__polls.push(fn); return si(fn, ms, ...a); };`);
  w.eval(fs.readFileSync(path.join(CARD_DIR, file), "utf8"));
  const store = { sourceType: "iframe", iframeUrl: "/saver", idleSeconds: 120, usersEnabled: { u1: true } };
  const client = {};
  w.__familyHubScreenSaver.registerClient(client, makeHass(store, user));
  await settle();
  const poll = async () => {
    w.__polls[w.__polls.length - 1]();
    await settle();
  };
  return { w, store, client, poll };
}

const controllerScenarios = {
  async "arms on the next poll when the user was not known on the first load"(file) {
    const { w, store, poll } = await makeController(file, undefined);
    check(w.__armed === 0, "not armed without a user");
    w.__familyHubScreenSaver.updateHass(makeHass(store, USER));
    await poll();
    check(w.__armed === 1, "armed once the user is known");
  },

  async "is armed again after leaving the dashboard and coming back"(file) {
    const { w, store, client } = await makeController(file, USER);
    check(w.__armed === 1, "armed after the first load");
    w.__familyHubScreenSaver.unregisterClient(client);
    w.__familyHubScreenSaver.registerClient(client, makeHass(store, USER));
    await settle();
    check(w.__armed === 2, "armed after coming back");
  },

  async "a poll leaves a running countdown alone"(file) {
    const { w, poll } = await makeController(file, USER);
    await poll();
    await poll();
    check(w.__armed === 1, "no new countdown after two polls");
  },
};

(async () => {
  let failed = 0;
  const run = async (label, arg, list) => {
    for (const [name, fn] of Object.entries(list)) {
      try {
        await fn(arg);
        console.log(`ok   - ${label}: ${name}`);
      } catch (e) {
        failed++;
        console.log(`FAIL - ${label}: ${name}\n       ${e.message}`);
      }
    }
  };
  for (const card of CARDS) await run(card.tag, card, scenarios);
  for (const file of ["family-hub-chores-card.js", "family-hub-rewards-card.js"]) await run(file, file, controllerScenarios);
  console.log(failed ? `${failed} scenario(s) failed` : "all scenarios passed");
  process.exit(failed ? 1 : 0);
})();
