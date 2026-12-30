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

// Star economy ledger: every household member's star balance, a browsable reward catalog with a one-click claim flow (instant self-serve
const PALETTE = ["#a9c6c2", "#dba99c", "#d9bf7e", "#a8bd93", "#b9a7c9", "#cf8f6c", "#a89a83"];

// A small, self-contained emoji grid (no external picker library
const REWARD_ICON_CATEGORIES = [
  { label: "Treats & Food", emojis: ["🍦", "🍩", "🍿", "🧁", "🍕", "🍪", "🍔", "🍟", "🧃", "🍫", "🍉", "🍎", "🥤", "🍰"] },
  { label: "Screens & Games", emojis: ["🎮", "🎬", "📱", "🎧", "💻", "📺", "🕹️", "🎵", "🎲", "🧩"] },
  { label: "Toys & Fun Stuff", emojis: ["🧸", "🎁", "🎨", "🚲", "🎫", "🛏️", "👟", "🎒", "🪁", "🖍️"] },
  { label: "Outings & Activities", emojis: ["🎪", "🏊", "🎳", "🎡", "🏕️", "🎣", "⚽", "🏀", "🎿", "🛹", "🎤"] },
  { label: "Money & Prizes", emojis: ["💵", "💰", "🏦", "💳", "🎟️"] },
  { label: "Achievement & Fun", emojis: ["⭐", "🏆", "🥇", "🎉", "👑", "💎", "🎯", "🚀"] },
];
const REWARD_ICON_CHOICES = REWARD_ICON_CATEGORIES.reduce((all, cat) => all.concat(cat.emojis), []);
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

// One-tap common amounts for the Manage Stars modal, same idea
// as family-hub-active-timers-card.js's TIMER_PRESETS.
const MANAGE_STARS_PRESETS = [1, 5, 10];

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

class FamilyHubRewardsCard extends HTMLElement {
  // 2026.11.1.16: this card's own e-ink styling, on top of the shared kit (FH-EINK)
  static get EINK_CSS() {
    return `
:host([eink]) .balance-card { border-color: #000 !important; background: #fff !important; }
:host([eink]) .balance-dot { width: 14px; height: 14px; }
:host([eink]) .catalog-item, :host([eink]) .reward-item { background: #fff !important; border: 2px solid #000 !important; }
`;
  }
  static getStubConfig() {
    return { title: "Rewards" };
  }
  // switched to getConfigElement (a real custom element) so the Theme picker below can list live Theme Builder + native HA themes
  static getConfigElement() {
    return document.createElement("family-hub-rewards-card-editor");
  }
  // see family-hub-chores-card.js's identical setConfig/ _registerFabCoordinator comment for the full "dashboard" vs "card" design note
  setConfig(config) {
    this._config = {
      title: (config && config.title) || "Rewards",
      fab_position: config && config.fab_position === "card" ? "card" : "dashboard",
      // GitHub #43 - see _addButtonHidden
      hide_add_button: config ? config.hide_add_button : undefined,
      theme_override: (config && typeof config.theme_override === "string") ? config.theme_override : "",
      // which people this card shows at all (Home Assistant user ids, picked in the card editor's "People on this card" list).
      people: Array.isArray(config && config.people) ? config.people.filter((id) => typeof id === "string" && id) : [],
      // 2026.11.1: a star jar and picture shop for one child at a time (the card setting decides; no switching on screen)
      kid_view: !!(config && config.kid_view),
    };
    this._registerFabCoordinator();
    if (this._settingsCache === undefined) this._settingsCache = null;
    if (this._globalThemes === undefined) this._globalThemes = [];
    if (this._users === undefined) this._users = [];
    if (this._balances === undefined) this._balances = {};
    if (this._catalog === undefined) this._catalog = [];
    if (this._redemptions === undefined) this._redemptions = [];
    // pending reward suggestions from someone without pricing authority
    if (this._suggestions === undefined) this._suggestions = [];
    // {user_id: {item_id: amount}} for "banked" redeem_mode rewards (see const.py's REWARD_REDEEM_MODES docstring)
    if (this._banks === undefined) this._banks = {};
    if (this._bankUsages === undefined) this._bankUsages = [];
    // On-demand per-user star history (family_hub/rewards/get_ledger) - only fetched when the Star History modal is actually opened
    if (this._historyLedger === undefined) this._historyLedger = [];
    if (this._myPermissions === undefined) this._myPermissions = {};
    if (this._manageOpen === undefined) this._manageOpen = false;
    // Goals, optionally embedded on the Rewards page (see _goalsInRewardsEnabled/_fetchGoals)
    if (this._goals === undefined) this._goals = [];
    if (this._firstLoadPromise === undefined) this._firstLoadPromise = null;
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
    if (this._timers === undefined) this._timers = [];
    await Promise.all([this._fetchSettings(), this._fetchUsers(), this._fetchRewardsState(), this._fetchMyPermissions()]);
    await this._fetchTimers();
    this._startTimerTicker();
    // always fetch (not just when useGlobalTheme is on) so a per-card theme_override can resolve even when the household hasn't turned on Global
    await this._fetchGlobalThemes();
    if (this._goalsInRewardsEnabled()) await this._fetchGoals();
    // who (if anyone) can kiosk-PIN-login on this card - decides whether the Login button even shows at all (see _updateKioskLoginUi).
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
  // joins the shared kiosk-login session (see family-hub-chores-card.js's identical _registerKioskSession/singleton for the full design note
  _registerKioskSession() {
    if (window.__familyHubKioskSession) window.__familyHubKioskSession.registerClient(this, (elevation) => this._onKioskElevationChanged(elevation));
  }
  // Joins the shared, dashboard-wide screensaver controller rather than standing up its own overlay/idle-timer/camera-poll
  _registerScreenSaver() {
    if (window.__familyHubScreenSaver && this._hass) window.__familyHubScreenSaver.registerClient(this, this._hass);
  }
  // joins the shared FAB-stacking coordinator - see family-hub-chores-card.js's identical _registerFabCoordinator for the full design note.
  _registerFabCoordinator() {
    // fab_position "card" registers with takesSlot:false - see
    // family-hub-chores-card.js's identical comment for the full reasoning.
    if (!window.__familyHubFabCoordinator) return;
    const cardRelative = this._config && this._config.fab_position === "card";
    if (cardRelative) this.setAttribute("fab-position", "card");
    else this.removeAttribute("fab-position");
    window.__familyHubFabCoordinator.registerClient(
      this,
      "rewards",
      { providesGoalTab: this._goalsInRewardsEnabled() },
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
    this._fetchRewardsState();
    this._fetchTimers();
    if (this._goalsInRewardsEnabled()) this._fetchGoals();
  }
  _startPolling() {
    if (this._interval) return;
    this._interval = setInterval(() => this._pollTick(), 20 * 1000);
  }
  connectedCallback() {
    if (window.__familyHubEink) window.__familyHubEink.attach(this, Object.assign({"strip": [".person-pill"], "recolor": [".balance-dot"]}, { css: this.constructor.EINK_CSS || "" }));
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
    // same "force-remove a still-animating portal" cleanup as family-hub-chores-card.js's own disconnectedCallback
    if (this._confettiPortals && this._confettiPortals.length) {
      this._confettiPortals.forEach((portal) => portal.remove());
      this._confettiPortals = [];
    }
  }
  getCardSize() {
    return 6;
  }
  getGridOptions() {
    return { columns: 8, min_columns: 6, max_columns: 12, min_rows: 6 };
  }
  // while a kiosk PIN elevation is active (this._kioskElevation - a local mirror of window.__familyHubKioskSession's shared state
  // GitHub #43: the input_boolean.rewards_fab_enabled helper (off = hidden), or hide_add_button: true, an entity id (hidden while it is "on"), a time window "08:00-17:00", or a list of these.
  // A grown-up who logs in on the board with their PIN still gets the + button back.
  _addButtonHidden() {
    if (this._kioskElevation && this._kioskElevation.is_admin) return false;
    // A helper named "Rewards Fab Enabled" (input_boolean.rewards_fab_enabled): turned off, the + button hides.
    const sw = this._hass && this._hass.states && this._hass.states["input_boolean.rewards_fab_enabled"];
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
    const fab = this._root && this._root.querySelector(".add-reward-fab");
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
  // family_hub/permissions/get_mine is open to any authenticated household member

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
  async _startRewardTimer(itemId) {
    if (!itemId || !this._hass) return;
    try {
      await this._hass.connection.sendMessagePromise(
        this._kioskMsg({ type: "family_hub/timers/start_reward", item_id: itemId, client_id: this._familyHubClientId() })
      );
    } catch (e) {
      // The realistic failures are "you've already got one running" and "not enough stars"
      window.alert((e && e.message) || this._t("rewards.catalog.start_timer_failed", "Couldn't start that reward."));
    }
    await Promise.all([this._fetchTimers(), this._fetchRewardsState()]);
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
  _hasPermission(key) {
    if (this._isAdmin()) return true;
    if (this._kioskElevation) return !!(this._kioskElevation.permissions && this._kioskElevation.permissions[key]);
    return !!this._myPermissions[key];
  }
  // -- Native HA frontend i18n (same trio as family-hub-chores-card.js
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
  _fmtTimeOfDay(d, opts) {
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
      btn.textContent = this._t("rewards.kiosk_login.logged_in_as", "\u{1F464} %name% · Log out", { name: this._kioskElevation.name });
      btn.classList.add("active");
      btn.title = this._t("rewards.kiosk_login.logout_title", "Tap to log out of this kiosk session");
    } else {
      btn.textContent = this._t("rewards.kiosk_login.btn_label", "\u{1F512} Login");
      btn.classList.remove("active");
      btn.title = this._t("rewards.kiosk_login.title", "Log in as a specific household member on this kiosk display");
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
        empty.textContent = this._t("rewards.kiosk_login.no_users", "No one is set up for kiosk login yet - an admin can enable it under Settings > Users.");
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
      if (errEl) errEl.textContent = this._t("rewards.kiosk_login.pick_user_first", "Pick who's logging in first.");
      return;
    }
    if (!pin) {
      if (errEl) errEl.textContent = this._t("rewards.kiosk_login.enter_pin", "Enter a PIN.");
      return;
    }
    try {
      // the actual elevate round trip and the shared elevation state now live in window.__familyHubKioskSession
      await window.__familyHubKioskSession.login(this._hass, userId, pin);
      this._closeKioskLoginModal();
    } catch (e) {
      if (errEl) errEl.textContent = (e && e.message) || this._t("rewards.kiosk_login.incorrect_pin", "Incorrect PIN.");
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
    // Everything on the card (whose balance is "mine", which action buttons show) is derived from _myUserId/_hasPermission
    this._render();
  }
  // the 45-second inactivity timer and its document-wide activity listeners now live entirely in window.__familyHubKioskSession
  async _kioskLogout() {
    if (window.__familyHubKioskSession) await window.__familyHubKioskSession.logout(this._hass);
  }
  // Whoever can add straight to the catalog with a price (and so is also the audience for approving/rejecting someone else's suggestion)
  _canAddRewardsDirectly() {
    return this._hasPermission("can_override_rewards") || this._hasPermission("can_add_rewards");
  }
  // the same PERMISSION_VERIFY tier family-hub-goals-card.js's own
  // _canVerify uses, for approving/rejecting an embedded goal here.
  _canVerify() {
    return this._hasPermission("can_verify");
  }
  _canLogGoalsForOthers() {
    return this._canVerify() || this._hasPermission("can_complete_any");
  }
  _canLogGoalProgress(goal) {
    return goal.assigned_to === this._myUserId() || this._canLogGoalsForOthers();
  }
  // goalsShowInRewards, same household-wide Settings-toggle shape as family-hub-chores-card.js's own _goalsInChoresEnabled
  _goalsInRewardsEnabled() {
    return !!(this._settingsCache && this._settingsCache.goalsShowInRewards);
  }
  // Shares the exact same family_hub/goals/list command the standalone family-hub-goals-card.js and the Chores card's own embedded block poll
  async _fetchGoals() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/goals/list" });
      this._goals = (result && Array.isArray(result.goals)) ? result.goals : [];
    } catch (e) {
      // keep whatever we had
    }
    this._render();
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
  // was a window.prompt() (couldn't tell "Cancel the whole action" from "send with an empty reason"
  _openRejectModal(id) {
    const goal = this._goals.find((g) => g.id === id);
    if (!goal) return;
    const overlay = this._root.querySelector(".reject-modal");
    const box = overlay.querySelector(".modal-box");
    box.innerHTML = `
      <button type="button" class="modal-close reject-modal-close" aria-label="${this._t("common.close", "Close")}">&#10005;</button>
      <h2>${this._t("rewards.goal_reject.title", 'Send back "%title%"', { title: this._esc(goal.title) })}</h2>
      <div class="field"><label>${this._t("rewards.goal_reject.reason_label", "Anything you want to tell them about why? (optional)")}</label><textarea class="f-reject-reason" rows="3" placeholder="${this._t("rewards.goal_reject.reason_placeholder", "Not quite - try again")}"></textarea></div>
      <div class="modal-actions">
        <button class="cancel-btn">${this._t("common.cancel", "Cancel")}</button>
        <button class="save-btn">${this._t("rewards.goal.send_back", "Send back")}</button>
      </div>
      <div class="form-error"></div>
    `;
    box.querySelector(".reject-modal-close").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".save-btn").addEventListener("click", () => this._submitRejectGoal(id, overlay, box));
    overlay.classList.add("open");
    box.querySelector(".f-reject-reason").focus();
  }
  async _submitRejectGoal(id, overlay, box) {
    const reason = box.querySelector(".f-reject-reason").value.trim();
    overlay.classList.remove("open");
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/goals/reject", goal_id: id, reason }));
    } catch (e) {
    }
    await this._fetchGoals();
  }
  // Achieved goals had no way to complete/ hide them here either (only the standalone Goals card got this first
  async _archiveGoal(id) {
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/goals/archive", goal_id: id }));
      // same confetti celebration as family-hub-chores-card.js's
      // own _archiveGoal - see that method's comment.
      if (this._confettiOnCompleteEnabled()) this._fireConfetti();
    } catch (e) {
      // issue #40: say why instead of doing nothing (Home Assistant shows it at the bottom of the screen)
      this.dispatchEvent(new CustomEvent("hass-notification", { detail: { message: (e && e.message) || this._t("goals.complete_failed", "Couldn't complete that goal - try again.") }, bubbles: true, composed: true }));
    }
    await this._fetchGoals();
  }
  _goalRowHtml(goal) {
    const target = Math.max(1, goal.target_count || 1);
    const current = Math.min(target, goal.current_count || 0);
    const canLog = goal.status === GOAL_STATUS_OPEN && this._canLogGoalProgress(goal);
    const progressLabel = target > 1
      ? this._t("rewards.goal.progress_count", "%current% / %target% logged", { current, target })
      : (current >= target ? this._t("common.done", "Done") : this._t("rewards.goal.not_yet_done", "Not yet done"));
    let actions = "";
    if (canLog) actions += `<button type="button" class="goal-log-btn" data-id="${goal.id}">${target > 1 ? this._t("rewards.goal.log_progress", "Log progress") : this._t("rewards.goal.mark_done", "Mark done")}</button>`;
    if (goal.status === GOAL_STATUS_PENDING_VERIFICATION) {
      if (this._canVerify()) {
        actions += `<button type="button" class="goal-approve-btn" data-id="${goal.id}">${this._t("rewards.goal.approve", "Approve")}</button>`;
        actions += `<button type="button" class="goal-reject-btn" data-id="${goal.id}">${this._t("rewards.goal.send_back", "Send back")}</button>`;
      } else actions += `<span class="suggestion-pending">${this._t("rewards.goal.awaiting_approval", "Awaiting approval")}</span>`;
    } else if (goal.status === GOAL_STATUS_APPROVED) {
      actions += `<span class="suggestion-pending">&#10003; ${this._t("rewards.goal.achieved", "Achieved")}</span>`;
      if (goal.assigned_to === this._myUserId() || this._hasPermission("can_assign")) {
        actions += `<button type="button" class="goal-complete-btn" data-id="${goal.id}">${this._t("rewards.goal.complete", "Complete")}</button>`;
      }
    }
    return `
      <div class="suggestion-row goal-row" data-id="${goal.id}">
        <div class="suggestion-icon">&#127942;</div>
        <div class="suggestion-title">${this._esc(goal.title)}</div>
        <div class="suggestion-by">${this._esc(this._userName(goal.assigned_to))} - ${progressLabel}</div>
        <span class="suggestion-actions goal-row-actions">${actions}</span>
      </div>
    `;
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
    // defaults ON, matching family-hub-chores-card.js's own _defaultSettings (see that file's comment for why this has to be listed here too
    return { theme: this._defaultTheme(), useGlobalTheme: true, globalThemeId: "slate", choresConfettiOnComplete: true };
  }
  _getSettings() {
    return this._settingsCache || this._defaultSettings();
  }
  // This card has no chores/routines of its own, but it does embed the same Goals board every other card embeds (see _archiveGoal below)
  _confettiOnCompleteEnabled() {
    return !!(this._settingsCache && this._settingsCache.choresConfettiOnComplete);
  }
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
    // keep the FAB coordinator's picture of "does this card currently offer a Goal tab" in sync with a live Settings change
    if (window.__familyHubFabCoordinator) {
      window.__familyHubFabCoordinator.updateClientMeta(this, { providesGoalTab: this._goalsInRewardsEnabled() });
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
  async _fetchRewardsState() {
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/get_state" });
      this._balances = (result && result.balances) || {};
      this._catalog = (result && result.catalog) || [];
      this._redemptions = (result && result.redemptions) || [];
      this._suggestions = (result && result.suggestions) || [];
      this._banks = (result && result.banks) || {};
      this._bankUsages = (result && result.bank_usages) || [];
    } catch (e) {
      // keep whatever we had
    }
    this._render();
    this._fetchScreen();
    // The Star History modal (if open) shows redemption/bank-usage rows pulled from these same lists, filtered client-side
    if (this._root.querySelector(".star-history-modal").classList.contains("open")) this._renderStarHistoryModal();
  }
  // -- Screen time (2026.11.3): Google Family Link / Microsoft Family Safety through Home Assistant (see screen_time.py)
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
  // "📱 45 min left today" for someone linked, when their profile shows it
  _screenLeftHtml(uid) {
    const p = this._screen && this._screen.people && this._screen.people[uid];
    if (!p || !p.show_left || p.left == null) return "";
    return `<div class="kid-screen">&#128241; ${this._esc(this._t("screen.left_today", "%n% min left today", { n: Math.round(p.left) }))}</div>`;
  }
  _userName(id) {
    const u = this._users.find((x) => x.id === id);
    return u ? u.name : id;
  }
  // A person's own custom color (settings.userProfiles[id].color, set on the Users tab of the calendar card's Settings
  _userColor(id) {
    const profiles = (this._settingsCache && this._settingsCache.userProfiles) || {};
    const custom = profiles[id] && profiles[id].color;
    if (custom) return custom;
    const idx = this._users.findIndex((x) => x.id === id);
    return idx >= 0 ? PALETTE[idx % PALETTE.length] : "#c9c2b3";
  }
  // memberUserIds lives on the Settings blob (see const.py's SETTINGS_KEY_MEMBER_USER_IDS)
  _isFamilyHubMember(userId) {
    const memberIds = (this._settingsCache && this._settingsCache.memberUserIds) || [];
    return memberIds.includes(userId);
  }
  // a second, narrower opt-out UNDER Family Hub membership - see const.py's own "v121+" docstring right after SETTINGS_KEY_MEMBER_USER_IDS.
  _isChoresIncluded(userId) {
    if (!this._isFamilyHubMember(userId)) return false;
    const profiles = (this._settingsCache && this._settingsCache.userProfiles) || {};
    const profile = profiles[userId];
    // a kiosk account (a shared tablet login) is never on Chores, Rewards or Goals
    return !profile || (profile.includeInChores !== false && !profile.isKioskAccount);
  }
  // calendar-style person pills across the top - household ask: "make the chores and rewards card able to have the pill style names across the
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
    return `familyHubPersonFilter:rewards:${path}`;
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
    let list = this._personFilterIds().slice();
    const at = list.indexOf(id);
    if (this._kidViewActive()) list = list.length === 1 && at === 0 ? [] : [id];
    else if (at === -1) list.push(id);
    else list.splice(at, 1);
    this._kidConfirm = null;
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

  // the people a reward is for, from the Who can get it pills (empty = everyone)
  _rewardForUsers(box) {
    return Array.from(box.querySelectorAll(".m-for-pill.on[data-uid]")).map((b) => b.dataset.uid).filter(Boolean);
  }
  _setRewardForUsers(box, ids) {
    box.querySelectorAll(".m-for-pill").forEach((b) => b.classList.toggle("on", b.dataset.uid ? ids.includes(b.dataset.uid) : !ids.length));
  }
  // 2026.11.2: a reward picked for certain people only
  _rewardFor(item, uid) {
    const who = (item && item.for_users) || [];
    return !who.length || who.includes(uid);
  }
  _rewardForLabel(item) {
    const who = (item && item.for_users) || [];
    if (!who.length) return "";
    return this._t("rewards.catalog.only_for", "Only %names%", { names: who.map((id) => this._userName(id)).join(", ") });
  }
  _memberUsers() {
    return this._users.filter((u) => this._isChoresIncluded(u.id));
  }
  _escAttr(s) {
    return this._esc(s).replace(/"/g, "&quot;");
  }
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
  _esc(s) {
    const div = document.createElement("div");
    div.textContent = s == null ? "" : String(s);
    return div.innerHTML;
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
            <button class="manage-stars-btn" data-i18n-title="rewards.header.manage_stars_title" title="Manually add or subtract stars, with a reason - for bonuses, corrections, etc. outside chores/rewards/goals" hidden><span data-i18n="rewards.header.manage_stars_btn">&#11088; Manage stars</span></button>
            <button data-fh-t="text.manage_catalog" class="manage-btn" hidden>${__fhT("text.manage_catalog", "Manage catalog", null, "h")}</button>
            <button data-fh-t="text.login" data-fh-title="text.log_in_as_a_specific_household_member" class="kiosk-login-btn" title="${__fhT("text.log_in_as_a_specific_household_member", "Log in as a specific household member on this kiosk display", null, "h")}" hidden>${__fhT("text.login", "🔒 Login", null, "h")}</button>
          </div>
        </div>
        <div class="person-pills" hidden></div>
        <div class="kid-view"></div>
        <div class="balances"></div>
        <div class="section-title" data-i18n="rewards.sections.catalog">Reward catalog</div>
        <div class="catalog"></div>
        <div class="section-title goals-title" data-i18n="rewards.sections.goals" hidden>Goals</div>
        <div class="goals"></div>
        <div class="section-title suggestions-title" data-i18n="rewards.sections.suggestions" hidden>Suggested rewards</div>
        <div class="suggestions"></div>
        <div class="section-title pending-title" data-i18n="rewards.sections.pending" hidden>Pending rewards</div>
        <div class="pending"></div>
        <div class="section-title" data-i18n="rewards.sections.history">Recent redemptions</div>
        <div class="history"></div>
      </ha-card>
      <div class="modal-overlay create-reward-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay star-history-modal"><div class="modal-box star-history-box"></div></div>
      <div class="modal-overlay gift-stars-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay claim-for-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay manage-stars-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay reject-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay kiosk-login-overlay">
        <div class="modal-box kiosk-login-box">
          <button type="button" class="star-history-close-btn kiosk-login-close" data-i18n-title="common.close" title="Close">&#10005;</button>
          <h2 data-i18n="rewards.kiosk_login.heading">&#128274; Kiosk login</h2>
          <div class="kiosk-login-user-picker"></div>
          <input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" class="kiosk-login-pin-input" placeholder="PIN" />
          <div class="kiosk-login-error"></div>
          <div class="modal-actions">
            <button class="cancel-btn kiosk-login-cancel" data-i18n="common.cancel">Cancel</button>
            <button class="save-btn kiosk-login-submit" data-i18n="rewards.kiosk_login.submit">Log in</button>
          </div>
        </div>
      </div>
      <button class="add-reward-fab" data-i18n-title="rewards.add_reward_fab_title" title="Add a reward" aria-haspopup="true">&#65291;</button>
    `;
    this._root = root;
    // A fixed round + button in the bottom-right corner, pixel-for-pixel matching family-week-calendar-card.js's own add-event-fab and
    this._applyAddButton();
    root.querySelector(".add-reward-fab").addEventListener("click", () => this._addButtonHidden() ? null : this._openCreateRewardModal());
    root.querySelectorAll(".modal-overlay").forEach((ov) => {
      ov.addEventListener("click", (e) => {
        if (e.target === ov) ov.classList.remove("open");
      });
    });
    root.querySelector(".manage-btn").addEventListener("click", () => {
      this._manageOpen = !this._manageOpen;
      this._render();
    });
    // the manual stars-adjustment modal (task: "Need a stars manage modal.
    root.querySelector(".manage-stars-btn").addEventListener("click", () => this._openManageStarsModal());
    // kiosk PIN login - see _onKioskLoginBtnClick's own
    // docstring for the full picture.
    root.querySelector(".kiosk-login-btn").addEventListener("click", () => this._onKioskLoginBtnClick());
    root.querySelector(".kiosk-login-close").addEventListener("click", () => this._closeKioskLoginModal());
    root.querySelector(".kiosk-login-cancel").addEventListener("click", () => this._closeKioskLoginModal());
    root.querySelector(".kiosk-login-submit").addEventListener("click", () => this._submitKioskLogin());
    root.querySelector(".kiosk-login-pin-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") this._submitKioskLogin();
    });
    // the 45-second idle-reset activity listeners moved to window.__familyHubKioskSession itself (document-level, shared)
    root.addEventListener("click", (e) => {
      if (this._kidViewActive() && this._onKidClick(e)) return;
      this._onClick(e);
    });
  }

  _onClick(e) {
    const claimBtn = e.target.closest(".claim-btn");
    const delBtn = e.target.closest(".manage-delete-btn");
    const goalLogBtn = e.target.closest(".goal-log-btn");
    const goalApproveBtn = e.target.closest(".goal-approve-btn");
    const goalRejectBtn = e.target.closest(".goal-reject-btn");
    const goalCompleteBtn = e.target.closest(".goal-complete-btn");
    if (goalLogBtn) return this._logGoalProgress(goalLogBtn.dataset.id);
    if (goalApproveBtn) return this._approveGoal(goalApproveBtn.dataset.id);
    if (goalRejectBtn) return this._openRejectModal(goalRejectBtn.dataset.id);
    if (goalCompleteBtn) return this._archiveGoal(goalCompleteBtn.dataset.id);
    // a timed reward's Claim starts the countdown (and spends
    // the stars) in one backend call instead of just logging a redemption.
    if (claimBtn) {
      // GitHub #50: someone else can claim it too (a grown-up claiming for a child) - ask who it's for
      const item = this._catalog.find((it) => it.id === claimBtn.dataset.id);
      const targets = item ? this._claimTargets(item) : [];
      if (targets.some((u) => u.id !== this._myUserId())) return this._openClaimForModal(item, targets);
      return Number(claimBtn.dataset.timer) > 0
        ? this._startRewardTimer(claimBtn.dataset.id)
        : this._claim(claimBtn.dataset.id);
    }
    const timerCancelBtn = e.target.closest(".catalog-timer-cancel-btn");
    if (timerCancelBtn) return this._cancelTimer(timerCancelBtn.dataset.uid);
    if (delBtn) return this._deleteItem(delBtn.dataset.id);
    // Edit an existing catalog item - opens the same Add-reward modal pre-filled (see _openCreateRewardModal), only ever shown while _manageOpen
    const editBtn = e.target.closest(".manage-edit-btn");
    if (editBtn) return this._openCreateRewardModal(this._catalog.find((it) => it.id === editBtn.dataset.id));
    if (e.target.closest(".adjust-plus-btn")) return this._adjustBalance(e.target.closest(".adjust-plus-btn").dataset.user, 1);
    if (e.target.closest(".adjust-minus-btn")) return this._adjustBalance(e.target.closest(".adjust-minus-btn").dataset.user, -1);
    const giftBtn = e.target.closest(".gift-stars-btn");
    if (giftBtn) return this._openGiftStarsModal(giftBtn.dataset.user, giftBtn.dataset.name);
    const manageStarsBtn = e.target.closest(".manage-stars-for-btn");
    if (manageStarsBtn) return this._openManageStarsModal(manageStarsBtn.dataset.user);
    const historyDeleteBtn = e.target.closest(".history-delete-btn");
    if (historyDeleteBtn) return this._deleteRedemption(historyDeleteBtn.dataset.id);
    const historyReverseBtn = e.target.closest(".history-reverse-btn");
    if (historyReverseBtn) return this._reverseRedemption(historyReverseBtn.dataset.id);

    // click a person's name in the balances row to see their full star history (chore stars earned/deducted, redemptions, bank credits/spends
    const balanceNameBtn = e.target.closest(".balance-name");
    if (balanceNameBtn) {
      if (this._hasPermission("can_override_rewards")) return this._openManageStarsModal(balanceNameBtn.dataset.user);
      return this._openStarHistoryModal(balanceNameBtn.dataset.user);
    }
    if (e.target.closest(".star-history-close-btn")) {
      this._root.querySelector(".star-history-modal").classList.remove("open");
      return;
    }

    const useBankBtn = e.target.closest(".catalog-use-bank-btn");
    if (useBankBtn) return this._useBank(useBankBtn.dataset.id);

    // mark a pending (requires_fulfillment) redemption or bank use as done - see _pendingRowHtml.
    const markRedemptionDoneBtn = e.target.closest(".pending-mark-done-btn[data-kind='redemption']");
    if (markRedemptionDoneBtn) return this._markFulfilled(markRedemptionDoneBtn.dataset.id);
    const markUsageDoneBtn = e.target.closest(".pending-mark-done-btn[data-kind='usage']");
    if (markUsageDoneBtn) return this._markBankUsageFulfilled(markUsageDoneBtn.dataset.id);

    // approve/reject a pending suggestion (see _suggestionRowHtml below) - only rendered at all for someone who _canAddRewardsDirectly
    const approveBtn = e.target.closest(".suggestion-approve-btn");
    if (approveBtn) {
      const row = approveBtn.closest(".suggestion-row");
      const costInput = row && row.querySelector(".suggestion-cost-input");
      const cost = parseInt(costInput && costInput.value, 10) || 0;
      return this._approveSuggestion(approveBtn.dataset.id, cost);
    }
    const rejectBtn = e.target.closest(".suggestion-reject-btn");
    if (rejectBtn) return this._rejectSuggestion(rejectBtn.dataset.id);

    // Icon picker for the "Add reward" form (now living in the create-reward-modal - see _openCreateRewardModal)
    const iconToggle = e.target.closest(".m-icon-toggle");
    if (iconToggle) {
      const grid = iconToggle.parentElement.querySelector(".m-icon-grid");
      if (grid) grid.hidden = !grid.hidden;
      return;
    }
    // each emoji category collapses to its own accordion row (see REWARD_ICON_CATEGORIES/the .m-icon-cat-toggle markup above)
    const catToggle = e.target.closest(".m-icon-cat-toggle");
    if (catToggle) {
      const category = catToggle.closest(".m-icon-category");
      category.classList.toggle("open");
      return;
    }
    const iconChoice = e.target.closest(".m-icon-choice");
    if (iconChoice) {
      const picker = iconChoice.closest(".m-icon-picker");
      const toggle = picker.querySelector(".m-icon-toggle");
      toggle.dataset.icon = iconChoice.dataset.icon;
      toggle.textContent = iconChoice.dataset.icon;
      picker.querySelector(".m-icon-grid").hidden = true;
      return;
    }
    const iconClear = e.target.closest(".m-icon-clear");
    if (iconClear) {
      const picker = iconClear.closest(".m-icon-picker");
      const toggle = picker.querySelector(".m-icon-toggle");
      toggle.dataset.icon = "";
      toggle.innerHTML = "&#127873;";
      picker.querySelector(".m-icon-grid").hidden = true;
      return;
    }
    // Card color reset - same "Use default" convention as the user color picker on the calendar card's Users tab
    const colorReset = e.target.closest(".m-color-reset-btn");
    if (colorReset) {
      const row = colorReset.closest(".m-color-row");
      const input = row.querySelector(".m-color");
      input.value = "#c9c2b3";
      input.dataset.touched = "false";
      return;
    }
  }

  // GitHub #50: who a reward can be claimed for right now. Only for someone allowed to manage rewards (an admin, or
  // reward-override permission): the people it's for who have the stars (and, for a timed reward, no reward timer running).
  // The signed-in person is in it only when they can claim it themselves.
  _claimTargets(item) {
    if (!item || !this._hasPermission("can_override_rewards")) return [];
    const cost = Number(item.cost_stars) || 0;
    const timed = Number(item.timer_minutes) > 0;
    const people = this._limitToConfiguredPeople(this._memberUsers(), (u) => u.id);
    const me = this._myUserId();
    if (me && !people.some((u) => u.id === me) && this._users.some((u) => u.id === me)) people.push(this._users.find((u) => u.id === me));
    return people.filter((u) => u && this._rewardFor(item, u.id)
      && (this._balances[u.id] || 0) >= cost
      && !(timed && this._rewardTimerFor(u.id)));
  }
  _openClaimForModal(item, targets) {
    const overlay = this._root.querySelector(".claim-for-modal");
    if (!overlay) return;
    const box = overlay.querySelector(".modal-box");
    const rows = targets.map((u) => `<button type="button" class="claim-for-person" data-user="${this._escAttr(u.id)}" style="--pill-c:${this._userColor(u.id)}">
        <span class="claim-for-dot"></span><span class="claim-for-name">${this._esc(u.name)}${u.id === this._myUserId() ? ` <small>(${this._esc(this._t("rewards.claim_for.you", "you"))})</small>` : ""}</span><span class="claim-for-stars">&#11088; ${this._balances[u.id] || 0}</span></button>`).join("");
    box.innerHTML = `<h2>${item.icon || "&#127873;"} ${this._esc(this._t("rewards.claim_for.title", "Who's getting %title%?", { title: item.title }))}</h2>
      <p class="claim-for-hint">${this._esc(this._t("rewards.claim_for.hint", "%n% stars come off their balance.", { n: Number(item.cost_stars) || 0 }))}</p>
      <div class="claim-for-list">${rows}</div>
      <div class="modal-actions"><button type="button" class="cancel-btn claim-for-cancel">${this._esc(this._t("common.cancel", "Cancel"))}</button></div>`;
    box.querySelector(".claim-for-cancel").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelectorAll(".claim-for-person").forEach((b) => b.addEventListener("click", async () => {
      overlay.classList.remove("open");
      await this._claimFor(item, b.dataset.user);
    }));
    overlay.classList.add("open");
  }
  async _claimFor(item, uid) {
    const me = this._myUserId();
    const statusEl = this._root.querySelector(`.catalog-item[data-id="${item.id}"] .claim-status`);
    const timed = Number(item.timer_minutes) > 0;
    try {
      const msg = timed
        ? { type: "family_hub/timers/start_reward", item_id: item.id, client_id: this._familyHubClientId() }
        : { type: "family_hub/rewards/redeem", item_id: item.id };
      if (uid !== me) msg.user_id = uid;
      await this._hass.connection.sendMessagePromise(this._kioskMsg(msg));
      if (timed) await this._fetchTimers();
      await this._fetchRewardsState();
      this._render();
      const el = this._root.querySelector(`.catalog-item[data-id="${item.id}"] .claim-status`);
      if (el && uid !== me) el.textContent = this._t("rewards.claim_for.done", "🎉 Claimed for %name%", { name: this._userName(uid) });
    } catch (e) {
      if (statusEl) statusEl.textContent = (e && e.message) || this._t("rewards.catalog.not_enough_stars", "Not enough stars yet.");
    }
  }
  async _claim(itemId) {
    const statusEl = this._root.querySelector(`.catalog-item[data-id="${itemId}"] .claim-status`);
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/rewards/redeem", item_id: itemId }));
      await this._fetchRewardsState();
    } catch (e) {
      // a reward for someone else says so (2026.11.2); anything else is the usual not-enough-stars
      if (statusEl) statusEl.textContent = e && e.code === "not_for_you" ? this._t("rewards.catalog.not_for_you", "This one is for someone else.") : this._t("rewards.catalog.not_enough_stars", "Not enough stars yet.");
    }
  }
  async _deleteItem(itemId) {
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/delete_catalog_item", item_id: itemId });
      await this._fetchRewardsState();
    } catch (e) {
    }
  }
  async _deleteRedemption(redemptionId) {
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/delete_redemption", redemption_id: redemptionId });
      await this._fetchRewardsState();
    } catch (e) {
    }
  }
  async _reverseRedemption(redemptionId) {
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/reverse_redemption", redemption_id: redemptionId });
      await this._fetchRewardsState();
    } catch (e) {
    }
  }
  // the + button's modal - same title/icon/color fields the old inline "manage panel" add-form always had
  _canAssignGoals() {
    return this._hasPermission("can_assign");
  }
  _openCreateRewardModal(existingItem) {
    const overlay = this._root.querySelector(".create-reward-modal");
    const box = overlay.querySelector(".modal-box");
    const canPrice = this._canAddRewardsDirectly();
    const isEdit = !!existingItem;
    // The Goal tab only ever shows for a brand-new item (never while editing an existing catalog reward
    const showGoalTab = !isEdit && this._canAssignGoals();
    const memberUsersHtml = this._memberUsers().map((u) => `<option value="${u.id}">${this._esc(u.name)}</option>`).join("");
    const saveLabel = isEdit
      ? this._t("common.save", "Save")
      : canPrice
      ? this._t("common.add", "Add")
      : this._t("rewards.modal.submit_for_approval", "Submit for approval");
    box.innerHTML = `
      <button type="button" class="modal-close reward-modal-close" aria-label="${this._t("common.close", "Close")}">&#10005;</button>
      <h2>&#127873; ${isEdit ? this._t("rewards.modal.edit_heading", "Edit reward") : canPrice ? this._t("rewards.modal.add_heading", "Add a reward") : this._t("rewards.modal.suggest_heading", "Suggest a reward")}</h2>
      ${showGoalTab ? `
      <div class="modal-tabs">
        <button type="button" class="modal-tab active" data-tab="reward">${this._t("rewards.modal.tab_reward", "Reward")}</button>
        <button type="button" class="modal-tab" data-tab="goal">${this._t("rewards.modal.tab_goal", "Goal")}</button>
      </div>` : ""}
      <div class="tab-pane reward-pane">
      ${!isEdit && !canPrice ? `<div class="m-hint">${this._t("rewards.modal.suggest_hint", "You can suggest a new reward, but only an admin (or someone granted reward-add/reward-override permission) can set its star cost - this'll wait in Suggested Rewards until they price and approve it.")}</div>` : ""}
      ${!isEdit ? this._libraryPickerHtml("rewards") : ""}
      <div class="field"><label>${this._t("rewards.modal.title_label", "Title")}</label><input type="text" class="m-title" placeholder="${this._t("rewards.modal.title_placeholder", "Movie night")}"></div>
      ${canPrice ? `<div class="field"><label>${this._t("rewards.modal.cost_label", "Cost (stars)")}</label><input type="number" class="m-cost" min="0" placeholder="5"></div>` : ""}
      ${canPrice && this._screenInstalled() ? `<label class="m-screen-row"><input type="checkbox" class="m-screen-on" /> &#128241; ${this._esc(this._t("screen.adds_time", "Adds screen time on their phone"))}</label>
      <div class="field m-screen-minutes-field" hidden><label>${this._esc(this._t("screen.minutes", "Minutes"))}</label><input type="number" class="m-screen-minutes" min="1" max="480" value="30">
      <div class="m-hint">${this._esc(this._t("screen.minutes_hint", "Added to today's screen time (Google Family Link or Microsoft Family Safety) as soon as they get it - or when a grown-up marks it done, if it needs one."))}</div></div>` : ""}
      ${
        canPrice
          ? `
      <div class="field"><label>${this._t("rewards.modal.value_note_label", "What it's really worth (optional)")}</label><input type="text" class="m-value-note" placeholder="${this._t("rewards.modal.value_note_placeholder", "$20, or 2 hrs")}"></div>
      <div class="field" title="${this._t("rewards.modal.timer_hint", "Optional - e.g. 120 for “2 hours of gaming”. Using this reward starts a countdown and sends a notification when it's up. One reward timer runs at a time per person.")}"><label>${this._t("rewards.modal.timer_label", "Timer (optional - minutes)")}</label><input type="number" class="m-timer-minutes" min="1" max="1440" placeholder="${this._t("rewards.modal.timer_placeholder", "Leave blank for no timer")}"></div>
      ${this._alarmAudienceToggleHtml("m-alarm-audience", isEdit ? existingItem.alarm_audience : "self")}
      <div class="field"><label>${this._t("rewards.modal.redeem_mode_label", "How it works")}</label>
        <select class="m-redeem-mode">
          <option value="instant">${this._t("rewards.modal.redeem_mode_instant", "Redeem any time")}</option>
          <option value="banked">${this._t("rewards.modal.redeem_mode_banked", "Stacks up (e.g. allowance, TV time)")}</option>
          <option value="one_time">${this._t("rewards.modal.redeem_mode_one_time", "One-time - disappears after use")}</option>
        </select>
      </div>
      <div class="m-banked-fields field" hidden>
        <label>${this._t("rewards.modal.stack_amount_label", "Adds this much per redemption")}</label>
          <span class="m-stack-row"><input type="number" class="m-stack-amount" min="0" step="any" value="1"><input type="text" class="m-stack-label" placeholder="${this._t("rewards.modal.stack_label_placeholder", "hours, $, etc.")}"></span>
      </div>
      <div class="field m-for-field"><label>${this._t("rewards.modal.for_users_label", "Who can get it")}</label>
        <div class="m-for-pills">
          <button type="button" class="m-for-pill m-for-everyone" data-uid="">${this._t("rewards.modal.for_everyone", "Everyone")}</button>
          ${this._memberUsers().map((u) => `<button type="button" class="m-for-pill" data-uid="${this._escAttr(u.id)}" style="--pill-c:${this._userColor(u.id)}">${this._esc(u.name)}</button>`).join("")}
        </div>
        <div class="m-hint m-for-hint">${this._t("rewards.modal.for_users_hint", "Tap the people it's for. Only they see it on their own screens and can get it.")}</div>
      </div>
      <label class="m-checkbox-label"><input type="checkbox" class="m-requires-fulfillment"> ${this._t("rewards.modal.requires_fulfillment_label", "Needs a parent to mark it done before it counts (e.g. cash allowance)")}</label>
      `
          : ""
      }
      <div class="m-icon-picker">
        <button type="button" class="m-icon-toggle" data-icon="" title="${this._t("rewards.modal.pick_icon_title", "Pick an icon")}">&#127873;</button>
        <div class="m-icon-grid" hidden>
          ${REWARD_ICON_CATEGORIES.map(
            (cat, i) => `
          <div class="m-icon-category">
            <button type="button" class="m-icon-cat-toggle" data-cat-index="${i}">
              <span>${this._t(`rewards.icon_category.${i}`, cat.label)}</span>
              <span class="m-icon-cat-chevron">&#9660;</span>
            </button>
            <div class="m-icon-cat-body">
              ${cat.emojis.map((emoji) => `<button type="button" class="m-icon-choice" data-icon="${emoji}">${emoji}</button>`).join("")}
            </div>
          </div>`
          ).join("")}
          <button type="button" class="m-icon-clear">${this._t("rewards.modal.use_default_icon", "Use default icon")} &times;</button>
        </div>
      </div>
      <div class="m-color-row">
        <input type="color" class="m-color" value="#c9c2b3" data-touched="false" title="${this._t("rewards.modal.card_color_title", "Card color")}">
        <button type="button" class="m-color-reset-btn">${this._t("common.use_default", "Use default")}</button>
      </div>
      </div>
      ${showGoalTab ? `
      <div class="tab-pane goal-pane" hidden>
        <div class="field"><label>${this._t("rewards.modal.title_label", "Title")}</label><input type="text" class="g-title" placeholder="${this._t("rewards.modal.goal_title_placeholder", "Get 3 Bs in math")}"></div>
        <div class="field"><label>${this._t("rewards.modal.for_label", "For")}</label><select class="g-assigned">${memberUsersHtml}</select></div>
        <div class="field"><label>${this._t("rewards.modal.target_count_label", "Target count (how many times to log before it's done)")}</label><input type="number" class="g-target" min="1" value="1"></div>
        ${this._goalRewardFieldsHtml(null)}
        <div class="field"><label>${this._t("rewards.modal.due_date_label", "Due date (optional)")}</label><input type="datetime-local" class="g-due"></div>
        <div class="field"><label>${this._t("rewards.modal.notes_label", "Notes")}</label><textarea class="g-notes" rows="3" placeholder="${this._t("rewards.modal.notes_placeholder", "Any details worth knowing")}"></textarea></div>
      </div>` : ""}
      <div class="modal-actions">
        <button class="cancel-btn">${this._t("common.cancel", "Cancel")}</button>
        <button class="save-btn">${saveLabel}</button>
      </div>
      <div class="form-error"></div>
    `;
    box.querySelector(".reward-modal-close").addEventListener("click", () => overlay.classList.remove("open"));
    // Who can get it: Everyone, or the people tapped (tapping Everyone clears them)
    box.querySelectorAll(".m-for-pill").forEach((pill) => pill.addEventListener("click", () => {
      const cur = this._rewardForUsers(box);
      const uid = pill.dataset.uid;
      this._setRewardForUsers(box, !uid ? [] : cur.includes(uid) ? cur.filter((x) => x !== uid) : cur.concat([uid]));
    }));
    if (box.querySelector(".m-for-pill")) this._setRewardForUsers(box, []);
    if (showGoalTab) {
      this._wireGoalRewardFields(box);
      this._wireModalTabs(box, () => {
        box.querySelector(".save-btn").textContent = box.dataset.activeTab === "goal"
          ? this._t("rewards.modal.create", "Create")
          : saveLabel;
      });
    }
    this._wireAlarmAudienceToggle(box, "m-alarm-audience");
    if (!isEdit) {
      this._wireLibraryPicker(box, "rewards", (it) => {
        box.querySelector(".m-title").value = it.title;
        const costInput = box.querySelector(".m-cost");
        if (costInput) costInput.value = it.cost_stars || 0;
        const iconToggle = box.querySelector(".m-icon-toggle");
        if (iconToggle && it.icon) {
          iconToggle.dataset.icon = it.icon;
          iconToggle.textContent = it.icon;
        }
      });
    }
    const colorInput = box.querySelector(".m-color");
    if (colorInput) colorInput.addEventListener("input", () => { colorInput.dataset.touched = "true"; });
    const screenOn = box.querySelector(".m-screen-on");
    if (screenOn) screenOn.addEventListener("change", () => { box.querySelector(".m-screen-minutes-field").hidden = !screenOn.checked; });
    const redeemModeSelect = box.querySelector(".m-redeem-mode");
    if (redeemModeSelect) {
      redeemModeSelect.addEventListener("change", () => {
        box.querySelector(".m-banked-fields").hidden = redeemModeSelect.value !== "banked";
      });
    }
    // pre-fill every field from the item being edited.
    if (isEdit) {
      box.querySelector(".m-title").value = existingItem.title || "";
      if (canPrice) {
        box.querySelector(".m-cost").value = existingItem.cost_stars != null ? existingItem.cost_stars : "";
        box.querySelector(".m-value-note").value = existingItem.value_note || "";
        box.querySelector(".m-timer-minutes").value = existingItem.timer_minutes || "";
        redeemModeSelect.value = existingItem.redeem_mode || "instant";
        box.querySelector(".m-banked-fields").hidden = redeemModeSelect.value !== "banked";
        box.querySelector(".m-stack-amount").value = existingItem.stack_unit_amount != null ? existingItem.stack_unit_amount : 1;
        box.querySelector(".m-stack-label").value = existingItem.stack_unit_label || "";
        box.querySelector(".m-requires-fulfillment").checked = !!existingItem.requires_fulfillment;
        this._setRewardForUsers(box, existingItem.for_users || []);
        if (screenOn) {
          screenOn.checked = Number(existingItem.screen_minutes) > 0;
          box.querySelector(".m-screen-minutes-field").hidden = !screenOn.checked;
          if (screenOn.checked) box.querySelector(".m-screen-minutes").value = existingItem.screen_minutes;
        }
      }
      const iconToggle = box.querySelector(".m-icon-toggle");
      iconToggle.dataset.icon = existingItem.icon || "";
      iconToggle.innerHTML = existingItem.icon || "&#127873;";
      if (existingItem.color) {
        colorInput.value = existingItem.color;
        colorInput.dataset.touched = "true";
      }
    }
    box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".save-btn").addEventListener("click", () => {
      if (showGoalTab && box.dataset.activeTab === "goal") this._submitCreateGoal(overlay, box);
      else this._submitCreateReward(overlay, box, canPrice, existingItem);
    });
    overlay.classList.add("open");
  }
  // Shared tab-row wiring (copy-pasted from family-hub-chores-card.js's own identical _wireModalTabs - independently-loaded resources
  _wireModalTabs(box, onSwitch) {
    box.dataset.activeTab = "reward";
    box.querySelectorAll(".modal-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        box.querySelectorAll(".modal-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        box.dataset.activeTab = tab.dataset.tab;
        box.querySelector(".reward-pane").hidden = tab.dataset.tab !== "reward";
        box.querySelector(".goal-pane").hidden = tab.dataset.tab !== "goal";
        const errEl = box.querySelector(".form-error");
        if (errEl) errEl.textContent = "";
        if (onSwitch) onSwitch();
      });
    });
  }
  // Copy of family-hub-chores- card.js's own identical pair (independently-loaded-card convention, not shared code) - three tiers
  _alarmAudienceToggleHtml(inputClass, value) {
    const v = value === "kiosks" || value === "everyone" ? value : "self";
    const opt = (val, label) => `<button type="button" class="approval-toggle-btn${v === val ? " active" : ""}" data-value="${val}">${label}</button>`;
    return `
      <div class="approval-toggle-field">
        <div class="approval-toggle-label">${this._t("rewards.alarm_audience.label", "Who hears this alarm")}</div>
        <div class="approval-toggle-btn-group">
          ${opt("self", this._t("rewards.alarm_audience.self", "Just them"))}
          ${opt("kiosks", this._t("rewards.alarm_audience.kiosks", "Them + kiosks"))}
          ${opt("everyone", this._t("rewards.alarm_audience.everyone", "Everyone"))}
        </div>
        <input type="text" class="${inputClass}" hidden value="${v}" />
      </div>
    `;
  }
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
  // -- Goal reward fields (mirrors family-hub-goals-card.js's own _rewardFieldsHtml/_wireRewardFields/_applyRewardFieldsToPayload exactly
  _goalRewardFieldsHtml(goal) {
    const g = goal || {};
    const rewardType = g.reward_type || "stars";
    const catalogOptions = this._catalog
      .map((it) => `<option value="${it.id}" ${g.reward_item_id === it.id ? "selected" : ""}>${this._esc(it.title)} (${it.cost_stars}&#11088;)</option>`)
      .join("");
    return `
      <label>${this._t("rewards.modal.reward_label", "Reward")}
        <select class="g-reward-type">
          <option value="stars" ${rewardType === "stars" ? "selected" : ""}>${this._t("rewards.modal.reward_type_stars", "Stars")}</option>
          <option value="catalog_item" ${rewardType === "catalog_item" ? "selected" : ""}>${this._t("rewards.modal.reward_type_catalog_item", "A specific reward from the catalog")}</option>
        </select>
      </label>
      <label class="g-star-value-field">${this._t("rewards.modal.how_many_stars_label", "How many stars")}<input type="number" class="g-star-value" min="1" value="${g.star_value || 1}"></label>
      <label class="g-reward-item-field">${this._t("rewards.modal.which_reward_label", "Which reward")}<select class="g-reward-item">${catalogOptions}</select></label>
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
      errEl.textContent = this._t("rewards.goal_errors.needs_title", "A goal needs a title.");
      return;
    }
    const assignedTo = box.querySelector(".g-assigned").value;
    if (!assignedTo) {
      errEl.textContent = this._t("rewards.goal_errors.needs_assignee", "A goal needs someone it belongs to.");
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
      errEl.textContent = (e && e.message) || this._t("rewards.goal_errors.save_failed", "Couldn't save this goal.");
      return;
    }
    overlay.classList.remove("open");
    await this._fetchGoals();
  }
  async _submitCreateReward(overlay, box, canPrice, existingItem) {
    const errEl = box.querySelector(".form-error");
    errEl.textContent = "";
    const title = box.querySelector(".m-title").value.trim();
    if (!title) {
      errEl.textContent = this._t("rewards.modal.needs_title", "A reward needs a title.");
      return;
    }
    const iconToggle = box.querySelector(".m-icon-toggle");
    const icon = (iconToggle && iconToggle.dataset.icon) || "";
    const colorInput = box.querySelector(".m-color");
    // Only send a color when it was actually touched - otherwise the input's own browser-default value
    const color = colorInput && colorInput.dataset.touched === "true" ? colorInput.value : "";
    try {
      if (existingItem) {
        // Edit - always sends every field currently shown in the form
        const cost = parseInt(box.querySelector(".m-cost").value, 10) || 0;
        const valueNote = (box.querySelector(".m-value-note").value || "").trim();
        // null on blank, so clearing the box genuinely removes
        // the timer rather than leaving the old length in place.
        const timerMinutes = parseInt(box.querySelector(".m-timer-minutes").value, 10) || null;
        const redeemMode = box.querySelector(".m-redeem-mode").value || "instant";
        const requiresFulfillment = box.querySelector(".m-requires-fulfillment").checked;
        const payload = {
          type: "family_hub/rewards/update_catalog_item", item_id: existingItem.id, title, cost_stars: cost, icon, color,
          value_note: valueNote, redeem_mode: redeemMode, requires_fulfillment: requiresFulfillment,
          timer_minutes: timerMinutes,
          // "who hears this alarm" 3-way tier - see const.py's
          // REWARD_KEY_ALARM_AUDIENCE.
          alarm_audience: box.querySelector(".m-alarm-audience").value,
          for_users: this._rewardForUsers(box),
        };
        const scrOn = box.querySelector(".m-screen-on");
        if (scrOn) payload.screen_minutes = scrOn.checked ? Math.max(1, Math.min(480, parseInt(box.querySelector(".m-screen-minutes").value, 10) || 30)) : 0;
        if (redeemMode === "banked") {
          payload.stack_unit_amount = parseFloat(box.querySelector(".m-stack-amount").value) || 1;
          payload.stack_unit_label = (box.querySelector(".m-stack-label").value || "").trim();
        }
        await this._hass.connection.sendMessagePromise(payload);
      } else if (canPrice) {
        const cost = parseInt(box.querySelector(".m-cost").value, 10) || 0;
        const valueNote = (box.querySelector(".m-value-note").value || "").trim();
        // null on blank, so clearing the box genuinely removes
        // the timer rather than leaving the old length in place.
        const timerMinutes = parseInt(box.querySelector(".m-timer-minutes").value, 10) || null;
        const redeemMode = box.querySelector(".m-redeem-mode").value || "instant";
        const requiresFulfillment = box.querySelector(".m-requires-fulfillment").checked;
        const payload = {
          type: "family_hub/rewards/add_catalog_item", title, cost_stars: cost, icon, color,
          value_note: valueNote, redeem_mode: redeemMode, requires_fulfillment: requiresFulfillment,
          timer_minutes: timerMinutes,
          // same field as the edit form - see its own comment.
          alarm_audience: box.querySelector(".m-alarm-audience").value,
          for_users: this._rewardForUsers(box),
        };
        const scrOn = box.querySelector(".m-screen-on");
        if (scrOn) payload.screen_minutes = scrOn.checked ? Math.max(1, Math.min(480, parseInt(box.querySelector(".m-screen-minutes").value, 10) || 30)) : 0;
        if (redeemMode === "banked") {
          payload.stack_unit_amount = parseFloat(box.querySelector(".m-stack-amount").value) || 1;
          payload.stack_unit_label = (box.querySelector(".m-stack-label").value || "").trim();
        }
        // routed through _kioskMsg, same fix and same reason as family-hub-todo-card.js's _openTieRewardModal
        await this._hass.connection.sendMessagePromise(this._kioskMsg(payload));
      } else {
        await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/add_suggestion", title, icon, color });
      }
      overlay.classList.remove("open");
      await this._fetchRewardsState();
    } catch (e) {
      errEl.textContent = (e && e.message) || this._t("rewards.modal.save_failed", "Couldn't save that - check the fields above.");
    }
  }
  async _approveSuggestion(suggestionId, costStars) {
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/rewards/approve_suggestion", suggestion_id: suggestionId, cost_stars: costStars }));
      await this._fetchRewardsState();
    } catch (e) {
    }
  }
  async _rejectSuggestion(suggestionId) {
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/rewards/reject_suggestion", suggestion_id: suggestionId }));
      await this._fetchRewardsState();
    } catch (e) {
    }
  }
  async _adjustBalance(userId, delta) {
    try {
      // routed through _kioskMsg, same fix and same reason as _openCreateEditRewardModal's own call to add_catalog_item
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/rewards/adjust_balance", user_id: userId, delta }));
      await this._fetchRewardsState();
    } catch (e) {
    }
  }
  // give some of the viewer's OWN stars to another household member - self-serve and instant
  _openGiftStarsModal(toUserId, toName) {
    const overlay = this._root.querySelector(".gift-stars-modal");
    const box = overlay.querySelector(".modal-box");
    const myBalance = this._balances[this._myUserId()] || 0;
    const toNameLabel = toName ? this._esc(toName) : this._t("rewards.gift.them_fallback", "them");
    box.innerHTML = `
      <button type="button" class="modal-close gift-stars-close" aria-label="${this._t("common.close", "Close")}">&#10005;</button>
      <h2>&#127873; ${this._t("rewards.gift.heading", "Gift stars to %name%", { name: toNameLabel })}</h2>
      <div class="m-hint">${myBalance === 1 ? this._t("rewards.gift.balance_hint_one", "You have %count% star.", { count: myBalance }) : this._t("rewards.gift.balance_hint_other", "You have %count% stars.", { count: myBalance })}</div>
      <div class="field"><label>${this._t("rewards.gift.amount_label", "How many stars")}</label><input type="number" class="gift-amount-input" min="1" max="${myBalance}" placeholder="1"></div>
      <div class="form-error gift-stars-error" hidden></div>
      <div class="modal-actions">
        <button class="cancel-btn gift-stars-cancel-btn">${this._t("common.cancel", "Cancel")}</button>
        <button class="save-btn gift-stars-send-btn">${this._t("rewards.gift.send_btn", "Send gift")}</button>
      </div>
    `;
    box.querySelector(".gift-stars-close").addEventListener("click", () => this._closeGiftStarsModal());
    box.querySelector(".gift-stars-cancel-btn").addEventListener("click", () => this._closeGiftStarsModal());
    box.querySelector(".gift-stars-send-btn").addEventListener("click", () => this._submitGiftStars(toUserId));
    const input = box.querySelector(".gift-amount-input");
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") this._submitGiftStars(toUserId);
    });
    overlay.classList.add("open");
    input.focus();
  }
  _closeGiftStarsModal() {
    const overlay = this._root.querySelector(".gift-stars-modal");
    if (overlay) overlay.classList.remove("open");
  }
  async _submitGiftStars(toUserId) {
    const overlay = this._root.querySelector(".gift-stars-modal");
    const box = overlay.querySelector(".modal-box");
    const errEl = box.querySelector(".gift-stars-error");
    const amount = parseInt(box.querySelector(".gift-amount-input").value, 10);
    if (!(amount > 0)) {
      errEl.textContent = this._t("rewards.gift.enter_amount", "Enter how many stars to gift.");
      errEl.hidden = false;
      return;
    }
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/rewards/gift_stars", to_user_id: toUserId, amount }));
      await this._fetchRewardsState();
      this._closeGiftStarsModal();
    } catch (e) {
      errEl.textContent = (e && e.message) || this._t("rewards.gift.send_failed", "Couldn't send the gift - check the balance and try again.");
      errEl.hidden = false;
    }
  }
  // manual stars adjustment - "Need a stars manage modal.
  _openManageStarsModal(userId) {
    const overlay = this._root.querySelector(".manage-stars-modal");
    const box = overlay.querySelector(".modal-box");
    const members = this._memberUsers();
    const preselect = userId || (members[0] && members[0].id) || "";
    const presetBtns = MANAGE_STARS_PRESETS.map(
      (n) => `<button type="button" class="preset-btn manage-stars-preset-btn" data-amount="${n}">${n}</button>`
    ).join("");
    box.innerHTML = `
      <button type="button" class="modal-close manage-stars-close" aria-label="${this._t("common.close", "Close")}">&#10005;</button>
      <h2>&#11088; ${this._t("rewards.manage_stars.heading", "Manage stars")}</h2>
      <div class="field"><label>${this._t("rewards.manage_stars.who_label", "Who")}</label>
        <select class="manage-stars-user">
          ${members.map((u) => `<option value="${u.id}" ${u.id === preselect ? "selected" : ""}>${this._esc(u.name)} (${this._balances[u.id] || 0} &#11088;)</option>`).join("")}
        </select>
      </div>
      <button type="button" class="manage-stars-history-btn">&#128220; ${this._t("rewards.manage_stars.view_history_btn", "View star history")}</button>
      <div class="preset-row manage-stars-preset-row">${presetBtns}</div>
      <div class="field"><label>${this._t("rewards.manage_stars.custom_amount_label", "Or a custom amount")}</label><input type="number" class="manage-stars-amount" min="1" step="1" placeholder="${this._t("rewards.manage_stars.custom_amount_placeholder", "e.g. 5")}"></div>
      <div class="manage-stars-sign-row">
        <button type="button" class="manage-stars-sign-btn manage-stars-add" data-sign="1">&#43; ${this._t("common.add", "Add")}</button>
        <button type="button" class="manage-stars-sign-btn manage-stars-subtract" data-sign="-1">&#8722; ${this._t("rewards.manage_stars.subtract_btn", "Subtract")}</button>
      </div>
      <div class="field"><label>${this._t("rewards.manage_stars.reason_label", "Reason (optional)")}</label><textarea class="manage-stars-reason" rows="2" placeholder="${this._t("rewards.manage_stars.reason_placeholder", "e.g. Grandma gave a bonus, or: was rude at dinner")}"></textarea></div>
      <div class="form-error manage-stars-error" hidden></div>
      <div class="modal-actions">
        <button class="cancel-btn manage-stars-cancel-btn">${this._t("common.cancel", "Cancel")}</button>
        <button class="save-btn manage-stars-save-btn">${this._t("common.save", "Save")}</button>
      </div>
    `;
    box.querySelector(".manage-stars-close").addEventListener("click", () => this._closeManageStarsModal());
    this._manageStarsSign = 1;
    const amountInput = box.querySelector(".manage-stars-amount");
    const markSign = () => {
      box.querySelector(".manage-stars-add").classList.toggle("selected", this._manageStarsSign === 1);
      box.querySelector(".manage-stars-subtract").classList.toggle("selected", this._manageStarsSign === -1);
    };
    markSign();
    box.querySelectorAll(".manage-stars-sign-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this._manageStarsSign = parseInt(btn.dataset.sign, 10);
        markSign();
      });
    });
    // Same "preset chip vs custom box, same field" relationship as the quick-timer modal's preset-btn/custom-minutes pair: tapping a preset just
    box.querySelectorAll(".manage-stars-preset-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        amountInput.value = btn.dataset.amount;
        box.querySelectorAll(".manage-stars-preset-btn").forEach((b) => b.classList.toggle("active", b === btn));
      });
    });
    amountInput.addEventListener("input", () => {
      box.querySelectorAll(".manage-stars-preset-btn").forEach((b) => b.classList.toggle("active", Number(b.dataset.amount) === Number(amountInput.value)));
    });
    box.querySelector(".manage-stars-cancel-btn").addEventListener("click", () => this._closeManageStarsModal());
    box.querySelector(".manage-stars-save-btn").addEventListener("click", () => this._submitManageStars());
    // As documented (see this method's own docstring and _balanceCardHtml's comment)
    box.querySelector(".manage-stars-history-btn").addEventListener("click", () => {
      const uid = box.querySelector(".manage-stars-user").value;
      this._closeManageStarsModal();
      this._openStarHistoryModal(uid);
    });
    overlay.classList.add("open");
    amountInput.focus();
  }
  _closeManageStarsModal() {
    const overlay = this._root.querySelector(".manage-stars-modal");
    if (overlay) overlay.classList.remove("open");
  }
  async _submitManageStars() {
    const overlay = this._root.querySelector(".manage-stars-modal");
    const box = overlay.querySelector(".modal-box");
    const errEl = box.querySelector(".manage-stars-error");
    const userId = box.querySelector(".manage-stars-user").value;
    const amount = parseInt(box.querySelector(".manage-stars-amount").value, 10);
    const reason = (box.querySelector(".manage-stars-reason").value || "").trim();
    if (!userId) {
      errEl.textContent = this._t("rewards.manage_stars.pick_who", "Pick who this is for.");
      errEl.hidden = false;
      return;
    }
    if (!(amount > 0)) {
      errEl.textContent = this._t("rewards.manage_stars.enter_positive_amount", "Enter a positive amount to add or subtract.");
      errEl.hidden = false;
      return;
    }
    // Reason is optional - only sent when non-empty so an omitted reason doesn't show up as a blank line in star history
    const delta = amount * (this._manageStarsSign === -1 ? -1 : 1);
    try {
      const msg = { type: "family_hub/rewards/adjust_balance", user_id: userId, delta };
      if (reason) msg.reason = reason;
      // routed through _kioskMsg - see _adjustBalance's own comment and chores_websocket_api.py's ws_adjust_balance for the full story
      await this._hass.connection.sendMessagePromise(this._kioskMsg(msg));
      await this._fetchRewardsState();
      this._closeManageStarsModal();
    } catch (e) {
      errEl.textContent = (e && e.message) || this._t("rewards.manage_stars.save_failed", "Couldn't save that adjustment - only an admin or someone with reward-override permission can.");
      errEl.hidden = false;
    }
  }
  // spend part of a banked reward - see const.py's REWARD_REDEEM_MODES docstring.
  async _useBank(itemId) {
    const current = this._banks[this._myUserId()] && this._banks[this._myUserId()][itemId];
    const it = this._catalog.find((c) => c.id === itemId);
    if (it && it.redeem_mode !== "banked") {
      try {
        await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/use_bank", item_id: itemId, amount: 1 });
        await this._fetchRewardsState();
      } catch (e) {
        // nothing saved any more: the refresh shows it
      }
      return;
    }
    const raw = window.prompt(this._t("rewards.bank.use_prompt", "How much to use now?"), current != null ? String(current) : "1");
    if (raw === null) return;
    const amount = parseFloat(raw);
    if (!(amount > 0)) return;
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/use_bank", item_id: itemId, amount });
      await this._fetchRewardsState();
    } catch (e) {
      // server reports the reason (e.g. insufficient_bank) via send_error; nothing actionable client-side beyond refreshing
    }
  }
  async _markFulfilled(redemptionId) {
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/mark_fulfilled", redemption_id: redemptionId });
      await this._fetchRewardsState();
    } catch (e) {
    }
  }
  async _markBankUsageFulfilled(usageId) {
    try {
      await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/mark_bank_usage_fulfilled", usage_id: usageId });
      await this._fetchRewardsState();
    } catch (e) {
    }
  }
  // the per-user "click a name, see everything" history view - a complete star ledger
  async _openStarHistoryModal(userId) {
    this._historyUserId = userId;
    this._historyLedger = [];
    const overlay = this._root.querySelector(".star-history-modal");
    overlay.classList.add("open");
    this._renderStarHistoryModal();
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/get_ledger", user_id: userId });
      this._historyLedger = (result && result.ledger) || [];
    } catch (e) {
      this._historyLedger = [];
    }
    this._renderStarHistoryModal();
  }
  // Turns one ledger/redemption/bank-usage entry into a common {at, icon, label
  _historyEventRow(kind, entry) {
    if (kind === "ledger") {
      const positive = entry.delta > 0;
      const icons = { chore_approved: "&#11088;", chore_overdue: "&#9888;", redeemed: "&#127873;", redemption_reversed: "&#8634;", manual_adjustment: "&#9998;" };
      return {
        at: entry.at,
        icon: icons[entry.source] || (positive ? "&#11088;" : "&#9888;"),
        label: entry.reason || (positive ? this._t("rewards.history.stars_added", "Stars added") : this._t("rewards.history.stars_deducted", "Stars deducted")),
        detail: `${positive ? "+" : ""}${entry.delta} &#11088; (balance ${entry.balance_after})`,
      };
    }
    if (kind === "redemption") {
      const label = entry.bank_delta
        ? this._t("rewards.history.banked", "Banked %title%", { title: entry.title })
        : this._t("rewards.history.redeemed", "Redeemed %title%", { title: entry.title });
      const pending = entry.requires_fulfillment && !entry.fulfilled ? ` - ${this._t("rewards.history.pending_suffix", "pending")}` : "";
      return {
        at: entry.redeemed_at,
        icon: "&#127873;",
        label: `${label}${pending}`,
        detail: entry.bank_delta ? `+${entry.bank_delta} ${entry.unit_label || ""} (&minus;${entry.cost_stars} &#11088;)` : `&minus;${entry.cost_stars} &#11088;`,
      };
    }
    // "usage"
    const pending = entry.requires_fulfillment && !entry.fulfilled ? ` - ${this._t("rewards.history.pending_suffix", "pending")}` : "";
    return {
      at: entry.used_at,
      icon: "&#128337;",
      label: `${this._t("rewards.history.used", "Used %title%", { title: entry.title })}${pending}`,
      detail: `&minus;${entry.amount} ${entry.unit_label || ""}`,
    };
  }
  _renderStarHistoryModal() {
    const box = this._root.querySelector(".star-history-box");
    if (!box) return;
    const userId = this._historyUserId;
    const rows = [
      ...this._historyLedger.map((e) => this._historyEventRow("ledger", e)),
      ...this._redemptions.filter((r) => r.user_id === userId).map((e) => this._historyEventRow("redemption", e)),
      ...this._bankUsages.filter((u) => u.user_id === userId).map((e) => this._historyEventRow("usage", e)),
    ].sort((a, b) => (b.at || "").localeCompare(a.at || ""));
    box.innerHTML = `
      <div class="star-history-header">
        <h3 class="star-history-title">${this._t("rewards.history.title", "%name%'s star history", { name: this._esc(this._userName(userId)) })}</h3>
        <button type="button" class="star-history-close-btn" title="${this._t("common.close", "Close")}">&#10005;</button>
      </div>
      <div class="star-history-list">
        ${
          rows.length
            ? rows.map((r) => `
              <div class="star-history-row">
                <span class="star-history-icon">${r.icon}</span>
                <span class="star-history-label">${this._esc(r.label)}</span>
                <span class="star-history-detail">${r.detail}</span>
                <span class="star-history-date">${r.at ? this._fmtDate(new Date(r.at)) : ""}</span>
              </div>
            `).join("")
            : `<div class="empty">${this._t("rewards.history.empty", "Nothing yet.")}</div>`
        }
      </div>
    `;
  }

  _balanceCardHtml(user) {
    const bal = this._balances[user.id] || 0;
    const isAdmin = this._isAdmin();
    // a "Gift" button on every OTHER household member's balance card - self-serve, like redemption (see _giftStars' own docstring)
    const canGift = user.id !== this._myUserId();
    // For someone who can_override_rewards, clicking the name itself now opens the Manage Stars modal pre-selected to that person
    const canManage = this._hasPermission("can_override_rewards");
    const nameTitle = canManage
      ? this._t("rewards.balance.manage_title", "Manually add or subtract %name%'s stars", { name: this._esc(user.name) })
      : this._t("rewards.balance.history_title", "See %name%'s full star history", { name: this._esc(user.name) });
    return `
      <div class="balance-card" style="border-color:${this._userColor(user.id)}">
        <span class="balance-dot" style="background:${this._userColor(user.id)}"></span>
        <button type="button" class="balance-name" data-user="${user.id}" title="${nameTitle}">${this._esc(user.name)}</button>
        <span class="balance-stars">&#11088; ${bal}</span>
        ${canGift ? `<button type="button" class="gift-stars-btn" data-user="${user.id}" data-name="${this._esc(user.name)}" title="${this._t("rewards.balance.gift_title", "Gift some of your own stars to %name%", { name: this._esc(user.name) })}">&#127873;</button>` : ""}
        ${canManage ? `<button type="button" class="manage-stars-for-btn" data-user="${user.id}" title="${this._t("rewards.balance.manage_title", "Manually add or subtract %name%'s stars", { name: this._esc(user.name) })}">&#9998;</button>` : ""}
        ${isAdmin ? `<span class="balance-adjust"><button class="adjust-minus-btn" data-user="${user.id}">-</button><button class="adjust-plus-btn" data-user="${user.id}">+</button></span>` : ""}
      </div>
    `;
  }
  // A malformed/missing color (anything not a clean #rrggbb hex string) falls back to no inline style at all
  _catalogAccentStyle(item) {
    const color = item && item.color;
    if (typeof color !== "string" || !/^#[0-9a-fA-F]{6}$/.test(color)) return "";
    return ` style="border: 2px solid ${color}; background: ${color}22;"`;
  }
  _catalogItemHtml(item) {
    const myBalance = this._balances[this._myUserId()] || 0;
    // 2026.11.2: a reward for certain people only - they can claim it; everyone else just sees who it's for
    const forMe = this._rewardFor(item, this._myUserId());
    const forLabel = this._rewardForLabel(item);
    const forBadge = forLabel ? `<div class="catalog-for-badge">&#128100; ${this._esc(forLabel)}</div>` : "";
    const affordable = myBalance >= (item.cost_stars || 0) && forMe;
    const mode = item.redeem_mode || "instant";
    // purely cosmetic "what this is really worth" label (e.g. "$20" or "2 hrs")
    const valueNote = item.value_note ? `<div class="catalog-value-note">${this._esc(item.value_note)}</div>` : "";
    const modeBadge =
      mode === "one_time" ? `<div class="catalog-mode-badge">${this._t("rewards.catalog.mode_one_time", "One-time")}</div>`
      : mode === "banked" ? `<div class="catalog-mode-badge">${this._t("rewards.catalog.mode_banked", "Stacks up")}</div>`
      : "";
    // A banked item shows the CURRENT VIEWER's own bank for it (not everyone's
    const myBank = (this._banks[this._myUserId()] && this._banks[this._myUserId()][item.id]) || 0;
    // 2026.11.2: an everyday reward can be saved for later (Companion's or the kid view's "Save it"), one at a time
    const bankDisplay =
      mode === "banked"
        ? `<div class="catalog-bank">${this._t("rewards.catalog.banked_amount", "Banked: %amount% %unit%", { amount: myBank, unit: this._esc(item.stack_unit_label || "") })}</div>`
        : myBank > 0 ? `<div class="catalog-bank">&#128230; ${this._t("rewards.catalog.saved_count", "%n% saved", { n: myBank })}</div>` : "";
    const useBankBtn = myBank > 0 ? `<button class="catalog-use-bank-btn" data-id="${item.id}">${this._t("rewards.catalog.use_btn", "Use")}</button>` : "";
    // timed rewards ("2 hours of gaming").
    const timerMinutes = Number(item.timer_minutes) || 0;
    const timerBadge = timerMinutes > 0 ? `<div class="catalog-timer-badge" title="${this._t("rewards.catalog.timer_badge_title", "Starts a %len% countdown when you use it", { len: this._formatTimerLength(timerMinutes) })}">&#9201; ${this._formatTimerLength(timerMinutes)}</div>` : "";
    // One running reward timer per person: while this viewer has one going, every timed reward's Claim is disabled and says why
    const myRewardTimer = this._rewardTimerFor(this._myUserId());
    const isMyRunningItem = !!(myRewardTimer && myRewardTimer.item_id === item.id);
    const blockedByOtherTimer = timerMinutes > 0 && !!myRewardTimer && !isMyRunningItem;
    const runningRow = isMyRunningItem
      ? `<div class="catalog-timer-running">&#9201; <span data-timer-uid="${myRewardTimer.uid}">${this._formatTimerRemaining(this._timerRemainingSeconds(myRewardTimer))}</span> ${this._t("rewards.catalog.left_suffix", "left")}
           <button class="catalog-timer-cancel-btn" data-uid="${myRewardTimer.uid}" title="${this._t("rewards.catalog.stop_timer_title", "Stop this timer")}">&#10005;</button>
         </div>`
      : "";
    const claimLabel = mode === "banked" ? this._t("common.add", "Add") : timerMinutes > 0 ? this._t("rewards.catalog.use_btn", "Use") : this._t("rewards.catalog.claim_btn", "Claim");
    // GitHub #50: a grown-up who manages rewards (usually with no stars of their own) can claim it for someone who has the stars
    const selfOk = affordable && !blockedByOtherTimer && !isMyRunningItem;
    const forOthers = this._claimTargets(item).some((u) => u.id !== this._myUserId());
    const claimEnabled = selfOk || forOthers;
    return `
      <div class="catalog-item" data-id="${item.id}"${this._catalogAccentStyle(item)}>
        <div class="catalog-icon">${item.icon || "&#127873;"}</div>
        <div class="catalog-title">${this._esc(item.title)}</div>
        <div class="catalog-cost">&#11088; ${item.cost_stars}</div>
        ${valueNote}
        ${forBadge}
        ${modeBadge}
        ${timerBadge}
        ${Number(item.screen_minutes) > 0 ? `<div class="catalog-screen">&#128241; ${this._esc(this._t("screen.plus_min", "+%n% min", { n: Number(item.screen_minutes) }))}</div>` : ""}
        ${bankDisplay}
        ${runningRow}
        <button class="claim-btn" data-id="${item.id}" data-timer="${timerMinutes}" ${claimEnabled ? "" : "disabled"} ${blockedByOtherTimer && !forOthers ? `title="${this._t("rewards.catalog.blocked_by_other_timer_title", "You've already got &quot;%title%&quot; running", { title: this._esc(myRewardTimer.title || this._t("rewards.catalog.generic_reward", "a reward")) })}"` : ""}>${isMyRunningItem ? this._t("rewards.catalog.running_btn", "Running") : claimLabel}</button>
        ${useBankBtn}
        <div class="claim-status"></div>
        ${this._manageOpen ? `<button class="manage-edit-btn" data-id="${item.id}" title="${this._t("common.edit", "Edit")}">&#9998;</button><button class="manage-delete-btn" data-id="${item.id}" title="${this._t("rewards.catalog.remove_title", "Remove")}">&times;</button>` : ""}
      </div>
    `;
  }
  _historyRowHtml(r) {
    // while managing, an admin gets a "clear" (delete, no refund) and a "reverse" (delete + refund the stars) button per entry
    const actions = this._manageOpen && this._isAdmin()
      ? `<span class="history-actions">
          <button type="button" class="history-reverse-btn" data-id="${r.id}" title="${this._t("rewards.history.reverse_title", "Reverse - delete and refund the stars")}">&#8634;</button>
          <button type="button" class="history-delete-btn" data-id="${r.id}" title="${this._t("rewards.history.clear_title", "Clear - delete without refunding")}">&times;</button>
        </span>`
      : `<span class="history-actions"></span>`;
    return `
      <div class="history-row">
        <span>${this._esc(this._userName(r.user_id))}</span>
        <span>${this._esc(r.title)}</span>
        <span>&#11088; ${r.cost_stars}</span>
        <span class="history-date">${r.redeemed_at ? this._fmtDate(new Date(r.redeemed_at)) : ""}</span>
        ${actions}
      </div>
    `;
  }
  // one row per pending reward_engine suggestion (get_state's own "suggestions" list, always included regardless of who's asking
  _suggestionRowHtml(s) {
    const canResolve = this._canAddRewardsDirectly();
    const actions = canResolve
      ? `<span class="suggestion-actions">
          <input type="number" class="suggestion-cost-input" min="0" placeholder="${this._t("rewards.suggestion.cost_placeholder", "Cost")}">
          <button type="button" class="suggestion-approve-btn" data-id="${s.id}" title="${this._t("rewards.suggestion.approve_title", "Approve and add to the catalog")}">&#10003;</button>
          <button type="button" class="suggestion-reject-btn" data-id="${s.id}" title="${this._t("rewards.suggestion.reject_title", "Reject")}">&times;</button>
        </span>`
      : `<span class="suggestion-pending">${this._t("rewards.suggestion.pending_approval", "Pending approval")}</span>`;
    return `
      <div class="suggestion-row" data-id="${s.id}">
        <div class="suggestion-icon">${s.icon || "&#127873;"}</div>
        <div class="suggestion-title">${this._esc(s.title)}</div>
        <div class="suggestion-by">${this._t("rewards.suggestion.suggested_by", "suggested by %name%", { name: this._esc(this._userName(s.submitted_by)) })}</div>
        ${actions}
      </div>
    `;
  }

  // one row per pending (requires_fulfillment, not yet fulfilled) redemption OR bank usage
  _pendingRowHtml(kind, entry) {
    const canResolve = this._canAddRewardsDirectly();
    const amountText = kind === "redemption" ? `&#11088; ${entry.cost_stars}` : `${entry.amount} ${this._esc(entry.unit_label || "")}`;
    const when = kind === "redemption" ? entry.redeemed_at : entry.used_at;
    const action = canResolve
      ? `<span class="suggestion-actions"><button type="button" class="pending-mark-done-btn" data-kind="${kind}" data-id="${entry.id}">${this._t("rewards.pending.mark_done_btn", "Mark done")}</button></span>`
      : `<span class="suggestion-pending">${this._t("rewards.pending.pending_label", "Pending")}</span>`;
    return `
      <div class="suggestion-row" data-id="${entry.id}">
        <div class="suggestion-icon">${kind === "redemption" ? "&#127873;" : "&#128337;"}</div>
        <div class="suggestion-title">${this._esc(entry.title)}</div>
        <div class="suggestion-by">${this._esc(this._userName(entry.user_id))} - ${amountText}${when ? ` - ${this._fmtDate(new Date(when))}` : ""}</div>
        ${action}
      </div>
    `;
  }
  // -- Kid-friendly view (2026.11.1) -------------------------------------------
  // kid_view: true draws a star jar and a picture shop for one child at a time; the setting alone decides (Manage catalog
  // shows the full card while it's open).
  _kidViewActive() {
    if (!this._config || !this._config.kid_view || this._manageOpen) return false;
    return true;
  }
  _kidPeople() {
    const members = this._limitToConfiguredPeople(this._memberUsers(), (u) => u.id);
    if (Array.isArray(this._config.people) && this._config.people.length) return members;
    const profiles = (this._settingsCache && this._settingsCache.userProfiles) || {};
    const kids = members.filter((u) => profiles[u.id] && profiles[u.id].isChildAccount);
    if (!kids.length) return members;
    // 2026.11.2: a grown-up signed in (or logged in with their PIN) still gets their own jar here, to get rewards for
    // themselves - never a shared kiosk login
    const me = this._myUserId();
    const mine = members.find((u) => u.id === me);
    if (mine && !kids.includes(mine) && !(profiles[me] && profiles[me].isKioskAccount)) kids.push(mine);
    return kids;
  }
  _kidSelected(kids) {
    const ids = kids.map((k) => k.id);
    // a tapped name pill picks whose jar this is (the same pills, and the same saved choice, as the full card)
    const picked = this._activePersonFilter(ids)[0];
    if (picked) return picked;
    const me = this._myUserId();
    if (this._kidSel && ids.includes(this._kidSel) && this._kidSelBy === me) return this._kidSel;
    // whoever is signed in (or logged in with their PIN) sees their own jar first
    this._kidSelBy = me;
    this._kidSel = ids.includes(me) ? me : ids[0] || null;
    return this._kidSel;
  }
  _kidGoalId(uid) {
    try { return window.localStorage.getItem(`familyHubRewardGoal_${uid}`) || ""; } catch (e) { return ""; }
  }
  _kidSetGoal(uid, itemId) {
    const cur = this._kidGoalId(uid);
    try {
      if (cur === itemId) window.localStorage.removeItem(`familyHubRewardGoal_${uid}`);
      else window.localStorage.setItem(`familyHubRewardGoal_${uid}`, itemId);
    } catch (e) { /* private window - the heart just doesn't stick */ }
    this._render();
  }
  _kidAvatarHtml(uid, cls) {
    const pic = this._userPicture(uid);
    const initial = (String(this._userName(uid) || "?").trim().charAt(0) || "?").toUpperCase();
    return `<span class="${cls}${pic ? " has-pic" : ""}" style="background-color:${this._userColor(uid)};${this._picStyle(pic)}">${pic ? "" : this._esc(initial)}</span>`;
  }
  _kidToast(text) {
    if (!this._root || !text) return;
    let el = this._root.querySelector(".kid-toast");
    if (!el) {
      el = document.createElement("div");
      el.className = "kid-toast";
      el.setAttribute("role", "status");
      this._root.appendChild(el);
    }
    el.textContent = text;
    el.classList.add("show");
    clearTimeout(this._kidToastTimer);
    this._kidToastTimer = setTimeout(() => el.classList.remove("show"), 4500);
  }
  _kidWhen(iso) {
    if (!iso) return "";
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    const days = Math.floor((new Date().setHours(0, 0, 0, 0) - new Date(d).setHours(0, 0, 0, 0)) / 86400000);
    if (days <= 0) return this._t("rewards.kid.today", "today");
    if (days === 1) return this._t("rewards.kid.yesterday", "yesterday");
    if (days < 7) {
      try { return this._fmtDate(d, { weekday: "short" }); } catch (e) { /* fall through */ }
    }
    return this._fmtDate(d);
  }
  _kidShopTileHtml(item, uid, bal, goalId, color) {
    const cost = Number(item.cost_stars) || 0;
    const left = Math.max(0, cost - bal);
    const timerMinutes = Number(item.timer_minutes) || 0;
    const myTimer = uid === this._myUserId() ? this._rewardTimerFor(uid) : null;
    const running = !!(myTimer && myTimer.item_id === item.id);
    const blocked = timerMinutes > 0 && !!myTimer && !running;
    const hearted = goalId === item.id;
    let action;
    if (running) action = `<span class="kid-get is-running">&#9201; <span data-timer-uid="${myTimer.uid}">${this._formatTimerRemaining(this._timerRemainingSeconds(myTimer))}</span></span>`;
    else if (left) action = `<span class="kid-need">${this._esc(this._t("rewards.kid.n_more", "%n% more ⭐", { n: String(left) }))}<span class="kid-bar"><i style="width:${cost ? Math.min(100, Math.round((bal / cost) * 100)) : 0}%"></i></span></span>`;
    else if (this._kidConfirm === item.id && this._kidCanSave(item)) action = `<span class="kid-two"><button class="kid-get is-sure" data-id="${item.id}" data-uid="${this._escAttr(uid)}" data-go="1">${this._esc(this._t("rewards.kid.use_now", "Use now"))}</button><button class="kid-get is-save" data-id="${item.id}" data-uid="${this._escAttr(uid)}" data-go="save">&#128230; ${this._esc(this._t("rewards.kid.save_it", "Save it"))}</button></span>`;
    else if (this._kidConfirm === item.id) action = `<button class="kid-get is-sure" data-id="${item.id}" data-uid="${this._escAttr(uid)}" data-go="1">${this._esc(this._t("rewards.kid.sure", "Yes, get it!"))}</button>`;
    else action = `<button class="kid-get" data-id="${item.id}" data-uid="${this._escAttr(uid)}"${blocked ? " disabled" : ""}>${this._esc(this._t("rewards.kid.get_it", "Get it!"))}</button>`;
    return `
      <div class="kid-rw${left ? " locked" : ""}${hearted ? " hearted" : ""}" data-id="${item.id}">
        <button class="kid-heart" data-id="${item.id}" data-uid="${this._escAttr(uid)}" title="${this._escAttr(hearted ? this._t("rewards.kid.unsave", "Stop saving for this") : this._t("rewards.kid.save_for", "Save up for this"))}" aria-pressed="${hearted ? "true" : "false"}">${hearted ? "&#128154;" : "&#129293;"}</button>
        <span class="kid-pic" style="background:color-mix(in srgb, ${item.color || color} 22%, #fff)">${item.icon ? this._esc(item.icon) : "&#127873;"}</span>
        <b>${this._esc(item.title)}</b>
        <span class="kid-cost">&#11088; ${cost}${timerMinutes ? ` <small>&#9201; ${this._esc(this._formatTimerLength(timerMinutes))}</small>` : ""}</span>
        ${this._kidSavedHtml(item, uid)}
        ${action}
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
  _kidViewHtml() {
    const kids = this._kidPeople();
    if (!kids.length) {
      return this._isJustMeCard()
        ? `<div class="empty just-me-empty">${this._esc(this._t("rewards.empty.just_me", "This card shows whoever is signed in. Sign in (or log in with your PIN) as someone in the household to see your stars."))}</div>`
        : `<div class="empty">${this._t("rewards.empty.no_members", "No one's been added to Family Hub yet - add people under Settings on the calendar dashboard.")}</div>`;
    }
    const uid = this._kidSelected(kids);
    const color = this._userColor(uid);
    const bal = Number(this._balances[uid]) || 0;
    const items = (this._catalog || []).filter((it) => this._rewardFor(it, uid)).sort((a, b) => (Number(a.cost_stars) || 0) - (Number(b.cost_stars) || 0));
    const pinned = this._kidGoalId(uid);
    const goal = items.find((it) => it.id === pinned) || items.find((it) => (Number(it.cost_stars) || 0) > bal) || null;
    let goalHtml = "";
    if (goal) {
      const cost = Number(goal.cost_stars) || 0;
      const left = Math.max(0, cost - bal);
      goalHtml = `
        <div class="kid-goalbox">
          <h3>${goal.id === pinned ? "&#128154;" : "&#11088;"} ${this._esc(this._t("rewards.kid.saving_for", "Saving for"))}</h3>
          <div class="kid-goalrow"><span class="kid-gi">${goal.icon ? this._esc(goal.icon) : "&#127873;"}</span>
            <span class="kid-goaltxt"><b>${this._esc(goal.title)}</b>
              <span>${this._esc(left === 1 ? this._t("rewards.kid.one_more", "Just 1 more star!") : left ? this._t("rewards.kid.n_more_to_go", "%n% more stars to go!", { n: String(left) }) : this._t("rewards.kid.can_get_now", "You can get it now!"))}</span>
              <span class="kid-bar"><i style="width:${cost ? Math.min(100, Math.round((bal / cost) * 100)) : 100}%"></i></span>
            </span></div>
          ${goal.id === pinned ? "" : `<div class="kid-hint">${this._esc(this._t("rewards.kid.tap_heart", "Tap a heart to pick what you're saving for."))}</div>`}
        </div>`;
    }
    const waiting = this._redemptions.filter((r) => r.user_id === uid && r.requires_fulfillment && !r.fulfilled);
    const waitHtml = waiting.length
      ? `<div class="kid-wait"><h3>&#9203; ${this._esc(this._t("rewards.kid.waiting", "Waiting for a grown-up"))}</h3>${waiting.slice(0, 4).map((r) => {
        const it = this._catalog.find((c) => c.id === r.item_id);
        return `<div class="kid-wait-row">${it && it.icon ? this._esc(it.icon) : "&#127873;"} ${this._esc(r.title)} <span>${this._esc(this._kidWhen(r.redeemed_at))}</span></div>`;
      }).join("")}</div>` : "";
    const got = this._redemptions.filter((r) => r.user_id === uid && (!r.requires_fulfillment || r.fulfilled)).slice(0, 5);
    const shelf = got.length
      ? `<div class="kid-shelf"><h3>&#127941; ${this._esc(this._t("rewards.kid.got", "%name% got", { name: this._userName(uid) }))}</h3>${got.map((r) => {
        const it = this._catalog.find((c) => c.id === r.item_id);
        return `<span class="kid-trophy">${it && it.icon ? this._esc(it.icon) : "&#127873;"} ${this._esc(r.title)} <span>&middot; ${this._esc(this._kidWhen(r.redeemed_at))}</span></span>`;
      }).join("")}</div>` : "";
    const shop = items.length
      ? `<div class="kid-shop">${items.map((it) => this._kidShopTileHtml(it, uid, bal, pinned, color)).join("")}</div>`
      : `<div class="empty">${this._t("rewards.empty.no_catalog", "No rewards in the catalog yet.")}</div>`;
    return `
      <div class="kid-body" style="--kid-c:${color}">
        <div class="kid-jar">
          ${this._kidAvatarHtml(uid, "kid-big")}
          <div class="kid-nm">${this._esc(this._userName(uid))}</div>
          <div class="kid-count">&#11088; ${bal}<small>${this._esc(this._t("rewards.kid.to_spend", "stars to spend"))}</small></div>
          ${this._screenLeftHtml(uid)}
          ${goalHtml}
          ${this._goalsInRewardsEnabled() ? this._kidGoalsHtml(uid, color) : ""}
          ${waitHtml}
        </div>
        <div class="kid-right">
          <h2>${this._esc(this._t("rewards.kid.what_can_i_get", "What can I get?"))}</h2>
          ${shop}
          ${shelf}
        </div>
      </div>`;
  }
  // an everyday reward without a timer can be kept for later (2026.11.2)
  _kidCanSave(item) {
    return (!item.redeem_mode || item.redeem_mode === "instant") && !(Number(item.timer_minutes) > 0);
  }
  // how many they saved of an everyday reward (or banked of a "Stacks up" one), with Use one
  _kidSavedHtml(item, uid) {
    const n = Number((this._banks[uid] || {})[item.id]) || 0;
    if (!(n > 0)) return "";
    const label = item.redeem_mode === "banked"
      ? this._t("rewards.catalog.banked_amount", "Banked: %amount% %unit%", { amount: n, unit: this._esc(item.stack_unit_label || "") })
      : `&#128230; ${this._t("rewards.catalog.saved_count", "%n% saved", { n })}`;
    return `<span class="kid-saved">${label}</span><button class="kid-use" data-id="${item.id}" data-uid="${this._escAttr(uid)}">${this._esc(this._t("rewards.kid.use_one", "Use one"))}</button>`;
  }
  async _kidUse(itemId, uid) {
    const item = this._catalog.find((it) => it.id === itemId);
    if (!item) return;
    const me = this._myUserId();
    if (uid !== me && !this._hasPermission("can_override_rewards")) {
      this._kidToast(this._t("rewards.kid.login_first", "Log in as %name% with your PIN to get this.", { name: this._userName(uid) }));
      if (this._kioskLoginUsers && this._kioskLoginUsers.length) this._openKioskLoginModal();
      return;
    }
    const have = Number((this._banks[uid] || {})[itemId]) || 0;
    const amount = item.redeem_mode === "banked" ? Math.min(Number(item.stack_unit_amount) || 1, have) : 1;
    try {
      const msg = { type: "family_hub/rewards/use_bank", item_id: itemId, amount };
      if (uid !== me) msg.user_id = uid;
      await this._hass.connection.sendMessagePromise(this._kioskMsg(msg));
      this._kidToast(item.requires_fulfillment
        ? this._t("rewards.kid.asked", "🎉 Got it! A grown-up will help with %title%.", { title: item.title })
        : this._t("rewards.kid.enjoy", "🎉 Enjoy %title%!", { title: item.title }));
    } catch (e) {
      this._kidToast((e && e.message) || "");
    }
    await this._fetchRewardsState();
  }
  async _kidGet(itemId, uid, save) {
    this._kidConfirm = null;
    const item = this._catalog.find((it) => it.id === itemId);
    if (!item) return;
    const timed = Number(item.timer_minutes) > 0;
    const me = this._myUserId();
    if (uid !== me && (timed || !this._hasPermission("can_override_rewards"))) {
      this._render();
      this._kidToast(this._t("rewards.kid.login_first", "Log in as %name% with your PIN to get this.", { name: this._userName(uid) }));
      if (this._kioskLoginUsers && this._kioskLoginUsers.length) this._openKioskLoginModal();
      return;
    }
    if (timed) {
      await this._startRewardTimer(itemId);
      return;
    }
    try {
      const msg = { type: "family_hub/rewards/redeem", item_id: itemId };
      if (uid !== me) msg.user_id = uid;
      if (save) msg.save = true;
      await this._hass.connection.sendMessagePromise(this._kioskMsg(msg));
      this._kidToast(save
        ? this._t("rewards.kid.saved", "📦 Saved! Use it whenever you like.")
        : item.requires_fulfillment
        ? this._t("rewards.kid.asked", "🎉 Got it! A grown-up will help with %title%.", { title: item.title })
        : this._t("rewards.kid.enjoy", "🎉 Enjoy %title%!", { title: item.title }));
    } catch (e) {
      this._kidToast((e && e.message) || this._t("rewards.catalog.not_enough_stars", "Not enough stars yet."));
    }
    await this._fetchRewardsState();
  }
  _onKidClick(e) {
    const heart = e.target.closest(".kid-heart");
    if (heart) {
      this._kidSetGoal(heart.dataset.uid, heart.dataset.id);
      return true;
    }
    const use = e.target.closest(".kid-use");
    if (use && use.dataset.id) {
      this._kidUse(use.dataset.id, use.dataset.uid);
      return true;
    }
    const get = e.target.closest(".kid-get");
    if (get && !get.disabled && get.dataset.id) {
      if (get.dataset.go === "1") this._kidGet(get.dataset.id, get.dataset.uid);
      else if (get.dataset.go === "save") this._kidGet(get.dataset.id, get.dataset.uid, true);
      else {
        // two taps, so a bump doesn't spend the stars: the first turns the button into "Yes, get it!" for a few seconds
        this._kidConfirm = get.dataset.id;
        clearTimeout(this._kidConfirmTimer);
        this._kidConfirmTimer = setTimeout(() => { this._kidConfirm = null; this._render(); }, 5000);
        this._render();
      }
      return true;
    }
    // a goal's buttons are handled like on the normal view
    if (e.target.closest(".goal-log-btn, .goal-approve-btn, .goal-reject-btn, .goal-complete-btn")) return false;
    return !!e.target.closest(".kid-view");
  }
  _renderKidChrome(kidOn) {
    const root = this._root;
    root.querySelector("ha-card").classList.toggle("kid-mode", kidOn);
    const view = root.querySelector(".kid-view");
    if (!kidOn) {
      if (view) view.innerHTML = "";
      return;
    }
    // the same header buttons, for the same people, as the full card
    root.querySelector(".manage-btn").hidden = !this._isAdmin();
    root.querySelector(".manage-btn").textContent = this._t("rewards.header.manage_catalog_btn", "Manage catalog");
    root.querySelector(".manage-stars-btn").hidden = !this._hasPermission("can_override_rewards");
    const kids = this._kidPeople();
    this._renderPersonPills(kids.map((u) => ({ id: u.id, name: u.name, color: this._userColor(u.id), count: `\u2B50${this._balances[u.id] || 0}` })));
    const picked = this._kidSelected(kids);
    root.querySelectorAll(".person-pill").forEach((b) => {
      const on = b.dataset.personId === picked;
      b.classList.toggle("active-filter", on);
      b.classList.toggle("dimmed", !on);
    });
    root.querySelector(".title").innerHTML = `&#127942; ${this._esc(this._config.title && this._config.title !== "Rewards" ? this._config.title : this._t("rewards.kid.title", "Rewards"))}`;
    view.innerHTML = this._kidViewHtml();
  }

  _render() {
    if (!this._root) return;
    this._root.querySelector(".title").textContent = this._config.title;
    // kid-friendly view (kid_view in the card config) - see _kidViewHtml
    const kidOn = this._kidViewActive();
    this._renderKidChrome(kidOn);
    if (kidOn) return;
    const manageBtn = this._root.querySelector(".manage-btn");
    manageBtn.hidden = !this._isAdmin();
    manageBtn.textContent = this._manageOpen
      ? this._t("rewards.header.done_managing_btn", "Done managing")
      : this._t("rewards.header.manage_catalog_btn", "Manage catalog");
    // gated on PERMISSION_REWARD_OVERRIDE specifically (not plain _isAdmin like the catalog button above)
    this._root.querySelector(".manage-stars-btn").hidden = !this._hasPermission("can_override_rewards");

    const allMemberUsers = this._limitToConfiguredPeople(this._memberUsers(), (u) => u.id);
    // person pills - see _renderPersonPills.
    this._renderPersonPills(allMemberUsers.map((u) => ({ id: u.id, name: u.name, color: this._userColor(u.id), count: `\u2B50${this._balances[u.id] || 0}` })));
    const shownIds = this._activePersonFilter(allMemberUsers.map((u) => u.id));
    // someone left off this card in the editor ("People on this card") stays out of goals/suggestions/pending/history too, not just the balances.
    const configured = Array.isArray(this._config.people) && this._config.people.length ? new Set(allMemberUsers.map((u) => u.id)) : null;
    const isShown = (userId) => (!configured || configured.has(userId)) && (!shownIds.length || shownIds.includes(userId));
    const memberUsers = allMemberUsers.filter((u) => isShown(u.id));
    this._root.querySelector(".balances").innerHTML = memberUsers.length
      ? memberUsers.map((u) => this._balanceCardHtml(u)).join("")
      : this._isJustMeCard()
      ? `<div class="empty just-me-empty">${this._esc(this._t("rewards.empty.just_me", "This card shows whoever is signed in. Sign in (or log in with your PIN) as someone in the household to see your stars."))}</div>`
      : `<div class="empty">${this._t("rewards.empty.no_members", "No one's been added to Family Hub yet - add people under Settings on the calendar dashboard.")}</div>`;

    const shownCatalog = this._catalog.filter((it) => this._rewardFor(it, this._myUserId()) || this._isAdmin() || this._hasPermission("can_override_rewards") || this._canAddRewardsDirectly());
    this._root.querySelector(".catalog").innerHTML = shownCatalog.length
      ? shownCatalog.map((it) => this._catalogItemHtml(it)).join("")
      : `<div class="empty">${this._t("rewards.empty.no_catalog", "No rewards in the catalog yet.")}</div>`;

    // an embedded Goals section, only ever shown when the household's own goalsShowInRewards Settings toggle is on
    const goalsTitle = this._root.querySelector(".goals-title");
    const goalsList = this._root.querySelector(".goals");
    const goalsEnabled = this._goalsInRewardsEnabled();
    // archived goals (household hit "Complete" on them - see _archiveGoal/goal-complete-btn above) are left out of this embedded list entirely
    const visibleGoals = this._goals.filter((g) => g.status !== GOAL_STATUS_ARCHIVED && isShown(g.assigned_to));
    goalsTitle.hidden = !goalsEnabled || !visibleGoals.length;
    goalsList.innerHTML = goalsEnabled && visibleGoals.length ? visibleGoals.map((g) => this._goalRowHtml(g)).join("") : "";

    // pending suggestions are visible to EVERYONE whenever there are any
    const suggestionsTitle = this._root.querySelector(".suggestions-title");
    const suggestionsList = this._root.querySelector(".suggestions");
    const shownSuggestions = this._suggestions.filter((s) => isShown(s.submitted_by));
    const hasSuggestions = shownSuggestions.length > 0;
    suggestionsTitle.hidden = !hasSuggestions;
    suggestionsList.innerHTML = hasSuggestions ? shownSuggestions.map((s) => this._suggestionRowHtml(s)).join("") : "";

    // pending (requires_fulfillment, not yet fulfilled) redemptions and bank uses, combined into one list, most-recent-first
    const pendingTitle = this._root.querySelector(".pending-title");
    const pendingList = this._root.querySelector(".pending");
    const pendingEntries = [
      ...this._redemptions.filter((r) => r.requires_fulfillment && !r.fulfilled && isShown(r.user_id)).map((r) => ({ kind: "redemption", entry: r, at: r.redeemed_at })),
      ...this._bankUsages.filter((u) => u.requires_fulfillment && !u.fulfilled && isShown(u.user_id)).map((u) => ({ kind: "usage", entry: u, at: u.used_at })),
    ].sort((a, b) => (b.at || "").localeCompare(a.at || ""));
    pendingTitle.hidden = !pendingEntries.length;
    pendingList.innerHTML = pendingEntries.length ? pendingEntries.map((p) => this._pendingRowHtml(p.kind, p.entry)).join("") : "";

    const shownRedemptions = this._redemptions.filter((r) => isShown(r.user_id));
    this._root.querySelector(".history").innerHTML = shownRedemptions.length
      ? shownRedemptions.slice(0, 10).map((r) => this._historyRowHtml(r)).join("")
      : `<div class="empty">${this._t("rewards.empty.no_history", "Nothing redeemed yet.")}</div>`;
  }

  _css() {
    return `
      /* 2026.11.1 kid-friendly view (kid_view) */
      .kid-view { display: none; }
      ha-card.kid-mode .kid-view { display: flex; flex-direction: column; gap: 14px; flex: 1; min-height: 0; overflow-y: auto; }
      ha-card.kid-mode > :not(.header):not(.kid-view):not(.person-pills) { display: none !important; }
      ha-card.kid-mode .title { font-size: 24px; }
      .has-pic { color: transparent !important; }
      .kid-body { display: flex; flex-wrap: wrap; gap: 16px; align-items: flex-start; }
      .kid-screen { font-size: 15px; font-weight: 700; padding: 4px 12px; border-radius: 999px; background: rgba(0, 0, 0, 0.06); }
      .catalog-screen { font-size: 12px; font-weight: 700; color: var(--fc-text-secondary); }
      .m-screen-row { display: flex; align-items: center; gap: 8px; margin: 4px 0 10px; font-weight: 600; }
      .m-screen-minutes-field[hidden] { display: none; }
      .kid-jar { flex: 0 1 300px; min-width: 240px; border-radius: 24px; padding: 18px 16px; display: flex; flex-direction: column; align-items: center; gap: 10px; text-align: center;
        background: linear-gradient(180deg, color-mix(in srgb, var(--kid-c) 32%, var(--fc-bg)), color-mix(in srgb, var(--kid-c) 12%, var(--fc-bg))); }
      .kid-big { width: 96px; height: 96px; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 44px; font-weight: 800; color: #fff; border: 5px solid #fff; box-shadow: 0 2px 8px rgba(0,0,0,0.14); background-size: cover; background-position: center; }
      .kid-nm { font-size: 26px; font-weight: 800; }
      .kid-count { font-size: 44px; font-weight: 800; line-height: 1; }
      .kid-count small { display: block; font-size: 14px; font-weight: 700; color: var(--fc-text-secondary); margin-top: 4px; }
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
      .kid-goalbox, .kid-wait { width: 100%; box-sizing: border-box; background: var(--fc-card); border-radius: 18px; padding: 12px 14px; text-align: left; }
      .kid-goalbox h3, .kid-wait h3, .kid-shelf h3 { margin: 0 0 8px; font-size: 15px; font-weight: 800; }
      .kid-goalrow { display: flex; align-items: center; gap: 12px; }
      .kid-gi { font-size: 34px; line-height: 1; }
      .kid-goaltxt { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
      .kid-goaltxt b { font-size: 16px; }
      .kid-goaltxt > span:not(.kid-bar) { font-size: 13px; color: var(--fc-text-secondary); }
      .kid-hint { margin-top: 8px; font-size: 12px; color: var(--fc-text-secondary); }
      .kid-bar { display: block; flex: none; height: 10px; background: var(--fc-surface-alt); border-radius: 999px; overflow: hidden; }
      .kid-bar i { display: block; height: 100%; border-radius: 999px; background: var(--kid-c); }
      .kid-wait-row { display: flex; gap: 6px; font-size: 14px; font-weight: 700; padding: 3px 0; }
      .kid-wait-row span { margin-left: auto; font-weight: 400; color: var(--fc-text-secondary); }
      .kid-right { flex: 1 1 360px; min-width: 0; display: flex; flex-direction: column; gap: 12px; }
      .kid-right h2 { margin: 0; font-size: 20px; font-weight: 800; }
      .kid-shop { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; }
      .kid-rw { position: relative; background: var(--fc-card); border-radius: 20px; padding: 14px 10px 12px; display: flex; flex-direction: column; align-items: center; gap: 6px; text-align: center; box-shadow: 0 2px 0 rgba(0,0,0,0.06); }
      .kid-rw.hearted { box-shadow: 0 0 0 3px #4caf50; }
      .kid-rw b { font-size: 15px; line-height: 1.2; overflow-wrap: anywhere; }
      .kid-pic { width: 72px; height: 72px; border-radius: 22px; display: flex; align-items: center; justify-content: center; font-size: 42px; line-height: 1; }
      .kid-rw.locked .kid-pic { filter: saturate(0.5); opacity: 0.75; }
      .kid-cost { font-size: 14px; font-weight: 800; color: #8a6100; }
      .kid-cost small { font-weight: 700; color: var(--fc-text-secondary); }
      .kid-heart { position: absolute; top: 6px; right: 6px; border: none; background: none; font-size: 20px; line-height: 1; cursor: pointer; padding: 4px; }
      .catalog-for-badge { font-size: 11px; font-weight: 700; color: var(--fc-text-secondary); margin-top: 2px; }
      .m-for-pills { display: flex; flex-wrap: wrap; gap: 6px; }
      .m-for-pill { border: 1.5px solid var(--fc-border); border-radius: 999px; padding: 5px 12px; background: var(--fc-card); color: var(--fc-text); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; }
      .m-for-pill.on { background: var(--pill-c, var(--fc-accent)); border-color: var(--pill-c, var(--fc-accent)); color: #fff; }
      .m-for-everyone.on { background: var(--fc-accent); border-color: var(--fc-accent); color: var(--fc-accent-text); }
      .kid-get { margin-top: auto; border: none; border-radius: 999px; padding: 9px 18px; background: #4caf50; color: #fff; font: inherit; font-size: 15px; font-weight: 800; cursor: pointer; }
      .kid-two { margin-top: auto; display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; }
      .kid-two .kid-get { margin-top: 0; padding: 8px 12px; font-size: 14px; }
      .kid-get.is-save { background: #7b61c9; }
      .kid-saved { font-size: 13px; font-weight: 700; margin-top: 2px; }
      .kid-use { margin-top: 4px; border: none; border-radius: 999px; padding: 6px 14px; background: #3b82c4; color: #fff; font: inherit; font-size: 13px; font-weight: 800; cursor: pointer; }
      .kid-get.is-sure { background: #f0a030; }
      .kid-get.is-running { background: var(--fc-surface-alt); color: var(--fc-text); }
      .kid-get[disabled] { opacity: 0.45; cursor: default; }
      .kid-need { margin-top: auto; width: 100%; font-size: 13px; font-weight: 700; color: var(--fc-text-secondary); display: flex; flex-direction: column; gap: 4px; }
      .kid-shelf { background: var(--fc-card); border-radius: 18px; padding: 12px 14px; }
      .kid-trophy { display: inline-flex; gap: 4px; margin: 0 14px 4px 0; font-size: 14px; font-weight: 700; }
      .kid-trophy span { font-weight: 400; color: var(--fc-text-secondary); }
      .kid-toast { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%) translateY(20px); opacity: 0; background: #3b352c; color: #fff; padding: 10px 18px; border-radius: 999px; font-weight: 700; z-index: 950; pointer-events: none; transition: opacity 0.2s ease, transform 0.2s ease; max-width: 90%; text-align: center; }
      .kid-toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
      :host([eink]) .kid-jar, :host([eink]) .kid-rw, :host([eink]) .kid-goalbox, :host([eink]) .kid-shelf, :host([eink]) .kid-wait { background: #fff !important; border: 3px solid #000; }
      :host([eink]) .kid-bar i, :host([eink]) .kid-get { background: #000 !important; color: #fff; }
      :host([eink]) .kid-pic { background: #fff !important; border: 2px solid #000; filter: grayscale(1); }
      /* position:relative is the containing block .add-reward-fab
         needs when [fab-position="card"] switches it to position:absolute. */
      :host { display: block; height: 100%; position: relative; font-family: var(--fc-font-family, "Arial Rounded MT Std", "Arial Rounded MT", "Varela Round", -apple-system, "Segoe UI Rounded", "Segoe UI", Roboto, sans-serif);
        --fc-bg: #fbf7e5; --fc-card: #f5f3f0; --fc-border: #e6ddc4; --fc-text: #423d34; --fc-text-secondary: #96877a;
        --fc-accent: #8f5a00; --fc-accent-text: #fff8ea; --fc-accent2: #305545; --fc-accent3: #b5583c;
        --fc-surface-alt: #efe6cf; --fc-surface2: #f2eede; }
      ha-card { background: var(--fc-bg); background-image: var(--fc-bg-overlay-image, none), var(--fc-bg-image, none); background-size: cover, var(--fc-bg-size, cover); background-position: center, var(--fc-bg-position, center); color: var(--fc-text); padding: 14px; height: 100%; box-sizing: border-box; overflow-y: auto; }
      .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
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
      .actions { display: flex; align-items: center; gap: 8px; }
      .manage-btn { border: none; border-radius: 12px; padding: 6px 12px; font-size: 12px; font-weight: 700; background: var(--fc-surface-alt); color: var(--fc-text); cursor: pointer; }
      .manage-stars-btn { border: none; border-radius: 12px; padding: 6px 12px; font-size: 12px; font-weight: 700; background: var(--fc-surface-alt); color: var(--fc-text); cursor: pointer; }
      /* kiosk PIN login button + modal - same shape as
         family-hub-chores-card.js's own identical copy. .active here means
         "someone is currently logged in", same as manage-btn's own toggle. */
      .kiosk-login-btn { border: 1px solid var(--fc-border); border-radius: 12px; padding: 6px 12px; font-size: 12px; font-weight: 700; background: var(--fc-surface-alt); color: var(--fc-text); cursor: pointer; }
      .kiosk-login-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .kiosk-login-box { max-width: 360px; }
      .kiosk-login-user-picker { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
      .kiosk-login-user-btn { border: 2px solid var(--fc-border); border-radius: 12px; padding: 10px 14px; font-weight: 700; background: var(--fc-card); color: var(--fc-text); cursor: pointer; }
      .kiosk-login-user-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .kiosk-login-empty { color: var(--fc-text-secondary); font-size: 13px; }
      .kiosk-login-pin-input { width: 100%; box-sizing: border-box; font-size: 22px; letter-spacing: 6px; text-align: center; padding: 10px; border-radius: 10px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); }
      .kiosk-login-error { color: #b3462c; font-size: 13px; min-height: 18px; margin-top: 6px; }
      .section-title { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .04em; color: var(--fc-text-secondary); margin: 14px 0 6px; }
      .balances { display: flex; gap: 8px; flex-wrap: wrap; }
      .balance-card { display: flex; align-items: center; gap: 6px; background: var(--fc-card); border: 2px solid; border-radius: 12px; padding: 6px 10px; font-size: 13px; font-weight: 700; }
      .balance-dot { width: 9px; height: 9px; border-radius: 50%; }
      /* the name is now a button (click for Star History) - reset
         it back to plain inline text visually, same font/weight/color the
         old plain <span> had, so this reads as a label that happens to be
         tappable rather than looking like a generic browser button. */
      .balance-name { border: none; background: none; padding: 0; margin: 0; font: inherit; font-weight: 700; color: var(--fc-text); cursor: pointer; text-decoration: underline dotted; text-underline-offset: 2px; }
      .balance-stars { color: var(--fc-accent); }
      .balance-adjust { display: flex; gap: 2px; margin-left: 4px; }
      .balance-adjust button { border: none; border-radius: 50%; width: 18px; height: 18px; line-height: 1; background: var(--fc-surface-alt); color: var(--fc-text); cursor: pointer; font-weight: 800; }
      .gift-stars-btn { border: none; border-radius: 50%; width: 20px; height: 20px; line-height: 1; background: var(--fc-surface-alt); cursor: pointer; font-size: 12px; padding: 0; }
      .manage-stars-for-btn { border: none; border-radius: 50%; width: 20px; height: 20px; line-height: 1; background: var(--fc-surface-alt); cursor: pointer; font-size: 11px; padding: 0; }
      /* the "View star history" link inside the Manage Stars
         modal (see _openManageStarsModal's comment on why it's here) -
         deliberately styled as a plain understated text link, not a full
         button, so it doesn't compete with Save/Cancel or the Add/Subtract
         toggle for attention - it's a secondary way out of this modal, not
         part of the add/subtract task the modal is otherwise entirely for. */
      .manage-stars-history-btn { display: block; border: none; background: none; padding: 4px 0 2px; margin: 0 0 8px; font: inherit; font-size: 12px; font-weight: 700; color: var(--fc-accent); cursor: pointer; text-decoration: underline dotted; text-underline-offset: 2px; }
      .manage-stars-sign-row { display: flex; gap: 8px; margin: 8px 0; }
      .manage-stars-sign-btn { flex: 1; border: 2px solid var(--fc-border); border-radius: 10px; padding: 8px; font-weight: 700; background: var(--fc-card); color: var(--fc-text); cursor: pointer; }
      .manage-stars-sign-btn.selected { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      /* v1.110.7: quick common-amount chips, same visual pattern as
         family-hub-active-timers-card.js's own .preset-row/.preset-btn. */
      .preset-row { display: flex; gap: 6px; margin: 4px 0 2px; }
      .preset-btn { flex: 1; border: 2px solid var(--fc-border); border-radius: 10px; padding: 8px 4px; font-size: 13px; font-weight: 800; background: var(--fc-surface2); color: var(--fc-text); cursor: pointer; }
      .preset-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .manage-stars-modal textarea { width: 100%; box-sizing: border-box; font: inherit; border-radius: 10px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); padding: 8px; resize: vertical; }
      .catalog { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 10px; }
      .catalog-item { background: var(--fc-card); border-radius: 12px; padding: 10px; text-align: center; position: relative; box-shadow: var(--fc-shadow, 0 2px 5px rgba(0,0,0,0.08)); display: flex; flex-direction: column; }
      /* "Liquid glass" support, same convention as
         family-week-calendar-card.js - see that file's own comment on its
         backdrop-filter rule for the full reasoning. Zero-cost for every
         existing theme (blur(0px) is a no-op); -webkit- prefix needed for
         Safari/iOS webviews. */
      .catalog-item, .balance-card, .cancel-btn, .gift-stars-btn,
      .goal-reject-btn, .kiosk-login-btn, .kiosk-login-pin-input,
      .kiosk-login-user-btn, .m-icon-toggle, .m-icon-grid, .m-icon-choice,
      .m-color-reset-btn, .manage-btn, .catalog-mode-badge,
      .catalog-use-bank-btn, .suggestion-cost-input, .suggestion-reject-btn {
        backdrop-filter: var(--fc-glass-filter, none);
        -webkit-backdrop-filter: var(--fc-glass-filter, none);
      }
      .catalog-icon { font-size: 22px; }
      .catalog-title { font-weight: 700; font-size: 13px; margin: 4px 0; }
      .catalog-cost { font-size: 12px; color: var(--fc-accent); margin-bottom: 6px; }
      /* margin-top: auto - so the Claim button (and whatever sits right
         below it, like the banked-mode Use button/claim-status) always sits
         flush against the bottom of the card, regardless of how much
         variable-height content (title wrapping, value note, mode badge,
         banked amount) sits above it on THIS item vs. its neighbors in the
         same grid row - .catalog-item above is a flex column specifically
         to make this work. */
      .claim-btn { border: none; border-radius: 8px; padding: 6px 10px; font-size: 12px; font-weight: 700; cursor: pointer; background: var(--fc-accent); color: var(--fc-accent-text); width: 100%; margin-top: auto; }
      .claim-btn:disabled { opacity: .5; cursor: default; }
      /* timed rewards. The badge sits alongside the redeem-mode
         badge (they're independent properties, not alternatives), and the
         running row shows a live countdown with tabular figures so ticking
         seconds don't shift the card layout. */
      .catalog-timer-badge { font-size: 10px; font-weight: 800; color: var(--fc-accent2); background: var(--fc-surface-alt); border-radius: 6px; padding: 1px 6px; margin-top: 2px; }
      .catalog-timer-running { display: flex; align-items: center; justify-content: center; gap: 4px; font-size: 12px; font-weight: 800; color: var(--fc-accent2); font-variant-numeric: tabular-nums; margin-top: 4px; }
      .catalog-timer-cancel-btn { border: none; background: transparent; color: var(--fc-text-secondary); cursor: pointer; font-size: 12px; padding: 0 2px; }
      .claim-status { font-size: 10px; color: var(--fc-accent3); min-height: 12px; }
      .claim-for-hint { font-size: 13px; opacity: .75; margin: 0 0 10px; }
      .claim-for-list { display: flex; flex-direction: column; gap: 8px; }
      .claim-for-person { display: flex; align-items: center; gap: 10px; border: 2px solid var(--pill-c, var(--fc-border)); border-radius: 12px; background: var(--fc-card, #fff); color: var(--fc-text); padding: 10px 12px; font: inherit; font-size: 15px; font-weight: 700; cursor: pointer; text-align: left; }
      .claim-for-dot { width: 12px; height: 12px; border-radius: 50%; background: var(--pill-c, var(--fc-accent)); flex: none; }
      .claim-for-name { flex: 1; }
      .claim-for-name small { font-weight: 500; opacity: .6; }
      .claim-for-stars { font-size: 13px; }
      .manage-delete-btn { position: absolute; top: 4px; right: 4px; border: none; background: none; color: var(--fc-accent3); font-size: 16px; cursor: pointer; }
      /* Edit sits just to the left of Delete, same absolute-corner treatment. */
      .manage-edit-btn { position: absolute; top: 4px; right: 26px; border: none; background: none; color: var(--fc-text-secondary); font-size: 14px; cursor: pointer; }
      /* same pixel-for-pixel FAB treatment as family-week-calendar-
         card.js's add-event-fab / family-hub-chores-card.js's
         add-chore-fab - see _build's own comment on why this lives as a
         sibling of <ha-card>. Unlike those two, never hidden/gated - every
         user gets this button, see _openCreateRewardModal for how its
         behavior itself branches on permission instead. */
      /* bottom offset by --fh-fab-offset - see family-hub-chores-card.js's identical comment. */
      .add-reward-fab { position: fixed; right: 18px; bottom: calc(18px + var(--fh-fab-offset, 0px)); z-index: 900; width: 56px; height: 56px; border-radius: 50%; border: none; background: var(--fc-accent); color: var(--fc-accent-text); font-size: 28px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(58,53,44,0.35); transition: transform 0.15s ease, bottom 0.15s ease; }
      .add-reward-fab:active { transform: scale(0.94); }
      /* Hidden (not just z-indexed behind) while ANY Family Hub card on
         this dashboard has a full-screen modal open - see
         family-hub-chores-card.js's identical .add-chore-fab[hidden] rule
         for the same mechanism. */
      .add-reward-fab[hidden] { display: none; }
      /* fab_position: "card" - see family-hub-chores-card.js's
         identical .add-chore-fab rule for the same mechanism. */
      :host([fab-position="card"]) .add-reward-fab { position: absolute; bottom: 18px; }
      /* The + button's modal - same shape as family-hub-chores-card.js's
         own create/edit modals (this card had no modal infrastructure at
         all before v127, everything used to render inline). */
      .modal-overlay { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.4); z-index: 1000; align-items: center; justify-content: center; }
      .modal-overlay.open { display: flex; }
      /* 2026.12.3 (#60): on a phone a pop-up starts below Home Assistant's top bar (--fh-modal-top, measured when it
         opens; 0 with no bar) and its X stays in reach while the pop-up scrolls. The full-screen viewers keep their own. */
      @media (max-width: 700px) {
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) { top: var(--fh-modal-top, 0px); }
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) > .modal-box { box-sizing: border-box; max-height: calc(100% - 24px); }
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) > .modal-box > .modal-close { position: sticky; top: 0; right: auto; float: right; margin: -8px -8px 4px 8px; z-index: 10; }
      }
      .modal-box { position: relative; background: var(--fc-bg); color: var(--fc-text); border-radius: 14px; padding: 18px; width: min(92vw, 420px); max-height: 85vh; overflow-y: auto; }
      /* "make the chores and rewards modals more similar to the add
         calendar and add reminder modal" (household's own words, full visual
         match) - same design-system port as family-hub-chores-card.js's own
         copy of this comment/block (no shared module between the cards, so
         it's its own independent copy of the calendar card's look), applied
         onto the EXISTING .modal-tab/.cancel-btn/.save-btn/.modal-actions
         class names below rather than renaming them so the JS wiring that
         already queries those selectors doesn't have to change. */
      .modal-close { position: absolute; top: 10px; right: 10px; width: 36px; height: 36px; border-radius: 50%; border: none; background: var(--fc-surface-alt); color: var(--fc-text); font-size: 18px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: var(--fc-shadow); }
      .modal-box h2 { margin: 0 26px 14px 0; font-size: 1.2em; color: var(--fc-text); }
      .modal-box h3 { margin: 0 26px 14px 0; font-size: 1.1em; color: var(--fc-text); }
      .modal-box label { display: block; margin: 8px 0; font-size: 13px; font-weight: 700; }
      .modal-box input[type="text"], .modal-box input[type="number"] { width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 13px; font-family: inherit; }
      .m-hint { font-size: 12px; color: var(--fc-text-secondary); line-height: 1.5; margin: 4px 0 10px; }
      .modal-box select { width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 13px; font-family: inherit; }
      .m-checkbox-label { display: flex !important; align-items: center; gap: 6px; font-weight: 400 !important; }
      /* the Goal tab's own fields (g-* prefix, mirroring the m-*
         prefix the Reward tab's fields already use) - textarea/datetime-
         local inputs this card never needed before Goals existed. */
      .modal-box textarea, .modal-box input[type="datetime-local"] { width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 13px; font-family: inherit; }
      .modal-box textarea { resize: vertical; }
      /* .field - same calendar-card field-wrapper idiom ported into
         family-hub-chores-card.js's own copy of this block. */
      .field { margin-bottom: 14px; }
      .field label { display: block; font-size: 13px; font-weight: 600; color: var(--fc-text-secondary); margin-bottom: 5px; }
      .field input, .field select, .field textarea { width: 100%; box-sizing: border-box; font-size: 16px; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-family: inherit; margin-top: 0; }
      .field textarea { resize: vertical; min-height: 60px; }
      .remind-check-row { display: flex; flex-wrap: wrap; gap: 6px; }
      .remind-check-opt { display: flex; align-items: center; gap: 4px; padding: 5px 9px; border-radius: 12px; background: var(--fc-surface-alt); color: var(--fc-text); font-size: 12px; font-weight: 600; cursor: pointer; user-select: none; margin: 4px 0; }
      .remind-check-opt input { margin: 0; width: auto; }
      .modal-tabs { display: flex; gap: 8px; margin-bottom: 10px; }
      .modal-tab { flex: 1 1 0; min-height: 40px; padding: 8px 10px; border-radius: 10px; border: 2px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 13px; font-weight: 700; cursor: pointer; box-shadow: var(--fc-shadow); }
      .modal-tab.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      /* "who hears this alarm" 3-way toggle - copy of
         family-hub-chores-card.js's own .approval-toggle-* block (same
         independently-loaded-card convention as everything else in this
         file, not shared code). */
      .approval-toggle-field { margin: 10px 0; }
      .approval-toggle-label { font-size: 12.5px; font-weight: 700; color: var(--fc-text-secondary); margin-bottom: 4px; }
      .approval-toggle-btn-group { display: flex; gap: 6px; flex-wrap: wrap; }
      .approval-toggle-btn { flex: 1 1 0; min-width: 88px; min-height: 40px; padding: 8px 10px; border-radius: 10px; border: 2px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 12.5px; font-weight: 700; cursor: pointer; box-shadow: var(--fc-shadow); }
      .approval-toggle-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .goal-pane[hidden], .reward-pane[hidden] { display: none; }
      .m-banked-fields { margin: 4px 0; }
      .m-stack-row { display: flex; gap: 6px; margin-top: 4px; }
      .m-stack-row input[type="number"] { width: 70px; }
      .m-stack-row input[type="text"] { flex: 1; }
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
      .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 16px; }
      .modal-actions button { border: none; border-radius: 10px; padding: 10px 18px; font-size: 14px; font-weight: 700; cursor: pointer; box-shadow: var(--fc-shadow); }
      .save-btn { background: var(--fc-accent); color: var(--fc-accent-text); }
      .cancel-btn { background: var(--fc-surface-alt); color: var(--fc-text); }
      .form-error { color: var(--fc-accent3); font-size: 12px; margin-top: 8px; min-height: 14px; }
      .m-icon-picker { margin: 8px 0; }
      .m-icon-toggle { background: var(--fc-card); color: var(--fc-text); border: 1px solid var(--fc-border); border-radius: 8px; font-size: 16px; padding: 5px 8px; cursor: pointer; }
      /* the grid itself is a vertical stack of collapsed-by-default
         category accordions (see REWARD_ICON_CATEGORIES) instead of one
         long flat emoji grid. laid out in normal document flow
         (full modal width, pushes .modal-actions down below it) rather
         than an absolutely-positioned popover - the popover used to float
         over the Add/Cancel buttons below it (and anything else lower in
         the form) whenever a category was open, which is exactly the
         "draws over the buttons" bug this replaced; letting the modal's
         own .modal-box scroll (it's already overflow-y:auto) handles any
         extra height instead of nesting a second scroll area in here. */
      .m-icon-grid { width: 100%; box-sizing: border-box; margin-top: 6px; display: flex; flex-direction: column; gap: 4px; background: var(--fc-card); border: 1px solid var(--fc-border); border-radius: 10px; padding: 8px; }
      .m-icon-category { border-bottom: 1px solid var(--fc-border); padding-bottom: 4px; }
      .m-icon-category:last-of-type { border-bottom: none; padding-bottom: 0; }
      .m-icon-cat-toggle { width: 100%; display: flex; align-items: center; justify-content: space-between; background: none; border: none; color: var(--fc-text); font-size: 12px; font-weight: 700; padding: 6px 2px; cursor: pointer; }
      .m-icon-cat-chevron { font-size: 10px; color: var(--fc-text-secondary); transition: transform 0.2s ease; }
      .m-icon-category.open .m-icon-cat-chevron { transform: rotate(180deg); }
      .m-icon-cat-body { display: none; grid-template-columns: repeat(6, 1fr); gap: 4px; padding-bottom: 4px; }
      .m-icon-category.open .m-icon-cat-body { display: grid; }
      .m-icon-choice { border: none; background: var(--fc-surface-alt); border-radius: 6px; font-size: 16px; padding: 4px; cursor: pointer; line-height: 1; }
      .m-icon-clear { border: none; background: var(--fc-surface-alt); border-radius: 6px; font-size: 12px; font-weight: 700; padding: 6px; cursor: pointer; line-height: 1; color: var(--fc-accent3); margin-top: 2px; }
      .m-color-row { display: flex; align-items: center; gap: 4px; }
      .m-color { width: 36px; height: 30px; padding: 0; border: 1px solid var(--fc-border); border-radius: 8px; background: none; cursor: pointer; }
      .m-color-reset-btn { background: var(--fc-surface-alt); color: var(--fc-text); border: 1px solid var(--fc-border); font-size: 11px; font-weight: 600; padding: 5px 8px; }
      .history-row { display: grid; grid-template-columns: 1fr 1fr auto auto auto; align-items: center; gap: 8px; font-size: 12px; padding: 5px 0; border-top: 1px solid var(--fc-border); }
      .history-date { color: var(--fc-text-secondary); text-align: right; }
      .history-actions { display: flex; gap: 2px; }
      .history-delete-btn, .history-reverse-btn { border: none; background: none; font-size: 14px; cursor: pointer; padding: 2px 4px; line-height: 1; }
      .history-delete-btn { color: var(--fc-accent3); }
      .history-reverse-btn { color: var(--fc-accent2); }
      /* pending reward_engine suggestions - see _suggestionRowHtml.
         .suggestions-title (the "Suggested rewards" .section-title) starts
         hidden in the markup and is only un-hidden in _render() while the
         bin actually has something in it, same idea as every other
         empty-state-hides-the-whole-section convention in this file. */
      .suggestion-row { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 4px 8px; font-size: 12px; padding: 6px 0; border-top: 1px solid var(--fc-border); }
      .suggestion-icon { font-size: 18px; grid-row: span 2; }
      .suggestion-title { font-weight: 700; font-size: 13px; }
      .suggestion-by { grid-column: 2; color: var(--fc-text-secondary); font-size: 11px; }
      .suggestion-actions { grid-row: span 2; display: flex; align-items: center; gap: 4px; }
      .suggestion-cost-input { width: 56px; padding: 4px 6px; border-radius: 6px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 12px; }
      .suggestion-approve-btn, .suggestion-reject-btn { border: none; border-radius: 6px; width: 24px; height: 24px; line-height: 1; cursor: pointer; font-weight: 800; }
      .suggestion-approve-btn { background: var(--fc-accent2); color: #fff; }
      .suggestion-reject-btn { background: var(--fc-surface-alt); color: var(--fc-accent3); }
      .suggestion-pending { grid-row: span 2; color: var(--fc-text-secondary); font-size: 11px; font-style: italic; white-space: nowrap; }
      /* embedded Goals section rows reuse .suggestion-row's own grid
         (see _goalRowHtml) - .goal-row-actions just needs its own button
         styling since Log Progress/Approve/Send Back are full text labels,
         not the suggestion row's small icon-only checkmark/X buttons. */
      .goal-row-actions { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
      .goal-row-actions button { border: none; border-radius: 6px; padding: 4px 8px; font-size: 11px; font-weight: 700; cursor: pointer; background: var(--fc-accent2); color: #fff; white-space: nowrap; }
      .goal-reject-btn { background: var(--fc-surface-alt) !important; color: var(--fc-accent3) !important; }
      .empty { font-size: 12px; color: var(--fc-text-secondary); padding: 6px 0; }
      /* pending-fulfillment rows reuse .suggestion-row's own grid,
         see _pendingRowHtml. */
      .pending-mark-done-btn { border: none; border-radius: 8px; padding: 4px 8px; font-size: 11px; font-weight: 700; cursor: pointer; background: var(--fc-accent2); color: #fff; white-space: nowrap; }
      /* value_note/redeem_mode badges and the banked-item display
         on a catalog card - see _catalogItemHtml. */
      .catalog-value-note { font-size: 11px; color: var(--fc-text-secondary); margin-bottom: 4px; }
      .catalog-mode-badge { display: inline-block; font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; color: var(--fc-accent2); background: var(--fc-surface-alt); border-radius: 6px; padding: 1px 6px; margin-bottom: 4px; }
      .catalog-bank { font-size: 11px; font-weight: 700; color: var(--fc-accent2); margin-bottom: 4px; }
      .catalog-use-bank-btn { border: none; border-radius: 8px; padding: 6px 10px; font-size: 12px; font-weight: 700; cursor: pointer; background: var(--fc-surface-alt); color: var(--fc-text); width: 100%; margin-top: 4px; }
      /* the Star History modal - reuses the same .modal-overlay/
         .modal-box shell every other modal in this file already has. */
      .star-history-box { width: min(90vw, 460px); }
      .star-history-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
      .star-history-title { font-size: 15px; font-weight: 800; margin: 0; }
      .star-history-close-btn { border: none; background: none; font-size: 16px; color: var(--fc-text-secondary); cursor: pointer; line-height: 1; padding: 4px; }
      .star-history-list { max-height: 60vh; overflow-y: auto; }
      .star-history-row { display: grid; grid-template-columns: auto 1fr auto auto; align-items: center; gap: 4px 8px; font-size: 12px; padding: 6px 0; border-top: 1px solid var(--fc-border); }
      .star-history-icon { font-size: 16px; }
      .star-history-label { font-weight: 700; }
      .star-history-detail { color: var(--fc-accent); white-space: nowrap; }
      .star-history-date { color: var(--fc-text-secondary); font-size: 11px; white-space: nowrap; text-align: right; }
    `;
  }
}

if (!customElements.get("family-hub-rewards-card")) {
  customElements.define("family-hub-rewards-card", FamilyHubRewardsCard);
}

// dedicated editor element for getConfigElement above - same pattern as family-hub-goals-card.js's own editor
class FamilyHubRewardsCardEditor extends HTMLElement {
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
      { name: "kid_view", selector: { boolean: {} } },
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
    this._form.data = this._config || {};
    this._form.schema = this._schema();
    this._form.computeLabel = (s) => (
      s.name === "title" ? "Title" :
      s.name === "fab_position" ? "+ button position" :
      s.name === "theme_override" ? "Theme" :
      s.name === "people" ? "People on this card" :
      s.name === "kid_view" ? "Kid-friendly view" : undefined
    );
    this._form.computeHelper = (s) => (
      s.name === "people"
        ? "Only these people get a spot (and a name pill) on this card. \"Just me\" means whoever is signed in (on a kiosk, whoever logged in with their PIN). Leave everything unchecked to show everyone."
        : s.name === "kid_view"
        ? "A star jar and a picture shop for one child at a time, with a heart to pick what they're saving for. People marked as a Child account are listed (everyone, if nobody is). Turn this off for the full view."
        : s.name === "theme_override"
        ? "Pin this one card to a specific theme, or leave on \"Use device settings\" to follow whatever this device/household normally shows."
        : undefined
    );
  }
}
if (!customElements.get("family-hub-rewards-card-editor")) {
  customElements.define("family-hub-rewards-card-editor", FamilyHubRewardsCardEditor);
}

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "family-hub-rewards-card")) {
  window.customCards.push({
    type: "family-hub-rewards-card",
    name: "Family Hub Rewards",
    description: "Star economy ledger - household star balances, a browsable reward catalog with a one-click claim, and recent redemption history.",
  });
}
