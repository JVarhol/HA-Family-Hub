// jsdom test for the screensaver widgets' "Theme color" text color, in both
// copies of the screensaver engine.
//
//   node test_screensaver_theme_color.js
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

function check(cond, msg) {
  if (!cond) throw new Error("FAIL: " + msg);
}

function load(card, accent) {
  const dom = new JSDOM("<!doctype html><body><div id=card></div><div id=overlay></div></body>", { runScripts: "outside-only", pretendToBeVisual: true, url: "http://localhost/" });
  const w = dom.window;
  // jsdom has no canvas: a 1 x 1 one that understands #rrggbb
  w.HTMLCanvasElement.prototype.getContext = () => ({
    fillRect() {},
    getImageData() { return { data: [1, 3, 5].map((i) => parseInt(this.fillStyle.slice(i, i + 2), 16)) }; },
  });
  w.eval(fs.readFileSync(path.join(__dirname, "custom_components", "family_hub", "card", card), "utf8"));
  const host = w.document.getElementById("card");
  if (accent) host.style.setProperty("--fc-accent", accent);
  const layer = w.FamilyHubScreensaver.createLayer(w.document.getElementById("overlay"));
  const draw = (color) => {
    layer.update({ contextHost: host, hass: { states: {} }, widgets: [{ id: "w1", kind: "clock", color, config: {} }] });
    return layer.el.querySelector('[data-wid="w1"]').classList;
  };
  return { w, host, layer, draw };
}

const scenarios = {
  "theme uses the card's accent color and follows a theme change"(card) {
    const { host, layer, draw } = load(card, "#8f5a00");
    const cls = draw("theme");
    check(cls.contains("c-theme") && cls.contains("c-dark"), "dark accent gets the light shade");
    check(layer.el.style.getPropertyValue("--fh-ss-theme") === "#8f5a00", "accent reaches the overlay");
    host.style.setProperty("--fc-accent", "#ffe08a");
    layer.applyColors();
    check(cls.contains("c-theme") && !cls.contains("c-dark"), "light accent gets the dark shade");
    check(layer.el.style.getPropertyValue("--fh-ss-theme") === "#ffe08a", "new accent is used");
  },
  "other colors are unchanged"(card) {
    const { draw } = load(card, "#8f5a00");
    check(!draw("auto").contains("c-theme") && !draw("auto").contains("c-dark"), "auto");
    check(!draw("light").contains("c-theme") && !draw("light").contains("c-dark"), "light");
    check(!draw("dark").contains("c-theme") && draw("dark").contains("c-dark"), "dark");
  },
  "no theme yet falls back to automatic"(card) {
    check(!load(card, "").draw("theme").contains("c-theme"), "no theme class without an accent");
  },
  "the editor offers and saves it"(card) {
    const { w } = load(card, "#8f5a00");
    const engine = w.FamilyHubScreensaver;
    const editor = engine.createEditor(w.document.getElementById("overlay"), {});
    editor.draft = engine.normalizeWidget({ id: "w1", kind: "clock", config: {} });
    const body = w.document.createElement("div");
    editor._renderForm(body);
    const chip = body.querySelector('[data-color="theme"]');
    check(chip, "chip is there");
    chip.click();
    check(editor._readForm(body, false).color === "theme", "saved as theme");
  },
};

let failed = 0;
for (const card of ["family-screensaver-card.js", "family-week-calendar-card.js"]) {
  for (const [name, run] of Object.entries(scenarios)) {
    try {
      run(card);
      console.log(`ok   - ${card}: ${name}`);
    } catch (e) {
      failed++;
      console.log(`FAIL - ${card}: ${name}\n       ${e.message}`);
    }
  }
}
console.log(failed ? failed + " scenario(s) failed" : "all scenarios passed");
process.exit(failed ? 1 : 0);
