// FH-EINK START - source: tools/eink_kit.js, copied into each card by tools/sync_eink_kit.py
// 2026.11.1.16: E-ink screen and Accessibility for every card. Each card attaches with the bits that show a person's
// colour (dots, pills, avatars, tiles) and a little CSS of its own; this does the rest.
//  - E-ink screen (per device, from the calendar's Settings or ?fh_eink=...): black on white with outlines, no
//    shadows/blur/motion, each person's colour turned into the same pattern (black & white) or real ink (6 ink) the
//    calendar gives them, or a stronger version of it (Kaleido).
//  - Accessibility (household setting, settings.accessibility, with per-device overrides, like the rest of Settings):
//    Color vision (a shape and a pattern per person, not just a colour), High contrast (the black & white e-ink look on
//    any screen), Text size, Font (Atkinson Hyperlegible / Lexend, bundled), Reduce motion, Bigger buttons.
(function () {
if (window.__familyHubEink) return;
const MODES = ["bw", "color6", "kaleido"];
const PATTERNS = [
"linear-gradient(#000,#000)",
"repeating-linear-gradient(45deg,#000 0 3px,#fff 3px 6px)",
"radial-gradient(circle,#000 1.6px,#fff 1.9px) 0 0/6px 6px",
"repeating-linear-gradient(0deg,#000 0 2px,#fff 2px 5px)",
"repeating-linear-gradient(90deg,#000 0 2px,#fff 2px 4px)",
"repeating-linear-gradient(45deg,#000 0 1.5px,transparent 1.5px 5px),repeating-linear-gradient(-45deg,#000 0 1.5px,#fff 1.5px 5px)",
"repeating-conic-gradient(#000 0 25%,#fff 0 50%) 0 0/6px 6px",
"repeating-linear-gradient(-45deg,#000 0 6px,#fff 6px 10px)",
];
// Color vision: one shape per person, in the household's order (circle, square, diamond, hexagon, triangle, star,
// pentagon, cross) - used as a clip-path on their avatar/dot
const SHAPES = [
"circle(50% at 50% 50%)",
"inset(6% round 3px)",
"polygon(50% 0,100% 50%,50% 100%,0 50%)",
"polygon(25% 3%,75% 3%,100% 50%,75% 97%,25% 97%,0 50%)",
"polygon(50% 0,100% 95%,0 95%)",
"polygon(50% 0,61% 35%,98% 35%,68% 57%,79% 91%,50% 70%,21% 91%,32% 57%,2% 35%,39% 35%)",
"polygon(50% 0,100% 38%,82% 100%,18% 100%,0 38%)",
"polygon(33% 0,67% 0,67% 33%,100% 33%,100% 67%,67% 67%,67% 100%,33% 100%,33% 67%,0 67%,0 33%,33% 33%)",
];
const SHAPE_NAMES = ["circle", "square", "diamond", "hexagon", "triangle", "star", "pentagon", "cross"];
const INKS = [["red", "#d0201a", 0], ["yellow", "#f0c400", 50], ["green", "#1d8a3a", 130], ["blue", "#1a4fc0", 220]];
// a dashboard link can switch E-ink screen on for the device that opens it: ?fh_eink=bw|color6|kaleido|off
// (&fh_eink_tap=off) - for a frame showing only Today or Chores, where there's no calendar Settings to do it from
function fromUrl() {
try {
const q = new URLSearchParams(window.location.search);
const m = q.get("fh_eink");
if (m && (MODES.includes(m) || m === "off")) localStorage.setItem("familyHubEinkModeLocal", m);
const t = q.get("fh_eink_tap");
if (t === "on" || t === "off") localStorage.setItem("familyHubEinkTappableLocal", t);
} catch (e) {
}
}
fromUrl();
// ---- Accessibility ----
const A11Y = {
colorVision: ["familyHubA11yColorVisionLocal", ["off", "shapes"], "off"],
highContrast: ["familyHubA11yHighContrastLocal", ["off", "on"], "off"],
textScale: ["familyHubA11yTextScaleLocal", ["100", "125", "150", "175", "200"], "100"],
font: ["familyHubA11yFontLocal", ["theme", "legible", "dyslexia"], "theme"],
motion: ["familyHubA11yMotionLocal", ["device", "always", "off"], "device"],
bigButtons: ["familyHubA11yBigButtonsLocal", ["off", "on"], "off"],
};
function a11yClean(obj) {
const out = {};
Object.keys(A11Y).forEach((k) => {
const [, ok, def] = A11Y[k];
const v = obj && obj[k] !== undefined && obj[k] !== null ? String(obj[k]) : def;
out[k] = ok.includes(v) ? v : def;
});
return out;
}
function a11yHousehold() {
try {
const v = JSON.parse(localStorage.getItem("familyHubA11yHouseholdLocal") || "{}");
return a11yClean(v && typeof v === "object" ? v : {});
} catch (e) {
return a11yClean({});
}
}
// this device's own choices ("household" or nothing = follow the household)
function a11yDevice() {
const out = {};
Object.keys(A11Y).forEach((k) => {
try {
const v = localStorage.getItem(A11Y[k][0]);
if (v && v !== "household" && A11Y[k][1].includes(v)) out[k] = v;
} catch (e) {
}
});
return out;
}
function a11y() {
const v = Object.assign(a11yHousehold(), a11yDevice());
let reduce = v.motion === "always";
if (v.motion === "device") {
try {
reduce = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
} catch (e) {
}
}
v.reduceMotion = reduce;
return v;
}
function setHousehold(obj) {
const next = JSON.stringify(a11yClean(obj || {}));
let before = null;
try {
before = localStorage.getItem("familyHubA11yHouseholdLocal");
} catch (e) {
}
if (before === next) return;
try {
localStorage.setItem("familyHubA11yHouseholdLocal", next);
} catch (e) {
}
refreshAll();
}
// 2026.11.2.11: "Card background: See-through" (household settings.seeThroughBackground): the cards leave their own
// background empty so the dashboard's (an animated background, a wallpaper) shows through; never in e-ink/high contrast,
// nor while a card shows a photo of its own (the calendar's full-screen holiday photo sets fh-own-bg)
function seeThrough() {
try {
return localStorage.getItem("familyHubSeeThroughLocal") === "1";
} catch (e) {
return false;
}
}
function setSeeThrough(on) {
const next = on ? "1" : "";
let before = "";
try {
before = localStorage.getItem("familyHubSeeThroughLocal") || "";
} catch (e) {
}
if (before === next) return;
try {
localStorage.setItem("familyHubSeeThroughLocal", next);
} catch (e) {
}
refreshAll();
}
const SEE_THROUGH_CSS = `
:host([fh-see-through]:not([fh-own-bg])) ha-card { background-color: transparent !important; background-image: none !important; box-shadow: none !important; }
:host([fh-see-through]:not([fh-own-bg])) ha-card::before { display: none !important; }
`;
function applySeeThrough(host) {
const on = seeThrough() && mode() === "off";
if (on) host.setAttribute("fh-see-through", "");
else host.removeAttribute("fh-see-through");
const root = host.shadowRoot;
if (on && root && !root.querySelector("style[data-fh-see-through]")) {
const s = document.createElement("style");
s.setAttribute("data-fh-see-through", "");
s.textContent = SEE_THROUGH_CSS;
root.appendChild(s);
}
}
// every card loads the household settings itself; this reads the Accessibility part of them, at most every 5 minutes
let householdFetch = null, householdAt = 0;
function loadHousehold(hass) {
if (!hass || !hass.connection || householdFetch || Date.now() - householdAt < 5 * 60 * 1000) return;
householdFetch = hass.connection.sendMessagePromise({ type: "family_hub/get_settings" })
.then((r) => {
const s = r && r.settings;
if (s && typeof s === "object") {
setHousehold(s.accessibility || {});
setSeeThrough(s.seeThroughBackground === true);
}
})
.catch(() => {})
.then(() => {
householdFetch = null;
householdAt = Date.now();
});
}
let fontsAdded = false;
function ensureFonts() {
if (fontsAdded || !document.head) return;
fontsAdded = true;
const face = (family, file, weight, range) => `@font-face { font-family: "${family}"; font-style: normal; font-display: swap; font-weight: ${weight}; src: url("/family_hub_fonts/${file}.woff2") format("woff2"); unicode-range: ${range}; }`;
const LATIN = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";
const EXT = "U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+0304,U+0308,U+0329,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF";
const css = [];
[["FH Atkinson Hyperlegible", "atkinson-hyperlegible"], ["FH Lexend", "lexend"]].forEach(([family, file]) => {
[400, 700].forEach((w) => {
css.push(face(family, `${file}-latin-${w}-normal`, w, LATIN));
css.push(face(family, `${file}-latin-ext-${w}-normal`, w, EXT));
});
});
const st = document.createElement("style");
st.id = "family-hub-a11y-fonts";
st.textContent = css.join("\n");
document.head.appendChild(st);
}
// ---- E-ink ----
// the real E-ink screen setting of this device
function deviceMode() {
try {
const v = localStorage.getItem("familyHubEinkModeLocal");
return MODES.includes(v) ? v : "off";
} catch (e) {
return "off";
}
}
// the look: the device's E-ink screen, or High contrast (the black & white e-ink look on a normal screen)
function mode() {
const m = deviceMode();
if (m !== "off") return m;
return a11y().highContrast === "on" ? "bw" : "off";
}
function tappable() {
try {
return localStorage.getItem("familyHubEinkTappableLocal") !== "off";
} catch (e) {
return true;
}
}
function toHex(color) {
const c = String(color || "").trim().toLowerCase();
let m = c.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
if (m) return m[1].length === 3 ? "#" + m[1].split("").map((x) => x + x).join("") : c;
m = c.match(/^rgba?\(\s*(\d+)[ ,]+(\d+)[ ,]+(\d+)(?:[ ,/]+([\d.]+))?/);
if (!m) return null;
if (m[4] !== undefined && parseFloat(m[4]) < 0.5) return null;
return "#" + [m[1], m[2], m[3]].map((n) => (+n).toString(16).padStart(2, "0")).join("");
}
function hsl(hex) {
const r = parseInt(hex.slice(1, 3), 16) / 255, g = parseInt(hex.slice(3, 5), 16) / 255, b = parseInt(hex.slice(5, 7), 16) / 255;
const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
let h = 0, s = 0;
if (max !== min) {
const d = max - min;
s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
h *= 60;
}
return { h, s, l };
}
// the household's people colours in order, as the calendar last worked them out on this device
function household() {
try {
const v = JSON.parse(localStorage.getItem("familyHubEinkPeopleLocal") || "[]");
return Array.isArray(v) ? v.map((x) => toHex(x)).filter(Boolean) : [];
} catch (e) {
return [];
}
}
const seen = [];
let cache = { sig: "", map: {} };
function order() {
const list = household();
seen.forEach((c) => { if (!list.includes(c)) list.push(c); });
return list;
}
// where a colour sits in the household's order (new colours join the end, in the order they're seen)
function personIndex(hex) {
let list = order();
if (!list.includes(hex)) {
seen.push(hex);
list = order();
}
return list.indexOf(hex);
}
function mapFor(m) {
const list = order();
const sig = m + "|" + list.join(",");
if (cache.sig === sig) return cache.map;
const map = {};
const used = new Set();
list.forEach((c, i) => {
if (m === "bw") {
map[c] = PATTERNS[i % PATTERNS.length];
return;
}
const x = hsl(c);
const ranked = x.s < 0.12 ? [["black", "#000", 0]] : INKS.slice().sort((a, b) => {
const d = (k) => Math.min(Math.abs(x.h - k[2]), 360 - Math.abs(x.h - k[2]));
return d(a) - d(b);
}).concat([["black", "#000", 0]]);
const free = ranked.find((ink) => !used.has(ink[0]));
if (free) {
used.add(free[0]);
map[c] = `linear-gradient(${free[1]},${free[1]})`;
} else {
map[c] = `repeating-linear-gradient(45deg,${ranked[0][1]} 0 3px,#fff 3px 6px)`;
}
});
cache = { sig, map };
return map;
}
// the background a person's colour gets on this e-ink screen; null to leave it as it is
function background(color, m) {
m = m || mode();
if (m === "off") return null;
const hex = toHex(color);
if (!hex) return null;
const x = hsl(hex);
if (x.l > 0.94) return null; // white-ish: already fine
if (m === "kaleido") return `hsl(${Math.round(x.h)} ${Math.round(Math.min(1, Math.max(0.6, x.s * 1.6 + 0.15)) * 100)}% 58%)`;
if (!household().includes(hex) && !seen.includes(hex)) seen.push(hex);
return mapFor(m)[hex];
}
// Color vision: a person's shape, a darker shade of their colour (for the shape and the pattern) and their pattern in it
function darker(hex) {
const n = (i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.42);
return `rgb(${n(1)}, ${n(3)}, ${n(5)})`;
}
function cvFor(color) {
const hex = toHex(color);
if (!hex || hsl(hex).l > 0.94) return null;
const i = personIndex(hex);
const dark = darker(hex);
const pattern = PATTERNS[i % PATTERNS.length].replace(/#000/g, dark).replace(/#fff/g, "transparent");
return { shape: SHAPES[i % SHAPES.length], shapeName: SHAPE_NAMES[i % SHAPE_NAMES.length], dark, pattern, index: i };
}
const BASE_CSS = `
:host([eink]) > * { --fc-bg: #fff; --fc-card: #fff; --fc-card-opaque: #fff; --fc-card-menu: #fff; --fc-surface-alt: #fff; --fc-surface2: #fff; --fc-text: #000; --fc-text-secondary: #222; --fc-text-muted: #333; --fc-border: #000; --fc-accent: #000; --fc-accent-text: #fff; --fc-accent2: #000; --fc-accent3: #000; --fc-accent-soft: #fff; --fc-shadow: none; --fc-now: #000; --fc-now-text: #fff; --fc-glass-blur: 0px; --fc-bg-blur: 0px; --fc-bg-image: none; --fc-bg-overlay-image: none; --fc-danger: #000; }
:host([eink]) *, :host([eink]) *::before, :host([eink]) *::after { transition: none !important; animation: none !important; box-shadow: none !important; text-shadow: none !important; backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }
:host([eink]) ha-card { background: #fff !important; color: #000 !important; border: 2px solid #000 !important; border-radius: 8px !important; }
:host([eink]) button:not([data-fh-eink-dot]), :host([eink]) select, :host([eink]) input { border-color: #000 !important; }
:host([eink]) [data-fh-eink-dot] { outline: 1.5px solid #000; outline-offset: -1.5px; }
:host([eink="kaleido"]) [data-fh-eink-dot] { outline: none; }
:host([eink]) .confetti, :host([eink]) .confetti-piece, :host([eink]) .fh-confetti, :host([eink]) [class*="confetti"] { display: none !important; }
:host([eink]) .person-pill, :host([eink]) .pill { color: #000 !important; border: 2px solid #000 !important; }
:host([eink]) .person-pill *, :host([eink]) .pill * { color: #000 !important; }
:host([eink="bw"]) [data-fh-eink-strip], :host([eink="color6"]) [data-fh-eink-strip] { background: linear-gradient(90deg, transparent 0 10px, #fff 10px), var(--fh-eink-strip) !important; padding-left: 15px !important; color: #000 !important; border: 2px solid #000 !important; }
:host([eink="kaleido"]) [data-fh-eink-strip] { color: #000 !important; }
:host([eink]) button:disabled, :host([eink]) button[disabled] { background: #fff !important; color: #444 !important; border: 2px dashed #000 !important; opacity: 1 !important; }
:host([eink]) .person-pill.active-filter, :host([eink]) .pill.active { outline: 3px solid #000; outline-offset: 1px; }
:host([eink]) .person-pill.dimmed { opacity: 1 !important; border-style: dashed !important; }
:host([eink="bw"]) img, :host([eink="bw"]) .has-pic { filter: grayscale(1) contrast(1.3); }
:host([eink-static]) [class$="-fab"], :host([eink-static]) [class*="-fab "], :host([eink-static]) .fab { display: none !important; }
`;
// Accessibility styling every card shares (the calendar has the same rules for its own parts)
const A11Y_CSS = `
:host([a11y-cv]) [data-fh-cv-fill] { clip-path: var(--fh-cv-shape); border-radius: 0 !important; outline: none !important; min-width: 14px; min-height: 14px; }
:host([a11y-cv]) [data-fh-cv-strip] { background: linear-gradient(90deg, transparent 0 10px, var(--fh-cv-base) 10px), var(--fh-cv-pattern), var(--fh-cv-base) !important; padding-left: 15px !important; }
:host([a11y-cv]) [data-fh-cv-strip-avatar] .avatar:not(.has-pic), :host([a11y-cv]) [data-fh-cv-strip-avatar] .person-pill-avatar:not(.has-pic) { clip-path: var(--fh-cv-shape); border-radius: 0 !important; background: var(--fh-cv-dark) !important; color: #fff !important; }
:host([a11y-cv][eink]) [data-fh-cv-strip-avatar] .avatar:not(.has-pic), :host([a11y-cv][eink]) [data-fh-cv-strip-avatar] .person-pill-avatar:not(.has-pic) { background: #000 !important; border: none !important; }
:host([a11y-motion]) *, :host([a11y-motion]) *::before, :host([a11y-motion]) *::after { animation: none !important; transition: none !important; scroll-behavior: auto !important; }
:host([a11y-motion]) .confetti, :host([a11y-motion]) .confetti-piece, :host([a11y-motion]) [class*="confetti"] { display: none !important; }
:host([a11y-font="legible"]) > * { --fc-font-family: "FH Atkinson Hyperlegible", Verdana, sans-serif; font-family: "FH Atkinson Hyperlegible", Verdana, sans-serif !important; }
:host([a11y-font="dyslexia"]) > * { --fc-font-family: "FH Lexend", Verdana, sans-serif; font-family: "FH Lexend", Verdana, sans-serif !important; letter-spacing: 0.02em; word-spacing: 0.08em; }
:host([a11y-font]) button, :host([a11y-font]) input, :host([a11y-font]) select, :host([a11y-font]) textarea { font-family: inherit !important; letter-spacing: inherit; }
:host([a11y-scale]) > :not(style) { zoom: var(--fh-text-scale, 1); }
:host([a11y-scale]) * { -webkit-hyphens: auto; hyphens: auto; word-break: normal !important; overflow-wrap: break-word; }
:host([a11y-big]) button, :host([a11y-big]) select, :host([a11y-big]) [role="button"] { min-height: 46px; min-width: 46px; }
:host([a11y-big]) input[type="checkbox"], :host([a11y-big]) input[type="radio"] { width: 24px !important; height: 24px !important; }
:host([a11y-big]) [class$="-fab"], :host([a11y-big]) .fab { width: 72px !important; height: 72px !important; font-size: 34px !important; }
`;
const attached = new Map();
// what the kit changed on an element, so it can put it back when it's turned off
function restore(el) {
if (el.dataset.fhEinkSet === undefined) return;
el.dataset.fhEinkSet.split(",").filter(Boolean).forEach((prop) => el.style.removeProperty(prop));
if (el.dataset.fhEinkOrigBg) el.style.backgroundColor = el.dataset.fhEinkOrigBg;
const from = el.dataset.fhEinkFrom;
if (from && el.dataset.fhEinkOrig) {
if (from === "border") el.style.borderColor = el.dataset.fhEinkOrig;
else if (from.startsWith("--")) el.style.setProperty(from, el.dataset.fhEinkOrig);
}
["fhEinkFrom", "fhEinkMode", "fhEinkSet", "fhEinkOrig", "fhEinkOrigBg", "fhEinkStrip", "fhEinkDot", "fhCvFill", "fhCvStrip", "fhCvStripAvatar"].forEach((k) => delete el.dataset[k]);
}
function setProps(el, props) {
const names = [];
Object.keys(props).forEach((prop) => {
el.style.setProperty(prop, props[prop], prop.startsWith("--") ? "" : "important");
names.push(prop);
});
el.dataset.fhEinkSet = names.join(",");
}
// where a person's colour sits on an element: its background, its border, or a CSS variable (--person-color)
function colorOf(el, from) {
if (!from || from === "background") return el.style.backgroundColor;
if (from === "border") return el.style.borderTopColor || el.style.borderColor;
return el.style.getPropertyValue(from);
}
function recolor(host, st) {
const root = host.shadowRoot;
if (!root) return;
const m = mode();
const cv = a11y().colorVision === "shapes";
const key = m + (cv ? "+cv" : "");
const groups = [];
(st.opts.strip || []).forEach((sel) => groups.push([sel, "background", "strip"]));
(st.opts.stripFrom || []).forEach(([sel, from]) => groups.push([sel, from, "strip"]));
(st.opts.recolor || []).forEach((sel) => groups.push([sel, "background", "fill"]));
(st.opts.shapes || []).forEach((sel) => groups.push([sel, "background", "shape"]));
groups.forEach(([sel, from, kind]) => root.querySelectorAll(sel).forEach((el) => {
if (m === "off" && !cv) return restore(el);
if (kind !== "strip" && (el.classList.contains("has-pic") || /url\(/.test(el.style.backgroundImage || ""))) return;
const orig = el.dataset.fhEinkOrig !== undefined ? el.dataset.fhEinkOrig : colorOf(el, from);
if (!orig) return;
if (el.dataset.fhEinkOrig === orig && el.dataset.fhEinkMode === key) return;
const bg = m !== "off" && kind !== "shape" ? background(orig, m) : null;
const c = cv ? cvFor(orig) : null;
if (!bg && !c) {
if (el.dataset.fhEinkSet !== undefined) restore(el);
return;
}
if (el.dataset.fhEinkSet !== undefined) restore(el);
el.dataset.fhEinkOrig = orig;
el.dataset.fhEinkMode = key;
el.dataset.fhEinkFrom = from;
if (from === "background") el.dataset.fhEinkOrigBg = orig;
const props = {};
if (c) {
props["--fh-cv-shape"] = c.shape;
props["--fh-cv-dark"] = c.dark;
}
if (bg) {
if (kind === "fill") {
el.dataset.fhEinkDot = "1";
props.background = bg;
} else if (m === "kaleido") {
// a colour tablet keeps the person's colour, stronger: as the fill it was, or as the border/variable it came from
el.dataset.fhEinkStrip = "1";
if (from === "background") props.background = bg;
else if (from === "border") props["border-color"] = bg;
else props[from] = bg;
} else {
el.dataset.fhEinkStrip = "1";
props["--fh-eink-strip"] = bg;
}
}
if (c && (kind === "fill" || kind === "shape")) el.dataset.fhCvFill = "1";
if (c && kind === "strip" && !bg) {
// a strip down the left in the person's own pattern, over the colour the element already had
el.dataset.fhCvStrip = "1";
props["--fh-cv-pattern"] = c.pattern;
props["--fh-cv-base"] = from === "background" ? orig : `color-mix(in srgb, ${orig} 16%, white)`;
}
if (c && kind === "strip") el.dataset.fhCvStripAvatar = "1";
setProps(el, props);
}));
}
function applyA11y(host) {
const v = a11y();
const set = (name, on, value) => (on ? host.setAttribute(name, value === undefined ? "" : value) : host.removeAttribute(name));
set("a11y-cv", v.colorVision === "shapes");
set("a11y-motion", v.reduceMotion || deviceMode() !== "off");
set("a11y-big", v.bigButtons === "on");
set("a11y-font", v.font !== "theme", v.font);
set("a11y-scale", v.textScale !== "100");
if (v.textScale !== "100") host.style.setProperty("--fh-text-scale", String(parseInt(v.textScale, 10) / 100));
else host.style.removeProperty("--fh-text-scale");
if (v.font !== "theme") ensureFonts();
return v;
}
function anyA11y(v) {
return v.colorVision !== "off" || v.reduceMotion || v.bigButtons !== "off" || v.font !== "theme" || v.textScale !== "100";
}
function apply(host) {
const st = attached.get(host);
if (!st) return;
// the calendar loads the household settings itself (and hands the Accessibility part over with setHousehold)
if (!st.opts.a11yOnly) loadHousehold(host._hass || host.hass);
const v = applyA11y(host);
applySeeThrough(host);
const root = host.shadowRoot;
if (st.opts.a11yOnly) {
// the calendar draws its own e-ink and colour vision; this just gives it the shared accessibility attributes
if (root && !root.querySelector("style[data-fh-a11y]")) {
const s = document.createElement("style");
s.setAttribute("data-fh-a11y", "");
s.textContent = A11Y_CSS;
root.appendChild(s);
}
return;
}
const m = mode();
if (m !== "off") host.setAttribute("eink", m);
else host.removeAttribute("eink");
if (deviceMode() !== "off" && !tappable()) host.setAttribute("eink-static", "");
else host.removeAttribute("eink-static");
if (!root) return;
const on = m !== "off" || anyA11y(v);
let styleEl = root.querySelector("style[data-fh-eink]");
if (on && !styleEl) {
styleEl = document.createElement("style");
styleEl.setAttribute("data-fh-eink", "");
styleEl.textContent = BASE_CSS + A11Y_CSS + (st.opts.css || "");
root.appendChild(styleEl);
} else if (!on && styleEl) {
styleEl.remove();
}
recolor(host, st);
}
function attach(host, opts, tries) {
let st = attached.get(host);
if (!st) {
st = { opts: opts || {}, obs: null, timer: null, queued: false };
attached.set(host, st);
}
if (st.obs) return;
if (!host.shadowRoot) {
if ((tries || 0) < 120) st.timer = setTimeout(() => attach(host, opts, (tries || 0) + 1), 250);
apply(host);
return;
}
st.obs = new MutationObserver(() => {
if (st.queued) return;
st.queued = true;
Promise.resolve().then(() => {
st.queued = false;
if (mode() !== "off" || anyA11y(a11y()) || host.shadowRoot.querySelector("[data-fh-eink-orig],style[data-fh-eink],style[data-fh-a11y]")) apply(host);
else if (!st.opts.a11yOnly) loadHousehold(host._hass || host.hass);
});
});
st.obs.observe(host.shadowRoot, { childList: true, subtree: true });
if (window.__fhModalLift) window.__fhModalLift.watch(host);
apply(host);
}
function detach(host) {
const st = attached.get(host);
if (!st) return;
if (st.obs) st.obs.disconnect();
clearTimeout(st.timer);
if (window.__fhModalLift) window.__fhModalLift.unwatch(host);
attached.delete(host);
}
const refreshAll = () => attached.forEach((st, host) => apply(host));
window.addEventListener("family-hub-eink-changed", refreshAll);
window.addEventListener("storage", (e) => { if (!e.key || /^familyHub(Eink|A11y|SeeThrough)/.test(e.key)) refreshAll(); });
try {
if (window.matchMedia) {
const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
if (mq && mq.addEventListener) mq.addEventListener("change", refreshAll);
}
} catch (e) {
}
window.__familyHubEink = {
mode, deviceMode, tappable, background, cvFor, a11y, a11yClean, setHousehold, seeThrough, setSeeThrough, ensureFonts, A11Y_KEYS: A11Y, SHAPES, SHAPE_NAMES,
attach: (host, opts) => {
if (window.__familyHubKeepAlive) window.__familyHubKeepAlive.connected(host);
attach(host, opts, 0);
},
detach: (host) => {
detach(host);
if (window.__familyHubKeepAlive) window.__familyHubKeepAlive.disconnected(host);
},
refreshAll, BASE_CSS, A11Y_CSS,
};
})();
// 2026.11.2: keep an open pop-up open when you switch away from Home Assistant and come back. When the app comes back
// and reconnects, Home Assistant reloads the dashboard and builds every card again, so a card that had a pop-up open
// lost it. Now: when the page is hidden, each card notes whether it has a pop-up open; if Home Assistant then replaces
// that card (within a minute of coming back), the new copy steps aside for the old one, pop-up and all, and passes
// Home Assistant's updates on to it.
(function () {
if (window.__familyHubKeepAlive) return;
const live = new Set();
const parked = [];
let visibleAt = 0;
const WINDOW_MS = 60000;
const ADOPT_MS = 20000;
const keyOf = (host) => {
if (host.__fhKeepKey === undefined) {
let cfg = "";
try { cfg = JSON.stringify(host._config || null); } catch (e) { cfg = ""; }
host.__fhKeepKey = host.tagName + "|" + cfg;
}
return host.__fhKeepKey;
};
// a pop-up: something fixed on screen, showing, and covering a good part of it
function modalOpen(host) {
const root = host.shadowRoot;
if (!root) return false;
const min = (window.innerWidth || 0) * (window.innerHeight || 0) * 0.2;
const els = root.querySelectorAll('[class*="modal"],[class*="overlay"],[class*="dialog"],[class*="sheet"],[class*="popup"],[class*="picker"],[class*="viewer"]');
for (let i = 0; i < els.length; i++) {
const cs = getComputedStyle(els[i]);
if (cs.position !== "fixed" || cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.05) continue;
const r = els[i].getBoundingClientRect();
if (r.width * r.height >= min && min > 0) return true;
}
return false;
}
document.addEventListener("visibilitychange", () => {
if (document.visibilityState === "hidden") {
live.forEach((host) => {
try { host.__fhKeepModal = modalOpen(host); } catch (e) { host.__fhKeepModal = false; }
});
} else {
visibleAt = Date.now();
}
});
const recent = () => document.visibilityState === "hidden" || Date.now() - visibleAt < WINDOW_MS;
function disconnected(host) {
live.delete(host);
if (host.__fhKeepModal && recent()) parked.push({ host, key: keyOf(host), at: Date.now() });
}
let connected = function (host) {
live.add(host);
keyOf(host);
// after this card's own connectedCallback has run
setTimeout(() => {
const now = Date.now();
for (let i = parked.length - 1; i >= 0; i--) {
if (now - parked[i].at > ADOPT_MS || parked[i].host.isConnected) parked.splice(i, 1);
}
if (!host.isConnected || host.__fhAdopted) return;
const idx = parked.findIndex((p) => p.key === keyOf(host) && p.host !== host);
if (idx < 0) return;
const old = parked.splice(idx, 1)[0].host;
old.__fhKeepModal = false;
const latest = host._hass || host.hass;
try { host.replaceWith(old); } catch (e) { return; }
host.__fhAdopted = old;
// the card is back as it was, so nothing needs putting back from what was saved
try { localStorage.removeItem("familyHubResume:" + keyOf(old)); } catch (e) {}
// Home Assistant keeps talking to the card it made; pass it all on
Object.defineProperty(host, "hass", { configurable: true, get() { return old.hass; }, set(v) { old.hass = v; } });
host.setConfig = (c) => old.setConfig(c);
if (latest) old.hass = latest;
}, 0);
}
// --- after a full page reload (the iPhone app reloads the whole page after a while away) -------------------------
// Each card's pop-up openers are watched: what was opened, with what. When the page is hidden with a pop-up open, that
// list and what's typed in each open pop-up are saved on this device; when the same card loads again within 15
// minutes, the pop-ups are opened again, in order, and the typing put back.
const RESUME_MS = 15 * 60000;
const ready = {
calendar: (c) => !!c._settingsCache,
users: (c) => Array.isArray(c._notifyProfileUsersCache),
};
// per card: the pop-up openers to watch, what each needs before it can open again, and how to save/find its argument
const OPENERS = {
"FAMILY-WEEK-CALENDAR-CARD": {
__view: { ready: (c) => !!(c._settingsCache && c._viewMode) },
_openSettings: { ready: ready.calendar },
_setSettingsTab: { ready: ready.calendar, follows: true },
_openNotifyProfileModal: { ready: ready.users },
_openAddEvent: { ready: ready.calendar },
_openQuickAdd: { ready: ready.calendar },
_openEventInfo: {
save: (c, id) => { const d = (c._eventDetails || {})[id]; return d ? { uid: d.uid || "", start: d.start ? new Date(d.start).getTime() : 0, cal: d.calendarEntity || "", title: d.summary || "" } : null; },
find: (c, w) => {
const all = c._eventDetails || {};
return Object.keys(all).find((id) => { const d = all[id]; return d && (d.calendarEntity || "") === w.cal && (d.start ? new Date(d.start).getTime() : 0) === w.start && ((w.uid && d.uid === w.uid) || (!w.uid && d.summary === w.title)); });
},
},
_openEventInfoForEdit: { alias: "_openEventInfo" },
},
"FAMILY-HUB-CHORES-CARD": { _openCreateModal: {}, _openEditModal: {}, _openChoreDetailModal: {}, _openRoutineManageModal: {} },
"FAMILY-HUB-REWARDS-CARD": {
_openCreateRewardModal: {
save: (c, item) => (item && item.id ? { id: item.id } : null),
find: (c, w) => (c._catalog || []).find((it) => it.id === w.id),
optional: true,
},
_openGiftStarsModal: {}, _openManageStarsModal: {}, _openStarHistoryModal: {},
},
"FAMILY-HUB-TODO-CARD": { _openCreateModal: {}, _openItemDetailModal: {} },
};
const openOverlays = (host) => {
const root = host.shadowRoot;
if (!root) return [];
const out = [];
const min = (window.innerWidth || 0) * (window.innerHeight || 0) * 0.2;
root.querySelectorAll('[class*="modal"],[class*="overlay"],[class*="dialog"],[class*="sheet"],[class*="popup"],[class*="picker"],[class*="viewer"]').forEach((el) => {
const cs = getComputedStyle(el);
if (cs.position !== "fixed" || cs.display === "none" || cs.visibility === "hidden" || Number(cs.opacity) < 0.05) return;
const r = el.getBoundingClientRect();
if (min > 0 && r.width * r.height >= min) out.push(el);
});
return out;
};
const FIELD = "input:not([type=file]):not([type=password]):not([type=hidden]):not([type=button]):not([type=submit]),textarea,select";
const sig = (el) => el.tagName + ":" + (el.type || "") + ":" + (el.className || "");
const readFields = (ov) => Array.prototype.map.call(ov.querySelectorAll(FIELD), (el) => [sig(el), el.type === "checkbox" || el.type === "radio" ? !!el.checked : el.value]);
function writeFields(ov, saved) {
if (!ov || !Array.isArray(saved)) return;
const els = ov.querySelectorAll(FIELD);
const touched = [];
saved.forEach((f, i) => {
const el = els[i];
if (!el || sig(el) !== f[0]) return;
if (el.type === "checkbox" || el.type === "radio") { if (el.checked !== !!f[1]) { el.checked = !!f[1]; touched.push([el, "change"]); } }
else if (el.value !== f[1]) { el.value = f[1]; touched.push([el, el.tagName === "SELECT" ? "change" : "input"]); }
});
touched.forEach((t) => { try { t[0].dispatchEvent(new Event(t[1], { bubbles: true })); } catch (e) {} });
}
const resumeKey = (host) => "familyHubResume:" + keyOf(host);
function track(host) {
const table = OPENERS[host.tagName];
if (!table || host.__fhTracked) return;
host.__fhTracked = true;
host.__fhCalls = [];
Object.keys(table).forEach((name) => {
if (name === "__view") return;
const orig = host[name];
if (typeof orig !== "function") return;
const spec = table[name];
const fn = spec.alias || name;
const fspec = table[fn] || spec;
host[name] = function () {
const args = Array.prototype.slice.call(arguments);
const outer = !host.__fhInOpener;
// (pop-ups opened again after a reload are watched too, so leaving again keeps them)
if (outer) {
const before = openOverlays(host);
if (!before.length && !fspec.follows) host.__fhCalls = [];
let saved = args;
if (fspec.save) { const w = fspec.save(host, args[0]); saved = w ? [{ __w: w }].concat(args.slice(1)) : (fspec.optional ? [] : null); }
if (saved) {
const call = { fn, args: saved, ov: null, edit: name === "_openEventInfoForEdit" };
host.__fhCalls.push(call);
// some open after loading something, so look a few times
[0, 300, 1200].forEach((ms) => setTimeout(() => { if (!call.ov) call.ov = openOverlays(host).find((o) => before.indexOf(o) < 0) || null; }, ms));
}
}
host.__fhInOpener = true;
try { return orig.apply(this, arguments); } finally { if (outer) host.__fhInOpener = false; }
};
});
}
function snapshot(host) {
const calls = host.__fhCalls || [];
const open = openOverlays(host);
// where the card was (the calendar's week, say), pop-up or not
let view = null;
try { view = typeof host._fhViewState === "function" ? host._fhViewState() : null; } catch (e) { view = null; }
if ((!open.length || !calls.length) && !view) { try { localStorage.removeItem(resumeKey(host)); } catch (e) {} return; }
let parentOpen = false;
const keep = [];
(open.length ? calls : []).forEach((c) => {
const isOpen = c.ov ? open.indexOf(c.ov) >= 0 : parentOpen;
if (c.ov) parentOpen = isOpen;
if (isOpen) keep.push({ fn: c.fn, args: c.args, edit: c.edit, fields: c.ov ? readFields(c.ov) : null });
});
try {
if (keep.length || view) localStorage.setItem(resumeKey(host), JSON.stringify({ at: Date.now(), calls: keep, view }));
else localStorage.removeItem(resumeKey(host));
} catch (e) {}
}
const waitFor = (test, ms) => new Promise((resolve) => {
const end = Date.now() + ms;
const tick = () => { let v = null; try { v = test(); } catch (e) { v = null; } if (v) resolve(v); else if (Date.now() > end) resolve(null); else setTimeout(tick, 200); };
tick();
});
async function resume(host) {
let saved = null;
try { saved = JSON.parse(localStorage.getItem(resumeKey(host)) || "null"); localStorage.removeItem(resumeKey(host)); } catch (e) { saved = null; }
if (!saved || !Array.isArray(saved.calls) || Date.now() - (saved.at || 0) > RESUME_MS) return;
const table = OPENERS[host.tagName] || {};
host.__fhReplaying = true;
try {
if (saved.view && typeof host._fhRestoreViewState === "function") {
const vready = (table.__view || {}).ready;
if (await waitFor(() => host._hass && (!vready || vready(host)), 10000)) {
try { host._fhRestoreViewState(saved.view); } catch (e) {}
}
}
for (const c of saved.calls) {
const spec = table[c.fn] || {};
if (!host.isConnected) return;
if (!(await waitFor(() => host._hass && (!spec.ready || spec.ready(host)), 10000))) return;
let args = c.args || [];
if (args[0] && args[0].__w && spec.find) {
const found = await waitFor(() => spec.find(host, args[0].__w), 10000);
if (!found) return;
args = [found].concat(args.slice(1));
}
const before = openOverlays(host);
const name = c.edit && typeof host._openEventInfoForEdit === "function" ? "_openEventInfoForEdit" : c.fn;
try { await host[name].apply(host, args); } catch (e) { return; }
if (c.fields) {
const ov = await waitFor(() => openOverlays(host).find((o) => before.indexOf(o) < 0), 3000);
await new Promise((r) => setTimeout(r, 150));
writeFields(ov, c.fields);
}
}
} finally {
host.__fhReplaying = false;
}
}
const snapAll = () => live.forEach((host) => { try { snapshot(host); } catch (e) {} });
document.addEventListener("visibilitychange", () => {
if (document.visibilityState === "hidden") { snapAll(); return; }
// back without a reload or a rebuild: what was saved isn't needed (a card loading later shouldn't jump back to it)
setTimeout(() => {
if (document.visibilityState !== "visible") return;
live.forEach((host) => { try { localStorage.removeItem(resumeKey(host)); } catch (e) {} });
}, WINDOW_MS);
});
window.addEventListener("pagehide", snapAll);
const _connected = connected;
connected = function (host) {
_connected(host);
track(host);
if (!host.__fhResumeChecked) {
host.__fhResumeChecked = true;
setTimeout(() => { if (host.isConnected && !host.__fhAdopted) resume(host); }, 300);
}
};
window.__familyHubKeepAlive = { connected: (h) => connected(h), disconnected, modalOpen, parked, snapshot, resume, track };
})();
// 2026.11.3: dates and times the way the signed-in person set them in their Home Assistant profile (window.__fhDates).
// Language (or the browser's, for "system"), Time format (12 / 24 hours / language / system), Date format
// (language / system / DMY / MDY / YMD - like Home Assistant, it reorders the numbers of a numeric date only; dates with
// a month name follow the language) and First day of the week. Every card's date helpers go through this.
(function () {
if (window.__fhDates && window.__fhDates.v >= 1) return;
const cache = new Map();
const loc = (h) => (h && h.locale) || {};
const language = (h) => loc(h).language || (h && h.language) || undefined;
const hour12 = (h) => {
const tf = loc(h).time_format;
if (tf === "12") return true;
if (tf === "24") return false;
if (tf === "system") {
try { return new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12; } catch (e) { return undefined; }
}
return undefined;
};
const fmtr = (l, o) => {
const key = (l || "") + "|" + JSON.stringify(o);
let f = cache.get(key);
if (!f) {
f = new Intl.DateTimeFormat(l, o);
if (cache.size > 400) cache.clear();
cache.set(key, f);
}
return f;
};
const DATE_KEYS = ["weekday", "era", "year", "month", "day", "dateStyle"];
const TIME_KEYS = ["hour", "minute", "second", "dayPeriod", "timeStyle", "fractionalSecondDigits"];
const ORDER = { DMY: ["day", "month", "year"], MDY: ["month", "day", "year"], YMD: ["year", "month", "day"] };
const NUM = (v) => v === "numeric" || v === "2-digit";
// kind: "date" (like toLocaleDateString), "time" (toLocaleTimeString) or "datetime" (toLocaleString)
function format(h, d, opts, kind) {
if (!(d instanceof Date)) d = new Date(d);
if (isNaN(d.getTime())) return "";
const o = Object.assign({}, opts || {});
const hasDate = DATE_KEYS.some((k) => k in o);
const hasTime = TIME_KEYS.some((k) => k in o);
if (!hasDate && !hasTime) {
if (kind !== "time") Object.assign(o, { year: "numeric", month: "numeric", day: "numeric" });
if (kind !== "date") Object.assign(o, { hour: "numeric", minute: "2-digit" });
}
if ("hour" in o && o.hour12 === undefined && o.hourCycle === undefined) {
const h12 = hour12(h);
if (h12 !== undefined) o.hour12 = h12;
}
const df = loc(h).date_format;
const numeric = NUM(o.month) && ("day" in o || "year" in o) && !o.dateStyle;
let l = language(h);
if (numeric && df === "system") l = undefined;
let f;
try { f = fmtr(l, o); } catch (e) { try { f = fmtr(undefined, o); } catch (e2) { return d.toLocaleString(); } }
if (!numeric || !ORDER[df] || typeof f.formatToParts !== "function") return f.format(d);
const parts = f.formatToParts(d);
const idx = [];
parts.forEach((p, i) => { if (p.type === "day" || p.type === "month" || p.type === "year") idx.push(i); });
if (idx.length < 2) return f.format(d);
const val = {};
idx.forEach((i) => { val[parts[i].type] = parts[i].value; });
const sep = parts.slice(idx[0] + 1, idx[1]).map((p) => p.value).join("") || "/";
const mid = ORDER[df].filter((k) => k in val).map((k) => val[k]).join(sep);
const join = (a) => a.map((p) => p.value).join("");
return join(parts.slice(0, idx[0])) + mid + join(parts.slice(idx[idx.length - 1] + 1));
}
// 0 = Sunday ... 6 = Saturday; "language" follows the language's region (Sunday when that's unknown)
function firstWeekday(h) {
const setting = loc(h).first_weekday;
const names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
if (setting && names.indexOf(setting) >= 0) return names.indexOf(setting);
if (!setting) return 0;
try {
const lang = language(h);
if (lang && typeof Intl !== "undefined" && Intl.Locale) {
const l = new Intl.Locale(lang);
const info = typeof l.getWeekInfo === "function" ? l.getWeekInfo() : l.weekInfo;
if (info && info.firstDay) return info.firstDay % 7;
}
} catch (e) { /* Sunday */ }
return 0;
}
window.__fhDates = {
v: 1,
format,
date: (h, d, opts) => format(h, d, opts, "date"),
time: (h, d, opts) => format(h, d, opts || { hour: "numeric", minute: "2-digit" }, "time"),
dateTime: (h, d, opts) => format(h, d, opts, "datetime"),
hour12,
language,
firstWeekday,
};
})();
// 2026.11.3: event descriptions (GitHub #46). Plain text gets its web links, emails and line breaks made clickable; a description
// that already has HTML in it (Google and Outlook calendars send some) keeps only safe formatting and safe links.
(function () {
if (window.__fhText && window.__fhText.v >= 1) return;
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const LINK = /\b((?:https?:\/\/|www\.)[^\s<>"']+|[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/gi;
const safeHref = (h) => {
  const v = String(h || "").trim();
  if (/^(https?:|mailto:|tel:)/i.test(v)) return v;
  if (/^www\./i.test(v)) return "https://" + v;
  return "";
};
const linkAttrs = (href) => `href="${esc(href)}" target="_blank" rel="noopener noreferrer" class="fh-link"`;
// one run of plain text -> escaped html with links
const linkify = (text) => {
  const t = String(text == null ? "" : text);
  let out = "", last = 0, m;
  LINK.lastIndex = 0;
  while ((m = LINK.exec(t))) {
    let word = m[0], tail = "";
    // leave sentence punctuation and an unmatched closing bracket outside the link
    while (/[.,;:!?)\]'"]$/.test(word)) {
      const c = word.slice(-1);
      if (c === ")" && (word.split("(").length > word.split(")").length - 1)) break;
      tail = c + tail; word = word.slice(0, -1);
    }
    const href = word.includes("@") && !/^(https?:|www\.)/i.test(word) ? "mailto:" + word : safeHref(word);
    out += esc(t.slice(last, m.index));
    out += href ? `<a ${linkAttrs(href)}>${esc(word)}</a>` : esc(word);
    out += esc(tail);
    last = m.index + m[0].length;
  }
  return out + esc(t.slice(last));
};
const KEEP = new Set(["B", "STRONG", "I", "EM", "U", "BR", "P", "DIV", "SPAN", "UL", "OL", "LI", "A"]);
const DROP = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "TEMPLATE", "NOSCRIPT", "TITLE", "HEAD", "META", "LINK", "SVG", "MATH"]);
const walk = (node, inLink) => {
  let out = "";
  node.childNodes.forEach((n) => {
    if (n.nodeType === 3) { out += inLink ? esc(n.nodeValue) : linkify(n.nodeValue); return; }
    if (n.nodeType !== 1) return;
    const tag = n.tagName.toUpperCase();
    if (DROP.has(tag)) return;
    if (tag === "BR") { out += "<br>"; return; }
    if (tag === "A") {
      const href = safeHref(n.getAttribute("href"));
      const inner = walk(n, true);
      out += href && !inLink ? `<a ${linkAttrs(href)}>${inner || esc(href)}</a>` : inner;
      return;
    }
    const inner = walk(n, inLink);
    if (!KEEP.has(tag)) { out += inner; return; }
    const t = tag.toLowerCase();
    out += `<${t}>${inner}</${t}>`;
  });
  return out;
};
window.__fhText = {
  v: 1,
  linkify,
  // text -> safe html for a description: links clickable, line breaks kept
  descriptionHtml(text) {
    const t = String(text == null ? "" : text).trim();
    if (!t) return "";
    if (/<\/?[a-z][\s\S]*?>/i.test(t) && typeof document !== "undefined") {
      const tpl = document.createElement("template");
      tpl.innerHTML = t;
      return walk(tpl.content, false).trim();
    }
    return linkify(t).replace(/\r\n|\r|\n/g, "<br>");
  },
};
})();
// 2026.12.3 (#59): ask a weather entity only for a forecast it offers. supported_features: 1 daily, 2 hourly,
// 4 twice daily. Daily if offered, else twice daily (the daytime part, the night's low), else hourly made into days.
if (!window.__fhForecast) {
  window.__fhForecast = (function () {
    const pad = (n) => String(n).padStart(2, "0");
    const dayKey = (s) => { const d = new Date(s); return isNaN(d.getTime()) ? String(s || "").slice(0, 10) : `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    const num = (v) => (typeof v === "number" && isFinite(v) ? v : null);
    function type(st) {
      const a = (st && st.attributes) || {};
      const f = a.supported_features;
      // no number: an older or unusual entity - keep asking for daily as before
      if (typeof f !== "number") return "daily";
      if (f & 1) return "daily";
      if (f & 4) return "twice_daily";
      if (f & 2) return "hourly";
      return null;
    }
    function toDaily(list, t) {
      if (!Array.isArray(list) || !list.length || !t || t === "daily") return Array.isArray(list) ? list : [];
      const days = new Map();
      list.forEach((f) => {
        if (!f || !f.datetime) return;
        const k = dayKey(f.datetime);
        if (!days.has(k)) days.set(k, []);
        days.get(k).push(f);
      });
      const out = [];
      days.forEach((items, k) => {
        let pick;
        if (t === "twice_daily") pick = items.find((f) => f.is_daytime === true) || items[0];
        else pick = items.reduce((best, f) => (Math.abs(new Date(f.datetime).getHours() - 13) < Math.abs(new Date(best.datetime).getHours() - 13) ? f : best), items[0]);
        const temps = items.map((f) => num(f.temperature)).filter((v) => v !== null);
        const lows = items.map((f) => (num(f.templow) !== null ? f.templow : (t === "twice_daily" && f.is_daytime === true ? null : num(f.temperature)))).filter((v) => v !== null);
        const probs = items.map((f) => num(f.precipitation_probability)).filter((v) => v !== null);
        const rain = items.map((f) => num(f.precipitation)).filter((v) => v !== null);
        // twice daily with only the night left (an evening forecast): no daytime high for that day, just the low
        const nightOnly = t === "twice_daily" && !items.some((f) => f.is_daytime === true);
        const day = Object.assign({}, pick, {
          datetime: `${k}T${pad(new Date(pick.datetime).getHours())}:00:00`,
          temperature: nightOnly ? null : t === "twice_daily" && num(pick.temperature) !== null && pick.is_daytime === true ? pick.temperature : (temps.length ? Math.max.apply(null, temps) : pick.temperature),
          templow: lows.length ? Math.min.apply(null, lows) : pick.templow,
        });
        if (probs.length) day.precipitation_probability = Math.max.apply(null, probs);
        if (rain.length && t === "hourly") day.precipitation = Math.round(rain.reduce((a, b) => a + b, 0) * 10) / 10;
        delete day.is_daytime;
        out.push(day);
      });
      return out.sort((a, b) => (a.datetime < b.datetime ? -1 : 1));
    }
    return { type, toDaily, dayKey };
  })();
}
// 2026.12.3 (#55, #60): a card's pop-up shows over the whole dashboard.
//  - #55: on a Sections dashboard each card sits in its own layer, so a card further down the page was drawn over
//    another card's pop-up. While a pop-up is open, the card and the boxes around it (up to the view) are lifted
//    above their neighbours, and put back when it closes.
//  - #60: on a phone the pop-up starts below Home Assistant's top bar (--fh-modal-top), so its X is never under it.
if (!window.__fhModalLift) {
  window.__fhModalLift = (function () {
    const lifted = new Map();
    const STOP = /^(hui-view|hui-view-container|hui-[a-z-]*-view|ha-panel-lovelace|home-assistant-main|home-assistant)$/;
    function chain(host) {
      const out = [host];
      let n = host;
      for (let i = 0; i < 40 && n; i++) {
        const pn = n.parentNode;
        const p = pn && pn.nodeType === 11 && pn.host ? pn.host : n.parentElement;
        if (!p || p === document.body || p === document.documentElement || STOP.test(p.localName || "")) break;
        out.push(p);
        n = p;
      }
      return out;
    }
    // the bottom of Home Assistant's top bar, when one shows (none in kiosk mode or a full-screen panel)
    function headerBottom() {
      try {
        const main = document.querySelector("home-assistant");
        const q = (el, sel) => (el && el.shadowRoot ? el.shadowRoot.querySelector(sel) : null);
        const hm = q(main, "home-assistant-main");
        const panel = hm && hm.shadowRoot && hm.shadowRoot.querySelector("ha-panel-lovelace, partial-panel-resolver ha-panel-lovelace");
        const root = q(panel, "hui-root");
        const head = root && root.shadowRoot && root.shadowRoot.querySelector(".header, app-header, .toolbar");
        if (!head) return 0;
        const cs = getComputedStyle(head);
        if (cs.display === "none" || cs.visibility === "hidden") return 0;
        const r = head.getBoundingClientRect();
        return r.height > 0 && r.bottom > 0 && r.top < 80 ? Math.round(r.bottom) : 0;
      } catch (e) {
        return 0;
      }
    }
    function anyOpen(host) {
      const root = host.shadowRoot;
      if (!root) return false;
      const els = root.querySelectorAll(".modal-overlay");
      for (let i = 0; i < els.length; i++) {
        const el = els[i];
        if (el.classList.contains("open") || (el.style.display && el.style.display !== "none")) return true;
      }
      return false;
    }
    function set(host, on) {
      if (on) {
        host.style.setProperty("--fh-modal-top", headerBottom() + "px");
        if (lifted.has(host)) return;
        const saved = chain(host).map((el) => [el, el.style.getPropertyValue("z-index"), el.style.getPropertyPriority("z-index")]);
        saved.forEach(([el]) => el.style.setProperty("z-index", "9", "important"));
        lifted.set(host, saved);
      } else {
        const saved = lifted.get(host);
        if (!saved) return;
        lifted.delete(host);
        saved.forEach(([el, v, pr]) => { if (v) el.style.setProperty("z-index", v, pr); else el.style.removeProperty("z-index"); });
      }
    }
    const watched = new WeakMap();
    function watch(host) {
      if (!host.shadowRoot || watched.has(host) || !window.MutationObserver) return;
      let queued = false;
      const check = () => {
        queued = false;
        set(host, host.isConnected && anyOpen(host));
      };
      const obs = new MutationObserver(() => {
        if (queued) return;
        queued = true;
        Promise.resolve().then(check);
      });
      obs.observe(host.shadowRoot, { attributes: true, attributeFilter: ["class", "style"], subtree: true, childList: true });
      watched.set(host, obs);
      check();
    }
    function unwatch(host) {
      const obs = watched.get(host);
      if (obs) obs.disconnect();
      watched.delete(host);
      set(host, false);
    }
    return { watch, unwatch, set, headerBottom, anyOpen };
  })();
}
// 2026.12.4 (#61): what's in each Grocy recipe, for searching the Recipe Box by ingredient. One fetch for the whole
// box, shared by every card on the page and kept 10 minutes; onReady runs when a fetch this call started has finished.
if (!window.__fhRecipeIngredients) {
  window.__fhRecipeIngredients = (function () {
    let data = null;
    let at = 0;
    let pending = null;
    function get(hass, onReady) {
      if ((!data || Date.now() - at > 600000) && !pending && hass && hass.connection) {
        pending = hass.connection.sendMessagePromise({ type: "family_hub/get_grocy_recipe_ingredient_index" })
          .then((r) => { data = (r && r.recipes) || {}; at = Date.now(); })
          .catch(() => { data = data || {}; at = Date.now(); })
          .then(() => { pending = null; if (onReady) onReady(); });
      }
      return data;
    }
    // does this Recipe Box entry's Grocy recipe use something matching term (already lower case)?
    function matches(recipe, term, index) {
      if (!index || !recipe || !recipe.grocyRecipeId || !term) return false;
      const words = index[String(recipe.grocyRecipeId)];
      return Array.isArray(words) && words.some((w) => String(w).toLowerCase().includes(term));
    }
    function reset() { data = null; at = 0; }
    return { get, matches, reset };
  })();
}
// 2026.12.4: Mealie (Beta) for the Recipe Box, the Recipe Viewer and the meal editor. status() is null until Mealie
// has answered (and stays {enabled:false} while it's switched off), so nothing Mealie shows until it's on.
if (!window.__fhMealie) {
  window.__fhMealie = (function () {
    let status = null;
    let at = 0;
    let pending = null;
    const searches = new Map();
    const waiting = new Set();
    function load(hass, onReady) {
      if ((status && Date.now() - at < 600000) || !hass || !hass.connection) return;
      if (onReady) waiting.add(onReady);
      if (pending) return;
      pending = hass.connection.sendMessagePromise({ type: "family_hub/mealie/status" })
        .then((r) => { status = r || { enabled: false }; })
        .catch(() => { status = { enabled: false }; })
        .then(() => {
          at = Date.now();
          pending = null;
          const fns = Array.from(waiting);
          waiting.clear();
          fns.forEach((fn) => { try { fn(status); } catch (e) { /* a card went away */ } });
        });
    }
    function get(hass, onReady) {
      load(hass, onReady);
      return status;
    }
    function on() {
      return !!(status && status.enabled);
    }
    // the Mealie slug of a Recipe Box entry or a meal: its mealieSlug, or its link when that's a Mealie recipe page
    function slugOf(item) {
      if (!item) return null;
      if (item.mealieSlug) return item.mealieSlug;
      return slugOfLink(item.link);
    }
    function slugOfLink(link) {
      if (!on() || !status.url || !link) return null;
      const base = String(status.url).replace(/\/+$/, "") + "/";
      const l = String(link).trim();
      if (l.indexOf(base) !== 0) return null;
      const m = /^(?:g\/[^/]+\/r|recipe)\/([^/?#]+)/.exec(l.slice(base.length));
      return m ? decodeURIComponent(m[1]) : null;
    }
    // Mealie's own search (it looks at ingredients too); null until it answers, then a Set of slugs
    function search(hass, term, onReady) {
      if (!on() || !term || term.length < 2 || !hass || !hass.connection) return null;
      const hit = searches.get(term);
      if (hit && Date.now() - hit.at < 120000) return hit.slugs;
      if (hit && hit.pending) return null;
      searches.set(term, { pending: true, at: Date.now(), slugs: null });
      hass.connection.sendMessagePromise({ type: "family_hub/mealie/search", query: term })
        .then((r) => searches.set(term, { at: Date.now(), slugs: new Set((r && r.slugs) || []) }))
        .catch(() => searches.set(term, { at: Date.now(), slugs: new Set() }))
        .then(() => { if (onReady) onReady(); });
      return null;
    }
    // ask the server to sync the meal plan a moment after a change (several quick edits make one sync)
    let syncTimer = null;
    function syncSoon(hass, onDone) {
      if (!on() || !status.sync_mealplan || !hass || !hass.connection) return;
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        hass.connection.sendMessagePromise({ type: "family_hub/mealie/sync_mealplan" })
          .then((r) => { if (onDone) onDone(r || {}); })
          .catch(() => {});
      }, 2500);
    }
    function reset() { status = null; at = 0; searches.clear(); }
    return { get, on, slugOf, slugOfLink, search, syncSoon, reset };
  })();
}
// 2026.12.4: dictation through Home Assistant's own Assist speech-to-text (the household's voice pipeline), so it
// works with whatever speech engine is set up there. start() records from the microphone, streams 16 kHz audio to
// assist_pipeline/run (stt stage only) and hands back the words; nothing is sent anywhere else. The microphone
// needs a secure page (https, or the Home Assistant app).
if (!window.__fhDictate) {
  window.__fhDictate = (function () {
    const RATE = 16000;
    function micPossible() {
      return !!(window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia &&
        (window.AudioContext || window.webkitAudioContext));
    }
    let cached = null;
    async function check(hass) {
      if (!micPossible()) return { ok: false, reason: "insecure" };
      if (!hass || !hass.connection) return { ok: false, reason: "no_assist" };
      if (cached && Date.now() - cached.at < 300000) return cached.res;
      let res;
      try {
        const r = await hass.connection.sendMessagePromise({ type: "assist_pipeline/pipeline/list" });
        const list = (r && r.pipelines) || [];
        const p = list.find((x) => x.id === r.preferred_pipeline) || list.find((x) => x.stt_engine) || list[0];
        res = p && p.stt_engine ? { ok: true, pipeline: p.id } : { ok: false, reason: "no_stt" };
      } catch (e) {
        res = { ok: false, reason: "no_assist" };
      }
      cached = { at: Date.now(), res };
      return res;
    }
    // float samples at the microphone's rate -> 16 kHz 16-bit PCM (averaging each output sample's span)
    function toPcm16(input, rate) {
      const ratio = rate / RATE;
      const n = Math.floor(input.length / ratio);
      const out = new Int16Array(n);
      for (let i = 0; i < n; i++) {
        const a = Math.floor(i * ratio);
        const b = Math.max(a + 1, Math.min(input.length, Math.floor((i + 1) * ratio)));
        let sum = 0;
        for (let j = a; j < b; j++) sum += input[j];
        const v = Math.max(-1, Math.min(1, sum / (b - a)));
        out[i] = v < 0 ? v * 0x8000 : v * 0x7fff;
      }
      return out;
    }
    // opts: onState("listening"|"thinking"|"idle"), onText(text), onError(reason), maxSeconds
    function start(hass, opts) {
      const o = opts || {};
      const cb = (name, a) => { try { if (o[name]) o[name](a); } catch (e) { /* the card went away */ } };
      let stopped = false, finished = false, handler = null, gotText = false;
      let stream = null, ctx = null, node = null, src = null, unsub = null, timer = null;
      const pending = [];
      const sock = () => hass && hass.connection && hass.connection.socket;
      function sendPcm(pcm) {
        const s = sock();
        if (!s || handler == null) return;
        const data = new Uint8Array(1 + pcm.length * 2);
        data[0] = handler;
        data.set(new Uint8Array(pcm.buffer), 1);
        s.send(data);
      }
      function stopAudio() {
        clearTimeout(timer);
        if (node) { try { node.disconnect(); } catch (e) { /* gone */ } node.onaudioprocess = null; }
        if (src) { try { src.disconnect(); } catch (e) { /* gone */ } }
        if (stream) stream.getTracks().forEach((t) => t.stop());
        if (ctx && ctx.state !== "closed") ctx.close().catch(() => {});
        node = src = stream = ctx = null;
      }
      function endRun() {
        if (finished) return;
        finished = true;
        stopped = true;
        stopAudio();
        if (unsub) { const u = unsub; unsub = null; Promise.resolve(u).then((f) => { try { f(); } catch (e) { /* already closed */ } }); }
        cb("onState", "idle");
      }
      const ctl = {
        // stop listening and let Home Assistant finish the words it has
        stop() {
          if (stopped) return;
          stopped = true;
          stopAudio();
          const s = sock();
          if (s && handler != null) s.send(new Uint8Array([handler]));
          cb("onState", "thinking");
          if (handler == null) endRun();
        },
        // give up: no words come back
        cancel() { gotText = true; endRun(); },
      };
      (async () => {
        const ready = await check(hass);
        if (!ready.ok) { cb("onError", ready.reason); return endRun(); }
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        } catch (e) {
          cb("onError", "mic_denied");
          return endRun();
        }
        if (stopped) return endRun();
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC();
        const rate = ctx.sampleRate;
        src = ctx.createMediaStreamSource(stream);
        node = ctx.createScriptProcessor(4096, 1, 1);
        node.onaudioprocess = (ev) => {
          if (stopped) return;
          const pcm = toPcm16(ev.inputBuffer.getChannelData(0), rate);
          if (handler == null) pending.push(pcm); else sendPcm(pcm);
        };
        src.connect(node);
        node.connect(ctx.destination);
        cb("onState", "listening");
        timer = setTimeout(() => ctl.stop(), Math.max(3, o.maxSeconds || 20) * 1000);
        unsub = hass.connection.subscribeMessage((ev) => {
          const d = (ev && ev.data) || {};
          if (ev.type === "run-start") {
            handler = d.runner_data && d.runner_data.stt_binary_handler_id;
            if (handler == null) { cb("onError", "failed"); return endRun(); }
            pending.splice(0).forEach(sendPcm);
            if (stopped) { const s = sock(); if (s) s.send(new Uint8Array([handler])); }
          } else if (ev.type === "stt-vad-end") {
            ctl.stop();
          } else if (ev.type === "stt-end") {
            const text = String((d.stt_output && d.stt_output.text) || "").trim();
            if (text) { gotText = true; cb("onText", text); }
          } else if (ev.type === "error") {
            if (!gotText) cb("onError", d.code === "stt-no-text-recognized" ? "nothing_heard" : "failed");
            gotText = true;
            endRun();
          } else if (ev.type === "run-end") {
            if (!gotText) cb("onError", "nothing_heard");
            endRun();
          }
        }, { type: "assist_pipeline/run", start_stage: "stt", end_stage: "stt", pipeline: ready.pipeline, input: { sample_rate: RATE } });
        Promise.resolve(unsub).catch(() => { cb("onError", "failed"); endRun(); });
      })().catch(() => { cb("onError", "failed"); endRun(); });
      return ctl;
    }
    return { start, check, micPossible, toPcm16, _reset: () => { cached = null; } };
  })();
}
// FH-EINK END
// FH-MODAL-SCROLL START - source: tools/modal_scroll_guard.js, copied into each card by tools/sync_modal_scroll_guard.py
// 2026.11.1.13: the page behind a card's open popup doesn't scroll. Home Assistant's dashboard layout can make a card's
// "fixed" popups move with the card instead of staying on screen, so scrolling under one carried the popup (and its
// buttons) away. While a popup (.modal-overlay.open) is open the page is locked, and anything that still scrolls it -
// a phone ignoring the lock, a dashboard scrolling its own container - is put straight back.
(function () {
if (window.__familyHubModalScroll) return;
if (!window.__familyCalendarSetScrollLock) {
const holders = new Set();
const render = () => {
let styleEl = document.getElementById("family-calendar-scroll-lock-style");
if (!styleEl) {
styleEl = document.createElement("style");
styleEl.id = "family-calendar-scroll-lock-style";
document.head.appendChild(styleEl);
}
styleEl.textContent = holders.size
? `html, body { overflow: hidden !important; height: 100% !important; height: 100dvh !important; overscroll-behavior: none; }`
: "";
};
window.__familyCalendarSetScrollLock = (holder, locked) => {
if (locked) holders.add(holder);
else holders.delete(holder);
render();
};
window.__familyCalendarApplyScrollLock = (locked) => window.__familyCalendarSetScrollLock(window, !!locked);
}
const watched = new Map();
const composedParent = (n) => {
const pn = n.parentNode;
return pn && pn.nodeType === 11 && pn.host ? pn.host : n.parentElement || null;
};
function sync(host) {
const st = watched.get(host);
if (!st) return;
st.queued = false;
const root = host.shadowRoot;
const open = host.isConnected && !!(root && root.querySelector(".modal-overlay.open"));
window.__familyCalendarSetScrollLock(st.key, open);
if (open && !st.guard) {
const spots = [];
for (let n = composedParent(host); n; n = composedParent(n)) {
if (n.nodeType === 1 && (n.scrollHeight > n.clientHeight + 1 || n.scrollTop)) spots.push([n, n.scrollTop]);
}
const winY = window.scrollY || 0;
st.guard = () => {
if ((window.scrollY || 0) !== winY) window.scrollTo(window.scrollX || 0, winY);
for (const [el, top] of spots) if (el.scrollTop !== top) el.scrollTop = top;
};
window.addEventListener("scroll", st.guard, { capture: true, passive: true });
} else if (!open && st.guard) {
window.removeEventListener("scroll", st.guard, { capture: true });
st.guard = null;
}
}
function attach(host, tries) {
const st = watched.get(host);
if (!st || st.obs) return;
const root = host.shadowRoot;
if (!root) {
if (tries < 120) st.timer = setTimeout(() => attach(host, tries + 1), 250);
return;
}
st.obs = new MutationObserver(() => {
if (st.queued) return;
st.queued = true;
Promise.resolve().then(() => sync(host));
});
st.obs.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
sync(host);
}
window.__familyHubModalScroll = {
watch(host) {
if (watched.has(host)) return;
watched.set(host, { key: { modalOf: host }, obs: null, guard: null, timer: null, queued: false });
attach(host, 0);
},
unwatch(host) {
const st = watched.get(host);
if (!st) return;
if (st.obs) st.obs.disconnect();
clearTimeout(st.timer);
if (st.guard) window.removeEventListener("scroll", st.guard, { capture: true });
window.__familyCalendarSetScrollLock(st.key, false);
watched.delete(host);
},
};
})();
// FH-MODAL-SCROLL END
// Holiday themes, shared by every Family Hub card: a holiday background can switch the theme
// while it's showing. The backend works out the dates (family_hub/holiday_themes/get); this
// checks today against them, refreshes every 30 minutes, and tells cards to re-theme when the
// answer changes (including at midnight).
if (!window.__fhHolidayTheme) {
  window.__fhHolidayTheme = (function () {
    let schedule = null;
    let fetchedAt = 0;
    let loading = null;
    let midnightTimer = null;
    let lastId = null;
    const listeners = new Set();
    const todayKey = () => {
      const d = new Date();
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const span = (s) => (Date.parse(s.end) - Date.parse(s.start)) || 0;
    function current() {
      if (!Array.isArray(schedule)) return "";
      const k = todayKey();
      // the most specific wins: a day beats a week, a week beats a month (same rule as the backgrounds)
      const hits = schedule.filter((s) => s && s.theme_id && s.start <= k && k <= s.end).sort((a, b) => span(a) - span(b));
      return hits.length ? hits[0].theme_id : "";
    }
    function notify() {
      const id = current();
      if (id === lastId) return;
      lastId = id;
      listeners.forEach((cb) => {
        try {
          cb();
        } catch (e) {
          // one card's error never stops the others
        }
      });
    }
    function armMidnight() {
      clearTimeout(midnightTimer);
      const now = new Date();
      const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5);
      midnightTimer = setTimeout(() => {
        notify();
        armMidnight();
      }, next.getTime() - now.getTime());
    }
    function refresh(hass) {
      if (!hass || !hass.connection) return Promise.resolve();
      if (loading) return loading;
      loading = hass.connection
        .sendMessagePromise({ type: "family_hub/holiday_themes/get" })
        .then((r) => {
          schedule = (r && Array.isArray(r.schedule) && r.schedule) || [];
        })
        .catch(() => {
          schedule = schedule || [];
        })
        .then(() => {
          fetchedAt = Date.now();
          loading = null;
          armMidnight();
          notify();
        });
      return loading;
    }
    return {
      themeId(hass) {
        if (hass && !loading && Date.now() - fetchedAt > 30 * 60 * 1000) refresh(hass);
        return current();
      },
      subscribe(cb) {
        listeners.add(cb);
        return () => listeners.delete(cb);
      },
      invalidate(hass) {
        fetchedAt = 0;
        return refresh(hass);
      },
    };
  })();
}
// --- Family Hub shared translation helper (v1.168.76) ------------------- __fhT(key, english, vars
var __fhI18n = (window.__familyHubI18n = window.__familyHubI18n || { hass: null, fb: {}, loading: null, loaded: null });
var __fhEsc = function (s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
};
var __fhT = function (key, fb, vars, mode) {
  var g = window.__familyHubI18n || __fhI18n;
  if (g.fb[key] === undefined) g.fb[key] = fb;
  var str = "";
  try {
    if (g.hass && typeof g.hass.localize === "function") str = g.hass.localize("component.family_hub.fh_ui." + key) || "";
  } catch (e) {
    str = "";
  }
  if (!str) str = fb;
  if (mode === "h") str = __fhEsc(str);
  if (vars) {
    Object.keys(vars).forEach(function (k) {
      var v = vars[k];
      str = str.split("%" + k + "%").join(v === null || v === undefined ? "" : String(v));
    });
  }
  return str;
};
var __fhUseHass = function (hass) {
  if (hass && typeof hass.localize === "function") (window.__familyHubI18n || __fhI18n).hass = hass;
};
var __fhSweep = function (root) {
  if (!root || typeof root.querySelectorAll !== "function") return;
  var g = window.__familyHubI18n || __fhI18n;
  root.querySelectorAll("[data-fh-t]").forEach(function (el) {
    var key = el.getAttribute("data-fh-t");
    var fb = g.fb[key];
    if (fb === undefined) return;
    var cur = (el.textContent || "").trim();
    if (cur !== fb && cur !== el.__fhShown) return;
    var next = __fhT(key, fb);
    if (cur !== next) el.textContent = next;
    el.__fhShown = next;
  });
  [["data-fh-title", "title"], ["data-fh-placeholder", "placeholder"], ["data-fh-aria", "aria-label"], ["data-fh-alt", "alt"]].forEach(function (pair) {
    root.querySelectorAll("[" + pair[0] + "]").forEach(function (el) {
      var key = el.getAttribute(pair[0]);
      var fb = g.fb[key];
      if (fb === undefined) return;
      var cur = el.getAttribute(pair[1]);
      var shownKey = "__fhShown_" + pair[1];
      if (cur !== fb && cur !== el[shownKey]) return;
      var next = __fhT(key, fb);
      if (cur !== next) el.setAttribute(pair[1], next);
      el[shownKey] = next;
    });
  });
};
// -------------------------------------------------------------------------

(function () {
  if (window.__familyCalendarFontLoaded) return;
  window.__familyCalendarFontLoaded = true;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Varela+Round&display=swap";
  document.head.appendChild(link);
})();

// Shared, dashboard-wide screensaver controller - lets this card bring the Family Hub Auto Screen Saver to its own dashboard
if (!window.__familyHubScreenSaver) {
  window.__familyHubScreenSaver = (function () {
    const clients = new Set();
    let hass = null;
    let settingsCache = null;
    let pollInterval = null;
    let idleTimer = null;
    let cameraInterval = null;
    let overlayEl = null;
    let activityBound = false;
    let boundActivity = null;
    let settingsSnapshot = null;
    let widgetEls = {};

    function defaultSettings() {
      return { screenSaver: { sourceType: "video", videoUrl: "", iframeUrl: "", cameraEntity: "", idleSeconds: 180, usersEnabled: {}, returnDashboardPath: "" }, screenSaverWidgets: [] };
    }
    // Same this-device-only localStorage key as the main calendar card's own _getScreenSaverHiddenWidgetIds - kept in sync by hand
    function getScreenSaverHiddenWidgetIds() {
      let raw = null;
      try {
        raw = localStorage.getItem("familyCalendarScreenSaverHiddenWidgetIdsLocal");
      } catch (e) {
      }
      if (!raw) return [];
      try {
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string" && id) : [];
      } catch (e) {
        return [];
      }
    }
    // Same clamped-percentage, drop-malformed-entries normalization as the
    // main calendar card's own screenSaverWidgets handling.
    function normalizeScreenSaverWidgets(parsed) {
      if (!Array.isArray(parsed)) return [];
      const clampPct = (v, fallback) => {
        const n = typeof v === "number" ? v : parseFloat(v);
        return Number.isFinite(n) ? Math.min(100, Math.max(0, n)) : fallback;
      };
      return parsed
        .filter((w) => w && typeof w === "object" && w.config && typeof w.config === "object" && typeof w.config.type === "string" && w.config.type)
        .map((w) => ({
          id: typeof w.id === "string" && w.id ? w.id : `sw-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`,
          config: w.config,
          x: clampPct(w.x, 5),
          y: clampPct(w.y, 5),
          w: clampPct(w.w, 30),
          h: clampPct(w.h, 20),
        }));
    }
    // same helper as the calendar card's/standalone screensaver card's own _normalizeDashboardPath
    function normalizeDashboardPath(raw) {
      const val = (raw || "").toString().trim();
      if (!val) return "";
      if (val.startsWith("/") || /^https?:\/\//i.test(val)) return val;
      return "/" + val;
    }
    function normalizeSettings(parsed) {
      const defaults = defaultSettings();
      if (!parsed || typeof parsed !== "object") return defaults;
      const ss = parsed.screenSaver && typeof parsed.screenSaver === "object" ? parsed.screenSaver : {};
      const sourceType = ["camera", "iframe"].includes(ss.sourceType) ? ss.sourceType : "video";
      // 2026.12.2.1: a web page shown in a frame - only an http(s) link or a path on this Home Assistant
      const iframeUrl = typeof ss.iframeUrl === "string" && /^(https?:\/\/|\/)/i.test(ss.iframeUrl.trim()) ? ss.iframeUrl.trim() : "";
      const videoUrl = typeof ss.videoUrl === "string" ? ss.videoUrl.trim() : defaults.screenSaver.videoUrl;
      const cameraEntity = typeof ss.cameraEntity === "string" ? ss.cameraEntity.trim() : defaults.screenSaver.cameraEntity;
      let idleSeconds = Number.isFinite(ss.idleSeconds) ? Math.round(ss.idleSeconds) : parseInt(ss.idleSeconds, 10);
      if (!Number.isFinite(idleSeconds)) idleSeconds = defaults.screenSaver.idleSeconds;
      idleSeconds = Math.min(3600, Math.max(10, idleSeconds));
      const usersEnabled = {};
      if (ss.usersEnabled && typeof ss.usersEnabled === "object") {
        Object.keys(ss.usersEnabled).forEach((uid) => {
          if (ss.usersEnabled[uid]) usersEnabled[uid] = true;
        });
      }
      const returnDashboardPath = normalizeDashboardPath(ss.returnDashboardPath);
      const screenSaverWidgets = normalizeScreenSaverWidgets(parsed.screenSaverWidgets);
      return { screenSaver: { sourceType, videoUrl, iframeUrl, cameraEntity, idleSeconds, usersEnabled, returnDashboardPath }, screenSaverWidgets };
    }
    function getSettings() {
      return settingsCache || defaultSettings();
    }
    async function fetchSettings() {
      if (!hass) return;
      try {
        const result = await hass.connection.sendMessagePromise({ type: "family_hub/get_settings" });
        settingsCache = normalizeSettings(result && result.settings);
      } catch (e) {
        if (!settingsCache) settingsCache = defaultSettings();
      }
      maybeResetIdleTimer();
    }
    // this used to call resetIdleTimer() unconditionally on every single poll tick (startPolling, every 60s)
    function maybeResetIdleTimer() {
      const key = JSON.stringify(getSettings().screenSaver || null);
      // unchanged settings only count as handled while a countdown exists - see the calendar card's _maybeResetScreenSaverIdleTimer
      if (key === settingsSnapshot && (idleTimer || !applicable())) return;
      settingsSnapshot = key;
      resetIdleTimer();
    }
    function applicable() {
      if (!hass || !hass.user || !hass.user.id) return false;
      const ss = getSettings().screenSaver;
      if (!ss) return false;
      const hasSource = ss.sourceType === "camera" ? !!ss.cameraEntity : ss.sourceType === "iframe" ? !!ss.iframeUrl : !!ss.videoUrl;
      if (!hasSource) return false;
      return !!(ss.usersEnabled && ss.usersEnabled[hass.user.id]);
    }
    function resetIdleTimer() {
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
      if (!clients.size) return;
      if (!applicable()) return;
      if (overlayEl && overlayEl.style.display !== "none") return;
      const seconds = getSettings().screenSaver.idleSeconds || 180;
      idleTimer = setTimeout(showScreenSaver, seconds * 1000);
    }
    // Same document.body-level overlay trick as before this was shared
    function ensureOverlay() {
      if (overlayEl && overlayEl.isConnected) return overlayEl;
      const el = document.createElement("div");
      el.setAttribute("data-family-hub-screensaver", "");
      Object.assign(el.style, {
        position: "fixed",
        top: "0",
        left: "0",
        right: "0",
        bottom: "0",
        zIndex: "2147483000",
        background: "#000",
        display: "none",
        alignItems: "stretch",
        justifyContent: "stretch",
        cursor: "pointer",
      });
      const video = document.createElement("video");
      video.className = "screensaver-video";
      video.muted = true;
      video.loop = true;
      video.autoplay = true;
      video.setAttribute("playsinline", "");
      Object.assign(video.style, { width: "100%", height: "100%", objectFit: "cover", background: "#000", display: "none" });
      const img = document.createElement("img");
      img.className = "screensaver-camera-image";
      img.alt = "";
      Object.assign(img.style, { width: "100%", height: "100%", objectFit: "cover", background: "#000", display: "none" });
      el.appendChild(video);
      el.appendChild(img);
      // 2026.12.2.1: a web page source - no touches (a tap still wakes the screen), sandboxed so it can't navigate the dashboard
      const frame = document.createElement("iframe");
      frame.className = "screensaver-iframe";
      frame.setAttribute("sandbox", "allow-scripts allow-same-origin");
      frame.setAttribute("allow", "autoplay; fullscreen");
      frame.setAttribute("referrerpolicy", "no-referrer");
      frame.setAttribute("title", "Screensaver");
      Object.assign(frame.style, { position: "absolute", top: "0", left: "0", width: "100%", height: "100%", border: "0", background: "#000", pointerEvents: "none", display: "none" });
      el.appendChild(frame);
      const widgetsLayer = document.createElement("div");
      widgetsLayer.className = "screensaver-widgets";
      Object.assign(widgetsLayer.style, { position: "absolute", top: "0", left: "0", right: "0", bottom: "0", pointerEvents: "none" });
      el.appendChild(widgetsLayer);
      el.addEventListener("pointerdown", hideScreenSaver);
      document.body.appendChild(el);
      overlayEl = el;
      return el;
    }
    // Same dynamic-card-hosting approach as the main calendar card's own _renderScreenSaverWidgets (loadCardHelpers/createCardElement)
    async function renderWidgets(overlay) {
      const layer = overlay && overlay.querySelector(".screensaver-widgets");
      if (!layer) return;
      const widgets = getSettings().screenSaverWidgets || [];
      const hiddenIds = getScreenSaverHiddenWidgetIds();
      const visible = widgets.filter((w) => !hiddenIds.includes(w.id));
      if (!visible.length) {
        layer.innerHTML = "";
        widgetEls = {};
        return;
      }
      if (typeof window.loadCardHelpers !== "function") return;
      const helpers = await window.loadCardHelpers();
      const seenIds = {};
      for (const widget of visible) {
        seenIds[widget.id] = true;
        let wrap = widgetEls[widget.id];
        if (!wrap || !wrap.isConnected) {
          wrap = document.createElement("div");
          wrap.setAttribute("data-screensaver-widget-id", widget.id);
          Object.assign(wrap.style, { position: "absolute", overflow: "hidden" });
          try {
            const cardEl = helpers.createCardElement(widget.config);
            cardEl.hass = hass;
            wrap.appendChild(cardEl);
          } catch (e) {
          }
          layer.appendChild(wrap);
          widgetEls[widget.id] = wrap;
        } else {
          const cardEl = wrap.firstElementChild;
          if (cardEl) cardEl.hass = hass;
        }
        Object.assign(wrap.style, { left: `${widget.x}%`, top: `${widget.y}%`, width: `${widget.w}%`, height: `${widget.h}%` });
      }
      Object.keys(widgetEls).forEach((id) => {
        if (!seenIds[id]) {
          const wrap = widgetEls[id];
          if (wrap && wrap.parentNode) wrap.parentNode.removeChild(wrap);
          delete widgetEls[id];
        }
      });
    }
    function showScreenSaver() {
      if (!applicable()) return;
      const overlay = ensureOverlay();
      const ss = getSettings().screenSaver;
      renderWidgets(overlay);
      const videoEl = overlay.querySelector(".screensaver-video");
      const imgEl = overlay.querySelector(".screensaver-camera-image");
      const frameEl = overlay.querySelector(".screensaver-iframe");
      if (frameEl && ss.sourceType !== "iframe") {
        frameEl.style.display = "none";
        if (frameEl.getAttribute("src")) frameEl.removeAttribute("src");
      }
      if (ss.sourceType === "iframe") {
        if (videoEl) {
          videoEl.pause();
          videoEl.style.display = "none";
        }
        if (imgEl) imgEl.style.display = "none";
        if (frameEl) {
          frameEl.style.display = "";
          if (frameEl.getAttribute("src") !== ss.iframeUrl) frameEl.setAttribute("src", ss.iframeUrl);
        }
      } else if (ss.sourceType === "camera") {
        if (videoEl) {
          videoEl.pause();
          videoEl.style.display = "none";
        }
        if (imgEl) imgEl.style.display = "";
        updateCameraImage();
        if (!cameraInterval) cameraInterval = setInterval(updateCameraImage, 10000);
      } else {
        if (imgEl) imgEl.style.display = "none";
        if (videoEl) {
          videoEl.style.display = "";
          if (videoEl.getAttribute("src") !== ss.videoUrl) videoEl.setAttribute("src", ss.videoUrl);
          videoEl.currentTime = 0;
          const playResult = videoEl.play();
          if (playResult && typeof playResult.catch === "function") playResult.catch(() => {});
        }
      }
      overlay.style.display = "flex";
    }
    // Root cause: this shared singleton (the screensaver that actually runs when a Chores/Rewards/My Chores card - not the calendar card
    function hideScreenSaver() {
      const overlay = overlayEl;
      if (!overlay || overlay.style.display === "none") return;
      overlay.style.display = "none";
      const videoEl = overlay.querySelector(".screensaver-video");
      if (videoEl) videoEl.pause();
      // unload the web page while awake, so it isn't running behind the dashboard
      const frameEl = overlay.querySelector(".screensaver-iframe");
      if (frameEl && frameEl.getAttribute("src")) frameEl.removeAttribute("src");
      if (cameraInterval) {
        clearInterval(cameraInterval);
        cameraInterval = null;
      }
      resetIdleTimer();
      goToReturnDashboard();
    }
    function goToReturnDashboard() {
      const ss = getSettings().screenSaver;
      const path = normalizeDashboardPath(ss && ss.returnDashboardPath);
      if (!path) return;
      navigateWithFallback(path);
    }
    // See family-week-calendar-card.js's own identical copy of this method for the full root-cause note
    function navigateWithFallback(path) {
      const before = window.location.href;
      const alreadyThere = path === before || path === window.location.pathname + window.location.search;
      let threw = false;
      try {
        window.history.pushState(null, "", path);
        window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      } catch (e) {
        // Fall through - the setTimeout below will see window.location
        // unchanged and hard-navigate instead.
        threw = true;
      }
      if (alreadyThere && !threw) return;
      setTimeout(() => {
        if (window.location.href === before) hardNavigate(path);
      }, 300);
    }
    function hardNavigate(path) {
      window.location.assign(path);
    }
    function updateCameraImage() {
      if (!hass) return;
      const overlay = overlayEl;
      const imgEl = overlay && overlay.querySelector(".screensaver-camera-image");
      if (!imgEl) return;
      const ss = getSettings().screenSaver;
      const entityId = ss && ss.cameraEntity;
      const state = entityId && hass.states[entityId];
      const picture = state && state.attributes && state.attributes.entity_picture;
      if (!picture) return;
      const sep = picture.indexOf("?") === -1 ? "?" : "&";
      imgEl.src = `${picture}${sep}fhts=${Date.now()}`;
    }
    // Bound to document rather than any one card's own shadow root
    function setupActivityListeners() {
      if (activityBound) return;
      activityBound = true;
      boundActivity = () => resetIdleTimer();
      ["pointerdown", "keydown", "wheel", "touchstart"].forEach((evt) => {
        document.addEventListener(evt, boundActivity, { passive: true });
      });
    }
    function teardownActivityListeners() {
      if (!activityBound) return;
      activityBound = false;
      ["pointerdown", "keydown", "wheel", "touchstart"].forEach((evt) => {
        document.removeEventListener(evt, boundActivity);
      });
      boundActivity = null;
    }
    function startPolling() {
      if (pollInterval) return;
      pollInterval = setInterval(fetchSettings, 60 * 1000);
    }
    function stopEverything() {
      if (pollInterval) {
        clearInterval(pollInterval);
        pollInterval = null;
      }
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
      if (cameraInterval) {
        clearInterval(cameraInterval);
        cameraInterval = null;
      }
      if (overlayEl) {
        overlayEl.remove();
        overlayEl = null;
      }
      widgetEls = {};
      teardownActivityListeners();
    }
    return {
      // Call once a card instance has a live `hass` (typically from connectedCallback
      registerClient(client, clientHass) {
        const wasEmpty = clients.size === 0;
        clients.add(client);
        if (clientHass) hass = clientHass;
        if (wasEmpty) {
          setupActivityListeners();
          fetchSettings();
          startPolling();
        } else {
          resetIdleTimer();
        }
      },
      // Call from disconnectedCallback.
      unregisterClient(client) {
        clients.delete(client);
        if (clients.size === 0) stopEverything();
      },
      // Call from a card's own `set hass` whenever Home Assistant hands it a fresh hass object, so the controller's copy
      updateHass(clientHass) {
        if (clientHass) hass = clientHass;
        Object.values(widgetEls).forEach((wrap) => {
          const cardEl = wrap && wrap.firstElementChild;
          if (cardEl) cardEl.hass = hass;
        });
      },
      // Test-only hooks - not used by any real card.
      _test: {
        showScreenSaver,
        hideScreenSaver,
        getSettings,
        normalizeSettings,
        setHardNavigate(fn) {
          hardNavigate = fn;
        },
        get overlayEl() {
          return overlayEl;
        },
        set settingsCacheForTest(v) {
          settingsCache = v;
        },
      },
    };
  })();
}

// Full-screen Chores board: one column per household member plus a shared Chore Bin column, drag-and-drop between them
const ASSIGNMENT_MODES = [
  { value: "direct", label: "Direct", title: "Assign to one specific person" },
  { value: "auto_rotation", label: "Auto Rotation", title: "Takes turns automatically among a rotation group" },
  { value: "chore_bin", label: "Chore Bin (anyone can claim)", title: "Sits unassigned until someone taps Claim" },
];
const CHORE_BIN_SENTINEL = "chore_bin";
// Kid-friendly view (2026.11.1): a picture for a chore from the words in its name (English plus common words in the card's other languages)
const FH_KID_CHORE_EMOJI = [
  [/dish|plate|geschirr|vaisselle|platos|piatti|afwas|naczy|lou[cç]a/, "\u{1F37D}️"],
  [/teeth|tooth|z[aä]hne|dents|dientes|denti|tanden|z[eę]by|dentes/, "\u{1FAA5}"],
  [/\bbed\b|\bbett|\blit\b|\bcama\b|letto|[lł][oó]żk/, "\u{1F6CF}️"],
  [/\bcats?\b|katze|\bchat\b|\bgat[oa]\b|gatto|\bkat\b|\bkot/, "\u{1F431}"],
  [/\bdogs?\b|hund|chien|perro|\bcane\b|\bhond|\bpies|\bpsa\b|cachorro|walk the/, "\u{1F436}"],
  [/fish|fisch|poisson|\bpez\b|pesce|\bvis\b|ryb|peixe/, "\u{1F420}"],
  [/\bpets?\b|hamster|rabbit|bunny|guinea/, "\u{1F430}"],
  [/toy|spielzeug|jouet|juguete|giocattol|speelgoed|zabawk|brinquedo|lego/, "\u{1F9F8}"],
  [/laundry|clothes|wäsche|linge|\bropa\b|bucato|\bwas\b|pranie|roupa|sock|fold/, "\u{1F9FA}"],
  [/trash|garbage|rubbish|\bbins?\b|müll|poubelle|basura|spazzatura|afval|śmieci|smieci|lixo|recycl/, "\u{1F5D1}️"],
  [/water the|gießen|giessen|arroser|\bregar\b|annaffiare|water geven|podla|aguar/, "\u{1FAB4}"],
  [/plant|flower|garden|blumen|garten|fleur|jardin|planta|pianta|giardino|tuin|kwiat|ogr[oó]d/, "\u{1FAB4}"],
  [/homework|hausaufgab|devoirs|tarea|compiti|huiswerk|zadanie|study/, "\u{1F4DA}"],
  [/\bread|lesen|\blire\b|\bleer\b|leggere|lezen|czyta|\bbook/, "\u{1F4D6}"],
  [/piano|guitar|violin|music|practi[cs]e|üben|instrument/, "\u{1F3B9}"],
  [/vacuum|hoover|staubsaug|aspirateur|aspirar|aspirapolvere|stofzuig|odkurz/, "\u{1F9F9}"],
  [/sweep|broom|\bmop|floor|fegen|balayer|barrer|spazzare|vegen|zamiat|varrer/, "\u{1F9F9}"],
  [/table|tisch|\bmesa\b|tavola|tafel|st[oó]ł/, "\u{1F374}"],
  [/cook|dinner|lunch|breakfast|\bmeal|kochen|cuisine|cocinar|cucinare|koken|gotow|cozinhar/, "\u{1F373}"],
  [/toilet|bathroom|badezimmer|salle de bain|inodoro|\bwc\b/, "\u{1F6BD}"],
  [/\bbath|shower|baden|duschen|\bbain\b|douche|ba[nñ]o|ducha|bagno|doccia|k[aą]piel|prysznic|banho/, "\u{1F6C1}"],
  [/window|fenster|fen[eê]tre|ventana|finestra|\braam|\bokn|janela/, "\u{1FA9F}"],
  [/\bcar\b|\bauto\b|voiture|coche|macchina|samoch/, "\u{1F697}"],
  [/backpack|school ?bag|schulranzen|cartable|mochila|zaino|rugzak|plecak/, "\u{1F392}"],
  [/shoe|schuh|chaussure|zapato|scarpe|schoen|sapato/, "\u{1F45F}"],
  [/tidy|clean|room|aufräum|ranger|nettoyer|ordenar|limpiar|riordinare|pulire|opruimen|schoonmaken|sprząt|sprzat|arrumar|limpar/, "\u{1F9FD}"],
  [/\bdust|staub|poussi[eè]re|polvo|polvere|\bstof\b|kurz/, "\u{1FAB6}"],
  [/leaves|\brake|lawn|\bmow|rasen|gazon|c[eé]sped|\bprato\b|\bgras\b|trawnik|grama/, "\u{1F342}"],
  [/snow|schnee|neige|nieve|\bneve\b|sneeuw|śnieg|snieg/, "❄️"],
  [/\bshop|groceri|einkauf|courses|compra|spesa|boodschap|zakup/, "\u{1F6D2}"],
  [/hair|haare|cheveux|\bpelo\b|capelli|\bhaar\b|w[lł]osy|cabelo/, "\u{1FAAE}"],
  [/pajama|pyjama|get dressed|anzieh|habiller|vestir|aankleden|ubra/, "\u{1F455}"],
  [/exercise|\brun\b|sport|\bbike|swim|training/, "\u{1F3C3}"],
];
// v1.168.65: the Waiting to Recur pill's id (matches its column's data-col-id).
const WAITING_TO_RECUR_PILL_ID = "waiting_to_recur";
const CHORE_REMINDER_MINUTES_CHOICES = [5, 10, 15, 30, 60, 120, 1440];
const PALETTE = ["#a9c6c2", "#dba99c", "#d9bf7e", "#a8bd93", "#b9a7c9", "#cf8f6c", "#a89a83"];
// Index 0-6 = Monday..Sunday, matching Python's own date.weekday()/the backend's recur_weekdays exactly
const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
// same index convention as WEEKDAY_LABELS just above (Monday=0 ...Sunday=6)
const WEEKDAY_FULL_LABELS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
// Matches the existing recur_month_nth select's own wording (_recurFieldsHtml's nthOptions
const RECUR_NTH_WORDS = { "1": "first", "2": "second", "3": "third", "4": "fourth", "-1": "last" };
// Fixed order/labels, matching const.py's ROUTINE_CATEGORIES/ ROUTINE_CATEGORY_LABELS exactly
const ROUTINE_CATEGORIES = ["morning", "afternoon", "night"];
const ROUTINE_CATEGORY_LABELS = { morning: "Morning Routine", afternoon: "Afternoon Routine", night: "Night Routine" };
// mirrors const.py's GOAL_STATUS_* (same duplicated-across- independently-loaded-files convention as everything else on this line)
const GOAL_STATUS_OPEN = "open";
const GOAL_STATUS_PENDING_VERIFICATION = "pending_verification";
const GOAL_STATUS_APPROVED = "approved";
// mirrors const.py's GOAL_STATUS_ARCHIVED - see family-hub-goals-card.js's own comment on this same constant for the full "Complete" button
const GOAL_STATUS_ARCHIVED = "archived";

// Shared, dashboard-wide FAB coordinator - "when a user has more than one card on the same screen, the FAB buttons overlap
if (!window.__familyHubFabCoordinator) {
  window.__familyHubFabCoordinator = (function () {
    // Deterministic stacking order - unrecognized/future kinds sort last,
    // after everything named here, rather than crashing or colliding.
    const FAB_KIND_ORDER = ["calendar", "chores", "rewards", "goals", "todo"];
    // 56px button + 10px breathing room between stacked FABs.
    const SLOT_HEIGHT_PX = 66;
    const entries = new Map(); // client -> { kind, seq, meta, onUpdate }
    let seq = 0;
    // Every FAB here is position:fixed, pinned to the viewport corner (or, for a fab-position:"card" client, to its own card's box)
    let openModalCount = 0;

    function orderIndex(kind) {
      const i = FAB_KIND_ORDER.indexOf(kind);
      return i === -1 ? FAB_KIND_ORDER.length : i;
    }
    function recompute() {
      const list = Array.from(entries.entries()).sort((a, b) => {
        const oa = orderIndex(a[1].kind);
        const ob = orderIndex(b[1].kind);
        if (oa !== ob) return oa - ob;
        return a[1].seq - b[1].seq;
      });
      // entries with takesSlot:false (a fab_position: "card" client
      const slotCount = list.filter(([, entry]) => entry.takesSlot).length;
      let slotIndex = 0;
      const hideForModal = openModalCount > 0;
      list.forEach(([client, entry]) => {
        const otherProvidesGoalTab = list.some(
          ([otherClient, otherEntry]) => otherClient !== client && otherEntry.meta && otherEntry.meta.providesGoalTab
        );
        const index = entry.takesSlot ? slotIndex++ : null;
        if (typeof entry.onUpdate === "function") {
          entry.onUpdate({ offsetPx: (index || 0) * SLOT_HEIGHT_PX, slotIndex: index, count: slotCount, otherProvidesGoalTab, hideForModal });
        }
      });
    }
    return {
      // `kind` is one of FAB_KIND_ORDER's entries (or anything else, which just sorts last).
      registerClient(client, kind, meta, onUpdate, opts) {
        const takesSlot = !(opts && opts.takesSlot === false);
        entries.set(client, { kind, seq: seq++, meta: meta || {}, onUpdate, takesSlot });
        recompute();
      },
      // Call whenever a fact in `meta` changes at runtime (e.g. the household flips goalsShowInChores in Settings without reloading the dashboard)
      updateClientMeta(client, meta) {
        const entry = entries.get(client);
        if (!entry) return;
        entry.meta = Object.assign({}, entry.meta, meta || {});
        recompute();
      },
      // Call when THIS card opens a full-screen modal that every OTHER Family Hub card's FAB should get out of the way of
      pushModalOpen() {
        openModalCount += 1;
        recompute();
      },
      popModalOpen() {
        openModalCount = Math.max(0, openModalCount - 1);
        recompute();
      },
      // Call from disconnectedCallback.
      unregisterClient(client) {
        if (entries.delete(client)) recompute();
      },
    };
  })();
}

// Shared, dashboard-wide kiosk PIN login session - the same "independently- loaded Lovelace card files have no built-in way to know about
if (!window.__familyHubKioskSession) {
  window.__familyHubKioskSession = (function () {
    const clients = new Map(); // client -> onUpdate
    let elevation = null; // null, or {token, user_id, name, is_admin, permissions, expires_in}
    let idleTimer = null;
    let activityBound = false;

    function broadcast() {
      clients.forEach((onUpdate) => {
        if (typeof onUpdate === "function") onUpdate(elevation);
      });
    }
    // Activity anywhere on the dashboard resets the ONE shared idle clock - bound at the document level
    function bindActivity() {
      if (activityBound) return;
      activityBound = true;
      ["pointerdown", "keydown", "wheel", "touchstart"].forEach((evt) => {
        document.addEventListener(evt, resetIdleTimer, { passive: true });
      });
    }
    function resetIdleTimer() {
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
      if (!elevation) return;
      idleTimer = setTimeout(() => doLogout(null), 45000);
    }
    async function doLogout(hass) {
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = null;
      }
      const prev = elevation;
      elevation = null;
      broadcast();
      // Best-effort, same as the old per-card _kioskLogout - even offline
      if (prev && hass) {
        try {
          await hass.connection.sendMessagePromise({ type: "family_hub/kiosk/deelevate", token: prev.token });
        } catch (e) {
        }
      }
    }
    return {
      // onUpdate is called once immediately on registration (so a card that mounts AFTER someone already logged in on another card immediately
      registerClient(client, onUpdate) {
        clients.set(client, onUpdate);
        if (typeof onUpdate === "function") onUpdate(elevation);
      },
      unregisterClient(client) {
        clients.delete(client);
      },
      getElevation() {
        return elevation;
      },
      // Called from whichever card's own login modal submitted the PIN
      async login(hass, userId, pin) {
        const result = await hass.connection.sendMessagePromise({ type: "family_hub/kiosk/elevate", user_id: userId, pin });
        elevation = result;
        bindActivity();
        resetIdleTimer();
        broadcast();
        return result;
      },
      logout(hass) {
        return doLogout(hass);
      },
      resetIdleTimer,
      // Test-only introspection - whether the shared idle timer is currently armed, without exposing the raw timer handle (which
      _debugIdleTimerArmed() {
        return !!idleTimer;
      },
    };
  })();
}

// The phone-push half of that (Android alarm-stream channel / iOS critical alert) is entirely server-side
if (!window.__familyHubTimerAlarm) {
  // (timer + alarm overhaul): the on-screen half of a Family Hub timer alarm
  window.__familyHubTimerAlarm = (function () {
    let modalEl = null;
    let audioCtx = null;
    let beepHandle = null;
    const ringing = new Map(); // uid -> {title, body}
    const dismissedUids = new Set();
    let lastHass = null;
    function myClientId() {
      try {
        let id = sessionStorage.getItem("family_hub_client_id");
        if (!id) {
          id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
          sessionStorage.setItem("family_hub_client_id", id);
        }
        return id;
      } catch (e) {
        return "";
      }
    }
    function ensureModal() {
      if (modalEl) return modalEl;
      modalEl = document.createElement("div");
      modalEl.id = "family-hub-timer-alarm-overlay";
      Object.assign(modalEl.style, {
        position: "fixed", inset: "0", zIndex: "2147483647", display: "none",
        alignItems: "center", justifyContent: "center",
        background: "rgba(20,16,8,0.78)",
      });
      modalEl.innerHTML =
        '<div class="fh-timer-alarm-box" role="alertdialog" aria-live="assertive" style="background:#fff8ea;color:#3a352c;border-radius:22px;padding:30px 26px;max-width:400px;width:88vw;max-height:86vh;overflow:auto;text-align:center;box-shadow:0 14px 46px rgba(0,0,0,0.45);font-family:-apple-system,\'Segoe UI\',Roboto,sans-serif;">' +
        '<div style="font-size:48px;margin-bottom:6px;">&#9200;</div>' +
        ('<div data-fh-t="text.time_s_up" class="fh-timer-alarm-head" style="font-size:14px;color:#96877a;margin-bottom:14px;font-weight:700;">' + __fhT("text.time_s_up", "Time's up!", null, "h") + '</div>') +
        '<div class="fh-timer-alarm-list" style="display:flex;flex-direction:column;gap:12px;"></div>' +
        ('<button data-fh-t="text.stop_all" type="button" class="fh-timer-alarm-stop-all" style="display:none;margin-top:16px;min-height:46px;width:100%;border:2px solid #8f5a00;border-radius:14px;background:transparent;color:#8f5a00;font-size:16px;font-weight:800;cursor:pointer;">' + __fhT("text.stop_all", "Stop all", null, "h") + '</button>') +
        "</div>";
      document.body.appendChild(modalEl);
      modalEl.addEventListener("click", (e) => {
        const btn = e.target.closest && e.target.closest("button");
        if (!btn) return;
        if (btn.classList.contains("fh-timer-alarm-stop-all")) {
          Array.from(ringing.keys()).forEach((uid) => stop(uid));
        } else if (btn.dataset.uid) {
          stop(btn.dataset.uid);
        }
      });
      return modalEl;
    }
    function render() {
      const el = ensureModal();
      if (!ringing.size) {
        el.style.display = "none";
        return;
      }
      const list = el.querySelector(".fh-timer-alarm-list");
      list.innerHTML = "";
      ringing.forEach((info, uid) => {
        const row = document.createElement("div");
        const title = document.createElement("div");
        title.className = "fh-timer-alarm-title";
        title.style.cssText = "font-size:1.3em;font-weight:800;margin-bottom:4px;overflow-wrap:anywhere;";
        title.textContent = info.title || __fhT("text.timer", "Timer");
        row.appendChild(title);
        if (info.body) {
          const body = document.createElement("div");
          body.style.cssText = "font-size:14px;color:#6b5f52;margin-bottom:10px;overflow-wrap:anywhere;";
          body.textContent = info.body;
          row.appendChild(body);
        }
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "fh-timer-alarm-stop";
        btn.dataset.uid = uid;
        btn.textContent = __fhT("text.stop", "Stop");
        btn.style.cssText = "min-height:54px;width:100%;border:none;border-radius:14px;background:#8f5a00;color:#fff8ea;font-size:19px;font-weight:800;cursor:pointer;";
        row.appendChild(btn);
        list.appendChild(row);
      });
      el.querySelector(".fh-timer-alarm-stop-all").style.display = ringing.size > 1 ? "" : "none";
      el.style.display = "flex";
    }
    function playBeep(atTime, freq) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "square";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, atTime);
      gain.gain.exponentialRampToValueAtTime(0.3, atTime + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, atTime + 0.13);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(atTime);
      osc.stop(atTime + 0.15);
    }
    // A two-pitch alarm-clock trill via Web Audio (no sound file to ship).
    function beepOnce() {
      try {
        if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        if (audioCtx.state === "suspended") audioCtx.resume();
        const now = audioCtx.currentTime;
        [[0, 1046], [0.15, 1318], [0.3, 1046]].forEach(([offset, freq]) => playBeep(now + offset, freq));
      } catch (e) {
        // Autoplay blocked or no Web Audio - the modal is still the alarm.
      }
    }
    // Ends whichever Family Hub screensaver is showing (they all close on
    // pointerdown on their own overlay).
    function wakeAnyScreenSaver() {
      try {
        const overlay = document.querySelector("[data-family-hub-screensaver]");
        if (overlay && overlay.style.display !== "none") {
          overlay.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        }
      } catch (e) {
        // best-effort
      }
    }
    function start(uid, title, body, hass) {
      if (hass) lastHass = hass;
      if (!uid || dismissedUids.has(uid)) return;
      const isNew = !ringing.has(uid);
      ringing.set(uid, { title: title || (ringing.get(uid) || {}).title || "Timer", body: body || (ringing.get(uid) || {}).body || "" });
      if (!isNew) return;
      wakeAnyScreenSaver();
      render();
      if (!beepHandle) {
        beepOnce();
        beepHandle = setInterval(beepOnce, 950);
      }
    }
    function stop(uid) {
      if (!uid) return;
      dismissedUids.add(uid);
      const had = ringing.delete(uid);
      if (!ringing.size && beepHandle) {
        clearInterval(beepHandle);
        beepHandle = null;
      }
      render();
      if (had && lastHass && lastHass.connection && lastHass.connection.sendMessagePromise) {
        lastHass.connection.sendMessagePromise({ type: "family_hub/timers/dismiss_alarm", uid }).catch(() => {});
      }
    }
    return {
      // From a card's 1-second countdown tick: the tab that started a timer rings the moment it reaches zero (any timer it started
      check(timers, clientId, remainingSecondsFn, hass) {
        if (hass) lastHass = hass;
        const me = clientId || myClientId();
        if (!me) return;
        (timers || []).forEach((t) => {
          if (t && t.origin_client_id && t.origin_client_id === me && !dismissedUids.has(t.uid) && remainingSecondsFn(t) <= 0) {
            start(t.uid, t.title || "Timer", "", hass);
          }
        });
      },
      // The backend's ring event (and list_active_alarms on load).
      ringBroadcast(payload, hass, myUserId) {
        if (!payload || !payload.uid || dismissedUids.has(payload.uid)) return;
        const targets = payload.target_user_ids || [];
        const fromHere = !!payload.origin_client_id && payload.origin_client_id === myClientId();
        const shouldRing = !!payload.broadcast_all || fromHere || (myUserId && targets.includes(myUserId));
        if (!shouldRing) return;
        start(payload.uid, payload.timer_title || payload.title, payload.body, hass);
      },
      // Someone stopped it somewhere else.
      stopFromServer(uid) {
        if (!uid) return;
        dismissedUids.add(uid);
        if (ringing.delete(uid)) {
          if (!ringing.size && beepHandle) {
            clearInterval(beepHandle);
            beepHandle = null;
          }
          render();
        }
      },
      _ringing() {
        return Array.from(ringing.keys());
      },
    };
  })();
}

// Theme flash-of-default fix - Root cause: EVERY themed card's first paint happens with no theme CSS vars set at all
if (!window.__familyHubThemeCache) {
  window.__familyHubThemeCache = (function () {
    const STORAGE_PREFIX = "familyHubThemeVarsCache::";
    const memory = new Map(); // key -> {varName: value}

    function get(key) {
      if (memory.has(key)) return memory.get(key);
      try {
        const raw = localStorage.getItem(STORAGE_PREFIX + key);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed && typeof parsed === "object") {
            memory.set(key, parsed);
            return parsed;
          }
        }
      } catch (e) {
        // Corrupt/blocked localStorage (private browsing, etc.) - just
        // means no cache to apply this time, same as a first-ever load.
      }
      return null;
    }
    function set(key, vars) {
      memory.set(key, vars);
      try {
        localStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(vars));
      } catch (e) {
        // Best-effort only - the in-memory copy above still helps every OTHER card mounted later in this same page load even if localStorage itself
      }
    }
    return { get, set };
  })();
}

class FamilyHubChoresCard extends HTMLElement {
  // 2026.11.1.16: this card's own e-ink styling, on top of the shared kit (FH-EINK)
  static get EINK_CSS() {
    return `
:host([eink]) .chore-col { background: #fff !important; border: 2px solid #000 !important; }
:host([eink]) .chore-col-header { background: #fff !important; border-bottom: 2px solid #000 !important; border-color: #000 !important; }
:host([eink]) .chore-col-stars { background: #fff !important; border: 1.5px solid #000; color: #000 !important; }
:host([eink]) .chore-stars, :host([eink]) .sched-stars { background: #fff !important; color: #000 !important; }
:host([eink]) .chore-col-dot, :host([eink]) .sched-dot { width: 14px; height: 14px; }
:host([eink]) .rewards-balance-row { border-color: #000 !important; background: #fff !important; }
:host([eink]) .chore-col.is-away, :host([eink]) .chore-col-away { background: #fff !important; border-style: dashed !important; opacity: 1 !important; }
:host([eink]) .chore-item, :host([eink]) .chore-card { background: #fff !important; border: 2px solid #000 !important; }
:host([eink]) .chore-item.done, :host([eink]) .chore-card.done { opacity: 1 !important; text-decoration: line-through; }
`;
  }
  static getStubConfig() {
    return { title: "Chores" };
  }
  // switched to getConfigElement (a real custom element) so the Theme picker below can list live Theme Builder + native HA themes
  static getConfigElement() {
    return document.createElement("family-hub-chores-card-editor");
  }
  setConfig(config) {
    this._config = {
      title: (config && config.title) || "Chores",
      fab_position: config && config.fab_position === "card" ? "card" : "dashboard",
      // GitHub #43 - see _addButtonHidden
      hide_add_button: config ? config.hide_add_button : undefined,
      theme_override: (config && typeof config.theme_override === "string") ? config.theme_override : "",
      // which people this card shows at all (Home Assistant user ids, picked in the card editor's "People on this card" list).
      people: Array.isArray(config && config.people) ? config.people.filter((id) => typeof id === "string" && id) : [],
      // Waiting to Recur is now a name pill (it used to be a ↻ header button that collapsed/expanded its column).
      show_waiting_to_recur: !(config && config.show_waiting_to_recur === false),
      // "single": one column at a time - swipe or use the arrows to move between people (compact layouts)
      layout: config && config.layout === "single" ? "single" : "columns",
      // each person's star balance next to their name in the column header
      show_stars: !(config && config.show_stars === false),
      // "Ask for stars" tab in the + button's New pop-up: request stars for something that isn't on the chart
      allow_star_requests: !(config && config.allow_star_requests === false),
      // 2026.11.1: big picture tiles per child instead of the board (the card setting decides; no switching on screen)
      kid_view: !!(config && config.kid_view),
      // 2026.11.2: in the kid view, grown-ups get a big column like the children instead of the small Grown-ups list
      kid_view_grownups: !!(config && config.kid_view_grownups),
      // 2026.12.4 (#58): routine sections start open (a wall board shows today's lists without a tap); ones closed by hand stay closed
      routines_expanded: !!(config && config.routines_expanded),
    };
    this._registerFabCoordinator();
    if (this._settingsCache === undefined) this._settingsCache = null;
    if (this._globalThemes === undefined) this._globalThemes = [];
    if (this._chores === undefined) this._chores = [];
    if (this._users === undefined) this._users = [];
    if (this._myPermissions === undefined) this._myPermissions = {};
    // running chore/reward timers, household-wide, straight from family_hub/timers/list.
    if (this._timers === undefined) this._timers = [];
    if (this._balances === undefined) this._balances = {};
    if (this._catalog === undefined) this._catalog = [];
    if (this._firstLoadPromise === undefined) this._firstLoadPromise = null;
    if (this._draggingId === undefined) this._draggingId = null;
    if (this._routineItems === undefined) this._routineItems = [];
    // Which Morning/Afternoon/Night accordion rows are expanded, keyed "<userId>:<category>" - lives on the card instance
    if (this._openRoutineSections === undefined) this._openRoutineSections = new Set();
    if (this._closedRoutineSections === undefined) this._closedRoutineSections = new Set();
    // Which per-column "Completed" accordions are expanded, keyed by column (person) id - same "lives on the instance
    if (this._openCompletedSections === undefined) this._openCompletedSections = new Set();
    // Goals, optionally embedded per-person on the Chores board (see _goalsInChoresEnabled/_goalsBlockHtml)
    if (this._goals === undefined) this._goals = [];
    if (!this._built) this._build();
    this._render();
  }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    this._ensureTranslationsLoaded();
    // Keeps the shared screensaver controller's own hass reference fresh on every update (not just the first)
    if (window.__familyHubScreenSaver) window.__familyHubScreenSaver.updateHass(hass);
    this._applyAddButton();
    if (first) this._firstLoadPromise = this._initFirstLoad();
  }
  async _initFirstLoad() {
    await Promise.all([this._fetchSettings(), this._fetchUsers(), this._fetchChores(), this._fetchPresence()]);
    // always fetch (not just when useGlobalTheme is on) so a per-card theme_override can resolve even when the household hasn't turned on Global
    await this._fetchGlobalThemes();
    await this._fetchMyPermissions();
    await this._fetchTimers();
    this._startTimerTicker();
    if (this._showRewardsColumn() || this._config.show_stars || this._config.kid_view) await this._fetchRewardsState();
    if (this._routinesEnabled()) await this._fetchRoutines();
    if (this._goalsInChoresEnabled()) await this._fetchGoals();
    // who (if anyone) can kiosk-PIN-login on this board - decides whether the Login button even shows at all (see _updateKioskLoginUi).
    await this._fetchKioskLoginUsers();
    this._updateKioskLoginUi();
    this._startPolling();
    this._registerScreenSaver();
    this._registerFabCoordinator();
    this._registerKioskSession();
    // a widened (kiosks/everyone) timer alarm only ever reached a dashboard through this subscription
    this._subscribeAlarmEvents();
    this._render();
  }
  async _subscribeAlarmEvents() {
    if (this._alarmUnsub || !this._hass || !this._hass.connection) return;
    const myUserId = this._myUserId();
    try {
      const unsubRing = await this._hass.connection.subscribeEvents((event) => {
        if (window.__familyHubTimerAlarm) {
          window.__familyHubTimerAlarm.ringBroadcast(event.data, this._hass, typeof this._myUserId === "function" ? this._myUserId() : myUserId);
        }
      }, "family_hub_timer_alarm_ring");
      const unsubStop = await this._hass.connection.subscribeEvents((event) => {
        if (window.__familyHubTimerAlarm && event.data) {
          window.__familyHubTimerAlarm.stopFromServer(event.data.uid);
        }
      }, "family_hub_timer_alarm_stop");
      this._alarmUnsub = () => {
        try { unsubRing(); } catch (e) { /* no-op */ }
        try { unsubStop(); } catch (e) { /* no-op */ }
      };
    } catch (e) {
      // Best-effort - a dashboard that can't subscribe (e.g. a very old frontend build) simply never gets the WIDENED alarm reach
    }
    // Catch up on anything already ringing before this tab opened
    if (this._hass.connection.sendMessagePromise) {
      try {
        const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/timers/list_active_alarms" });
        for (const alarm of (result && result.alarms) || []) {
          if (window.__familyHubTimerAlarm) window.__familyHubTimerAlarm.ringBroadcast(alarm, this._hass, myUserId);
        }
      } catch (e) {
        // Best-effort catch-up only - the next re-announcement still
        // covers it.
      }
    }
  }
  // joins the shared kiosk-login session (see the singleton block above this class) instead of tracking elevation as a private instance field
  _registerKioskSession() {
    if (window.__familyHubKioskSession) window.__familyHubKioskSession.registerClient(this, (elevation) => this._onKioskElevationChanged(elevation));
  }
  // Joins the shared, dashboard-wide screensaver controller (see the singleton block above this class) rather than standing up its own
  _registerScreenSaver() {
    if (window.__familyHubScreenSaver && this._hass) window.__familyHubScreenSaver.registerClient(this, this._hass);
  }
  // joins the shared FAB-stacking coordinator (see the singleton block above this class) so this card's add-chore-fab gets a non- overlapping
  _registerFabCoordinator() {
    // fab_position "card" toggles the [fab-position="card"] host attribute the CSS below keys off of
    if (!window.__familyHubFabCoordinator) return;
    const cardRelative = this._config && this._config.fab_position === "card";
    if (cardRelative) this.setAttribute("fab-position", "card");
    else this.removeAttribute("fab-position");
    window.__familyHubFabCoordinator.registerClient(
      this,
      "chores",
      { providesGoalTab: this._goalsInChoresEnabled() },
      (state) => {
        this.style.setProperty("--fh-fab-offset", `${state.offsetPx}px`);
        // hideForModal is true while ANY Family Hub card on this dashboard has a full-screen modal open
        this._fabModalHidden = !!state.hideForModal;
        this._applyAddButton();
      },
      { takesSlot: !cardRelative }
    );
  }
  // the actual poll-refresh body, pulled out of _startPolling's setInterval callback so connectedCallback
  _pollTick() {
    this._fetchChores();
    this._fetchPresence();
    this._fetchTimers();
    if (this._showRewardsColumn()) this._fetchRewardsState();
    if (this._routinesEnabled()) this._fetchRoutines();
    if (this._goalsInChoresEnabled()) this._fetchGoals();
  }
  _startPolling() {
    if (this._interval) return;
    this._interval = setInterval(() => this._pollTick(), 20 * 1000);
  }
  connectedCallback() {
    if (window.__familyHubEink) window.__familyHubEink.attach(this, Object.assign({"strip": [".person-pill"], "recolor": [".sched-dot", ".rewards-balance-dot", ".detail-assignee-dot", ".chore-col-dot"]}, { css: this.constructor.EINK_CSS || "" }));
    if (window.__familyHubModalScroll) window.__familyHubModalScroll.watch(this);
    if (this._hass && !this._interval) {
      if (this._firstLoadPromise) {
        // Guard against a disconnect+reconnect happening again while THIS SAME first-load promise is still pending
        if (!this._reconnectPollPending) {
          this._reconnectPollPending = true;
          this._firstLoadPromise.then(() => {
            this._reconnectPollPending = false;
            if (!this.isConnected) return;
            this._pollTick();
            this._startPolling();
          });
        }
      } else {
        this._pollTick();
        this._startPolling();
      }
    }
    this._registerScreenSaver();
    this._registerFabCoordinator();
    this._registerKioskSession();
  }
  disconnectedCallback() {
    if (window.__familyHubEink) window.__familyHubEink.detach(this);
    if (this._addBtnTimer) { clearInterval(this._addBtnTimer); this._addBtnTimer = null; }
    if (window.__familyHubModalScroll) window.__familyHubModalScroll.unwatch(this);
    if (this._interval) clearInterval(this._interval);
    this._interval = null;
    if (window.__familyHubScreenSaver) window.__familyHubScreenSaver.unregisterClient(this);
    if (window.__familyHubFabCoordinator) window.__familyHubFabCoordinator.unregisterClient(this);
    if (window.__familyHubKioskSession) window.__familyHubKioskSession.unregisterClient(this);
    // _fireConfetti's portals live in document.body, outside this card's own shadow root (see that method's own comment for why)
    if (this._confettiPortals && this._confettiPortals.length) {
      this._confettiPortals.forEach((portal) => portal.remove());
      this._confettiPortals = [];
    }
  }
  getCardSize() {
    return 8;
  }
  getGridOptions() {
    return { columns: 12, min_columns: 8, max_columns: 12, min_rows: 8 };
  }
  // while a kiosk PIN elevation is active (this._kioskElevation - a local mirror of window.__familyHubKioskSession's shared state
  // GitHub #43: the input_boolean.chores_fab_enabled helper (off = hidden), or hide_add_button: true, an entity id (hidden while it is "on"), a time window "08:00-17:00", or a list of these.
  // A grown-up who logs in on the board with their PIN still gets the + button back.
  _addButtonHidden() {
    if (this._kioskElevation && this._kioskElevation.is_admin) return false;
    // A helper named "Chores Fab Enabled" (input_boolean.chores_fab_enabled): turned off, the + button hides.
    const sw = this._hass && this._hass.states && this._hass.states["input_boolean.chores_fab_enabled"];
    if (sw && String(sw.state).toLowerCase() === "off") return true;
    const rule = this._config && this._config.hide_add_button;
    if (rule === undefined || rule === null || rule === false || rule === "") return false;
    const rules = Array.isArray(rule) ? rule : [rule];
    const now = new Date();
    const mins = now.getHours() * 60 + now.getMinutes();
    return rules.some((r) => {
      if (r === true) return true;
      if (typeof r !== "string") return false;
      const s = r.trim();
      const m = s.match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
      if (m) {
        const a = (+m[1]) * 60 + (+m[2]);
        const b = (+m[3]) * 60 + (+m[4]);
        if (a === b) return false;
        return a < b ? (mins >= a && mins < b) : (mins >= a || mins < b);
      }
      if (/^[a-z_]+\.[a-z0-9_]+$/i.test(s)) {
        const st = this._hass && this._hass.states && this._hass.states[s];
        return !!st && ["on", "true", "home", "open"].includes(String(st.state).toLowerCase());
      }
      return s.toLowerCase() === "true";
    });
  }
  _applyAddButton() {
    const fab = this._root && this._root.querySelector(".add-chore-fab");
    if (!fab) return;
    const hide = !!this._fabModalHidden || this._addButtonHidden();
    if (fab.hidden !== hide) fab.hidden = hide;
    const timed = [].concat((this._config && this._config.hide_add_button) || []).some((r) => typeof r === "string" && r.includes(":") && r.includes("-"));
    if (timed && !this._addBtnTimer) this._addBtnTimer = setInterval(() => this._applyAddButton(), 30000);
    if (!timed && this._addBtnTimer) { clearInterval(this._addBtnTimer); this._addBtnTimer = null; }
  }
  _isAdmin() {
    if (this._kioskElevation) return !!this._kioskElevation.is_admin;
    return !!(this._hass && this._hass.user && this._hass.user.is_admin);
  }
  _myUserId() {
    if (this._kioskElevation) return this._kioskElevation.user_id;
    return this._hass && this._hass.user ? this._hass.user.id : null;
  }
  // reads this._myPermissions (see _fetchMyPermissions below), the CALLER's own effective grants - {permission: bool}
  _hasPermission(key) {
    if (this._isAdmin()) return true;
    if (this._kioskElevation) return !!(this._kioskElevation.permissions && this._kioskElevation.permissions[key]);
    return !!this._myPermissions[key];
  }
  // -- Native HA frontend i18n (same trio as family-week-calendar-card.js
  _t(key, fallback, vars) {
    let str = "";
    try {
      if (this._hass && typeof this._hass.localize === "function") {
        str = this._hass.localize(`component.family_hub.fh_ui.${key}`) || "";
      }
    } catch (e) {
      str = "";
    }
    if (!str) str = fallback;
    if (vars) {
      Object.keys(vars).forEach((k) => {
        str = str.split(`%${k}%`).join(vars[k]);
      });
    }
    return str;
  }
  _baseLanguage(lang) {
    return (lang || "en").split("-")[0].toLowerCase();
  }
  // ROUTINE_CATEGORY_LABELS/WEEKDAY_LABELS are module-level consts (shared with const.py's own fixed ordering
  _routineCategoryLabel(cat) {
    const fallback = ROUTINE_CATEGORY_LABELS[cat] || cat;
    return this._t(`chores.routine_category_${cat}`, fallback);
  }
  _weekdayLabel(idx) {
    const fallback = WEEKDAY_LABELS[idx] || "";
    return this._t(`chores.weekday_${idx}`, fallback);
  }
  _ensureTranslationsLoaded() {
    __fhUseHass(this._hass);
    if (!this._hass || typeof this._hass.loadBackendTranslation !== "function") return;
    const lang = this._baseLanguage(this._hass.language);
    if (this._i18nLoadedLang === lang) {
      // Home Assistant hands cards the hass object that actually knows the newly loaded strings a moment AFTER loadBackendTranslation resolves
      if (this._hass.localize !== this._i18nLocalize) {
        this._i18nLocalize = this._hass.localize;
        // redraw only when our strings changed - a new localize function alone made cards flicker (GitHub issue #16)
        let probe = "";
        try { probe = this._hass.localize("component.family_hub.fh_ui.nav.settings") || ""; } catch (e) { probe = ""; }
        probe = `${this._hass.language}|${probe}`;
        if (probe !== this._i18nLastProbe) {
          this._i18nLastProbe = probe;
          this._onTranslationsReady();
        }
      }
      return;
    }
    if (this._i18nLoading === lang) return;
    this._i18nLoading = lang;
    this._hass
      .loadBackendTranslation("fh_ui", "family_hub")
      .then(() => {
        this._i18nLoadedLang = lang;
        this._i18nLoading = null;
        this._i18nLocalize = this._hass.localize;
        this._onTranslationsReady();
      })
      .catch((e) => {
        this._i18nLoading = null;
        // this used to fail completely silently (see _t's own comment above)
        console.warn("[family_hub] failed to load \"" + lang + "\" translations - staying on English fallback text", e);
      });
  }
  // (GitHub issue #10): dates and times follow the Home Assistant user's own language and time format (Profile > Language / Time format)
  _uiLocale() {
    const h = this._hass;
    const lang = (h && h.locale && h.locale.language) || (h && h.language) || "";
    return lang || undefined;
  }
  _uiHour12() {
    const h = this._hass;
    const tf = h && h.locale && h.locale.time_format;
    if (tf === "12") return true;
    if (tf === "24") return false;
    if (tf === "system") {
      try {
        return new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hour12;
      } catch (e) {
        return undefined;
      }
    }
    return undefined;
  }
  // dates and times as set in the person's Home Assistant profile (language, date format, time format) - see __fhDates
  _fmtDate(d, opts) {
    if (window.__fhDates) return window.__fhDates.date(this._hass, d, opts);
    try {
      return d.toLocaleDateString(this._uiLocale(), opts);
    } catch (e) {
      return d.toLocaleDateString(undefined, opts);
    }
  }
  // PR #51: Home Assistant's own time zone for chore times (undefined = the browser's, e.g. before hass arrives)
  _haTimeZone() {
    return (this._hass && this._hass.config && this._hass.config.time_zone) || undefined;
  }
  _fmtTimeOfDay(d, opts) {
    // PR #51: chore times are shown in Home Assistant's time zone, like the rest of its scheduling
    const tz = this._haTimeZone();
    if (tz) opts = Object.assign({ timeZone: tz }, opts || {});
    if (window.__fhDates) return window.__fhDates.time(this._hass, d, opts);
    const o = Object.assign({ hour: "numeric", minute: "2-digit" }, opts || {});
    const hour12 = this._uiHour12();
    if (hour12 !== undefined && o.hour12 === undefined) o.hour12 = hour12;
    try {
      return d.toLocaleTimeString(this._uiLocale(), o);
    } catch (e) {
      return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
    }
  }
  _fmtDateTime(d, opts) {
    if (window.__fhDates) return window.__fhDates.dateTime(this._hass, d, opts);
    const o = Object.assign({ year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "2-digit" }, opts || {});
    const hour12 = this._uiHour12();
    if (hour12 !== undefined && o.hour12 === undefined) o.hour12 = hour12;
    try {
      return d.toLocaleString(this._uiLocale(), o);
    } catch (e) {
      return d.toLocaleString();
    }
  }
  // Redraws everything that shows translated text.
  _onTranslationsReady() {
    this._applyTranslations();
    this._render();
  }
  _applyTranslations() {
    __fhSweep(this._root || this.shadowRoot);
    if (!this._root) return;
    this._root.querySelectorAll("[data-i18n]").forEach((el) => {
      const key = el.dataset.i18n;
      if (el.dataset.i18nFallback === undefined) el.dataset.i18nFallback = el.textContent;
      el.textContent = this._t(key, el.dataset.i18nFallback);
    });
    this._root.querySelectorAll("[data-i18n-title]").forEach((el) => {
      const key = el.dataset.i18nTitle;
      if (el.dataset.i18nTitleFallback === undefined) {
        el.dataset.i18nTitleFallback = el.getAttribute("title") || el.getAttribute("aria-label") || "";
      }
      const translated = this._t(key, el.dataset.i18nTitleFallback);
      if (el.hasAttribute("title")) el.setAttribute("title", translated);
      if (el.hasAttribute("aria-label")) el.setAttribute("aria-label", translated);
    });
  }
  // kiosk PIN login.
  _kioskMsg(base) {
    return this._kioskElevation ? Object.assign({}, base, { elevation_token: this._kioskElevation.token }) : base;
  }
  async _fetchKioskLoginUsers() {
    if (!this._hass) return;
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/kiosk/list_login_users" });
      this._kioskLoginUsers = (result && result.users) || [];
    } catch (e) {
      this._kioskLoginUsers = [];
    }
  }
  _updateKioskLoginUi() {
    const root = this._root;
    if (!root) return;
    const btn = root.querySelector(".kiosk-login-btn");
    if (!btn) return;
    btn.hidden = !this._kioskElevation && !(this._kioskLoginUsers && this._kioskLoginUsers.length);
    if (this._kioskElevation) {
      btn.textContent = `\u{1F464} ${this._kioskElevation.name} · ${this._t("chores.log_out", "Log out")}`;
      btn.classList.add("active");
      btn.title = this._t("chores.kiosk_logout_title", "Tap to log out of this kiosk session");
    } else {
      btn.textContent = `\u{1F512} ${this._t("chores.login", "Login")}`;
      btn.classList.remove("active");
      btn.title = this._t("chores.kiosk_login_title", "Log in as a specific household member on this kiosk display");
    }
  }
  async _onKioskLoginBtnClick() {
    if (this._kioskElevation) await this._kioskLogout();
    else await this._openKioskLoginModal();
  }
  async _openKioskLoginModal() {
    await this._fetchKioskLoginUsers();
    const root = this._root;
    if (!root) return;
    const overlay = root.querySelector(".kiosk-login-overlay");
    const pickerEl = root.querySelector(".kiosk-login-user-picker");
    const errEl = root.querySelector(".kiosk-login-error");
    const pinEl = root.querySelector(".kiosk-login-pin-input");
    if (errEl) errEl.textContent = "";
    if (pinEl) pinEl.value = "";
    this._kioskLoginSelectedUserId = null;
    if (pickerEl) {
      pickerEl.textContent = "";
      if (!this._kioskLoginUsers.length) {
        const empty = document.createElement("div");
        empty.className = "kiosk-login-empty";
        empty.textContent = __fhT("text.no_one_is_set_up_for_kiosk_login_yet_an", "No one is set up for kiosk login yet - an admin can enable it under Settings > Users.");
        pickerEl.appendChild(empty);
      } else {
        this._kioskLoginUsers.forEach((u) => {
          const btn = document.createElement("button");
          btn.type = "button";
          btn.className = "kiosk-login-user-btn";
          btn.dataset.userId = u.id;
          btn.textContent = u.name;
          btn.addEventListener("click", () => {
            pickerEl.querySelectorAll(".kiosk-login-user-btn").forEach((b) => b.classList.remove("active"));
            btn.classList.add("active");
            this._kioskLoginSelectedUserId = u.id;
            if (pinEl) pinEl.focus();
          });
          pickerEl.appendChild(btn);
        });
      }
    }
    if (overlay) overlay.classList.add("open");
    if (pinEl) pinEl.focus();
  }
  _closeKioskLoginModal() {
    const overlay = this._root && this._root.querySelector(".kiosk-login-overlay");
    if (overlay) overlay.classList.remove("open");
  }
  async _submitKioskLogin() {
    const root = this._root;
    if (!root || !this._hass) return;
    const errEl = root.querySelector(".kiosk-login-error");
    const pinEl = root.querySelector(".kiosk-login-pin-input");
    const userId = this._kioskLoginSelectedUserId;
    const pin = pinEl ? pinEl.value.trim() : "";
    if (!userId) {
      if (errEl) errEl.textContent = __fhT("text.pick_who_s_logging_in_first", "Pick who's logging in first.");
      return;
    }
    if (!pin) {
      if (errEl) errEl.textContent = __fhT("text.enter_a_pin", "Enter a PIN.");
      return;
    }
    try {
      // the actual elevate round trip and the shared elevation state now live in window.__familyHubKioskSession (see its own docstring above)
      await window.__familyHubKioskSession.login(this._hass, userId, pin);
      this._closeKioskLoginModal();
    } catch (e) {
      if (errEl) errEl.textContent = (e && e.message) || __fhT("text.incorrect_pin", "Incorrect PIN.");
      if (pinEl) {
        pinEl.value = "";
        pinEl.focus();
      }
    }
  }
  // called whenever window.__familyHubKioskSession's shared elevation changes - from THIS card's own login/logout
  _onKioskElevationChanged(elevation) {
    this._kioskElevation = elevation;
    if (!this._root) return;
    this._applyAddButton();
    this._updateKioskLoginUi();
    // Everything on the board (which column is "mine", which action buttons show) is derived from _myUserId/_hasPermission
    this._render();
  }
  // the 45-second inactivity timer and its document-wide activity listeners now live entirely in window.__familyHubKioskSession
  async _kioskLogout() {
    if (window.__familyHubKioskSession) await window.__familyHubKioskSession.logout(this._hass);
  }
  _canAssign() {
    return this._hasPermission("can_assign");
  }
  // Mirrors chores_websocket_api.py's _can_write_routine_items(...) exactly (see that function's own docstring for the full reasoning)
  _canManageRoutinesFor(userId) {
    if (this._canAssign()) return true;
    if (this._hasPermission("can_manage_any_routines")) return true;
    if (this._hasPermission("can_manage_own_routines") && userId === this._myUserId()) return true;
    return false;
  }
  // true if the viewer has ANY routine-write grant at all (own, any, or plain can_assign)
  _canManageAnyRoutines() {
    return this._canAssign() || this._hasPermission("can_manage_any_routines") || this._hasPermission("can_manage_own_routines");
  }
  _canVerify() {
    return this._hasPermission("can_verify");
  }
  // PERMISSION_EDIT_CHORE was split out of PERMISSION_ASSIGN - can_assign alone is only enough to create/assign brand new chores now
  _canEditChoreRecord(chore) {
    return this._canEditChore() && (["open", "scheduled"].includes(chore.status) ||
      (["approved", "expired"].includes(chore.status) && !!(chore.recur_type || chore.auto_create_trigger)));
  }
  _canEditChore() {
    return this._hasPermission("can_edit_chore");
  }
  // PERMISSION_STAR_OVERRIDE - gates the one specific field (no_approval_required) that lets a chore's stars pay out instantly with no
  _canStarOverride() {
    return this._hasPermission("can_star_override");
  }
  // Replaces the old single "Doesn't require approval" checkbox with a 2-button toggle group
  _approvalToggleHtml(inputClass, checked, disabled, disabledTitle) {
    const title = disabled ? ` title="${this._escAttr(disabledTitle || "")}"` : "";
    return `
      <div class="approval-toggle-field"${title}>
        <div class="approval-toggle-label">${this._t("chores.approval_label", "Approval")}</div>
        <div class="approval-toggle-btn-group">
          <button type="button" class="approval-toggle-btn${checked ? "" : " active"}" data-value="required" ${disabled ? "disabled" : ""}>${this._t("chores.requires_approval", "Requires approval")}</button>
          <button type="button" class="approval-toggle-btn${checked ? " active" : ""}" data-value="not_required" ${disabled ? "disabled" : ""}>${this._t("chores.does_not_require_approval", "Doesn't require approval")}</button>
        </div>
        <input type="checkbox" class="${inputClass}" hidden ${checked ? "checked" : ""} ${disabled ? "disabled" : ""} />
      </div>
    `;
  }
  // Wires the two buttons rendered by _approvalToggleHtml above
  _wireApprovalToggle(scope, inputClass) {
    const checkbox = scope.querySelector(`.${inputClass}`);
    if (!checkbox) return;
    const group = checkbox.previousElementSibling;
    if (!group || !group.classList.contains("approval-toggle-btn-group")) return;
    group.querySelectorAll(".approval-toggle-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        if (btn.disabled) return;
        group.querySelectorAll(".approval-toggle-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        checkbox.checked = btn.dataset.value === "not_required";
      });
    });
  }
  // Same visual convention as _approvalToggleHtml above (a hidden field driven by a row of buttons), but three options instead of two
  _alarmAudienceToggleHtml(inputClass, value) {
    const v = value === "kiosks" || value === "everyone" ? value : "self";
    const opt = (val, label) => `<button type="button" class="approval-toggle-btn${v === val ? " active" : ""}" data-value="${val}">${label}</button>`;
    return `
      <div class="approval-toggle-field">
        <div class="approval-toggle-label">${this._t("chores.alarm_audience_label", "Who hears this alarm")}</div>
        <div class="approval-toggle-btn-group">
          ${opt("self", this._t("chores.alarm_audience_self", "Just them"))}
          ${opt("kiosks", this._t("chores.alarm_audience_kiosks", "Them + kiosks"))}
          ${opt("everyone", this._t("chores.alarm_audience_everyone", "Everyone"))}
        </div>
        <input type="text" class="${inputClass}" hidden value="${v}" />
      </div>
    `;
  }
  // Wires the three buttons rendered by _alarmAudienceToggleHtml above
  _wireAlarmAudienceToggle(scope, inputClass) {
    const hidden = scope.querySelector(`.${inputClass}`);
    if (!hidden) return;
    const group = hidden.previousElementSibling;
    if (!group || !group.classList.contains("approval-toggle-btn-group")) return;
    group.querySelectorAll(".approval-toggle-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        group.querySelectorAll(".approval-toggle-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        hidden.value = btn.dataset.value;
      });
    });
  }
  // Same PERMISSION_VERIFY-or-PERMISSION_COMPLETE_ANY tier family-hub- goals-card.js's own _canLogForOthers uses
  _canLogGoalsForOthers() {
    return this._canVerify() || this._hasPermission("can_complete_any");
  }
  _canLogGoalProgress(goal) {
    return goal.assigned_to === this._myUserId() || this._canLogGoalsForOthers();
  }

  // --- theming (mirrors family-today-card.js's _defaultTheme/_resolveTheme/_applyThemeVars) ---
  _defaultTheme() {
    return {
      colors: {
        bg: "#fbf7e5", card: "#f5f3f0", border: "#e6ddc4", text: "#423d34", textSecondary: "#96877a",
        accent: "#8f5a00", accentText: "#fff8ea", accent2: "#305545", accent3: "#b5583c",
        surfaceAlt: "#efe6cf", surface2: "#f2eede",
      },
    };
  }
  _defaultSettings() {
    // Root cause: choresConfettiOnComplete is a schema-free Settings key with no backend-side default at all
    return { theme: this._defaultTheme(), useGlobalTheme: true, globalThemeId: "slate", choresConfettiOnComplete: true };
  }
  _getSettings() {
    return this._settingsCache || this._defaultSettings();
  }
  _getDeviceThemeOverride() {
    let raw = "";
    try {
      raw = localStorage.getItem("familyHubDeviceThemeOverrideLocal") || "";
    } catch (e) {
    }
    return raw;
  }
  // Shared by both the new per-card override branch and the existing household-global branch below
  _themeFromGlobalEntry(g) {
    const defaultTheme = this._defaultTheme();
    const colors = {};
    Object.keys(defaultTheme.colors).forEach((k) => {
      const v = g.colors && g.colors[k];
      colors[k] = typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : defaultTheme.colors[k];
    });
    // cardOpacity/glassBlur (the "liquid glass" look - see the Liquid Glass/Liquid Glass Dark built-in presets) aren't part of defaultTheme
    const cardOpacity = typeof g.cardOpacity === "number" ? g.cardOpacity : 100;
    const glassBlur = typeof g.glassBlur === "number" ? g.glassBlur : 0;
    return { colors, fontFamily: (typeof g.fontFamily === "string" && /^[\w\s,'"\-]{1,200}$/.test(g.fontFamily.trim()) ? g.fontFamily.trim() : ""), cardOpacity, glassBlur, background: g.background || null };
  }
  _resolveTheme(settings) {
    const local = settings.theme || this._defaultTheme();
    // a per-card-placement Theme override (set from this card's own native "Edit Card" dialog) wins over everything else
    const cardOverride = this._config && this._config.theme_override;
    if (cardOverride) {
      const g = (this._globalThemes || []).find((t) => t && t.id === cardOverride);
      if (g) return this._themeFromGlobalEntry(g);
    }
    // a holiday background set to change the theme wins while it's showing
    if (window.__fhHolidayTheme) {
      if (!this.__fhHolidaySub) this.__fhHolidaySub = window.__fhHolidayTheme.subscribe(() => { if (this.isConnected) this._applyThemeVars(); });
      const holidayThemeId = window.__fhHolidayTheme.themeId(this._hass);
      const hg = holidayThemeId && (this._globalThemes || []).find((t) => t && t.id === holidayThemeId);
      if (hg) return this._themeFromGlobalEntry(hg);
    }
    const override = this._getDeviceThemeOverride();
    const useGlobalTheme = override ? override !== "__default__" : settings.useGlobalTheme;
    const globalThemeId = override ? (override === "__default__" ? "" : override) : settings.globalThemeId;
    if (!useGlobalTheme || !globalThemeId) return local;
    const g = (this._globalThemes || []).find((t) => t && t.id === globalThemeId);
    if (!g) return local;
    return this._themeFromGlobalEntry(g);
  }
  _hexToRgba(hex, alpha) {
    const h = (hex || "#000000").replace("#", "");
    if (h.length !== 6) return "rgba(0,0,0,0)";
    const r = parseInt(h.substr(0, 2), 16);
    const g = parseInt(h.substr(2, 2), 16);
    const b = parseInt(h.substr(4, 2), 16);
    const a = Math.max(0, Math.min(1, typeof alpha === "number" ? alpha : 1));
    return `rgba(${r}, ${g}, ${b}, ${a})`;
  }
  // see window.__familyHubThemeCache's own comment above the class for the full "why a key, not one shared blob" reasoning.
  _familyHubThemeCacheKey() {
    const cardOverride = this._config && this._config.theme_override;
    if (cardOverride) return `card:${cardOverride}`;
    const deviceOverride = this._getDeviceThemeOverride();
    if (deviceOverride) return `device:${deviceOverride}`;
    return "household";
  }
  _fhThemeBgVars(bg) {
    const img = bg && typeof bg.image === "string" && bg.image ? bg.image : "";
    if (!img) return { "--fc-bg-image": "none", "--fc-bg-overlay-image": "none", "--fc-bg-size": "cover", "--fc-bg-position": "center" };
    const ov = this._hexToRgba(/^#[0-9a-fA-F]{6}$/.test(bg.overlayColor || "") ? bg.overlayColor : "#000000", Number(bg.overlayOpacity) || 0);
    return {
      "--fc-bg-image": `url("${img.replace(/"/g, '\\"')}")`,
      "--fc-bg-overlay-image": `linear-gradient(${ov}, ${ov})`,
      "--fc-bg-size": bg.size === "repeat" ? "auto" : bg.size || "cover",
      "--fc-bg-position": bg.position || "center",
    };
  }
  _applyThemeVars() {
    const theme = this._resolveTheme(this._getSettings());
    // same "liquid glass" support family-week-calendar-card.js has - a theme's cardOpacity/glassBlur (100/0 defaults
    const cardOpacity = typeof theme.cardOpacity === "number" ? theme.cardOpacity : 100;
    const glassBlur = typeof theme.glassBlur === "number" ? theme.glassBlur : 0;
    // built as a plain object first (rather than each var going straight into its own setProperty call
    const vars = {
      "--fc-font-family": theme.fontFamily || "",
      "--fc-bg": theme.colors.bg,
      "--fc-card": this._hexToRgba(theme.colors.card, cardOpacity / 100),
      "--fc-border": theme.colors.border,
      "--fc-text": theme.colors.text,
      "--fc-text-secondary": theme.colors.textSecondary,
      "--fc-accent": theme.colors.accent,
      "--fc-accent-text": theme.colors.accentText,
      "--fc-accent2": theme.colors.accent2,
      "--fc-accent3": theme.colors.accent3,
      "--fc-surface-alt": this._hexToRgba(theme.colors.surfaceAlt, cardOpacity / 100),
      "--fc-surface2": this._hexToRgba(theme.colors.surface2, cardOpacity / 100),
      "--fc-glass-blur": `${glassBlur}px`,
      // #57: no backdrop-filter at all without real glass - even blur(0px) costs a render pass on wall tablets
      "--fc-glass-filter": glassBlur > 0 ? `blur(${glassBlur}px)` : "none",
    };
        // the theme's own background image (the Liquid Glass aurora, or any image a theme sets in Theme Builder) now paints behind this card too
    Object.assign(vars, this._fhThemeBgVars(theme.background));
    Object.keys(vars).forEach((name) => this.style.setProperty(name, vars[name]));
    if (window.__familyHubThemeCache) window.__familyHubThemeCache.set(this._familyHubThemeCacheKey(), vars);
  }
  // applies whatever theme this device/placement last actually resolved to, SYNCHRONOUSLY
  _applyCachedThemeVarsIfAny() {
    if (!window.__familyHubThemeCache) return;
    const cached = window.__familyHubThemeCache.get(this._familyHubThemeCacheKey());
    if (!cached) return;
    Object.keys(cached).forEach((name) => {
      if (typeof cached[name] === "string") this.style.setProperty(name, cached[name]);
    });
  }
  async _fetchSettings() {
    if (!this._hass) return;
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/get_settings" });
      const raw = result && result.settings;
      this._settingsCache = raw && typeof raw === "object" ? Object.assign(this._defaultSettings(), raw) : this._defaultSettings();
    } catch (e) {
      if (!this._settingsCache) this._settingsCache = this._defaultSettings();
    }
    this._applyThemeVars();
    // goalsShowInChores can change out from under a card that's already on screen
    if (window.__familyHubFabCoordinator) {
      window.__familyHubFabCoordinator.updateClientMeta(this, { providesGoalTab: this._goalsInChoresEnabled() });
    }
  }
  async _fetchGlobalThemes() {
    let custom = [];
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "theme_builder/list" });
      custom = (result && Array.isArray(result.themes)) ? result.themes : [];
    } catch (e) {
      custom = [];
    }
    // also merge in every installed native Home Assistant theme - duplicated
    this._globalThemes = custom.concat(this._nativeHaThemeEntries());
    this._applyThemeVars();
  }
  // -- Native HA theme support (duplicated from family-week-calendar- card.js's identical methods
  _haVarsToBuilderColors(vars) {
    const v = vars || {};
    const accent = v["primary-color"];
    return {
      bg: v["primary-background-color"],
      card: v["card-background-color"] || v["ha-card-background"],
      border: v["divider-color"],
      text: v["primary-text-color"],
      textSecondary: v["secondary-text-color"],
      accent: accent,
      accentText: v["text-primary-color"],
      accent2: v["accent-color"] || accent,
      accent3: v["warning-color"],
      surfaceAlt: v["secondary-background-color"],
      surface2: v["secondary-background-color"],
    };
  }
  _haThemeCssVars(name) {
    const themes = (this._hass && this._hass.themes && this._hass.themes.themes) || {};
    const theme = themes[name];
    if (!theme) return {};
    const vars = {};
    for (const key of Object.keys(theme)) {
      if (key === "modes") continue;
      vars[key] = theme[key];
    }
    if (theme.modes) {
      const dark = !!(this._hass && this._hass.themes && this._hass.themes.darkMode);
      const modeVars = theme.modes[dark ? "dark" : "light"] || {};
      for (const key of Object.keys(modeVars)) vars[key] = modeVars[key];
    }
    return vars;
  }
  _haDefaultCssVars() {
    try {
      if (typeof getComputedStyle !== "function" || !document || !document.documentElement) return {};
      const style = getComputedStyle(document.documentElement);
      const keys = [
        "primary-color", "text-primary-color", "primary-background-color", "secondary-background-color",
        "card-background-color", "primary-text-color", "secondary-text-color", "divider-color",
        "accent-color", "warning-color", "ha-card-background",
      ];
      const vars = {};
      keys.forEach((k) => {
        const val = style.getPropertyValue(`--${k}`);
        if (val && val.trim()) vars[k] = val.trim();
      });
      return vars;
    } catch (e) {
      return {};
    }
  }
  // Note: this card's own theme shape has no `fonts` concept - only `colors`/`cardOpacity`/`glassBlur` are ever read via _themeFromGlobalEntry
  _nativeHaThemeEntries() {
    const entries = [
      {
        id: "ha:__default__",
        name: "Default (Home Assistant)",
        colors: this._haVarsToBuilderColors(this._haDefaultCssVars()),
        native: true,
      },
    ];
    const themes = (this._hass && this._hass.themes && this._hass.themes.themes) || {};
    Object.keys(themes)
      .filter((name) => name.indexOf("Theme Builder - ") !== 0)
      .sort((a, b) => a.localeCompare(b))
      .forEach((name) => {
        entries.push({
          id: "ha:" + name,
          name: name,
          colors: this._haVarsToBuilderColors(this._haThemeCssVars(name)),
          native: true,
        });
      });
    return entries;
  }
  async _fetchUsers() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/list_users" });
      this._users = (result && Array.isArray(result.users)) ? result.users : [];
    } catch (e) {
      this._users = [];
    }
  }
  // 2026.11.1.7: who's away which days, from day badges marked "home" or "away" (presence.py) - a custody schedule
  async _fetchPresence() {
    if (!this._hass || !this._hass.connection) return;
    try {
      const res = await this._hass.connection.sendMessagePromise({ type: "family_hub/presence/get" });
      const before = JSON.stringify(this._presence || null);
      this._presence = res && res.away ? res : { away: {} };
      if (before !== JSON.stringify(this._presence)) this._render();
    } catch (e) {
      this._presence = this._presence || { away: {} };
    }
  }
  _localDayKey(d) {
    const x = d ? new Date(d) : new Date(this._schedNow || Date.now());
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  }
  _isAwayOn(userId, day) {
    const days = this._presence && this._presence.away && this._presence.away[userId];
    return !!(days && days.includes(day || this._localDayKey()));
  }
  // --- 2026.12.4 (#54): approvals still waiting from earlier days -------------------------------------------------------
  // A chore done but not checked before today, a repeating chore or routine item whose stars were held at its next day
  // (household setting "Old approvals"), all in one list above the board for whoever can approve.
  async _fetchWaitingApprovals() {
    if (!this._hass || !this._canVerify()) {
      if (this._waitingApprovals && this._waitingApprovals.length) { this._waitingApprovals = []; this._renderWaitingApprovals(); }
      return;
    }
    try {
      const r = await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/approvals/list" }));
      this._waitingApprovals = r && r.can_approve && Array.isArray(r.waiting) ? r.waiting : [];
    } catch (e) {
      this._waitingApprovals = [];
    }
    this._renderWaitingApprovals();
  }
  _renderWaitingApprovals() {
    const box = this._root && this._root.querySelector(".waiting-approvals");
    if (!box) return;
    const items = this._canVerify() ? (this._waitingApprovals || []) : [];
    if (!items.length) {
      box.hidden = true;
      box.innerHTML = "";
      return;
    }
    box.hidden = false;
    const open = !!this._waitingApprovalsOpen;
    const head = `<button type="button" class="wa-head" aria-expanded="${open}">&#9203; ${this._esc(this._t("chores.waiting_approvals", "%n% waiting from earlier days", { n: String(items.length) }))}<span class="wa-chev">${open ? "&#9662;" : "&#9656;"}</span></button>`;
    const rows = open ? items.map((it) => {
      const when = it.day ? this._fmtDate(new Date(it.day + "T12:00:00"), { weekday: "short", month: "short", day: "numeric" }) : "";
      const kind = it.kind === "routine" ? this._t("chores.waiting_kind_routine", "Routine") : this._t("chores.waiting_kind_chore", "Chore");
      return `<div class="wa-row" data-id="${this._escAttr(it.id)}">
        <span class="wa-who">${this._esc(this._userName(it.user_id) || "")}</span>
        <span class="wa-what">${this._esc(it.title)}<small>${this._esc(kind)} &middot; ${this._esc(when)}${it.stars ? ` &middot; &#11088; ${it.stars}` : ""}</small></span>
        <button type="button" class="wa-btn wa-yes" data-id="${this._escAttr(it.id)}" data-approve="1">&#10003; ${this._esc(this._t("chores.approve", "Approve"))}</button>
        <button type="button" class="wa-btn wa-no" data-id="${this._escAttr(it.id)}" data-approve="0">&#10005; ${this._esc(this._t("chores.waiting_decline", "Decline"))}</button>
      </div>`;
    }).join("") : "";
    box.innerHTML = head + (open ? `<div class="wa-list">${rows}</div>` : "");
    box.querySelector(".wa-head").addEventListener("click", () => {
      this._waitingApprovalsOpen = !this._waitingApprovalsOpen;
      this._renderWaitingApprovals();
    });
    box.querySelectorAll(".wa-btn").forEach((b) => b.addEventListener("click", () => this._resolveWaitingApproval(b.dataset.id, b.dataset.approve === "1", b)));
  }
  async _resolveWaitingApproval(id, approve, btn) {
    if (!id || !this._hass) return;
    if (btn) btn.disabled = true;
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/approvals/resolve", approval_id: id, approve: !!approve }));
      this._waitingApprovals = (this._waitingApprovals || []).filter((it) => it.id !== id);
      if (approve && this._confettiOnCompleteEnabled()) this._fireConfetti();
    } catch (e) {
      this._showToast((e && e.message) || this._t("chores.waiting_failed", "Couldn't do that - try again."));
    }
    this._renderWaitingApprovals();
    this._fetchChores();
  }
  async _fetchChores() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/chores/list", include_bin: true });
      const all = (result && Array.isArray(result.chores)) ? result.chores : [];
      // 2026.11.3.11 daily chores: a chore waiting in someone's bin isn't on the board until it's dealt to them
      this._binChores = all.filter((c) => this._isWaitingInBin(c));
      this._chores = all.filter((c) => !this._isWaitingInBin(c));
    } catch (e) {
      this._chores = [];
      this._binChores = [];
    }
    this._fetchDaily();
    this._fetchWaitingApprovals();
    this._render();
    // a chore changed, so its place on the schedule (and its next repeats) may have too
    if (this._scheduleViewEnabled()) this._fetchSchedule();
    // 2026.11.3: whose phone Family Hub has locked (Family Link / Family Safety), for the Unlock button
    this._fetchScreen();
    // approving or finishing a chore changes stars, so the header balances follow every chore refresh
    if (this._config && (this._config.show_stars || this._config.kid_view) && !this._showRewardsColumn()) this._fetchRewardsState();
  }
  // fetched for EVERY user, not just admins - family_hub/ permissions/get_mine is open to any authenticated household member and returns only

  // -- Screen time (2026.11.3) - Google Family Link / Microsoft Family Safety through Home Assistant (see screen_time.py)
  async _fetchScreen() {
    if (!this._hass || !this._hass.connection) return;
    let st = null;
    try { st = await this._hass.connection.sendMessagePromise({ type: "family_hub/screen_time/state" }); } catch (e) { st = null; }
    const was = JSON.stringify(this._screen || null);
    this._screen = st || null;
    if (JSON.stringify(this._screen) !== was) this._render();
  }
  _screenInstalled() {
    return !!(this._screen && (this._screen.installed || []).length);
  }
  _screenPerson(uid) {
    return (this._screen && this._screen.people && this._screen.people[uid]) || null;
  }
  // the chore form's "Lock their phone while doing this" (only when Family Link or Family Safety is installed)
  _screenLockFieldHtml(chore) {
    if (!this._screenInstalled()) return "";
    const lock = (chore && chore.screen_lock) || null;
    const on = !!(lock && lock.on);
    const unlock = (lock && lock.unlock) || "done";
    const opt = (v, label) => `<option value="${v}"${unlock === v ? " selected" : ""}>${this._esc(label)}</option>`;
    return `<div class="remind-check-row"><label class="remind-check-opt"><input type="checkbox" class="f-screen-lock"${on ? " checked" : ""} /> &#128274; ${this._esc(this._t("screen.lock_while", "Lock their phone while doing this"))}</label></div>
      <div class="field f-screen-unlock-field"${on ? "" : " hidden"}><label>${this._esc(this._t("screen.unlock_when", "Unlock when"))}</label><select class="f-screen-unlock">${opt("done", this._t("screen.unlock_done", "They tap Done"))}${opt("timer", this._t("screen.unlock_timer", "The timer runs out"))}${opt("approved", this._t("screen.unlock_approved", "A grown-up approves it"))}</select>
      <div class="remind-hint">${this._esc(this._t("screen.unlock_hint", "It locks when they start its timer or mark it in progress. Only unlocks what Family Hub locked: a phone already locked for bedtime stays locked."))}</div></div>`;
  }
  _wireScreenLockField(box) {
    const cb = box.querySelector(".f-screen-lock");
    const f = box.querySelector(".f-screen-unlock-field");
    if (cb && f) cb.addEventListener("change", () => { f.hidden = !cb.checked; });
  }
  _screenLockFromForm(box, payload) {
    const cb = box.querySelector(".f-screen-lock");
    if (!cb) return;
    const sel = box.querySelector(".f-screen-unlock");
    payload.screen_lock = cb.checked ? { on: true, unlock: (sel && sel.value) || "done" } : null;
  }
  async _screenUnlockNow(uid) {
    try {
      this._screen = await this._hass.connection.sendMessagePromise({ type: "family_hub/screen_time/unlock", user_id: uid });
    } catch (e) {
      this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message: this._t("screen.unlock_failed", "That didn't unlock - check Family Link / Family Safety in Home Assistant.") }, bubbles: true, composed: true }));
    }
    this._render();
  }

  // -- Timers ----------------------------------------------------- "2 hours of gaming
  async _fetchTimers() {
    if (!this._hass) return;
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/timers/list" });
      this._timers = (result && result.timers) || [];
    } catch (e) {
      this._timers = [];
    }
    this._renderTimerCountdowns();
  }
  // Repaints just the countdown text in place, every second, without a full re-render
  _startTimerTicker() {
    if (this._timerTicker) return;
    this._timerTicker = setInterval(() => this._renderTimerCountdowns(), 1000);
  }
  _stopTimerTicker() {
    if (this._timerTicker) clearInterval(this._timerTicker);
    this._timerTicker = null;
  }
  _timerFor(predicate) {
    return (this._timers || []).find(predicate) || null;
  }
  _choreTimer(choreId) {
    return this._timerFor((t) => t.kind === "chore" && t.chore_id === choreId);
  }
  _rewardTimerFor(userId) {
    return this._timerFor((t) => t.kind === "reward" && t.user_id === userId);
  }
  // Mirrors timer_engine.remaining_seconds exactly - derived, never a stored counter, which is why a page reload
  _familyHubClientId() {
    if (this.__fhClientId) return this.__fhClientId;
    try {
      let id = sessionStorage.getItem("family_hub_client_id");
      if (!id) {
        id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
        sessionStorage.setItem("family_hub_client_id", id);
      }
      this.__fhClientId = id;
    } catch (e) {
      // Private browsing / storage blocked - an in-memory id still lets
      // the alarm work for this one page view, just not survive a reload.
      this.__fhClientId = this.__fhClientId || `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
    }
    return this.__fhClientId;
  }
  _timerRemainingSeconds(timer) {
    if (!timer) return 0;
    // when this timer is running on an adopted native HA timer.* helper
    const entityId = timer.entity_id;
    if (entityId && this._hass && this._hass.states && this._hass.states[entityId]) {
      const attrs = this._hass.states[entityId].attributes || {};
      const finishesAt = Date.parse(attrs.finishes_at);
      if (Number.isFinite(finishesAt)) return Math.max(0, Math.round((finishesAt - Date.now()) / 1000));
    }
    if (!timer.started_at) return 0;
    const started = Date.parse(timer.started_at);
    if (!Number.isFinite(started)) return 0;
    const ends = started + (Number(timer.duration_minutes) || 0) * 60000;
    return Math.max(0, Math.round((ends - Date.now()) / 1000));
  }
  _formatTimerRemaining(seconds) {
    const s = Math.max(0, Math.floor(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    // Hours only appear once there actually are some - "1:05:00" for a two-hour reward
    if (h > 0) return `${h}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
    return `${m}:${String(sec).padStart(2, "0")}`;
  }
  _formatTimerLength(minutes) {
    const m = Number(minutes) || 0;
    if (m >= 60 && m % 60 === 0) return `${m / 60}h`;
    if (m > 60) return `${Math.floor(m / 60)}h${m % 60}m`;
    return `${m}m`;
  }
  _renderTimerCountdowns() {
    if (!this._root) return;
    // kiosk-side sound+modal alarm for whichever ONE running timer this exact browser tab started, if it opted into alarm-style delivery
    if (window.__familyHubTimerAlarm) {
      window.__familyHubTimerAlarm.check(this._timers, this._familyHubClientId(), (t) => this._timerRemainingSeconds(t));
    }
    let anyExpired = false;
    this._root.querySelectorAll("[data-timer-uid]").forEach((el) => {
      const timer = this._timerFor((t) => t.uid === el.dataset.timerUid);
      if (!timer) return;
      const left = this._timerRemainingSeconds(timer);
      el.textContent = this._formatTimerRemaining(left);
      if (left <= 0) anyExpired = true;
    });
    // The moment a countdown visibly hits zero, ask the backend what actually happened rather than guessing
    if (anyExpired && !this._timerExpiryRefreshPending) {
      this._timerExpiryRefreshPending = true;
      setTimeout(() => {
        this._timerExpiryRefreshPending = false;
        this._fetchTimers();
        if (typeof this._fetchChores === "function") this._fetchChores();
        if (typeof this._fetchRewardsState === "function") this._fetchRewardsState();
      }, 2000);
    }
  }
  async _startChoreTimer(choreId) {
    if (!choreId || !this._hass) return;
    try {
      await this._hass.connection.sendMessagePromise(
        this._kioskMsg({ type: "family_hub/timers/start_chore", chore_id: choreId, client_id: this._familyHubClientId() })
      );
    } catch (e) {
      // Surfaced rather than swallowed - the realistic failures here are "you've already got a chore timer running" and "that's not your chore,"
      window.alert((e && e.message) || __fhT("text.couldn_t_start_that_timer", "Couldn't start that timer."));
    }
    await this._fetchTimers();
    this._render();
  }
  async _cancelTimer(uid) {
    if (!uid || !this._hass) return;
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/timers/cancel", uid }));
    } catch (e) {
    }
    await this._fetchTimers();
    this._render();
  }

  async _fetchMyPermissions() {
    if (!this._hass) return;
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/permissions/get_mine" });
      this._myPermissions = (result && result.permissions) || {};
    } catch (e) {
      this._myPermissions = {};
    }
  }
  // Powers the optional Rewards column (see _showRewardsColumn/ _rewardsColumnHtml below)
  async _fetchRewardsState() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/get_state" });
      this._balances = (result && result.balances) || {};
      this._catalog = (result && result.catalog) || [];
    } catch (e) {
      // keep whatever we had
    }
    this._render();
  }
  // routinesEnabled is the per-household on/off switch for the whole Routines feature
  _routinesEnabled() {
    return !!(this._settingsCache && this._settingsCache.routinesEnabled);
  }
  // goalsShowInChores, same household-wide Settings-toggle shape as routinesEnabled just above (see const.py's SETTINGS_KEY_GOALS_IN_CHORES)
  _goalsInChoresEnabled() {
    return !!(this._settingsCache && this._settingsCache.goalsShowInChores);
  }
  // Powers the per-person Goals block (see _goalsBlockHtml) - one flat list for the whole household, filtered client-side per person
  async _fetchGoals() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/goals/list" });
      this._goals = (result && Array.isArray(result.goals)) ? result.goals : [];
    } catch (e) {
      // keep whatever we had
    }
    this._render();
  }
  // Powers the per-person Morning/Afternoon/Night accordions rendered into each user's own column (see _routinesBlockHtml)
  async _fetchRoutines() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/routines/list" });
      this._routineItems = (result && Array.isArray(result.items)) ? result.items : [];
    } catch (e) {
      this._routineItems = [];
    }
    this._render();
  }
  // choresShowRewardsColumn lives on the same schema-free Settings blob as everything else (see _fetchSettings) - opt-in/off by default
  _showRewardsColumn() {
    return !!(this._settingsCache && this._settingsCache.choresShowRewardsColumn);
  }
  // choresConfettiOnComplete lives on the same schema-free Settings blob as choresShowRewardsColumn/routinesEnabled/goalsShow InChores just
  _confettiOnCompleteEnabled() {
    return !!(this._settingsCache && this._settingsCache.choresConfettiOnComplete);
  }
  // Root cause: this used to append the overlay to `this._root`
  _confettiCss() {
    return `
      .chore-confetti-overlay { position: fixed; top: 0; right: 0; bottom: 0; left: 0; pointer-events: none; z-index: 9999; overflow: hidden; }
      .chore-confetti-piece { position: absolute; top: -12px; width: 8px; height: 14px; opacity: 0.95; animation-name: chore-confetti-fall; animation-timing-function: cubic-bezier(0.35, 0, 0.65, 1); animation-fill-mode: forwards; }
      @keyframes chore-confetti-fall {
        0% { transform: translateY(0) rotate(0deg); opacity: 1; }
        85% { opacity: 1; }
        100% { transform: translateY(110vh) rotate(var(--chore-confetti-rot)); opacity: 0; }
      }
    `;
  }
  _fireConfetti() {
    const COLORS = ["#f94144", "#f3722c", "#f9c74f", "#90be6d", "#43aa8b", "#577590", "#f8961e", "#f9844a"];
    const portal = document.createElement("div");
    portal.className = "fh-chore-confetti-portal";
    const style = document.createElement("style");
    style.textContent = this._confettiCss();
    portal.appendChild(style);
    const overlay = document.createElement("div");
    overlay.className = "chore-confetti-overlay";
    portal.appendChild(overlay);
    const PIECE_COUNT = 70;
    let maxLifetimeMs = 0;
    for (let i = 0; i < PIECE_COUNT; i++) {
      const piece = document.createElement("span");
      piece.className = "chore-confetti-piece";
      const durationS = 1.5 + Math.random() * 1.2;
      const delayS = Math.random() * 0.35;
      const rotationDeg = (360 + Math.random() * 720) * (Math.random() < 0.5 ? -1 : 1);
      piece.style.left = `${Math.random() * 100}%`;
      piece.style.background = COLORS[Math.floor(Math.random() * COLORS.length)];
      piece.style.animationDuration = `${durationS}s`;
      piece.style.animationDelay = `${delayS}s`;
      piece.style.setProperty("--chore-confetti-rot", `${rotationDeg}deg`);
      if (Math.random() < 0.5) piece.style.borderRadius = "50%";
      overlay.appendChild(piece);
      maxLifetimeMs = Math.max(maxLifetimeMs, (durationS + delayS) * 1000);
    }
    document.body.appendChild(portal);
    if (!this._confettiPortals) this._confettiPortals = [];
    this._confettiPortals.push(portal);
    setTimeout(() => {
      portal.remove();
      if (this._confettiPortals) {
        const idx = this._confettiPortals.indexOf(portal);
        if (idx !== -1) this._confettiPortals.splice(idx, 1);
      }
    }, maxLifetimeMs + 200);
  }
  // Reads a fresh copy of the settings blob right before writing, rather than trusting this card's own (possibly long-stale
  async _toggleRewardsColumn() {
    if (!this._hass || !this._isAdmin()) return;
    const next = !this._showRewardsColumn();
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/get_settings" });
      const fresh = (result && result.settings && typeof result.settings === "object") ? result.settings : (this._settingsCache || {});
      const merged = Object.assign({}, fresh, { choresShowRewardsColumn: next });
      await this._hass.connection.sendMessagePromise({ type: "family_hub/set_settings", settings: merged });
      this._settingsCache = Object.assign(this._defaultSettings(), merged);
      if (next) await this._fetchRewardsState();
    } catch (e) {
      // no-op - button just stays in its last-known state
    }
    this._render();
  }
  // Redeeming a reward from the mini Rewards column - named distinctly from _claim(id) just above (chore claiming
  async _claimReward(itemId) {
    const statusEl = this._root.querySelector(`.rewards-catalog-item[data-id="${itemId}"] .rewards-claim-status`);
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/rewards/redeem", item_id: itemId }));
      await this._fetchRewardsState();
    } catch (e) {
      if (statusEl) statusEl.textContent = __fhT("text.not_enough_stars_yet", "Not enough stars yet.");
    }
  }
  // memberUserIds lives on the Settings blob (see const.py's SETTINGS_KEY_MEMBER_USER_IDS)
  _isFamilyHubMember(userId) {
    const memberIds = (this._settingsCache && this._settingsCache.memberUserIds) || [];
    return memberIds.includes(userId);
  }
  // a second, narrower opt-out UNDER Family Hub membership - see const.py's own "v121+" docstring right after SETTINGS_KEY_MEMBER_USER_IDS for
  _isChoresIncluded(userId) {
    if (!this._isFamilyHubMember(userId)) return false;
    const profiles = (this._settingsCache && this._settingsCache.userProfiles) || {};
    const profile = profiles[userId];
    // a kiosk account (a shared tablet login) is never on Chores, Rewards or Goals
    return !profile || (profile.includeInChores !== false && !profile.isKioskAccount);
  }
  // Being added to Family Hub AND included in Chores is the gate for the Chores board
  _memberUsers() {
    return this._users.filter((u) => this._isChoresIncluded(u.id));
  }
  _userName(id) {
    if (id === CHORE_BIN_SENTINEL) return "Chore Bin";
    const u = this._users.find((x) => x.id === id);
    return u ? u.name : id || "Unassigned";
  }
  // A person's own custom color (settings.userProfiles[id].color, set on the Users tab of the calendar card's Settings
  _userColor(id) {
    const profiles = (this._settingsCache && this._settingsCache.userProfiles) || {};
    const custom = profiles[id] && profiles[id].color;
    if (custom) return custom;
    const idx = this._users.findIndex((x) => x.id === id);
    return idx >= 0 ? PALETTE[idx % PALETTE.length] : "#c9c2b3";
  }

  _build() {
    this._built = true;
    // applied BEFORE attachShadow/the first innerHTML paint - see _applyCachedThemeVarsIfAny's own comment and window.__familyHub ThemeCache's
    this._applyCachedThemeVarsIfAny();
    this.attachShadow({ mode: "open" });
    const root = this.shadowRoot;
    root.innerHTML = `
      <style>${this._css()}</style>
      <ha-card>
        <div class="header">
          <div class="title"></div>
          <div class="actions">
            <button class="daily-chores-btn" title="Daily chores: how many each person gets a day" data-i18n-title="chores.daily_btn_title" hidden>&#129530;</button>
            <button class="schedule-view-toggle-btn" title="Show the chore schedule" data-i18n-title="chores.schedule_toggle_show">&#128197;</button>
            <button class="compact-view-toggle-btn" title="Switch to compact view" data-i18n-title="chores.compact_view_show">&#9776;</button>
            <button class="rewards-toggle-btn" title="Show/hide the Rewards column" data-i18n-title="chores.rewards_toggle_title" hidden>&#11088;</button>
            <button class="kiosk-login-btn" title="Log in as a specific household member on this kiosk display" data-i18n-title="chores.kiosk_login_title" hidden>&#128274; <span data-i18n="chores.login">Login</span></button>
          </div>
        </div>
        <div class="person-pills" hidden></div>
        <div class="waiting-approvals" hidden></div>
        <div class="board"></div>
      </ha-card>
      <div class="modal-overlay create-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay edit-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay detail-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay reject-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay daily-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay kiosk-login-overlay">
        <div class="modal-box kiosk-login-box">
          <button type="button" class="detail-close-btn kiosk-login-close" title="Close" data-i18n-title="common.close">&#10005;</button>
          <h2>&#128274; <span data-i18n="chores.kiosk_login_heading">Kiosk login</span></h2>
          <div class="kiosk-login-user-picker"></div>
          <input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" class="kiosk-login-pin-input" placeholder="PIN" />
          <div class="kiosk-login-error"></div>
          <div class="modal-actions">
            <button class="cancel-btn kiosk-login-cancel" data-i18n="common.cancel">Cancel</button>
            <button class="save-btn kiosk-login-submit" data-i18n="chores.log_in">Log in</button>
          </div>
        </div>
      </div>
      <button class="add-chore-fab" title="Add a chore" data-i18n-title="chores.add_a_chore" aria-haspopup="true">&#65291;</button>
    `;
    this._root = root;
    // A fixed round + button in the bottom-right corner, matching family-week-calendar-card.js's own add-event-fab pixel-for-pixel
    this._applyAddButton();
    root.querySelector(".add-chore-fab").addEventListener("click", () => this._addButtonHidden() ? null : this._openCreateModal());
    root.querySelector(".rewards-toggle-btn").addEventListener("click", () => this._toggleRewardsColumn());
    root.querySelector(".compact-view-toggle-btn").addEventListener("click", () => this._toggleCompactView());
    root.querySelector(".schedule-view-toggle-btn").addEventListener("click", () => this._toggleScheduleView());
    root.querySelector(".daily-chores-btn").addEventListener("click", () => this._openDailyModal());
    root.querySelectorAll(".modal-overlay").forEach((ov) => {
      ov.addEventListener("click", (e) => {
        if (e.target === ov) ov.classList.remove("open");
      });
    });
    root.querySelector(".board").addEventListener("click", (e) => {
      if (this._kidViewActive() && this._onKidBoardClick(e)) return;
      this._onBoardClick(e);
    });
    root.querySelector(".board").addEventListener("pointerdown", (e) => this._kidOnPointerDown(e), { passive: true });
    root.querySelector(".board").addEventListener("pointerup", (e) => this._kidOnPointerUp(e), { passive: true });
    // kiosk PIN login - see _onKioskLoginBtnClick's own
    // docstring for the full picture.
    root.querySelector(".kiosk-login-btn").addEventListener("click", () => this._onKioskLoginBtnClick());
    root.querySelector(".kiosk-login-close").addEventListener("click", () => this._closeKioskLoginModal());
    root.querySelector(".kiosk-login-cancel").addEventListener("click", () => this._closeKioskLoginModal());
    root.querySelector(".kiosk-login-submit").addEventListener("click", () => this._submitKioskLogin());
    root.querySelector(".kiosk-login-pin-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") this._submitKioskLogin();
    });
    // the 45-second idle-reset activity listeners moved to window.__familyHubKioskSession itself (bound once, at the document level
  }

  // Anyone can ask for stars for themselves; asking for someone else takes assign permission
  // (the backend checks the same rule). Approving uses the normal verify permission.
  _canRequestStarsFor(colId) {
    if (!this._config.allow_star_requests || !colId || colId === CHORE_BIN_SENTINEL) return false;
    const me = this._myUserId();
    return (!!me && colId === me) || this._canAssign();
  }
  // The "Ask for stars" tab in the + button's New pop-up: for yourself if you're in Family Hub,
  // or for anyone with assign permission.
  _canRequestStarsAny() {
    if (!this._config.allow_star_requests) return false;
    const me = this._myUserId();
    return this._canAssign() || (!!me && this._memberUsers().some((u) => u.id === me));
  }
  _starRequestPaneHtml() {
    const me = this._myUserId();
    const choices = this._memberUsers().filter((u) => this._canRequestStarsFor(u.id));
    const forField = this._canAssign() && choices.length > 1
      ? `<div class="field"><label>${this._esc(this._t("chores.star_request_for", "For"))}</label><select class="s-for">${choices
          .map((u) => `<option value="${u.id}"${u.id === me ? " selected" : ""}>${this._esc(u.name)}</option>`)
          .join("")}</select></div>`
      : "";
    return `
      ${forField}
      <div class="field"><label>${this._esc(this._t("chores.star_request_what", "What did you do?"))}</label><input type="text" class="s-title" maxlength="120" placeholder="${this._escAttr(this._t("chores.star_request_what_placeholder", "Helped carry in the groceries"))}"></div>
      <div class="field"><label>${this._esc(this._t("chores.star_request_how_many", "How many stars?"))}</label><input type="number" class="s-stars" min="1" max="100" value="1" inputmode="numeric"></div>
      <div class="field"><label>${this._esc(this._t("chores.star_request_note", "Anything else? (optional)"))}</label><input type="text" class="s-note" maxlength="200"></div>
      <div class="star-request-hint">${this._esc(this._t("chores.star_request_hint", "Someone who can approve chores will approve it or send it back."))}</div>
    `;
  }
  async _submitStarRequest(overlay, box) {
    const errEl = box.querySelector(".form-error");
    const title = box.querySelector(".s-title").value.trim();
    const stars = parseInt(box.querySelector(".s-stars").value, 10);
    const notes = box.querySelector(".s-note").value.trim();
    const forSel = box.querySelector(".s-for");
    const forUser = forSel ? forSel.value : this._myUserId();
    if (!title) {
      errEl.textContent = this._t("chores.star_request_need_title", "Say what it was for.");
      return;
    }
    if (!Number.isInteger(stars) || stars < 1 || stars > 100) {
      errEl.textContent = this._t("chores.star_request_need_stars", "Ask for between 1 and 100 stars.");
      return;
    }
    const msg = { type: "family_hub/chores/request_stars", title, stars };
    if (forUser && forUser !== this._myUserId()) msg.for_user = forUser;
    if (notes) msg.notes = notes;
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg(msg));
    } catch (e) {
      errEl.textContent = (e && e.message) || this._t("chores.star_request_failed", "Couldn't send the request.");
      return;
    }
    overlay.classList.remove("open");
    await this._fetchChores();
  }
  _onBoardClick(e) {
    if (e.target.closest(".sched") && this._onScheduleClick(e)) return;
    const binSee = e.target.closest(".bin-see-btn");
    if (binSee) { e.stopPropagation(); this._openBinModal(binSee.dataset.user); return; }
    const binMore = e.target.closest(".bin-more-btn");
    if (binMore) { e.stopPropagation(); binMore.disabled = true; this._dealOneMore(binMore.dataset.user); return; }
    const unlockBtn = e.target.closest(".chore-col-unlock");
    if (unlockBtn) {
      e.stopPropagation();
      this._screenUnlockNow(unlockBtn.dataset.user);
      return;
    }
    // timer controls first - both live inside .chore-actions alongside Done/Nudge
    const timerStartBtn = e.target.closest(".chore-timer-start-btn");
    if (timerStartBtn) {
      e.stopPropagation();
      this._startChoreTimer(timerStartBtn.dataset.id);
      return;
    }
    const timerCancelBtn = e.target.closest(".chore-timer-cancel-btn");
    if (timerCancelBtn) {
      e.stopPropagation();
      this._cancelTimer(timerCancelBtn.dataset.uid);
      return;
    }
    const inProgressBtn = e.target.closest(".chore-in-progress-btn");
    if (inProgressBtn) {
      e.stopPropagation();
      this._setChoreInProgress(inProgressBtn.dataset.id, inProgressBtn.dataset.next === "1");
      return;
    }
    const nudgeBtn = e.target.closest(".chore-nudge-btn");
    const doneBtn = e.target.closest(".chore-done-btn");
    const approveBtn = e.target.closest(".chore-approve-btn");
    const rejectBtn = e.target.closest(".chore-reject-btn");
    const claimBtn = e.target.closest(".chore-claim-btn");
    const rewardsClaimBtn = e.target.closest(".rewards-claim-btn");
    const editBtn = e.target.closest(".chore-edit-btn");
    const routineHeader = e.target.closest(".routine-row-header");
    const completedHeader = e.target.closest(".completed-chores-header");
    const routineEditBtn = e.target.closest(".routine-item-edit");
    const routineDeleteBtn = e.target.closest(".routine-item-delete");
    const routineCheck = e.target.closest(".routine-item-check");
    const routineApproveBtn = e.target.closest(".routine-item-approve");
    const goalLogBtn = e.target.closest(".goal-log-btn");
    const goalApproveBtn = e.target.closest(".goal-approve-btn");
    const goalRejectBtn = e.target.closest(".goal-reject-btn");
    const goalCompleteBtn = e.target.closest(".goal-complete-btn");
    if (goalLogBtn) return this._logGoalProgress(goalLogBtn.dataset.id);
    if (goalApproveBtn) return this._approveGoal(goalApproveBtn.dataset.id);
    if (goalRejectBtn) return this._rejectGoal(goalRejectBtn.dataset.id);
    if (goalCompleteBtn) return this._archiveGoal(goalCompleteBtn.dataset.id);
    if (nudgeBtn) return this._nudge(nudgeBtn.dataset.id);
    if (doneBtn) return this._complete(doneBtn.dataset.id);
    if (approveBtn) return this._approve(approveBtn.dataset.id);
    if (rejectBtn) return this._reject(rejectBtn.dataset.id);
    if (claimBtn) return this._claim(claimBtn.dataset.id);
    if (rewardsClaimBtn) return this._claimReward(rewardsClaimBtn.dataset.id);
    if (editBtn) return this._openEditModal(editBtn.dataset.id);
    // Edit jumps into the FAB modal's Routine tab pre-scoped to this item (see _openRoutineManageModal)
    if (routineEditBtn) return this._openRoutineManageModal(routineEditBtn.dataset.id);
    if (routineDeleteBtn) return this._deleteRoutineItem(routineDeleteBtn.dataset.id);
    // Checked before routineHeader so tapping the checkbox itself
    if (routineCheck) return this._toggleRoutineItem(routineCheck.dataset.id, routineCheck.checked);
    if (routineApproveBtn) return this._approveRoutineItem(routineApproveBtn.dataset.id);
    if (routineHeader) return this._toggleRoutineSection(routineHeader.dataset.user, routineHeader.dataset.category);
    if (completedHeader) return this._toggleCompletedSection(completedHeader.dataset.col);
    // Kanban-style "click the card for details" - falls through to here only when the click landed on the card itself (or plain
    const choreCard = e.target.closest(".chore-card");
    if (choreCard) return this._openChoreDetailModal(choreCard.dataset.id);
  }

  async _nudge(id) {
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/chores/nudge", chore_id: id });
    } catch (e) {
    }
  }
  async _complete(id) {
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/chores/complete", chore_id: id }));
      // fire right after the server confirms the tap actually went through (never on a failed/rejected call
      if (this._confettiOnCompleteEnabled()) this._fireConfetti();
      await this._fetchChores();
    } catch (e) {
      // server already reports the reason via send_error; nothing actionable client-side beyond refreshing
    }
  }
  async _approve(id) {
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/chores/approve", chore_id: id }));
      await this._fetchChores();
    } catch (e) {
    }
  }
  // was an optional, skippable window.prompt() for a short note
  _reject(id) {
    this._openRejectModal(id, "chore");
  }
  _openRejectModal(id, kind) {
    const item = kind === "goal" ? this._goals.find((g) => g.id === id) : this._chores.find((c) => c.id === id);
    if (!item) return;
    const overlay = this._root.querySelector(".reject-modal");
    const box = overlay.querySelector(".modal-box");
    box.innerHTML = `
      <button data-fh-aria="text.close" type="button" class="modal-close reject-modal-close" aria-label="${__fhT("text.close", "Close", null, "h")}">&#10005;</button>
      <h2>${__fhT("text.send_back_x", "Send back \"%0%\"", {0: this._esc(item.title)}, "h")}</h2>
      <div class="field"><label data-fh-t="text.anything_you_want_to_tell_them_about">${__fhT("text.anything_you_want_to_tell_them_about", "Anything you want to tell them about why? (optional)", null, "h")}</label><textarea data-fh-placeholder="text.not_quite_try_again" class="f-reject-reason" rows="3" placeholder="${__fhT("text.not_quite_try_again", "Not quite - try again", null, "h")}"></textarea></div>
      <div class="modal-actions">
        <button data-fh-t="text.cancel" class="cancel-btn">${__fhT("text.cancel", "Cancel", null, "h")}</button>
        <button data-fh-t="text.send_back" class="save-btn">${__fhT("text.send_back", "Send back", null, "h")}</button>
      </div>
    `;
    box.querySelector(".reject-modal-close").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".save-btn").addEventListener("click", () => this._submitReject(id, kind, overlay, box));
    overlay.classList.add("open");
    box.querySelector(".f-reject-reason").focus();
  }
  async _submitReject(id, kind, overlay, box) {
    const reason = box.querySelector(".f-reject-reason").value.trim();
    overlay.classList.remove("open");
    if (kind === "goal") {
      try {
        await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/goals/reject", goal_id: id, reason }));
        await this._fetchGoals();
      } catch (e) {
      }
      return;
    }
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/chores/reject", chore_id: id, reason }));
      await this._fetchChores();
    } catch (e) {
    }
  }
  // -- Turns in blocks of days (GitHub #27): "each person's turn lasts 2 weeks" ------------------------------
  // 2026.11.1.7: "If they're away" - what a chore does on a day its person is away (day badges, see presence.py)
  _awayFieldHtml(mode, current) {
    const rotation = mode === "auto_rotation";
    const value = current && (rotation || current !== "next") ? current : rotation ? "next" : "skip";
    const opt = (v, label) => `<option value="${v}" ${value === v ? "selected" : ""}>${this._esc(label)}</option>`;
    return `<div class="field f-away-field"><label>${this._esc(this._t("chores.away_label", "If they're away"))}
        <select class="f-away-mode">
          ${rotation ? opt("next", this._t("chores.away_next", "Give it to the next person who's home")) : ""}
          ${opt("bin", this._t("chores.away_bin", "Put it in the Chore Bin"))}
          ${opt("skip", this._t("chores.away_skip", "Skip it that day"))}
        </select></label>
        <div class="remind-hint">${this._esc(this._t("chores.away_hint", "Uses the day badges on the calendar (Settings → Calendars → a badge set to Means they're home or away). Nobody loses stars for a chore while they're away."))}</div>
      </div>`;
  }
  _rotationTurnsHtml(chore) {
    const every = Number(chore && chore.rotation_every_days) || 0;
    const preset = [0, 1, 7, 14, 28].includes(every) ? String(every) : "custom";
    const opt = (v, label) => `<option value="${v}" ${preset === v ? "selected" : ""}>${this._esc(label)}</option>`;
    const start = (chore && chore.rotation_start) || "";
    return `
      <div class="field f-rotation-turns">
        <label>${this._esc(this._t("chores.rotation_switch", "Switch turns"))}
          <select class="f-rotation-every">
            ${opt("0", this._t("chores.rotation_every_time", "Each time it's done"))}
            ${opt("1", this._t("chores.rotation_every_day", "Every day"))}
            ${opt("7", this._t("chores.rotation_every_week", "Every week"))}
            ${opt("14", this._t("chores.rotation_every_2_weeks", "Every 2 weeks"))}
            ${opt("28", this._t("chores.rotation_every_4_weeks", "Every 4 weeks"))}
            ${opt("custom", this._t("chores.rotation_every_custom", "Every … days"))}
          </select>
        </label>
        <div class="f-rotation-block-fields">
          <label class="f-rotation-days-wrap">${this._esc(this._t("chores.rotation_days", "Days per turn"))}<input type="number" class="f-rotation-days" min="1" max="366" value="${every && preset === "custom" ? every : 3}"></label>
          <label>${this._esc(this._t("chores.rotation_start", "First turn starts"))}<input type="date" class="f-rotation-start" value="${this._escAttr(start)}"></label>
          <label>${this._esc(this._t("chores.rotation_first", "Who goes first"))}<select class="f-rotation-first"></select></label>
          <div class="remind-hint f-rotation-hint">${this._esc(this._t("chores.rotation_hint", "The same person has it every day of their turn, then it moves to the next person in the group. Done doesn't move it on early."))}</div>
        </div>
      </div>`;
  }
  _wireRotationTurns(box, chore) {
    const sel = box.querySelector(".f-rotation-every");
    if (!sel) return;
    const group = box.querySelector(".f-rotation");
    const first = box.querySelector(".f-rotation-first");
    const wanted = chore ? (chore.rotation_group || [])[Number(chore.rotation_start_index) || 0] : null;
    const fillFirst = () => {
      const prev = first.value || wanted;
      const opts = group ? Array.from(group.selectedOptions) : [];
      first.innerHTML = opts.map((o) => `<option value="${this._escAttr(o.value)}">${this._esc(o.textContent)}</option>`).join("");
      if (prev && opts.some((o) => o.value === prev)) first.value = prev;
    };
    const sync = () => {
      const on = sel.value !== "0";
      box.querySelector(".f-rotation-block-fields").style.display = on ? "" : "none";
      box.querySelector(".f-rotation-days-wrap").style.display = sel.value === "custom" ? "" : "none";
      const startEl = box.querySelector(".f-rotation-start");
      if (on && !startEl.value) {
        const d = new Date();
        startEl.value = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      }
    };
    sel.addEventListener("change", sync);
    if (group) group.addEventListener("change", fillFirst);
    fillFirst();
    sync();
  }
  _applyRotationTurnsToPayload(box, payload, isEdit) {
    const sel = box.querySelector(".f-rotation-every");
    if (!sel) return;
    let every = sel.value === "custom" ? parseInt(box.querySelector(".f-rotation-days").value, 10) || 0 : parseInt(sel.value, 10) || 0;
    every = Math.max(0, Math.min(366, every));
    if (!every && !isEdit) return;
    payload.rotation_every_days = every;
    if (!every) return;
    const start = box.querySelector(".f-rotation-start").value;
    if (start) payload.rotation_start = start;
    const group = payload.rotation_group || [];
    const firstId = box.querySelector(".f-rotation-first").value;
    const idx = Math.max(0, group.indexOf(firstId));
    if (isEdit) payload.rotation_start_index = idx;
    else payload.rotation_pointer = idx;
  }
  async _claim(id) {
    try {
      // through _kioskMsg so a Kiosk PIN sign-in claims it for that person, not the tablet's login (GitHub #30)
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/chores/claim", chore_id: id }));
      await this._fetchChores();
    } catch (e) {
      this._showToast((e && e.message) || this._t("chores.claim_failed", "Couldn't claim that chore."));
      await this._fetchChores();
    }
  }
  // A short message at the bottom of the card, for a tap the server refused
  _showToast(text) {
    if (!this._root || !text) return;
    let el = this._root.querySelector(".chores-toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "chores-toast";
      el.setAttribute("role", "status");
      this._root.appendChild(el);
    }
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => el.classList.remove("show"), 4500);
  }
  async _setChoreInProgress(id, inProgress) {
    try {
      await this._hass.connection.sendMessagePromise(
        this._kioskMsg({ type: "family_hub/chores/set_in_progress", chore_id: id, in_progress: inProgress })
      );
      await this._fetchChores();
    } catch (e) {
      // server already reports the reason via send_error; next poll/render corrects the button either way
    }
  }
  async _assign(id, target) {
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/chores/assign", chore_id: id, target });
      await this._fetchChores();
    } catch (e) {
    }
  }

  // Only Family Hub members get a standing column - "those are the only ones that show up in the chore chart" (the household's own words).
  _configuredPeopleIds() {
    const chosen = (this._config && Array.isArray(this._config.people)) ? this._config.people : [];
    const me = this._myUserId();
    return chosen.map((id) => (id === "me" ? me : id)).filter((id) => typeof id === "string" && id);
  }
  _isJustMeCard() {
    return !!(this._config && Array.isArray(this._config.people) && this._config.people.includes("me"));
  }
  _limitToConfiguredPeople(items, idOf) {
    const chosen = (this._config && Array.isArray(this._config.people)) ? this._config.people : [];
    if (!chosen.length) return items;
    const ids = this._configuredPeopleIds();
    const kept = items.filter((it) => ids.includes(idOf(it)));
    if (kept.length || this._isJustMeCard()) return kept;
    return items;
  }
  _personFilterStorageKey() {
    let path = "";
    try {
      path = (window.location && window.location.pathname) || "";
    } catch (e) {
      path = "";
    }
    return `familyHubPersonFilter:chores:${path}`;
  }
  _personFilterIds() {
    if (!Array.isArray(this._personFilter)) {
      let saved = [];
      try {
        const raw = localStorage.getItem(this._personFilterStorageKey());
        const parsed = raw ? JSON.parse(raw) : [];
        saved = Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string" && id) : [];
      } catch (e) {
        saved = [];
      }
      this._personFilter = saved;
    }
    return this._personFilter;
  }
  // The filter actually in effect for this set of people: only ids that
  // still exist count, and if none of them do, it's "show everyone".
  _activePersonFilter(knownIds) {
    const known = new Set(knownIds);
    return this._personFilterIds().filter((id) => known.has(id));
  }
  _togglePersonFilter(id) {
    const list = this._personFilterIds().slice();
    const at = list.indexOf(id);
    if (at === -1) list.push(id);
    else list.splice(at, 1);
    this._personFilter = list;
    try {
      localStorage.setItem(this._personFilterStorageKey(), JSON.stringify(list));
    } catch (e) {
      // per-device convenience only - the filter still works this session
    }
    this._render();
  }
  // pills: [{ id, name, color, count }] - drawn into .person-pills. Hidden
  // when there's only one person (nothing to choose between).
  // 2026.11.1.2: a person's Home Assistant picture (their person entity's entity_picture), "" when there's none or pictures are off
  _userPicture(uid) {
    const settings = this._settingsCache || {};
    if (!uid || settings.showPersonPictures === false || settings.discreetModeEnabled) return "";
    const states = (this._hass && this._hass.states) || {};
    const prof = (settings.userProfiles || {})[uid] || {};
    let ent = typeof prof.presenceEntity === "string" && prof.presenceEntity.startsWith("person.") ? prof.presenceEntity : "";
    if (!ent) ent = Object.keys(states).find((id) => id.startsWith("person.") && states[id] && states[id].attributes && states[id].attributes.user_id === uid) || "";
    const pic = ent && states[ent] && states[ent].attributes && states[ent].attributes.entity_picture;
    if (!pic || typeof pic !== "string") return "";
    return typeof this._hass.hassUrl === "function" ? this._hass.hassUrl(pic) : pic;
  }
  _picStyle(pic) {
    return pic ? `background-image:url('${String(pic).replace(/["'()\\\s]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"))}')` : "";
  }
  _renderPersonPills(pills) {
    const el = this._root && this._root.querySelector(".person-pills");
    if (!el) return;
    if (!Array.isArray(pills) || pills.length < 2) {
      el.innerHTML = "";
      el.hidden = true;
      return;
    }
    el.hidden = false;
    const active = this._activePersonFilter(pills.map((p) => p.id));
    const esc = (v) => String(v == null ? "" : v).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
    el.innerHTML = pills
      .map((p) => {
        const isActive = active.includes(p.id);
        const isDimmed = active.length > 0 && !isActive;
        const initial = (String(p.name || "?").trim().charAt(0) || "?").toUpperCase();
        const pic = this._userPicture(p.id);
        return `<button type="button" class="person-pill${isActive ? " active-filter" : ""}${isDimmed ? " dimmed" : ""}" data-person-id="${esc(p.id)}" aria-pressed="${isActive ? "true" : "false"}" style="background:${esc(p.color)}"><span class="person-pill-avatar${pic ? " has-pic" : ""}" style="${this._picStyle(pic)}">${pic ? "" : esc(initial)}</span>${esc(p.name)}${p.count !== undefined && p.count !== null && p.count !== "" ? ` <span class="person-pill-count">${esc(p.count)}</span>` : ""}</button>`;
      })
      .join("");
    el.querySelectorAll(".person-pill").forEach((btn) => {
      btn.addEventListener("click", () => this._togglePersonFilter(btn.dataset.personId));
    });
  }

  _columns() {
    const memberIds = new Set(this._memberUsers().map((u) => u.id));
    const hasOutstandingChore = (userId) =>
      this._chores.some((c) => c.assigned_to === userId && c.status !== "approved");
    const cols = this._users
      .filter((u) => memberIds.has(u.id) || hasOutstandingChore(u.id))
      .map((u) => ({ id: u.id, name: u.name, color: this._userColor(u.id) }));
    cols.push({ id: CHORE_BIN_SENTINEL, name: "Chore Bin", color: "#c9c2b3" });
    return cols;
  }

  // A recurring chore doesn't just sit in its assignee's column once it's done - it moves HERE instead, into a dedicated always-visible column
  // -- Daily chores (2026.11.3.11): each person is dealt their amount every day (see daily_chores.py) ------------
  // the chore form: about how long it takes, and (for a chore that's one person's) keep it in their bin
  _dailyFieldsHtml(chore) {
    const direct = !chore || chore.assignment_mode === "direct";
    return `<div class="field"><label>${this._esc(this._t("chores.takes_about", "Takes about (minutes)"))}</label><input type="number" class="f-estimate" min="1" max="600" placeholder="${this._escAttr(this._t("chores.takes_about_hint", "Optional - used by daily chores"))}" value="${chore && chore.estimate_minutes ? chore.estimate_minutes : ""}"></div>`
      + (direct ? `<label class="remind-check-opt f-in-bin-row"><input type="checkbox" class="f-in-bin"${chore && chore.in_bin ? " checked" : ""} /> &#129530; ${this._esc(this._t("chores.keep_in_bin", "Keep in their bin: dealt to them as part of their daily chores"))}</label>` : "");
  }
  _isWaitingInBin(c) {
    return !!(c && c.in_bin && c.assignment_mode === "direct" && !c.dealt_on && c.status === "open");
  }
  async _fetchDaily() {
    if (!this._hass || !this._hass.connection) return;
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "family_hub/chores/daily_get" });
      const before = JSON.stringify(this._daily || null);
      this._daily = r || null;
      if (JSON.stringify(this._daily) !== before) this._render();
    } catch (e) { /* an older Family Hub: no daily chores */ }
  }
  _fmtMinutes(m) {
    m = Number(m) || 0;
    if (m < 60) return this._t("chores.n_min", "%n% min", { n: m });
    const h = Math.floor(m / 60), r = m % 60;
    return r ? this._t("chores.h_m", "%h% hr %m% min", { h, m: r }) : this._t("chores.n_hr", "%n% hr", { n: h });
  }
  _dailyPlan(uid) {
    return (this._daily && this._daily.people && this._daily.people[uid]) || null;
  }
  _dailyPlanText(p) {
    if (!p) return "";
    return p.mode === "minutes" ? this._t("chores.daily_minutes_a_day", "%t% a day", { t: this._fmtMinutes(p.amount) })
      : (p.amount === 1 ? this._t("chores.daily_one_a_day", "1 chore a day") : this._t("chores.daily_n_a_day", "%n% chores a day", { n: p.amount }));
  }
  _sharedBinOpen() {
    return (this._chores || []).filter((c) => c.assigned_to === CHORE_BIN_SENTINEL && c.status === "open").length;
  }
  _binRowHtml(uid) {
    const waiting = (this._binChores || []).filter((c) => c.assigned_to === uid);
    const plan = this._dailyPlan(uid);
    if (!waiting.length && !plan) return "";
    const est = (this._daily && this._daily.default_estimate) || 10;
    const mins = waiting.reduce((a, c) => a + (Number(c.estimate_minutes) || est), 0);
    const left = waiting.length
      ? this._t("chores.bin_count", "%n% in their bin", { n: waiting.length }) + " · " + this._t("chores.about_t", "about %t%", { t: this._fmtMinutes(mins) })
      : this._t("chores.bin_empty", "Their bin is empty");
    const grown = this._canAssign();
    const canMore = waiting.length || this._sharedBinOpen();
    const btns = [];
    if (grown && waiting.length) btns.push(`<button type="button" class="bin-see-btn" data-user="${this._escAttr(uid)}">${this._esc(this._t("chores.bin_see", "See"))}</button>`);
    if (canMore && (grown || (plan && uid === this._myUserId()))) btns.push(`<button type="button" class="bin-more-btn" data-user="${this._escAttr(uid)}" title="${this._escAttr(this._t("chores.one_more_title", "Deal the next most urgent chore now"))}">&#65291; ${this._esc(this._t("chores.one_more", "One more"))}</button>`);
    const sum = this._daily && this._daily.summary && this._daily.summary[uid];
    const planLine = plan ? this._dailyPlanText(plan) + (sum ? " · " + this._t("chores.dealt_today", "%n% dealt today", { n: sum.today }) : "") : "";
    return `<div class="bin-row"><span class="bin-ico">&#129530;</span><span class="bin-txt"><b>${this._esc(left)}</b>${planLine ? `<span>${this._esc(planLine)}</span>` : ""}</span>${btns.length ? `<span class="bin-btns">${btns.join("")}</span>` : ""}</div>`;
  }
  async _dealOneMore(uid) {
    try {
      const r = await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/chores/deal_now", user_id: uid, one_more: true }));
      if (!r || !r.dealt || !r.dealt.length) this._toast && this._toast(this._t("chores.nothing_to_deal", "Nothing left to deal"));
    } catch (e) { /* not allowed */ }
    await this._fetchChores();
  }
  _openBinModal(uid) {
    const overlay = this._root.querySelector(".daily-modal");
    const box = overlay.querySelector(".modal-box");
    const est = (this._daily && this._daily.default_estimate) || 10;
    const items = (this._binChores || []).filter((c) => c.assigned_to === uid)
      .sort((a, b) => (b.important ? 1 : 0) - (a.important ? 1 : 0) || (a.due_date ? 0 : 1) - (b.due_date ? 0 : 1) || String(a.due_date || "").localeCompare(String(b.due_date || "")));
    box.innerHTML = `
      <button type="button" class="detail-close-btn daily-close" title="${this._escAttr(this._t("common.close", "Close"))}">&#10005;</button>
      <h2>&#129530; ${this._esc(this._t("chores.bin_heading", "%name%'s bin", { name: this._userName(uid) }))}</h2>
      <div class="remind-hint">${this._esc(this._t("chores.bin_hint", "These wait here and are dealt to them a few a day, most urgent first. Tap one to change it."))}</div>
      <div class="bin-list">${items.map((c) => `<button type="button" class="bin-item" data-id="${this._escAttr(c.id)}">${c.important ? '<span class="chore-important-badge">&#10071;</span>' : ""}<span class="bin-item-t">${this._esc(c.title)}</span><span class="bin-item-m">&#9201; ${this._esc(this._fmtMinutes(Number(c.estimate_minutes) || est))}${c.estimate_minutes ? "" : "*"}</span></button>`).join("")}</div>
      ${items.some((c) => !c.estimate_minutes) ? `<div class="remind-hint">* ${this._esc(this._t("chores.no_estimate_hint", "No time set - counts as %n% min", { n: est }))}</div>` : ""}
      <div class="modal-actions"><button class="save-btn bin-modal-more" data-user="${this._escAttr(uid)}">&#65291; ${this._esc(this._t("chores.one_more", "One more"))}</button></div>`;
    box.querySelector(".daily-close").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelectorAll(".bin-item").forEach((b) => b.addEventListener("click", () => { overlay.classList.remove("open"); this._openEditModal(b.dataset.id); }));
    box.querySelector(".bin-modal-more").addEventListener("click", async () => { overlay.classList.remove("open"); await this._dealOneMore(uid); });
    overlay.classList.add("open");
  }
  _openDailyModal() {
    const overlay = this._root.querySelector(".daily-modal");
    const box = overlay.querySelector(".modal-box");
    const d = this._daily || { time: "07:00", people: {} };
    const people = this._memberUsers();
    const row = (u) => {
      const p = (d.people || {})[u.id] || { mode: "off", amount: 0 };
      const sum = (d.summary || {})[u.id];
      const opt = (v, l) => `<option value="${v}"${p.mode === v ? " selected" : ""}>${this._esc(l)}</option>`;
      return `<div class="daily-person" data-user="${this._escAttr(u.id)}">
        <span class="daily-name">${this._esc(u.name)}${sum && sum.in_bin ? `<small>&#129530; ${this._esc(this._t("chores.bin_count", "%n% in their bin", { n: sum.in_bin }))}</small>` : ""}</span>
        <select class="daily-mode">${opt("off", this._t("chores.daily_off", "Off"))}${opt("count", this._t("chores.daily_mode_count", "Chores a day"))}${opt("minutes", this._t("chores.daily_mode_minutes", "Minutes a day"))}</select>
        <input type="number" class="daily-amount" min="1" max="600" value="${p.mode === "off" ? "" : p.amount}" placeholder="${p.mode === "minutes" ? 30 : 2}"${p.mode === "off" ? " disabled" : ""}>
        <select class="daily-nudge" title="${this._escAttr(this._t("chores.nudge_title", "Nudges about their chores"))}"${p.mode === "off" ? " disabled" : ""}>${["off", "gentle", "more"].map((v) => `<option value="${v}"${(p.nudge || "off") === v ? " selected" : ""}>${this._esc(this._t("chores.nudge_" + v, { off: "No nudges", gentle: "Gentle nudges", more: "More nudges" }[v]))}</option>`).join("")}</select>
      </div>`;
    };
    box.innerHTML = `
      <button type="button" class="detail-close-btn daily-close" title="${this._escAttr(this._t("common.close", "Close"))}">&#10005;</button>
      <h2>&#129530; ${this._esc(this._t("chores.daily_heading", "Daily chores"))}</h2>
      <div class="remind-hint">${this._esc(this._t("chores.daily_hint", "Load chores into each person's bin (tick Keep in their bin on a chore) or the Chore Bin. Every day at the deal time, everyone is dealt their amount, most urgent first: important ones, then ones with a due date. Anything they don't finish stays theirs and counts toward the next day."))}</div>
      <div class="daily-times">
        <div class="field daily-time-field"><label>${this._esc(this._t("chores.daily_time_weekdays", "Deal time, Monday to Friday"))}</label><input type="time" class="daily-time" value="${this._escAttr(d.time || "07:00")}"></div>
        <div class="field daily-time-field"><label>${this._esc(this._t("chores.daily_time_weekends", "Deal time, Saturday and Sunday"))}</label><input type="time" class="daily-time-weekend" value="${this._escAttr(d.time_weekend || d.time || "07:00")}"></div>
        <div class="field daily-time-field"><label>${this._esc(this._t("chores.nudge_until", "No nudges after"))}</label><input type="time" class="daily-nudge-until" value="${this._escAttr(d.nudge_until || "20:00")}"></div>
      </div>
      <div class="daily-people">${people.map(row).join("")}</div>
      <div class="remind-hint">${this._esc(this._t("chores.nudge_hint", "Nudges name one chore at a time, the quickest one left, and never look the same twice in a row. Gentle: up to 2 a day. More: up to 3. They come on their phone (or take turns with their Companion screen), with Start a 5-minute timer, Swap for another and Not today. Ignore two and they stop for the day. Finishing one can bring a \"one more?\"."))}</div>
      <div class="form-error"></div>
      <div class="modal-actions">
        <button class="cancel-btn daily-deal-now">${this._esc(this._t("chores.deal_now", "Deal now"))}</button>
        <button class="save-btn daily-save">${this._esc(this._t("common.save", "Save"))}</button>
      </div>`;
    box.querySelectorAll(".daily-mode").forEach((sel) => sel.addEventListener("change", () => {
      const amt = sel.parentElement.querySelector(".daily-amount");
      amt.disabled = sel.value === "off";
      sel.parentElement.querySelector(".daily-nudge").disabled = sel.value === "off";
      amt.placeholder = sel.value === "minutes" ? "30" : "2";
      if (sel.value === "off") amt.value = "";
      else if (!amt.value) amt.value = sel.value === "minutes" ? 30 : 2;
    }));
    const collect = () => {
      const out = {};
      box.querySelectorAll(".daily-person").forEach((r) => {
        out[r.dataset.user] = { mode: r.querySelector(".daily-mode").value, amount: parseInt(r.querySelector(".daily-amount").value, 10) || 0, nudge: r.querySelector(".daily-nudge").value };
      });
      const wk = box.querySelector(".daily-time").value || "07:00";
      const we = box.querySelector(".daily-time-weekend").value || wk;
      return { time: wk, time_weekend: we === wk ? null : we, nudge_until: box.querySelector(".daily-nudge-until").value || "20:00", people: out };
    };
    const save = async () => {
      const v = collect();
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/chores/daily_set", time: v.time, time_weekend: v.time_weekend, nudge_until: v.nudge_until, people: v.people }));
    };
    box.querySelector(".daily-close").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".daily-save").addEventListener("click", async () => {
      try { await save(); overlay.classList.remove("open"); await this._fetchDaily(); }
      catch (e) { box.querySelector(".form-error").textContent = (e && e.message) || this._t("chores.daily_save_failed", "Couldn't save"); }
    });
    box.querySelector(".daily-deal-now").addEventListener("click", async () => {
      try {
        await save();
        await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/chores/deal_now" }));
        overlay.classList.remove("open");
        await this._fetchChores();
      } catch (e) { box.querySelector(".form-error").textContent = (e && e.message) || this._t("chores.daily_save_failed", "Couldn't save"); }
    });
    overlay.classList.add("open");
  }
  _isWaitingToRecur(chore) {
    return chore.status === "scheduled" || (["approved", "expired"].includes(chore.status) && !!(chore.recur_type || chore.auto_create_trigger));
  }
  // A one-off approved chore stays visible (in the per-column Completed accordion
  _choreApprovedWithinDays(chore, days) {
    if (!chore.approved_at) return false;
    const at = new Date(chore.approved_at).getTime();
    if (Number.isNaN(at)) return false;
    return Date.now() - at <= days * 24 * 60 * 60 * 1000;
  }
  _completedChoresAccordionHtml(colId, completedItems) {
    if (!completedItems.length) return "";
    const open = this._openCompletedSections.has(colId);
    // Most-recently-approved first - the opposite of the main column's due-date ordering, since there's no "what's next" question here
    const sorted = completedItems
      .slice()
      .sort((a, b) => new Date(b.approved_at || 0).getTime() - new Date(a.approved_at || 0).getTime());
    const body = open
      ? `<div class="completed-chores-body">${sorted.map((c) => this._choreCardHtml(c)).join("")}</div>`
      : "";
    return `
      <div class="completed-chores-row">
        <div class="completed-chores-header" data-col="${colId}">
          <span class="routine-toggle-icon">${open ? "&#9662;" : "&#9656;"}</span>
          <span class="completed-chores-title">${this._t("chores.completed", "Completed")}</span>
          <span class="routine-row-badge">${completedItems.length}</span>
        </div>
        ${body}
      </div>
    `;
  }
  _toggleCompletedSection(colId) {
    if (this._openCompletedSections.has(colId)) this._openCompletedSections.delete(colId);
    else this._openCompletedSections.add(colId);
    this._render();
  }
  // recur_month_nth (1-4 or -1 for "last") + recur_weekdays (one or more weekdays
  _recurMonthlyNthLabel(chore) {
    const ORDINALS = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th", "-1": "last" };
    const days = ((chore && chore.recur_weekdays) || []).slice().sort((a, b) => a - b);
    const nth = chore && chore.recur_month_nth;
    if (!days.length || nth === null || nth === undefined) return "";
    const ord = this._t(`chores.ordinal_${nth}`, ORDINALS[nth] || `${nth}th`);
    if (days.length === 2 && days[0] === 5 && days[1] === 6) return this._t("chores.the_x_weekend", `The ${ord} weekend`, { x: ord });
    const dayList = days.map((d) => this._weekdayLabel(d)).join("/");
    return this._t("chores.the_x_y", `The ${ord} ${dayList}`, { x: ord, y: dayList });
  }
  _recurDescriptionHtml(chore) {
    const parts = [];
    if (chore.recur_type === "interval") {
      // recur_interval_ unit (missing on any chore saved before this existed) defaults to "days"
      const n = chore.recur_interval_days || 1;
      const unit = chore.recur_interval_unit || "days";
      if (unit === "days" && n === 2) {
        parts.push(this._t("chores.every_other_day", "Every other day"));
      } else {
        const unitLabel = unit === "weeks" ? "week" : unit === "months" ? "month" : "day";
        const unitKey = unit === "weeks" ? "chores.weeks" : unit === "months" ? "chores.months" : "chores.days";
        const unitFallback = `${unitLabel}${n === 1 ? "" : "s"}`;
        parts.push(this._t("chores.every_n_unit", `Every ${n} ${unitFallback}`, { n: String(n), unit: this._t(unitKey, unitFallback) }));
      }
    } else if (chore.recur_type === "weekdays") {
      const days = (chore.recur_weekdays || []).map((d) => this._weekdayLabel(d)).join(", ");
      if (days) parts.push(this._t("chores.on_x", `On ${days}`, { x: days }));
    } else if (chore.recur_type === "monthly_nth") {
      const label = this._recurMonthlyNthLabel(chore);
      if (label) parts.push(label);
    }
    if (chore.auto_create_trigger) parts.push(this._t("chores.an_automation_trigger", "an automation trigger"));
    const schedule = parts.length ? parts.join(` ${this._t("chores.plus_join", "+")} `) : this._t("chores.waiting", "Waiting");
    // recur_next_due only ever exists for a plain-schedule (recur_type) chore - a purely sensor-triggered one has no predictable date
    const nextAt = chore.status === "scheduled" ? chore.available_at : chore.recur_next_due;
    const nextDateStr = nextAt ? new Date(nextAt).toLocaleString(undefined, {timeZone: this._haTimeZone()}) : "";
    const next = nextAt
      ? this._t("chores.next_x", `Next: ${nextDateStr}`, { x: nextDateStr })
      : (chore.auto_create_trigger ? this._t("chores.waiting_for_trigger", "Waiting for the trigger to fire") : "");
    return `${this._esc(schedule)}${next ? ` &middot; ${this._esc(next)}` : ""}`;
  }
  // "↻ Turns every 2 weeks · Emma's turn until Nov 15" for a chore that rotates in blocks of days (GitHub #27)
  _rotationTurnHtml(chore) {
    const every = Number(chore.rotation_every_days) || 0;
    const group = chore.rotation_group || [];
    if (chore.assignment_mode !== "auto_rotation" || !every || !group.length) return "";
    const start = chore.rotation_start ? new Date(chore.rotation_start + "T00:00:00") : new Date(new Date().setHours(0, 0, 0, 0));
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const days = Math.round((today - start) / 864e5);
    const block = Math.floor(days / every);
    const who = group[(((Number(chore.rotation_start_index) || 0) + block) % group.length + group.length) % group.length];
    const end = new Date(start); end.setDate(end.getDate() + (block + 1) * every - 1);
    const endStr = this._fmtDate(end, { month: "short", day: "numeric" });
    const len = every % 7 === 0 ? this._t("chores.rotation_n_weeks", `${every / 7} week(s)`, { n: String(every / 7) }) : this._t("chores.rotation_n_days", `${every} day(s)`, { n: String(every) });
    const text = this._t("chores.rotation_turn_line", `Turns of ${len} · ${this._userName(who)}'s turn until ${endStr}`, { len, x: this._userName(who), date: endStr });
    return `<div class="detail-recur detail-rotation">&#8635; ${this._esc(text)}</div>`;
  }
  _waitingToRecurCardHtml(chore) {
    return `
      <div class="chore-card status-approved waiting-recur-card" data-id="${chore.id}">
        <div class="chore-title">${this._esc(chore.title)}</div>
        <div class="chore-meta">
          <span class="chore-stars">&#11088; ${chore.star_value || 0}</span>
        </div>
        <div class="waiting-recur-desc">${this._recurDescriptionHtml(chore)}</div>
        ${this._canEditChoreRecord(chore) ? `<button class="chore-edit-btn" data-id="${chore.id}" title="${this._t("common.edit", "Edit")}">&#9998;</button>` : ""}
        <div class="waiting-recur-owner">${this._t("chores.last_done_by_x", `Last done by ${this._esc(this._userName(chore.assigned_to))}`, { x: this._esc(this._userName(chore.assigned_to)) })}</div>
      </div>
    `;
  }
  // (v1.168.65: the old per-device "collapse Waiting to Recur to a header button" flag - localStorage familyHubChoresWaitingToRecurBar
  _compactViewEnabled() {
    try {
      return window.localStorage.getItem("familyHubChoresCompactView") === "on";
    } catch (e) {
      return false;
    }
  }
  _toggleCompactView() {
    const next = !this._compactViewEnabled();
    try {
      window.localStorage.setItem("familyHubChoresCompactView", next ? "on" : "off");
    } catch (e) {
      // no-op - this device just won't remember the choice across reloads
    }
    this._render();
  }
  // -- 📅 Schedule view (v1.168.89) ------------------------------------------
  // An overview of when every chore is due: This week, Next week or a Month, with repeating chores projected ahead by the backend
  // (family_hub/chores/schedule -> chore_engine.project_schedule). Swaps out the board while it's on; remembered per device like compact view.
  _scheduleViewEnabled() {
    try {
      return window.localStorage.getItem("familyHubChoresScheduleView") === "on";
    } catch (e) {
      return !!this._scheduleViewFallback;
    }
  }
  _toggleScheduleView() {
    const next = !this._scheduleViewEnabled();
    this._scheduleViewFallback = next;
    try {
      window.localStorage.setItem("familyHubChoresScheduleView", next ? "on" : "off");
    } catch (e) {
      // no-op - remembered for this page only
    }
    this._render();
  }
  _schedState() {
    if (!this._sched) this._sched = { mode: "week", offset: 0, data: null, dataKey: "", key: "", loading: false, error: false, selected: "" };
    return this._sched;
  }
  // The signed-in person's "First day of the week" from their Home Assistant profile (0 = Sunday ... 6 = Saturday), same as the calendar card
  _firstWeekday() {
    const loc = this._hass && this._hass.locale;
    const setting = loc && loc.first_weekday;
    const names = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    if (setting && names.includes(setting)) return names.indexOf(setting);
    if (!setting) return 0;
    try {
      const lang = (loc && loc.language) || (this._hass && this._hass.language);
      if (lang && typeof Intl !== "undefined" && Intl.Locale) {
        const l = new Intl.Locale(lang);
        const info = typeof l.getWeekInfo === "function" ? l.getWeekInfo() : l.weekInfo;
        if (info && info.firstDay) return info.firstDay % 7;
      }
    } catch (e) {
      // fall through to Sunday
    }
    return 0;
  }
  _startOfWeek(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    d.setDate(d.getDate() - ((d.getDay() - this._firstWeekday() + 7) % 7));
    return d;
  }
  _schedDayKey(d) {
    // ISO instants belong to HA's calendar; Date objects here represent the
    // calendar grid's wall dates, constructed locally for navigation.
    if (typeof d === "string") return this._haDatetimeInputValue(d).slice(0, 10);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  // {start, end} to fetch (end exclusive) plus, for a month, the month itself - the month grid shows whole weeks around it
  _scheduleRange() {
    const s = this._schedState();
    const now = new Date(this._haDatetimeInputValue(this._schedNow || new Date().toISOString()));
    if (s.mode === "month") {
      const monthStart = new Date(now.getFullYear(), now.getMonth() + s.offset, 1);
      const monthEnd = new Date(monthStart.getFullYear(), monthStart.getMonth() + 1, 1);
      const start = this._startOfWeek(monthStart);
      const lastDay = new Date(monthEnd);
      lastDay.setDate(lastDay.getDate() - 1);
      const end = this._startOfWeek(lastDay);
      end.setDate(end.getDate() + 7);
      return { start, end, monthStart, monthEnd };
    }
    const start = this._startOfWeek(now);
    start.setDate(start.getDate() + 7 * s.offset);
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    return { start, end };
  }
  async _fetchSchedule() {
    if (!this._hass || !this._hass.connection || !this._scheduleViewEnabled()) return;
    const s = this._schedState();
    const r = this._scheduleRange();
    const key = `${r.start.toISOString()}|${r.end.toISOString()}`;
    s.key = key;
    s.loading = true;
    try {
      const res = await this._hass.connection.sendMessagePromise({ type: "family_hub/chores/schedule", start: this._schedDayKey(r.start) + "T00:00", end: this._schedDayKey(r.end) + "T00:00" });
      if (s.key !== key) return; // moved on to another week while this was loading
      s.data = { items: (res && Array.isArray(res.items)) ? res.items : [], undated: (res && Array.isArray(res.undated)) ? res.undated : [] };
      s.error = false;
    } catch (e) {
      if (s.key !== key) return;
      s.data = null;
      s.error = true;
    }
    s.dataKey = key;
    s.loading = false;
    this._render();
  }
  _onScheduleClick(e) {
    const s = this._schedState();
    const tab = e.target.closest("[data-sched-tab]");
    if (tab) {
      const t = tab.dataset.schedTab;
      s.mode = t === "month" ? "month" : "week";
      s.offset = t === "next" ? 1 : 0;
      s.selected = "";
      this._render();
      return true;
    }
    const step = e.target.closest("[data-sched-step]");
    if (step) {
      s.offset += Number(step.dataset.schedStep) || 0;
      s.selected = "";
      this._render();
      return true;
    }
    const item = e.target.closest("[data-sched-chore]");
    if (item) {
      if (this._chores.some((c) => c.id === item.dataset.schedChore)) this._openChoreDetailModal(item.dataset.schedChore);
      return true;
    }
    const day = e.target.closest("[data-sched-day]");
    if (day) {
      s.selected = day.dataset.schedDay;
      this._render();
      return true;
    }
    return false;
  }
  // allowedIds: the columns shown (person pills / the card's people setting), or null for everyone
  _scheduleHtml(allowedIds) {
    const s = this._schedState();
    const r = this._scheduleRange();
    const key = `${r.start.toISOString()}|${r.end.toISOString()}`;
    if (s.dataKey !== key && !(s.loading && s.key === key)) this._fetchSchedule();
    const allowed = allowedIds ? new Set(allowedIds) : null;
    const keep = (x) => !allowed || allowed.has(x.assigned_to);
    const fresh = s.dataKey === key && s.data;
    const items = fresh ? s.data.items.filter(keep) : [];
    const undated = fresh ? s.data.undated.filter(keep) : [];
    const todayKey = this._schedDayKey(this._schedNow || new Date().toISOString());

    const tabActive = (t) => (t === "month" ? s.mode === "month" : s.mode === "week" && s.offset === (t === "next" ? 1 : 0));
    const tabs = [["this", this._t("chores.schedule_this_week", "This week")], ["next", this._t("chores.schedule_next_week", "Next week")], ["month", this._t("chores.schedule_month", "Month")]]
      .map(([t, label]) => `<button type="button" class="sched-tab${tabActive(t) ? " active" : ""}" data-sched-tab="${t}">${this._esc(label)}</button>`).join("");
    let rangeLabel;
    if (s.mode === "month") {
      rangeLabel = this._fmtDate(r.monthStart, { month: "long", year: "numeric" });
    } else {
      const last = new Date(r.end);
      last.setDate(last.getDate() - 1);
      rangeLabel = `${this._fmtDate(r.start, { month: "short", day: "numeric" })} – ${this._fmtDate(last, { month: "short", day: "numeric" })}`;
    }
    const bar = `
      <div class="sched-bar">
        <div class="sched-tabs">${tabs}</div>
        <div class="sched-nav">
          <button type="button" class="sched-step" data-sched-step="-1" aria-label="${this._escAttr(this._t("chores.schedule_previous", "Previous"))}">&#8249;</button>
          <span class="sched-range">${this._esc(rangeLabel)}</span>
          <button type="button" class="sched-step" data-sched-step="1" aria-label="${this._escAttr(this._t("chores.schedule_next", "Next"))}">&#8250;</button>
        </div>
      </div>`;
    if (!fresh) {
      const msg = s.error && s.dataKey === key ? this._t("chores.schedule_error", "Couldn't load the schedule.") : this._t("chores.schedule_loading", "Loading…");
      return `<div class="sched">${bar}<div class="sched-note">${this._esc(msg)}</div></div>`;
    }

    // the month's own items only, for the summary (the grid's spill-over days belong to the months either side)
    const inSummary = s.mode === "month"
      ? items.filter((i) => { const d = new Date(i.due); return d >= r.monthStart && d < r.monthEnd; })
      : items;
    const count = (st) => inSummary.filter((i) => i.status === st).length;
    const todo = inSummary.filter((i) => i.status !== "done");
    const stars = todo.reduce((n, i) => n + (Number(i.star_value) || 0), 0);
    const parts = [this._t("chores.schedule_summary_due", `${todo.length} to do`, { n: String(todo.length) })];
    if (count("overdue")) parts.push(`<span class="sched-sum-overdue">${this._esc(this._t("chores.schedule_summary_overdue", `${count("overdue")} overdue`, { n: String(count("overdue")) }))}</span>`);
    if (count("waiting")) parts.push(this._esc(this._t("chores.schedule_summary_waiting", `${count("waiting")} waiting for approval`, { n: String(count("waiting")) })));
    if (count("done")) parts.push(this._esc(this._t("chores.schedule_summary_done", `${count("done")} done`, { n: String(count("done")) })));
    if (this._config.show_stars !== false && stars) parts.push(this._esc(this._t("chores.schedule_summary_stars", `${stars} ⭐ to earn`, { n: String(stars) })));
    const summary = `<div class="sched-summary">${parts.join(" · ")}</div>`;

    const byDay = new Map();
    items.forEach((i) => {
      const k = this._schedDayKey(i.due);
      if (!byDay.has(k)) byDay.set(k, []);
      byDay.get(k).push(i);
    });

    let body;
    if (s.mode === "month") {
      const cells = [];
      for (let d = new Date(r.start); d < r.end; d.setDate(d.getDate() + 1)) {
        const k = this._schedDayKey(d);
        const list = byDay.get(k) || [];
        const outside = d < r.monthStart || d >= r.monthEnd;
        const shown = list.slice(0, 3).map((i) => `<span class="sched-chip sched-${i.status}${i.projected ? " projected" : ""}"><span class="sched-dot" style="background:${this._userColor(i.assigned_to)}"></span>${this._esc(i.title)}</span>`).join("");
        const more = list.length > 3 ? `<span class="sched-more">${this._esc(this._t("chores.schedule_more", `+${list.length - 3} more`, { n: String(list.length - 3) }))}</span>` : "";
        const flags = [outside ? " outside" : "", k === todayKey ? " today" : "", k === s.selected ? " selected" : "", list.some((i) => i.status === "overdue") ? " has-overdue" : ""].join("");
        cells.push(`<button type="button" class="sched-cell${flags}" data-sched-day="${k}"><span class="sched-cell-num">${d.getDate()}</span>${shown}${more}${list.length ? `<span class="sched-count">${list.length}</span>` : ""}</button>`);
      }
      const heads = [];
      const h = new Date(r.start);
      for (let i = 0; i < 7; i++) {
        heads.push(`<div class="sched-head">${this._esc(this._fmtDate(h, { weekday: "short" }))}</div>`);
        h.setDate(h.getDate() + 1);
      }
      let selKey = s.selected;
      if (!selKey) {
        const today = this._schedNow ? new Date(this._schedNow) : new Date();
        selKey = today >= r.monthStart && today < r.monthEnd ? todayKey : this._schedDayKey(r.monthStart);
      }
      const [y, m, dd] = selKey.split("-").map(Number);
      body = `<div class="sched-month">${heads.join("")}${cells.join("")}</div>${this._schedDayHtml(new Date(y, m - 1, dd), byDay.get(selKey) || [], todayKey)}`;
    } else {
      const days = [];
      for (let d = new Date(r.start); d < r.end; d.setDate(d.getDate() + 1)) {
        days.push(this._schedDayHtml(new Date(d), byDay.get(this._schedDayKey(d)) || [], todayKey));
      }
      body = `<div class="sched-week">${days.join("")}</div>`;
    }
    const empty = !items.length && !undated.length
      ? `<div class="sched-note">${this._esc(this._t("chores.schedule_empty", "No chores are due here. Give a chore a due date (and a repeat) to see it on the schedule."))}</div>`
      : "";
    const legend = items.some((i) => i.projected) ? `<div class="sched-legend">${this._esc(this._t("chores.schedule_legend", "Faded dates follow the calendar; future rotation assumes successful completion."))}</div>` : "";
    const undatedHtml = undated.length
      ? `<div class="sched-day sched-undated"><div class="sched-day-head">${this._esc(this._t("chores.schedule_no_due_date", "No due date"))}</div>${undated.map((i) => this._schedItemHtml(i, false)).join("")}</div>`
      : "";
    return `<div class="sched">${bar}${summary}${empty}${body}${legend}${undatedHtml}</div>`;
  }
  _schedDayHtml(date, list, todayKey) {
    const k = this._schedDayKey(date);
    const isToday = k === todayKey;
    const label = this._fmtDate(date, { weekday: "long", month: "short", day: "numeric" });
    const rows = list.length
      ? list.map((i) => this._schedItemHtml(i, true)).join("")
      : `<div class="sched-none">${this._esc(this._t("chores.schedule_nothing_due", "Nothing due"))}</div>`;
    return `<div class="sched-day${isToday ? " today" : ""}${list.length ? "" : " empty"}" data-day="${k}">
        <div class="sched-day-head">${isToday ? `<span class="sched-today-tag">${this._esc(this._t("chores.schedule_today", "Today"))}</span> ` : ""}${this._esc(label)}</div>
        ${rows}
      </div>`;
  }
  _schedItemHtml(i, withTime) {
    const d = withTime && i.due ? new Date(i.due) : null;
    const time = d ? this._fmtTimeOfDay(d) : "";
    const who = i.assigned_to === CHORE_BIN_SENTINEL ? this._t("chores.schedule_chore_bin", "Chore Bin") : this._userName(i.assigned_to);
    const badge = i.status === "overdue" ? this._t("chores.schedule_overdue", "Overdue")
      : i.status === "waiting" ? this._t("chores.schedule_waiting", "Waiting for approval")
      : i.status === "done" ? `✓ ${this._t("chores.schedule_done", "Done")}`
      : i.status === "expired" ? __fhT("text.chore_expired", "Expired")
      : i.status === "away" ? this._t("chores.schedule_away", "Away - skipped") : "";
    const cover = i.away_for && i.status !== "away" ? ` <span class="sched-cover">${this._esc(this._t("chores.schedule_covering", "for %name%", { name: this._userName(i.away_for) }))}</span>` : "";
    const title = i.projected ? ` title="${this._escAttr(this._t("chores.schedule_projected_title", "A scheduled repeat; future rotation assumes successful completion"))}"` : "";
    return `<button type="button" class="sched-item sched-${this._escAttr(i.status)}${i.projected ? " projected" : ""}" data-sched-chore="${this._escAttr(i.chore_id)}"${title}>
        ${(() => { const pic = this._userPicture(i.assigned_to); return `<span class="sched-dot${pic ? " sched-pic" : ""}" style="background:${this._userColor(i.assigned_to)};${this._picStyle(pic)}"></span>`; })()}
        ${time ? `<span class="sched-time">${this._esc(time)}</span>` : ""}
        <span class="sched-title">${i.important ? "&#10071; " : ""}${this._esc(i.title)}</span>
        <span class="sched-who">${this._esc(who)}${cover}${i.rotation ? ` <span class="sched-rot" title="${this._escAttr(this._t("chores.schedule_takes_turns", "Takes turns"))}">&#8635;</span>` : ""}</span>
        ${this._config.show_stars !== false && i.star_value ? `<span class="sched-stars">&#11088; ${Number(i.star_value) || 0}</span>` : ""}
        ${badge ? `<span class="sched-badge">${this._esc(badge)}</span>` : ""}
      </button>`;
  }
  _waitingToRecurColumnHtml() {
    const waiting = this._chores.filter((c) => this._isWaitingToRecur(c));
    const body = waiting.length
      ? waiting.map((c) => this._waitingToRecurCardHtml(c)).join("")
      : `<div class="chore-col-empty">${this._t("chores.nothing_waiting_to_recur", "Nothing waiting to recur right now")}</div>`;
    return `
      <div class="chore-column waiting-recur-column" data-col-id="waiting_to_recur">
        <div class="chore-col-header" style="border-color:#8fa7b3">
          <span class="chore-col-dot" style="background:#8fa7b3"></span>
          <span>&#8635; ${this._t("chores.waiting_to_recur_col", "Waiting to Recur")}</span>
          <span class="chore-col-count">${waiting.length}</span>
        </div>
        <div class="waiting-recur-col-body">${body}</div>
      </div>
    `;
  }

  // Embedded mini Rewards card - balance per member plus the full browsable/claimable catalog
  _rewardsBalanceRowHtml(user) {
    const bal = this._balances[user.id] || 0;
    return `
      <div class="rewards-balance-row" style="border-color:${this._userColor(user.id)}">
        <span class="rewards-balance-dot" style="background:${this._userColor(user.id)}"></span>
        <span class="rewards-balance-name">${this._esc(user.name)}</span>
        <span class="rewards-balance-stars">&#11088; ${bal}</span>
      </div>
    `;
  }
  // Mirrors family-hub-rewards-card.js's own _catalogAccentStyle - a
  // malformed/missing color just falls back to no inline style at all.
  _rewardsCatalogAccentStyle(item) {
    const color = item && item.color;
    if (typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color)) return "";
    return ` style="border: 2px solid ${color}; background: ${color}22;"`;
  }
  _rewardsCatalogItemHtml(item) {
    const myBalance = this._balances[this._myUserId()] || 0;
    const forMe = !(item.for_users || []).length || item.for_users.includes(this._myUserId());
    const affordable = myBalance >= (item.cost_stars || 0) && forMe;
    return `
      <div class="rewards-catalog-item" data-id="${item.id}"${this._rewardsCatalogAccentStyle(item)}>
        <span class="rewards-catalog-icon">${item.icon || "&#127873;"}</span>
        <span class="rewards-catalog-item-title">${this._esc(item.title)}</span>
        <span class="rewards-catalog-cost">&#11088; ${item.cost_stars}</span>
        <button type="button" class="rewards-claim-btn" data-id="${item.id}" ${affordable ? "" : "disabled"}>${this._t("chores.claim", "Claim")}</button>
        <div class="rewards-claim-status"></div>
      </div>
    `;
  }
  _rewardsColumnHtml() {
    const memberUsers = this._memberUsers();
    const balances = memberUsers.length
      ? memberUsers.map((u) => this._rewardsBalanceRowHtml(u)).join("")
      : `<div class="chore-col-empty">${this._t("chores.no_one_added_yet", "No one's been added to Family Hub yet")}</div>`;
    // a reward for certain people only shows to them
    const me = this._myUserId();
    const mine = this._catalog.filter((it) => !(it.for_users || []).length || it.for_users.includes(me) || this._isAdmin());
    const catalog = mine.length
      ? mine.map((it) => this._rewardsCatalogItemHtml(it)).join("")
      : `<div class="chore-col-empty">${this._t("chores.no_rewards_yet", "No rewards in the catalog yet")}</div>`;
    return `
      <div class="chore-column rewards-column" data-col-id="rewards">
        <div class="chore-col-header" style="border-color:#f4c95d">
          <span class="chore-col-dot" style="background:#f4c95d"></span>
          <span>&#11088; ${this._t("chores.rewards_col", "Rewards")}</span>
        </div>
        <div class="rewards-col-body">
          <div class="rewards-balances">${balances}</div>
          <div class="rewards-catalog-title">${this._t("chores.reward_catalog", "Reward catalog")}</div>
          <div class="rewards-catalog">${catalog}</div>
        </div>
      </div>
    `;
  }

  // -- Routines: per-person Morning/Afternoon/Night daily checklists
  _jsDayToBackendDay(jsDay) {
    return (jsDay + 6) % 7;
  }
  _todayBackendWeekday() {
    return this._jsDayToBackendDay(new Date().getDay());
  }
  _routineItemAppliesToday(item) {
    return !item.days_of_week || !item.days_of_week.length || item.days_of_week.includes(this._todayBackendWeekday());
  }
  _routineItemsFor(userId, category) {
    return this._routineItems
      .filter((it) => it.user_id === userId && it.category === category && this._routineItemAppliesToday(it))
      .sort((a, b) => this._routineSortCompare(a, b));
  }
  // Unfiltered by day - powers the manage list in the Routine tab
  _routineItemsForManage(userId, category) {
    return this._routineItems
      // medicine doses (kind "med") come from the person's Medicines settings, so they aren't edited or dragged here
      .filter((it) => it.user_id === userId && it.category === category && it.kind !== "med")
      .sort((a, b) => this._routineSortCompare(a, b));
  }
  _formatDueTime(hhmm) {
    const [h, m] = hhmm.split(":").map((n) => parseInt(n, 10));
    const period = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 || 12;
    return `${h12}:${String(m).padStart(2, "0")} ${period}`;
  }
  // Minutes since midnight, for
  // comparing two due_time strings numerically.
  _routineDueTimeMinutes(hhmm) {
    const [h, m] = hhmm.split(":").map((n) => parseInt(n, 10));
    return h * 60 + m;
  }
  // The comparator both _routineItemsFor (board) and _routineItemsForManage (the Routine tab's manage list
  _routineSortCompare(a, b) {
    const aManual = a.sort_order !== null && a.sort_order !== undefined;
    const bManual = b.sort_order !== null && b.sort_order !== undefined;
    if (aManual && bManual) return a.sort_order - b.sort_order;
    if (aManual !== bManual) return aManual ? -1 : 1;
    const aTime = a.due_time ? this._routineDueTimeMinutes(a.due_time) : null;
    const bTime = b.due_time ? this._routineDueTimeMinutes(b.due_time) : null;
    if (aTime !== null && bTime !== null) return aTime - bTime;
    if (aTime !== null) return -1;
    if (bTime !== null) return 1;
    return 0;
  }
  _isRoutineItemOverdue(item) {
    if (item.done || !item.due_time) return false;
    const [h, m] = item.due_time.split(":").map((n) => parseInt(n, 10));
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes() > h * 60 + m;
  }
  _routineItemCardHtml(item) {
    const overdue = this._isRoutineItemOverdue(item);
    const dueBadge = item.due_time ? `<span class="routine-item-due ${overdue ? "overdue" : ""}">${overdue ? "&#9888; " : ""}${this._esc(this._formatDueTime(item.due_time))}</span>` : "";
    const daysBadge = item.days_of_week && item.days_of_week.length ? `<span class="routine-item-days">${item.days_of_week.map((d) => this._weekdayLabel(d)).join(" ")}</span>` : "";
    // stars for completing a routine item (routine_engine.py's star_value/no_approval_required) - most items still show nothing here
    const starsBadge = item.star_value
      ? `<span class="routine-item-stars">&#11088; ${item.star_value}${item.pending_approval ? ` - ${this._t("chores.awaiting_approval", "awaiting approval")}` : ""}</span>`
      : "";
    const meta = dueBadge || daysBadge || starsBadge ? `<div class="routine-item-meta">${dueBadge}${daysBadge}${starsBadge}</div>` : "";
    // Editing/removing an item is an admin/assign-permission action
    const approveBtn = item.pending_approval && this._canVerify()
      ? `<button type="button" class="routine-item-approve" data-id="${item.id}" title="${this._t("chores.approve_stars_title", "Approve stars")}">${this._t("chores.approve", "Approve")}</button>`
      : "";
    // 2026.11.3.5: a medicine dose - ticking it marks it taken; it's changed in Settings -> People -> Medicines
    const isMed = item.kind === "med";
    const actions = isMed ? "" : this._canManageRoutinesFor(item.user_id)
      ? `
        ${approveBtn}
        <button type="button" class="routine-item-edit" data-id="${item.id}" title="${this._t("common.edit", "Edit")}">&#9998;</button>
        <button type="button" class="routine-item-delete" data-id="${item.id}" title="${this._t("chores.remove", "Remove")}">&times;</button>
      `
      : approveBtn;
    return `
      <div class="routine-item-card ${item.done ? "done" : ""}${isMed ? " routine-item-med" : ""}" data-id="${item.id}">
        <input type="checkbox" class="routine-item-check" data-id="${item.id}" ${item.done ? "checked" : ""}>
        <div class="routine-item-body">
          <div class="routine-item-title">${isMed ? `<span class="routine-item-icon" aria-hidden="true">${this._esc(item.icon || "\u{1F48A}")}</span> ` : ""}${this._esc(item.title)}${isMed && item.skipped ? ` <span class="routine-item-days">${this._t("chores.med_skipped", "skipped")}</span>` : ""}</div>
          ${meta}
        </div>
        <div class="routine-item-actions">${actions}</div>
      </div>
    `;
  }
  _routineRowHtml(userId, category) {
    const items = this._routineItemsFor(userId, category);
    const done = items.filter((it) => it.done).length;
    const key = `${userId}:${category}`;
    const open = this._routineSectionOpen(key);
    let body = "";
    if (open) {
      // Splitting into Active/Completed sub-lists (rather than one flat list with strikethrough) matches the household's own mockup for this
      const active = items.filter((it) => !it.done);
      const completed = items.filter((it) => it.done);
      body = `
        <div class="routine-row-body">
          ${active.length ? `<div class="routine-section-label">${this._t("chores.active", "Active")}</div>${active.map((it) => this._routineItemCardHtml(it)).join("")}` : ""}
          ${completed.length ? `<div class="routine-section-label">${this._t("chores.completed", "Completed")}</div>${completed.map((it) => this._routineItemCardHtml(it)).join("")}` : ""}
          ${items.length ? "" : `<div class="routine-row-empty">${this._t("chores.routine_row_empty", "Nothing on today's list") + (this._canManageRoutinesFor(userId) ? this._t("chores.routine_row_empty_manage_suffix", " - manage items from the + button") : "")}</div>`}
        </div>
      `;
    }
    return `
      <div class="routine-row">
        <div class="routine-row-header" data-user="${userId}" data-category="${category}">
          <span class="routine-toggle-icon">${open ? "&#9662;" : "&#9656;"}</span>
          <span class="routine-row-title">${this._routineCategoryLabel(category)}</span>
          <span class="routine-row-badge">${done}/${items.length}</span>
        </div>
        ${body}
      </div>
    `;
  }
  _routinesBlockHtml(userId) {
    if (!this._routinesEnabled()) return "";
    return `<div class="routines-block">${ROUTINE_CATEGORIES.map((cat) => this._routineRowHtml(userId, cat)).join("")}</div>`;
  }
  // a compact per-person Goals block, only ever rendered when goalsShowInChores is on (see _goalsInChoresEnabled).
  _goalsBlockHtml(userId) {
    if (!this._goalsInChoresEnabled()) return "";
    // archived goals (the household hit "Complete" on them, see _archiveGoal/goal-complete-btn below) are deliberately left out of this embedded
    const goals = this._goals.filter((g) => g.assigned_to === userId && g.status !== GOAL_STATUS_ARCHIVED);
    if (!goals.length) return "";
    const sorted = goals.slice().sort((a, b) => {
      const rank = (g) => (g.status === GOAL_STATUS_PENDING_VERIFICATION ? 0 : g.status === GOAL_STATUS_OPEN ? 1 : 2);
      return rank(a) - rank(b) || String(a.created_at).localeCompare(String(b.created_at));
    });
    return `<div class="goals-block">${sorted.map((g) => this._goalItemHtml(g)).join("")}</div>`;
  }
  _goalItemHtml(goal) {
    const target = Math.max(1, goal.target_count || 1);
    const current = Math.min(target, goal.current_count || 0);
    const canLog = goal.status === GOAL_STATUS_OPEN && this._canLogGoalProgress(goal);
    const progressLabel = target > 1 ? `${current} / ${target}` : (current >= target ? this._t("chores.done", "Done") : this._t("chores.not_yet_done", "Not yet done"));
    let actions = "";
    if (canLog) actions += `<button type="button" class="goal-log-btn" data-id="${goal.id}">${target > 1 ? this._t("chores.log", "Log") : this._t("chores.mark_done", "Mark done")}</button>`;
    if (goal.status === GOAL_STATUS_PENDING_VERIFICATION) {
      if (this._canVerify()) {
        actions += `<button type="button" class="goal-approve-btn" data-id="${goal.id}">${this._t("chores.approve", "Approve")}</button>`;
        actions += `<button type="button" class="goal-reject-btn" data-id="${goal.id}">${this._t("chores.send_back", "Send back")}</button>`;
      } else actions += `<span class="goal-pending-label">${this._t("chores.awaiting_approval", "Awaiting approval")}</span>`;
    } else if (goal.status === GOAL_STATUS_APPROVED) {
      actions += `<span class="goal-approved-label">&#10003; ${this._t("chores.achieved", "Achieved")}</span>`;
      // Achieved goals had no way to complete/hide them from this embedded block either (only the standalone Goals card had this)
      if (goal.assigned_to === this._myUserId() || this._canAssign()) {
        actions += `<button type="button" class="goal-complete-btn" data-id="${goal.id}">${this._t("chores.complete", "Complete")}</button>`;
      }
    }
    return `
      <div class="goal-item status-${goal.status}" data-id="${goal.id}">
        <span class="goal-item-icon">&#127942;</span>
        <div class="goal-item-body">
          <div class="goal-item-title">${this._esc(goal.title)}</div>
          <div class="goal-item-progress">${progressLabel}</div>
        </div>
        <div class="goal-item-actions">${actions}</div>
      </div>
    `;
  }
  async _logGoalProgress(id) {
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/goals/log_progress", goal_id: id });
      await this._fetchGoals();
    } catch (e) {
    }
  }
  async _approveGoal(id) {
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/goals/approve", goal_id: id }));
      await this._fetchGoals();
    } catch (e) {
    }
  }
  // same window.prompt() -> modal conversion as chore _reject above - see that method's own comment.
  _rejectGoal(id) {
    this._openRejectModal(id, "goal");
  }
  // same family_hub/goals/archive ws command + no-reward-side- effects contract as family-hub-goals-card.js's own _archive
  async _archiveGoal(id) {
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/goals/archive", goal_id: id }));
      // Reuses the exact same choresConfettiOnComplete setting/_fireConfetti machinery chore completion already uses
      if (this._confettiOnCompleteEnabled()) this._fireConfetti();
    } catch (e) {
      // issue #40: say why instead of doing nothing (Home Assistant shows it at the bottom of the screen)
      this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message: (e && e.message) || this._t("goals.complete_failed", "Couldn't complete that goal - try again.") }, bubbles: true, composed: true }));
    }
    await this._fetchGoals();
  }
  // 2026.12.4 (#58): with routines_expanded on, a section is open unless it was closed by hand
  _routineSectionOpen(key) {
    return this._config && this._config.routines_expanded ? !this._closedRoutineSections.has(key) : this._openRoutineSections.has(key);
  }
  async _toggleRoutineSection(userId, category) {
    const key = `${userId}:${category}`;
    const sets = this._config && this._config.routines_expanded ? this._closedRoutineSections : this._openRoutineSections;
    if (sets.has(key)) sets.delete(key);
    else sets.add(key);
    this._render();
  }
  // Unlike a chore (one tap = one celebration, even for a quantity chore's non-final units - see _complete's own comment)
  async _toggleRoutineItem(itemId, done) {
    const item = this._routineItems.find((it) => it.id === itemId);
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/routines/toggle", item_id: itemId, done: !!done });
      await this._fetchRoutines();
      if (done && item && this._confettiOnCompleteEnabled()) {
        const sectionItems = this._routineItemsFor(item.user_id, item.category);
        if (sectionItems.length && sectionItems.every((it) => it.done)) this._fireConfetti();
      }
    } catch (e) {
      // no-op - a failed toggle just leaves the item as the server last had it, next poll corrects the checkbox
    }
  }
  async _approveRoutineItem(itemId) {
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/routines/approve_item", item_id: itemId });
      await this._fetchRoutines();
    } catch (e) {
      // server already reports the reason via send_error; next poll/render corrects the board either way
    }
  }
  async _deleteRoutineItem(itemId) {
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/routines/delete", item_id: itemId });
      await this._fetchRoutines();
    } catch (e) {
    }
  }

  // Chore due dates are stored as a single ISO datetime (the Create/Edit modals both use a <input type="datetime-local">
  // A due date with no time (a plain date, or midnight in Home Assistant's time zone) shows just the date; dates follow the
  // signed-in person's Home Assistant profile like the rest of Family Hub (window.__fhDates)
  _formatChoreDueDisplay(dueDateIso) {
    if (!dueDateIso) return "";
    const raw = String(dueDateIso);
    const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(raw);
    // a plain date is that day (noon keeps it on the same day in any time zone)
    const d = new Date(dateOnly ? raw + "T12:00:00" : raw);
    if (isNaN(d.getTime())) return "";
    const tz = this._haTimeZone();
    let midnight = dateOnly;
    if (!midnight) {
      try {
        const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(d);
        const hh = parts.find((p) => p.type === "hour");
        const mm = parts.find((p) => p.type === "minute");
        midnight = !!(hh && mm) && Number(hh.value) % 24 === 0 && Number(mm.value) === 0;
      } catch (e) {
        midnight = d.getHours() === 0 && d.getMinutes() === 0;
      }
    }
    const opts = { year: "numeric", month: "short", day: "numeric" };
    if (tz && !dateOnly) opts.timeZone = tz;
    if (!midnight) Object.assign(opts, { hour: "numeric", minute: "2-digit" });
    if (window.__fhDates && window.__fhDates.format) return window.__fhDates.format(this._hass, d, opts);
    return d.toLocaleString(this._uiLocale(), opts);
  }
  _choreCardHtml(chore) {
    const status = chore.status;
    const isBin = chore.assigned_to === CHORE_BIN_SENTINEL;
    // Quantity-based chores ("3 loads of laundry") - quantity_total is only ever set on a chore created/edited with a count
    const hasQuantity = !!chore.quantity_total;
    const qtyRemaining = hasQuantity
      ? (chore.quantity_remaining == null ? chore.quantity_total : chore.quantity_remaining)
      : null;
    // timed chores ("clean for 30 minutes").
    const runningTimer = this._choreTimer(chore.id);
    const timerMinutes = Number(chore.timer_minutes) || 0;
    let actions = "";
    if (status === "open" && !isBin) {
      const doneLabel = hasQuantity ? this._t("chores.done_n_left", `Done (${qtyRemaining} left)`, { n: String(qtyRemaining) }) : this._t("chores.done", "Done");
      if (runningTimer) {
        actions += `<span class="chore-timer-live" title="${this._t("chores.time_left_title", "Time left - finishes by itself")}">&#9201; <span data-timer-uid="${runningTimer.uid}">${this._formatTimerRemaining(this._timerRemainingSeconds(runningTimer))}</span></span>`;
        actions += `<button class="chore-timer-cancel-btn" data-uid="${runningTimer.uid}" title="${this._t("chores.stop_timer_title", "Stop the timer")}">&#10005;</button>`;
      } else if (timerMinutes > 0) {
        actions += `<button class="chore-timer-start-btn" data-id="${chore.id}" title="${this._t("chores.start_timer_title", "Start the timer - this chore finishes itself when it runs out")}">&#9654; ${this._t("chores.start_n", `Start (${this._formatTimerLength(timerMinutes)})`, { n: this._formatTimerLength(timerMinutes) })}</button>`;
      }
      actions += `<button class="chore-done-btn" data-id="${chore.id}">${doneLabel}</button>`;
      if (!runningTimer) {
        actions += chore.in_progress
          ? `<button class="chore-in-progress-btn is-active" data-id="${chore.id}" data-next="0" title="${this._t("chores.in_progress_title", "Someone's working on this - tap to clear")}">&#9203; ${this._t("chores.in_progress", "In progress")}</button>`
          : `<button class="chore-in-progress-btn" data-id="${chore.id}" data-next="1" title="${this._t("chores.mark_in_progress_title", "Let the household know you're working on this")}">${this._t("chores.mark_in_progress", "Mark in progress")}</button>`;
      }
      actions += `<button class="chore-nudge-btn" data-id="${chore.id}" title="${this._t("chores.nudge", "Nudge")}">&#128276;</button>`;
    } else if (status === "open" && isBin) {
      // used to be gated to assignment_mode === "first_come_first_ served" only
      actions += `<button class="chore-claim-btn" data-id="${chore.id}">${this._t("chores.claim", "Claim")}</button>`;
    } else if (status === "pending_verification") {
      if (this._canVerify()) {
        actions += `<button class="chore-approve-btn" data-id="${chore.id}">${this._t("chores.approve", "Approve")}</button>`;
        actions += `<button class="chore-reject-btn" data-id="${chore.id}" title="${this._t("chores.send_back_title", "Send back - not approved")}">${this._t("chores.reject", "Reject")}</button>`;
      } else actions += `<span class="chore-pending-label">${this._t("chores.awaiting_approval", "Awaiting approval")}</span>`;
    } else if (status === "approved") {
      actions += `<span class="chore-approved-label">&#10003; ${this._t("chores.done", "Done")}</span>`;
    }
    // Editing uses the same permission for active, future and recurring waiting chores.
    if (this._canEditChoreRecord(chore)) {
      actions += `<button class="chore-edit-btn" data-id="${chore.id}" title="${this._t("common.edit", "Edit")}">&#9998;</button>`;
    }
    const dueStr = this._formatChoreDueDisplay(chore.due_date);
    const due = dueStr ? `<span class="chore-due">${this._t("chores.due_x", `Due ${dueStr}`, { x: dueStr })}</span>` : "";
    const streak = chore.streak_count > 0 ? `<span class="chore-streak">&#128293; ${chore.streak_count}</span>` : "";
    const quantityBadge =
      hasQuantity && status === "open" ? `<span class="chore-quantity">${qtyRemaining}/${chore.quantity_total}</span>` : "";
    // a small "sent back" flag while this chore sits open again after chore_engine.reject_chore
    const sentBack = status === "open" && chore.rejected_by ? `<span class="chore-rejected-badge" title="${this._esc(chore.reject_reason || this._t("chores.send_back_title", "Sent back - not approved"))}">&#8617; ${this._t("chores.sent_back", "Sent back")}</span>` : "";
    // The "always go to the top" half lives in
    // _sortChoresForColumn; this is just the visual marker.
    const importantBadge = chore.important ? `<span class="chore-important-badge" title="${this._t("chores.important", "Important")}">&#10071;</span>` : "";
    return `
      <div class="chore-card status-${status}${chore.important ? " chore-important" : ""}" draggable="${this._canAssign() && status === "open" ? "true" : "false"}" data-id="${chore.id}">
        ${this._daily && this._daily.nudged && this._daily.nudged[chore.assigned_to] === chore.id && status === "open" ? `<div class="chore-nudged">&#128073; ${this._esc(this._t("chores.try_this_one", "Try this one"))}</div>` : ""}
        <div class="chore-title">${importantBadge}${this._esc(chore.title)}</div>
        ${chore.star_request ? `<div class="chore-star-request-badge">&#11088; ${this._esc(this._t("chores.star_request", "Star request"))}${chore.notes ? ` - ${this._esc(chore.notes)}` : ""}</div>` : ""}
        <div class="chore-meta">
          <span class="chore-stars">&#11088; ${chore.star_value || 0}</span>
          ${chore.estimate_minutes ? `<span class="chore-estimate" title="${this._escAttr(this._t("chores.takes_about_title", "Takes about this long"))}">&#9201; ${this._esc(this._fmtMinutes(chore.estimate_minutes))}</span>` : ""}
          ${due}
          ${streak}
          ${quantityBadge}
          ${chore.screen_lock && chore.screen_lock.on && this._screenInstalled() ? `<span class="chore-screen-lock" title="${this._escAttr(this._t("screen.locks_title", "Locks their phone while it's being done"))}">&#128274;</span>` : ""}
        </div>
        ${sentBack}
        ${chore.away_cover_for && status !== "approved" ? `<div class="chore-covering">${this._esc(this._t("chores.covering_for", "Covering for %name% (away)", { name: this._userName(chore.away_cover_for) }))}</div>` : ""}
        <div class="chore-actions">${actions}</div>
      </div>
    `;
  }

  // -- Chore detail modal (kanban-card "click for more info") --- Read-only info view
  _statusLabel(chore) {
    if (this._isWaitingToRecur(chore)) return this._t("chores.waiting_to_recur", "Waiting to recur");
    switch (chore.status) {
      case "open":
        return chore.assigned_to === CHORE_BIN_SENTINEL ? this._t("chores.in_chore_bin", "In the Chore Bin") : this._t("chores.open", "Open");
      case "pending_verification":
        return this._t("chores.awaiting_approval", "Awaiting approval");
      case "approved":
        return this._t("chores.done", "Done");
      default:
        return chore.status || "";
    }
  }
  _openChoreDetailModal(choreId) {
    const chore = this._chores.find((c) => c.id === choreId);
    if (!chore) return;
    const overlay = this._root.querySelector(".detail-modal");
    const box = overlay.querySelector(".modal-box");
    const assigneeName = this._userName(chore.assigned_to);
    const assigneeColor = this._userColor(chore.assigned_to);
    const due = this._formatChoreDueDisplay(chore.due_date);
    const recurHtml = chore.recur_type || chore.auto_create_trigger ? this._recurDescriptionHtml(chore) : "";
    const deps = (chore.dependencies || []).map((depId) => {
      const dep = this._chores.find((c) => c.id === depId);
      const met = dep && dep.status === "approved";
      return `<span class="detail-dep ${met ? "met" : ""}">${this._esc(dep ? dep.title : depId)}${met ? " &#10003;" : ""}</span>`;
    });
    const notes = (chore.notes || "").trim();
    box.innerHTML = `
      <div class="detail-header">
        <span class="detail-status-badge">${this._esc(this._statusLabel(chore))}</span>
        <button data-fh-title="text.close" type="button" class="detail-close-btn" title="${__fhT("text.close", "Close", null, "h")}">&#10005;</button>
      </div>
      <h3 class="detail-title">${this._esc(chore.title)}</h3>
      <div class="detail-row">
        <span class="detail-assignee-dot" style="background:${assigneeColor}"></span>
        <span>${this._esc(assigneeName)}</span>
      </div>
      <div class="detail-stats">
        <span class="detail-stat">&#11088; ${chore.star_value || 0} star${chore.star_value === 1 ? "" : "s"}</span>
        ${due ? `<span class="detail-stat">${__fhT("text.due_x", "📅 Due %0%", {0: this._esc(due)}, "h")}</span>` : ""}
        ${chore.overdue_penalty ? `<span class="detail-stat">${__fhT("text.x_if_overdue", "⚠ -%0% if overdue", {0: chore.overdue_penalty}, "h")}</span>` : ""}
        ${chore.streak_count > 0 ? `<span class="detail-stat">&#128293; ${chore.streak_count} streak</span>` : ""}
        ${chore.quantity_total ? `<span class="detail-stat">&#128203; ${chore.quantity_remaining == null ? chore.quantity_total : chore.quantity_remaining}/${chore.quantity_total} left</span>` : ""}
      </div>
      ${recurHtml ? `<div class="detail-recur">${__fhT("text.recurs_x", "🔄 Recurs: %0%", {0: recurHtml}, "h")}</div>` : ""}
      ${this._rotationTurnHtml(chore)}
      ${deps.length ? `<div data-fh-t="text.waiting_on" class="detail-section-label">${__fhT("text.waiting_on", "Waiting on", null, "h")}</div><div class="detail-deps">${deps.join("")}</div>` : ""}
      ${
        // full feedback for a chore currently sitting in its reject_chore redo window - see const.py's CHORE_KEY_REJECT_REASON docstring.
        chore.status === "open" && chore.rejected_by
          ? `<div data-fh-t="text.sent_back" class="detail-section-label">${__fhT("text.sent_back", "Sent back", null, "h")}</div><div class="detail-rejected-note">${chore.reject_reason ? this._esc(chore.reject_reason) : __fhT("text.no_reason_given", "No reason given.", null, "h")}</div>`
          : ""
      }
      <div data-fh-t="text.notes" class="detail-section-label">${__fhT("text.notes", "Notes", null, "h")}</div>
      <div class="detail-notes ${notes ? "" : "empty"}">${notes ? this._esc(notes) : __fhT("text.no_notes_added", "No notes added.", null, "h")}</div>
      <div class="modal-actions">
        ${this._canEditChoreRecord(chore) ? `<button data-fh-t="text.edit" type="button" class="detail-edit-btn">${__fhT("text.edit", "Edit", null, "h")}</button>` : ""}
        ${this._isAdmin() ? `<button data-fh-t="text.delete" type="button" class="detail-delete-btn">${__fhT("text.delete", "Delete", null, "h")}</button>` : ""}
        <button data-fh-t="text.close" type="button" class="detail-close-btn-2">${__fhT("text.close", "Close", null, "h")}</button>
      </div>
    `;
    const close = () => overlay.classList.remove("open");
    box.querySelector(".detail-close-btn").addEventListener("click", close);
    box.querySelector(".detail-close-btn-2").addEventListener("click", close);
    const editBtn = box.querySelector(".detail-edit-btn");
    if (editBtn) {
      editBtn.addEventListener("click", () => {
        close();
        this._openEditModal(choreId);
      });
    }
    // Admin-only, and deliberately available regardless of status (open, awaiting approval, or already approved) - unlike Edit
    const deleteBtn = box.querySelector(".detail-delete-btn");
    if (deleteBtn) {
      deleteBtn.addEventListener("click", async () => {
        if (!window.confirm(__fhT("text.delete_x_this_can_t_be_undone", "Delete \"%0%\"? This can't be undone.", {0: chore.title}))) return;
        try {
          await this._hass.connection.sendMessagePromise({ type: "family_hub/chores/delete", chore_id: choreId });
        } catch (e) {
          window.alert((e && e.message) || __fhT("text.couldn_t_delete_this_chore", "Couldn't delete this chore."));
          return;
        }
        close();
        await this._fetchChores();
      });
    }
    overlay.classList.add("open");
  }

  _esc(s) {
    const div = document.createElement("div");
    div.textContent = s == null ? "" : String(s);
    return div.innerHTML;
  }
  // _esc() alone is only safe inside HTML text content - it never escapes `"`
  _escAttr(s) {
    return this._esc(s).replace(/"/g, "&quot;");
  }
  // Converts a stored due_date (a UTC ISO string, same as what the Create form's own new Date(dueVal).toISOString() produces) back into the
  _isoToLocalDatetimeInputValue(iso) {
    const d = new Date(iso);
    if (!iso || isNaN(d.getTime())) return "";
    const pad = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  // Soonest-due-first, same "what needs attention next" ordering whether you're looking at Mom's column or a kid's
  _sortChoresForColumn(items) {
    return items.slice().sort((a, b) => {
      // Checked FIRST, ahead of due-date/created-at, so an important chore always sorts above every non-important one regardless of how those two
      if (!!a.important !== !!b.important) return a.important ? -1 : 1;
      const aDue = a.due_date ? new Date(a.due_date).getTime() : null;
      const bDue = b.due_date ? new Date(b.due_date).getTime() : null;
      if (aDue !== null && bDue !== null) return aDue - bDue;
      if (aDue !== null) return -1;
      if (bDue !== null) return 1;
      const aCreated = a.created_at ? new Date(a.created_at).getTime() : 0;
      const bCreated = b.created_at ? new Date(b.created_at).getTime() : 0;
      return bCreated - aCreated;
    });
  }

  // -- Kid-friendly view (2026.11.1) -------------------------------------------
  // kid_view: true in the card config draws big picture tiles per child instead of the board; the setting alone decides.
  _kidViewActive() {
    if (!this._config || !this._config.kid_view) return false;
    return true;
  }
  // a picture for a chore from the words in its name; ✨ when nothing matches
  _kidChoreEmoji(title) {
    const t = ` ${String(title || "").toLowerCase()} `;
    for (const [re, emoji] of FH_KID_CHORE_EMOJI) if (re.test(t)) return emoji;
    return "✨";
  }
  // Availability controls active work, including jobs whose deadline is days later.
  _choreAvailableNow(chore) {
    if (!chore) return false;
    const now = Date.now();
    return (!chore.available_at || Date.parse(chore.available_at) <= now)
      && (!chore.expires_at || Date.parse(chore.expires_at) > now)
      && (!chore.recur_next_due || Date.parse(chore.recur_next_due) > now);
  }
  _kidIsToday(iso) {
    if (!iso) return false;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return false;
    const n = new Date();
    return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() && d.getDate() === n.getDate();
  }
  // the reward a kid is saving for: the one they pinned on the Rewards card (this device), else the cheapest one they can't get yet,
  // else the dearest one they already can
  _kidGoal(uid) {
    // only rewards this child can get (2026.11.2: a reward can be for certain people only)
    const items = (this._catalog || []).filter((it) => it && Number(it.cost_stars) > 0 && (!(it.for_users || []).length || it.for_users.includes(uid)));
    if (!items.length) return null;
    const bal = Number(this._balances[uid]) || 0;
    let pinned = "";
    try { pinned = window.localStorage.getItem(`familyHubRewardGoal_${uid}`) || ""; } catch (e) { pinned = ""; }
    const pin = pinned && items.find((it) => it.id === pinned);
    if (pin) return pin;
    const notYet = items.filter((it) => Number(it.cost_stars) > bal).sort((a, b) => a.cost_stars - b.cost_stars);
    if (notYet.length) return notYet[0];
    return items.slice().sort((a, b) => b.cost_stars - a.cost_stars)[0];
  }
  _kidAvatarHtml(uid, cls) {
    const pic = this._userPicture(uid);
    const name = this._userName(uid);
    const initial = (String(name || "?").trim().charAt(0) || "?").toUpperCase();
    return `<span class="${cls}${pic ? " has-pic" : ""}" style="background-color:${this._userColor(uid)};${this._picStyle(pic)}">${pic ? "" : this._esc(initial)}</span>`;
  }
  _kidTileHtml(chore, color) {
    const status = chore.status;
    const stars = this._config.show_stars !== false ? Number(chore.star_value) || 0 : 0;
    const done = status === "approved";
    const waiting = status === "pending_verification";
    const hasQuantity = !!chore.quantity_total;
    const qtyRemaining = hasQuantity ? (chore.quantity_remaining == null ? chore.quantity_total : chore.quantity_remaining) : null;
    const runningTimer = this._choreTimer(chore.id);
    const timerMinutes = Number(chore.timer_minutes) || 0;
    const subs = [];
    if (stars) subs.push(`<span class="kid-rw">&#11088; ${stars}</span>`);
    if (hasQuantity && status === "open") subs.push(`<span class="kid-when">${this._esc(this._t("chores.kid_n_left", "%n% left", { n: String(qtyRemaining) }))}</span>`);
    if (timerMinutes && status === "open" && !runningTimer) subs.push(`<span class="kid-when">&#9201; ${this._esc(this._formatTimerLength(timerMinutes))}</span>`);
    if (runningTimer) subs.push(`<span class="kid-when kid-live">&#9201; <span data-timer-uid="${runningTimer.uid}">${this._formatTimerRemaining(this._timerRemainingSeconds(runningTimer))}</span></span>`);
    if (status === "open" && chore.rejected_by) subs.push(`<span class="kid-when kid-again">&#8617; ${this._esc(this._t("chores.kid_try_again", "Try again"))}</span>`);
    let btn = "";
    if (done) btn = `<span class="kid-check is-done" aria-hidden="true">&#10003;</span>`;
    else if (waiting) {
      btn = this._canVerify()
        ? `<button class="chore-approve-btn kid-check is-ok" data-id="${chore.id}" title="${this._escAttr(this._t("chores.approve", "Approve"))}">&#128077;</button>`
        : `<span class="kid-check is-waiting" title="${this._escAttr(this._t("chores.kid_waiting", "A grown-up will check it"))}">&#128064;</span>`;
    } else if (timerMinutes && !runningTimer) {
      btn = `<button class="chore-timer-start-btn kid-check is-timer" data-id="${chore.id}" title="${this._escAttr(this._t("chores.start_timer_title", "Start the timer"))}">&#9654;</button>`;
    } else btn = `<button class="chore-done-btn kid-check" data-id="${chore.id}" title="${this._escAttr(this._t("chores.kid_i_did_it", "I did it!"))}" aria-label="${this._escAttr(this._t("chores.kid_i_did_it", "I did it!"))}">&#10003;</button>`;
    const stamp = done && stars ? `<span class="kid-stamp">+${stars} &#11088;</span>`
      : waiting ? `<span class="kid-stamp is-waiting">${this._esc(this._t("chores.kid_checking", "Checking…"))}</span>` : "";
    return `
      <div class="kid-chore${done ? " done" : ""}${waiting ? " waiting" : ""}${chore.important ? " important" : ""}" data-id="${chore.id}">
        <span class="kid-ico" style="background:color-mix(in srgb, ${color} 22%, #fff)">${this._kidChoreEmoji(chore.title)}</span>
        <span class="kid-ct"><b>${this._esc(chore.title)}</b>${subs.length ? `<span class="kid-subs">${subs.join("")}</span>` : ""}</span>
        ${stamp}${btn}
      </div>`;
  }
  // 2026.11.2.11: the person's Goals (from the Goals card) in the kid view, when the household shows goals on this card
  _kidGoalsHtml(uid, color) {
    const goals = (this._goals || []).filter((g) => g.assigned_to === uid && g.status !== GOAL_STATUS_ARCHIVED);
    if (!goals.length) return "";
    const rank = (g) => (g.status === GOAL_STATUS_OPEN ? 0 : g.status === GOAL_STATUS_PENDING_VERIFICATION ? 1 : 2);
    const rows = goals.slice().sort((a, b) => rank(a) - rank(b) || String(a.created_at).localeCompare(String(b.created_at))).map((g) => {
      const target = Math.max(1, Number(g.target_count) || 1);
      const current = Math.min(target, Number(g.current_count) || 0);
      const label = g.status === GOAL_STATUS_APPROVED ? this._t("chores.kid_goal_done", "You did it!")
        : g.status === GOAL_STATUS_PENDING_VERIFICATION ? this._t("chores.kid_goal_waiting", "Waiting for a grown-up")
        : target > 1 ? this._t("chores.kid_n_of_m", "%n% of %m% done", { n: String(current), m: String(target) })
        : this._t("chores.kid_goal_not_yet", "Not done yet");
      let act = "";
      if (g.status === GOAL_STATUS_OPEN && this._canLogGoalProgress(g)) {
        act = `<button type="button" class="goal-log-btn kid-task-btn" data-id="${this._escAttr(g.id)}">${this._esc(target > 1 ? this._t("chores.kid_goal_plus_one", "+1") : this._t("chores.kid_goal_did_it", "I did it!"))}</button>`;
      } else if (g.status === GOAL_STATUS_PENDING_VERIFICATION) {
        act = this._canVerify()
          ? `<button type="button" class="goal-approve-btn kid-task-btn" data-id="${this._escAttr(g.id)}">&#10003;</button><button type="button" class="goal-reject-btn kid-task-btn ghost" data-id="${this._escAttr(g.id)}">&#8617;</button>`
          : `<span class="kid-task-wait">&#9203;</span>`;
      } else if (g.status === GOAL_STATUS_APPROVED) {
        act = `<span class="kid-task-yay">&#127881;</span>`;
      }
      const pct = Math.round((current / target) * 100);
      return `<div class="kid-task status-${g.status}"><span class="kid-task-ico">&#127942;</span><span class="kid-task-txt"><b>${this._esc(g.title)}</b><span>${this._esc(label)}</span>${target > 1 ? `<span class="kid-bar"><i style="width:${pct}%;background:${color}"></i></span>` : ""}</span><span class="kid-task-act">${act}</span></div>`;
    }).join("");
    return `<div class="kid-tasks"><h3>&#127942; ${this._esc(this._t("chores.kid_goals", "Goals"))}</h3>${rows}</div>`;
  }
  _kidColumnHtml(col) {
    const uid = col.id;
    const color = col.color || this._userColor(uid);
    const mine = this._chores.filter((c) => c.assigned_to === uid);
    const open = this._sortChoresForColumn(mine.filter((c) => c.status === "open" && !this._isWaitingToRecur(c) && this._choreAvailableNow(c)));
    const waiting = mine.filter((c) => c.status === "pending_verification");
    const doneToday = mine.filter((c) => c.status === "approved" && this._kidIsToday(c.approved_at))
      .sort((a, b) => new Date(a.approved_at).getTime() - new Date(b.approved_at).getTime());
    const total = open.length + waiting.length + doneToday.length;
    const finished = waiting.length + doneToday.length;
    const pct = total ? Math.round((finished / total) * 100) : 0;
    const streak = mine.reduce((m, c) => Math.max(m, Number(c.streak_count) || 0), 0);
    const showStars = this._config.show_stars !== false;
    const bal = Number(this._balances[uid]) || 0;
    const away = this._isAwayOn(uid);
    const progress = !total
      ? this._t("chores.kid_no_jobs", "No jobs today!")
      : finished >= total ? this._t("chores.kid_all_done", "All done! Great job!")
      : this._t("chores.kid_n_of_m", "%n% of %m% done", { n: String(finished), m: String(total) });
    let goalHtml = "";
    const goal = showStars ? this._kidGoal(uid) : null;
    if (goal) {
      const cost = Number(goal.cost_stars) || 0;
      const left = Math.max(0, cost - bal);
      goalHtml = `
        <div class="kid-goal">
          <span class="kid-goal-ico">${goal.icon ? this._esc(goal.icon) : "&#127873;"}</span>
          <span class="kid-goal-txt"><b>${this._esc(goal.title)}</b>
            <span>${this._esc(left === 1 ? this._t("chores.kid_one_more_star", "Just 1 more star!") : left ? this._t("chores.kid_n_more_stars", "%n% more stars to go!", { n: String(left) }) : this._t("chores.kid_can_get_now", "You can get this now!"))}</span>
            <span class="kid-bar"><i style="width:${cost ? Math.min(100, Math.round((bal / cost) * 100)) : 100}%;background:${color}"></i></span>
          </span>
        </div>`;
    }
    const routines = !away ? this._routinesBlockHtml(uid) : "";
    const tiles = [...open, ...waiting, ...doneToday].map((c) => this._kidTileHtml(c, color)).join("");
    const todayKey = this._schedDayKey(new Date().toISOString());
    const daySel = (this._kidDay && this._kidDay[uid]) || todayKey;
    const otherDay = daySel !== todayKey ? this._kidOtherDayHtml(uid, daySel, color) : "";
    return `
      <div class="kid-col${away ? " is-away" : ""}" data-col-id="${uid}" style="--kid-c:${color}">
        <div class="kid-who">
          ${this._kidAvatarHtml(uid, "kid-av")}
          <span class="kid-name-wrap"><span class="kid-name">${this._esc(col.name)}</span>
            ${away ? `<span class="kid-streak">&#129523; ${this._esc(this._t("chores.away_today", "Away today"))}</span>` : streak >= 2 ? `<span class="kid-streak">&#128293; ${this._esc(this._t("chores.kid_streak", "%n% days in a row!", { n: String(streak) }))}</span>` : ""}
          </span>
          ${showStars ? `<span class="kid-stars"><b>&#11088; ${bal}</b><span>${this._esc(this._t("chores.kid_stars", "stars"))}</span></span>` : ""}
        </div>
        <div class="kid-ring"><span>${this._esc(progress)}</span><span class="kid-bar"><i style="width:${pct}%"></i></span>${total && finished >= total ? "&#127881;" : ""}</div>
        ${this._kidWeekHtml(uid, { total, finished })}
        ${otherDay || `<div class="kid-tiles">${tiles || `<div class="kid-empty">&#127774; ${this._esc(this._t("chores.kid_free_day", "Nothing to do. Enjoy your day!"))}</div>`}</div>
        ${routines ? `<div class="kid-routines">${routines}</div>` : ""}`}
        ${!away && this._goalsInChoresEnabled() ? this._kidGoalsHtml(uid, color) : ""}
        ${goalHtml}
      </div>`;
  }
  _kidBoardHtml(columns) {
    const { kids, grownups } = this._kidSplit(columns.filter((c) => c.id !== CHORE_BIN_SENTINEL));
    const binOpen = columns.some((c) => c.id === CHORE_BIN_SENTINEL)
      ? this._chores.filter((c) => c.assigned_to === CHORE_BIN_SENTINEL && c.status === "open" && this._choreAvailableNow(c)) : [];
    const showStars = this._config.show_stars !== false;
    let grabHtml = "";
    if (binOpen.length) {
      grabHtml = `<div class="kid-box kid-grab"><h3>&#127919; ${this._esc(this._t("chores.kid_up_for_grabs", "Up for grabs"))}</h3>${binOpen.map((c) => {
        const picking = this._kidClaimOpen === c.id;
        const action = picking
          ? `<span class="kid-claim-for">${kids.map((k) => `<button class="kid-claim-pick" data-id="${c.id}" data-uid="${this._escAttr(k.id)}" title="${this._escAttr(k.name)}">${this._kidAvatarHtml(k.id, "kid-claim-av")}</button>`).join("")}</span>`
          : `<button class="kid-claim-btn" data-id="${c.id}">${this._esc(this._t("chores.kid_mine", "Mine!"))}</button>`;
        return `<div class="kid-mini${picking ? " picking" : ""}"><span class="kid-ico sm">${this._kidChoreEmoji(c.title)}</span><span class="kid-mini-t">${this._esc(c.title)}</span>${showStars && c.star_value ? `<span class="kid-rw">&#11088; ${Number(c.star_value) || 0}</span>` : ""}${action}</div>`;
      }).join("")}</div>`;
    }
    let grownHtml = "";
    if (grownups.length) {
      const items = [];
      grownups.forEach((g) => {
        this._sortChoresForColumn(this._chores.filter((c) => c.assigned_to === g.id && c.status === "open" && !this._isWaitingToRecur(c) && this._choreAvailableNow(c)))
          .forEach((c) => items.push(`<div class="kid-mini grown">${this._kidAvatarHtml(g.id, "kid-dot")}<span class="kid-mini-t"><span class="kid-mini-who">${this._esc(g.name)}</span>${this._esc(c.title)}</span><button class="chore-done-btn kid-mini-check" data-id="${c.id}" title="${this._escAttr(this._t("chores.done", "Done"))}">&#10003;</button></div>`));
      });
      grownHtml = `<div class="kid-box kid-grown"><h3>&#128075; ${this._esc(this._t("chores.kid_grownups", "Grown-ups"))}</h3>${items.length ? items.slice(0, 8).join("") : `<div class="kid-mini-none">${this._esc(this._t("chores.kid_grownups_done", "All done for today"))}</div>`}</div>`;
    }
    const pendingCount = this._canVerify() ? this._chores.filter((c) => c.status === "pending_verification").length : 0;
    const note = pendingCount
      ? `<div class="kid-pending-note">&#128064; ${this._esc(this._t("chores.kid_pending_note", "%n% waiting to be checked", { n: String(pendingCount) }))}</div>` : "";
    const side = grabHtml || grownHtml || note ? `<div class="kid-side">${grabHtml}${grownHtml}${note}</div>` : "";
    if (this._config.layout === "single" && kids.length > 1) {
      const selId = this._kidSingleId(kids);
      const picks = `<div class="kid-col-picks"><button type="button" class="kid-col-step" data-step="-1" aria-label="${this._escAttr(this._t("chores.kid_previous", "Previous"))}">&#8249;</button>${kids.map((k) => `<button type="button" class="kid-col-pick${k.id === selId ? " on" : ""}" data-uid="${this._escAttr(k.id)}" style="--kid-c:${k.color || this._userColor(k.id)}">${this._kidAvatarHtml(k.id, "kid-claim-av")}<span>${this._esc(k.name)}</span></button>`).join("")}<button type="button" class="kid-col-step" data-step="1" aria-label="${this._escAttr(this._t("chores.kid_next", "Next"))}">&#8250;</button></div>`;
      return `<div class="kid-board kid-single">${picks}${this._kidColumnHtml(kids.find((k) => k.id === selId))}${side}</div>`;
    }
    return `<div class="kid-board">${kids.map((k) => this._kidColumnHtml(k)).join("")}${side}</div>`;
  }
  async _kidClaimFor(choreId, uid) {
    this._kidClaimOpen = null;
    if (uid === this._myUserId()) return this._claim(choreId);
    if (this._canAssign()) return this._assign(choreId, uid);
    this._render();
    this._showToast(this._t("chores.kid_login_to_claim", "Log in with your PIN to take this one."));
    if (this._kioskLoginUsers && this._kioskLoginUsers.length) this._openKioskLoginModal();
  }
  _onKidBoardClick(e) {
    // a swipe between children ends with a click on whatever was under the finger
    if (this._kidSwipedAt && Date.now() - this._kidSwipedAt < 400) return true;
    const day = e.target.closest(".kid-day");
    if (day) {
      if (!this._kidDay) this._kidDay = {};
      this._kidDay[day.dataset.uid] = day.dataset.day;
      this._render();
      return true;
    }
    const back = e.target.closest(".kid-day-back");
    if (back) {
      if (this._kidDay) delete this._kidDay[back.dataset.uid];
      this._render();
      return true;
    }
    const colPick = e.target.closest(".kid-col-pick");
    if (colPick) {
      this._kidSingleSel = colPick.dataset.uid;
      this._render();
      return true;
    }
    const colStep = e.target.closest(".kid-col-step");
    if (colStep) {
      this._kidSingleStep(Number(colStep.dataset.step) || 1);
      return true;
    }
    const claim = e.target.closest(".kid-claim-btn");
    if (claim) {
      e.stopPropagation();
      const kids = this._kidKids();
      if (kids.length === 1) { this._kidClaimFor(claim.dataset.id, kids[0].id); return true; }
      this._kidClaimOpen = claim.dataset.id;
      this._render();
      return true;
    }
    const pick = e.target.closest(".kid-claim-pick");
    if (pick) {
      e.stopPropagation();
      this._kidClaimFor(pick.dataset.id, pick.dataset.uid);
      return true;
    }
    return false;
  }
  _updateKidHeader(kidOn) {
    const root = this._root;
    root.querySelector("ha-card").classList.toggle("kid-mode", kidOn);
    ["schedule-view-toggle-btn", "compact-view-toggle-btn", "rewards-toggle-btn"].forEach((cls) => {
      const b = root.querySelector(`.${cls}`);
      if (b) b.classList.toggle("kid-hide", kidOn);
    });
  }
  // -- Kid view: this week + one child at a time (2026.11.1) ---------------------
  // The week strip needs the chore schedule (what's coming) and each child's star history (what they earned on the
  // days gone by). Both are fetched for the current week, at most every 2 minutes, while the kid view is on screen.
  _kidEnsureWeekData(kidIds) {
    if (!this._hass || !this._hass.connection || this._kidWeekLoading) return;
    const start = this._startOfWeek(new Date());
    const key = `${start.toISOString()}|${kidIds.join(",")}`;
    if (this._kidWeekKey === key && Date.now() - (this._kidWeekAt || 0) < 120000) return;
    this._kidWeekLoading = true;
    const end = new Date(start);
    end.setDate(end.getDate() + 7);
    const conn = this._hass.connection;
    const sched = conn.sendMessagePromise({ type: "family_hub/chores/schedule", start: start.toISOString(), end: end.toISOString() })
      .then((r) => (r && Array.isArray(r.items) ? r.items : []))
      .catch(() => null);
    const ledgers = Promise.all(kidIds.map((uid) => conn.sendMessagePromise({ type: "family_hub/rewards/get_ledger", user_id: uid })
      .then((r) => [uid, (r && Array.isArray(r.ledger)) ? r.ledger : []])
      .catch(() => [uid, null])));
    Promise.all([sched, ledgers]).then(([items, pairs]) => {
      if (items) this._kidSched = items;
      if (!this._kidLedger) this._kidLedger = {};
      pairs.forEach(([uid, led]) => { if (led) this._kidLedger[uid] = led; });
      this._kidWeekKey = key;
      this._kidWeekAt = Date.now();
      this._kidWeekLoading = false;
      if (this._kidViewActive()) this._render();
    }, () => { this._kidWeekLoading = false; });
  }
  _kidEarnedOn(uid, dayKey) {
    const led = (this._kidLedger && this._kidLedger[uid]) || [];
    return led.filter((e) => e && Number(e.delta) > 0 && ["chore_approved", "routine_approved", "goal_achieved", "timer_finished"].includes(e.source)
      && e.at && this._schedDayKey(e.at) === dayKey);
  }
  _kidPlannedOn(uid, dayKey) {
    return (this._kidSched || []).filter((i) => i && i.assigned_to === uid && i.status !== "away" && i.due && this._schedDayKey(i.due) === dayKey);
  }
  _kidWeekHtml(uid, today) {
    const start = this._startOfWeek(new Date());
    const todayKey = this._schedDayKey(new Date().toISOString());
    const sel = (this._kidDay && this._kidDay[uid]) || todayKey;
    const loc = this._uiLocale();
    const cells = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(start);
      d.setDate(d.getDate() + i);
      const key = this._schedDayKey(d);
      let wd = "";
      try { wd = this._fmtDate(d, { weekday: "short" }); } catch (e) { wd = ""; }
      let mark = "";
      let cls = "";
      if (key < todayKey) {
        const stars = this._kidEarnedOn(uid, key).reduce((n, e) => n + (Number(e.delta) || 0), 0);
        cls = "past";
        mark = stars ? `&#11088;${stars}` : "&middot;";
        if (stars) cls += " earned";
      } else if (key === todayKey) {
        cls = "today";
        mark = today.total && today.finished >= today.total ? "&#127881;" : today.total ? `${today.finished}/${today.total}` : "&#127774;";
      } else {
        const n = this._kidPlannedOn(uid, key).length;
        cls = "future";
        mark = n ? String(n) : "&middot;";
      }
      cells.push(`<button type="button" class="kid-day ${cls}${key === sel ? " on" : ""}" data-uid="${this._escAttr(uid)}" data-day="${key}" aria-pressed="${key === sel ? "true" : "false"}"><span class="kid-day-wd">${this._esc(wd)}</span><span class="kid-day-n">${d.getDate()}</span><span class="kid-day-m">${mark}</span></button>`);
    }
    return `<div class="kid-week" role="group" aria-label="${this._escAttr(this._t("chores.kid_this_week", "This week"))}">${cells.join("")}</div>`;
  }
  // the tiles for a day that isn't today: what they earned (days gone by) or what's coming (days ahead), nothing to tap
  _kidOtherDayHtml(uid, dayKey, color) {
    const todayKey = this._schedDayKey(new Date().toISOString());
    const [y, m, dd] = dayKey.split("-").map(Number);
    const d = new Date(y, m - 1, dd);
    let label = "";
    try { label = this._fmtDate(d, { weekday: "long" }); } catch (e) { label = dayKey; }
    const head = `<div class="kid-day-head"><b>${this._esc(label)}</b><button type="button" class="kid-day-back" data-uid="${this._escAttr(uid)}">${this._esc(this._t("chores.kid_back_to_today", "Back to today"))}</button></div>`;
    let tiles = "";
    if (dayKey < todayKey) {
      const earned = this._kidEarnedOn(uid, dayKey).slice().reverse();
      tiles = earned.map((e) => {
        const title = String(e.reason || "").replace(/^(Chore approved|Routine item (completed|approved)|Goal achieved):\s*/i, "");
        return `<div class="kid-chore done"><span class="kid-ico" style="background:color-mix(in srgb, ${color} 22%, #fff)">${this._kidChoreEmoji(title)}</span><span class="kid-ct"><b>${this._esc(title)}</b></span><span class="kid-stamp">+${Number(e.delta) || 0} &#11088;</span><span class="kid-check is-done" aria-hidden="true">&#10003;</span></div>`;
      }).join("");
      if (!tiles) tiles = `<div class="kid-empty">${this._esc(this._t("chores.kid_no_stars_that_day", "No stars that day"))}</div>`;
    } else {
      const planned = this._kidPlannedOn(uid, dayKey);
      const showStars = this._config.show_stars !== false;
      tiles = planned.map((i) => `<div class="kid-chore planned"><span class="kid-ico" style="background:color-mix(in srgb, ${color} 22%, #fff)">${this._kidChoreEmoji(i.title)}</span><span class="kid-ct"><b>${this._esc(i.title)}</b>${showStars && i.star_value ? `<span class="kid-subs"><span class="kid-rw">&#11088; ${Number(i.star_value) || 0}</span></span>` : ""}</span><span class="kid-check is-later" aria-hidden="true">&#128284;</span></div>`).join("");
      if (!tiles) tiles = `<div class="kid-empty">&#127774; ${this._esc(this._t("chores.kid_nothing_planned", "Nothing planned yet"))}</div>`;
    }
    return head + `<div class="kid-tiles">${tiles}</div>`;
  }
  // layout: single - one child at a time; swipe, the arrows or their picture to switch
  _kidSingleId(kids) {
    const ids = kids.map((k) => k.id);
    if (this._kidSingleSel && ids.includes(this._kidSingleSel)) return this._kidSingleSel;
    const me = this._myUserId();
    this._kidSingleSel = ids.includes(me) ? me : ids[0];
    return this._kidSingleSel;
  }
  _kidSingleStep(dir) {
    const kids = this._kidKids();
    if (kids.length < 2) return;
    const ids = kids.map((k) => k.id);
    const i = ids.indexOf(this._kidSingleId(kids));
    this._kidSingleSel = ids[(i + dir + ids.length) % ids.length];
    this._render();
  }
  // the kid view shows the same people as the board: the card's People setting, then the name pills
  _kidColumns(drawPills) {
    const all = this._limitToConfiguredPeople(this._columns(), (col) => col.id);
    const openCount = (colId) => this._chores.filter((c) => c.assigned_to === colId && !this._isWaitingToRecur(c) && (c.status === "pending_verification" || (c.status === "open" && this._choreAvailableNow(c)))).length;
    if (drawPills) this._renderPersonPills(all.map((col) => ({ id: col.id, name: col.name, color: col.color, count: openCount(col.id) })));
    const shown = this._activePersonFilter(all.map((col) => col.id));
    return shown.length ? all.filter((col) => shown.includes(col.id)) : all;
  }
  _kidKids() {
    return this._kidSplit(this._kidColumns(false).filter((c) => c.id !== CHORE_BIN_SENTINEL)).kids;
  }
  // who gets a big column (kids) and who goes in the small Grown-ups list: Child accounts get columns; with
  // kid_view_grownups (or nobody marked as a child) everyone does
  _kidSplit(people) {
    const profiles = (this._settingsCache && this._settingsCache.userProfiles) || {};
    const flagged = people.filter((c) => profiles[c.id] && profiles[c.id].isChildAccount);
    if (!flagged.length || (this._config && this._config.kid_view_grownups)) return { kids: people, grownups: [] };
    return { kids: flagged, grownups: people.filter((c) => !flagged.includes(c)) };
  }
  _kidOnPointerDown(e) {
    if (!this._kidViewActive() || this._config.layout !== "single" || e.pointerType === "mouse" && e.button !== 0) return;
    this._kidSwipe = { x: e.clientX, y: e.clientY };
  }
  _kidOnPointerUp(e) {
    const s = this._kidSwipe;
    this._kidSwipe = null;
    if (!s || !this._kidViewActive() || this._config.layout !== "single") return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.abs(dx) > 60 && Math.abs(dy) < 50) {
      this._kidSwipedAt = Date.now();
      this._kidSingleStep(dx < 0 ? 1 : -1);
    }
  }
  _renderKidView() {
    const root = this._root;
    const board = root.querySelector(".board");
    const custom = this._config.title && this._config.title !== "Chores" ? this._config.title : this._t("chores.kid_title", "Today's Jobs");
    let day = "";
    try { day = this._fmtDate(new Date(), { weekday: "long" }); } catch (e) { day = ""; }
    root.querySelector(".title").innerHTML = `${this._esc(custom)}${day ? ` <span class="kid-weekday">&middot; ${this._esc(day)}</span>` : ""}`;
    const columns = this._kidColumns(true);
    const justMe = !columns.length && this._isJustMeCard();
    board.classList.remove("compact-view", "schedule-view", "single-column");
    board.classList.add("kid-board-host");
    board.innerHTML = justMe
      ? `<div class="just-me-empty">${this._esc(this._t("chores.just_me_empty", "This card shows whoever is signed in. Sign in (or log in with your PIN) as someone in the household to see your chores."))}</div>`
      : this._kidBoardHtml(columns);
    if (!justMe) this._kidEnsureWeekData(this._kidKids().map((k) => k.id));
    this._root.querySelector(".add-chore-fab").style.display = this._canManageAnyRoutines() || this._canRequestStarsAny() ? "" : "none";
  }

  _render() {
    if (!this._root) return;
    this._root.querySelector(".title").textContent = this._config.title;
    this._renderWaitingApprovals();
    // kid-friendly view (kid_view in the card config) - see _renderKidView
    const kidOn = this._kidViewActive();
    this._updateKidHeader(kidOn);
    if (kidOn) {
      this._renderKidView();
      return;
    }
    this._root.querySelector(".board").classList.remove("kid-board-host");
    const board = this._root.querySelector(".board");
    // person pills - see _renderPersonPills.
    const allColumns = this._limitToConfiguredPeople(this._columns(), (col) => col.id);
    const openCount = (colId) => this._chores.filter((c) => c.assigned_to === colId && !this._isWaitingToRecur(c) && (c.status === "pending_verification" || (c.status === "open" && this._choreAvailableNow(c)))).length;
    // Waiting to Recur is its own pill at the end of the row (household ask: move it "to the pill style") instead of the old ↻ header button
    const waitingEntry = this._config.show_waiting_to_recur
      ? [{ id: WAITING_TO_RECUR_PILL_ID, name: `\u21BB ${this._t("chores.waiting_to_recur_col", "Waiting to Recur")}`, color: "#8fa7b3", count: this._chores.filter((c) => this._isWaitingToRecur(c)).length }]
      : [];
    const pillEntries = allColumns.map((col) => ({ id: col.id, name: col.name, color: col.color, count: openCount(col.id) })).concat(waitingEntry);
    this._renderPersonPills(pillEntries);
    const shownIds = this._activePersonFilter(pillEntries.map((e) => e.id));
    const columns = shownIds.length ? allColumns.filter((col) => shownIds.includes(col.id)) : allColumns;
    const showWaitingColumn = waitingEntry.length > 0 && (!shownIds.length || shownIds.includes(WAITING_TO_RECUR_PILL_ID));
    // a "Just me" card with nobody to show for this login (e.g. a shared kiosk before anyone logs in with their PIN) says so instead of leaving
    const justMeNote = !columns.length && this._isJustMeCard()
      ? `<div class="just-me-empty">${this._esc(this._t("chores.just_me_empty", "This card shows whoever is signed in. Sign in (or log in with your PIN) as someone in the household to see your chores."))}</div>`
      : "";
    const scheduleOn = this._scheduleViewEnabled();
    if (scheduleOn) {
      // the pills (and the card's people setting) narrow the schedule the same way they narrow the board
      const limited = columns.length && (shownIds.length || allColumns.length !== this._columns().length);
      board.innerHTML = justMeNote || this._scheduleHtml(limited ? columns.map((c) => c.id) : null);
    } else board.innerHTML = justMeNote + columns
      .map((col) => {
        // Excludes anything now sitting in the dedicated Waiting to Recur column (see _isWaitingToRecur)
        const allItems = this._chores.filter((c) => c.assigned_to === col.id && !this._isWaitingToRecur(c));
        const activeItems = this._sortChoresForColumn(allItems.filter((c) => (c.status === "pending_verification" || (c.status === "open" && this._choreAvailableNow(c)))));
        const completedItems = allItems.filter((c) => c.status === "approved" && this._choreApprovedWithinDays(c, 7));
        // Routines never apply to the shared Chore Bin (it isn't a person)
        const awayToday = col.id !== CHORE_BIN_SENTINEL && this._isAwayOn(col.id);
        // someone who's away today has no routine to do (and their chores have gone to someone else, or wait for them)
        const routinesHtml = col.id !== CHORE_BIN_SENTINEL ? (awayToday && this._routinesEnabled() ? `<div class="routines-block routines-away">${this._esc(this._t("chores.away_no_routine", "Away today - no routine"))}</div>` : this._routinesBlockHtml(col.id)) : "";
        const goalsHtml = col.id !== CHORE_BIN_SENTINEL ? this._goalsBlockHtml(col.id) : "";
        const choresLabel = routinesHtml || goalsHtml ? `<div class="chores-section-label">${this._t("chores.chores_label", "Chores")}</div>` : "";
        return `
          <div class="chore-column${awayToday ? " is-away" : ""}" data-col-id="${col.id}">
            <div class="chore-col-header" style="border-color:${col.color}">
              ${(() => { const pic = col.id !== CHORE_BIN_SENTINEL ? this._userPicture(col.id) : ""; return `<span class="chore-col-dot${pic ? " has-pic" : ""}" style="background:${col.color};${this._picStyle(pic)}"></span>`; })()}
              <span>${this._esc(col.name)}</span>
              ${this._config.show_stars && col.id !== CHORE_BIN_SENTINEL ? `<span class="chore-col-stars" title="${this._escAttr(this._t("chores.star_balance", "Stars"))}">&#11088; ${this._balances[col.id] || 0}</span>` : ""}
              ${awayToday ? `<span class="chore-col-away" title="${this._escAttr(this._t("chores.away_title", "Away today, from their day badge"))}">${this._esc(this._t("chores.away_today", "Away today"))}</span>` : ""}
              ${(() => { const sp = col.id !== CHORE_BIN_SENTINEL ? this._screenPerson(col.id) : null; if (!sp || !sp.locked_by_family_hub) return ""; return this._canAssign() ? `<button type="button" class="chore-col-unlock" data-user="${this._escAttr(col.id)}" title="${this._escAttr(this._t("screen.unlock_now_title", "Family Hub locked their phone - unlock it now"))}">&#128274; ${this._esc(this._t("screen.unlock", "Unlock"))}</button>` : `<span class="chore-col-locked" title="${this._escAttr(this._t("screen.locked_title", "Phone locked till the job's done"))}">&#128274;</span>`; })()}
              <span class="chore-col-count">${activeItems.length}</span>
            </div>
            ${routinesHtml}
            ${goalsHtml}
            ${choresLabel}
            <div class="chore-col-body" data-col-id="${col.id}">
              ${activeItems.length ? activeItems.map((c) => this._choreCardHtml(c)).join("") : `<div class="chore-col-empty">${this._t("chores.nothing_here", "Nothing here")}</div>`}
            </div>
            ${col.id !== CHORE_BIN_SENTINEL ? this._binRowHtml(col.id) : ""}
            ${this._completedChoresAccordionHtml(col.id, completedItems)}
          </div>
        `;
      })
      .join("") + (showWaitingColumn ? this._waitingToRecurColumnHtml() : "") + (this._showRewardsColumn() ? this._rewardsColumnHtml() : "");

    if (this._canAssign() && !scheduleOn) this._attachDragHandlers();
    // Was plain _canAssign() - broadened to _canManageAnyRoutines()
    this._root.querySelector(".add-chore-fab").style.display = this._canManageAnyRoutines() || this._canRequestStarsAny() ? "" : "none";
    const dailyBtn = this._root.querySelector(".daily-chores-btn");
    if (dailyBtn) dailyBtn.hidden = !this._canAssign() || !this._daily;
    const rewardsToggleBtn = this._root.querySelector(".rewards-toggle-btn");
    if (rewardsToggleBtn) {
      rewardsToggleBtn.hidden = !this._isAdmin();
      rewardsToggleBtn.classList.toggle("active", this._showRewardsColumn());
      rewardsToggleBtn.title = this._showRewardsColumn() ? this._t("chores.hide_rewards_column", "Hide the Rewards column") : this._t("chores.show_rewards_column", "Show the Rewards column");
    }
    const compactToggleBtn = this._root.querySelector(".compact-view-toggle-btn");
    if (compactToggleBtn) {
      const compact = this._compactViewEnabled();
      compactToggleBtn.classList.toggle("active", compact);
      compactToggleBtn.title = compact ? this._t("chores.compact_view_hide", "Switch to the full view") : this._t("chores.compact_view_show", "Switch to compact view");
    }
    this._root.querySelector(".board").classList.toggle("compact-view", this._compactViewEnabled() && !scheduleOn);
    this._root.querySelector(".board").classList.toggle("schedule-view", scheduleOn);
    const scheduleToggleBtn = this._root.querySelector(".schedule-view-toggle-btn");
    if (scheduleToggleBtn) {
      scheduleToggleBtn.classList.toggle("active", scheduleOn);
      scheduleToggleBtn.title = scheduleOn ? this._t("chores.schedule_toggle_hide", "Back to the chore board") : this._t("chores.schedule_toggle_show", "Show the chore schedule");
    }
    if (compactToggleBtn) compactToggleBtn.hidden = scheduleOn;
    if (scheduleOn) {
      this._root.querySelector(".board").classList.remove("single-column");
      return;
    }
    this._applySingleColumnLayout();
  }

  // -- One column at a time (layout: "single") --------------------------------
  _singleColumnIds() {
    const board = this._root && this._root.querySelector(".board");
    if (!board) return [];
    return Array.from(board.querySelectorAll(":scope > .chore-column")).map((c) => c.dataset.colId);
  }
  _applySingleColumnLayout() {
    const board = this._root && this._root.querySelector(".board");
    if (!board) return;
    const single = this._config.layout === "single";
    board.classList.toggle("single-column", single);
    if (!single) return;
    const cols = Array.from(board.querySelectorAll(":scope > .chore-column"));
    if (!cols.length) return;
    // _singleColId is only set when someone moves, so the first render (before people load) doesn't pin the Chore Bin
    let idx = cols.findIndex((c) => c.dataset.colId === this._singleColId);
    if (idx === -1) idx = 0;
    cols.forEach((c, i) => c.classList.toggle("single-current", i === idx));
    const header = cols[idx].querySelector(".chore-col-header");
    if (header && cols.length > 1) {
      const prev = document.createElement("button");
      prev.type = "button";
      prev.className = "single-col-arrow single-col-prev";
      prev.setAttribute("aria-label", this._t("chores.previous_person", "Previous"));
      prev.innerHTML = "&#8249;";
      prev.addEventListener("click", (e) => { e.stopPropagation(); this._stepSingleColumn(-1); });
      const next = document.createElement("button");
      next.type = "button";
      next.className = "single-col-arrow single-col-next";
      next.setAttribute("aria-label", this._t("chores.next_person", "Next"));
      next.innerHTML = "&#8250;";
      next.addEventListener("click", (e) => { e.stopPropagation(); this._stepSingleColumn(1); });
      header.insertBefore(prev, header.firstChild);
      header.appendChild(next);
      const dots = document.createElement("div");
      dots.className = "single-col-dots";
      dots.innerHTML = cols.map((c, i) => `<span class="single-col-dot${i === idx ? " active" : ""}"></span>`).join("");
      header.insertAdjacentElement("afterend", dots);
    }
    this._wireSingleColumnSwipe(board);
  }
  _stepSingleColumn(delta) {
    const ids = this._singleColumnIds();
    if (ids.length < 2) return;
    let idx = ids.indexOf(this._singleColId);
    if (idx === -1) idx = 0;
    this._singleColId = ids[(idx + delta + ids.length) % ids.length];
    this._render();
  }
  // Horizontal swipe on the board moves to the next/previous column; vertical scrolling is left alone.
  _wireSingleColumnSwipe(board) {
    if (board.__fhSwipeWired) return;
    board.__fhSwipeWired = true;
    let startX = null;
    let startY = null;
    board.addEventListener("touchstart", (e) => {
      if (this._config.layout !== "single" || !e.touches || e.touches.length !== 1) { startX = null; return; }
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
    }, { passive: true });
    board.addEventListener("touchend", (e) => {
      if (startX === null || !e.changedTouches || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - startX;
      const dy = e.changedTouches[0].clientY - startY;
      startX = null;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      this._stepSingleColumn(dx < 0 ? 1 : -1);
    }, { passive: true });
  }

  _attachDragHandlers() {
    const board = this._root.querySelector(".board");
    board.querySelectorAll(".chore-card[draggable='true']").forEach((card) => {
      card.addEventListener("dragstart", (e) => {
        this._draggingId = card.dataset.id;
        e.dataTransfer.effectAllowed = "move";
      });
    });
    board.querySelectorAll(".chore-col-body").forEach((col) => {
      col.addEventListener("dragover", (e) => {
        e.preventDefault();
        col.classList.add("drag-over");
      });
      col.addEventListener("dragleave", () => col.classList.remove("drag-over"));
      col.addEventListener("drop", (e) => {
        e.preventDefault();
        col.classList.remove("drag-over");
        if (this._draggingId) this._assign(this._draggingId, col.dataset.colId);
        this._draggingId = null;
      });
    });
  }

  // -- Plain-schedule recurrence fields, shared by the Create and Edit modals
  _haDatetimeInputValue(iso) {
    if (!iso) return "";
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: this._haTimeZone(), year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23",
    });
    const parts = Object.fromEntries(fmt.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
    return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
  }
  _durationFieldHtml(css, minutes, minimum) {
    const unit = minutes > 0 && minutes % 1440 === 0 ? 1440 : minutes > 0 && minutes % 60 === 0 ? 60 : 1;
    const value = minutes == null ? "" : minutes / unit;
    return `<div style="display:flex;gap:8px;align-items:center">
      <input type="number" min="${Math.ceil(minimum / unit)}" step="1" class="${css}" value="${value}">
      <select class="${css}-unit" aria-label="${__fhT("text.chore_duration_unit", "Duration unit", null, "h")}">
        ${[[1, "chore_unit_minutes", "Minutes"], [60, "chore_unit_hours", "Hours"], [1440, "chore_unit_days", "Days"]].map(([factor, key, label]) =>
          `<option value="${factor}" ${factor === unit ? "selected" : ""}>${__fhT("text." + key, label, null, "h")}</option>`).join("")}
      </select></div>`;
  }
  _durationMinutes(box, css) {
    const input = box.querySelector("." + css);
    const raw = input.value.trim();
    if (input.validity.badInput) return NaN;
    if (raw === "") return null;
    const factor = Number(box.querySelector("." + css + "-unit").value);
    if (![1, 60, 1440].includes(factor)) return NaN;
    const value = Number(raw);
    const minutes = value * factor;
    return /^\d+$/.test(raw) && Number.isSafeInteger(value) && Number.isSafeInteger(minutes) ? minutes : NaN;
  }
  // 2026.12.2: PR #51's scheduling, kept simple on the form. "Due" is the main field (a date and time for a one-off,
  // a time of day for a repeat) and is turned into "time until overdue" on save (_dueToDelay). Starting later and
  // expiring sit in two closed sections; the raw minutes field stays hidden for the code and older data.
  _dueFieldsValue(c) {
    const offset = c.recur_due_offset_minutes;
    if (c.recur_type) {
      if (offset == null) return { at: "", time: "" };
      const [h, m] = String(c.recur_available_time || "00:00").split(":").map((n) => parseInt(n, 10) || 0);
      const mins = (h * 60 + m + offset) % 1440;
      return { at: "", time: String(Math.floor(mins / 60)).padStart(2, "0") + ":" + String(mins % 60).padStart(2, "0") };
    }
    return { at: c.due_date ? this._haDatetimeInputValue(c.due_date) : "", time: "" };
  }
  _schedulingFieldsHtml(chore) {
    const c = chore || {};
    const due = this._dueFieldsValue(c);
    const start = ["approved", "expired"].includes(c.status) && c.recur_type ? c.recur_next_due || c.available_at : c.available_at;
    const startsLater = c.status === "scheduled" || (c.recur_available_time && c.recur_available_time !== "00:00");
    const unit = (m) => m > 0 && m % 1440 === 0 ? 1440 : m > 0 && m % 60 === 0 ? 60 : 1;
    const delay = c.recur_due_offset_minutes;
    return `<div class="field f-due-field">
      <label>${__fhT("text.due", "Due", null, "h")}
        <input type="datetime-local" class="f-due-at" value="${this._escAttr(due.at)}">
        <input type="time" class="f-due-time" value="${this._escAttr(due.time)}">
      </label>
      <p class="f-due-help">${__fhT("text.chore_due_help", "Leave blank if it's never late.", null, "h")}</p>
    </div>
    ${this._recurFieldsHtml(chore)}
    <details class="f-start-later"${startsLater ? " open" : ""}>
      <summary>${__fhT("text.chore_start_later", "Start later", null, "h")}</summary>
      <div class="field">
        <label>${["approved", "expired"].includes(c.status) && c.recur_type
          ? __fhT("text.chore_next_available", "Next availability (Home Assistant timezone)", null, "h")
          : __fhT("text.chore_available_from", "Availability", null, "h")}</label>
        <input type="${c.recur_type ? "date" : "datetime-local"}" class="f-available" value="${c.recur_type ? this._haDatetimeInputValue(start).slice(0, 10) : this._haDatetimeInputValue(start)}">
        <p>${__fhT("text.chore_start_help", "Nobody can do it before then. Blank: right away.", null, "h")}</p>
      </div>
      <label class="f-recur-time-field">${__fhT("text.chore_availability_time", "Availability time (Home Assistant timezone; blank = 00:00)", null, "h")}<input type="time" class="f-recur-time" value="${this._escAttr(c.recur_available_time || "")}"></label>
    </details>
    <details class="f-more-schedule"${c.expiration_minutes ? " open" : ""}>
      <summary>${__fhT("text.more_options", "More options", null, "h")}</summary>
      <div class="field"><label>${__fhT("text.chore_expiration_delay", "Automatic expiration (from availability; blank = none)", null, "h")}</label>
        ${this._durationFieldHtml("f-expiration", c.expiration_minutes, 15)}</div>
    </details>
    <div class="f-due-delay-raw" hidden>
      <input type="number" min="${Math.ceil(1 / unit(delay))}" step="1" class="f-due-delay" value="${delay == null ? "" : delay / unit(delay)}">
      <select class="f-due-delay-unit">${[1, 60, 1440].map((f) => `<option value="${f}" ${f === unit(delay) ? "selected" : ""}>${f}</option>`).join("")}</select>
    </div>`;
  }
  // Turns the Due field into minutes after the chore opens; leaves the hidden field alone when Due wasn't touched
  _dueToDelay(box) {
    const at = box.querySelector(".f-due-at");
    const time = box.querySelector(".f-due-time");
    if (!at || !time) return true;
    const repeating = !!box.querySelector(".f-recur-type").value;
    const field = repeating ? time : at;
    const delayInput = box.querySelector(".f-due-delay");
    const setDelay = (mins) => {
      delayInput.value = mins == null ? "" : String(mins);
      box.querySelector(".f-due-delay-unit").value = "1";
    };
    if (field.value === field.defaultValue && repeating === box._fhInitialRepeating) return true;
    if (!field.value) { setDelay(null); return true; }
    if (repeating) {
      const toMin = (v) => { const [h, m] = String(v || "00:00").split(":").map((n) => parseInt(n, 10) || 0); return h * 60 + m; };
      let mins = toMin(field.value) - toMin(box.querySelector(".f-recur-time").value);
      if (mins <= 0) mins += 1440; // due before it opens means the next morning
      setDelay(mins);
      return true;
    }
    const available = box.querySelector(".f-available");
    const start = available.value || box._fhChoreAvailable || this._haDatetimeInputValue(new Date().toISOString());
    const mins = Math.round((new Date(field.value) - new Date(start.length === 10 ? start + "T00:00" : start)) / 60000);
    if (!(mins >= 1)) {
      box.querySelector(".form-error").textContent = __fhT("text.chore_due_after_start", "Due must be after it starts.");
      return false;
    }
    setDelay(mins);
    return true;
  }
  _recurFieldsHtml(chore) {
    const recurType = (chore && chore.recur_type) || "";
    const interval = chore && chore.recur_interval_days ? chore.recur_interval_days : 1;
    const selectedDays = new Set((chore && chore.recur_weekdays) || []);
    const weekdayBtns = WEEKDAY_LABELS.map(
      (label, idx) => `<button type="button" class="weekday-btn ${selectedDays.has(idx) ? "active" : ""}" data-day="${idx}">${label}</button>`
    ).join("");
    const monthlySelectedDays = recurType === "monthly_nth" ? selectedDays : new Set();
    const monthlyWeekdayBtns = WEEKDAY_LABELS.map(
      (label, idx) => `<button type="button" class="weekday-btn f-recur-monthly-weekday ${monthlySelectedDays.has(idx) ? "active" : ""}" data-day="${idx}">${label}</button>`
    ).join("");
    const nth = chore && chore.recur_month_nth;
    const nthOptions = [
      { value: "1", label: "The 1st" },
      { value: "2", label: "The 2nd" },
      { value: "3", label: "The 3rd" },
      { value: "4", label: "The 4th" },
      { value: "-1", label: "The last" },
    ].map((o) => `<option value="${o.value}" ${String(nth) === o.value ? "selected" : ""}>${o.label}</option>`).join("");
    // A unit select alongside the existing count input - "days" (the pre-existing/default meaning
    const intervalUnit = (chore && chore.recur_interval_unit) || "days";
    const intervalUnitOptions = [
      { value: "days", label: "day(s)" },
      { value: "weeks", label: "week(s)" },
      { value: "months", label: "month(s)" },
    ].map((o) => `<option value="${o.value}" ${intervalUnit === o.value ? "selected" : ""}>${o.label}</option>`).join("");
    // Anchor date for the preset dropdown's own dynamic labels ("Weekly on Tuesday") - the chore's own due date when editing one that has one
    // (a chore without an available_at yet - not moved to the 12.2 shape - anchors on its due date, as before 12.2)
    const anchorIso = chore && (["approved", "expired"].includes(chore.status) ? chore.recur_next_due || chore.available_at || chore.due_date : chore.available_at || chore.due_date);
    const anchor = new Date(this._haDatetimeInputValue(anchorIso || new Date().toISOString()));
    const anchorInfo = this._recurNthWeekdayInfo(anchor);
    const presetValue = this._detectRecurPreset(chore, anchorInfo);
    const weekdayFull = WEEKDAY_FULL_LABELS[anchorInfo.weekday];
    const nthWord = RECUR_NTH_WORDS[String(anchorInfo.nth)] || "fourth";
    const presetOptions = [
      { value: "", label: "Does not repeat" },
      { value: "daily", label: "Daily" },
      { value: "weekly", label: `Weekly on ${weekdayFull}` },
      { value: "monthly_nth", label: `Monthly on the ${nthWord} ${weekdayFull}` },
      { value: "weekdays_mf", label: "Every weekday (Monday to Friday)" },
      { value: "custom", label: "Custom..." },
    ].map((o) => `<option value="${o.value}" ${presetValue === o.value ? "selected" : ""}>${o.label}</option>`).join("");
    return `
      <label>${__fhT("text.recurs", "Recurs", null, "h")}
        <select class="f-recur-preset" data-anchor-weekday="${anchorInfo.weekday}" data-anchor-nth="${anchorInfo.nth}">${presetOptions}</select>
      </label>
      <div class="field f-recur-custom-panel">
        <label>${__fhT("text.custom_recurrence", "Custom recurrence", null, "h")}
          <select class="f-recur-type">
            <option data-fh-t="text.doesn_t_repeat_on_its_own_schedule" value="" ${recurType === "" ? "selected" : ""}>${__fhT("text.doesn_t_repeat_on_its_own_schedule", "Doesn't repeat on its own schedule", null, "h")}</option>
            <option data-fh-t="text.every_few_days_weeks_months" value="interval" ${recurType === "interval" ? "selected" : ""}>${__fhT("text.every_few_days_weeks_months", "Every few days/weeks/months", null, "h")}</option>
            <option data-fh-t="text.specific_days_of_the_week" value="weekdays" ${recurType === "weekdays" ? "selected" : ""}>${__fhT("text.specific_days_of_the_week", "Specific days of the week", null, "h")}</option>
            <option data-fh-t="text.a_specific_week_each_month_e_g_the_3rd" value="monthly_nth" ${recurType === "monthly_nth" ? "selected" : ""}>${__fhT("text.a_specific_week_each_month_e_g_the_3rd", "A specific week each month (e.g. the 3rd Wednesday)", null, "h")}</option>
          </select>
        </label>
        <label class="f-recur-interval-field">${__fhT("text.repeat_every", "Repeat every", null, "h")} <input type="number" class="f-recur-interval" min="1" value="${interval}"> <select class="f-recur-interval-unit">${intervalUnitOptions}</select></label>
        <div class="field f-recur-weekdays-field">
          <label data-fh-t="text.on_these_days">${__fhT("text.on_these_days", "On these days", null, "h")}</label>
          <div class="weekday-btn-row">${weekdayBtns}</div>
        </div>
        <div class="field f-recur-monthly-field">
          <label>${__fhT("text.which_week", "Which week", null, "h")}<select class="f-recur-month-nth">${nthOptions}</select></label>
          <label data-fh-t="text.on_these_days">${__fhT("text.on_these_days", "On these days", null, "h")}</label>
          <div class="weekday-btn-row">${monthlyWeekdayBtns}</div>
          <button data-fh-t="text.first_weekend_of_the_month" type="button" class="recur-quickpick-btn f-recur-first-weekend">${__fhT("text.first_weekend_of_the_month", "First weekend of the month", null, "h")}</button>
        </div>
      </div>
    `;
  }
  // Which occurrence-of-the-weekday-in-its-month `date` is (1st/2nd/3rd/ 4th), or -1 ("last") for a 5th occurrence
  _recurNthWeekdayInfo(date) {
    const day = date.getDate();
    const rawNth = Math.ceil(day / 7);
    return { nth: rawNth >= 5 ? -1 : rawNth, weekday: this._jsDayToBackendDay(date.getDay()) };
  }
  // Maps a chore's actual saved recur_* fields onto one of the preset dropdown's plain-English options
  _detectRecurPreset(chore, anchorInfo) {
    const type = (chore && chore.recur_type) || "";
    if (!type) return "";
    if (type === "interval") {
      const unit = (chore.recur_interval_unit || "days");
      const interval = chore.recur_interval_days || 1;
      return unit === "days" && interval === 1 ? "daily" : "custom";
    }
    if (type === "weekdays") {
      const days = (chore.recur_weekdays || []).slice().sort((a, b) => a - b);
      if (days.length === 1 && days[0] === anchorInfo.weekday) return "weekly";
      if (days.length === 5 && days.every((d, i) => d === i)) return "weekdays_mf";
      return "custom";
    }
    if (type === "monthly_nth") {
      const days = chore.recur_weekdays || [];
      const matches = days.length === 1 && days[0] === anchorInfo.weekday && String(chore.recur_month_nth) === String(anchorInfo.nth);
      return matches ? "monthly_nth" : "custom";
    }
    return "custom";
  }
  // Silently fills in the hidden "Custom recurrence" panel's own fields to match a plain-English preset - _applyRecurFieldsToPayload
  _applyRecurPresetToFields(box, preset, anchorInfo) {
    const typeSel = box.querySelector(".f-recur-type");
    const setWeekdays = (selector, days) => {
      box.querySelectorAll(selector).forEach((btn) => btn.classList.toggle("active", days.has(parseInt(btn.dataset.day, 10))));
    };
    if (preset === "") {
      typeSel.value = "";
    } else if (preset === "daily") {
      typeSel.value = "interval";
      box.querySelector(".f-recur-interval").value = "1";
      box.querySelector(".f-recur-interval-unit").value = "days";
    } else if (preset === "weekly") {
      typeSel.value = "weekdays";
      setWeekdays(".f-recur-weekdays-field .weekday-btn", new Set([anchorInfo.weekday]));
    } else if (preset === "weekdays_mf") {
      typeSel.value = "weekdays";
      setWeekdays(".f-recur-weekdays-field .weekday-btn", new Set([0, 1, 2, 3, 4]));
    } else if (preset === "monthly_nth") {
      typeSel.value = "monthly_nth";
      box.querySelector(".f-recur-month-nth").value = String(anchorInfo.nth);
      setWeekdays(".f-recur-monthly-weekday", new Set([anchorInfo.weekday]));
    }
    // preset === "custom": deliberately untouched, see this method's own
    // comment above.
  }
  _scheduleInputState(box) {
    return JSON.stringify(Array.from(box.querySelectorAll(".f-available, .f-recur-type, .f-recur-interval, .f-recur-interval-unit, .f-recur-time, .f-recur-month-nth, .weekday-btn"))
      .map((el) => el.classList.contains("weekday-btn") ? el.classList.contains("active") : el.value));
  }
  _wireRecurFields(box) {
    for (const [css, minimum] of [["f-expiration", 15]]) {
      const unit = box.querySelector("." + css + "-unit");
      unit.addEventListener("change", () => {
        box.querySelector("." + css).min = String(Math.ceil(minimum / Number(unit.value)));
      });
    }
    const presetSel = box.querySelector(".f-recur-preset");
    const customPanel = box.querySelector(".f-recur-custom-panel");
    const typeSel = box.querySelector(".f-recur-type");
    const intervalField = box.querySelector(".f-recur-interval-field");
    const weekdaysField = box.querySelector(".f-recur-weekdays-field");
    const monthlyField = box.querySelector(".f-recur-monthly-field");
    const timeField = box.querySelector(".f-recur-time-field");
    const anchorInfo = { weekday: parseInt(presetSel.dataset.anchorWeekday, 10), nth: parseInt(presetSel.dataset.anchorNth, 10) };
    const syncCustomSubfields = () => {
      intervalField.style.display = typeSel.value === "interval" ? "" : "none";
      weekdaysField.style.display = typeSel.value === "weekdays" ? "" : "none";
      monthlyField.style.display = typeSel.value === "monthly_nth" ? "" : "none";
      if (timeField) timeField.style.display = typeSel.value ? "" : "none";
      const dueAt = box.querySelector(".f-due-at"), dueTime = box.querySelector(".f-due-time");
      if (dueAt && dueTime) { dueAt.style.display = typeSel.value ? "none" : ""; dueTime.style.display = typeSel.value ? "" : "none"; }
      const available = box.querySelector(".f-available");
      const inputType = typeSel.value ? "date" : "datetime-local";
      if (available && available.type !== inputType) {
        const value = available.value;
        const initial = available.defaultValue;
        const convert = (v) => !v ? "" : inputType === "date" ? v.slice(0, 10) : v.length === 10 ? v + "T00:00" : v;
        available.type = inputType;
        available.defaultValue = convert(initial);
        available.value = convert(value);
      }
    };
    const syncPreset = () => {
      customPanel.style.display = presetSel.value === "custom" ? "" : "none";
      if (presetSel.value !== "custom") this._applyRecurPresetToFields(box, presetSel.value, anchorInfo);
      syncCustomSubfields();
    };
    presetSel.addEventListener("change", syncPreset);
    syncPreset();
    typeSel.addEventListener("change", syncCustomSubfields);
    box.querySelectorAll(".weekday-btn").forEach((btn) => {
      btn.addEventListener("click", () => btn.classList.toggle("active"));
    });
    const firstWeekendBtn = box.querySelector(".f-recur-first-weekend");
    if (firstWeekendBtn) {
      firstWeekendBtn.addEventListener("click", () => {
        box.querySelector(".f-recur-month-nth").value = "1";
        box.querySelectorAll(".f-recur-monthly-weekday").forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.day === "5" || btn.dataset.day === "6");
        });
      });
    }
    box._fhInitialSchedule = this._scheduleInputState(box);
    box._fhInitialRepeating = !!typeSel.value;
  }
  // Reads the recur fields into `payload` in place - always sets every recur_* key
  _applyRecurFieldsToPayload(box, payload) {
    if (!this._dueToDelay(box)) return false;
    const delayInput = box.querySelector(".f-due-delay");
    const expirationInput = box.querySelector(".f-expiration");
    const delay = this._durationMinutes(box, "f-due-delay");
    const expiration = this._durationMinutes(box, "f-expiration");
    const legacyZero = delay === 0 && delayInput.defaultValue === "0";
    let error = "";
    if (delayInput.validity.badInput || (!legacyZero && delay !== null && (!Number.isSafeInteger(delay) || delay < 1))) {
      error = __fhT("text.chore_invalid_deadline", "Enter a whole number of units totaling at least 1 minute, or leave blank.");
    } else if (expirationInput.validity.badInput || (expiration !== null && (!Number.isSafeInteger(expiration) || expiration < 15))) {
      error = __fhT("text.chore_invalid_expiration", "Enter a whole number of units totaling at least 15 minutes, or leave blank.");
    } else if (delay !== null && expiration !== null && expiration <= delay) {
      error = __fhT("text.chore_expiration_order", "Automatic expiration must be strictly later than the time until overdue.");
    }
    if (error) {
      box.querySelector(".form-error").textContent = error;
      return false;
    }
    const recurType = box.querySelector(".f-recur-type").value || null;
    payload.recur_type = recurType;
    payload.recur_interval_days = recurType === "interval" ? Math.max(1, parseInt(box.querySelector(".f-recur-interval").value, 10) || 1) : 0;
    const intervalUnitSel = box.querySelector(".f-recur-interval-unit");
    payload.recur_interval_unit = recurType === "interval" && intervalUnitSel ? (intervalUnitSel.value || "days") : "days";
    if (recurType === "weekdays") {
      payload.recur_weekdays = Array.from(box.querySelectorAll(".f-recur-weekdays-field .weekday-btn.active")).map((btn) => parseInt(btn.dataset.day, 10));
    } else if (recurType === "monthly_nth") {
      payload.recur_weekdays = Array.from(box.querySelectorAll(".f-recur-monthly-weekday.active")).map((btn) => parseInt(btn.dataset.day, 10));
    } else {
      payload.recur_weekdays = [];
    }
    payload.recur_month_nth = recurType === "monthly_nth" ? (parseInt(box.querySelector(".f-recur-month-nth").value, 10) || null) : null;
    payload.recur_available_time = box.querySelector(".f-recur-time").value || "00:00";
    const available = box.querySelector(".f-available");
    if (available.value && this._scheduleInputState(box) !== box._fhInitialSchedule) {
      const selected = available.type === "date" ? available.value + "T" + payload.recur_available_time : available.value;
      const now = this._haDatetimeInputValue(new Date().toISOString());
      if (selected <= now) {
        box.querySelector(".form-error").textContent = __fhT("text.chore_future_availability", "Choose a next availability strictly in the future (Home Assistant timezone).");
        return false;
      }
    }
    if (available.value !== available.defaultValue) {
      payload.available_at = available.value ? available.value + (available.type === "date" ? "T00:00" : "") : null;
    }
    if (!legacyZero) payload.recur_due_offset_minutes = delay;
    payload.expiration_minutes = expiration;
    return true;
  }

  _remindFieldsHtml(chore) {
    const current = (chore && chore.reminder_minutes) || [];
    const optionsHtml = CHORE_REMINDER_MINUTES_CHOICES
      .map((m) => {
        const label = m >= 60 ? (m % 1440 === 0 ? `${m / 1440}d` : `${m / 60}h`) : `${m}m`;
        return `<label class="f-remind-opt"><input type="checkbox" class="f-remind-check" value="${m}"${current.includes(m) ? " checked" : ""} />${label}</label>`;
      })
      .join("");
    return `
      <label class="f-remind-field">${__fhT("text.remind_me", "Remind me", null, "h")}
        <div class="f-remind-row">${optionsHtml}</div>
      </label>
    `;
  }

  // Ties the Remind-me checkbox row's visibility to whether a due date is actually set - there's nothing to count down to otherwise
  _wireRemindFields(box) {
    const remindField = box.querySelector(".f-remind-field");
    if (!remindField) return;
    const inputs = [".f-due-at", ".f-due-time", ".f-recur-type", ".f-recur-preset"].map((q) => box.querySelector(q)).filter(Boolean);
    const sync = () => {
      const repeating = !!(box.querySelector(".f-recur-type") || {}).value;
      const due = box.querySelector(repeating ? ".f-due-time" : ".f-due-at");
      remindField.style.display = (due ? due.value : (box.querySelector(".f-due-delay") || {}).value) ? "" : "none";
    };
    inputs.forEach((el) => { el.addEventListener("input", sync); el.addEventListener("change", sync); });
    sync();
  }

  // -- Create Chore modal --- a Chore/Goal tab row at the top - selecting Goal swaps to a second pane with its own create-goal form
  _openCreateModal() {
    const overlay = this._root.querySelector(".create-modal");
    const box = overlay.querySelector(".modal-box");
    // Only Family Hub members are offered as a NEW direct assignee or
    // rotation-group member (see _memberUsers/_columns).
    const userOptions = this._memberUsers().map((u) => `<option value="${u.id}">${this._esc(u.name)}</option>`).join("");
    const depOptions = this._chores
      .filter((c) => c.status !== "approved")
      .map((c) => `<option value="${c.id}">${this._esc(c.title)}</option>`)
      .join("");
    // a third Routine tab, shown only when _routinesEnabled() (the FAB itself is already canAssign()-gated - see _render()
    const routineOnly = !this._canAssign() && this._canManageAnyRoutines();
    // nothing to create - only the "Ask for stars" tab
    const starsOnly = !this._canManageAnyRoutines();
    const starsTab = this._canRequestStarsAny() ? `<button type="button" class="modal-tab${starsOnly ? " active" : ""}" data-tab="stars">&#11088; ${this._esc(this._t("chores.ask_for_stars", "Ask for stars"))}</button>` : "";
    const routineTab = this._routinesEnabled() ? `<button data-fh-t="text.routine" type="button" class="modal-tab${routineOnly ? " active" : ""}" data-tab="routine">${__fhT("text.routine", "Routine", null, "h")}</button>` : "";
    const choreGoalTabsHtml = routineOnly || starsOnly
      ? ""
      : `
        <button data-fh-t="text.chore" type="button" class="modal-tab active" data-tab="chore">${__fhT("text.chore", "Chore", null, "h")}</button>
        <button data-fh-t="text.goal" type="button" class="modal-tab" data-tab="goal">${__fhT("text.goal", "Goal", null, "h")}</button>
      `;
    box.innerHTML = `
      <button data-fh-aria="text.close" type="button" class="modal-close create-modal-close" aria-label="${__fhT("text.close", "Close", null, "h")}">&#10005;</button>
      <h2 data-fh-t="text.new" class="chore-modal-heading">${__fhT("text.new", "➕ New", null, "h")}</h2>
      <div class="modal-tabs">
        ${choreGoalTabsHtml}
        ${starsOnly ? "" : routineTab}
        ${starsTab}
      </div>
      <div class="tab-pane chore-pane"${routineOnly || starsOnly ? " hidden" : ""}>
        ${this._libraryPickerHtml("chores")}
        <div class="field"><label data-fh-t="text.title">${__fhT("text.title", "Title", null, "h")}</label><input data-fh-placeholder="text.take_out_the_trash" type="text" class="f-title" placeholder="${__fhT("text.take_out_the_trash", "Take out the trash", null, "h")}"></div>
        <div class="field">
          <label data-fh-t="text.assignment_mode">${__fhT("text.assignment_mode", "Assignment mode", null, "h")}</label>
          <!-- buttons instead of a dropdown (see the
               ASSIGNMENT_MODES const's own comment) - the hidden native
               <select> right below stays the actual source of truth
               (.f-mode is still what _submitCreate/syncModeFields/every
               existing test reads and sets), the buttons just drive it:
               clicking one sets the select's value and dispatches "change"
               on it, so nothing downstream had to change at all. -->
          <div class="f-mode-btn-group">${ASSIGNMENT_MODES.map((m, i) => `<button type="button" class="f-mode-btn${i === 0 ? " active" : ""}" data-mode="${m.value}" title="${this._escAttr(m.title)}">${this._esc(m.label)}</button>`).join("")}</div>
          <select class="f-mode" style="display:none">${ASSIGNMENT_MODES.map((m) => `<option value="${m.value}">${m.label}</option>`).join("")}</select>
        </div>
        <!-- - Chore Bin is now its own
             assignment mode (see just above), so offering it again as an
             assignee choice inside Direct mode was a confusing duplicate
             way to reach the same "sits unassigned, anyone can claim" end
             state - a real person is the only thing Direct mode should
             ever hand this field. -->
        <div class="field f-direct-field"><label data-fh-t="text.assigned_to">${__fhT("text.assigned_to", "Assigned to", null, "h")}</label>
          <select class="f-assigned">${userOptions}</select>
        </div>
        <!-- Only
             offered in Direct mode (see syncModeFields below) - Chore Bin/
             Auto Rotation already have their own "more than one person
             could end up with it" concepts and don't mix cleanly with this
             one. Checking 2+ people here fans
             out into one independent chore PER person at Save (see
             _submitCreate) - each gets its own card, its own Done/Approve,
             its own stars, exactly like creating N separate chores by
             hand would, just in one step. -->
        <label class="f-direct-field remind-check-opt f-multi-assign-toggle"><input type="checkbox" class="f-multi-assign" /> Assign to multiple people</label>
        <div class="field f-multi-assign-field" style="display:none"><label>Assigned to (everyone checked gets their own copy of this chore)</label>
          <div class="f-assigned-multi-list">${this._memberUsers().map((u) => `<label class="remind-check-opt"><input type="checkbox" class="f-assigned-multi" value="${u.id}" /> ${this._esc(u.name)}</label>`).join("")}</div>
        </div>
        <!-- 2026.11.1.7: who takes turns and how often sit right under the Auto Rotation button, not inside Advanced Settings -->
        <div class="f-rotation-field" style="display:none"><label>${__fhT("text.rotation_group_in_order", "Rotation group (in order)", null, "h")}<select class="f-rotation" multiple>${userOptions}</select></label>${this._rotationTurnsHtml(null)}</div>
        <div class="f-away-slot">${this._awayFieldHtml("direct", null)}</div>
        <div class="field"><label>Star value</label><input type="number" class="f-stars" min="0" value="0"></div>
        ${this._dailyFieldsHtml(null)}
        ${this._schedulingFieldsHtml(null)}
        ${this._screenLockFieldHtml(null)}
        ${this._remindFieldsHtml(null)}
        <div class="field"><label>Overdue penalty (stars)</label><input type="number" class="f-penalty" min="0" value="0"></div>
        <!-- Advanced settings and entity triggers retain their own accordions. -->

        <button type="button" class="accordion-toggle" data-target="chore-create-advanced-body">
          <span class="theme-section-label">Advanced Settings</span>
          <span class="accordion-chevron">&#9660;</span>
        </button>
        <div class="accordion-body" id="chore-create-advanced-body">
          <!-- -->
          <div class="remind-check-row">
            <label class="remind-check-opt"><input type="checkbox" class="f-important" /> <span class="chore-important-badge">&#10071;</span> Mark as important (always sorts to the top)</label>
            <label class="remind-check-opt"><input type="checkbox" class="f-show-on-calendar" /> ${__fhT("text.show_on_the_calendar_on_its_due_date", "📅 Show on the calendar on its due date", null, "h")}</label>
          </div>
          ${this._approvalToggleHtml("f-no-approval", false, !this._canStarOverride(), "Only an admin (or someone granted star-override permission) can create a chore that skips verification.")}
          ${this._alarmAudienceToggleHtml("f-alarm-audience", "self")}
          <div class="field" title="Optional - e.g. 3 for &quot;3 loads of laundry&quot;. Tapping Done counts down one unit at a time; only the last one triggers approval/stars."><label>Quantity (optional - e.g. 3 loads of laundry)</label><input type="number" class="f-quantity" min="1" placeholder="Leave blank for a normal chore"></div>
          <div class="field" title="Optional - e.g. 30 for &quot;clean for 30 minutes&quot;. Adds a Start button to the chore; when the countdown runs out the chore completes itself exactly as if Done had been tapped, so it still respects whatever approval rules already apply."><label>Timer (optional - minutes)</label><input type="number" class="f-timer-minutes" min="1" max="1440" placeholder="Leave blank for no timer"></div>
          <div class="field"><label>Notes</label><textarea class="f-notes" rows="3" placeholder="Any details worth knowing - which bin, where to leave it, etc."></textarea></div>
          <div class="field"><label>Depends on</label><select class="f-deps" multiple>${depOptions}</select></div>
        </div>
        <button type="button" class="accordion-toggle" data-target="chore-create-automate-body">
          <span class="theme-section-label">Automate</span>
          <span class="accordion-chevron">&#9660;</span>
        </button>
        <div class="accordion-body" id="chore-create-automate-body">
          <fieldset>
            <legend>Auto-create trigger (e.g. "Dryer finished")</legend>
            <label>Entity ID<input type="text" class="f-create-entity" placeholder="binary_sensor.dryer_done"></label>
            <label>From state (optional)<input type="text" class="f-create-from" placeholder="running"></label>
            <label>To state<input type="text" class="f-create-to" placeholder="off"></label>
          </fieldset>
          <fieldset>
            <legend>Auto-complete trigger (e.g. "Dishwasher opened")</legend>
            <label>Entity ID<input type="text" class="f-complete-entity" placeholder="binary_sensor.dishwasher_door"></label>
            <label>From state (optional)<input type="text" class="f-complete-from" placeholder="closed"></label>
            <label>To state<input type="text" class="f-complete-to" placeholder="open"></label>
          </fieldset>
        </div>
      </div>
      <div class="tab-pane goal-pane" hidden>
        <div class="field"><label>Title</label><input type="text" class="g-title" placeholder="Get 3 Bs in math"></div>
        <div class="field"><label>For</label><select class="g-assigned">${userOptions}</select></div>
        <div class="field"><label>Target count (how many times to log before it's done)</label><input type="number" class="g-target" min="1" value="1"></div>
        ${this._goalRewardFieldsHtml(null)}
        <div class="field"><label data-fh-t="text.due_date_optional">${__fhT("text.due_date_optional", "Due date (optional)", null, "h")}</label><input type="datetime-local" class="g-due"></div>
        <div class="field"><label data-fh-t="text.notes">${__fhT("text.notes", "Notes", null, "h")}</label><textarea data-fh-placeholder="text.any_details_worth_knowing" class="g-notes" rows="3" placeholder="${__fhT("text.any_details_worth_knowing", "Any details worth knowing", null, "h")}"></textarea></div>
      </div>
      ${this._routinesEnabled() ? `<div class="tab-pane routine-pane"${routineOnly && !starsOnly ? "" : " hidden"}>${this._routineManagePaneHtml()}</div>` : ""}
      ${starsTab ? `<div class="tab-pane stars-pane"${starsOnly ? "" : " hidden"}>${this._starRequestPaneHtml()}</div>` : ""}
      <div class="modal-actions">
        <button data-fh-t="text.cancel" class="cancel-btn">${__fhT("text.cancel", "Cancel", null, "h")}</button>
        <button data-fh-t="text.create" class="save-btn">${__fhT("text.create", "Create", null, "h")}</button>
      </div>
      <div class="form-error"></div>
    `;
    this._wireAccordions(box);
    this._wireRotationTurns(box);
    box.querySelector(".create-modal-close").addEventListener("click", () => overlay.classList.remove("open"));
    const modeSel = box.querySelector(".f-mode");
    const directField = box.querySelectorAll(".f-direct-field");
    const rotationField = box.querySelector(".f-rotation-field");
    const multiAssignToggle = box.querySelector(".f-multi-assign");
    const multiAssignField = box.querySelector(".f-multi-assign-field");
    const singleAssignField = box.querySelector(".f-assigned").closest(".field");
    const syncMultiAssignFields = () => {
      const on = multiAssignToggle.checked;
      multiAssignField.style.display = on ? "" : "none";
      singleAssignField.style.display = on ? "none" : "";
    };
    const awaySlot = box.querySelector(".f-away-slot");
    const syncModeFields = () => {
      directField.forEach((el) => { el.style.display = modeSel.value === "direct" ? "" : "none"; });
      rotationField.style.display = modeSel.value === "auto_rotation" ? "" : "none";
      // being away only matters for a chore that's someone's (direct or a rotation), not the Chore Bin
      if (awaySlot) {
        const awayMode = modeSel.value === "direct" || modeSel.value === "auto_rotation" ? modeSel.value : "";
        if (awaySlot.dataset.mode !== awayMode) {
          const prev = awaySlot.querySelector(".f-away-mode");
          awaySlot.innerHTML = awayMode ? this._awayFieldHtml(awayMode, prev && awaySlot.dataset.touched ? prev.value : null) : "";
          awaySlot.dataset.mode = awayMode;
          const sel = awaySlot.querySelector(".f-away-mode");
          if (sel) sel.addEventListener("change", () => { awaySlot.dataset.touched = "1"; });
        }
      }
      // Leaving Direct mode entirely retires the multi-assign checkbox too (its own field is already a .f-direct-field
      if (modeSel.value !== "direct" && multiAssignToggle.checked) {
        multiAssignToggle.checked = false;
        box.querySelectorAll(".f-assigned-multi").forEach((cb) => { cb.checked = false; });
        syncMultiAssignFields();
      }
    };
    modeSel.addEventListener("change", syncModeFields);
    // the visible .f-mode-btn row drives the hidden .f-mode select - clicking a button sets its value and fires "change" on it
    box.querySelectorAll(".f-mode-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        box.querySelectorAll(".f-mode-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        modeSel.value = btn.dataset.mode;
        modeSel.dispatchEvent(new CustomEvent("change"));
      });
    });
    multiAssignToggle.addEventListener("change", syncMultiAssignFields);
    syncModeFields();
    syncMultiAssignFields();
    this._wireRecurFields(box);
    if (!routineOnly && !starsOnly) {
      this._wireLibraryPicker(box, "chores", (it) => {
        box.querySelector(".f-title").value = it.title;
        const starsInput = box.querySelector(".f-stars");
        if (starsInput) starsInput.value = it.star_value || 0;
      });
    }
    this._wireRemindFields(box);
    this._wireScreenLockField(box);
    this._wireGoalRewardFields(box);
    this._wireModalTabs(box);
    this._wireApprovalToggle(box, "f-no-approval");
    this._wireAlarmAudienceToggle(box, "f-alarm-audience");
    // Editing an item from the board (see _openRoutineManageModal) jumps straight to the Routine tab pre-scoped to that item
    this._routineManageEditingId = null;
    if (this._routinesEnabled()) this._wireRoutineManagePane(box);
    box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".save-btn").addEventListener("click", () => {
      if (box.dataset.activeTab === "stars") this._submitStarRequest(overlay, box);
      else if (box.dataset.activeTab === "goal") this._submitCreateGoal(overlay, box);
      else this._submitCreate(overlay, box);
    });
    overlay.classList.add("open");
  }

  // Opens the FAB modal directly on the Routine tab, pre-scoped to one existing item's person/category and already in edit mode for it
  _openRoutineManageModal(itemId) {
    const item = this._routineItems.find((it) => it.id === itemId);
    if (!item) return;
    this._openCreateModal();
    const box = this._root.querySelector(".create-modal .modal-box");
    const routineTab = box.querySelector('.modal-tab[data-tab="routine"]');
    if (!routineTab) return; // routines got disabled between render and click - nothing to jump to
    routineTab.click();
    box.querySelector(".rm-person").value = item.user_id;
    box.querySelector(".rm-category").value = item.category;
    this._routineManageEditingId = item.id;
    this._renderRoutineManagePane(box);
  }

  // Shared by both this modal and the Rewards card's own create-reward modal (copy-pasted
  _wireAccordions(box) {
    box.querySelectorAll(".accordion-toggle").forEach((btn) => {
      btn.addEventListener("click", () => {
        const body = box.querySelector(`#${btn.dataset.target}`);
        btn.classList.toggle("open");
        if (body) body.classList.toggle("open");
      });
    });
  }
  _wireModalTabs(box) {
    // the Chore tab button doesn't exist at all for a routine-only viewer (see _openCreateModal's routineOnly branch just above)
    box.dataset.activeTab = box.querySelector('.modal-tab[data-tab="chore"]') ? "chore" : box.querySelector('.modal-tab[data-tab="routine"]') ? "routine" : "stars";
    const createLabel = box.querySelector(".save-btn") ? box.querySelector(".save-btn").textContent : "";
    const syncSaveLabel = () => {
      const saveBtn = box.querySelector(".save-btn");
      if (saveBtn) saveBtn.textContent = box.dataset.activeTab === "stars" ? this._t("chores.star_request_send", "Send request") : createLabel;
    };
    syncSaveLabel();
    if (box.dataset.activeTab === "routine") {
      // Mirrors the tab-click handler's own save-btn hiding just below, for the routine-only viewer who lands on Routine by default
      const saveBtn = box.querySelector(".save-btn");
      if (saveBtn) saveBtn.hidden = true;
    }
    box.querySelectorAll(".modal-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        box.querySelectorAll(".modal-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        box.dataset.activeTab = tab.dataset.tab;
        box.querySelector(".chore-pane").hidden = tab.dataset.tab !== "chore";
        box.querySelector(".goal-pane").hidden = tab.dataset.tab !== "goal";
        const routinePane = box.querySelector(".routine-pane");
        if (routinePane) routinePane.hidden = tab.dataset.tab !== "routine";
        const starsPane = box.querySelector(".stars-pane");
        if (starsPane) starsPane.hidden = tab.dataset.tab !== "stars";
        syncSaveLabel();
        // Routine tab has no Create/Save step of its own - every add/edit/ delete in there hits the server immediately
        const saveBtn = box.querySelector(".save-btn");
        if (saveBtn) saveBtn.hidden = tab.dataset.tab === "routine";
        const errEl = box.querySelector(".form-error");
        if (errEl) errEl.textContent = "";
        // The reward-item picker needs the Rewards catalog, which this card otherwise only ever fetches when the embedded Rewards column itself is on
        if (tab.dataset.tab === "goal" && !this._catalogLoadedForGoalForm) {
          this._catalogLoadedForGoalForm = true;
          this._fetchRewardsState().then(() => {
            const box2 = this._root.querySelector(".create-modal .modal-box");
            if (box2 && box2.dataset.activeTab === "goal") {
              const field = box2.querySelector(".g-reward-item-field");
              if (field) field.querySelector("select").innerHTML = this._catalog.map((it) => `<option value="${it.id}">${this._esc(it.title)} (${it.cost_stars}&#11088;)</option>`).join("");
            }
          });
        }
        // Routine Library picker (see _routineManagePaneHtml's own comment)
        if (tab.dataset.tab === "routine") this._populateRoutineLibraryPicker(box);
      });
    });
  }

  // Fetches routine_library.py's static list (cached after the first call - it's read-only reference data
  async _populateRoutineLibraryPicker(box) {
    const createBox = this._root.querySelector(".create-modal .modal-box");
    await this._populateLibraryPicker(createBox || box, "routines");
  }

  // -- Routine tab (FAB modal) - "manage items" pane, -- Replaces the old always-visible inline "Add item" row on the board itself
  // -- Editable libraries (routines / chores / rewards) -----------------------------------------
  // A "Pick from library" list that fills in the form, plus an editor for people allowed to change
  // the list (the backend decides who: family_hub/library/list returns can_edit).
  async _loadLibrary(kind, force) {
    if (!this._libraries) this._libraries = {};
    if (!force && this._libraries[kind]) return this._libraries[kind];
    let lib = { items: [], canEdit: false };
    try {
      const result = await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/library/list", kind }));
      lib = { items: (result && result.items) || [], canEdit: !!(result && result.can_edit) };
    } catch (e) {
      // older backend: routines still have the read-only list
      if (kind === "routines") {
        try {
          const old = await this._hass.connection.sendMessagePromise({ type: "family_hub/routines/library" });
          lib = { items: ((old && old.items) || []).map((it, i) => Object.assign({ id: `old_${i}` }, it)), canEdit: false };
        } catch (e2) {
          // nothing to offer
        }
      }
    }
    this._libraries[kind] = lib;
    return lib;
  }
  _libraryPickerHtml(kind) {
    return `<div class="lib-row"><select class="lib-pick" data-kind="${kind}"><option value="">${this._esc(this._t("library.pick", "Pick from library… (optional)"))}</option></select><button type="button" class="lib-edit-btn" data-kind="${kind}" hidden title="${this._escAttr(this._t("library.edit", "Edit library"))}">&#9998;</button></div>`;
  }
  _libraryOptionLabel(kind, it) {
    const amount = kind === "rewards" ? it.cost_stars : it.star_value;
    return `${it.icon ? `${it.icon} ` : ""}${it.title}${amount ? ` (${amount}⭐)` : ""}`;
  }
  async _populateLibraryPicker(box, kind) {
    const lib = await this._loadLibrary(kind);
    const select = box.querySelector(`.lib-pick[data-kind="${kind}"]`);
    if (!select) return;
    const option = (it) => `<option value="${this._escAttr(it.id)}">${this._esc(this._libraryOptionLabel(kind, it))}</option>`;
    let body;
    if (kind === "routines" && typeof ROUTINE_CATEGORIES !== "undefined") {
      const byCat = {};
      lib.items.forEach((it) => (byCat[it.category] = byCat[it.category] || []).push(it));
      body = ROUTINE_CATEGORIES.filter((c) => byCat[c] && byCat[c].length)
        .map((c) => `<optgroup label="${this._escAttr(this._routineCategoryLabel ? this._routineCategoryLabel(c) : c)}">${byCat[c].map(option).join("")}</optgroup>`)
        .join("");
    } else {
      body = lib.items.map(option).join("");
    }
    select.innerHTML = `<option value="">${this._esc(this._t("library.pick", "Pick from library… (optional)"))}</option>${body}`;
    const editBtn = box.querySelector(`.lib-edit-btn[data-kind="${kind}"]`);
    if (editBtn) editBtn.hidden = !lib.canEdit;
  }
  _wireLibraryPicker(box, kind, onPick) {
    const select = box.querySelector(`.lib-pick[data-kind="${kind}"]`);
    if (!select) return;
    select.addEventListener("change", () => {
      const lib = (this._libraries && this._libraries[kind]) || { items: [] };
      const item = lib.items.find((it) => it.id === select.value);
      select.value = "";
      if (item) onPick(item);
    });
    const editBtn = box.querySelector(`.lib-edit-btn[data-kind="${kind}"]`);
    if (editBtn) editBtn.addEventListener("click", () => this._openLibraryEditor(kind, () => this._populateLibraryPicker(box, kind)));
    this._populateLibraryPicker(box, kind);
  }
  _libraryEditorRowHtml(kind, it) {
    const amount = kind === "rewards" ? it.cost_stars : it.star_value;
    const cats = kind === "routines" && typeof ROUTINE_CATEGORIES !== "undefined"
      ? `<select class="lib-ed-cat">${ROUTINE_CATEGORIES.map((c) => `<option value="${c}"${it.category === c ? " selected" : ""}>${this._esc(this._routineCategoryLabel ? this._routineCategoryLabel(c) : c)}</option>`).join("")}</select>`
      : "";
    return `<div class="lib-ed-row" data-id="${this._escAttr(it.id || "")}">
      <input type="text" class="lib-ed-icon" maxlength="4" value="${this._escAttr(it.icon || "")}" placeholder="&#11088;">
      <input type="text" class="lib-ed-title" maxlength="80" value="${this._escAttr(it.title || "")}" placeholder="${this._escAttr(this._t("library.item_name", "Name"))}">
      <div class="lib-ed-meta"><label class="lib-ed-amount-wrap" title="${this._escAttr(kind === "rewards" ? this._t("library.cost", "Cost in stars") : this._t("library.stars", "Stars"))}">&#11088;<input type="number" class="lib-ed-amount" min="0" inputmode="numeric" value="${amount || 0}"></label>${cats}</div>
      <button type="button" class="lib-ed-del" title="${this._escAttr(this._t("library.remove", "Remove"))}">&#10005;</button>
    </div>`;
  }
  async _openLibraryEditor(kind, onClose) {
    const lib = await this._loadLibrary(kind, true);
    const heading = kind === "rewards" ? this._t("library.rewards_title", "Rewards library") : kind === "chores" ? this._t("library.chores_title", "Chores library") : this._t("library.routines_title", "Routines library");
    const overlay = document.createElement("div");
    overlay.className = "modal-overlay library-editor-overlay open";
    overlay.style.zIndex = "1200";
    overlay.innerHTML = `<div class="modal-box library-editor-box">
      <button type="button" class="modal-close lib-ed-close" aria-label="${this._escAttr(this._t("common.close", "Close"))}">&#10005;</button>
      <h2>&#128218; ${this._esc(heading)}</h2>
      <div class="lib-ed-hint">${this._esc(this._t("library.hint", "Changes save as you go. Everyone picks from this list."))}</div>
      <button type="button" class="lib-ed-add">+ ${this._esc(this._t("library.add", "Add an item"))}</button>
      <div class="lib-ed-list">${lib.items.map((it) => this._libraryEditorRowHtml(kind, it)).join("")}</div>
      <div class="lib-ed-status"></div>
      <div class="modal-actions">
        <button type="button" class="cancel-btn lib-ed-reset">${this._esc(this._t("library.reset", "Add back removed built-in items"))}</button>
        <button type="button" class="save-btn lib-ed-done">${this._esc(this._t("common.done", "Done"))}</button>
      </div>
    </div>`;
    const status = overlay.querySelector(".lib-ed-status");
    const list = overlay.querySelector(".lib-ed-list");
    const send = async (msg) => {
      try {
        const result = await this._hass.connection.sendMessagePromise(this._kioskMsg(Object.assign({ kind }, msg)));
        this._libraries[kind] = { items: (result && result.items) || [], canEdit: true };
        status.textContent = this._t("library.saved", "Saved.");
        return result;
      } catch (e) {
        status.textContent = (e && e.message) || this._t("library.failed", "Couldn't save that.");
        return null;
      }
    };
    const saveRow = async (row) => {
      const item = {
        title: row.querySelector(".lib-ed-title").value.trim(),
        icon: row.querySelector(".lib-ed-icon").value.trim(),
      };
      if (!item.title) return;
      if (row.dataset.id) item.id = row.dataset.id;
      const amount = parseInt(row.querySelector(".lib-ed-amount").value, 10) || 0;
      if (kind === "rewards") item.cost_stars = amount;
      else item.star_value = amount;
      const cat = row.querySelector(".lib-ed-cat");
      if (cat) item.category = cat.value;
      const result = await send({ type: "family_hub/library/save_item", item });
      if (result && result.result && result.result.id) row.dataset.id = result.result.id;
    };
    list.addEventListener("change", (e) => {
      const row = e.target.closest(".lib-ed-row");
      if (row) saveRow(row);
    });
    list.addEventListener("click", async (e) => {
      const del = e.target.closest(".lib-ed-del");
      if (!del) return;
      const row = del.closest(".lib-ed-row");
      if (row.dataset.id) await send({ type: "family_hub/library/delete_item", item_id: row.dataset.id });
      row.remove();
    });
    overlay.querySelector(".lib-ed-add").addEventListener("click", () => {
      list.insertAdjacentHTML("afterbegin", this._libraryEditorRowHtml(kind, { id: "", title: "", icon: "", category: "morning" }));
      list.querySelector(".lib-ed-row .lib-ed-title").focus();
    });
    const resetBtn = overlay.querySelector(".lib-ed-reset");
    // Adds back built-in items that were removed; nothing added or changed is lost, so no confirm step
    resetBtn.addEventListener("click", async () => {
      const result = await send({ type: "family_hub/library/reset" });
      if (!result) return;
      list.innerHTML = this._libraries[kind].items.map((it) => this._libraryEditorRowHtml(kind, it)).join("");
      const n = (result.result && result.result.restored) || 0;
      status.textContent = n
        ? this._t("library.restored", "Added back %n% built-in item(s).", { n })
        : this._t("library.nothing_to_restore", "All the built-in items are already here.");
    });
    const close = () => {
      overlay.remove();
      if (onClose) onClose();
    };
    overlay.querySelector(".lib-ed-close").addEventListener("click", close);
    overlay.querySelector(".lib-ed-done").addEventListener("click", close);
    overlay.addEventListener("click", (e) => {
      if (e.target === overlay) close();
    });
    this._root.appendChild(overlay);
  }
  _defaultRoutineManagePersonId(members) {
    const myId = this._myUserId();
    if (myId && members.some((u) => u.id === myId)) return myId;
    return members.length ? members[0].id : null;
  }
  _routineManagePaneHtml() {
    // Only offer people the viewer is actually allowed to manage routines for (see _canManageRoutinesFor)
    const members = this._memberUsers().filter((u) => this._canManageRoutinesFor(u.id));
    const defaultPersonId = this._defaultRoutineManagePersonId(members);
    const personOptions = members
      .map((u) => `<option value="${u.id}" ${u.id === defaultPersonId ? "selected" : ""}>${this._esc(u.name)}</option>`)
      .join("");
    const categoryOptions = ROUTINE_CATEGORIES.map((c) => `<option value="${c}">${this._routineCategoryLabel(c)}</option>`).join("");
    const dayToggles = WEEKDAY_LABELS.map((label, i) => `<button type="button" class="rm-day-toggle" data-day="${i}">${this._weekdayLabel(i)}</button>`).join("");
    return `
      <div class="routine-manage">
        ${members.length ? "" : `<div class="rm-empty">${this._t("chores.rm_add_someone_first", "Add someone to Family Hub first (Settings &rarr; Users) before giving them routine items.")}</div>`}
        <div class="rm-filters">
          <label class="rm-filter-label">${this._t("chores.person", "Person")}<select class="rm-person">${personOptions}</select></label>
          <label class="rm-filter-label">${this._t("chores.time_of_day", "Time of day")}<select class="rm-category">${categoryOptions}</select></label>
        </div>
        <div class="rm-add-form">
          <!--
               Purely a faster way to fill in the title below (see
               _wireRoutineLibraryPicker) - the library itself is read-only
               static data (routine_library.py), nothing about a routine
               item's own schema changes because this exists. Options are
               populated lazily the first time the Routine tab is opened
               (see _wireModalTabs) since the library is its own extra
               fetch, same lazy-load pattern the Goal tab's reward-item
               picker already uses. -->
          ${this._libraryPickerHtml("routines")}
          <input type="text" class="rm-add-title" placeholder="${this._t("chores.rm_item_title_placeholder", "Item title (e.g. Brush teeth)")}">
          <input type="time" class="rm-add-time" title="${this._t("chores.rm_due_time_title", "Due time (optional)")}">
          <div class="rm-days" data-role="add">${dayToggles}</div>
          <div class="rm-hint">${this._t("chores.rm_days_hint", "Tap the days this applies to - leave them all off for every day.")}</div>
          <input type="number" class="rm-add-stars" min="0" placeholder="${this._t("chores.rm_stars_placeholder", "Stars for completing this (optional)")}">
          ${this._approvalToggleHtml("rm-add-no-approval", false, false, "")}
          <!-- Same single "sensor turns X -> item marked done"
               matcher shape as a chore's own auto_complete_trigger fieldset
               (see the create-chore modal's Automate accordion) - a routine
               item has no create/reopen lifecycle to mirror auto_create_
               trigger, so this is the one fieldset, not two.
               -
               was a plain always-visible fieldset; now wrapped in the same
               generic .accordion-toggle/.accordion-body pattern the create-
               chore modal's own Automate section already uses (see
               _wireAccordions's own comment) rather than a bespoke one.
               This one's part of the modal's own static box HTML (built
               once when the modal opens), so the existing _wireAccordions
               (box) call a few lines below already wires it - no separate
               wiring call needed here, unlike the per-item edit-form copy
               just below in _routineManageItemHtml, which is rebuilt on
               every add/edit/delete/reorder and needs its own re-wire. -->
          <button type="button" class="accordion-toggle" data-target="routine-add-automate-body">
            <span class="theme-section-label">${this._t("chores.automate", "Automate")}</span>
            <span class="accordion-chevron">&#9660;</span>
          </button>
          <div class="accordion-body" id="routine-add-automate-body">
            <fieldset class="rm-automate-fieldset">
              <legend>${this._t("chores.rm_automate_legend", "Auto-complete trigger (optional, e.g. \"Dishwasher opened\")")}</legend>
              <label>${this._t("chores.entity_id_label", "Entity ID")}<input type="text" class="rm-add-automate-entity" placeholder="binary_sensor.dishwasher_door"></label>
              <label>${this._t("chores.from_state_label", "From state (optional)")}<input type="text" class="rm-add-automate-from" placeholder="closed"></label>
              <label>${this._t("chores.to_state_label", "To state")}<input type="text" class="rm-add-automate-to" placeholder="open"></label>
            </fieldset>
          </div>
          <button type="button" class="rm-add-btn">${this._t("chores.create", "Create")}</button>
        </div>
        <div class="rm-error"></div>
        <div class="rm-list"></div>
      </div>
    `;
  }
  _routineManageItemHtml(item) {
    if (this._routineManageEditingId === item.id) {
      const dayToggles = WEEKDAY_LABELS.map(
        (label, i) => `<button type="button" class="rm-day-toggle ${item.days_of_week && item.days_of_week.includes(i) ? "active" : ""}" data-day="${i}">${this._weekdayLabel(i)}</button>`
      ).join("");
      const automate = item.auto_complete_trigger || {};
      return `
        <div class="rm-item-row" data-id="${item.id}">
          <div class="rm-item-edit-form">
            <input type="text" class="rm-edit-title" value="${this._escAttr(item.title)}">
            <input type="time" class="rm-edit-time" value="${item.due_time || ""}">
            <div class="rm-days" data-role="edit">${dayToggles}</div>
            <input type="number" class="rm-edit-stars" min="0" placeholder="${this._t("chores.rm_stars_placeholder", "Stars for completing this (optional)")}" value="${item.star_value || ""}">
            ${this._approvalToggleHtml("rm-edit-no-approval", !!item.no_approval_required, false, "")}
            <!-- same accordion treatment as the add-form's own
                 copy just above (see its own comment) - this one's re-
                 rendered fresh every time _renderRoutineManagePane rebuilds
                 .rm-list though, so it needs its own _wireAccordions call
                 scoped to .rm-list rather than relying on the one-time box-
                 level wiring _openCreateModal already did (see
                 _renderRoutineManagePane's own comment on this). Target id
                 includes the item's own id since, in principle, more than
                 one row's accordion-body could exist in the DOM at once. -->
            <button type="button" class="accordion-toggle" data-target="routine-edit-automate-body-${item.id}">
              <span class="theme-section-label">${this._t("chores.automate", "Automate")}</span>
              <span class="accordion-chevron">&#9660;</span>
            </button>
            <div class="accordion-body" id="routine-edit-automate-body-${item.id}">
              <fieldset class="rm-automate-fieldset">
                <legend>${this._t("chores.rm_automate_legend", "Auto-complete trigger (optional, e.g. \"Dishwasher opened\")")}</legend>
                <label>${this._t("chores.entity_id_label", "Entity ID")}<input type="text" class="rm-edit-automate-entity" value="${this._escAttr(automate.entity_id || "")}" placeholder="binary_sensor.dishwasher_door"></label>
                <label>${this._t("chores.from_state_label", "From state (optional)")}<input type="text" class="rm-edit-automate-from" value="${this._escAttr(automate.from_state || "")}" placeholder="closed"></label>
                <label>${this._t("chores.to_state_label", "To state")}<input type="text" class="rm-edit-automate-to" value="${this._escAttr(automate.to_state || "")}" placeholder="open"></label>
              </fieldset>
            </div>
            <div class="rm-item-edit-actions">
              <button type="button" class="rm-item-save-btn" data-id="${item.id}">${this._t("common.save", "Save")}</button>
              <button type="button" class="rm-item-cancel-btn" data-id="${item.id}">${this._t("common.cancel", "Cancel")}</button>
            </div>
          </div>
        </div>
      `;
    }
    const dueBadge = item.due_time ? `<span>${this._esc(this._formatDueTime(item.due_time))}</span>` : "";
    const daysBadge = `<span>${item.days_of_week && item.days_of_week.length ? item.days_of_week.map((d) => this._weekdayLabel(d)).join(" ") : this._t("chores.every_day", "Every day")}</span>`;
    const starsBadge = item.star_value ? `<span>&#11088; ${item.star_value}${item.no_approval_required ? "" : ` (${this._t("chores.needs_approval", "needs approval")})`}</span>` : "";
    const automateBadge = item.auto_complete_trigger ? `<span title="${this._t("chores.auto_completes_from_x", `Auto-completes from ${this._esc(item.auto_complete_trigger.entity_id || "")}`, { x: this._esc(item.auto_complete_trigger.entity_id || "") })}">&#9881;&#65039; ${this._t("chores.auto", "Auto")}</span>` : "";
    // draggable, same gate as the Edit/Remove buttons right below (reordering is exactly as privileged an edit as those
    const canManage = this._canManageRoutinesFor(item.user_id);
    const dragHandle = canManage ? `<span class="rm-item-drag-handle" title="${this._t("chores.drag_to_reorder", "Drag to reorder")}">&#8942;&#8942;</span>` : "";
    const rowActions = canManage
      ? `
        <button type="button" class="rm-item-edit-btn" data-id="${item.id}" title="${this._t("common.edit", "Edit")}">&#9998;</button>
        <button type="button" class="rm-item-delete-btn" data-id="${item.id}" title="${this._t("chores.remove", "Remove")}">&times;</button>
      `
      : "";
    return `
      <div class="rm-item-row" data-id="${item.id}" draggable="${canManage ? "true" : "false"}">
        ${dragHandle}
        <div class="rm-item-body">
          <div class="rm-item-title">${this._esc(item.title)}</div>
          <div class="rm-item-meta">${dueBadge}${daysBadge}${starsBadge}${automateBadge}</div>
        </div>
        <div class="rm-item-actions">${rowActions}</div>
      </div>
    `;
  }
  _renderRoutineManagePane(box) {
    const personSel = box.querySelector(".rm-person");
    const categorySel = box.querySelector(".rm-category");
    if (!personSel || !categorySel || !personSel.value) return;
    const items = this._routineItemsForManage(personSel.value, categorySel.value);
    box.querySelector(".rm-list").innerHTML = items.length
      ? items.map((it) => this._routineManageItemHtml(it)).join("")
      : `<div class="rm-empty">${this._t("chores.rm_no_items_yet", "No items yet - add one above.")}</div>`;
    // .rm-list is rebuilt via innerHTML above (every add/edit/delete/ reorder/filter change goes through this one method)
    this._wireRoutineDragAndDrop(box);
    // same reasoning - an item's own edit-form Automate accordion
    const list = box.querySelector(".rm-list");
    if (list) this._wireAccordions(list);
  }
  // native HTML5 drag-and-drop within .rm-list, same idiom as the board's own card-to-column dragging
  _wireRoutineDragAndDrop(box) {
    const list = box.querySelector(".rm-list");
    if (!list) return;
    let draggingId = null;
    list.querySelectorAll('.rm-item-row[draggable="true"]').forEach((row) => {
      row.addEventListener("dragstart", (e) => {
        draggingId = row.dataset.id;
        row.classList.add("rm-dragging");
        e.dataTransfer.effectAllowed = "move";
      });
      row.addEventListener("dragend", () => {
        draggingId = null;
        list.querySelectorAll(".rm-item-row").forEach((r) => r.classList.remove("rm-dragging", "rm-drag-over"));
      });
      row.addEventListener("dragover", (e) => {
        if (!draggingId || row.dataset.id === draggingId) return;
        e.preventDefault();
        row.classList.add("rm-drag-over");
      });
      row.addEventListener("dragleave", () => row.classList.remove("rm-drag-over"));
      row.addEventListener("drop", (e) => {
        e.preventDefault();
        row.classList.remove("rm-drag-over");
        if (!draggingId || row.dataset.id === draggingId) return;
        // Which side of the target row the cursor dropped on decides before-vs-after
        const rect = row.getBoundingClientRect();
        const insertBefore = e.clientY - rect.top < rect.height / 2;
        const droppedId = draggingId;
        draggingId = null;
        this._reorderRoutineManageItems(box, droppedId, row.dataset.id, insertBefore);
      });
    });
  }
  // Computes the section's full new order (dragged item removed
  async _reorderRoutineManageItems(box, draggedId, targetId, insertBefore) {
    const personSel = box.querySelector(".rm-person");
    const categorySel = box.querySelector(".rm-category");
    if (!personSel || !categorySel) return;
    const items = this._routineItemsForManage(personSel.value, categorySel.value);
    const ids = items.map((it) => it.id).filter((id) => id !== draggedId);
    const targetIdx = ids.indexOf(targetId);
    if (targetIdx === -1) return;
    ids.splice(insertBefore ? targetIdx : targetIdx + 1, 0, draggedId);
    try {
      await this._hass.connection.sendMessagePromise({
        type: "family_hub/routines/reorder",
        user_id: personSel.value,
        category: categorySel.value,
        item_ids: ids,
      });
    } catch (e) {
      // no-op - a failed reorder just leaves the old order in place; the refetch just below re-renders from whatever the backend actually has
    }
    await this._fetchRoutines();
    const box2 = this._root.querySelector(".create-modal .modal-box");
    if (box2) this._renderRoutineManagePane(box2);
  }
  // Reads the currently-active (.active) day toggles out of one .rm-days container
  _readRoutineDaysFromContainer(container) {
    return Array.from(container.querySelectorAll(".rm-day-toggle.active")).map((b) => parseInt(b.dataset.day, 10));
  }
  _wireRoutineManagePane(box) {
    const personSel = box.querySelector(".rm-person");
    const categorySel = box.querySelector(".rm-category");
    if (!personSel || !categorySel) return;
    const refresh = () => {
      this._routineManageEditingId = null;
      const errEl = box.querySelector(".rm-error");
      if (errEl) {
        errEl.textContent = "";
        errEl.classList.remove("rm-success");
      }
      this._renderRoutineManagePane(box);
    };
    personSel.addEventListener("change", refresh);
    categorySel.addEventListener("change", refresh);
    // Routine Library picker - selecting an entry just fills the title box below (nothing about a routine item's schema changes
    this._wireLibraryPicker(box, "routines", (it) => {
      const titleInput = box.querySelector(".rm-add-title");
      if (titleInput) titleInput.value = it.title;
      const starsInput = box.querySelector(".rm-add-stars");
      if (starsInput && it.star_value) starsInput.value = it.star_value;
    });
    this._renderRoutineManagePane(box);
    // One delegated listener on the whole pane, since .rm-list is rebuilt via innerHTML on every add/edit/delete/cancel
    box.querySelector(".routine-manage").addEventListener("click", (e) => {
      const dayToggle = e.target.closest(".rm-day-toggle");
      if (dayToggle) {
        dayToggle.classList.toggle("active");
        return;
      }
      // the Routine Library's own copy of the approval toggle (rm-add-no-approval/rm-edit-no-approval)
      const approvalBtn = e.target.closest(".approval-toggle-btn");
      if (approvalBtn) {
        if (approvalBtn.disabled) return;
        const field = approvalBtn.closest(".approval-toggle-field");
        const checkbox = field ? field.querySelector('input[type="checkbox"]') : null;
        const group = approvalBtn.closest(".approval-toggle-btn-group");
        if (group) group.querySelectorAll(".approval-toggle-btn").forEach((b) => b.classList.remove("active"));
        approvalBtn.classList.add("active");
        if (checkbox) checkbox.checked = approvalBtn.dataset.value === "not_required";
        return;
      }
      const addBtn = e.target.closest(".rm-add-btn");
      if (addBtn) return this._addRoutineManageItem(box);
      const editBtn = e.target.closest(".rm-item-edit-btn");
      if (editBtn) {
        this._routineManageEditingId = editBtn.dataset.id;
        this._renderRoutineManagePane(box);
        return;
      }
      const cancelBtn = e.target.closest(".rm-item-cancel-btn");
      if (cancelBtn) {
        this._routineManageEditingId = null;
        this._renderRoutineManagePane(box);
        return;
      }
      const saveBtn = e.target.closest(".rm-item-save-btn");
      if (saveBtn) return this._saveRoutineManageItem(box, saveBtn.dataset.id);
      const deleteBtn = e.target.closest(".rm-item-delete-btn");
      if (deleteBtn) return this._deleteRoutineManageItem(box, deleteBtn.dataset.id);
    });
  }
  async _addRoutineManageItem(box) {
    const errEl = box.querySelector(".rm-error");
    errEl.textContent = "";
    errEl.classList.remove("rm-success");
    const personSel = box.querySelector(".rm-person");
    const categorySel = box.querySelector(".rm-category");
    const personId = personSel.value;
    const category = categorySel.value;
    const titleInput = box.querySelector(".rm-add-title");
    const title = titleInput.value.trim();
    if (!personId) {
      errEl.textContent = __fhT("text.add_someone_to_family_hub_first", "Add someone to Family Hub first.");
      return;
    }
    if (!title) {
      errEl.textContent = __fhT("text.a_routine_item_needs_a_title", "A routine item needs a title.");
      return;
    }
    const dueTime = box.querySelector(".rm-add-time").value || null;
    const daysOfWeek = this._readRoutineDaysFromContainer(box.querySelector('.rm-days[data-role="add"]'));
    const starValue = parseInt(box.querySelector(".rm-add-stars").value, 10) || 0;
    const noApprovalRequired = box.querySelector(".rm-add-no-approval").checked;
    const automateEntity = box.querySelector(".rm-add-automate-entity").value.trim();
    const autoCompleteTrigger = automateEntity
      ? {
          entity_id: automateEntity,
          from_state: box.querySelector(".rm-add-automate-from").value.trim() || null,
          to_state: box.querySelector(".rm-add-automate-to").value.trim() || null,
        }
      : null;
    try {
      await this._hass.connection.sendMessagePromise({
        type: "family_hub/routines/create",
        user_id: personId,
        category,
        title,
        due_time: dueTime,
        days_of_week: daysOfWeek,
        star_value: starValue,
        no_approval_required: noApprovalRequired,
        auto_complete_trigger: autoCompleteTrigger,
      });
    } catch (e) {
      errEl.textContent = (e && e.message) || this._t("chores.rm_couldnt_add", "Couldn't add this item.");
      return;
    }
    await this._fetchRoutines();
    const box2 = this._root.querySelector(".create-modal .modal-box");
    if (!box2) return;
    box2.querySelector(".rm-add-title").value = "";
    box2.querySelector(".rm-add-time").value = "";
    box2.querySelector(".rm-add-stars").value = "";
    box2.querySelector(".rm-add-no-approval").checked = false;
    box2.querySelector(".rm-add-automate-entity").value = "";
    box2.querySelector(".rm-add-automate-from").value = "";
    box2.querySelector(".rm-add-automate-to").value = "";
    box2.querySelectorAll('.rm-days[data-role="add"] .rm-day-toggle').forEach((b) => b.classList.remove("active"));
    this._renderRoutineManagePane(box2);
    // x fix: say out loud who/what it was actually added to, since the person/category selects above are easy to leave on their default and not
    const addedPerson = this._memberUsers().find((u) => u.id === personId);
    const addedErrEl = box2.querySelector(".rm-error");
    if (addedErrEl) {
      const personName = addedPerson ? addedPerson.name : this._t("chores.that_person", "that person");
      const categoryLabel = this._routineCategoryLabel(category);
      addedErrEl.textContent = this._t(
        "chores.rm_added_confirmation",
        `Added "${title}" for ${personName} • ${categoryLabel}.`,
        { title, person: personName, category: categoryLabel }
      );
      addedErrEl.classList.add("rm-success");
    }
  }
  async _saveRoutineManageItem(box, itemId) {
    const row = box.querySelector(`.rm-item-row[data-id="${itemId}"]`);
    if (!row) return;
    const errEl = box.querySelector(".rm-error");
    errEl.textContent = "";
    const title = row.querySelector(".rm-edit-title").value.trim();
    if (!title) {
      errEl.textContent = __fhT("text.a_routine_item_needs_a_title", "A routine item needs a title.");
      return;
    }
    const dueTime = row.querySelector(".rm-edit-time").value || null;
    const daysOfWeek = this._readRoutineDaysFromContainer(row.querySelector('.rm-days[data-role="edit"]'));
    const starValue = parseInt(row.querySelector(".rm-edit-stars").value, 10) || 0;
    const noApprovalRequired = row.querySelector(".rm-edit-no-approval").checked;
    const automateEntity = row.querySelector(".rm-edit-automate-entity").value.trim();
    const autoCompleteTrigger = automateEntity
      ? {
          entity_id: automateEntity,
          from_state: row.querySelector(".rm-edit-automate-from").value.trim() || null,
          to_state: row.querySelector(".rm-edit-automate-to").value.trim() || null,
        }
      : null;
    try {
      await this._hass.connection.sendMessagePromise({
        type: "family_hub/routines/update",
        item_id: itemId,
        title,
        due_time: dueTime,
        days_of_week: daysOfWeek,
        star_value: starValue,
        no_approval_required: noApprovalRequired,
        auto_complete_trigger: autoCompleteTrigger,
      });
    } catch (e) {
      errEl.textContent = (e && e.message) || __fhT("text.couldn_t_save_this_item", "Couldn't save this item.");
      return;
    }
    this._routineManageEditingId = null;
    await this._fetchRoutines();
    const box2 = this._root.querySelector(".create-modal .modal-box");
    if (box2) this._renderRoutineManagePane(box2);
  }
  async _deleteRoutineManageItem(box, itemId) {
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/routines/delete", item_id: itemId });
    } catch (e) {
      // no-op - a failed delete just leaves the item in place, next poll/render corrects it
    }
    if (this._routineManageEditingId === itemId) this._routineManageEditingId = null;
    await this._fetchRoutines();
    const box2 = this._root.querySelector(".create-modal .modal-box");
    if (box2) this._renderRoutineManagePane(box2);
  }

  // -- Goal reward fields (mirrors family-hub-goals-card.js's own _rewardFieldsHtml/_wireRewardFields/_applyRewardFieldsToPayload exactly
  _goalRewardFieldsHtml(goal) {
    const g = goal || {};
    const rewardType = g.reward_type || "stars";
    const catalogOptions = this._catalog
      .map((it) => `<option value="${it.id}" ${g.reward_item_id === it.id ? "selected" : ""}>${this._esc(it.title)} (${it.cost_stars}&#11088;)</option>`)
      .join("");
    return `
      <label>${__fhT("text.reward", "Reward", null, "h")}
        <select class="g-reward-type">
          <option data-fh-t="text.stars" value="stars" ${rewardType === "stars" ? "selected" : ""}>${__fhT("text.stars", "Stars", null, "h")}</option>
          <option data-fh-t="text.a_specific_reward_from_the_catalog" value="catalog_item" ${rewardType === "catalog_item" ? "selected" : ""}>${__fhT("text.a_specific_reward_from_the_catalog", "A specific reward from the catalog", null, "h")}</option>
        </select>
      </label>
      <label class="g-star-value-field">${__fhT("text.how_many_stars", "How many stars", null, "h")}<input type="number" class="g-star-value" min="1" value="${g.star_value || 1}"></label>
      <label class="g-reward-item-field">${__fhT("text.which_reward", "Which reward", null, "h")}<select class="g-reward-item">${catalogOptions}</select></label>
    `;
  }
  _wireGoalRewardFields(box) {
    const typeSelect = box.querySelector(".g-reward-type");
    const starField = box.querySelector(".g-star-value-field");
    const itemField = box.querySelector(".g-reward-item-field");
    if (!typeSelect) return;
    const sync = () => {
      const isStars = typeSelect.value === "stars";
      starField.style.display = isStars ? "" : "none";
      itemField.style.display = isStars ? "none" : "";
    };
    typeSelect.addEventListener("change", sync);
    sync();
  }
  _applyGoalRewardFieldsToPayload(box, payload) {
    const rewardType = box.querySelector(".g-reward-type").value;
    payload.reward_type = rewardType;
    if (rewardType === "stars") {
      payload.star_value = parseInt(box.querySelector(".g-star-value").value, 10) || 0;
      payload.reward_item_id = null;
    } else {
      payload.reward_item_id = box.querySelector(".g-reward-item").value || null;
      payload.star_value = 0;
    }
  }
  async _submitCreateGoal(overlay, box) {
    const errEl = box.querySelector(".form-error");
    errEl.textContent = "";
    const title = box.querySelector(".g-title").value.trim();
    if (!title) {
      errEl.textContent = __fhT("text.a_goal_needs_a_title", "A goal needs a title.");
      return;
    }
    const assignedTo = box.querySelector(".g-assigned").value;
    if (!assignedTo) {
      errEl.textContent = __fhT("text.a_goal_needs_someone_it_belongs_to", "A goal needs someone it belongs to.");
      return;
    }
    const payload = {
      type: "family_hub/goals/create",
      title,
      assigned_to: assignedTo,
      target_count: parseInt(box.querySelector(".g-target").value, 10) || 1,
      notes: box.querySelector(".g-notes").value.trim(),
    };
    const dueVal = box.querySelector(".g-due").value;
    if (dueVal) payload.due_date = new Date(dueVal).toISOString();
    this._applyGoalRewardFieldsToPayload(box, payload);
    try {
      await this._hass.connection.sendMessagePromise(payload);
    } catch (e) {
      errEl.textContent = (e && e.message) || __fhT("text.couldn_t_save_this_goal", "Couldn't save this goal.");
      return;
    }
    overlay.classList.remove("open");
    await this._fetchGoals();
  }

  async _submitCreate(overlay, box) {
    const errEl = box.querySelector(".form-error");
    errEl.textContent = "";
    const title = box.querySelector(".f-title").value.trim();
    if (!title) {
      errEl.textContent = __fhT("text.a_chore_needs_a_title", "A chore needs a title.");
      return;
    }
    const mode = box.querySelector(".f-mode").value;
    const payload = {
      type: "family_hub/chores/create",
      title,
      assignment_mode: mode,
      star_value: parseInt(box.querySelector(".f-stars").value, 10) || 0,
      overdue_penalty: parseInt(box.querySelector(".f-penalty").value, 10) || 0,
      notes: box.querySelector(".f-notes").value.trim(),
      dependencies: Array.from(box.querySelector(".f-deps").selectedOptions).map((o) => o.value),
      no_approval_required: box.querySelector(".f-no-approval").checked,
      // "who hears this alarm" 3-way tier - see const.py's
      // CHORE_KEY_ALARM_AUDIENCE and _alarmAudienceToggleHtml's own comment.
      alarm_audience: box.querySelector(".f-alarm-audience").value,
      // Blank -> null (an ordinary chore) - see chore_engine._normalize_
      // quantity_total, which treats null/blank/anything under 1 the same.
      quantity_total: parseInt(box.querySelector(".f-quantity").value, 10) || null,
      // same null-on-blank shape as quantity_total just above - the backend normalizes/clamps
      timer_minutes: parseInt(box.querySelector(".f-timer-minutes").value, 10) || null,
      estimate_minutes: parseInt(box.querySelector(".f-estimate").value, 10) || 0,
      in_bin: !!(box.querySelector(".f-in-bin") && box.querySelector(".f-in-bin").checked) && mode === "direct",
      // "Ability to Mark Chores Important" - sorts to the top of the
      // board and shows a red ! badge (see _sortChoresForColumn/_choreCardHtml).
      important: box.querySelector(".f-important").checked,
      show_on_calendar: !!(box.querySelector(".f-show-on-calendar") && box.querySelector(".f-show-on-calendar").checked),
    };
    if (!this._applyRecurFieldsToPayload(box, payload)) return;
    this._screenLockFromForm(box, payload);
    if (mode === "direct") {
      const multiAssignOn = box.querySelector(".f-multi-assign").checked;
      if (multiAssignOn) {
        // Sent as a list; ws_create_chore fans this out into one independent chore per checked person (see chores_websocket_api.ws_create_chore)
        payload.assigned_to_list = Array.from(box.querySelectorAll(".f-assigned-multi:checked")).map((cb) => cb.value);
      } else {
        payload.assigned_to = box.querySelector(".f-assigned").value;
      }
    }
    if (mode === "auto_rotation") {
      payload.rotation_group = Array.from(box.querySelector(".f-rotation").selectedOptions).map((o) => o.value);
      this._applyRotationTurnsToPayload(box, payload, false);
    }
    const awaySel = box.querySelector(".f-away-mode");
    if (awaySel && (mode === "direct" || mode === "auto_rotation")) payload.away_mode = awaySel.value;

    // Same "omit entirely when there's nothing to say" rule due_date just above already follows on Create
    const remindMinutes = Array.from(box.querySelectorAll(".f-remind-check:checked")).map((cb) => parseInt(cb.value, 10));
    if (remindMinutes.length) payload.reminder_minutes = remindMinutes;
    const createEntity = box.querySelector(".f-create-entity").value.trim();
    if (createEntity) {
      payload.auto_create_trigger = {
        entity_id: createEntity,
        from_state: box.querySelector(".f-create-from").value.trim() || null,
        to_state: box.querySelector(".f-create-to").value.trim() || null,
      };
    }
    const completeEntity = box.querySelector(".f-complete-entity").value.trim();
    if (completeEntity) {
      payload.auto_complete_trigger = {
        entity_id: completeEntity,
        from_state: box.querySelector(".f-complete-from").value.trim() || null,
        to_state: box.querySelector(".f-complete-to").value.trim() || null,
      };
    }
    if (payload.assigned_to_list && payload.assigned_to_list.length === 0) {
      errEl.textContent = __fhT("text.check_at_least_one_person_to_assign_to", "Check at least one person to assign to multiple people.");
      return;
    }
    try {
      const result = await this._hass.connection.sendMessagePromise(payload);
      // Multi-assign fan-out replies with {chores: [...]} (one per person); a normal create still replies with {chore: {...}}
      if (!result || (!result.chore && !(result.chores && result.chores.length))) throw new Error("no chore returned");
      overlay.classList.remove("open");
      await this._fetchChores();
    } catch (e) {
      errEl.textContent = (e && e.message) || __fhT("text.couldn_t_create_that_chore_check_the", "Couldn't create that chore - check the fields above.");
    }
  }

  // -- Edit Chore modal --- Same field set as the Create modal minus what's permanently fixed once a chore exists
  _openEditModal(choreId) {
    const chore = this._chores.find((c) => c.id === choreId) || (this._binChores || []).find((c) => c.id === choreId);
    if (!chore || !this._canEditChoreRecord(chore)) return;
    const overlay = this._root.querySelector(".edit-modal");
    const box = overlay.querySelector(".modal-box");
    const rotationGroup = chore.rotation_group || [];
    const dependencies = chore.dependencies || [];
    const userOptions = this._memberUsers()
      .map((u) => `<option value="${u.id}" ${rotationGroup.includes(u.id) ? "selected" : ""}>${this._esc(u.name)}</option>`)
      .join("");
    const depOptions = this._chores
      .filter((c) => (c.status !== "approved" || dependencies.includes(c.id)) && c.id !== choreId)
      .map((c) => `<option value="${c.id}" ${dependencies.includes(c.id) ? "selected" : ""}>${this._esc(c.title)}</option>`)
      .join("") + dependencies.filter((id) => !this._chores.some((c) => c.id === id))
        .map((id) => `<option value="${this._escAttr(id)}" selected>${this._esc(id)}</option>`).join("");
    const createTrigger = chore.auto_create_trigger || {};
    const completeTrigger = chore.auto_complete_trigger || {};
    // Rotation only means anything for an auto_rotation chore - since assignment_mode itself can't be changed from this modal
    const rotationFieldHtml = chore.assignment_mode === "auto_rotation"
      ? `<div class="f-rotation-field"><label>${__fhT("text.rotation_group_in_order", "Rotation group (in order)", null, "h")}<select class="f-rotation" multiple>${userOptions}</select></label>${this._rotationTurnsHtml(chore)}</div>`
      : "";
    box.innerHTML = `
      <button data-fh-aria="text.close" type="button" class="modal-close edit-modal-close" aria-label="${__fhT("text.close", "Close", null, "h")}">&#10005;</button>
      <h2 data-fh-t="text.edit_chore">${__fhT("text.edit_chore", "Edit chore", null, "h")}</h2>
      <div class="field"><label data-fh-t="text.title">${__fhT("text.title", "Title", null, "h")}</label><input type="text" class="f-title" value="${this._escAttr(chore.title)}"></div>
      ${["approved", "expired"].includes(chore.status) && chore.assignment_mode === "direct" && this._canAssign()
        ? `<div class="field"><label>${__fhT("text.assigned_to", "Assigned to", null, "h")}<select class="f-assigned">${!this._memberUsers().some((u) => u.id === chore.assigned_to) ? `<option value="${this._escAttr(chore.assigned_to)}" selected>${this._esc(this._userName(chore.assigned_to))}</option>` : ""}${this._memberUsers().map((u) => `<option value="${u.id}" ${u.id === chore.assigned_to ? "selected" : ""}>${this._esc(u.name)}</option>`).join("")}</select></label></div>` : ""}
      ${rotationFieldHtml}
      ${chore.assignment_mode === "direct" || chore.assignment_mode === "auto_rotation" ? this._awayFieldHtml(chore.assignment_mode, chore.away_mode) : ""}
      <div class="field"><label data-fh-t="text.star_value">${__fhT("text.star_value", "Star value", null, "h")}</label><input type="number" class="f-stars" min="0" value="${chore.star_value || 0}"></div>
      ${this._dailyFieldsHtml(chore)}
      ${this._schedulingFieldsHtml(chore)}
      ${this._screenLockFieldHtml(chore)}
      ${this._remindFieldsHtml(chore)}
      <div class="field"><label data-fh-t="text.overdue_penalty_stars">${__fhT("text.overdue_penalty_stars", "Overdue penalty (stars)", null, "h")}</label><input type="number" class="f-penalty" min="0" value="${chore.overdue_penalty || 0}"></div>
      <!-- Advanced settings and entity triggers retain their own accordions. -->

      <button type="button" class="accordion-toggle" data-target="chore-edit-advanced-body">
        <span class="theme-section-label">Advanced Settings</span>
        <span class="accordion-chevron">&#9660;</span>
      </button>
      <div class="accordion-body" id="chore-edit-advanced-body">
        <!-- Editable after creation
             too, unlike assignment_mode/assigned_to just above (see this
             modal's own header comment). -->
        <div class="remind-check-row">
          <label class="remind-check-opt"><input type="checkbox" class="f-important" ${chore.important ? "checked" : ""} /> <span class="chore-important-badge">&#10071;</span> ${__fhT("text.mark_as_important_always_sorts_to_the", "Mark as important (always sorts to the top)", null, "h")}</label>
          <label class="remind-check-opt"><input type="checkbox" class="f-show-on-calendar" ${chore.show_on_calendar ? "checked" : ""} /> ${__fhT("text.show_on_the_calendar_on_its_due_date", "📅 Show on the calendar on its due date", null, "h")}</label>
        </div>
        ${this._approvalToggleHtml("f-no-approval", !!chore.no_approval_required, !(this._canStarOverride() || chore.no_approval_required), "Only an admin (or someone granted star-override permission) can mark a chore as not requiring approval.")}
        ${this._alarmAudienceToggleHtml("f-alarm-audience", chore.alarm_audience)}
        <div class="field" title="Optional - e.g. 3 for &quot;3 loads of laundry&quot;. Tapping Done counts down one unit at a time; only the last one triggers approval/stars. Changing this resets the current count."><label data-fh-t="text.quantity_optional_e_g_3_loads_of_laundry">${__fhT("text.quantity_optional_e_g_3_loads_of_laundry", "Quantity (optional - e.g. 3 loads of laundry)", null, "h")}</label><input data-fh-placeholder="text.leave_blank_for_a_normal_chore" type="number" class="f-quantity" min="1" placeholder="${__fhT("text.leave_blank_for_a_normal_chore", "Leave blank for a normal chore", null, "h")}" value="${chore.quantity_total || ""}"></div>
        <div class="field" title="Optional - e.g. 30 for &quot;clean for 30 minutes&quot;. Adds a Start button to the chore; when the countdown runs out the chore completes itself exactly as if Done had been tapped, so it still respects whatever approval rules already apply."><label data-fh-t="text.timer_optional_minutes">${__fhT("text.timer_optional_minutes", "Timer (optional - minutes)", null, "h")}</label><input data-fh-placeholder="text.leave_blank_for_no_timer" type="number" class="f-timer-minutes" min="1" max="1440" placeholder="${__fhT("text.leave_blank_for_no_timer", "Leave blank for no timer", null, "h")}" value="${chore.timer_minutes || ""}"></div>
        <div class="field"><label data-fh-t="text.notes">${__fhT("text.notes", "Notes", null, "h")}</label><textarea data-fh-placeholder="text.any_details_worth_knowing_which_bin" class="f-notes" rows="3" placeholder="${__fhT("text.any_details_worth_knowing_which_bin", "Any details worth knowing - which bin, where to leave it, etc.", null, "h")}">${this._esc(chore.notes || "")}</textarea></div>
        <div class="field"><label data-fh-t="text.depends_on">${__fhT("text.depends_on", "Depends on", null, "h")}</label><select class="f-deps" multiple>${depOptions}</select></div>
      </div>
      <button type="button" class="accordion-toggle" data-target="chore-edit-automate-body">
        <span data-fh-t="text.automate" class="theme-section-label">${__fhT("text.automate", "Automate", null, "h")}</span>
        <span class="accordion-chevron">&#9660;</span>
      </button>
      <div class="accordion-body" id="chore-edit-automate-body">
        <fieldset>
          <legend data-fh-t="text.auto_create_trigger_e_g_dryer_finished">${__fhT("text.auto_create_trigger_e_g_dryer_finished", "Auto-create trigger (e.g. \"Dryer finished\")", null, "h")}</legend>
          <label>${__fhT("text.entity_id", "Entity ID", null, "h")}<input type="text" class="f-create-entity" value="${this._escAttr(createTrigger.entity_id || "")}" placeholder="binary_sensor.dryer_done"></label>
          <label>${__fhT("text.from_state_optional", "From state (optional)", null, "h")}<input type="text" class="f-create-from" value="${this._escAttr(createTrigger.from_state || "")}" placeholder="running"></label>
          <label>${__fhT("text.to_state", "To state", null, "h")}<input type="text" class="f-create-to" value="${this._escAttr(createTrigger.to_state || "")}" placeholder="off"></label>
        </fieldset>
        <fieldset>
          <legend data-fh-t="text.auto_complete_trigger_e_g_dishwasher">${__fhT("text.auto_complete_trigger_e_g_dishwasher", "Auto-complete trigger (e.g. \"Dishwasher opened\")", null, "h")}</legend>
          <label>${__fhT("text.entity_id", "Entity ID", null, "h")}<input type="text" class="f-complete-entity" value="${this._escAttr(completeTrigger.entity_id || "")}" placeholder="binary_sensor.dishwasher_door"></label>
          <label>${__fhT("text.from_state_optional", "From state (optional)", null, "h")}<input type="text" class="f-complete-from" value="${this._escAttr(completeTrigger.from_state || "")}" placeholder="closed"></label>
          <label>${__fhT("text.to_state", "To state", null, "h")}<input type="text" class="f-complete-to" value="${this._escAttr(completeTrigger.to_state || "")}" placeholder="open"></label>
        </fieldset>
      </div>
      <div class="modal-actions">
        <button data-fh-t="text.cancel" class="cancel-btn">${__fhT("text.cancel", "Cancel", null, "h")}</button>
        <button data-fh-t="text.save" class="save-btn">${__fhT("text.save", "Save", null, "h")}</button>
      </div>
      <div class="form-error"></div>
    `;
    box._fhChoreAvailable = chore.available_at ? this._haDatetimeInputValue(chore.available_at) : "";
    this._wireRecurFields(box);
    this._wireRemindFields(box);
    this._wireAccordions(box);
    this._wireRotationTurns(box, chore);
    this._wireScreenLockField(box);
    this._wireApprovalToggle(box, "f-no-approval");
    this._wireAlarmAudienceToggle(box, "f-alarm-audience");
    box.querySelector(".edit-modal-close").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".save-btn").addEventListener("click", () => this._submitEdit(choreId, overlay, box));
    overlay.classList.add("open");
  }

  async _submitEdit(choreId, overlay, box) {
    const errEl = box.querySelector(".form-error");
    errEl.textContent = "";
    const title = box.querySelector(".f-title").value.trim();
    if (!title) {
      errEl.textContent = __fhT("text.a_chore_needs_a_title", "A chore needs a title.");
      return;
    }
    const payload = {
      type: "family_hub/chores/update",
      chore_id: choreId,
      title,
      star_value: parseInt(box.querySelector(".f-stars").value, 10) || 0,
      overdue_penalty: parseInt(box.querySelector(".f-penalty").value, 10) || 0,
      no_approval_required: box.querySelector(".f-no-approval").checked,
      // same field as the create form - see its own comment.
      alarm_audience: box.querySelector(".f-alarm-audience").value,
      // "Ability to Mark Chores Important" - editable after creation,
      // unlike assignment_mode/assigned_to (see this modal's header comment).
      important: box.querySelector(".f-important").checked,
      show_on_calendar: !!(box.querySelector(".f-show-on-calendar") && box.querySelector(".f-show-on-calendar").checked),
      // Always sent explicitly (even as ""), same reasoning as due_date just below
      notes: box.querySelector(".f-notes").value.trim(),
      // Sent as exactly what the form shows selected, same as the Create modal - unlike Create there IS a pre-existing value here
      dependencies: Array.from(box.querySelector(".f-deps").selectedOptions).map((o) => o.value),
      // Always sent explicitly, same "blank on purpose still has to clear it server-side" reasoning as notes/due_date
      quantity_total: parseInt(box.querySelector(".f-quantity").value, 10) || null,
      // same null-on-blank shape as quantity_total just above - the backend normalizes/clamps
      timer_minutes: parseInt(box.querySelector(".f-timer-minutes").value, 10) || null,
      estimate_minutes: parseInt(box.querySelector(".f-estimate").value, 10) || 0,
    };
    if (box.querySelector(".f-in-bin")) payload.in_bin = box.querySelector(".f-in-bin").checked;
    this._screenLockFromForm(box, payload);
    // Same "always send explicitly" reasoning as due_date just above - unlike Create (which omits the key entirely when nothing's checked
    payload.reminder_minutes = Array.from(box.querySelectorAll(".f-remind-check:checked")).map((cb) => parseInt(cb.value, 10));
    if (!this._applyRecurFieldsToPayload(box, payload)) return;
    const assignee = box.querySelector(".f-assigned");
    if (assignee) payload.assigned_to = assignee.value;
    const rotationSelect = box.querySelector(".f-rotation");
    if (rotationSelect) {
      payload.rotation_group = Array.from(rotationSelect.selectedOptions).map((o) => o.value);
      this._applyRotationTurnsToPayload(box, payload, true);
    }
    const editAwaySel = box.querySelector(".f-away-mode");
    if (editAwaySel) payload.away_mode = editAwaySel.value;
    const createEntity = box.querySelector(".f-create-entity").value.trim();
    payload.auto_create_trigger = createEntity
      ? {
          entity_id: createEntity,
          from_state: box.querySelector(".f-create-from").value.trim() || null,
          to_state: box.querySelector(".f-create-to").value.trim() || null,
        }
      : null;
    const completeEntity = box.querySelector(".f-complete-entity").value.trim();
    payload.auto_complete_trigger = completeEntity
      ? {
          entity_id: completeEntity,
          from_state: box.querySelector(".f-complete-from").value.trim() || null,
          to_state: box.querySelector(".f-complete-to").value.trim() || null,
        }
      : null;
    try {
      const result = await this._hass.connection.sendMessagePromise(payload);
      if (!result || !result.chore) throw new Error("no chore returned");
      overlay.classList.remove("open");
      await this._fetchChores();
    } catch (e) {
      errEl.textContent = (e && e.message) || __fhT("text.couldn_t_save_that_chore_check_the", "Couldn't save that chore - check the fields above.");
    }
  }

  _css() {
    return `
      /* position:relative is the containing block .add-chore-fab
         needs when [fab-position="card"] switches it to position:absolute -
         harmless the rest of the time (default position:fixed doesn't care). */
      :host { display: block; height: 100%; position: relative; font-family: var(--fc-font-family, "Arial Rounded MT Std", "Arial Rounded MT", "Varela Round", -apple-system, "Segoe UI Rounded", "Segoe UI", Roboto, sans-serif);
        --fc-bg: #fbf7e5; --fc-card: #f5f3f0; --fc-border: #e6ddc4; --fc-text: #423d34; --fc-text-secondary: #96877a;
        --fc-accent: #8f5a00; --fc-accent-text: #fff8ea; --fc-accent2: #305545; --fc-accent3: #b5583c;
        --fc-surface-alt: #efe6cf; --fc-surface2: #f2eede;
        /* Same literal default as family-week-calendar-card.js's :host block -
           _applyThemeVars below only ever overrides the color vars, never
           --fc-shadow (that one's driven by theme "effects", which this card
           doesn't have a UI for), so without this default var(--fc-shadow)
           would resolve to nothing and every box-shadow using it would
           silently vanish. */
        --fc-shadow: 0 2px 5px rgba(58, 53, 44, 0.16); }
      ha-card { background: var(--fc-bg); background-image: var(--fc-bg-overlay-image, none), var(--fc-bg-image, none); background-size: cover, var(--fc-bg-size, cover); background-position: center, var(--fc-bg-position, center); color: var(--fc-text); padding: 12px; height: 100%; box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; }
      .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
      /* v1.168.62: calendar-style person pills (same look as the Family Week
         Calendar card's legend chips) */
      .person-pills { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; margin: 0 0 10px; }
      .person-pills[hidden] { display: none; }
      .person-pill { display: flex; align-items: center; gap: 6px; padding: 4px 10px 4px 4px; border: none; border-radius: 16px; font: inherit; font-size: 13px; font-weight: 600; color: #3a352c; box-shadow: var(--fc-shadow, 0 2px 8px rgba(58,53,44,0.12)); cursor: pointer; transition: opacity 0.15s ease; -webkit-tap-highlight-color: transparent; }
      .person-pill.active-filter { outline: 2px solid var(--fc-accent); outline-offset: 1px; }
      .person-pill.dimmed { opacity: 0.4; }
      .person-pill-avatar.has-pic, .chore-col-dot.has-pic { background-size: cover !important; background-position: center; color: transparent; box-shadow: 0 0 0 1.5px rgba(255,255,255,0.85); }
      .chore-col-dot.has-pic { width: 22px; height: 22px; min-width: 22px; }
      .person-pill-avatar { width: 20px; height: 20px; border-radius: 50%; background: rgba(0,0,0,0.2); display: flex; align-items: center; justify-content: center; font-size: 11px; color: #fff; font-weight: 700; }
      .person-pill-count { font-weight: 700; }
      .title { font-size: 18px; font-weight: 800; }
      .actions { display: flex; gap: 8px; }
      /* Same pixel-for-pixel treatment as family-week-calendar-card.js's own
         add-event-fab (size, corner offset, circle, colors, shadow, tap
         feedback) - a deliberately identical look across both cards rather
         than each having its own take on "the + button". */
      /* bottom is offset by --fh-fab-offset, set by the shared
         window.__familyHubFabCoordinator (see the singleton block near the
         top of this file) so this FAB stacks above any other Family Hub
         card's FAB sharing the same dashboard view instead of overlapping
         it - 0px (the default) when this is the only one on screen. */
      .add-chore-fab { position: fixed; right: 18px; bottom: calc(18px + var(--fh-fab-offset, 0px)); z-index: 900; width: 56px; height: 56px; border-radius: 50%; border: none; background: var(--fc-accent); color: var(--fc-accent-text); font-size: 28px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(58,53,44,0.35); transition: transform 0.15s ease, bottom 0.15s ease; }
      .add-chore-fab:active { transform: scale(0.94); }
      /* Hidden (not just z-indexed behind) while ANY Family Hub card on
         this dashboard has a full-screen modal open - see
         _registerFabCoordinator's own comment on state.hideForModal.
         Author-stylesheet [hidden] override, since the plain browser
         default [hidden]{display:none} UA rule alone would lose to the
         display:flex set above it. */
      .add-chore-fab[hidden] { display: none; }
      /* fab_position: "card" - anchors to THIS card's own box
         instead of the viewport, and opts out of the shared coordinator
         offset entirely (see _registerFabCoordinator). */
      :host([fab-position="card"]) .add-chore-fab { position: absolute; bottom: 18px; }
      .rewards-toggle-btn { border: 1px solid var(--fc-border); border-radius: 12px; padding: 6px 12px; font-size: 12px; font-weight: 700; background: var(--fc-surface-alt); color: var(--fc-text); cursor: pointer; }
      .rewards-toggle-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      /* kiosk PIN login button + modal. .active here means
         "someone is currently logged in", same as the toggle buttons above. */
      .kiosk-login-btn { border: 1px solid var(--fc-border); border-radius: 12px; padding: 6px 12px; font-size: 12px; font-weight: 700; background: var(--fc-surface-alt); color: var(--fc-text); cursor: pointer; }
      .kiosk-login-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .kiosk-login-box { max-width: 360px; }
      .kiosk-login-user-picker { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
      .kiosk-login-user-btn { border: 2px solid var(--fc-border); border-radius: 12px; padding: 10px 14px; font-weight: 700; background: var(--fc-card); color: var(--fc-text); cursor: pointer; }
      .kiosk-login-user-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .kiosk-login-empty { color: var(--fc-text-secondary); font-size: 13px; }
      .kiosk-login-pin-input { width: 100%; box-sizing: border-box; font-size: 22px; letter-spacing: 6px; text-align: center; padding: 10px; border-radius: 10px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); }
      .kiosk-login-error { color: #b3462c; font-size: 13px; min-height: 18px; margin-top: 6px; }
      .compact-view-toggle-btn { border: 1px solid var(--fc-border); border-radius: 12px; padding: 6px 10px; font-size: 13px; font-weight: 700; background: var(--fc-surface-alt); color: var(--fc-text); cursor: pointer; }
      .compact-view-toggle-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .chores-toast { position: fixed; left: 50%; bottom: 24px; transform: translate(-50%, 12px); z-index: 1300; max-width: min(90vw, 360px); background: var(--fc-accent2, #305545); color: #fff; padding: 10px 16px; border-radius: 12px; font-size: 14px; box-shadow: 0 4px 16px rgba(0,0,0,.2); opacity: 0; pointer-events: none; transition: opacity .2s, transform .2s; }
      .chores-toast.show { opacity: 1; transform: translate(-50%, 0); }
      .daily-chores-btn { border: 1px solid var(--fc-border); border-radius: 12px; padding: 6px 10px; font-size: 13px; background: var(--fc-surface-alt); color: var(--fc-text); cursor: pointer; }
      .bin-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 6px 0 2px; padding: 6px 8px; border: 1px dashed var(--fc-border); border-radius: 10px; font-size: 12px; color: var(--fc-text-secondary); }
      .bin-row .bin-ico { font-size: 16px; }
      .bin-row .bin-btns { display: flex; gap: 6px; margin-left: auto; }
      .bin-row .bin-txt { flex: 1 1 10em; min-width: 0; display: flex; flex-direction: column; line-height: 1.25; }
      .bin-row .bin-txt b { color: var(--fc-text); font-weight: 700; }
      .bin-row button { border: 1px solid var(--fc-border); background: var(--fc-surface-alt); color: var(--fc-text); border-radius: 999px; padding: 4px 10px; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer; white-space: nowrap; }
      .bin-row .bin-more-btn { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .chore-nudged { display: inline-block; font-size: 11px; font-weight: 800; color: var(--fc-accent-text); background: var(--fc-accent); border-radius: 999px; padding: 2px 8px; margin-bottom: 4px; }
      .daily-times { display: flex; gap: 10px; flex-wrap: wrap; }
      .daily-times .field { flex: 1 1 10em; }
      .daily-person { flex-wrap: wrap; }
      .chore-estimate { font-size: 12px; color: var(--fc-text-secondary); white-space: nowrap; }
      .bin-list { display: flex; flex-direction: column; gap: 6px; margin: 10px 0; max-height: 50vh; overflow-y: auto; }
      .bin-item { display: flex; align-items: center; gap: 6px; text-align: left; border: 1px solid var(--fc-border); background: var(--fc-surface); color: var(--fc-text); border-radius: 10px; padding: 8px 10px; font: inherit; cursor: pointer; }
      .bin-item-t { flex: 1; min-width: 0; font-weight: 600; }
      .bin-item-m { font-size: 12px; color: var(--fc-text-secondary); white-space: nowrap; }
      .daily-people { display: flex; flex-direction: column; gap: 8px; margin: 10px 0; }
      .daily-person { display: flex; align-items: center; gap: 8px; }
      .daily-person .daily-name { flex: 1; min-width: 0; font-weight: 700; display: flex; flex-direction: column; }
      .daily-person .daily-name small { font-weight: 400; color: var(--fc-text-secondary); font-size: 12px; }
      .daily-person select, .daily-person input { font: inherit; padding: 6px 8px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-surface); color: var(--fc-text); }
      .daily-person input { width: 5em !important; flex: 0 0 auto; }
      .daily-person select { width: auto !important; flex: 0 0 auto; }
      .daily-person .daily-name { min-width: 6em; }
      .f-in-bin-row { display: flex; margin: -4px 0 8px; }
      .schedule-view-toggle-btn { border: 1px solid var(--fc-border); border-radius: 12px; padding: 6px 10px; font-size: 13px; font-weight: 700; background: var(--fc-surface-alt); color: var(--fc-text); cursor: pointer; }
      .schedule-view-toggle-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .compact-view-toggle-btn[hidden] { display: none; }
      .board.schedule-view { display: block; overflow-y: auto; }
      .sched { display: flex; flex-direction: column; gap: 10px; padding-bottom: 72px; }
      .f-start-later, .f-more-schedule { margin: 6px 0 10px; }
      .f-start-later > summary, .f-more-schedule > summary { cursor: pointer; font-size: 0.9em; color: var(--fc-accent, var(--primary-color)); }
      .f-due-help { margin: 2px 0 0; font-size: 0.85em; opacity: 0.7; }
      .sched-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; }
      .sched-tabs { display: flex; gap: 4px; background: var(--fc-surface-alt); border-radius: 12px; padding: 3px; }
      .sched-tab { border: none; background: transparent; color: var(--fc-text); font-weight: 700; font-size: 13px; padding: 6px 12px; border-radius: 9px; cursor: pointer; }
      .sched-tab.active { background: var(--fc-accent); color: var(--fc-accent-text); }
      .sched-nav { display: flex; align-items: center; gap: 6px; }
      .sched-step { border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); border-radius: 10px; width: 32px; height: 32px; font-size: 18px; cursor: pointer; }
      .sched-range { font-weight: 700; min-width: 120px; text-align: center; }
      .sched-summary { font-size: 13px; color: var(--fc-text-secondary); }
      .sched-sum-overdue { color: #b3462c; font-weight: 700; }
      .sched-note, .sched-legend { color: var(--fc-text-secondary); font-size: 13px; }
      .sched-week { display: flex; flex-direction: column; gap: 8px; }
      .sched-day { background: var(--fc-card); border: 1px solid var(--fc-border); border-radius: 12px; padding: 8px 10px; display: flex; flex-direction: column; gap: 4px; }
      .sched-day.today { border-color: var(--fc-accent); box-shadow: 0 0 0 1px var(--fc-accent) inset; }
      .sched-day.empty { opacity: 0.7; }
      .sched-day-head { font-weight: 700; font-size: 13px; }
      .sched-today-tag { background: var(--fc-accent); color: var(--fc-accent-text); border-radius: 8px; padding: 1px 6px; font-size: 11px; }
      .sched-none { color: var(--fc-text-secondary); font-size: 12px; }
      .sched-item { display: flex; align-items: center; gap: 8px; width: 100%; text-align: left; border: none; background: var(--fc-surface-alt); color: var(--fc-text); border-radius: 10px; padding: 7px 10px; font-size: 14px; cursor: pointer; }
      .sched-item.projected { opacity: 0.6; }
      .sched-item.sched-done .sched-title { text-decoration: line-through; }
      .sched-dot { width: 10px; height: 10px; border-radius: 50%; flex: 0 0 10px; display: inline-block; }
      .sched-dot.sched-pic { width: 20px; height: 20px; flex-basis: 20px; background-size: cover !important; background-position: center; }
      .sched-time { font-size: 12px; color: var(--fc-text-secondary); white-space: nowrap; }
      .sched-title { flex: 1; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .sched-who, .sched-stars { font-size: 12px; color: var(--fc-text-secondary); white-space: nowrap; }
      .sched-badge { font-size: 11px; font-weight: 700; border-radius: 8px; padding: 2px 6px; background: var(--fc-border); white-space: nowrap; }
      .sched-overdue .sched-badge { background: #b3462c; color: #fff; }
      .sched-waiting .sched-badge { background: #e0a030; color: #000; }
      .sched-done .sched-badge { background: #3c8c5a; color: #fff; }
      .sched-away { opacity: 0.55; }
      .sched-away .sched-title { text-decoration: line-through; }
      .sched-cover { font-size: 11px; opacity: 0.8; }
      .chore-column.is-away .chore-col-header { opacity: 0.75; }
      .chore-col-away { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--fc-border); color: var(--fc-text-secondary); white-space: nowrap; }
      .routines-away { font-size: 12px; color: var(--fc-text-secondary); font-style: italic; padding: 8px 10px; }
      .chore-covering { font-size: 11px; color: var(--fc-text-secondary); margin-top: 4px; }
      .sched-month { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; }
      .sched-head { text-align: center; font-size: 12px; font-weight: 700; color: var(--fc-text-secondary); }
      .sched-cell { min-height: 72px; border: 1px solid var(--fc-border); border-radius: 10px; background: var(--fc-card); color: var(--fc-text); padding: 4px; display: flex; flex-direction: column; gap: 2px; align-items: stretch; text-align: left; cursor: pointer; overflow: hidden; font: inherit; }
      .sched-cell.outside { opacity: 0.45; }
      .sched-cell.today { border-color: var(--fc-accent); }
      .sched-cell.selected { box-shadow: 0 0 0 2px var(--fc-accent) inset; }
      .sched-cell.has-overdue .sched-cell-num { color: #b3462c; }
      .sched-cell-num { font-size: 12px; font-weight: 700; }
      .sched-chip { display: flex; align-items: center; gap: 3px; font-size: 11px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sched-chip.projected { opacity: 0.6; }
      .sched-chip.sched-done { text-decoration: line-through; }
      .sched-chip .sched-dot { width: 7px; height: 7px; flex-basis: 7px; }
      .sched-more { font-size: 11px; color: var(--fc-text-secondary); }
      .sched-count { display: none; font-size: 11px; font-weight: 700; background: var(--fc-accent); color: var(--fc-accent-text); border-radius: 8px; padding: 0 5px; align-self: flex-start; }
      @media (max-width: 520px) { .sched-chip, .sched-more { display: none; } .sched-count { display: inline-block; } .sched-cell { min-height: 44px; } }
      .board { flex: 1; display: flex; gap: 10px; overflow-x: auto; overflow-y: hidden; }
      /* 2026.11.1 kid-friendly view (kid_view) */
      .kid-hide { display: none !important; }
      ha-card.kid-mode .title { font-size: 24px; }
      .kid-weekday { font-weight: 400; font-size: 0.7em; color: var(--fc-text-secondary); }
      .board.kid-board-host { display: block; overflow-x: hidden; overflow-y: auto; }
      .kid-board { display: flex; flex-wrap: wrap; gap: 14px; align-items: stretch; min-height: 100%; }
      .kid-col { flex: 1 1 280px; min-width: 0; border-radius: 24px; padding: 14px; display: flex; flex-direction: column; gap: 10px;
        background: linear-gradient(180deg, color-mix(in srgb, var(--kid-c) 30%, var(--fc-bg)), color-mix(in srgb, var(--kid-c) 12%, var(--fc-bg))); }
      .kid-col.is-away { opacity: 0.6; }
      .kid-who { display: flex; align-items: center; gap: 12px; }
      .kid-av { width: 60px; height: 60px; min-width: 60px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 28px; font-weight: 800; color: #fff; border: 4px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.12); background-size: cover; background-position: center; }
      .kid-av.has-pic, .kid-dot.has-pic, .kid-claim-av.has-pic { color: transparent; }
      .kid-name-wrap { display: flex; flex-direction: column; min-width: 0; }
      .kid-name { font-size: 24px; font-weight: 800; line-height: 1.05; overflow-wrap: anywhere; }
      .kid-streak { font-size: 13px; font-weight: 700; color: #9a5b16; margin-top: 3px; }
      .kid-stars { margin-left: auto; text-align: right; }
      .kid-stars b { display: block; font-size: 28px; line-height: 1; white-space: nowrap; }
      .kid-stars span { font-size: 12px; color: var(--fc-text-secondary); }
      .kid-ring { display: flex; align-items: center; gap: 10px; background: color-mix(in srgb, var(--fc-card) 75%, transparent); border-radius: 16px; padding: 7px 12px; font-size: 14px; font-weight: 700; }
      .kid-bar { flex: 1; display: block; height: 12px; min-width: 40px; background: var(--fc-card); border-radius: 999px; overflow: hidden; }
      .kid-bar i { display: block; height: 100%; border-radius: 999px; background: var(--kid-c); transition: width 0.4s ease; }
      .kid-tiles { display: flex; flex-direction: column; gap: 10px; }
      .kid-week { display: grid; grid-template-columns: repeat(7, 1fr); gap: 4px; }
      .kid-day { border: none; border-radius: 12px; padding: 5px 2px; background: color-mix(in srgb, var(--fc-card) 60%, transparent); color: var(--fc-text); font: inherit; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 1px; min-width: 0; -webkit-tap-highlight-color: transparent; }
      .kid-day-wd { font-size: 11px; font-weight: 700; color: var(--fc-text-secondary); text-transform: uppercase; max-width: 100%; overflow: hidden; }
      .kid-day-n { font-size: 16px; font-weight: 800; line-height: 1.1; }
      .kid-day-m { font-size: 11px; font-weight: 800; min-height: 14px; white-space: nowrap; }
      .kid-day.past:not(.earned) { opacity: 0.55; }
      .kid-day.earned .kid-day-m { color: #8a6100; }
      .kid-day.today { background: var(--fc-card); box-shadow: 0 0 0 2px var(--kid-c); }
      .kid-day.on { background: var(--kid-c); color: #fff; box-shadow: none; opacity: 1; }
      .kid-day.on .kid-day-wd, .kid-day.on .kid-day-m { color: #fff; }
      .kid-day-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 18px; }
      .kid-day-back { border: none; border-radius: 999px; background: var(--kid-c); color: #fff; font: inherit; font-size: 13px; font-weight: 800; padding: 6px 12px; cursor: pointer; }
      .kid-chore.planned { box-shadow: none; border: 2px dashed color-mix(in srgb, var(--kid-c) 50%, transparent); }
      .kid-check.is-later { border: none; background: none; font-size: 24px; cursor: default; }
      .kid-col-picks { flex: 1 1 100%; display: flex; align-items: center; justify-content: center; gap: 8px; flex-wrap: wrap; }
      .kid-col-pick { display: flex; align-items: center; gap: 8px; border: 3px solid transparent; border-radius: 999px; padding: 3px 14px 3px 3px; background: var(--fc-card); color: var(--fc-text); font: inherit; font-size: 15px; font-weight: 800; cursor: pointer; }
      .kid-col-pick.on { border-color: var(--kid-c); background: color-mix(in srgb, var(--kid-c) 25%, var(--fc-card)); }
      .kid-col-pick .kid-claim-av { width: 34px; height: 34px; min-width: 34px; border-width: 2px; }
      .kid-col-step { border: none; background: var(--fc-card); color: var(--fc-text); width: 40px; height: 40px; border-radius: 50%; font: inherit; font-size: 20px; font-weight: 800; cursor: pointer; }
      .kid-board.kid-single .kid-col { flex: 1 1 100%; touch-action: pan-y; }
      .kid-board.kid-single .kid-side { flex: 1 1 100%; flex-direction: row; flex-wrap: wrap; }
      .kid-board.kid-single .kid-side > .kid-box { flex: 1 1 260px; }
      :host([eink]) .kid-day.on, :host([eink]) .kid-day-back { background: #000 !important; color: #fff; }
      :host([eink]) .kid-day.today { box-shadow: none; border: 2px solid #000; }
      .kid-chore { position: relative; display: flex; align-items: center; gap: 12px; background: var(--fc-card); border-radius: 20px; padding: 10px 12px; box-shadow: 0 2px 0 rgba(0,0,0,0.06); }
      .kid-chore.important { box-shadow: 0 0 0 3px #f0a030; }
      .kid-ico { width: 56px; height: 56px; min-width: 56px; border-radius: 18px; display: flex; align-items: center; justify-content: center; font-size: 32px; line-height: 1; background: color-mix(in srgb, var(--kid-c, #f0b85c) 22%, #fff); }
      .kid-ico.sm { width: 40px; height: 40px; min-width: 40px; border-radius: 12px; font-size: 22px; }
      .kid-ct { flex: 1; min-width: 0; }
      .kid-ct b { display: block; font-size: 20px; font-weight: 800; line-height: 1.15; overflow-wrap: anywhere; }
      .kid-subs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 5px; }
      .kid-rw { display: inline-flex; align-items: center; gap: 3px; background: #fff3c4; color: #8a6100; font-weight: 800; font-size: 13px; border-radius: 999px; padding: 2px 9px; white-space: nowrap; }
      .kid-when { font-size: 13px; color: var(--fc-text-secondary); font-weight: 700; }
      .kid-again { color: #b5583c; }
      .kid-check { width: 56px; height: 56px; min-width: 56px; border-radius: 50%; border: 4px dashed color-mix(in srgb, var(--kid-c) 60%, #b8ad98); background: var(--fc-card); color: color-mix(in srgb, var(--kid-c) 60%, #b8ad98); font: inherit; font-size: 26px; font-weight: 800; display: flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; -webkit-tap-highlight-color: transparent; transition: transform 0.12s ease; }
      button.kid-check:active { transform: scale(0.9); }
      .kid-check.is-timer { border-style: solid; background: var(--kid-c); color: #fff; }
      .kid-check.is-done { border: none; background: #4caf50; color: #fff; cursor: default; }
      .kid-chore .kid-check.is-waiting, .kid-chore .kid-check.is-ok { border: none; background: #ffe7a8; color: #8a6100; cursor: default; }
      .kid-chore .kid-check.is-ok { cursor: pointer; background: #ffe7a8 !important; color: #8a6100 !important; box-shadow: 0 0 0 3px #f0a030; }
      .kid-chore.done { background: color-mix(in srgb, var(--fc-card) 55%, transparent); box-shadow: none; }
      .kid-chore.done .kid-ct b { text-decoration: line-through; color: var(--fc-text-secondary); }
      .kid-stamp { position: absolute; right: 78px; top: 50%; transform: translateY(-50%) rotate(-8deg); background: #4caf50; color: #fff; font-weight: 800; font-size: 13px; padding: 3px 9px; border-radius: 10px; pointer-events: none; }
      .kid-stamp.is-waiting { background: #f0a030; }
      .kid-empty { text-align: center; padding: 22px 8px; font-size: 18px; font-weight: 700; color: var(--fc-text-secondary); }
      .kid-routines { background: color-mix(in srgb, var(--fc-card) 70%, transparent); border-radius: 18px; padding: 6px; }
      /* 2026.11.2.11: Goals in the kid view */
      .kid-tasks { width: 100%; box-sizing: border-box; background: var(--fc-card); border-radius: 18px; padding: 10px 14px; text-align: left; display: flex; flex-direction: column; gap: 8px; }
      .kid-tasks h3 { margin: 0; font-size: 15px; font-weight: 800; }
      .kid-task { display: flex; align-items: center; gap: 10px; }
      .kid-task-ico { font-size: 26px; line-height: 1; flex: 0 0 auto; }
      .kid-task-txt { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
      .kid-task-txt b { font-size: 16px; overflow-wrap: anywhere; }
      .kid-task-txt > span { font-size: 13px; color: var(--fc-text-secondary); }
      .kid-task.status-approved .kid-task-txt b { text-decoration: line-through; opacity: 0.7; }
      .kid-task-act { flex: 0 0 auto; display: flex; gap: 6px; align-items: center; }
      .kid-task-btn { border: none; border-radius: 999px; padding: 10px 16px; min-height: 44px; font-size: 16px; font-weight: 800; cursor: pointer; background: var(--kid-c, var(--fc-accent)); color: #fff; font-family: inherit; }
      .kid-task-btn.ghost { background: var(--fc-surface-alt); color: var(--fc-text); }
      .kid-task-yay, .kid-task-wait { font-size: 24px; }
      .kid-task-txt .kid-bar { flex: none; display: block; height: 8px; border-radius: 999px; background: var(--fc-surface-alt, rgba(0,0,0,0.08)); overflow: hidden; }
      .kid-task-txt .kid-bar i { display: block; height: 100%; border-radius: 999px; }
      :host([eink]) .kid-tasks { background: #fff !important; border: 3px solid #000; }
      :host([eink]) .kid-task-btn { background: #000 !important; color: #fff !important; }
      .kid-goal { margin-top: auto; display: flex; align-items: center; gap: 12px; background: var(--fc-card); border-radius: 18px; padding: 10px 14px; }
      .kid-goal-ico { font-size: 32px; line-height: 1; }
      .kid-goal-txt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
      .kid-goal-txt b { font-size: 16px; }
      .kid-goal-txt > span:not(.kid-bar) { font-size: 13px; color: var(--fc-text-secondary); }
      .kid-goal .kid-bar { flex: none; height: 10px; background: var(--fc-surface-alt); }
      .kid-side { flex: 0 1 300px; min-width: 240px; display: flex; flex-direction: column; gap: 12px; }
      .kid-box { background: var(--fc-card); border-radius: 22px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
      .kid-box h3 { margin: 0; font-size: 17px; font-weight: 800; }
      .kid-grab { border: 3px dashed #f0b85c; background: color-mix(in srgb, #f0b85c 10%, var(--fc-card)); }
      .kid-mini { display: flex; align-items: center; gap: 10px; font-size: 15px; font-weight: 700; line-height: 1.2; }
      /* issue #34: the name never shrinks to nothing (a long one wraps instead) */
      .kid-mini-t { flex: 1; min-width: 5em; overflow-wrap: anywhere; }
      .kid-mini.grown { font-weight: 400; }
      .kid-mini-who { display: block; font-size: 12px; font-weight: 800; color: var(--fc-text-secondary); }
      .kid-mini-none { font-size: 14px; color: var(--fc-text-secondary); }
      .kid-claim-btn { border: none; background: #f0a030; color: #fff; border-radius: 999px; padding: 8px 14px; font: inherit; font-size: 14px; font-weight: 800; cursor: pointer; white-space: nowrap; }
      /* issue #34: tapping Mine! puts the kids' pictures on their own line under the chore, wrapping as needed, so they
         all stay inside the box and the chore name keeps its room */
      .kid-mini.picking { flex-wrap: wrap; }
      .kid-claim-for { display: flex; flex-wrap: wrap; gap: 6px; }
      .kid-mini.picking .kid-claim-for { flex: 1 0 100%; justify-content: flex-end; }
      .kid-claim-pick { border: none; background: none; padding: 0; cursor: pointer; }
      .kid-claim-av, .kid-dot { width: 32px; height: 32px; min-width: 32px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #fff; font-weight: 800; font-size: 14px; background-size: cover; background-position: center; }
      .kid-claim-av { width: 38px; height: 38px; border: 3px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,0.2); }
      .kid-mini-check { width: 32px; height: 32px; min-width: 32px; border-radius: 50%; border: 3px solid var(--fc-border); background: none; color: var(--fc-text-secondary); font: inherit; font-weight: 800; cursor: pointer; padding: 0; }
      .kid-pending-note { font-size: 13px; color: var(--fc-text-secondary); }
      :host([eink]) .kid-col, :host([eink]) .kid-box { background: #fff !important; border: 3px solid #000; }
      :host([eink]) .kid-check { border-color: #000; color: #000; }
      :host([eink]) .kid-check.is-done, :host([eink]) .kid-stamp, :host([eink]) .kid-bar i { background: #000 !important; color: #fff; }
      :host([eink]) .kid-ico { background: #fff !important; border: 2px solid #000; }
      /* min-width, not a fixed width: with room to spare (few columns) each
         column grows equally to fill the dashboard instead of leaving empty
         space on the right; with more columns than fit at 220px each,
         flex-shrink:0 keeps every column at its full 220px and .board's
         overflow-x:auto takes over (horizontal scroll) instead of squeezing
         them narrower. */
      .chore-column { flex: 1 0 220px; min-width: 220px; display: flex; flex-direction: column; background: var(--fc-card); border: 1px solid var(--fc-border); border-radius: 10px; box-shadow: var(--fc-shadow); overflow: hidden; }
      .chore-col-header { display: flex; align-items: center; gap: 6px; padding: 10px; font-weight: 700; background: var(--fc-surface-alt); border-bottom: 3px solid var(--fc-border); }
      .chore-col-dot { flex: none; }
      .chore-col-unlock { flex: none; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); border-radius: 999px; padding: 2px 8px; font: inherit; font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap; }
      .chore-col-locked, .chore-screen-lock { font-size: 12px; }
      .f-screen-unlock-field[hidden] { display: none; }
      .remind-hint { font-size: 12px; color: var(--fc-text-secondary); line-height: 1.45; margin-top: 4px; }
      .chore-col-dot { width: 10px; height: 10px; border-radius: 50%; }
      .chore-col-count { margin-left: auto; opacity: .6; font-size: 12px; }
      .chore-star-request-badge { font-size: 11px; font-weight: 700; color: var(--fc-text-secondary); margin: -2px 0 4px; }
      .star-request-hint { font-size: 12px; color: var(--fc-text-secondary); margin-top: 4px; }
      .chore-col-stars { font-size: 12px; font-weight: 700; padding: 1px 7px; border-radius: 10px; background: color-mix(in srgb, #f4c95d 30%, transparent); white-space: nowrap; }
      .chore-col-stars + .chore-col-count { margin-left: 6px; }
      .chore-col-header:has(.chore-col-stars) .chore-col-stars { margin-left: auto; }
      .board.single-column { overflow-x: hidden; touch-action: pan-y; }
      .board.single-column > .chore-column { display: none; flex: 1 1 100%; min-width: 0; }
      .board.single-column > .chore-column.single-current { display: flex; }
      .single-col-arrow { border: none; background: none; color: var(--fc-text); font-size: 24px; line-height: 1; padding: 0 6px; cursor: pointer; font-weight: 700; }
      .single-col-next { margin-left: 4px; }
      .single-col-dots { display: flex; justify-content: center; gap: 5px; padding: 5px 0 0; }
      .single-col-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--fc-border); }
      .single-col-dot.active { background: var(--fc-accent); }
      .chore-col-body { flex: 1; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 8px; }
      .chore-col-body.drag-over { background: var(--fc-surface-alt); }
      .chore-col-empty { text-align: center; color: var(--fc-text-secondary); font-size: 12px; padding: 12px 0; }
      .just-me-empty { align-self: flex-start; max-width: 360px; color: var(--fc-text-secondary); font-size: 13px; padding: 16px; background: var(--fc-card); border-radius: 12px; }
      .routines-block { padding: 8px 8px 0; display: flex; flex-direction: column; gap: 4px; border-bottom: 1px solid var(--fc-border); }
      .routine-row { background: var(--fc-surface2); border-radius: 8px; overflow: hidden; }
      .routine-row-header { display: flex; align-items: center; gap: 6px; padding: 6px 8px; font-size: 12px; font-weight: 700; cursor: pointer; }
      .routine-toggle-icon { font-size: 9px; opacity: .65; width: 9px; flex-shrink: 0; }
      .routine-row-title { flex: 1; }
      .routine-row-badge { font-size: 11px; font-weight: 700; opacity: .75; background: var(--fc-card); border-radius: 8px; padding: 1px 7px; }
      .routine-row-body { padding: 2px 8px 8px; display: flex; flex-direction: column; gap: 4px; }
      .routine-section-label { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; color: var(--fc-text-secondary); margin-top: 2px; }
      /* card-style item (mirrors .goal-item's visual language -
         surface2 chip, icon/checkbox + body + actions - just below) in
         place of the old plain flex row, now that items also carry an
         optional due-time/days-of-week meta line and edit/delete actions
         moved here from a single tiny inline &times;. */
      .routine-item-card { display: flex; align-items: flex-start; gap: 6px; background: var(--fc-card); border-radius: 8px; padding: 6px 8px; }
      .routine-item-card.done { opacity: .6; }
      .routine-item-card.done .routine-item-title { text-decoration: line-through; }
      .routine-item-check { width: 15px; height: 15px; flex-shrink: 0; margin-top: 2px; accent-color: var(--fc-accent); cursor: pointer; }
      .routine-item-body { flex: 1; min-width: 0; }
      .routine-item-title { font-size: 12px; font-weight: 700; word-break: break-word; }
      .routine-item-meta { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
      .routine-item-due, .routine-item-days { font-size: 10px; font-weight: 700; color: var(--fc-text-secondary); background: var(--fc-surface2); border-radius: 6px; padding: 1px 6px; }
      .routine-item-due.overdue { color: var(--fc-accent3); }
      .routine-item-actions { display: flex; gap: 2px; flex-shrink: 0; }
      .routine-item-edit, .routine-item-delete { border: none; background: none; color: var(--fc-text-secondary); cursor: pointer; font-size: 13px; line-height: 1; padding: 2px; }
      .routine-item-delete { font-size: 15px; }
      .routine-row-empty { font-size: 11px; color: var(--fc-text-secondary); padding: 2px 0 4px; }
      .completed-chores-row { border-top: 1px solid var(--fc-border); flex-shrink: 0; }
      .completed-chores-header { display: flex; align-items: center; gap: 6px; padding: 8px; font-size: 12px; font-weight: 700; cursor: pointer; color: var(--fc-text-secondary); }
      .completed-chores-title { flex: 1; }
      .completed-chores-body { padding: 0 8px 8px; display: flex; flex-direction: column; gap: 8px; max-height: 240px; overflow-y: auto; }
      .completed-chores-body .chore-card { opacity: .7; }
      /* --- Routine tab (FAB modal) - "manage items" pane, -- */
      .routine-manage { display: flex; flex-direction: column; gap: 8px; }
      .rm-filters { display: flex; gap: 6px; }
      .rm-filter-label { flex: 1; display: flex; flex-direction: column; gap: 2px; font-size: 10px; font-weight: 700; color: var(--fc-text-secondary); text-transform: uppercase; letter-spacing: 0.02em; }
      .rm-filters select { margin: 0; width: 100%; box-sizing: border-box; text-transform: none; font-weight: 400; letter-spacing: normal; font-size: 12px; }
      .rm-error.rm-success { color: var(--fc-accent2); }
      .rm-add-form { background: var(--fc-surface2); border-radius: 10px; padding: 8px; display: flex; flex-direction: column; gap: 6px; }
      .rm-add-form input[type="text"], .rm-add-form input[type="time"] { box-sizing: border-box; width: 100%; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 12px; font-family: inherit; }
      .lib-row { display: flex; gap: 6px; align-items: center; margin-bottom: 8px; }
      .lib-row .lib-pick { flex: 1 1 auto; min-width: 0; box-sizing: border-box; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 14px; }
      .lib-edit-btn { flex: 0 0 auto; border: 1px solid var(--fc-border); background: var(--fc-surface-alt); color: var(--fc-text); border-radius: 6px; padding: 5px 9px; cursor: pointer; font-size: 14px; }
      .lib-ed-hint { font-size: 12px; color: var(--fc-text-secondary); margin-bottom: 8px; }
      .lib-ed-add { border: 2px dashed var(--fc-border); background: none; color: var(--fc-text); border-radius: 8px; padding: 6px 10px; font-weight: 700; cursor: pointer; margin-bottom: 8px; }
      .library-editor-box.modal-box { width: min(94vw, 560px); }
      .library-editor-box .lib-ed-list { display: flex; flex-direction: column; gap: 8px; max-height: 55vh; overflow-y: auto; }
      .library-editor-box .lib-ed-row { display: grid; grid-template-columns: 48px minmax(0, 1fr) 34px; grid-template-areas: "icon title del" "icon meta del"; gap: 6px; align-items: center; padding: 8px; border: 1px solid var(--fc-border); border-radius: 10px; background: var(--fc-surface-alt, var(--fc-card)); }
      .library-editor-box .lib-ed-row input, .library-editor-box .lib-ed-row select { width: 100%; min-width: 0; margin: 0; box-sizing: border-box; padding: 7px 8px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 14px; }
      .library-editor-box .lib-ed-icon { grid-area: icon; align-self: stretch; text-align: center; font-size: 20px; padding: 4px; }
      .library-editor-box .lib-ed-title { grid-area: title; }
      .library-editor-box .lib-ed-meta { grid-area: meta; display: flex; gap: 6px; align-items: center; min-width: 0; }
      .library-editor-box .lib-ed-amount-wrap { display: flex; align-items: center; gap: 4px; flex: 0 0 auto; font-size: 13px; margin: 0; }
      .library-editor-box .lib-ed-amount-wrap .lib-ed-amount { width: 72px; }
      .library-editor-box .lib-ed-meta .lib-ed-cat { flex: 1 1 auto; width: auto; }
      .library-editor-box .lib-ed-del { grid-area: del; border: none; background: none; color: #b5583c; font-size: 16px; cursor: pointer; padding: 6px; }
      @media (min-width: 640px) {
        .library-editor-box .lib-ed-row { grid-template-columns: 48px minmax(0, 1fr) auto 34px; grid-template-areas: "icon title meta del"; }
      }
      .lib-ed-status { font-size: 12px; color: var(--fc-text-secondary); min-height: 16px; margin-top: 6px; }
      .rm-library-pick { box-sizing: border-box; width: 100%; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 12px; font-family: inherit; }
      .rm-days { display: flex; flex-wrap: wrap; gap: 4px; }
      .rm-day-toggle { border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); border-radius: 6px; padding: 4px 8px; font-size: 11px; font-weight: 700; cursor: pointer; }
      .rm-day-toggle.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .rm-hint { font-size: 10px; color: var(--fc-text-secondary); }
      .rm-add-btn, .rm-item-save-btn { border: none; border-radius: 8px; padding: 7px 10px; font-weight: 700; font-size: 12px; cursor: pointer; background: var(--fc-accent); color: var(--fc-accent-text); align-self: flex-start; }
      /* -
         the Routine tab's own Add-item button only (its sibling .rm-item-
         save-btn, the per-item Edit-form Save button, is untouched and
         stays left-aligned like before). */
      .rm-add-btn { align-self: flex-end; }
      .rm-error { color: var(--fc-accent3); font-size: 11px; min-height: 13px; }
      .rm-list { display: flex; flex-direction: column; gap: 6px; }
      .rm-item-row { display: flex; align-items: flex-start; gap: 6px; background: var(--fc-card); border: 1px solid var(--fc-border); border-radius: 8px; padding: 6px 8px; }
      /* drag-and-drop reordering - see _wireRoutineDragAndDrop. The
         dragged row fades slightly while it's moving; the row currently
         under the cursor gets a top border as a drop-position hint (same
         "upper half vs lower half" convention _wireRoutineDragAndDrop's
         own comment describes). */
      .rm-item-row[draggable="true"] { cursor: grab; }
      .rm-item-row.rm-dragging { opacity: 0.5; }
      .rm-item-row.rm-drag-over { border-top: 2px solid var(--fc-accent); }
      .rm-item-drag-handle { flex-shrink: 0; color: var(--fc-text-secondary); font-size: 14px; line-height: 1; padding: 4px 2px; cursor: grab; user-select: none; }
      .rm-item-body { flex: 1; min-width: 0; }
      .rm-item-title { font-size: 12px; font-weight: 700; word-break: break-word; }
      .rm-item-meta { display: flex; flex-wrap: wrap; gap: 4px; margin-top: 2px; }
      .rm-item-meta span { font-size: 10px; font-weight: 700; color: var(--fc-text-secondary); background: var(--fc-surface2); border-radius: 6px; padding: 1px 6px; }
      .rm-item-actions { display: flex; gap: 2px; flex-shrink: 0; }
      .rm-item-edit-btn, .rm-item-delete-btn, .rm-item-cancel-btn { border: none; background: none; color: var(--fc-text-secondary); cursor: pointer; font-size: 13px; line-height: 1; padding: 2px; }
      .rm-item-delete-btn { font-size: 15px; }
      .rm-item-edit-form { flex: 1; display: flex; flex-direction: column; gap: 6px; }
      .rm-item-edit-form input[type="text"], .rm-item-edit-form input[type="time"] { box-sizing: border-box; width: 100%; padding: 6px 8px; border-radius: 6px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 12px; font-family: inherit; }
      .rm-item-edit-actions { display: flex; gap: 6px; }
      .rm-empty { font-size: 11px; color: var(--fc-text-secondary); padding: 4px 0; }
      .chores-section-label { font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; color: var(--fc-text-secondary); padding: 8px 8px 0; }
      .goals-block { padding: 8px 8px 0; display: flex; flex-direction: column; gap: 4px; border-bottom: 1px solid var(--fc-border); }
      .goal-item { display: flex; align-items: center; gap: 6px; background: var(--fc-surface2); border-radius: 8px; padding: 6px 8px; }
      .goal-item-icon { font-size: 13px; flex-shrink: 0; }
      .goal-item-body { flex: 1; min-width: 0; }
      .goal-item-title { font-size: 12px; font-weight: 700; word-break: break-word; }
      .goal-item-progress { font-size: 11px; color: var(--fc-text-secondary); }
      .goal-item-actions { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
      .goal-item-actions button { border: none; border-radius: 6px; padding: 3px 7px; font-size: 10px; font-weight: 700; cursor: pointer; background: var(--fc-accent); color: var(--fc-accent-text); }
      .goal-reject-btn { background: var(--fc-surface-alt) !important; color: var(--fc-accent3) !important; }
      .goal-complete-btn { background: var(--fc-accent2) !important; }
      .goal-pending-label, .goal-approved-label { font-size: 10px; color: var(--fc-text-secondary); white-space: nowrap; }
      .waiting-recur-col-body { flex: 1; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 8px; }
      .waiting-recur-card { opacity: .8; }
      .waiting-recur-desc { font-size: 11px; color: var(--fc-text-secondary); margin-top: 4px; font-weight: 700; }
      .waiting-recur-owner { font-size: 11px; color: var(--fc-text-secondary); margin-top: 2px; }
      /* Wider min-width than a plain chore column - it holds a catalog grid,
         not a single-column stack of chore cards, so it needs more room to
         not immediately collapse into one item per row. */
      .rewards-column { flex-basis: 280px; min-width: 280px; }
      .rewards-col-body { flex: 1; overflow-y: auto; padding: 8px; display: flex; flex-direction: column; gap: 8px; }
      .rewards-balances { display: flex; flex-direction: column; gap: 6px; }
      .rewards-balance-row { display: flex; align-items: center; gap: 6px; background: var(--fc-card); border: 2px solid; border-radius: 10px; padding: 6px 10px; font-size: 13px; font-weight: 700; }
      .rewards-balance-dot { width: 9px; height: 9px; border-radius: 50%; }
      .rewards-balance-name { flex: 1; }
      .rewards-balance-stars { color: var(--fc-accent); }
      .rewards-catalog-title { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; color: var(--fc-text-secondary); margin-top: 6px; }
      .rewards-catalog { display: grid; grid-template-columns: repeat(auto-fill, minmax(110px, 1fr)); gap: 8px; }
      .rewards-catalog-item { background: var(--fc-card); border-radius: 12px; padding: 8px; text-align: center; display: flex; flex-direction: column; align-items: center; box-shadow: var(--fc-shadow, 0 2px 5px rgba(0,0,0,0.08)); }
      .rewards-catalog-icon { font-size: 20px; }
      .rewards-catalog-item-title { font-weight: 700; font-size: 12px; margin: 4px 0; }
      .rewards-catalog-cost { font-size: 11px; color: var(--fc-accent); margin-bottom: 6px; }
      /* margin-top: auto - the embedded card's own .rewards-catalog-item is
         already a flex column, so this pins Claim to the bottom regardless
         of how many lines the title above it wraps to, keeping the button
         row lined up across neighboring items - same fix as the standalone
         Rewards card's own .claim-btn. */
      .rewards-claim-btn { border: none; border-radius: 8px; padding: 5px 8px; font-size: 11px; font-weight: 700; cursor: pointer; background: var(--fc-accent); color: var(--fc-accent-text); width: 100%; margin-top: auto; }
      .rewards-claim-btn:disabled { opacity: .5; cursor: default; }
      .rewards-claim-status { font-size: 10px; color: var(--fc-accent3); min-height: 12px; }
      /* Every card is clickable now (opens the detail modal - see
         _onBoardClick/_openChoreDetailModal), so the cursor is a plain
         pointer everywhere; a draggable card (open + can-assign) still
         drags via native HTML5 drag-and-drop regardless of cursor style. */
      .chore-card { background: var(--fc-card); border-radius: 10px; padding: 8px 10px; box-shadow: var(--fc-shadow, 0 2px 5px rgba(0,0,0,0.1)); cursor: pointer; }
      /* "Liquid glass" support, same convention as
         family-week-calendar-card.js - any theme may set --fc-glass-blur
         (px, default 0, see the Liquid Glass presets) and every surface
         painted with --fc-card/--fc-surface-alt/--fc-surface2 (now
         translucent via cardOpacity, see _applyThemeVars above) also
         gets backdrop-filter so it genuinely blurs what's behind it
         instead of just going see-through. Zero-cost for every existing
         theme - blur(0px) is a no-op. -webkit- prefix needed for Safari/
         iOS webviews. */
      .chore-card, .chore-column, .chore-col-header, .chore-col-body.drag-over,
      .cancel-btn, .chore-edit-btn, .chore-nudge-btn, .chore-reject-btn,
      .chore-rejected-badge, .detail-dep, .detail-notes, .detail-rejected-note,
      .detail-status-badge, .f-remind-opt, .goal-item, .goal-reject-btn,
      .kiosk-login-btn, .kiosk-login-pin-input, .kiosk-login-user-btn,
      .rewards-balance-row, .rewards-catalog-item, .rewards-toggle-btn,
      .rm-add-form, .rm-day-toggle, .rm-item-row, .routine-item-card,
      .routine-item-due, .routine-item-days, .routine-row, .routine-row-badge,
      .waiting-recur-toggle-btn, .weekday-btn {
        backdrop-filter: var(--fc-glass-filter, none);
        -webkit-backdrop-filter: var(--fc-glass-filter, none);
      }
      .chore-card.status-pending_verification { opacity: .85; }
      .waiting-approvals { margin: 0 12px 10px; border-radius: 12px; background: var(--fc-surface-alt); color: var(--fc-text); border: 1px solid var(--fc-border); }
      .waiting-approvals .wa-head { width: 100%; display: flex; align-items: center; justify-content: space-between; gap: 8px; background: none; border: 0; color: inherit; font: inherit; font-weight: 700; padding: 10px 12px; cursor: pointer; text-align: left; }
      .waiting-approvals .wa-list { padding: 0 8px 8px; display: flex; flex-direction: column; gap: 6px; }
      .waiting-approvals .wa-row { display: grid; grid-template-columns: minmax(60px, auto) 1fr auto auto; align-items: center; gap: 8px; padding: 8px; border-radius: 10px; background: var(--fc-card); }
      .waiting-approvals .wa-who { font-weight: 700; }
      .waiting-approvals .wa-what small { display: block; color: var(--fc-text-secondary); font-size: .82em; }
      .waiting-approvals .wa-btn { min-height: 36px; border-radius: 10px; border: 1px solid var(--fc-border); background: var(--fc-surface-alt); color: var(--fc-text); font: inherit; font-weight: 700; padding: 4px 10px; cursor: pointer; }
      .waiting-approvals .wa-yes { background: var(--fc-accent); color: var(--fc-accent-text); border-color: transparent; }
      @media (max-width: 520px) { .waiting-approvals .wa-row { grid-template-columns: 1fr auto auto; } .waiting-approvals .wa-who { grid-column: 1 / -1; } }
      .chore-card.status-approved { opacity: .55; }
      /* "Mark Chores Important" - the sort itself is in _sortChoresForColumn, this is
         just the visual marker: a red "!" ahead of the title, plus a thin
         red left border on the whole card so it's easy to spot scanning a
         column even when the title is truncated). */
      .chore-card.chore-important { border-left: 3px solid #c0392b; }
      .chore-important-badge { color: #c0392b; font-weight: 900; margin-right: 3px; }
      .chore-title { font-weight: 700; font-size: 14px; margin-bottom: 4px; }
      .chore-meta { display: flex; gap: 8px; font-size: 12px; color: var(--fc-text-secondary); flex-wrap: wrap; }
      .chore-actions { margin-top: 6px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
      /* Household ask, verbatim: "If there are so many chores on a list
         that they turn into a scrolling list, maybe we should have a more
         compact view." A per-device toggle (see _compactViewEnabled) that
         shrinks every card's own padding/font rather than hiding any
         chore - due date/streak/quantity stay, just smaller, so a long
         column shows noticeably more of itself per scroll without losing
         information. Scoped under .board.compact-view so a card's OWN
         status/important styling above still applies unchanged. */
      .board.compact-view .chore-card { padding: 5px 8px; border-radius: 8px; }
      .board.compact-view .chore-col-body { gap: 5px; padding: 6px; }
      .board.compact-view .chore-title { font-size: 12.5px; margin-bottom: 2px; }
      .board.compact-view .chore-meta { font-size: 10.5px; gap: 6px; }
      .board.compact-view .chore-actions { margin-top: 4px; gap: 4px; }
      .board.compact-view .chore-actions button { padding: 3px 7px; font-size: 11px; }
      .board.compact-view .chore-rejected-badge,
      .board.compact-view .chore-timer-live { font-size: 10.5px; padding: 2px 6px; }
      /* chore timers. Start reads as a secondary action next to
         Done (which stays primary - finishing early is always allowed);
         once running it's replaced by a live countdown chip, monospace-ish
         tabular figures so the seconds ticking down don't shift the layout
         under the cursor every second. */
      .chore-timer-start-btn { background: var(--fc-surface-alt) !important; color: var(--fc-accent2) !important; }
      .chore-timer-live { display: inline-flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 800; color: var(--fc-accent2); background: var(--fc-surface-alt); border-radius: 8px; padding: 4px 8px; font-variant-numeric: tabular-nums; }
      .chore-timer-cancel-btn { background: transparent !important; color: var(--fc-text-secondary) !important; padding: 4px 6px !important; }
      .chore-actions button { border: none; border-radius: 8px; padding: 5px 10px; font-size: 12px; font-weight: 700; cursor: pointer; background: var(--fc-accent2); color: #fff; }
      .chore-nudge-btn { background: var(--fc-surface-alt) !important; color: var(--fc-text) !important; }
      .chore-in-progress-btn { background: var(--fc-surface-alt) !important; color: var(--fc-text) !important; }
      .chore-in-progress-btn.is-active { background: var(--fc-accent2) !important; color: #fff !important; }
      .chore-edit-btn { background: var(--fc-surface-alt) !important; color: var(--fc-text) !important; }
      .chore-approve-btn { background: var(--fc-accent) !important; color: var(--fc-accent-text) !important; }
      .chore-reject-btn { background: var(--fc-surface-alt) !important; color: var(--fc-accent3) !important; }
      .chore-rejected-badge { display: inline-block; font-size: 11px; color: var(--fc-accent3); background: var(--fc-surface-alt); border-radius: 8px; padding: 2px 6px; margin-top: 4px; }
      .chore-pending-label, .chore-approved-label { font-size: 12px; color: var(--fc-text-secondary); }
      .modal-overlay { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.4); z-index: 1000; align-items: center; justify-content: center; }
      .modal-overlay.open { display: flex; }
      /* 2026.12.3 (#60): on a phone a pop-up starts below Home Assistant's top bar (--fh-modal-top, measured when it
         opens; 0 with no bar) and its X stays in reach while the pop-up scrolls. The full-screen viewers keep their own. */
      @media (max-width: 700px) {
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) { top: var(--fh-modal-top, 0px); }
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) > .modal-box { box-sizing: border-box; max-height: calc(100% - 24px); }
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) > .modal-box > .modal-close { position: sticky; top: 0; right: auto; float: right; margin: -8px -8px 4px 8px; z-index: 10; }
      }
      .modal-box { position: relative; background: var(--fc-bg); color: var(--fc-text); border-radius: 14px; padding: 18px; width: min(92vw, 480px); max-height: 85vh; overflow-y: auto; }
      /* "make the chores and rewards modals more similar to the add
         calendar and add reminder modal" (household's own words, full visual
         match) - this block ports the calendar card's Add Event modal design
         system (family-week-calendar-card.js's own .modal-close/.field/h2/
         .size-btn-row/.accordion-* rules - no shared module between the two
         cards, so this is its own independent copy of the same look, same
         convention as every other cross-card CSS port in this project) onto
         the EXISTING .modal-tab/.cancel-btn/.save-btn/.modal-actions class
         names below rather than renaming them, so none of the JS wiring that
         already queries those selectors has to change - only the visuals do. */
      .modal-close { position: absolute; top: 10px; right: 10px; width: 36px; height: 36px; border-radius: 50%; border: none; background: var(--fc-surface-alt); color: var(--fc-text); font-size: 18px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: var(--fc-shadow); }
      .modal-box h2 { margin: 0 26px 14px 0; font-size: 1.2em; color: var(--fc-text); }
      .modal-box h3 { margin: 0 26px 14px 0; font-size: 1.1em; color: var(--fc-text); }
      .modal-box label { display: block; margin: 8px 0; font-size: 13px; font-weight: 700; }
      .modal-box input, .modal-box select, .modal-box textarea { width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 13px; font-family: inherit; }
      .modal-box textarea { resize: vertical; }
      .modal-box fieldset { border: 1px solid var(--fc-border); border-radius: 8px; margin: 8px 0; }
      /* .field - calendar card's own field wrapper (label above input, on
         its own line, secondary-text colored) - used in place of the plain
         "label wraps input" pattern above wherever this redesign has
         converted a field over to it. */
      .field { margin-bottom: 14px; }
      .field label { display: block; font-size: 13px; font-weight: 600; color: var(--fc-text-secondary); margin-bottom: 5px; }
      .field input, .field select, .field textarea { width: 100%; box-sizing: border-box; font-size: 16px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-family: inherit; margin-top: 0; }
      .field textarea { resize: vertical; min-height: 60px; }
      /* .size-btn-row/.size-btn - calendar card's equal-width toggle-button
         row idiom, used here for binary/few-option fields the redesign has
         converted away from a raw checkbox or <select>. */
      .size-btn-row { display: flex; gap: 8px; flex-wrap: wrap; }
      .size-btn { flex: 1 1 auto; min-height: 44px; border-radius: 10px; border: 2px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 14px; font-weight: 700; cursor: pointer; box-shadow: var(--fc-shadow); }
      .size-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      /* Accordion pattern - same generic .accordion-toggle/.accordion-body/
         .accordion-chevron idiom as the calendar card's Settings panel and
         Grocy recipe viewer, reused here for "Advanced Settings" in place of
         the plain native <details>/<summary> this modal used before. */
      .accordion-toggle { width: 100%; display: flex; align-items: center; justify-content: space-between; background: var(--fc-surface-alt); border: none; border-radius: 10px; padding: 10px 12px; cursor: pointer; box-shadow: var(--fc-shadow); font-size: 13px; font-weight: 800; color: var(--fc-text); text-transform: uppercase; letter-spacing: 0.02em; margin-top: 8px; }
      .accordion-chevron { font-size: 12px; color: var(--fc-text-secondary); transition: transform 0.2s ease; }
      .accordion-toggle.open .accordion-chevron { transform: rotate(180deg); }
      .accordion-body { display: none; margin-top: 10px; }
      .accordion-body.open { display: block; }
      /* .remind-check-opt - pill-style checkbox row, same look as the
         calendar card's reminder-checkbox row. Chore/goal Important/No-
         approval/multi-assign checkboxes already used this class name
         without any matching CSS (they rendered as plain unstyled labels) -
         this is the first time it's actually styled here. */
      .remind-check-row { display: flex; flex-wrap: wrap; gap: 6px; }
      .remind-check-opt { display: flex; align-items: center; gap: 4px; padding: 5px 9px; border-radius: 12px; background: var(--fc-surface-alt); color: var(--fc-text); font-size: 12px; font-weight: 600; cursor: pointer; user-select: none; margin: 4px 0; }
      .remind-check-opt input { margin: 0; width: auto; }
      .modal-tabs { display: flex; gap: 8px; margin-bottom: 10px; }
      .modal-tab { flex: 1 1 0; min-height: 40px; padding: 8px 10px; border-radius: 10px; border: 2px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 13px; font-weight: 700; cursor: pointer; box-shadow: var(--fc-shadow); }
      .modal-tab.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .goal-pane[hidden], .chore-pane[hidden] { display: none; }
      .g-star-value-field, .g-reward-item-field { display: block; }
      .weekday-btn-row { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 4px; }
      .weekday-btn { border: 1px solid var(--fc-border); border-radius: 8px; padding: 6px 8px; font-size: 12px; font-weight: 700; background: var(--fc-card); color: var(--fc-text); cursor: pointer; }
      .weekday-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      /* the "Custom recurrence" panel revealed by picking
         "Custom..." in the Recurs preset dropdown - see _recurFieldsHtml's
         own comment. A left border + slight indent/tint, same visual
         language as an expanded accordion elsewhere in this card, so it
         reads as "extra detail tucked under the dropdown" rather than a
         separate, disconnected section of the form. */
      .f-recur-custom-panel { border-left: 3px solid var(--fc-border); padding-left: 10px; margin-top: 4px; margin-left: 2px; background: var(--fc-surface-alt); border-radius: 0 8px 8px 0; padding-top: 8px; padding-bottom: 8px; }
      /* "A specific week each month" schedule's own nth select +
         weekday row + "First weekend" shortcut - see _recurFieldsHtml's
         own comment. */
      .f-recur-monthly-field select { margin-bottom: 4px; }
      .recur-quickpick-btn { margin-top: 6px; border: 1px dashed var(--fc-border); border-radius: 8px; padding: 6px 10px; font-size: 12px; font-weight: 700; background: transparent; color: var(--fc-accent); cursor: pointer; }
      .recur-quickpick-btn:hover { background: var(--fc-surface-alt); }
      .f-remind-row { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 4px; }
      .f-remind-opt { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--fc-border); border-radius: 8px; padding: 6px 8px; font-size: 12px; font-weight: 700; background: var(--fc-card); color: var(--fc-text); cursor: pointer; margin: 0; }
      .f-remind-opt input { width: auto; margin: 0; }
      /* "Assign to multiple people" checkbox list - same visual
         pattern as .f-remind-row/.f-remind-opt just above (a wrapping row
         of pill checkboxes) rather than the tall native multi-select the
         Rotation group field below uses, since picking 2-3 people out of a
         short household member list reads better as checkboxes. */
      .f-assigned-multi-list { display: flex; gap: 4px; flex-wrap: wrap; margin-top: 4px; }
      .f-assigned-multi-list label { display: inline-flex; align-items: center; gap: 4px; border: 1px solid var(--fc-border); border-radius: 8px; padding: 6px 8px; font-size: 12px; font-weight: 700; background: var(--fc-card); color: var(--fc-text); cursor: pointer; margin: 0; }
      .f-assigned-multi-list input { width: auto; margin: 0; }
      /* Assignment mode buttons in place of the old dropdown - see
         the ASSIGNMENT_MODES const's own comment. Same flex-row-of-buttons
         idiom as .modal-tabs/.modal-tab just above, under its own class
         names since this row drives a hidden <select> (see _openCreateModal)
         rather than a .tab-pane. */
      .f-mode-btn-group { display: flex; gap: 6px; flex-wrap: wrap; }
      .f-mode-btn { flex: 1 1 0; min-width: 88px; min-height: 40px; padding: 8px 10px; border-radius: 10px; border: 2px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 12.5px; font-weight: 700; cursor: pointer; box-shadow: var(--fc-shadow); }
      .f-mode-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .f-mode-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      /* checkbox replaced with
         a 2-button toggle (Requires approval / Doesn't require approval).
         Deliberately its OWN class names (not .f-mode-btn-group/.f-mode-btn)
         even though the look is copied from that pattern - .f-mode-btn is
         also a test/query selector elsewhere (assignment-mode buttons) and
         sharing it would make both sets of buttons match the same
         querySelectorAll. See _approvalToggleHtml. Used in the create-chore
         modal, the edit-chore modal, and both Routine Library forms. */
      .approval-toggle-field { margin: 10px 0; }
      .approval-toggle-label { font-size: 12.5px; font-weight: 700; color: var(--fc-text-secondary); margin-bottom: 4px; }
      .approval-toggle-btn-group { display: flex; gap: 6px; flex-wrap: wrap; }
      .approval-toggle-btn { flex: 1 1 0; min-width: 88px; min-height: 40px; padding: 8px 10px; border-radius: 10px; border: 2px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 12.5px; font-weight: 700; cursor: pointer; box-shadow: var(--fc-shadow); }
      .approval-toggle-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .approval-toggle-btn:disabled { opacity: 0.5; cursor: not-allowed; }
      .f-multi-assign-toggle { display: flex; align-items: center; gap: 6px; }
      .f-multi-assign-toggle input { width: auto; margin: 0; }
      .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
      .modal-actions button { border: none; border-radius: 10px; padding: 10px 18px; font-size: 14px; font-weight: 700; cursor: pointer; box-shadow: var(--fc-shadow); }
      .save-btn { background: var(--fc-accent); color: var(--fc-accent-text); }
      .cancel-btn { background: var(--fc-surface-alt); color: var(--fc-text); }
      .form-error { color: var(--fc-accent3); font-size: 12px; margin-top: 6px; }
      /* Chore detail modal (click-a-card-for-info) */
      .detail-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
      .detail-status-badge { display: inline-block; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: .03em; color: var(--fc-text-secondary); background: var(--fc-surface-alt); border-radius: 8px; padding: 3px 8px; }
      .detail-close-btn { border: none; background: none; color: var(--fc-text-secondary); font-size: 16px; cursor: pointer; line-height: 1; padding: 4px; }
      .detail-title { margin: 8px 0 6px; font-size: 18px; font-weight: 800; }
      .detail-row { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 700; margin-bottom: 8px; }
      .detail-assignee-dot { width: 12px; height: 12px; border-radius: 50%; flex: 0 0 auto; }
      .detail-stats { display: flex; flex-wrap: wrap; gap: 8px 14px; font-size: 13px; color: var(--fc-text-secondary); font-weight: 700; margin-bottom: 8px; }
      .detail-recur { font-size: 12px; color: var(--fc-text-secondary); font-weight: 700; margin-bottom: 8px; }
      .detail-section-label { font-size: 11px; text-transform: uppercase; letter-spacing: .04em; color: var(--fc-text-secondary); font-weight: 800; margin: 10px 0 4px; }
      .detail-deps { display: flex; flex-wrap: wrap; gap: 6px; }
      .detail-dep { font-size: 12px; font-weight: 700; background: var(--fc-surface-alt); border-radius: 8px; padding: 3px 8px; }
      .detail-dep.met { color: var(--fc-accent2); }
      .detail-notes { font-size: 13px; line-height: 1.5; white-space: pre-wrap; background: var(--fc-card); border: 1px solid var(--fc-border); border-radius: 8px; padding: 10px; min-height: 20px; }
      .detail-notes.empty { color: var(--fc-text-secondary); font-style: italic; }
      .detail-rejected-note { font-size: 13px; line-height: 1.5; white-space: pre-wrap; background: var(--fc-card); border: 1px solid var(--fc-accent3); border-radius: 8px; padding: 10px; color: var(--fc-accent3); }
      /* Small screens (phones, and most wall tablets in portrait): the
         board was always a horizontally-scrolling row of columns, the
         usual kanban layout - fine on a wide dashboard, but on a narrow
         one it meant sideways scrolling to see anyone past the first
         column, with each column's own vertical scroll fighting the
         page's. Below this width the columns stack top-to-bottom instead
         and the board scrolls vertically as one list - the same
         breakpoint family-week-calendar-card.js already uses for its own
         mobile layout. */
      @media (max-width: 700px) {
        .board { flex-direction: column; overflow-x: hidden; overflow-y: auto; }
        .chore-column, .rewards-column { flex: 0 0 auto; min-width: 0; width: 100%; }
        .chore-col-body, .waiting-recur-col-body { overflow-y: visible; }
      }
      /* Gated on the choresConfettiOnComplete Settings
         field (off by default, same opt-in-cosmetic-feature convention as
         choresShowRewardsColumn/routinesEnabled) - see _fireConfetti.
         the actual .chore-confetti-overlay/-piece/@keyframes
         rules moved out of this shadow-root stylesheet into
         _confettiCss(), carried instead by _fireConfetti's own
         document.body-level portal - see that method's comment for why
         (Android app full-screen-overlay fix). Nothing here references
         them anymore; kept as a single source of truth in one place. */
    `;
  }
}

if (!customElements.get("family-hub-chores-card")) {
  customElements.define("family-hub-chores-card", FamilyHubChoresCard);
}

// dedicated editor element for getConfigElement above - same pattern as family-hub-goals-card.js's own editor
class FamilyHubChoresCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = config || {};
    this._render();
  }
  set hass(hass) {
    this._hass = hass;
    if (!this._peopleOptions && !this._peopleOptionsLoading && hass) this._fetchPeopleOptions();
    if (!this._themeOptions) this._fetchThemeOptions();
    else this._render();
  }
  // v1.168.63: household members for the "People on this card" list -
  // Family Hub members (memberUserIds) by name, fetched once.
  async _fetchPeopleOptions() {
    this._peopleOptionsLoading = true;
    // v1.168.66: "Just me" first - whoever is signed in (or PIN-logged-in
    // on a kiosk) at the time, instead of a fixed person.
    const options = [{ value: "me", label: "Just me (whoever is signed in)" }];
    try {
      const [usersRes, settingsRes] = await Promise.all([
        this._hass.connection.sendMessagePromise({ type: "family_hub/list_users" }).catch(() => null),
        this._hass.connection.sendMessagePromise({ type: "family_hub/get_settings" }).catch(() => null),
      ]);
      const users = (usersRes && Array.isArray(usersRes.users)) ? usersRes.users : [];
      const settings = (settingsRes && settingsRes.settings) || {};
      const members = Array.isArray(settings.memberUserIds) && settings.memberUserIds.length ? new Set(settings.memberUserIds) : null;
      users
        .filter((u) => u && u.id && (!members || members.has(u.id)))
        .forEach((u) => options.push({ value: u.id, label: u.name || u.id }));
        options.push({ value: "chore_bin", label: "Chore Bin" });
    } catch (e) {
      // leave the list empty - the option still works from YAML
    }
    // keep any already-chosen id visible even if it isn't a member any more,
    // so saving the editor never silently drops it
    ((this._config && Array.isArray(this._config.people)) ? this._config.people : []).forEach((id) => {
      if (!options.some((o) => o.value === id)) options.push({ value: id, label: id + " (not found)" });
    });
    this._peopleOptions = options;
    this._peopleOptionsLoading = false;
    this._render();
  }
  async _fetchThemeOptions() {
    this._themeOptions = [{ value: "", label: "Use device settings (default)" }];
    if (!this._hass) {
      this._render();
      return;
    }
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "theme_builder/list" });
      const custom = (result && Array.isArray(result.themes)) ? result.themes : [];
      custom.forEach((t) => {
        if (t && t.id) this._themeOptions.push({ value: t.id, label: "Theme Builder: " + (t.name || t.id) });
      });
    } catch (e) {
    }
    this._themeOptions.push({ value: "ha:__default__", label: "Home Assistant: Default" });
    const themes = (this._hass && this._hass.themes && this._hass.themes.themes) || {};
    Object.keys(themes)
      .filter((name) => name.indexOf("Theme Builder - ") !== 0)
      .sort((a, b) => a.localeCompare(b))
      .forEach((name) => this._themeOptions.push({ value: "ha:" + name, label: "Home Assistant: " + name }));
    this._render();
  }
  _schema() {
    return [
      { name: "title", selector: { text: {} } },
      {
        name: "fab_position",
        selector: { select: { mode: "dropdown", options: [
          { value: "dashboard", label: "Dashboard corner (default)" },
          { value: "card", label: "This card's own corner" },
        ] } },
      },
      {
        name: "people",
        selector: { select: { multiple: true, mode: "list", options: this._peopleOptions || [] } },
      },
      { name: "show_waiting_to_recur", selector: { boolean: {} } },
      {
        name: "layout",
        selector: { select: { mode: "dropdown", options: [
          { value: "columns", label: "Side by side (default)" },
          { value: "single", label: "One column at a time - swipe to switch" },
        ] } },
      },
      { name: "routines_expanded", selector: { boolean: {} } },
      { name: "kid_view", selector: { boolean: {} } },
      { name: "kid_view_grownups", selector: { boolean: {} } },
      { name: "show_stars", selector: { boolean: {} } },
      { name: "allow_star_requests", selector: { boolean: {} } },
      {
        name: "theme_override",
        selector: { select: { mode: "dropdown", options: this._themeOptions || [{ value: "", label: "Use device settings (default)" }] } },
      },
    ];
  }
  _render() {
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.addEventListener("value-changed", (e) => {
        e.stopPropagation();
        this._config = e.detail.value;
        this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: this._config }, bubbles: true, composed: true }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    // show_waiting_to_recur defaults ON (absent = on), so show it that way
    this._form.data = { show_waiting_to_recur: true, layout: "columns", show_stars: true, allow_star_requests: true, ...(this._config || {}) };
    this._form.schema = this._schema();
    this._form.computeLabel = (s) => (
      s.name === "title" ? "Title" :
      s.name === "fab_position" ? "+ button position" :
      s.name === "theme_override" ? "Theme" :
      s.name === "people" ? "People on this card" :
      s.name === "show_waiting_to_recur" ? "Show Waiting to Recur" :
      s.name === "layout" ? "Layout" :
      s.name === "routines_expanded" ? "Show routines open" :
      s.name === "kid_view" ? "Kid-friendly view" :
      s.name === "kid_view_grownups" ? "Kid-friendly view: show grown-ups like kids" :
      s.name === "show_stars" ? "Show star balance next to names" :
      s.name === "allow_star_requests" ? "Show \"Ask for stars\"" : undefined
    );
    this._form.computeHelper = (s) => (
      s.name === "people"
        ? "Only these people get a spot (and a name pill) on this card. \"Just me\" means whoever is signed in (on a kiosk, whoever logged in with their PIN). Leave everything unchecked to show everyone."
        : s.name === "kid_view"
        ? "Big picture tiles for each child, with their stars, streak and the reward they're saving for. People marked as a Child account get a column, everyone else goes in a small Grown-ups list. Turn this off for the full board."
        : s.name === "routines_expanded"
        ? "Each person's routine lists (morning, after school, bedtime) start open every time the page loads, so a wall board shows them without a tap. A list closed by hand stays closed until the page reloads."
        : s.name === "kid_view_grownups"
        ? "In the kid-friendly view, grown-ups get a big column of their own (tiles, stars, streak) like the children, instead of the small Grown-ups list."
        : s.name === "layout"
        ? "One column at a time suits phones and small tablets: swipe left or right (or tap the arrows) to move between people."
        : s.name === "theme_override"
        ? "Pin this one card to a specific theme, or leave on \"Use device settings\" to follow whatever this device/household normally shows."
        : undefined
    );
  }
}
if (!customElements.get("family-hub-chores-card-editor")) {
  customElements.define("family-hub-chores-card-editor", FamilyHubChoresCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "family-hub-chores-card")) {
  window.customCards.push({
    type: "family-hub-chores-card",
    name: "Family Hub Chores",
    description: "Full-screen chores board - one column per family member added to Family Hub plus a shared Chore Bin, drag-and-drop assignment, a creation form (and matching edit form for open chores) with sensor-trigger/rotation Advanced Settings, and one-click Nudge. Manage who's added to Family Hub and their permissions from the Family Hub calendar card's own Settings.",
  });
}
