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
// Family Hub My Pantry card - a household's stock at a glance, in two parts: a live Grocy Stock list (every product currently in stock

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

class FamilyHubPantryCard extends HTMLElement {
  static getStubConfig() {
    return { title: "My Pantry" };
  }
  // switched to getConfigElement (a real custom element) so the new theme_override field can offer a live-fetched theme list
  static getConfigElement() {
    return document.createElement("family-hub-pantry-card-editor");
  }
  setConfig(config) {
    this._config = {
      title: (config && config.title) || "My Pantry",
      theme_override: (config && typeof config.theme_override === "string") ? config.theme_override : "",
    };
    if (this._settingsCache === undefined) this._settingsCache = null;
    if (this._globalThemes === undefined) this._globalThemes = [];
    if (this._configured === undefined) this._configured = true;
    if (this._stock === undefined) this._stock = [];
    if (this._extras === undefined) this._extras = [];
    if (this._pickerProducts === undefined) this._pickerProducts = [];
    if (this._pickerUnits === undefined) this._pickerUnits = [];
    if (this._locations === undefined) this._locations = [];
    // full-CRUD pass - categories (Grocy's "product groups"), plus the toolbar's own live search/sort/filter state.
    if (this._categories === undefined) this._categories = [];
    if (this._searchQuery === undefined) this._searchQuery = "";
    if (this._sortBy === undefined) this._sortBy = "name";
    if (this._filterExpired === undefined) this._filterExpired = false;
    if (this._filterExpiring === undefined) this._filterExpiring = false;
    if (this._firstLoadPromise === undefined) this._firstLoadPromise = null;
    if (!this._built) this._build();
    this._render();
  }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    this._ensureTranslationsLoaded();
    if (first) this._firstLoadPromise = this._initFirstLoad();
  }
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
        console.warn("[family_hub] failed to load \"" + lang + "\" translations - staying on English fallback text", e);
      });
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
  async _initFirstLoad() {
    await Promise.all([this._fetchSettings(), this._fetchStock(), this._fetchExtras()]);
    // always fetched now - a per-card theme_override needs this
    // list regardless of the household's own useGlobalTheme setting.
    await this._fetchGlobalThemes();
    this._startPolling();
    // see this file's own copy of the window.__familyHubTimerAlarm singleton (below) for the full design note.
    this._subscribeAlarmEvents();
    this._render();
  }
  _myUserId() {
    return this._hass && this._hass.user ? this._hass.user.id : null;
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
  _startPolling() {
    if (this._interval) return;
    // 60s, slower than Goals' 20s - stock levels don't change nearly as often as chore/goal state
    this._interval = setInterval(() => {
      this._fetchStock();
      this._fetchExtras();
    }, 60 * 1000);
  }
  connectedCallback() {
    if (window.__familyHubEink) window.__familyHubEink.attach(this, Object.assign({}, { css: this.constructor.EINK_CSS || "" }));
    if (window.__familyHubModalScroll) window.__familyHubModalScroll.watch(this);
    if (this._hass && !this._interval) {
      if (this._firstLoadPromise) this._firstLoadPromise.then(() => this.isConnected && this._startPolling());
      else this._startPolling();
    }
  }
  disconnectedCallback() {
    if (window.__familyHubEink) window.__familyHubEink.detach(this);
    if (window.__familyHubModalScroll) window.__familyHubModalScroll.unwatch(this);
    if (this._interval) clearInterval(this._interval);
    this._interval = null;
  }
  getCardSize() {
    return 6;
  }
  getGridOptions() {
    return { columns: 8, min_columns: 6, max_columns: 12, min_rows: 6 };
  }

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
    return { theme: this._defaultTheme(), useGlobalTheme: true, globalThemeId: "slate" };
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
  // Shared by both the new per-card override branch and the existing
  // household-global branch below.
  _themeFromGlobalEntry(g) {
    const defaultTheme = this._defaultTheme();
    const colors = {};
    Object.keys(defaultTheme.colors).forEach((k) => {
      const v = g.colors && g.colors[k];
      colors[k] = typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v) ? v : defaultTheme.colors[k];
    });
    const cardOpacity = typeof g.cardOpacity === "number" ? g.cardOpacity : 100;
    const glassBlur = typeof g.glassBlur === "number" ? g.glassBlur : 0;
    return { colors, fontFamily: (typeof g.fontFamily === "string" && /^[\w\s,'"\-]{1,200}$/.test(g.fontFamily.trim()) ? g.fontFamily.trim() : ""), cardOpacity, glassBlur, background: g.background || null };
  }
  _resolveTheme(settings) {
    const local = settings.theme || this._defaultTheme();
    // a per-card-placement Theme override (from this card's own native "Edit Card" dialog) wins over this device's own override and the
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
  }
  async _fetchGlobalThemes() {
    let custom = [];
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "theme_builder/list" });
      custom = (result && Array.isArray(result.themes)) ? result.themes : [];
    } catch (e) {
      custom = [];
    }
    // also merge in every installed native Home Assistant theme.
    this._globalThemes = custom.concat(this._nativeHaThemeEntries());
    this._applyThemeVars();
  }
  // --- Native HA theme support (duplicated from family-week-calendar-
  // card.js's identical methods) ---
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
  _nativeHaThemeEntries() {
    const entries = [
      { id: "ha:__default__", name: "Default (Home Assistant)", colors: this._haVarsToBuilderColors(this._haDefaultCssVars()), native: true },
    ];
    const themes = (this._hass && this._hass.themes && this._hass.themes.themes) || {};
    Object.keys(themes)
      .filter((name) => name.indexOf("Theme Builder - ") !== 0)
      .sort((a, b) => a.localeCompare(b))
      .forEach((name) => {
        entries.push({ id: "ha:" + name, name: name, colors: this._haVarsToBuilderColors(this._haThemeCssVars(name)), native: true });
      });
    return entries;
  }
  async _fetchStock() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/get_pantry_stock" });
      this._configured = !!(result && result.configured);
      this._stock = (result && Array.isArray(result.stock)) ? result.stock : [];
    } catch (e) {
      // keep whatever we had
    }
    this._render();
  }
  async _fetchExtras() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/pantry_extras/list" });
      this._extras = (result && Array.isArray(result.extras)) ? result.extras : [];
    } catch (e) {
      // keep whatever we had
    }
    this._render();
  }
  async _fetchPickerData() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/get_pantry_picker_data" });
      this._pickerProducts = (result && Array.isArray(result.products)) ? result.products : [];
      this._pickerUnits = (result && Array.isArray(result.units)) ? result.units : [];
    } catch (e) {
      this._pickerProducts = [];
      this._pickerUnits = [];
    }
  }
  async _fetchLocations() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/get_grocy_locations" });
      this._locations = (result && Array.isArray(result.locations)) ? result.locations : [];
    } catch (e) {
      this._locations = [];
    }
  }
  async _fetchCategories() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/get_grocy_categories" });
      this._categories = (result && Array.isArray(result.categories)) ? result.categories : [];
    } catch (e) {
      this._categories = [];
    }
  }
  _esc(s) {
    const div = document.createElement("div");
    div.textContent = s == null ? "" : String(s);
    return div.innerHTML;
  }
  _escAttr(s) {
    return this._esc(s).replace(/"/g, "&quot;");
  }
  // Days-until display for a best-before date, mirroring the calendar card's own "expiring soon" framing so the two features read the same way
  _daysUntilLabel(dateStr) {
    if (!dateStr) return "";
    const days = this._daysUntil(dateStr);
    if (days < 0) return `<span class="expired">${this._t("pantry.expired_on", "Expired %date%", { date: this._esc(dateStr) })}</span>`;
    if (days === 0) return `<span class="expiring-soon">${this._t("pantry.expires_today", "Expires today")}</span>`;
    if (days === 1) return `<span class="expiring-soon">${this._t("pantry.expires_tomorrow", "Expires tomorrow")}</span>`;
    if (days <= 7) return `<span class="expiring-soon">${this._t("pantry.expires_in_days", "Expires in %days% days", { days })}</span>`;
    return this._t("pantry.expires_on", "Expires %date%", { date: this._esc(dateStr) });
  }
  // Plain integer days-until (negative once past) - the numeric half of _daysUntilLabel above
  _daysUntil(dateStr) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const d = new Date(dateStr + "T00:00:00");
    return Math.round((d - today) / 86400000);
  }

  _build() {
    this._built = true;
    // applied BEFORE attachShadow/the first innerHTML paint - see _applyCachedThemeVarsIfAny's own comment and window.__familyHub ThemeCache's
    this._applyCachedThemeVarsIfAny();
    this.attachShadow({ mode: "open" });
    const root = this.shadowRoot;
    // restyled to match the Chores/Rewards board's own chrome (see this card's own docstring at the top of the file)
    root.innerHTML = `
      <style>${this._css()}</style>
      <ha-card>
        <div class="header">
          <div class="title"></div>
          <div class="actions">
            <button type="button" class="add-stock-btn">&#65291; <span data-i18n="pantry.add_stock">Add stock</span></button>
          </div>
        </div>
        <div class="not-configured-hint" hidden data-i18n="pantry.not_configured_hint">
          Connect Grocy under Family Hub's Settings to track real stock here. Your "Also Tracking" list below still works either way.
        </div>
        <div class="toolbar">
          <input data-fh-placeholder="text.search_pantry" type="search" class="pantry-search" placeholder="${__fhT("text.search_pantry", "Search pantry...", null, "h")}">
          <select class="pantry-sort" title="Sort Grocy Stock by" data-i18n-title="pantry.sort_title">
            <option value="name" data-i18n="pantry.sort_name">Sort: Name</option>
            <option value="location" data-i18n="pantry.sort_location">Sort: Location</option>
            <option value="category" data-i18n="pantry.sort_category">Sort: Category</option>
            <option value="expiration" data-i18n="pantry.sort_expiration">Sort: Expiration</option>
          </select>
          <label class="filter-toggle"><input type="checkbox" class="filter-expired"> <span data-i18n="pantry.filter_expired">Expired</span></label>
          <label class="filter-toggle"><input type="checkbox" class="filter-expiring"> <span data-i18n="pantry.filter_expiring_soon">Expiring soon</span></label>
        </div>
        <div class="board">
          <div class="pantry-column stock-column">
            <div class="pantry-col-header" data-i18n="pantry.grocy_stock">Grocy Stock</div>
            <div class="pantry-col-body stock-list"></div>
          </div>
          <div class="pantry-column extras-column">
            <div class="pantry-col-header"><span data-i18n="pantry.also_tracking">Also Tracking</span> <span class="extras-hint" data-i18n="pantry.not_counted_in_grocy">(not counted in Grocy)</span></div>
            <div class="pantry-col-body extras-list"></div>
            <button type="button" class="add-extra-btn">&#65291; <span data-i18n="pantry.track_something_else">Track something else</span></button>
          </div>
        </div>
      </ha-card>
      <div class="modal-overlay add-stock-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay edit-stock-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay edit-product-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay extra-modal"><div class="modal-box"></div></div>
    `;
    this._root = root;
    root.querySelector(".title").textContent = this._config.title;
    root.querySelector(".add-stock-btn").addEventListener("click", () => this._openAddStockModal());
    root.querySelector(".add-extra-btn").addEventListener("click", () => this._openExtraModal(null));
    root.querySelectorAll(".modal-overlay").forEach((overlay) => {
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) overlay.classList.remove("open");
      });
    });
    root.querySelector(".stock-list").addEventListener("click", (e) => this._onStockListClick(e));
    root.querySelector(".extras-list").addEventListener("click", (e) => this._onExtrasListClick(e));
    // Toolbar: search/sort/filter are all pure client-side over whatever stock/extras this card already has loaded
    root.querySelector(".pantry-search").addEventListener("input", (e) => {
      this._searchQuery = e.target.value || "";
      this._render();
    });
    root.querySelector(".pantry-sort").addEventListener("change", (e) => {
      this._sortBy = e.target.value || "name";
      this._render();
    });
    root.querySelector(".filter-expired").addEventListener("change", (e) => {
      this._filterExpired = !!e.target.checked;
      this._render();
    });
    root.querySelector(".filter-expiring").addEventListener("change", (e) => {
      this._filterExpiring = !!e.target.checked;
      this._render();
    });
  }

  _onStockListClick(e) {
    const removeBtn = e.target.closest(".stock-remove-btn");
    const editBtn = e.target.closest(".stock-edit-btn");
    const editProductBtn = e.target.closest(".stock-editproduct-btn");
    if (removeBtn) return this._promptConsume(removeBtn.dataset.productId, removeBtn.dataset.name);
    if (editBtn) return this._openEditStockModal(editBtn.dataset.productId, editBtn.dataset.name);
    if (editProductBtn) return this._openEditProductModal(editProductBtn.dataset.productId, editProductBtn.dataset.name);
  }
  _onExtrasListClick(e) {
    const editBtn = e.target.closest(".extra-edit-btn");
    const deleteBtn = e.target.closest(".extra-delete-btn");
    if (editBtn) return this._openExtraModal(editBtn.dataset.id);
    if (deleteBtn) return this._deleteExtra(deleteBtn.dataset.id);
  }

  // --- Grocy Stock: add / remove / edit ------------------------------

  async _openAddStockModal() {
    await Promise.all([this._fetchPickerData(), this._fetchLocations()]);
    const overlay = this._root.querySelector(".add-stock-modal");
    const box = overlay.querySelector(".modal-box");
    const productOptions = this._pickerProducts.map((p) => `<option value="${p.id}">${this._esc(p.name)}</option>`).join("");
    const locationOptions = `<option value="">${this._t("pantry.product_default_location", "(product's default)")}</option>` + this._locations.map((l) => `<option value="${l.id}">${this._esc(l.name)}</option>`).join("");
    const unitOptions = this._pickerUnits.map((u) => `<option value="${u.id}">${this._esc(u.name)}</option>`).join("");
    box.innerHTML = `
      <h3>${this._t("pantry.add_stock_title", "Add stock")}</h3>
      <label class="existing-product-field">${this._t("pantry.product_label", "Product")}
        <select class="f-product">${productOptions}</select>
      </label>
      <label class="new-product-toggle"><input type="checkbox" class="f-new-product"> ${this._t("pantry.not_in_grocy_toggle", "This isn't in Grocy yet - add it as a new product")}</label>
      <div class="new-product-fields" hidden>
        <label>${this._t("pantry.new_product_name_label", "New product name")}<input data-fh-placeholder="text.e_g_canned_tomatoes" type="text" class="f-new-name" placeholder="${__fhT("text.e_g_canned_tomatoes", "e.g. Canned tomatoes", null, "h")}"></label>
        <label>${this._t("pantry.stock_unit_label", "Stock unit")}<select class="f-new-unit">${unitOptions}</select></label>
      </div>
      <label>${this._t("pantry.amount_label", "Amount")}<input type="number" class="f-amount" min="0" step="any" value="1"></label>
      <label>${this._t("pantry.location_label", "Location")}<select class="f-location">${locationOptions}</select></label>
      <label>${this._t("pantry.best_before_label", "Best-before date (optional)")}<input type="date" class="f-best-before"></label>
      <div class="modal-actions">
        <button class="cancel-btn">${this._t("common.cancel", "Cancel")}</button>
        <button class="save-btn">${this._t("common.add", "Add")}</button>
      </div>
      <div class="form-error"></div>
    `;
    const newToggle = box.querySelector(".f-new-product");
    const newFields = box.querySelector(".new-product-fields");
    const existingField = box.querySelector(".existing-product-field");
    newToggle.addEventListener("change", () => {
      newFields.hidden = !newToggle.checked;
      existingField.hidden = newToggle.checked;
    });
    box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".save-btn").addEventListener("click", () => this._submitAddStock(overlay, box));
    overlay.classList.add("open");
  }

  async _submitAddStock(overlay, box) {
    const errEl = box.querySelector(".form-error");
    errEl.textContent = "";
    const amount = parseFloat(box.querySelector(".f-amount").value);
    if (!(amount > 0)) {
      errEl.textContent = this._t("pantry.amount_must_be_positive", "Amount must be greater than 0.");
      return;
    }
    const locationVal = box.querySelector(".f-location").value;
    const bestBefore = box.querySelector(".f-best-before").value;
    let productId = box.querySelector(".f-product").value ? parseInt(box.querySelector(".f-product").value, 10) : null;

    if (box.querySelector(".f-new-product").checked) {
      const name = box.querySelector(".f-new-name").value.trim();
      const unitId = box.querySelector(".f-new-unit").value;
      if (!name) {
        errEl.textContent = this._t("pantry.new_product_needs_name", "The new product needs a name.");
        return;
      }
      if (!unitId || !locationVal) {
        errEl.textContent = this._t("pantry.new_product_needs_unit_and_location", "A new product needs both a stock unit and a location.");
        return;
      }
      try {
        const created = await this._hass.connection.sendMessagePromise({
          type: "family_hub/create_grocy_product", name, location_id: parseInt(locationVal, 10), qu_id: parseInt(unitId, 10),
        });
        if (!created || !created.success) {
          errEl.textContent = (created && created.error) || this._t("pantry.create_product_failed", "Couldn't create this product in Grocy.");
          return;
        }
        productId = created.product_id;
      } catch (e) {
        errEl.textContent = (e && e.message) || this._t("pantry.create_product_failed", "Couldn't create this product in Grocy.");
        return;
      }
    }
    if (!productId) {
      errEl.textContent = this._t("pantry.pick_product_or_new", "Pick a product (or add it as new).");
      return;
    }

    const payload = { type: "family_hub/pantry_add_stock", product_id: productId, amount };
    if (locationVal) payload.location_id = parseInt(locationVal, 10);
    if (bestBefore) payload.best_before_date = bestBefore;
    try {
      const result = await this._hass.connection.sendMessagePromise(payload);
      if (!result || !result.success) {
        errEl.textContent = (result && result.error) || this._t("pantry.add_stock_failed", "Couldn't add this stock.");
        return;
      }
    } catch (e) {
      errEl.textContent = (e && e.message) || this._t("pantry.add_stock_failed", "Couldn't add this stock.");
      return;
    }
    overlay.classList.remove("open");
    await this._fetchStock();
  }

  async _promptConsume(productId, name) {
    const raw = window.prompt(this._t("pantry.remove_how_much_prompt", 'Remove how much "%name%"?', { name }), "1");
    if (raw === null) return;
    const amount = parseFloat(raw);
    if (!(amount > 0)) return;
    try {
      await this._hass.connection.sendMessagePromise({
        type: "family_hub/pantry_consume_stock", product_id: parseInt(productId, 10), amount,
      });
    } catch (e) {
      // server already validated this - a stale click just no-ops
    }
    await this._fetchStock();
  }

  async _openEditStockModal(productId, name) {
    const overlay = this._root.querySelector(".edit-stock-modal");
    const box = overlay.querySelector(".modal-box");
    box.innerHTML = `<h3>${this._t("pantry.edit_name_title", "Edit %name%", { name: this._esc(name) })}</h3><div class="entries-loading">${this._t("pantry.loading", "Loading...")}</div>`;
    overlay.classList.add("open");
    const [entriesResult] = await Promise.all([
      this._hass.connection.sendMessagePromise({
        type: "family_hub/get_grocy_stock_entries", product_id: parseInt(productId, 10),
      }).catch(() => null),
      this._fetchLocations(),
    ]);
    const entries = (entriesResult && Array.isArray(entriesResult.entries)) ? entriesResult.entries : [];
    const locationOptions = `<option value="">${this._t("pantry.product_default_location", "(product's default)")}</option>` + this._locations.map((l) => `<option value="${l.id}">${this._esc(l.name)}</option>`).join("");
    // price/location per entry, alongside the original amount/ best-before
    const rowsHtml = entries.length
      ? entries
          .map(
            (en) => `
        <div class="entry-row" data-entry-id="${en.id}">
          <div class="entry-row-fields">
            <label>${this._t("pantry.amount_label", "Amount")}<input type="number" class="entry-amount" min="0" step="any" value="${en.amount}"></label>
            <label>${this._t("pantry.best_before_short_label", "Best before")}<input type="date" class="entry-best-before" value="${en.best_before_date || ""}"></label>
          </div>
          <div class="entry-row-fields">
            <label>${this._t("pantry.price_label", "Price")}<input type="number" class="entry-price" min="0" step="any" placeholder="e.g. 3.99" value="${en.price != null ? en.price : ""}"></label>
            <label>${this._t("pantry.location_label", "Location")}<select class="entry-location">${locationOptions}</select></label>
          </div>
        </div>`
          )
          .join("")
      : `<div class="empty-state">${this._t("pantry.no_entries_found", "No individual stock entries found.")}</div>`;
    box.innerHTML = `
      <h3>${this._t("pantry.edit_name_title", "Edit %name%", { name: this._esc(name) })}</h3>
      <div class="entries-list">${rowsHtml}</div>
      <div class="modal-actions">
        <button class="cancel-btn">${this._t("common.cancel", "Cancel")}</button>
        <button class="save-btn">${this._t("common.save", "Save")}</button>
      </div>
      <div class="form-error"></div>
    `;
    // Pre-select each entry's current location, if it has one.
    entries.forEach((en) => {
      if (en.location_id == null) return;
      const sel = box.querySelector(`.entry-row[data-entry-id="${en.id}"] .entry-location`);
      if (sel) sel.value = String(en.location_id);
    });
    box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".save-btn").addEventListener("click", () => this._submitEditStock(overlay, box));
  }

  async _submitEditStock(overlay, box) {
    const errEl = box.querySelector(".form-error");
    errEl.textContent = "";
    const rows = Array.from(box.querySelectorAll(".entry-row"));
    try {
      for (const row of rows) {
        const entryId = parseInt(row.dataset.entryId, 10);
        const amount = parseFloat(row.querySelector(".entry-amount").value);
        const bestBefore = row.querySelector(".entry-best-before").value || null;
        const priceRaw = row.querySelector(".entry-price").value;
        const locationRaw = row.querySelector(".entry-location").value;
        const payload = {
          type: "family_hub/update_grocy_stock_entry", entry_id: entryId, amount, best_before_date: bestBefore,
        };
        if (priceRaw !== "") payload.price = parseFloat(priceRaw);
        if (locationRaw !== "") payload.location_id = parseInt(locationRaw, 10);
        await this._hass.connection.sendMessagePromise(payload);
      }
    } catch (e) {
      errEl.textContent = (e && e.message) || this._t("pantry.save_entry_failed", "Couldn't save one of these entries.");
      return;
    }
    overlay.classList.remove("open");
    await this._fetchStock();
  }

  // -- Edit product (full CRUD on the Grocy product itself) ----------- Add/Read/Update/Delete on a product's own core fields (name, category

  async _openEditProductModal(productId, name) {
    const overlay = this._root.querySelector(".edit-product-modal");
    const box = overlay.querySelector(".modal-box");
    box.innerHTML = `<h3>${this._t("pantry.edit_product_title", "Edit product")}</h3><div class="entries-loading">${this._t("pantry.loading", "Loading...")}</div>`;
    overlay.classList.add("open");
    const [detailsResult] = await Promise.all([
      this._hass.connection.sendMessagePromise({
        type: "family_hub/get_grocy_product_details", product_id: parseInt(productId, 10),
      }).catch(() => null),
      this._fetchLocations(),
      this._fetchCategories(),
      this._fetchPickerData(),
    ]);
    const product = detailsResult && detailsResult.product;
    if (!product) {
      box.innerHTML = `<h3>${this._t("pantry.edit_product_title", "Edit product")}</h3><div class="empty-state">${this._t("pantry.load_product_failed", "Couldn't load this product's details.")}</div><div class="modal-actions"><button class="cancel-btn">${this._t("common.close", "Close")}</button></div>`;
      box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
      return;
    }
    const categoryOptions =
      `<option value="">${this._t("common.none", "None")}</option>` +
      this._categories.map((c) => `<option value="${c.id}">${this._esc(c.name)}</option>`).join("") +
      `<option value="__new__">${this._t("pantry.new_category_option", "+ New category...")}</option>`;
    const locationOptions =
      this._locations.map((l) => `<option value="${l.id}">${this._esc(l.name)}</option>`).join("") +
      `<option value="__new__">${this._t("pantry.new_location_option", "+ New location...")}</option>`;
    const unitOptions = this._pickerUnits.map((u) => `<option value="${u.id}">${this._esc(u.name)}</option>`).join("");
    box.innerHTML = `
      <h3>${this._t("pantry.edit_product_title", "Edit product")}</h3>
      <label>${this._t("pantry.name_label", "Name")}<input type="text" class="f-name" value="${this._escAttr(product.name)}"></label>
      <label>${this._t("pantry.category_label", "Category")}<select class="f-category">${categoryOptions}</select></label>
      <input data-fh-placeholder="text.new_category_name" type="text" class="f-new-category-name" hidden placeholder="${__fhT("text.new_category_name", "New category name", null, "h")}">
      <label>${this._t("pantry.location_label", "Location")}<select class="f-location">${locationOptions}</select></label>
      <input data-fh-placeholder="text.new_location_name" type="text" class="f-new-location-name" hidden placeholder="${__fhT("text.new_location_name", "New location name", null, "h")}">
      <label>${this._t("pantry.stock_unit_label", "Stock unit")}<select class="f-qu-stock">${unitOptions}</select></label>
      <label>${this._t("pantry.purchase_unit_label", "Purchase unit")}<select class="f-qu-purchase">${unitOptions}</select></label>
      <label>${this._t("pantry.min_stock_amount_label", "Min stock amount")}<input type="number" class="f-min-stock" min="0" step="any" value="${product.min_stock_amount || 0}"></label>
      <label>${this._t("pantry.description_label", "Description")}<textarea class="f-description" rows="2">${this._esc(product.description || "")}</textarea></label>
      <div class="modal-actions product-modal-actions">
        <button class="delete-btn">${this._t("pantry.delete_product_button", "Delete product")}</button>
        <button class="cancel-btn">${this._t("common.cancel", "Cancel")}</button>
        <button class="save-btn">${this._t("common.save", "Save")}</button>
      </div>
      <div class="form-error"></div>
    `;
    if (product.category_id != null || product.product_group_id != null) box.querySelector(".f-category").value = String(product.product_group_id);
    if (product.location_id != null) box.querySelector(".f-location").value = String(product.location_id);
    if (product.qu_id_stock != null) box.querySelector(".f-qu-stock").value = String(product.qu_id_stock);
    box.querySelector(".f-qu-purchase").value = String(product.qu_id_purchase != null ? product.qu_id_purchase : product.qu_id_stock);
    const categorySelect = box.querySelector(".f-category");
    const newCategoryInput = box.querySelector(".f-new-category-name");
    categorySelect.addEventListener("change", () => {
      newCategoryInput.hidden = categorySelect.value !== "__new__";
    });
    const locationSelect = box.querySelector(".f-location");
    const newLocationInput = box.querySelector(".f-new-location-name");
    locationSelect.addEventListener("change", () => {
      newLocationInput.hidden = locationSelect.value !== "__new__";
    });
    box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".save-btn").addEventListener("click", () => this._submitEditProduct(overlay, box, product.id));
    box.querySelector(".delete-btn").addEventListener("click", () => this._deleteProduct(overlay, box, product.id, product.name));
  }

  async _submitEditProduct(overlay, box, productId) {
    const errEl = box.querySelector(".form-error");
    errEl.textContent = "";
    const name = box.querySelector(".f-name").value.trim();
    if (!name) {
      errEl.textContent = this._t("pantry.product_needs_name", "This product needs a name.");
      return;
    }
    let categoryVal = box.querySelector(".f-category").value;
    let locationVal = box.querySelector(".f-location").value;

    try {
      if (categoryVal === "__new__") {
        const newName = box.querySelector(".f-new-category-name").value.trim();
        if (!newName) {
          errEl.textContent = this._t("pantry.new_category_needs_name", "Give the new category a name.");
          return;
        }
        const created = await this._hass.connection.sendMessagePromise({ type: "family_hub/create_grocy_category", name: newName });
        if (!created || !created.success) {
          errEl.textContent = (created && created.error) || this._t("pantry.create_category_failed", "Couldn't create this category.");
          return;
        }
        categoryVal = String(created.category.id);
      }
      if (locationVal === "__new__") {
        const newName = box.querySelector(".f-new-location-name").value.trim();
        if (!newName) {
          errEl.textContent = this._t("pantry.new_location_needs_name", "Give the new location a name.");
          return;
        }
        const created = await this._hass.connection.sendMessagePromise({ type: "family_hub/create_grocy_location", name: newName });
        if (!created || !created.success) {
          errEl.textContent = (created && created.error) || this._t("pantry.create_location_failed", "Couldn't create this location.");
          return;
        }
        locationVal = String(created.location.id);
      }
      if (!locationVal) {
        errEl.textContent = this._t("pantry.pick_location", "Pick a location.");
        return;
      }
      const payload = {
        type: "family_hub/update_grocy_product",
        product_id: productId,
        name,
        location_id: parseInt(locationVal, 10),
        qu_id_stock: parseInt(box.querySelector(".f-qu-stock").value, 10),
        qu_id_purchase: parseInt(box.querySelector(".f-qu-purchase").value, 10),
        product_group_id: categoryVal ? parseInt(categoryVal, 10) : null,
        min_stock_amount: parseFloat(box.querySelector(".f-min-stock").value) || 0,
        description: box.querySelector(".f-description").value.trim(),
      };
      const result = await this._hass.connection.sendMessagePromise(payload);
      if (!result || !result.success) {
        errEl.textContent = (result && result.error) || this._t("pantry.save_product_failed", "Couldn't save this product.");
        return;
      }
    } catch (e) {
      errEl.textContent = (e && e.message) || this._t("pantry.save_product_failed", "Couldn't save this product.");
      return;
    }
    overlay.classList.remove("open");
    await this._fetchStock();
  }

  async _deleteProduct(overlay, box, productId, name) {
    if (!window.confirm(this._t("pantry.delete_product_confirm", 'Delete "%name%" from Grocy entirely? This can\'t be undone.', { name }))) return;
    const errEl = box.querySelector(".form-error");
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/delete_grocy_product", product_id: productId });
      if (!result || !result.success) {
        errEl.textContent = (result && result.error) || this._t("pantry.delete_product_in_use", "Couldn't delete this product - it may still be used elsewhere in Grocy (a recipe, a shopping list, etc.).");
        return;
      }
    } catch (e) {
      errEl.textContent = (e && e.message) || this._t("pantry.delete_product_failed", "Couldn't delete this product.");
      return;
    }
    overlay.classList.remove("open");
    await this._fetchStock();
  }

  // --- Also Tracking (extras) ------------------------------------------

  _openExtraModal(extraId) {
    const extra = extraId ? this._extras.find((x) => x.id === extraId) : null;
    const overlay = this._root.querySelector(".extra-modal");
    const box = overlay.querySelector(".modal-box");
    box.innerHTML = `
      <h3>${extra ? this._t("pantry.edit_item_title", "Edit item") : this._t("pantry.track_something_else", "Track something else")}</h3>
      <label>${this._t("pantry.name_label", "Name")}<input data-fh-placeholder="text.e_g_paper_towels_garage_backup" type="text" class="f-name" value="${extra ? this._escAttr(extra.name) : ""}" placeholder="${__fhT("text.e_g_paper_towels_garage_backup", "e.g. Paper towels (garage backup)", null, "h")}"></label>
      <label>${this._t("pantry.quantity_label", "Quantity")}<input data-fh-placeholder="text.e_g_2_rolls" type="text" class="f-quantity" value="${extra ? this._escAttr(extra.quantity || "") : ""}" placeholder="${__fhT("text.e_g_2_rolls", "e.g. 2 rolls", null, "h")}"></label>
      <label>${this._t("pantry.location_label", "Location")}<input data-fh-placeholder="text.e_g_garage_shelf" type="text" class="f-location" value="${extra ? this._escAttr(extra.location || "") : ""}" placeholder="${__fhT("text.e_g_garage_shelf", "e.g. Garage shelf", null, "h")}"></label>
      <label>${this._t("pantry.expiration_date_label", "Expiration date (optional)")}<input type="date" class="f-expiration" value="${extra && extra.expiration_date ? extra.expiration_date : ""}"></label>
      <label>${this._t("pantry.notes_label", "Notes")}<textarea class="f-notes" rows="2">${extra ? this._esc(extra.notes || "") : ""}</textarea></label>
      <div class="modal-actions">
        <button class="cancel-btn">${this._t("common.cancel", "Cancel")}</button>
        <button class="save-btn">${this._t("common.save", "Save")}</button>
      </div>
      <div class="form-error"></div>
    `;
    box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".save-btn").addEventListener("click", () => this._submitExtra(overlay, box, extraId));
    overlay.classList.add("open");
  }

  async _submitExtra(overlay, box, extraId) {
    const errEl = box.querySelector(".form-error");
    errEl.textContent = "";
    const name = box.querySelector(".f-name").value.trim();
    if (!name) {
      errEl.textContent = this._t("pantry.extra_needs_name", "This item needs a name.");
      return;
    }
    const payload = {
      type: extraId ? "family_hub/pantry_extras/update" : "family_hub/pantry_extras/create",
      name,
      quantity: box.querySelector(".f-quantity").value.trim(),
      location: box.querySelector(".f-location").value.trim(),
      expiration_date: box.querySelector(".f-expiration").value || null,
      notes: box.querySelector(".f-notes").value.trim(),
    };
    if (extraId) payload.extra_id = extraId;
    try {
      await this._hass.connection.sendMessagePromise(payload);
    } catch (e) {
      errEl.textContent = (e && e.message) || this._t("pantry.save_extra_failed", "Couldn't save this item.");
      return;
    }
    overlay.classList.remove("open");
    await this._fetchExtras();
  }

  async _deleteExtra(extraId) {
    if (!window.confirm(this._t("pantry.stop_tracking_confirm", "Stop tracking this item?"))) return;
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/pantry_extras/delete", extra_id: extraId });
    } catch (e) {
    }
    await this._fetchExtras();
  }

  // --- Rendering ----------------------------------------------------------

  _stockRowHtml(item) {
    const bestBeforeHtml = item.best_before_date ? `<div class="stock-expiry">${this._daysUntilLabel(item.best_before_date)}</div>` : "";
    const badgeBits = [];
    if (item.location_name) badgeBits.push(`<span class="stock-badge">${this._esc(item.location_name)}</span>`);
    if (item.category_name) badgeBits.push(`<span class="stock-badge">${this._esc(item.category_name)}</span>`);
    if (item.low_stock) badgeBits.push(`<span class="stock-badge low-stock-badge">${this._t("pantry.low_stock_badge", "Low stock")}</span>`);
    const badgesHtml = badgeBits.length ? `<div class="stock-badges">${badgeBits.join("")}</div>` : "";
    const unitHtml = item.unit_name ? ` ${this._esc(item.unit_name)}` : "";
    return `
      <div class="stock-row" data-product-id="${item.product_id}">
        <div class="stock-info">
          <div class="stock-name">${this._esc(item.name)}</div>
          ${badgesHtml}
          ${bestBeforeHtml}
        </div>
        <div class="stock-amount">${item.amount}${unitHtml}</div>
        <div class="stock-actions">
          <button class="stock-editproduct-btn" data-product-id="${item.product_id}" data-name="${this._escAttr(item.name)}" title="${this._escAttr(this._t("pantry.edit_product_title", "Edit product"))}">&#9881;&#65039;</button>
          <button class="stock-edit-btn" data-product-id="${item.product_id}" data-name="${this._escAttr(item.name)}" title="${this._escAttr(this._t("pantry.edit_entries_button_title", "Edit entries"))}">&#9999;&#65039;</button>
          <button class="stock-remove-btn" data-product-id="${item.product_id}" data-name="${this._escAttr(item.name)}" title="${this._escAttr(this._t("pantry.remove_stock_button_title", "Remove stock"))}">&minus;</button>
        </div>
      </div>
    `;
  }

  _extraRowHtml(extra) {
    const expiryHtml = extra.expiration_date ? `<div class="stock-expiry">${this._daysUntilLabel(extra.expiration_date)}</div>` : "";
    const metaBits = [extra.quantity, extra.location].filter((x) => x).map((x) => this._esc(x));
    const metaHtml = metaBits.length ? `<div class="extra-meta">${metaBits.join(" &middot; ")}</div>` : "";
    const notesHtml = extra.notes ? `<div class="extra-notes">${this._esc(extra.notes)}</div>` : "";
    return `
      <div class="extra-row" data-id="${extra.id}">
        <div class="stock-info">
          <div class="stock-name">${this._esc(extra.name)}</div>
          ${metaHtml}
          ${notesHtml}
          ${expiryHtml}
        </div>
        <div class="stock-actions">
          <button class="extra-edit-btn" data-id="${extra.id}" title="${this._escAttr(this._t("common.edit", "Edit"))}">&#9999;&#65039;</button>
          <button class="extra-delete-btn" data-id="${extra.id}" title="${this._escAttr(this._t("pantry.stop_tracking_button_title", "Stop tracking"))}">&times;</button>
        </div>
      </div>
    `;
  }

  // the toolbar's search/sort/expired/expiring-soon controls, all applied client-side over whatever this._stock already holds
  _visibleStock() {
    const query = this._searchQuery.trim().toLowerCase();
    let items = this._stock.filter((it) => {
      if (query && !it.name.toLowerCase().includes(query)) return false;
      if (this._filterExpired || this._filterExpiring) {
        if (!it.best_before_date) return false;
        const days = this._daysUntil(it.best_before_date);
        const isExpired = days < 0;
        const isExpiringSoon = days >= 0 && days <= 7;
        if (this._filterExpired && this._filterExpiring) {
          if (!isExpired && !isExpiringSoon) return false;
        } else if (this._filterExpired) {
          if (!isExpired) return false;
        } else if (this._filterExpiring) {
          if (!isExpiringSoon) return false;
        }
      }
      return true;
    });
    items = items.slice();
    if (this._sortBy === "location") {
      items.sort((a, b) => (a.location_name || "￿").localeCompare(b.location_name || "￿") || a.name.localeCompare(b.name));
    } else if (this._sortBy === "category") {
      items.sort((a, b) => (a.category_name || "￿").localeCompare(b.category_name || "￿") || a.name.localeCompare(b.name));
    } else if (this._sortBy === "expiration") {
      items.sort((a, b) => {
        if (!a.best_before_date && !b.best_before_date) return a.name.localeCompare(b.name);
        if (!a.best_before_date) return 1;
        if (!b.best_before_date) return -1;
        return a.best_before_date.localeCompare(b.best_before_date) || a.name.localeCompare(b.name);
      });
    } else {
      items.sort((a, b) => a.name.localeCompare(b.name));
    }
    return items;
  }

  _render() {
    if (!this._root) return;
    this._root.querySelector(".not-configured-hint").hidden = this._configured;
    this._root.querySelector(".add-stock-btn").hidden = !this._configured;
    const stockList = this._root.querySelector(".stock-list");
    if (!this._configured) {
      stockList.innerHTML = "";
    } else {
      const visible = this._visibleStock();
      if (!this._stock.length) {
        stockList.innerHTML = `<div class="empty-state">${this._t("pantry.empty_stock", 'Nothing in stock yet - use "Add stock" above.')}</div>`;
      } else if (!visible.length) {
        stockList.innerHTML = `<div class="empty-state">${this._t("pantry.empty_stock_filtered", "Nothing matches your search/filters.")}</div>`;
      } else {
        stockList.innerHTML = visible.map((it) => this._stockRowHtml(it)).join("");
      }
    }
    const extrasList = this._root.querySelector(".extras-list");
    const query = this._searchQuery.trim().toLowerCase();
    const visibleExtras = this._extras
      .filter((ex) => !query || ex.name.toLowerCase().includes(query))
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name));
    extrasList.innerHTML = visibleExtras.length
      ? visibleExtras.map((ex) => this._extraRowHtml(ex)).join("")
      : `<div class="empty-state">${this._extras.length ? this._t("pantry.empty_extras_filtered", "Nothing matches your search.") : this._t("pantry.empty_extras", "Nothing else being tracked.")}</div>`;
  }

  _css() {
    return `
      :host { display: block; font-family: var(--fc-font-family, 'Varela Round', sans-serif); }
      /* matches the Chores/Rewards board's own ha-card chrome
         pixel-for-pixel (same padding/flex/overflow rules) so Pantry reads
         as another full board alongside them rather than a small stacked
         card - see family-hub-chores-card.js's own ha-card/.header/.board
         rules, which these are copied from. */
      ha-card { background: var(--fc-bg); background-image: var(--fc-bg-overlay-image, none), var(--fc-bg-image, none); background-size: cover, var(--fc-bg-size, cover); background-position: center, var(--fc-bg-position, center); color: var(--fc-text); padding: 12px; height: 100%; box-sizing: border-box; display: flex; flex-direction: column; overflow: hidden; }
      .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; gap: 8px; }
      .title { font-size: 18px; font-weight: 800; }
      .actions { display: flex; align-items: center; gap: 8px; }
      .add-stock-btn, .add-extra-btn { border: none; border-radius: 12px; padding: 10px 16px; font-size: 14px; font-weight: 700; cursor: pointer; background: var(--fc-accent); color: var(--fc-accent-text); }
      .add-extra-btn { margin: 10px; }
      .not-configured-hint { font-size: 12px; color: var(--fc-text-secondary); background: var(--fc-surface-alt); border-radius: 10px; padding: 8px 10px; margin-bottom: 10px; }
      .not-configured-hint[hidden] { display: none; }
      /* full-CRUD pass - search/sort/filter toolbar, sitting
         between the header and the board same as it would on any list
         view. Wraps to multiple lines on a narrow dashboard rather than
         needing its own breakpoint. */
      .toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
      .pantry-search { flex: 1 1 160px; min-width: 120px; box-sizing: border-box; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 13px; font-family: inherit; }
      .pantry-sort { padding: 8px 10px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 13px; font-family: inherit; }
      .filter-toggle { display: flex; align-items: center; gap: 4px; font-size: 12px; font-weight: 700; white-space: nowrap; }
      .filter-toggle input { width: auto; margin: 0; }
      /* Same board-of-columns shape as the Chores/Rewards board (see
         .board/.chore-column/.chore-col-header there) - Grocy Stock and
         Also Tracking sit side by side on a wide dashboard and stack
         top-to-bottom below the same 700px breakpoint those cards use. */
      .board { flex: 1; display: flex; gap: 10px; overflow-x: auto; overflow-y: hidden; }
      .pantry-column { flex: 1 0 300px; min-width: 300px; display: flex; flex-direction: column; background: var(--fc-card); border: 1px solid var(--fc-border); border-radius: 10px; box-shadow: var(--fc-shadow, 0 2px 5px rgba(0,0,0,0.08)); overflow: hidden; }
      .pantry-col-header { display: flex; align-items: center; gap: 6px; padding: 12px; font-weight: 800; font-size: 15px; background: var(--fc-surface-alt); border-bottom: 3px solid var(--fc-border); }
      .extras-hint { text-transform: none; font-weight: 400; letter-spacing: 0; font-size: 12px; }
      .pantry-col-body { flex: 1; overflow-y: auto; padding: 10px; display: flex; flex-direction: column; gap: 8px; }
      .empty-state { font-size: 13px; color: var(--fc-text-secondary); padding: 10px 4px; }
      .stock-row, .extra-row { display: flex; align-items: center; gap: 10px; background: var(--fc-surface2, var(--fc-bg)); border-radius: 12px; padding: 12px 14px; box-shadow: var(--fc-shadow, 0 2px 5px rgba(0,0,0,0.08)); }
      /* "Liquid glass" support, same convention as
         family-week-calendar-card.js - see that file's own comment on its
         backdrop-filter rule for the full reasoning. Zero-cost for every
         existing theme (blur(0px) is a no-op); -webkit- prefix needed for
         Safari/iOS webviews. */
      .stock-row, .extra-row, .cancel-btn, .not-configured-hint {
        backdrop-filter: var(--fc-glass-filter, none);
        -webkit-backdrop-filter: var(--fc-glass-filter, none);
      }
      .stock-info { flex: 1; min-width: 0; }
      .stock-name { font-weight: 700; font-size: 14px; }
      .stock-expiry { font-size: 12px; color: var(--fc-text-secondary); }
      .stock-expiry .expiring-soon { color: var(--fc-accent3); font-weight: 700; }
      .stock-expiry .expired { color: var(--fc-accent3); font-weight: 800; }
      .extra-meta, .extra-notes { font-size: 12px; color: var(--fc-text-secondary); }
      /* location/category/low-stock badges on a stock row. */
      .stock-badges { display: flex; flex-wrap: wrap; gap: 4px; margin: 3px 0; }
      .stock-badge { font-size: 11px; font-weight: 700; padding: 2px 7px; border-radius: 8px; background: var(--fc-surface-alt); color: var(--fc-text-secondary); }
      .low-stock-badge { background: var(--fc-accent3); color: #fff; }
      .stock-amount { font-weight: 800; font-size: 15px; color: var(--fc-accent2); min-width: 2em; text-align: right; }
      .stock-actions { display: flex; gap: 6px; }
      .stock-actions button { border: none; border-radius: 10px; width: 34px; height: 34px; font-size: 16px; cursor: pointer; background: var(--fc-surface-alt); color: var(--fc-text); }
      .modal-overlay { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.4); z-index: 1000; align-items: center; justify-content: center; }
      .modal-overlay.open { display: flex; }
      /* 2026.12.3 (#60): on a phone a pop-up starts below Home Assistant's top bar (--fh-modal-top, measured when it
         opens; 0 with no bar) and its X stays in reach while the pop-up scrolls. The full-screen viewers keep their own. */
      @media (max-width: 700px) {
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) { top: var(--fh-modal-top, 0px); }
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) > .modal-box { box-sizing: border-box; max-height: calc(100% - 24px); }
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) > .modal-box > .modal-close { position: sticky; top: 0; right: auto; float: right; margin: -8px -8px 4px 8px; z-index: 10; }
      }
      .modal-box { background: var(--fc-bg); color: var(--fc-text); border-radius: 14px; padding: 18px; width: min(90vw, 420px); max-height: 85vh; overflow-y: auto; }
      .modal-box label { display: block; margin: 8px 0; font-size: 13px; font-weight: 700; }
      .modal-box input, .modal-box select, .modal-box textarea { width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 13px; font-family: inherit; }
      .modal-box textarea { resize: vertical; }
      .new-product-toggle { display: flex; align-items: center; gap: 6px; font-weight: 400; }
      .new-product-toggle input { width: auto; margin: 0; }
      .new-product-fields[hidden], .existing-product-field[hidden] { display: none; }
      .entries-list { display: flex; flex-direction: column; gap: 10px; margin: 10px 0; }
      /* each stock entry now edits amount+best-before AND
         price+location, so a row is two label/input pairs stacked instead
         of the original two bare inputs side by side. */
      .entry-row { display: flex; flex-direction: column; gap: 6px; padding-bottom: 8px; border-bottom: 1px solid var(--fc-border); }
      .entry-row:last-child { border-bottom: none; padding-bottom: 0; }
      .entry-row-fields { display: flex; gap: 8px; }
      .entry-row-fields label { flex: 1; margin: 0; font-size: 11px; font-weight: 700; }
      .entries-loading { font-size: 12px; color: var(--fc-text-secondary); padding: 10px 0; }
      .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; }
      .modal-actions button { border: none; border-radius: 10px; padding: 8px 16px; font-weight: 700; cursor: pointer; }
      .save-btn { background: var(--fc-accent); color: var(--fc-accent-text); }
      .cancel-btn { background: var(--fc-surface-alt); color: var(--fc-text); }
      /* the Edit Product modal's Delete button sits at the far
         left of the same .modal-actions row, visually separated from
         Cancel/Save by margin-right: auto so a household never mistakes
         it for a third "confirm" option next to Save. */
      .product-modal-actions { justify-content: flex-start; }
      .product-modal-actions .delete-btn { margin-right: auto; background: transparent; color: var(--fc-accent3); box-shadow: none; }
      .form-error { color: var(--fc-accent3); font-size: 12px; margin-top: 6px; }
      /* Same breakpoint family-hub-chores-card.js/family-week-calendar-card.js
         already use for their own board - stack top-to-bottom instead of a
         horizontally-scrolling row once the dashboard is this narrow. */
      @media (max-width: 700px) {
        .board { flex-direction: column; overflow-x: hidden; overflow-y: auto; }
        .pantry-column { flex: 0 0 auto; min-width: 0; width: 100%; }
        .pantry-col-body { overflow-y: visible; }
      }
    `;
  }
}

customElements.define("family-hub-pantry-card", FamilyHubPantryCard);

// native "Edit Card" config editor - a thin wrapper around Home Assistant's own <ha-form>
class FamilyHubPantryCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = config || {};
    this._render();
  }
  set hass(hass) {
    this._hass = hass;
    if (!this._themeOptions) this._fetchThemeOptions();
    else this._render();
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
      { name: "theme_override", selector: { select: { mode: "dropdown", options: this._themeOptions || [{ value: "", label: "Use device settings (default)" }] } } },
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
    this._form.data = this._config || {};
    this._form.schema = this._schema();
    this._form.computeLabel = (s) => (s.name === "title" ? "Title" : s.name === "theme_override" ? "Theme" : undefined);
    this._form.computeHelper = (s) => (
      s.name === "theme_override"
        ? "Pin this one card to a specific theme, or leave on \"Use device settings\" to follow whatever this device/household normally shows."
        : undefined
    );
  }
}
if (!customElements.get("family-hub-pantry-card-editor")) {
  customElements.define("family-hub-pantry-card-editor", FamilyHubPantryCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "family-hub-pantry-card")) {
  window.customCards.push({
    type: "family-hub-pantry-card",
    name: "Family Hub My Pantry",
    description: "Household stock at a glance - live Grocy stock plus a separate list for items you're tracking without counting toward Grocy's own totals.",
  });
}
