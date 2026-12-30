// jsdom test for the screensaver clock's "Blinking colon" option, in both
// copies of the screensaver engine.
//
//   node test_screensaver_clock_blink.js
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

const CARDS = ["family-screensaver-card.js", "family-week-calendar-card.js"];

function check(cond, msg) {
  if (!cond) throw new Error("FAIL: " + msg);
}

function load(card) {
  const dom = new JSDOM("<!doctype html><body><div id=host></div></body>", { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  dom.window.eval(fs.readFileSync(path.join(__dirname, "custom_components", "family_hub", "card", card), "utf8"));
  return { w: dom.window, host: dom.window.document.getElementById("host"), engine: dom.window.FamilyHubScreensaver };
}

const widget = (kind, config) => ({ id: "w1", kind, config: { entity: "weather.home", ...config } });

function animation(card, kind, config) {
  const { w, host, engine } = load(card);
  const layer = engine.createLayer(host, {});
  layer.update({ widgets: [widget(kind, config)], hass: { states: {} } });
  layer.tick(); // the clock is redrawn every second
  const colon = layer.el.querySelector(".colon");
  check(colon, "colon is drawn");
  const style = w.getComputedStyle(colon);
  return style.animation || style.animationName || "";
}

function form(card, kind, config) {
  const { w, host, engine } = load(card);
  const editor = engine.createEditor(host, {});
  editor.draft = engine.normalizeWidget(widget(kind, config));
  const body = w.document.createElement("div");
  editor._renderForm(body);
  return { editor, body, box: body.querySelector('[data-c="blink"]') };
}

const scenarios = {
  "missing value and true blink"(card, kind) {
    check(/fhSsBlink/.test(animation(card, kind, {})), "missing value blinks");
    check(/fhSsBlink/.test(animation(card, kind, { blink: true })), "true blinks");
  },
  "false does not blink, also after a redraw"(card, kind) {
    check(!/fhSsBlink/.test(animation(card, kind, { blink: false })), "false has no animation");
  },
  "checkbox shows and saves the value"(card, kind) {
    const { editor, body, box } = form(card, kind, {});
    check(box && box.checked, "checked when the value is missing");
    box.checked = false;
    check(editor._readForm(body, false).config.blink === false, "unticking saves false");
    check(!form(card, kind, { blink: false }).box.checked, "unticked for false");
  },
};

let failed = 0;
for (const card of CARDS) {
  for (const kind of ["clock", "clockweather"]) {
    for (const [name, run] of Object.entries(scenarios)) {
      try {
        run(card, kind);
        console.log(`ok   - ${card} ${kind}: ${name}`);
      } catch (e) {
        failed++;
        console.log(`FAIL - ${card} ${kind}: ${name}\n       ${e.message}`);
      }
    }
  }
}
console.log(failed ? failed + " scenario(s) failed" : "all scenarios passed");
process.exit(failed ? 1 : 0);
