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
// Family Hub To-Do Lists card (v146+, Grocy shopping lists v146.1+, list picker + Put Away v146.2+)

// Must match const.py's own TODO_CARD_MAX_BOARD_ROWS - the backend clamps the stored value to this range too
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

const TODO_CARD_MAX_BOARD_ROWS = 4;

const PALETTE = ["#a9c6c2", "#dba99c", "#d9bf7e", "#a8bd93", "#b9a7c9", "#cf8f6c", "#a89a83", "#7fa7b0", "#c98fa0"];

// Home Assistant's `todo` domain only lets an item carry a due date or a description when the SPECIFIC entity's own integration advertises
const TODO_FEATURE_DUE_DATE = 16; // SET_DUE_DATE_ON_ITEM
const TODO_FEATURE_DUE_DATETIME = 32; // SET_DUE_DATETIME_ON_ITEM
const TODO_FEATURE_DESCRIPTION = 64; // SET_DESCRIPTION_ON_ITEM

// Wish Lists - the household's own ask: "I want to use the native list functionality to be able to do wish lists link name image description
const WISHLIST_DATA_MARKER = "\n[fh:wishlist-data]\n";

// Decodes one todo.* item's native `description` field into {note, link, image, claimedBy, claimedByName} - see WISHLIST_DATA_MARKER above.
function _parseWishlistDescription(raw) {
  const text = typeof raw === "string" ? raw : "";
  const idx = text.indexOf(WISHLIST_DATA_MARKER);
  if (idx === -1) return { note: text, link: "", image: "", claimedBy: null, claimedByName: "" };
  const note = text.slice(0, idx);
  const tail = text.slice(idx + WISHLIST_DATA_MARKER.length);
  let data = null;
  try {
    data = JSON.parse(tail);
  } catch (e) {
    data = null;
  }
  if (!data || typeof data !== "object") return { note, link: "", image: "", claimedBy: null, claimedByName: "", rewardItemId: null, rewardCostStars: null, extra: {} };
  // 2026.11.1: anything else in the tail (a linked GoWish / Amazon wish's source, sourceList, price, currency) is kept as-is in `extra`
  // and written back by _buildWishlistDescription, so a claim or an edit here doesn't cut the item loose from its list
  const extra = {};
  Object.keys(data).forEach((k) => {
    if (!["link", "image", "claimedBy", "claimedByName", "rewardItemId", "rewardCostStars"].includes(k)) extra[k] = data[k];
  });
  return {
    extra,
    note,
    link: typeof data.link === "string" ? data.link : "",
    image: typeof data.image === "string" ? data.image : "",
    claimedBy: typeof data.claimedBy === "string" && data.claimedBy ? data.claimedBy : null,
    claimedByName: typeof data.claimedByName === "string" ? data.claimedByName : "",
    rewardItemId: typeof data.rewardItemId === "string" && data.rewardItemId ? data.rewardItemId : null,
    rewardCostStars: Number.isFinite(data.rewardCostStars) ? data.rewardCostStars : null,
  };
}
// Inverse of _parseWishlistDescription - rebuilds a single description string from a plain note plus {link, image, claimedBy, claimedByName
function _buildWishlistDescription(note, { link, image, claimedBy, claimedByName, rewardItemId, rewardCostStars, extra } = {}) {
  const cleanNote = typeof note === "string" ? note : "";
  const data = {};
  if (extra && typeof extra === "object") Object.keys(extra).forEach((k) => { if (extra[k] !== undefined && extra[k] !== null && extra[k] !== "") data[k] = extra[k]; });
  if (link) data.link = link;
  if (image) data.image = image;
  if (claimedBy) {
    data.claimedBy = claimedBy;
    if (claimedByName) data.claimedByName = claimedByName;
  }
  if (rewardItemId) {
    data.rewardItemId = rewardItemId;
    if (Number.isFinite(rewardCostStars)) data.rewardCostStars = rewardCostStars;
  }
  if (!Object.keys(data).length) return cleanNote;
  return cleanNote + WISHLIST_DATA_MARKER + JSON.stringify(data);
}
// Exposed on window purely so this encoding is unit-testable on its own (see test_todo_wishlist.js) without needing a full card instance
if (typeof window !== "undefined") {
  window._parseWishlistDescription = _parseWishlistDescription;
  window._buildWishlistDescription = _buildWishlistDescription;
}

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

// Shared, dashboard-wide kiosk-PIN-login session (v1.132.4+, extended to this card from Chores/Rewards)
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
      if (prev && hass) {
        try {
          await hass.connection.sendMessagePromise({ type: "family_hub/kiosk/deelevate", token: prev.token });
        } catch (e) {
        }
      }
    }
    return {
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
      _debugIdleTimerArmed() {
        return !!idleTimer;
      },
    };
  })();
}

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

class FamilyHubTodoCard extends HTMLElement {
  // 2026.11.1.16: this card's own e-ink styling, on top of the shared kit (FH-EINK)
  static get EINK_CSS() {
    return `
:host([eink]) .todo-column, :host([eink]) .board .column { background: #fff !important; border: 2px solid #000 !important; }
:host([eink]) .todo-column-header { border-top-color: #000 !important; background: #fff !important; }
`;
  }
  static getStubConfig() {
    return { title: "To-Do Lists", entities: [], include_grocy_shopping_lists: false };
  }
  static getConfigForm() {
    return {
      schema: [
        { name: "title", selector: { text: {} } },
        { name: "entities", selector: { entity: { domain: "todo", multiple: true } } },
        { name: "include_grocy_shopping_lists", selector: { boolean: {} } },
        { name: "kid_view", selector: { boolean: {} } },
        { name: "hide_prices", selector: { boolean: {} } },
        { name: "hide_descriptions", selector: { boolean: {} } },
        { name: "shopping_lists", selector: { entity: { domain: "todo", multiple: true } } },
        { name: "quantity_buttons", selector: { boolean: {} } },
        { name: "saved_lists", selector: { boolean: {} } },
        { name: "woolies_lists", selector: { entity: { domain: "todo", multiple: true } } },
        {
          name: "fab_position",
          selector: { select: { mode: "dropdown", options: [
            { value: "dashboard", label: "Dashboard corner (default)" },
            { value: "card", label: "This card's own corner" },
          ] } },
        },
      ],
      computeLabel: (s) =>
        s.name === "title" ? "Title" : s.name === "entities" ? "Lists to show" : s.name === "include_grocy_shopping_lists" ? "Also show Grocy shopping list(s)" : s.name === "fab_position" ? "+ button position" : s.name === "kid_view" ? "Kid-friendly wish lists" : s.name === "hide_prices" ? "Hide prices on wish lists" : s.name === "hide_descriptions" ? "Hide item descriptions" : s.name === "woolies_lists" ? "Woolworths prices on these lists" : s.name === "shopping_lists" ? "Shopping lists" : s.name === "quantity_buttons" ? "- / + buttons for how many" : s.name === "saved_lists" ? "Saved lists and clear buttons" : undefined,
    };
  }
  // A custom editor element rather than letting Home Assistant auto-build one straight from getConfigForm's own schema.
  static getConfigElement() {
    return document.createElement("family-hub-todo-card-editor");
  }
  // this card's own stable per-instance identity, so two different Todo cards on two different views
  _ensureCardId(config) {
    if (config && typeof config.card_id === "string" && config.card_id) {
      return config.card_id;
    }
    // Reuse the id THIS element instance already resolved, rather than re-deriving it on every repeat setConfig call
    if (this._config && typeof this._config.cardId === "string" && this._config.cardId) {
      return this._config.cardId;
    }
    return this._todoCardConfigFingerprint(config);
  }
  // A short, stable, deterministic id derived from this card's own view path plus its title/entities/grocy_list_ids
  _todoCardConfigFingerprint(config) {
    // window.location, not the bare global - a couple of this project's own jsdom test harnesses eval this card's source without ever binding a
    const path = (window.location && window.location.pathname) || "";
    const entities = Array.isArray(config && config.entities)
      ? config.entities.filter((e) => typeof e === "string").slice().sort()
      : [];
    const grocyListIds = Array.isArray(config && config.grocy_list_ids)
      ? config.grocy_list_ids.map((v) => parseInt(v, 10)).filter((v) => Number.isFinite(v)).sort((a, b) => a - b)
      : [];
    const title = (config && typeof config.title === "string") ? config.title : "";
    const raw = JSON.stringify([path, title, entities, grocyListIds]);
    let hash = 5381;
    for (let i = 0; i < raw.length; i++) {
      hash = ((hash << 5) + hash + raw.charCodeAt(i)) | 0;
    }
    return `cfg-${(hash >>> 0).toString(36)}-${raw.length}`;
  }
  setConfig(config) {
    const cardId = this._ensureCardId(config);
    const entities = Array.isArray(config && config.entities) ? config.entities.filter((e) => typeof e === "string" && e.startsWith("todo.")) : [];
    // grocy_list_ids is the household's explicit pick of WHICH Grocy shopping lists to show, saved by the new Settings modal
    const grocyListIds = Array.isArray(config && config.grocy_list_ids)
      ? config.grocy_list_ids.map((v) => parseInt(v, 10)).filter((v) => Number.isFinite(v))
      : undefined;
    this._config = {
      title: (config && config.title) || "To-Do Lists",
      entities,
      includeGrocyShoppingLists: !!(config && config.include_grocy_shopping_lists),
      grocyListIds,
      cardId,
      // see family-hub-chores-card.js's identical setConfig/ _registerFabCoordinator comment for the full "dashboard" vs "card" design note.
      fab_position: config && config.fab_position === "card" ? "card" : "dashboard",
      // per-card Theme override - see family-hub-goals-card.js's
      // identical field/comment for the full precedence story.
      theme_override: (config && typeof config.theme_override === "string") ? config.theme_override : "",
      // 2026.11.1: wish lists as big picture tiles with hearts, no prices or claims (the card setting decides; no switching on screen)
      kid_view: !!(config && config.kid_view),
      // wish lists without prices (a linked GoWish / Amazon wish's price), on this card only
      hide_prices: !!(config && config.hide_prices),
      // GitHub #49: an item's description shows under its name (e.g. "2 x 500 g" on a Bring! list) unless this is on
      hide_descriptions: !!(config && (config.hide_descriptions || config.show_description === false)),
      // 2026.11.3.15: Woolworths prices from the "woolies" integration, when it's installed (see _wooliesOn)
      woolies_lists: Array.isArray(config && config.woolies_lists) ? config.woolies_lists : null,
      woolies: !(config && config.woolies === false),
      // 2026.11.3.16: - / + buttons for how many on shopping lists (see _isShoppingList)
      shopping_lists: Array.isArray(config && config.shopping_lists) ? config.shopping_lists : null,
      quantity_buttons: !(config && config.quantity_buttons === false),
      saved_lists: !(config && config.saved_lists === false),
    };
    this._registerFabCoordinator();
    if (!(config && config.card_id === cardId)) {
      // Best-effort persist the generated id back into this card's own stored config, same channel the editor uses
      const merged = Object.assign({}, config || {}, { card_id: cardId });
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: merged }, bubbles: true, composed: true }));
    }
    if (this._settingsCache === undefined) this._settingsCache = null;
    if (this._globalThemes === undefined) this._globalThemes = [];
    // { [listKey]: { items: [{uid, summary, status, due}] } } - listKey is an entity id for a todo.* list, "grocy:<id>" for a Grocy list
    if (this._lists === undefined) this._lists = {};
    // Grocy's own shopping lists, [{id, name}] - fetched every poll tick
    if (this._grocyLists === undefined) this._grocyLists = [];
    // Whether the last get_grocy_shopping_lists fetch found Grocy configured at all - undefined until the first fetch resolves, then true/false.
    if (this._grocyConfigured === undefined) this._grocyConfigured = undefined;
    // { [listKey]: boolean } - per-column Completed-accordion open state, device-local UI state only
    if (this._completedOpen === undefined) this._completedOpen = {};
    // { "<listKey>|<link>": true } - which linked GoWish / Amazon sections are open (device-local, like Completed)
    if (this._linkedOpen === undefined) this._linkedOpen = {};
    // the list shown full screen (double-tap its name), or null
    if (this._fullKey === undefined) this._fullKey = null;
    // Grocy locations, cached once per card session for the Put Away modal's own location picker
    if (this._grocyLocationsCache === undefined) this._grocyLocationsCache = null;
    if (this._firstLoadPromise === undefined) this._firstLoadPromise = null;
    if (this._dragState === undefined) this._dragState = null;
    if (this._backendEntities === undefined) this._backendEntities = null;
    if (this._backendGrocyListIds === undefined) this._backendGrocyListIds = null;
    // how many stacked rows to spread the list columns across - see _boardRows/_boardHtml.
    if (this._backendBoardRows === undefined) this._backendBoardRows = null;
    if (this._backendFitToScreen === undefined) this._backendFitToScreen = false;
    // per-row height weights for the "fit to screen" layout's drag-to-resize handles - see _rowHeightWeights/_persistRowHeights.
    if (this._backendRowHeights === undefined) this._backendRowHeights = null;
    // Wish Lists: {[entity_id]: {ownerUserId}} for every todo.* entity currently flagged as a wish list, household-wide
    if (this._wishlistConfig === undefined) this._wishlistConfig = {};
    // this card's own effective permission grants, resolved server-side - see _fetchMyPermissions/_hasPermission.
    if (this._myPermissions === undefined) this._myPermissions = {};
    if (this._rewardsCatalogById === undefined) this._rewardsCatalogById = null;
    // kiosk PIN login, joined from the shared window.__familyHubKioskSession singleton (see that block above this class)
    if (this._kioskElevation === undefined) this._kioskElevation = null;
    if (this._kioskLoginUsers === undefined) this._kioskLoginUsers = [];
    if (!this._built) this._build();
    this._render();
  }
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    this._ensureTranslationsLoaded();
    if (first) this._firstLoadPromise = this._initFirstLoad();
  }
  async _initFirstLoad() {
    await this._fetchSettings();
    // always fetch (not just when useGlobalTheme is on) so a per-card theme_override can resolve even when the household hasn't turned on Global
    await this._fetchGlobalThemes();
    await this._fetchTodoCardConfig();
    await this._fetchWishlistConfig();
    await this._fetchListTypes();
    await this._fetchAllLists();
    // who (if anyone) can kiosk-PIN-login on this card - decides whether the Login button even shows at all (see _updateKioskLoginUi).
    await this._fetchKioskLoginUsers();
    this._updateKioskLoginUi();
    // this card's own effective grants (see _hasPermission) - needed before the first render so claim-status visibility is correct immediately
    await this._fetchMyPermissions();
    // only bothers fetching the rewards catalog at all if this card actually has a wish list configured - see _hasAnyWishlist's own comment.
    if (this._hasAnyWishlist()) await this._fetchRewardsCatalog();
    this._startPolling();
    this._registerFabCoordinator();
    this._registerKioskSession();
    // see this file's own copy of the window.__familyHubTimerAlarm singleton (below) for the full design note.
    this._subscribeAlarmEvents();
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
  // joins the shared FAB-stacking coordinator - see family-hub-chores-card.js's identical _registerFabCoordinator for the full design note.
  _registerFabCoordinator() {
    if (!window.__familyHubFabCoordinator) return;
    const cardRelative = this._config && this._config.fab_position === "card";
    if (cardRelative) this.setAttribute("fab-position", "card");
    else this.removeAttribute("fab-position");
    window.__familyHubFabCoordinator.registerClient(this, "todo", {}, (state) => {
      this.style.setProperty("--fh-fab-offset", `${state.offsetPx}px`);
      // hideForModal is true while ANY Family Hub card on this dashboard has a full-screen modal open
      const fab = this._root && this._root.querySelector(".add-todo-fab");
      if (fab) fab.hidden = !!state.hideForModal;
    }, { takesSlot: !cardRelative });
  }
  // joins the shared kiosk-login session - byte-identical reasoning to family-hub-chores-card.js's own _registerKioskSession.
  _registerKioskSession() {
    if (window.__familyHubKioskSession) window.__familyHubKioskSession.registerClient(this, (elevation) => this._onKioskElevationChanged(elevation));
  }
  // kiosk PIN login - see family-hub-chores-card.js's own _myUserId/_myName/_openKioskLoginModal/_submitKioskLogin/ _onKioskElevationChanged
  _myUserId() {
    if (this._kioskElevation) return this._kioskElevation.user_id;
    return this._hass && this._hass.user ? this._hass.user.id : null;
  }
  _myName() {
    if (this._kioskElevation) return this._kioskElevation.name || "";
    return (this._hass && this._hass.user && this._hass.user.name) || "";
  }
  // mirrors family-hub-chores-card.js's own _isAdmin/_hasPermission exactly (see that file's comment above them for the full picture)
  _isAdmin() {
    if (this._kioskElevation) return !!this._kioskElevation.is_admin;
    return !!(this._hass && this._hass.user && this._hass.user.is_admin);
  }
  // Signed in directly as a Kiosk account (no PIN login on top) - a shared screen anyone could be standing at
  _isKioskAccountLogin() {
    if (this._kioskElevation) return false;
    const id = this._hass && this._hass.user && this._hass.user.id;
    const profiles = this._settingsCache && this._settingsCache.userProfiles;
    const profile = id && profiles && typeof profiles === "object" ? profiles[id] : null;
    return !!(profile && profile.isKioskAccount);
  }
  _hasPermission(key) {
    // A kiosk login never sees wish-list claims, not even one that's a Home Assistant admin: the one permission with no admin bypass
    if (key === "can_see_wishlist_claims" && this._isKioskAccountLogin()) return false;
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
  // Redraws everything that shows translated text.
  _onTranslationsReady() {
    this._applyTranslations();
    // The kiosk-login button's own text/title is set imperatively (btn.textContent/.title in _updateKioskLoginUi, not data-i18n
    this._updateKioskLoginUi();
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
  // mirrors family-hub-chores-card.js's own _kioskMsg exactly (see that file's comment above it)
  _kioskMsg(base) {
    return this._kioskElevation ? Object.assign({}, base, { elevation_token: this._kioskElevation.token }) : base;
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
  async _fetchRewardsCatalog() {
    if (!this._hass) return;
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/get_state" });
      const catalog = (result && result.catalog) || [];
      const byId = {};
      catalog.forEach((it) => {
        if (it && it.id) byId[it.id] = it;
      });
      this._rewardsCatalogById = byId;
    } catch (e) {
      // Leave this._rewardsCatalogById as-is - see this method's own docstring for why a failed fetch must never be treated as "the catalog is now
    }
  }
  // Whether ANY currently-configured list on this card is flagged as a wish list at all - used to skip the periodic rewards-catalog refetch
  _hasAnyWishlist() {
    return Object.keys(this._wishlistConfig || {}).length > 0;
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
      btn.textContent = `\u{1F464} ${this._kioskElevation.name} · ${this._t("todo.kiosk_login.log_out", "Log out")}`;
      btn.classList.add("active");
      btn.title = this._t("todo.kiosk_login.log_out_title", "Tap to log out of this kiosk session");
    } else {
      btn.textContent = `\u{1F512} ${this._t("todo.kiosk_login.login", "Login")}`;
      btn.classList.remove("active");
      btn.title = this._t("todo.kiosk_login.login_title", "Log in as a specific household member on this kiosk display");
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
        empty.textContent = this._t("todo.kiosk_login.no_users", "No one is set up for kiosk login yet - an admin can enable it under Settings > Users.");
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
      if (errEl) errEl.textContent = this._t("todo.kiosk_login.pick_user_first", "Pick who's logging in first.");
      return;
    }
    if (!pin) {
      if (errEl) errEl.textContent = this._t("todo.kiosk_login.enter_pin", "Enter a PIN.");
      return;
    }
    try {
      await window.__familyHubKioskSession.login(this._hass, userId, pin);
      this._closeKioskLoginModal();
    } catch (e) {
      if (errEl) errEl.textContent = (e && e.message) || this._t("todo.kiosk_login.incorrect_pin", "Incorrect PIN.");
      if (pinEl) {
        pinEl.value = "";
        pinEl.focus();
      }
    }
  }
  // called whenever window.__familyHubKioskSession's shared elevation changes - from THIS card's own login/logout, or from Chores/Rewards.
  _onKioskElevationChanged(elevation) {
    this._kioskElevation = elevation;
    if (!this._root) return;
    this._updateKioskLoginUi();
    this._render();
  }
  async _kioskLogout() {
    if (window.__familyHubKioskSession) await window.__familyHubKioskSession.logout(this._hass);
  }
  async _fetchTodoCardConfig() {
    if (!this._hass) return;
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/get_todo_card_config", card_id: this._config.cardId });
      this._backendEntities = Array.isArray(result && result.entities)
        ? result.entities.filter((e) => typeof e === "string" && e.startsWith("todo."))
        : null;
      this._backendGrocyListIds = Array.isArray(result && result.grocy_list_ids)
        ? result.grocy_list_ids.map((v) => parseInt(v, 10)).filter((v) => Number.isFinite(v))
        : null;
      // board layout.
      const rows = result && result.rows;
      this._backendBoardRows = Number.isFinite(rows) ? rows : null;
      this._backendFitToScreen = !!(result && result.fit_to_screen === true);
      this._backendRowHeights = Array.isArray(result && result.row_heights)
        ? result.row_heights.filter((v) => typeof v === "number" && Number.isFinite(v) && v > 0)
        : null;
      if (this._backendRowHeights && !this._backendRowHeights.length) this._backendRowHeights = null;
    } catch (e) {
      this._backendEntities = null;
      this._backendGrocyListIds = null;
      this._backendBoardRows = null;
      this._backendFitToScreen = false;
      this._backendRowHeights = null;
    }
  }
  // Wish Lists - which todo.* entities are flagged as wish lists, household-wide (family_hub/get_wishlist_config
  // 2026.11.3.18: the household's "Shopping list" type ({entity_id: true/false}; a list not in it is guessed from its name)
  async _fetchListTypes() {
    if (!this._hass) return;
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "family_hub/list_types/get" });
      this._listTypes = (r && r.types && typeof r.types === "object") ? r.types : {};
      // a 2026.11.3.18 Family Hub only answers {shopping: {entity: bool}}
      if (!(r && r.types) && r && r.shopping) Object.keys(r.shopping).forEach((k) => { this._listTypes[k] = r.shopping[k] ? "shopping" : "other"; });
    } catch (e) { this._listTypes = this._listTypes || {}; }
    this._shopTypes = {};
    Object.keys(this._listTypes).forEach((k) => { this._shopTypes[k] = this._listTypes[k] === "shopping"; });
  }
  // 2026.11.3.19: what kind of list this is - "wish", "shopping", "event" or "other" (Grocy lists are always Grocy)
  _listTypeOf(entity, name) {
    if (this._isWishlistList(entity)) return "wish";
    const t = (this._listTypes || {})[entity];
    if (t) return t;
    return this._shopGuess({ entity, name }) ? "shopping" : "other";
  }
  _shopGuess(d) {
    return d.entity === "todo.shopping_list" || /shop|grocer|einkauf|courses|compra|spesa|boodschap|zakup/i.test(d.entity + " " + (d.name || ""));
  }
  async _fetchWishlistConfig() {
    if (!this._hass) return;
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/get_wishlist_config" });
      const wishlists = (result && result.wishlists && typeof result.wishlists === "object") ? result.wishlists : {};
      const cleaned = {};
      Object.keys(wishlists).forEach((entityId) => {
        const rec = wishlists[entityId];
        cleaned[entityId] = { ownerUserId: (rec && typeof rec.owner_user_id === "string") ? rec.owner_user_id : null };
      });
      this._wishlistConfig = cleaned;
    } catch (e) {
      // Leave whatever was already cached (probably {}) rather than wiping every list back to "not a wish list" on a transient network blip.
    }
  }
  // Is this list key a todo.* entity currently flagged as a wish list?
  _isWishlistList(key) {
    return typeof key === "string" && key.startsWith("todo.") && !!this._wishlistConfig[key];
  }
  // True only for the specific signed-in household member who flagged this list as a wish list
  _isWishlistOwner(key) {
    const rec = this._wishlistConfig[key];
    const myId = this._myUserId();
    return !!(rec && rec.ownerUserId && myId && rec.ownerUserId === myId);
  }
  _startPolling() {
    if (this._interval) return;
    // Same 20s cadence as Chores/Goals - a to-do/shopping list is exactly the kind of thing someone else in the household
    this._interval = setInterval(() => this._fetchAllLists(), 20 * 1000);
  }
  connectedCallback() {
    if (window.__familyHubEink) window.__familyHubEink.attach(this, Object.assign({}, { css: this.constructor.EINK_CSS || "" }));
    if (window.__familyHubModalScroll) window.__familyHubModalScroll.watch(this);
    if (this._hass && !this._interval) {
      if (this._firstLoadPromise) this._firstLoadPromise.then(() => this.isConnected && this._startPolling());
      else this._startPolling();
    }
    this._registerFabCoordinator();
    // re-join the shared kiosk session too, not just the FAB coordinator - Root cause: _registerKioskSession() was only ever called once
    this._registerKioskSession();
    if (!this._boundSyncTodoCardHeight) this._boundSyncTodoCardHeight = this._syncTodoCardHeight.bind(this);
    window.addEventListener("resize", this._boundSyncTodoCardHeight);
    window.addEventListener("orientationchange", this._boundSyncTodoCardHeight);
    if (window.visualViewport) {
      window.visualViewport.addEventListener("resize", this._boundSyncTodoCardHeight);
      window.visualViewport.addEventListener("scroll", this._boundSyncTodoCardHeight);
    }
    if (!this._todoCardHeightInterval) {
      this._todoCardHeightInterval = setInterval(this._boundSyncTodoCardHeight, 1500);
    }
    requestAnimationFrame(this._boundSyncTodoCardHeight);
    setTimeout(this._boundSyncTodoCardHeight, 300);
  }
  disconnectedCallback() {
    if (window.__familyHubEink) window.__familyHubEink.detach(this);
    if (window.__familyHubModalScroll) window.__familyHubModalScroll.unwatch(this);
    this._wooliesRelease();
    if (this._wooliesUnsub) { try { this._wooliesUnsub(); } catch (e) { /* gone */ } this._wooliesUnsub = null; }
    if (this._slUnsub) { try { this._slUnsub(); } catch (e) { /* gone */ } this._slUnsub = null; }
    if (this._interval) clearInterval(this._interval);
    this._interval = null;
    if (window.__familyHubFabCoordinator) window.__familyHubFabCoordinator.unregisterClient(this);
    if (window.__familyHubKioskSession) window.__familyHubKioskSession.unregisterClient(this);
    if (this._todoCardHeightInterval) {
      clearInterval(this._todoCardHeightInterval);
      this._todoCardHeightInterval = null;
    }
    if (this._boundSyncTodoCardHeight) {
      window.removeEventListener("resize", this._boundSyncTodoCardHeight);
      window.removeEventListener("orientationchange", this._boundSyncTodoCardHeight);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener("resize", this._boundSyncTodoCardHeight);
        window.visualViewport.removeEventListener("scroll", this._boundSyncTodoCardHeight);
      }
    }
    this._endRowResizeDrag();
  }
  // pins this card's own height to "however much viewport is left below it" when (and only when) fit-to-screen is on
  _syncTodoCardHeight() {
    if (!this.isConnected) return;
    if (!this._fitToScreen()) {
      if (this.style.height) this.style.height = "";
      return;
    }
    const rect = this.getBoundingClientRect();
    const vv = window.visualViewport;
    const viewportHeight = vv ? vv.height : window.innerHeight;
    const viewportTop = vv ? vv.offsetTop : 0;
    const available = Math.max(200, Math.floor(viewportHeight - (rect.top - viewportTop)));
    if (this.style.height !== `${available}px`) {
      this.style.height = `${available}px`;
    }
  }
  getCardSize() {
    return 6;
  }
  getGridOptions() {
    return { columns: 12, min_columns: 6, max_columns: 12, min_rows: 6 };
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
  // Same this-device-only theme-override key as every other standalone Family Hub card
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
  _esc(s) {
    const div = document.createElement("div");
    div.textContent = s == null ? "" : String(s);
    return div.innerHTML;
  }
  _escAttr(s) {
    return this._esc(s).replace(/"/g, "&quot;");
  }

  // - List descriptors ---------------------------------------------------- See this file's own top-of-file comment for the descriptor shape.

  _listDescriptors() {
    const todoDescriptors = this._selectedTodoEntities().map((entity) => ({ key: entity, kind: "todo", entity }));
    const selected = this._grocySelectedListIds();
    const grocyDescriptors = (this._grocyLists || [])
      .filter((l) => selected === null || selected.includes(l.id))
      .map((l) => ({ key: `grocy:${l.id}`, kind: "grocy", listId: l.id, name: l.name }));
    return todoDescriptors.concat(grocyDescriptors);
  }
  _descriptorByKey(key) {
    return this._listDescriptors().find((d) => d.key === key) || null;
  }
  // - Board layout ---------------------------------------------- "We should make the todo card fully customizable, add rows columns
  _boardRows() {
    const rows = this._backendBoardRows;
    if (!Number.isFinite(rows)) return 1;
    return Math.max(1, Math.min(TODO_CARD_MAX_BOARD_ROWS, Math.round(rows)));
  }
  // Splits the descriptors (in their existing _listDescriptors order, which is what the List(s) tab's own selection order already determines
  _boardRowGroups() {
    const descriptors = this._listDescriptors();
    const rows = this._boardRows();
    if (rows <= 1 || descriptors.length <= 1) return [descriptors];
    const perRow = Math.ceil(descriptors.length / rows);
    const groups = [];
    for (let i = 0; i < descriptors.length; i += perRow) {
      groups.push(descriptors.slice(i, i + perRow));
    }
    return groups;
  }
  // - Fit to screen + row resizing ------------------------------ "add a way to todo card to fit to screen and also be able to resize rows."
  _fitToScreen() {
    return !!this._backendFitToScreen;
  }
  // One weight per row group, defaulting to an even split (every row the same size) exactly like the board always looked before per-row
  _rowHeightWeights(rowCount) {
    const saved = this._backendRowHeights;
    if (Array.isArray(saved) && saved.length === rowCount) return saved;
    return Array(rowCount).fill(1);
  }
  // Which todo.* entities to show as columns.
  _selectedTodoEntities() {
    return Array.isArray(this._backendEntities) ? this._backendEntities : (this._config.entities || []);
  }
  // Which Grocy list ids to show as columns.
  _grocySelectedListIds() {
    if (Array.isArray(this._backendGrocyListIds)) return this._backendGrocyListIds;
    if (Array.isArray(this._config.grocyListIds)) return this._config.grocyListIds;
    return this._config.includeGrocyShoppingLists ? null : [];
  }

  // -- Data ------------------------------------------------------------------

  async _getTodoItems(entityId) {
    const result = await this._hass.connection.sendMessagePromise({
      type: "call_service",
      domain: "todo",
      service: "get_items",
      service_data: { status: ["needs_action", "completed"] },
      target: { entity_id: entityId },
      return_response: true,
    });
    return (result && result.response && result.response[entityId] && result.response[entityId].items) || [];
  }
  // Normalizes a Grocy shopping_list row (see __init__.py's _ws_get_grocy_shopping_list docstring for the raw shape) into this card's common
  async _getGrocyItems(listId) {
    const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/get_grocy_shopping_list", list_id: listId });
    const rows = (result && Array.isArray(result.items)) ? result.items : [];
    return rows.map((row) => ({
      uid: String(row.id),
      summary: row.amount_display ? `${row.name} (${row.amount_display})` : row.name,
      status: row.done ? "completed" : "needs_action",
      due: null,
      rawName: row.name,
      productId: row.product_id != null ? row.product_id : null,
      amount: typeof row.amount === "number" && row.amount > 0 ? row.amount : 1,
      amountDisplay: row.amount_display || "",
      // note: the shopping-list row's own free-text note field - the closest Grocy equivalent to a todo.* item's description
      note: row.note || "",
      defaultLocationId: row.default_location_id != null ? row.default_location_id : null,
      defaultBestBeforeDays: typeof row.default_best_before_days === "number" ? row.default_best_before_days : null,
    }));
  }
  // Always fetches (not gated on any selection) - the Settings modal needs the full list-of-lists to build its own checklist even when nothing
  async _fetchGrocyLists() {
    if (!this._hass) return;
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/get_grocy_shopping_lists" });
      this._grocyConfigured = !!(result && result.configured);
      this._grocyLists = (result && result.configured && Array.isArray(result.lists)) ? result.lists : [];
      // 2026.12.3 (#11): why Grocy's lists didn't load (it used to just look empty)
      this._grocyError = (result && result.configured && result.error) ? String(result.error) : "";
    } catch (e) {
      this._grocyConfigured = false;
      this._grocyLists = [];
      this._grocyError = "";
    }
  }
  async _fetchAllLists() {
    if (!this._hass) return;
    // Grocy's own list-of-lists first (it drives which Grocy columns even
    // exist this render), THEN every list's items in parallel.
    await this._fetchGrocyLists();
    const descriptors = this._listDescriptors();
    const fetches = descriptors.map(async (d) => {
      try {
        const items = d.kind === "grocy" ? await this._getGrocyItems(d.listId) : await this._getTodoItems(d.entity);
        this._lists[d.key] = { items };
      } catch (e) {
        // That list doesn't exist/isn't reachable right now (a todo.
        if (!this._lists[d.key]) this._lists[d.key] = { items: [] };
      }
    });
    // refreshed on every poll tick too (not just first load) so a reward-tied wish-list item notices when its reward was redeemed straight from
    if (this._hasAnyWishlist()) fetches.push(this._fetchRewardsCatalog());
    await Promise.all(fetches);
    this._render();
    this._wooliesLoad();
  }
  _listName(descriptor) {
    if (descriptor.kind === "grocy") return descriptor.name || `Grocy list #${descriptor.listId}`;
    const st = this._hass && this._hass.states && this._hass.states[descriptor.entity];
    return (st && st.attributes && st.attributes.friendly_name) || descriptor.entity.replace(/^todo\./, "").replace(/_/g, " ");
  }
  // See the TODO_FEATURE_* constants' own comment up top for why this check exists at all
  _todoEntitySupportsFeature(entityId, bit) {
    const st = this._hass && this._hass.states && this._hass.states[entityId];
    const features = (st && st.attributes && st.attributes.supported_features) || 0;
    return (features & bit) === bit;
  }
  _todoEntitySupportsDueDate(entityId) {
    return this._todoEntitySupportsFeature(entityId, TODO_FEATURE_DUE_DATE) || this._todoEntitySupportsFeature(entityId, TODO_FEATURE_DUE_DATETIME);
  }
  _todoEntitySupportsDescription(entityId) {
    return this._todoEntitySupportsFeature(entityId, TODO_FEATURE_DESCRIPTION);
  }
  _listColor(key) {
    const idx = this._listDescriptors().findIndex((d) => d.key === key);
    return PALETTE[(idx >= 0 ? idx : 0) % PALETTE.length];
  }
  _itemsFor(key) {
    return (this._lists[key] && this._lists[key].items) || [];
  }
  _activeItems(key) {
    return this._itemsFor(key).filter((it) => it.status !== "completed");
  }
  _completedItems(key) {
    return this._itemsFor(key).filter((it) => it.status === "completed");
  }

  // -- Mutations -------------------------------------------------------------

  async _toggleItem(key, uid, completed) {
    // Optimistic flip so the checkbox responds instantly instead of waiting a round trip - _fetchAllLists (on the next poll
    const item = this._itemsFor(key).find((it) => it.uid === uid);
    if (item) item.status = completed ? "completed" : "needs_action";
    this._render();
    const descriptor = this._descriptorByKey(key);
    try {
      if (descriptor && descriptor.kind === "grocy") {
        await this._hass.connection.sendMessagePromise({ type: "family_hub/toggle_grocy_shopping_list_item", item_id: parseInt(uid, 10), done: completed });
      } else {
        await this._hass.callService("todo", "update_item", { item: uid, status: completed ? "completed" : "needs_action" }, { entity_id: key });
      }
    } catch (e) {
    }
    this._fetchAllLists();
  }
  async _deleteItem(key, uid) {
    const list = this._lists[key];
    const removedItem = list ? list.items.find((it) => it.uid === uid) : null;
    if (list) list.items = list.items.filter((it) => it.uid !== uid);
    this._render();
    const descriptor = this._descriptorByKey(key);
    try {
      if (descriptor && descriptor.kind === "grocy") {
        await this._hass.connection.sendMessagePromise({ type: "family_hub/remove_grocy_shopping_list_item", item_id: parseInt(uid, 10) });
      } else {
        await this._hass.callService("todo", "remove_item", { item: uid }, { entity_id: key });
      }
    } catch (e) {
    }
    // deleting a wish-list item that still has a reward tied to it (see _openTieRewardModal) also cleans up the now-orphaned catalog entry
    if (this._isWishlistList(key) && removedItem) {
      const removedParsed = _parseWishlistDescription(removedItem.description || "");
      if (removedParsed.rewardItemId) {
        try {
          await this._hass.connection.sendMessagePromise({ type: "family_hub/rewards/delete_catalog_item", item_id: removedParsed.rewardItemId });
        } catch (e) {
        }
      }
    }
    this._fetchAllLists();
  }
  async _addItem(key, summary, dueDate, wishlistExtra, note) {
    if (!summary || !summary.trim()) return;
    const descriptor = this._descriptorByKey(key);
    try {
      if (descriptor && descriptor.kind === "grocy") {
        // Grocy shopping list rows have no due date - dueDate is simply never sent here
        await this._hass.connection.sendMessagePromise({ type: "family_hub/add_grocy_shopping_list_item", text: summary.trim(), list_id: descriptor.listId });
      } else {
        const data = { item: summary.trim() };
        if (dueDate && this._todoEntitySupportsDueDate(key)) data.due_date = dueDate;
        // Wish Lists - link/image typed in the Add modal (see _renderAddItemTab) get folded straight into the new item's own description at creation
        if (wishlistExtra && (wishlistExtra.link || wishlistExtra.image) && this._todoEntitySupportsDescription(key)) {
          data.description = _buildWishlistDescription(note || "", { link: wishlistExtra.link, image: wishlistExtra.image });
        } else if (note && this._todoEntitySupportsDescription(key)) {
          // GitHub #49: the Description typed in the Add dialog, straight to todo.add_item (Bring! gets it as the item's specification)
          data.description = note;
        }
        await this._hass.callService("todo", "add_item", data, { entity_id: key });
      }
    } catch (e) {
    }
    this._fetchAllLists();
  }
  // Item detail modal saves - a todo.* item's native description and due date (todo.update_item's own `description`/`due_date` fields
  async _updateTodoItemDetails(key, uid, { title, originalTitle, description, dueDate }) {
    const data = { item: uid };
    if (title && title.trim() && title.trim() !== originalTitle) data.rename = title.trim();
    // Only ever sent when the entity itself supports the field (see the TODO_FEATURE_* comment up top and _openItemDetailModal
    if (this._todoEntitySupportsDescription(key)) data.description = description || "";
    if (dueDate && this._todoEntitySupportsDueDate(key)) data.due_date = dueDate;
    try {
      await this._hass.callService("todo", "update_item", data, { entity_id: key });
    } catch (e) {
    }
    this._fetchAllLists();
  }
  // Wish Lists - claims/releases one item for the SIGNED-IN household member, never offered at all to the list's own owner
  async _toggleWishlistClaim(key, uid) {
    const item = this._itemsFor(key).find((it) => it.uid === uid);
    if (!item) return;
    const parsed = _parseWishlistDescription(item.description || "");
    const myId = this._myUserId();
    if (!myId) return;
    // defensive only - _wishlistItemHtml already never renders this button at all for a non-owner lacking can_see_wishlist_claims
    if (!this._isWishlistOwner(key) && !this._hasPermission("can_see_wishlist_claims")) return;
    const claimedByMe = parsed.claimedBy === myId;
    const myName = this._myName();
    const nextDescription = _buildWishlistDescription(parsed.note, {
      link: parsed.link,
      image: parsed.image,
      claimedBy: claimedByMe ? null : myId,
      claimedByName: claimedByMe ? "" : myName,
      // preserve a reward tie through this rebuild - this "claim for someone else" toggle is unreachable at all once a reward is tied
      rewardItemId: parsed.rewardItemId,
      rewardCostStars: parsed.rewardCostStars,
      extra: parsed.extra,
    });
    // Optimistic update, same spirit as _toggleItem - the button reflects
    // the new claim state instantly rather than waiting a round trip.
    item.description = nextDescription;
    this._render();
    if (!this._todoEntitySupportsDescription(key)) return;
    try {
      await this._hass.callService("todo", "update_item", { item: uid, description: nextDescription }, { entity_id: key });
    } catch (e) {
    }
    this._fetchAllLists();
  }
  async _openTieRewardModal(key, uid) {
    const item = this._itemsFor(key).find((it) => it.uid === uid);
    if (!item) return;
    const overlay = this._root.querySelector(".tie-reward-modal");
    const box = overlay.querySelector(".modal-box");
    box.innerHTML = `
      <h3>&#127873; ${this._t("todo.tie_reward.heading", "Add a star value")}</h3>
      <div class="remind-hint">${this._t("todo.tie_reward.hint", "Turns this into a one-time reward: it'll show a star cost here and in the Rewards catalog, and claiming it (from either place) removes it from both.")}</div>
      <label>${this._t("todo.tie_reward.title_label", "Title")}<input type="text" class="tie-reward-title" maxlength="120"></label>
      <label>${this._t("todo.tie_reward.cost_label", "Cost (stars)")}<input type="number" class="tie-reward-cost" min="0" step="1" inputmode="numeric"></label>
      <div class="form-error"></div>
      <div class="modal-actions">
        <button class="cancel-btn">${this._t("common.cancel", "Cancel")}</button>
        <button class="save-btn tie-reward-save-btn">${this._t("common.save", "Save")}</button>
      </div>
    `;
    box.querySelector(".tie-reward-title").value = item.summary || "";
    box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    box.querySelector(".tie-reward-save-btn").addEventListener("click", async () => {
      const titleInput = box.querySelector(".tie-reward-title");
      const costInput = box.querySelector(".tie-reward-cost");
      const errorEl = box.querySelector(".form-error");
      errorEl.textContent = "";
      const title = titleInput.value.trim();
      const cost = parseInt(costInput.value, 10);
      if (!title) {
        errorEl.textContent = this._t("todo.tie_reward.title_required", "A title is required.");
        return;
      }
      if (!Number.isFinite(cost) || cost < 0) {
        errorEl.textContent = this._t("todo.tie_reward.cost_required", "Enter a star cost of 0 or more.");
        return;
      }
      try {
        // routed through _kioskMsg (was a bare sendMessagePromise before) - Without the elevation_token
        const result = await this._hass.connection.sendMessagePromise(this._kioskMsg({
          type: "family_hub/rewards/add_catalog_item",
          title,
          cost_stars: cost,
          redeem_mode: "one_time",
        }));
        const newItemId = result && result.item && result.item.id;
        if (!newItemId) throw new Error("no item id returned");
        const parsed = _parseWishlistDescription(item.description || "");
        const nextDescription = _buildWishlistDescription(parsed.note, {
          link: parsed.link,
          image: parsed.image,
          claimedBy: parsed.claimedBy,
          claimedByName: parsed.claimedByName,
          rewardItemId: newItemId,
          rewardCostStars: cost,
          extra: parsed.extra,
        });
        item.description = nextDescription;
        await this._hass.callService("todo", "update_item", { item: uid, description: nextDescription }, { entity_id: key });
        overlay.classList.remove("open");
        await this._fetchRewardsCatalog();
        this._fetchAllLists();
      } catch (e) {
        errorEl.textContent = this._t("todo.tie_reward.save_failed", "Couldn't save - %error%", { error: (e && e.message) ? e.message : this._t("todo.tie_reward.try_again", "try again.") });
      }
    });
    overlay.classList.add("open");
  }
  // claims a reward tied to a wish-list item - a thin wrapper around the exact same family_hub/rewards/redeem command the Rewards card's own
  async _claimWishlistReward(key, uid) {
    const item = this._itemsFor(key).find((it) => it.uid === uid);
    if (!item) return;
    const parsed = _parseWishlistDescription(item.description || "");
    if (!parsed.rewardItemId) return;
    if (!this._myUserId()) return;
    try {
      await this._hass.connection.sendMessagePromise(this._kioskMsg({ type: "family_hub/rewards/redeem", item_id: parsed.rewardItemId }));
    } catch (e) {
      // Most commonly insufficient_balance - left on the wish list so the person can see the star cost and try again once they've saved up
      return;
    }
    await this._deleteItem(key, uid);
    await this._fetchRewardsCatalog();
  }
  // Upload a photo (v1.124.0+, v1.127.0+) - , followed up with: "for the wish list, when you upload an image
  async _wishlistBlobToUploadFromFile(file) {
    let blob = file;
    let name = (file && file.name) || "photo.jpg";
    try {
      const rawDataUrl = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(reader.error || new Error("Couldn't read that file."));
        reader.readAsDataURL(file);
      });
      // A short timeout alongside onload/onerror - some environments (notably this project's own jsdom test suite
      const img = await new Promise((resolve, reject) => {
        const el = new Image();
        el.onload = () => resolve(el);
        el.onerror = () => reject(new Error("Couldn't decode that image."));
        el.src = rawDataUrl;
        setTimeout(() => reject(new Error("timed out decoding image")), 1500);
      });
      const maxDim = 1600;
      const width = img.width || maxDim;
      const height = img.height || maxDim;
      const scale = Math.min(1, maxDim / Math.max(width, height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(width * scale));
      canvas.height = Math.max(1, Math.round(height * scale));
      const ctx = canvas.getContext && canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const reEncoded = await new Promise((resolve) => {
          if (typeof canvas.toBlob === "function") {
            canvas.toBlob((b) => resolve(b), "image/jpeg", 0.85);
          } else {
            resolve(null);
          }
        });
        if (reEncoded) {
          blob = reEncoded;
          name = "photo.jpg";
        }
      }
    } catch (e) {
      // Best-effort only - falls through to uploading the original file.
    }
    return { blob, name };
  }
  // Small wrapper around `hass.fetchWithAuth` (the frontend's own helper for an authenticated fetch() against Home Assistant's REST API
  async _wishlistFetchWithAuth(path, opts) {
    if (this._hass && typeof this._hass.fetchWithAuth === "function") {
      return this._hass.fetchWithAuth(path, opts);
    }
    const token = this._hass && this._hass.auth && this._hass.auth.data && this._hass.auth.data.access_token;
    const headers = Object.assign({}, opts && opts.headers, token ? { authorization: `Bearer ${token}` } : {});
    return fetch(path, Object.assign({}, opts, { headers }));
  }
  // Uploads a picked file to Home Assistant's own image_upload component and returns the `/api/image/serve/<id>/original` URL to store
  async _wishlistUploadImage(file) {
    if (!file) return null;
    const { blob, name } = await this._wishlistBlobToUploadFromFile(file);
    const formData = new FormData();
    formData.append("file", blob, name);
    const response = await this._wishlistFetchWithAuth("/api/image/upload", { method: "POST", body: formData });
    if (!response || !response.ok) {
      throw new Error(`image upload failed (${response && response.status})`);
    }
    const result = await response.json();
    if (!result || !result.id) throw new Error("image upload response had no id");
    return `/api/image/serve/${result.id}/original`;
  }
  // Wires one Upload-photo file input to one Image URL text input plus its small preview/status elements, shared by both the Add modal
  _wireWishlistImageUpload(fileInput, textInput, previewEl, statusEl) {
    if (!fileInput || !textInput) return;
    // Pasting/editing the URL by hand also updates the preview, not just an upload - keeps the two entry paths (paste a link
    if (previewEl) {
      textInput.addEventListener("input", () => {
        const value = textInput.value.trim();
        previewEl.src = value;
        previewEl.hidden = !value;
        if (statusEl) statusEl.textContent = "";
      });
    }
    fileInput.addEventListener("change", async () => {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      if (statusEl) statusEl.textContent = this._t("todo.wishlist_upload.uploading", "Uploading…");
      try {
        const imageUrl = await this._wishlistUploadImage(file);
        if (!imageUrl) throw new Error("empty");
        textInput.value = imageUrl;
        if (previewEl) {
          previewEl.src = imageUrl;
          previewEl.hidden = false;
        }
        if (statusEl) statusEl.textContent = this._t("todo.wishlist_upload.photo_added", "Photo added.");
      } catch (e) {
        if (statusEl) statusEl.textContent = this._t("todo.wishlist_upload.upload_failed", "Couldn't upload that photo - try a different file or paste a link instead.");
      } finally {
        // Reset so picking the SAME file again (e.g. after an error)
        // still fires another change event.
        fileInput.value = "";
      }
    });
  }
  // A Grocy row's `note` is the closest equivalent to a todo.* item's description; `name` only actually changes anything for a freetext row
  async _updateGrocyItemDetails(uid, { name, note, amount }) {
    const msg = { type: "family_hub/update_grocy_shopping_list_item", item_id: parseInt(uid, 10), note: note || "" };
    if (name && name.trim()) msg.name = name.trim();
    if (typeof amount === "number" && amount > 0) msg.amount = amount;
    try {
      await this._hass.connection.sendMessagePromise(msg);
    } catch (e) {
    }
    this._fetchAllLists();
  }
  // In-list reorder (drag within the same column).
  async _reorderItem(key, uid, previousUid) {
    const descriptor = this._descriptorByKey(key);
    if (descriptor && descriptor.kind === "grocy") return;
    try {
      await this._hass.callService(
        "todo",
        "move_item",
        previousUid ? { item: uid, previous_uid: previousUid } : { item: uid },
        { entity_id: key }
      );
    } catch (e) {
      // A third-party todo platform that doesn't implement move_item - the drag itself is still harmless, the list just won't reorder.
    }
    this._fetchAllLists();
  }
  // Cross-list move (drag onto a different column) - dispatches on the SOURCE and DESTINATION kinds
  async _moveItemAcrossLists(sourceKey, item, destKey) {
    const source = this._descriptorByKey(sourceKey);
    const dest = this._descriptorByKey(destKey);
    if (!source || !dest) return;
    try {
      if (source.kind === "grocy" && dest.kind === "grocy") {
        await this._hass.connection.sendMessagePromise({ type: "family_hub/move_grocy_shopping_list_item", item_id: parseInt(item.uid, 10), list_id: dest.listId });
      } else if (dest.kind === "grocy") {
        await this._hass.connection.sendMessagePromise({ type: "family_hub/add_grocy_shopping_list_item", text: item.summary || "(untitled)", list_id: dest.listId });
        if (source.kind === "grocy") {
          await this._hass.connection.sendMessagePromise({ type: "family_hub/remove_grocy_shopping_list_item", item_id: parseInt(item.uid, 10) });
        } else {
          await this._hass.callService("todo", "remove_item", { item: item.uid }, { entity_id: source.entity });
        }
      } else {
        // dest is a todo.* list; source is either todo.* or grocy.
        const data = { item: item.summary || "(untitled)" };
        if (item.description && this._todoEntitySupportsDescription(dest.entity)) data.description = item.description;
        if (item.due && this._todoEntitySupportsDueDate(dest.entity)) data.due_date = item.due;
        await this._hass.callService("todo", "add_item", data, { entity_id: dest.entity });
        if (source.kind === "grocy") {
          await this._hass.connection.sendMessagePromise({ type: "family_hub/remove_grocy_shopping_list_item", item_id: parseInt(item.uid, 10) });
        } else {
          await this._hass.callService("todo", "remove_item", { item: item.uid }, { entity_id: source.entity });
        }
      }
    } catch (e) {
    }
    this._fetchAllLists();
  }

  // -- Rendering ---------------------------------------------------------------

  _itemHtml(key, item) {
    const completed = item.status === "completed";
    // Put Away: offered on every ACTIVE Grocy item, not just ones Grocy already linked to a product
    const descriptor = this._descriptorByKey(key);
    const putawayBtn = descriptor && descriptor.kind === "grocy" && !completed
      ? `<button class="todo-putaway-btn" title="${this._escAttr(this._t("todo.item.put_away", "Put away"))}" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}">&#128230;</button>`
      : "";
    // Wish Lists - a wish-list item renders as a small gift-registry card (image thumbnail, name, link, note) instead of a plain checklist row
    if (this._isWishlistList(key) && descriptor && descriptor.kind !== "grocy") {
      return this._wishlistItemHtml(key, item, completed);
    }
    const qtyOn = !completed && this._qtyButtonsOn(key);
    const qty = qtyOn ? this._qtyOf(key, item) : null;
    return `
      <div class="todo-item${completed ? " completed" : ""}" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}" draggable="${completed ? "false" : "true"}">
        <input type="checkbox" class="todo-check" ${completed ? "checked" : ""} data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}">
        ${this._wooliesThumbHtml(key, item)}
        <div class="todo-item-text">
          <div class="todo-item-summary">${this._esc((qtyOn ? qty.name : item.summary) || this._t("todo.item.untitled", "(untitled)"))}</div>
          ${qtyOn && !qty.grocy && /^[x×]?\s*\d{1,3}\s*[x×]?$/i.test(String(item.description || "").trim()) ? "" : this._itemDescriptionHtml(item, key)}
          ${item.due ? `<div class="todo-item-due">${this._esc(item.due)}</div>` : ""}
        </div>
        ${putawayBtn}
        ${qtyOn ? `<div class="todo-qty"><button type="button" class="todo-qty-btn" data-d="-1" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}" title="${this._escAttr(this._t("todo.item.qty_less", "One less"))}"${qty.qty <= 1 ? " disabled" : ""}>&minus;</button><span>${this._esc(qty.label)}</span><button type="button" class="todo-qty-btn" data-d="1" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}" title="${this._escAttr(this._t("todo.item.qty_more", "One more"))}">+</button></div>` : ""}
        ${this._wooliesChipHtml(key, item)}
        <button class="todo-delete-btn" title="${this._escAttr(this._t("todo.item.delete", "Delete"))}" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}">&#10005;</button>
      </div>
    `;
  }
  // -- Saved lists (2026.11.3.17) -----------------------------------------------------------------------------------
  // Lists you buy again and again, kept by Family Hub (family_hub/saved_lists/*). From any shopping list or Grocy list:
  // add a saved list to it, save it as a new saved list, or shop straight from a saved list ("Open & tick off") without
  // touching the list - those ticks are shared live with every screen. Plus Clear ticked / Clear list.
  _savedOn(key) {
    return !!(this._config && this._config.saved_lists !== false && this._isShopKey(key));
  }
  async _slSubscribe() {
    if (this._slUnsub || this._slSubbing || !this._hass || !this._hass.connection) return;
    this._slSubbing = true;
    try {
      this._slUnsub = await this._hass.connection.subscribeMessage((m) => {
        this._sl = m || { lists: [], ticks: {} };
        this._slRender();
      }, { type: "family_hub/saved_lists/subscribe" });
    } catch (e) { this._sl = this._sl || { lists: [], ticks: {} }; /* an older Family Hub: no saved lists */ }
    this._slSubbing = false;
  }
  async _slSend(msg) {
    try {
      const r = await this._hass.connection.sendMessagePromise(msg);
      if (r && Array.isArray(r.lists)) this._sl = { lists: r.lists, ticks: r.ticks || {} };
      return r;
    } catch (e) {
      this._slToast((e && e.message) || this._t("todo.saved.failed", "That didn't work. Try again."));
      return null;
    }
  }
  _slLines(key) {
    return this._activeItems(key).map((it) => {
      const q = this._qtyOf(key, it);
      return q.qty > 1 ? `${q.name} x${q.qty}` : q.name;
    }).filter(Boolean);
  }
  _slSplit(line) {
    const m = String(line).match(/^(.*?)\s*[x×]\s*(\d{1,3})\s*$/i);
    return m ? { name: m[1].trim(), qty: Math.max(1, +m[2]) } : { name: String(line).trim(), qty: 1 };
  }
  _slOpen(key, view) {
    this._slState = { key, view: view || "home" };
    this._slSubscribe();
    const overlay = this._root.querySelector(".saved-modal");
    if (overlay) overlay.classList.add("open");
    this._slRender();
  }
  _slClose() {
    this._slState = null;
    const overlay = this._root && this._root.querySelector(".saved-modal");
    if (overlay) overlay.classList.remove("open");
  }
  _slToast(text) {
    this._slMsg = text;
    clearTimeout(this._slMsgT);
    this._slMsgT = setTimeout(() => { this._slMsg = ""; this._slRender(); }, 2800);
    this._slRender();
  }
  // Adds the saved list's items to a shopping/Grocy list. Something already on the list (open) is skipped.
  async _slAddTo(key, list) {
    const d = this._descriptorByKey(key);
    if (!d || !list) return;
    const have = new Set(this._activeItems(key).map((it) => this._qtyOf(key, it).name.toLowerCase()));
    let added = 0, skipped = 0;
    for (const line of list.items) {
      const p = this._slSplit(line);
      if (!p.name) continue;
      if (have.has(p.name.toLowerCase())) { skipped += 1; continue; }
      have.add(p.name.toLowerCase());
      try {
        if (d.kind === "grocy") {
          await this._hass.connection.sendMessagePromise({ type: "family_hub/add_grocy_shopping_list_item", text: p.name, amount: p.qty, list_id: d.listId });
        } else {
          await this._hass.callService("todo", "add_item", { item: line }, { entity_id: key });
        }
        added += 1;
      } catch (e) { /* the rest still go on */ }
    }
    this._fetchAllLists();
    this._slToast(skipped
      ? this._t("todo.saved.added_skipped", "Added %n%. %m% already on the list.", { n: added, m: skipped })
      : this._t("todo.saved.added", "Added %n% to %list%.", { n: added, list: this._listName(d) }));
  }
  async _slClearTicked(key) {
    const d = this._descriptorByKey(key);
    if (!d) return;
    const done = this._completedItems(key);
    try {
      if (d.kind === "grocy") {
        for (const it of done) await this._hass.connection.sendMessagePromise({ type: "family_hub/remove_grocy_shopping_list_item", item_id: parseInt(it.uid, 10) });
      } else {
        await this._hass.callService("todo", "remove_completed_items", {}, { entity_id: key });
      }
    } catch (e) { /* the next refresh shows what's left */ }
    this._fetchAllLists();
  }
  async _slClearAll(key) {
    const d = this._descriptorByKey(key);
    if (!d) return;
    const all = this._itemsFor(key);
    try {
      if (d.kind === "grocy") {
        for (const it of all) await this._hass.connection.sendMessagePromise({ type: "family_hub/remove_grocy_shopping_list_item", item_id: parseInt(it.uid, 10) });
      } else if (all.length) {
        await this._hass.callService("todo", "remove_item", { item: all.map((it) => it.uid) }, { entity_id: key });
      }
    } catch (e) { /* the next refresh shows what's left */ }
    this._fetchAllLists();
  }
  _slAsk(key, opts) {
    this._slState = { key, view: "ask", ask: opts };
    const overlay = this._root.querySelector(".saved-modal");
    if (overlay) overlay.classList.add("open");
    this._slRender();
  }
  // 2026.11.3.17: one ⋯ button in the list's header; the shopping tools only show when it's opened
  _slMenuBtnHtml(key) {
    if (!this._savedOn(key)) return "";
    const open = this._slMenuKey === key;
    return `<button type="button" class="sl-more${open ? " on" : ""}" data-list-key="${this._escAttr(key)}" aria-expanded="${open}" title="${this._escAttr(this._t("todo.saved.more", "More"))}">&#8943;</button>`;
  }
  _slToolsHtml(key) {
    if (!this._savedOn(key) || this._slMenuKey !== key) return "";
    const open = this._activeItems(key).length, done = this._completedItems(key).length;
    const k = this._escAttr(key);
    const b = (a, ico, txt, cls) => `<button type="button" class="sl-tool${cls ? " " + cls : ""}" data-sl="${a}" data-list-key="${k}"><span class="sl-ico">${ico}</span>${this._esc(txt)}</button>`;
    return `<div class="sl-menu" role="menu">${b("open", "&#128203;", this._t("todo.saved.saved_lists", "Saved lists"))}`
      + (open ? b("savecur", "&#128190;", this._t("todo.saved.save_as", "Save as a list")) : "")
      + (done || open ? `<div class="sl-sep"></div>` : "")
      + (done ? b("clear", "&#9989;", this._t("todo.saved.clear_ticked", "Clear ticked"), "red") : "")
      + (open + done ? b("clearall", "&#129529;", this._t("todo.saved.clear_all", "Clear list"), "red") : "")
      + `</div>`;
  }
  _slRender() {
    const st = this._slState;
    const box = this._root && this._root.querySelector(".saved-modal .modal-box");
    if (!st || !box) return;
    const sl = this._sl || { lists: [], ticks: {} };
    const d = this._descriptorByKey(st.key);
    const listName = d ? this._listName(d) : "";
    const close = `<button type="button" class="detail-close-btn" data-sla="close" title="${this._escAttr(this._t("common.close", "Close"))}">&#10005;</button>`;
    const toast = `<div class="sl-toast">${this._esc(this._slMsg || "")}</div>`;
    let html = "";
    if (st.view === "ask") {
      const a = st.ask;
      html = `${close}<h2>${a.icon || ""} ${this._esc(a.title)}</h2><p class="sl-text">${this._esc(a.text)}</p>
        <div class="modal-actions"><button type="button" class="cancel-btn" data-sla="close">${this._esc(this._t("common.cancel", "Cancel"))}</button>
        <button type="button" class="save-btn${a.danger ? " danger" : ""}" data-sla="askok">${this._esc(a.ok)}</button></div>`;
    } else if (st.view === "edit") {
      const e = st.edit;
      html = `${close}<h2>${this._esc(e.id ? this._t("todo.saved.edit_title", "Edit saved list") : this._t("todo.saved.new_title", "New saved list"))}</h2>
        <label class="sl-label">${this._esc(this._t("todo.saved.name", "Name"))}<input type="text" class="sl-name" maxlength="80" value="${this._escAttr(e.name)}" placeholder="${this._escAttr(this._t("todo.saved.name_ph", "Weekly basics"))}"></label>
        <label class="sl-label">${this._esc(this._t("todo.saved.items", "Items, one per line (Milk x2 for two)"))}<textarea class="sl-items" rows="10">${this._esc(e.items.join("\n"))}</textarea></label>
        <label class="sl-label">${this._esc(this._t("todo.saved.events", "Show under calendar events called (optional)"))}<input type="text" class="sl-events" maxlength="80" value="${this._escAttr(e.eventMatch || "")}" placeholder="${this._escAttr(this._t("todo.saved.events_ph", "Baseball"))}"></label>
        ${e.err ? `<div class="sl-err">${this._esc(e.err)}</div>` : ""}
        <div class="modal-actions">${e.id ? `<button type="button" class="cancel-btn red" data-sla="del" data-id="${this._escAttr(e.id)}">&#128465;&#65039; ${this._esc(this._t("todo.saved.delete", "Delete"))}</button>` : ""}
        <button type="button" class="cancel-btn" data-sla="home">${this._esc(this._t("common.cancel", "Cancel"))}</button>
        <button type="button" class="save-btn" data-sla="esave">${this._esc(this._t("common.save", "Save"))}</button></div>`;
    } else if (st.view === "shop") {
      const s = sl.lists.find((x) => x.id === st.id);
      if (!s) { st.view = "home"; return this._slRender(); }
      const tk = new Set((sl.ticks[s.id] || []).map((x) => x.toLowerCase()));
      const n = s.items.filter((x) => tk.has(x.toLowerCase())).length;
      const rows = s.items.map((line, i) => {
        const on = tk.has(line.toLowerCase()), p = this._slSplit(line);
        return `<button type="button" class="sl-row${on ? " on" : ""}" data-sla="tick" data-n="${i}"><span class="sl-ck">${on ? "&#10003;" : ""}</span><span class="sl-nm">${this._esc(p.name)}${p.qty > 1 ? ` <b>&times;${p.qty}</b>` : ""}</span></button>`;
      }).join("");
      html = `${close}<h2>${this._esc(s.name)}</h2>
        <div class="sl-prog"><i style="width:${s.items.length ? Math.round(100 * n / s.items.length) : 0}%"></i></div>
        <div class="sl-sub">${this._esc(this._t("todo.saved.ticked_of", "%n% of %m% ticked", { n, m: s.items.length }))}${n && n === s.items.length ? " &#127881;" : ""} · ${this._esc(this._t("todo.saved.not_changed", "the shopping list isn't changed"))}</div>
        <div class="sl-rows">${rows || `<div class="empty-state">${this._esc(this._t("todo.saved.empty_list", "No items yet."))}</div>`}</div>
        <div class="modal-actions"><button type="button" class="cancel-btn" data-sla="home">&#8592; ${this._esc(this._t("todo.saved.back", "Back"))}</button>
        ${n ? `<button type="button" class="cancel-btn" data-sla="reset">&#8634; ${this._esc(this._t("todo.saved.untick", "Untick all"))}</button>` : ""}
        <button type="button" class="save-btn" data-sla="add" data-id="${this._escAttr(s.id)}">&#10133; ${this._esc(this._t("todo.saved.add_to", "Add to %list%", { list: listName }))}</button></div>`;
    } else {
      const last = sl.lists.length - 1;
      const cards = sl.lists.map((s, i) => {
        const tk = (sl.ticks[s.id] || []).length;
        const preview = s.items.slice(0, 4).map((x) => this._slSplit(x).name).join(", ") + (s.items.length > 4 ? "…" : "");
        return `<div class="sl-card"><div class="sl-hd"><b>${this._esc(s.name)}</b>${last > 0 ? `<span class="sl-mv"><button type="button" data-sla="up" data-id="${this._escAttr(s.id)}" ${i === 0 ? "disabled" : ""} title="${this._escAttr(this._t("todo.saved.up", "Move up"))}">&#9650;</button><button type="button" data-sla="down" data-id="${this._escAttr(s.id)}" ${i === last ? "disabled" : ""} title="${this._escAttr(this._t("todo.saved.down", "Move down"))}">&#9660;</button></span>` : ""}</div>
          <div class="sl-sub">${this._esc(this._t(s.items.length === 1 ? "todo.saved.one_item" : "todo.saved.n_items", s.items.length === 1 ? "1 item" : "%n% items", { n: s.items.length }))}${tk ? " · " + this._esc(this._t("todo.saved.n_ticked", "%n% ticked", { n: tk })) : ""}${preview ? " · " + this._esc(preview) : ""}${s.event_match ? ` · &#128197; ${this._esc(s.event_match)}` : ""}</div>
          <div class="sl-acts"><button type="button" class="save-btn" data-sla="add" data-id="${this._escAttr(s.id)}">&#10133; ${this._esc(this._t("todo.saved.add_to", "Add to %list%", { list: listName }))}</button>
          <button type="button" class="cancel-btn" data-sla="shop" data-id="${this._escAttr(s.id)}">&#9989; ${this._esc(this._t("todo.saved.shop", "Open & tick off"))}</button>
          <button type="button" class="cancel-btn" data-sla="edit" data-id="${this._escAttr(s.id)}">&#9999;&#65039; ${this._esc(this._t("todo.saved.edit", "Edit"))}</button></div></div>`;
      }).join("");
      html = `${close}<h2>&#128203; ${this._esc(this._t("todo.saved.saved_lists", "Saved lists"))}</h2>
        <div class="sl-cards">${cards || `<div class="empty-state">${this._esc(this._t("todo.saved.none", "No saved lists yet. Make one for the things you buy every week."))}</div>`}</div>
        <div class="modal-actions"><button type="button" class="cancel-btn" data-sla="savecur">&#128190; ${this._esc(this._t("todo.saved.save_as", "Save as a list"))}</button>
        <button type="button" class="save-btn" data-sla="new">&#10133; ${this._esc(this._t("todo.saved.new", "New list"))}</button></div>`;
    }
    box.innerHTML = html + toast;
    box.querySelectorAll("[data-sla]").forEach((b) => b.addEventListener("click", () => this._slAction(b.dataset.sla, b.dataset)));
  }
  async _slAction(a, ds) {
    const st = this._slState;
    if (!st) return;
    const sl = this._sl || { lists: [], ticks: {} };
    const box = this._root.querySelector(".saved-modal .modal-box");
    const find = (id) => sl.lists.find((x) => x.id === id);
    if (a === "close") return this._slClose();
    if (a === "home") { st.view = "home"; return this._slRender(); }
    if (a === "askok") { const run = st.ask && st.ask.run; this._slClose(); if (run) await run(); return; }
    if (a === "new") { st.view = "edit"; st.edit = { id: null, name: "", items: [] }; return this._slRender(); }
    if (a === "savecur") {
      st.view = "edit";
      const d = this._descriptorByKey(st.key);
      st.edit = { id: null, name: "", items: this._slLines(st.key), from: d ? this._listName(d) : "" };
      return this._slRender();
    }
    if (a === "edit") { const s = find(ds.id); if (!s) return; st.view = "edit"; st.edit = { id: s.id, name: s.name, items: s.items.slice(), eventMatch: s.event_match || "" }; return this._slRender(); }
    if (a === "esave") {
      const name = box.querySelector(".sl-name").value.trim();
      const items = box.querySelector(".sl-items").value.split("\n").map((x) => x.trim()).filter(Boolean);
      const eventMatch = box.querySelector(".sl-events").value.trim();
      st.edit.name = name; st.edit.items = items; st.edit.eventMatch = eventMatch;
      if (!name) { st.edit.err = this._t("todo.saved.need_name", "Give it a name."); return this._slRender(); }
      const r = await this._slSend({ type: "family_hub/saved_lists/save", list_id: st.edit.id || null, name, items, event_match: eventMatch });
      if (!r) return;
      st.view = "home"; st.edit = null;
      return this._slToast(this._t("todo.saved.saved", "Saved %name%.", { name }));
    }
    if (a === "del") {
      const s = find(ds.id); if (!s) return;
      const key = st.key;
      return this._slAsk(key, { danger: true, icon: "&#128465;&#65039;", title: this._t("todo.saved.delete_q", "Delete %name%?", { name: s.name }),
        text: this._t("todo.saved.delete_text", "The saved list is gone for everyone. Your shopping lists aren't changed."), ok: this._t("todo.saved.delete", "Delete"),
        run: async () => { await this._slSend({ type: "family_hub/saved_lists/delete", list_id: s.id }); this._slOpen(key); } });
    }
    if (a === "up" || a === "down") {
      const i = sl.lists.findIndex((x) => x.id === ds.id);
      if (i < 0) return;
      const to = i + (a === "up" ? -1 : 1);
      const arr = sl.lists; const [m] = arr.splice(i, 1); arr.splice(to, 0, m); this._slRender();
      await this._slSend({ type: "family_hub/saved_lists/move", list_id: ds.id, to });
      return this._slRender();
    }
    if (a === "add") { const s = find(ds.id); if (s) await this._slAddTo(st.key, s); return; }
    if (a === "shop") { st.view = "shop"; st.id = ds.id; return this._slRender(); }
    if (a === "tick") {
      const s = find(st.id); if (!s) return;
      const line = s.items[+ds.n]; if (!line) return;
      const t = (sl.ticks[s.id] || []).filter((x) => x.toLowerCase() !== line.toLowerCase());
      const on = t.length === (sl.ticks[s.id] || []).length;
      if (on) t.push(line);
      sl.ticks[s.id] = t; this._slRender();
      await this._slSend({ type: "family_hub/saved_lists/tick", list_id: s.id, line, on });
      return this._slRender();
    }
    if (a === "reset") {
      sl.ticks[st.id] = []; this._slRender();
      await this._slSend({ type: "family_hub/saved_lists/tick", list_id: st.id, reset: true });
      return this._slRender();
    }
  }
  _slToolClick(btn) {
    const key = btn.dataset.listKey, a = btn.dataset.sl;
    const d = this._descriptorByKey(key);
    if (!d) return;
    if (a === "open") return this._slOpen(key);
    if (a === "savecur") { this._slOpen(key); return this._slAction("savecur", {}); }
    if (a === "clear") {
      const n = this._completedItems(key).length;
      return this._slAsk(key, { danger: true, icon: "&#9989;", title: this._t("todo.saved.clear_ticked_q", "Clear %n% ticked?", { n }),
        text: this._t("todo.saved.clear_ticked_text", "Everything ticked off on %list% is removed.", { list: this._listName(d) }), ok: this._t("todo.saved.clear_ticked", "Clear ticked"),
        run: () => this._slClearTicked(key) });
    }
    if (a === "clearall") {
      const n = this._itemsFor(key).length;
      return this._slAsk(key, { danger: true, icon: "&#129529;", title: this._t("todo.saved.clear_all_q", "Clear all %n% items?", { n }),
        text: this._t("todo.saved.clear_all_text", "This empties %list%. Tip: tap Save as a list first if you want to keep them.", { list: this._listName(d) }), ok: this._t("todo.saved.clear_all", "Clear list"),
        run: () => this._slClearAll(key) });
    }
  }
  // -- Woolworths prices (2026.11.3.15) ------------------------------------------------------------------------------
  // Works with the separate "woolies" integration (custom_components/woolies) when it's installed: a price on each
  // item (x how many), specials, an estimated total under the list, and tap a price to pick the exact product. The pick
  // is shared with everyone (woolies/pick) and keyed by the item's name; the item is NOT renamed, so Bring! and other
  // lists keep their own matching. While someone is picking for an item it's locked for everyone else (woolies/lock).
  _wooliesOn(key) {
    if (!this._config || this._config.woolies === false || !this._hass) return false;
    const comps = (this._hass.config && this._hass.config.components) || [];
    if (!comps.includes("woolies")) return false;
    const d = this._descriptorByKey(key);
    if (!d || d.kind === "grocy" || this._isWishlistList(key)) return false;
    const chosen = this._config.woolies_lists;
    if (chosen && chosen.length) return chosen.includes(d.entity);
    return this._isShoppingList(key);
  }
  // Shopping lists: the ones in shopping_lists, else todo.shopping_list and any list whose id or name says shopping/groceries
  _isShoppingList(key) {
    const d = this._descriptorByKey(key);
    if (!d || d.kind === "grocy" || this._isWishlistList(key)) return false;
    return this._isShoppingEntity(d.entity, this._listName(d));
  }
  // card's own shopping_lists first, then the household's Shopping type, then a guess from the id and name
  _isShoppingEntity(entity, name) {
    if (!entity || this._isWishlistList(entity)) return false;
    const chosen = this._config && this._config.shopping_lists;
    if (chosen && chosen.length) return chosen.includes(entity);
    const t = this._shopTypes || {};
    if (Object.prototype.hasOwnProperty.call(t, entity)) return !!t[entity];
    return this._shopGuess({ entity, name });
  }
  _qtyButtonsOn(key) {
    return !!(this._config && this._config.quantity_buttons !== false && this._isShopKey(key));
  }
  // 2026.11.3.17: shopping lists and Grocy lists get - / +, saved lists and the clear buttons
  _isShopKey(key) {
    const d = this._descriptorByKey(key);
    return !!d && (d.kind === "grocy" || this._isShoppingList(key));
  }
  // How many, for any shopping-type list: Grocy keeps its own amount (and unit), the others "Milk x2" / a number description
  _qtyOf(key, item) {
    const d = this._descriptorByKey(key);
    if (d && d.kind === "grocy") {
      const qty = Number(item.amount) > 0 ? Number(item.amount) : 1;
      return { name: item.rawName || item.summary || "", qty, label: item.amountDisplay || "\u00d7" + qty, grocy: true };
    }
    const q = this._wooliesQty(item);
    return { name: q.name, qty: q.qty, label: "\u00d7" + q.qty };
  }
  // - / + : the amount goes where the list already keeps it. "Milk x2" stays in the name; otherwise it's the description
  // (just the number, so Bring! reads it as the item's specification and keeps its own matching), unless the list can't
  // hold a description or the description already says something else - then it's " x2" on the name.
  async _setQty(key, uid, n) {
    const item = this._itemsFor(key).find((it) => it.uid === uid);
    if (!item) return;
    const d = this._descriptorByKey(key);
    if (d && d.kind === "grocy") {
      const old = Number(item.amount) > 0 ? Number(item.amount) : 1;
      n = Math.max(1, Math.min(999, Math.round(n * 100) / 100));
      if (n === old) return;
      item.amount = n;
      // "2 lb" -> "3 lb": the unit stays, only the number changes (Grocy sends the real text on the next refresh)
      if (item.amountDisplay) item.amountDisplay = item.amountDisplay.replace(/^[\d.,]+/, String(n));
      item.summary = item.amountDisplay ? `${item.rawName} (${item.amountDisplay})` : item.rawName;
      this._render();
      clearTimeout(this._qtyT);
      try { await this._hass.connection.sendMessagePromise({ type: "family_hub/update_grocy_shopping_list_item", item_id: parseInt(uid, 10), amount: n }); } catch (e) { /* the next refresh puts it right */ }
      this._qtyT = setTimeout(() => this._fetchAllLists(), 1500);
      return;
    }
    n = Math.max(1, Math.min(99, n | 0));
    const q = this._wooliesQty(item);
    if (n === q.qty) return;
    const inName = /\s*[x×]\s*\d{1,3}\s*$/i.test(item.summary || "");
    const desc = String(item.description || "").trim();
    const descIsQty = !desc || /^[x×]?\s*\d{1,3}\s*[x×]?$/i.test(desc);
    const data = { item: uid };
    if (!inName && descIsQty && this._todoEntitySupportsDescription(key)) {
      data.description = n > 1 ? String(n) : "";
      item.description = data.description;
    } else {
      data.rename = n > 1 ? `${q.name} x${n}` : q.name;
      item.summary = data.rename;
    }
    this._render();
    clearTimeout(this._qtyT);
    try { await this._hass.callService("todo", "update_item", data, { entity_id: key }); } catch (e) { /* the next refresh puts it right */ }
    this._qtyT = setTimeout(() => this._fetchAllLists(), 1500);
  }
  // "Milk x3" in the name, or a description that's just a number ("3", "x3", "3x")
  _wooliesQty(item) {
    const m = String(item.summary || "").match(/\s*[x×]\s*(\d{1,3})\s*$/i);
    if (m) return { name: String(item.summary).replace(/\s*[x×]\s*\d{1,3}\s*$/i, "").trim(), qty: Math.max(1, +m[1]) };
    const d = String(_parseWishlistDescription(item.description || "").note || "").trim().match(/^[x×]?\s*(\d{1,3})\s*[x×]?$/i);
    return { name: String(item.summary || "").trim(), qty: d ? Math.max(1, +d[1]) : 1 };
  }
  _wooliesMoney(v) {
    if (v == null) return "";
    // Woolworths is in Australia, so always Australian dollars written the Australian way ($3.10, not A$3.10)
    try { return new Intl.NumberFormat("en-AU", { style: "currency", currency: "AUD" }).format(v); }
    catch (e) { return "$" + Number(v).toFixed(2); }
  }
  _wooliesLockedBy(name) {
    const st = this._wooliesState || {};
    const l = st.locks && st.locks[String(name).toLowerCase()];
    const me = this._hass && this._hass.user && this._hass.user.id;
    return l && l.user !== me ? (l.name || "Someone") : null;
  }
  _wooliesChipHtml(key, item) {
    if (item.status === "completed" || !this._wooliesOn(key)) return "";
    const q = this._wooliesQty(item);
    const attrs = `data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}"`;
    const by = this._wooliesLockedBy(q.name);
    if (by) return `<span class="woolies-px lock" ${attrs} title="${this._escAttr(this._t("todo.woolies.locked_title", "%name% is picking a product for this", { name: by }))}">&#128274; ${this._esc(by)}</span>`;
    const p = (this._wooliesPx || {})[q.name.toLowerCase()];
    if (!p) return `<button class="woolies-px none" ${attrs}>&hellip;</button>`;
    const pr = p.product;
    if (!pr || pr.price == null) return `<button class="woolies-px none" ${attrs}>${this._esc(this._t("todo.woolies.find_price", "Find price"))}</button>`;
    const each = q.qty > 1 ? " - " + this._t("todo.woolies.each", "%price% each", { price: this._wooliesMoney(pr.price) }) : "";
    return `<button class="woolies-px${pr.special ? " sp" : ""}${p.picked ? " picked" : ""}" ${attrs} title="${this._escAttr(pr.name + each)}">${pr.special ? "&#128293; " : ""}${this._esc(this._wooliesMoney(pr.price * q.qty))}</button>`;
  }
  _wooliesThumbHtml(key, item) {
    if (item.status === "completed" || !this._wooliesOn(key)) return "";
    const p = (this._wooliesPx || {})[this._wooliesQty(item).name.toLowerCase()];
    const pr = p && p.picked && p.product;
    if (!pr || !pr.image) return "";
    return `<a class="woolies-thumb" href="https://www.woolworths.com.au/shop/productdetails/${encodeURIComponent(pr.stockcode)}" target="_blank" rel="noopener noreferrer" title="${this._escAttr(pr.name)}"><img src="${this._escAttr(pr.image)}" alt="" referrerpolicy="no-referrer" loading="lazy" onerror="this.parentNode.style.display='none'"></a>`;
  }
  _wooliesTotalHtml(key, active) {
    if (!this._wooliesOn(key) || !active.length) return "";
    let sum = 0, n = 0, miss = 0, sp = 0;
    active.forEach((it) => {
      const q = this._wooliesQty(it), p = (this._wooliesPx || {})[q.name.toLowerCase()], pr = p && p.product;
      if (pr && pr.price != null) { sum += pr.price * q.qty; n += 1; if (pr.special) sp += 1; } else if (p) miss += 1;
    });
    if (!n && !miss) return "";
    const bits = [this._t("todo.woolies.priced", "%n% priced", { n })];
    if (miss) bits.push(this._t("todo.woolies.not_found", "%n% not found", { n: miss }));
    if (sp) bits.push(this._t("todo.woolies.on_special", "%n% on special", { n: sp }) + " \u{1F525}");
    return `<div class="woolies-total"><span>${this._esc(this._t("todo.woolies.total", "About at Woolworths"))}<small>${this._esc(bits.join(" · "))}</small></span><b>${this._esc(this._wooliesMoney(sum))}</b></div>`;
  }
  async _wooliesSubscribe() {
    if (this._wooliesUnsub || this._wooliesSubbing || !this._hass || !this._hass.connection) return;
    this._wooliesSubbing = true;
    try {
      this._wooliesUnsub = await this._hass.connection.subscribeMessage((m) => {
        this._wooliesState = m || { locks: {}, ticks: {} };
        this._render();
      }, { type: "woolies/subscribe" });
    } catch (e) { /* an older woolies: no live locks */ }
    this._wooliesSubbing = false;
  }
  _wooliesLoad(force) {
    const keys = this._listDescriptors().map((d) => d.key).filter((k) => this._wooliesOn(k));
    if (!keys.length) return;
    this._wooliesPx = this._wooliesPx || {};
    this._wooliesSubscribe();
    const names = [...new Set([].concat(...keys.map((k) => this._activeItems(k).map((it) => this._wooliesQty(it).name))).filter(Boolean))];
    // prices change (specials start and end), so everything is asked again every half hour
    if (!force && Date.now() - (this._wooliesFull || 0) > 30 * 60000) force = true;
    if (force) this._wooliesFull = Date.now();
    const need = force ? names : names.filter((n) => !this._wooliesPx[n.toLowerCase()]);
    if (!need.length) return;
    clearTimeout(this._wooliesT);
    this._wooliesT = setTimeout(async () => {
      try {
        const r = await this._hass.connection.sendMessagePromise({ type: "woolies/prices", items: need.slice(0, 80) });
        ((r && r.prices) || []).forEach((p) => { this._wooliesPx[String(p.item).toLowerCase()] = p; });
      } catch (e) { /* Woolworths didn't answer: no prices, the list still works */ }
      this._render();
    }, 300);
  }
  async _wooliesLock(name) {
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "woolies/lock", item: name.toLowerCase(), on: true });
      if (r && r.ok === false) return r.by || "Someone";
    } catch (e) { /* no locks in this woolies */ }
    this._wooliesMine = name.toLowerCase();
    clearInterval(this._wooliesHb);
    this._wooliesHb = setInterval(() => {
      if (this._wooliesMine) this._hass.connection.sendMessagePromise({ type: "woolies/lock", item: this._wooliesMine, on: true }).catch(() => {});
    }, 30000);
    return null;
  }
  _wooliesRelease() {
    clearInterval(this._wooliesHb);
    if (!this._wooliesMine || !this._hass) return;
    const k = this._wooliesMine;
    this._wooliesMine = null;
    this._hass.connection.sendMessagePromise({ type: "woolies/lock", item: k, on: false }).catch(() => {});
  }
  async _wooliesOpenPicker(key, uid) {
    const item = this._itemsFor(key).find((it) => it.uid === uid);
    if (!item) return;
    const q = this._wooliesQty(item);
    const by = await this._wooliesLock(q.name);
    if (by) { this._wooliesState = this._wooliesState || { locks: {} }; this._render(); return; }
    const term = q.name.replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
    this._wooliesPick = { key, uid, name: q.name, qty: q.qty, term, page: 1, results: [], loading: true };
    const overlay = this._root.querySelector(".woolies-modal");
    overlay.classList.add("open");
    this._wooliesRenderPicker();
    this._wooliesSearch(term);
  }
  _wooliesClosePicker() {
    this._wooliesRelease();
    this._wooliesPick = null;
    const overlay = this._root && this._root.querySelector(".woolies-modal");
    if (overlay) overlay.classList.remove("open");
    this._render();
  }
  async _wooliesSearch(term, more) {
    const k = this._wooliesPick;
    if (!k) return;
    if (!more) { k.term = term; k.page = 1; k.results = []; k.loading = true; k.err = null; } else { k.moreLoading = true; }
    this._wooliesRenderPicker();
    try {
      const r = await this._hass.connection.sendMessagePromise({ type: "woolies/search", term: k.term, page: more ? k.page + 1 : 1 });
      const got = (r && r.products) || [];
      const add = got.filter((p) => !k.results.some((x) => x.stockcode === p.stockcode));
      if (more) k.page += 1;
      k.results = k.results.concat(add);
      k.more = got.length >= 30 && add.length > 0;
    } catch (e) { k.err = (e && e.message) || this._t("todo.woolies.search_failed", "Woolworths didn't answer. Try again in a bit."); k.more = false; }
    k.loading = false; k.moreLoading = false;
    if (this._wooliesPick === k) this._wooliesRenderPicker();
  }
  _wooliesRenderPicker() {
    const k = this._wooliesPick;
    const box = this._root.querySelector(".woolies-modal .modal-box");
    if (!k || !box) return;
    const cur = (this._wooliesPx || {})[k.name.toLowerCase()];
    const curCode = cur && cur.picked && cur.product ? cur.product.stockcode : null;
    const rows = k.results.map((p) => `
      <button type="button" class="woolies-prod${p.stockcode === curCode ? " on" : ""}" data-code="${this._escAttr(p.stockcode)}">
        ${p.image ? `<img src="${this._escAttr(p.image)}" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.style.visibility='hidden'">` : `<span class="woolies-noimg"></span>`}
        <span class="woolies-pn">${this._esc(p.name)}${p.special ? ` <span class="woolies-badge">${this._esc(this._t("todo.woolies.special", "Special"))}</span>` : ""}<small>${this._esc(p.cup || "")}${p.available === false ? " · " + this._esc(this._t("todo.woolies.unavailable", "unavailable online")) : ""}</small></span>
        <span class="woolies-pp">${this._esc(this._wooliesMoney(p.price))}${p.special && p.was && p.was > p.price ? `<s>${this._esc(this._wooliesMoney(p.was))}</s>` : ""}</span>
      </button>`).join("");
    const listHtml = k.loading ? `<div class="empty-state">${this._esc(this._t("todo.woolies.searching", "Searching Woolworths..."))}</div>`
      : k.err ? `<div class="empty-state">&#9888;&#65039; ${this._esc(k.err)}</div>`
      : rows || `<div class="empty-state">${this._esc(this._t("todo.woolies.none_found", "Nothing found. Try other words."))}</div>`;
    box.innerHTML = `
      <button type="button" class="detail-close-btn woolies-close" title="${this._escAttr(this._t("common.close", "Close"))}">&#10005;</button>
      <h2>${this._esc(k.name)}${k.qty > 1 ? ` <small>&times;${k.qty}</small>` : ""}</h2>
      <div class="woolies-search"><input type="search" class="woolies-term" value="${this._escAttr(k.term)}" placeholder="${this._escAttr(this._t("todo.woolies.search_ph", "Search Woolworths..."))}"><button type="button" class="save-btn woolies-go">${this._esc(this._t("todo.woolies.search", "Search"))}</button></div>
      <div class="woolies-results">${listHtml}${!k.loading && k.more ? `<button type="button" class="cancel-btn woolies-more">${this._esc(k.moreLoading ? this._t("todo.woolies.loading", "Loading...") : this._t("todo.woolies.more", "Show more"))}</button>` : ""}</div>
      <div class="woolies-hint">${this._esc(this._t("todo.woolies.hint", "Tap the product you buy. It's remembered for this item on every screen. Others can't pick for it while you're here."))}</div>
      ${curCode ? `<div class="modal-actions"><button type="button" class="cancel-btn woolies-forget">${this._esc(this._t("todo.woolies.forget", "Forget my choice"))}</button></div>` : ""}`;
    const term = box.querySelector(".woolies-term");
    const go = () => { const v = term.value.trim(); if (v) this._wooliesSearch(v); };
    box.querySelector(".woolies-go").addEventListener("click", go);
    term.addEventListener("keydown", (ev) => { if (ev.key === "Enter") go(); });
    box.querySelector(".woolies-close").addEventListener("click", () => this._wooliesClosePicker());
    const more = box.querySelector(".woolies-more");
    if (more) more.addEventListener("click", () => { if (!k.moreLoading) this._wooliesSearch(k.term, true); });
    box.querySelectorAll(".woolies-prod").forEach((b) => b.addEventListener("click", async () => {
      const p = k.results.find((x) => String(x.stockcode) === b.dataset.code);
      if (!p) return;
      try { await this._hass.connection.sendMessagePromise({ type: "woolies/pick", item: k.name, stockcode: p.stockcode }); } catch (e) { /* kept here anyway */ }
      this._wooliesPx[k.name.toLowerCase()] = { item: k.name, picked: true, product: p };
      this._wooliesClosePicker();
    }));
    const forget = box.querySelector(".woolies-forget");
    if (forget) forget.addEventListener("click", async () => {
      try { await this._hass.connection.sendMessagePromise({ type: "woolies/pick", item: k.name, stockcode: null }); } catch (e) { /* ignore */ }
      delete this._wooliesPx[k.name.toLowerCase()];
      this._wooliesClosePicker();
      this._wooliesLoad();
    });
  }
  // GitHub #49: the description as a smaller, muted line under the name (two lines at most; tap the item for all of it)
  _itemDescriptionHtml(item, key) {
    if (this._config && this._config.hide_descriptions) return "";
    // a Grocy row has its own note instead of a description (from PR #53, thanks Eifel-Joe)
    const d = key ? this._descriptorByKey(key) : null;
    const raw = d && d.kind === "grocy" ? item.note : _parseWishlistDescription(item.description || "").note;
    const note = String(raw || "").trim();
    if (!note) return "";
    const html = window.__fhText ? window.__fhText.descriptionHtml(note) : this._esc(note);
    return `<div class="todo-item-desc">${html}</div>`;
  }
  // See _itemHtml's own comment.
  _wishlistItemHtml(key, item, completed) {
    const parsed = _parseWishlistDescription(item.description || "");
    const isOwner = this._isWishlistOwner(key);
    const myId = this._myUserId();
    const claimedByMe = !!(parsed.claimedBy && myId && parsed.claimedBy === myId);
    const imageHtml = parsed.image
      ? `<img class="wishlist-item-image" src="${this._escAttr(parsed.image)}" alt="" loading="lazy" onerror="this.style.display='none'">`
      : `<div class="wishlist-item-image wishlist-item-image-placeholder">&#127873;</div>`;
    const linkHtml = parsed.link
      ? `<a class="wishlist-item-link" href="${this._escAttr(parsed.link)}" target="_blank" rel="noopener noreferrer" title="${this._escAttr(this._t("todo.wishlist.open_link", "Open link"))}">&#128279; ${this._t("todo.wishlist.view_link", "View")}</a>`
      : "";
    // 2026.11.1: a wish from a linked GoWish / Amazon list shows its price and where it came from
    const extra = parsed.extra || {};
    const sourceName = /^gowish:/.test(String(extra.source || "")) ? "GoWish" : /^amazon:/.test(String(extra.source || "")) ? "Amazon" : "";
    let priceText = "";
    if (Number.isFinite(extra.price) && extra.price > 0 && !this._config.hide_prices) {
      try {
        priceText = extra.currency
          ? new Intl.NumberFormat(this._hass && this._hass.locale && this._hass.locale.language || undefined, { style: "currency", currency: extra.currency }).format(extra.price)
          : String(extra.price);
      } catch (e) {
        priceText = `${extra.price}${extra.currency ? " " + extra.currency : ""}`;
      }
    }
    const heartCount = this._kidHearts(parsed);
    const metaHtml = (heartCount ? `<span class="wishlist-item-hearts" title="${this._escAttr(this._t("todo.kid.hearts_" + heartCount, ["", "Would be nice", "Really want", "Really, really want"][heartCount]))}">${"&#10084;&#65039;".repeat(heartCount)}</span>` : "")
      + (priceText ? `<span class="wishlist-item-price">${this._esc(priceText)}</span>` : "")
      + (sourceName ? `<span class="wishlist-item-source" title="${this._escAttr(this._t("todo.wishlist.from_linked", "From their %name% list", { name: sourceName }))}">${this._esc(sourceName)}</span>` : "");
    // Claim UI is left off entirely for the list's own owner - see _isWishlistOwner's own comment for the "hidden from the owner" design and its
    let rewardHtml = "";
    let claimHtml = "";
    if (parsed.rewardItemId) {
      const rewardItem = this._rewardsCatalogById ? this._rewardsCatalogById[parsed.rewardItemId] : undefined;
      const rewardOrphaned = this._rewardsCatalogById && !rewardItem;
      if (rewardOrphaned) {
        if (!this._healingWishlistRewardUids) this._healingWishlistRewardUids = new Set();
        if (!this._healingWishlistRewardUids.has(item.uid)) {
          this._healingWishlistRewardUids.add(item.uid);
          // Deliberately not awaited here (a render function must stay synchronous)
          this._deleteItem(key, item.uid);
        }
      } else {
        const cost = rewardItem ? rewardItem.cost_stars : parsed.rewardCostStars;
        const canClaimReward = !!myId;
        rewardHtml = `
          <div class="wishlist-reward-row">
            <span class="wishlist-reward-badge" title="${this._escAttr(this._t("todo.wishlist.reward_badge_title", "Redeems this reward and removes it from both the wish list and the Rewards catalog"))}">&#11088; ${Number.isFinite(cost) ? cost : "?"}</span>
            <button type="button" class="wishlist-claim-reward-btn" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}" ${canClaimReward ? "" : "disabled"} title="${canClaimReward ? "" : this._escAttr(this._t("todo.wishlist.login_to_claim", "Log in to claim"))}">${this._t("todo.wishlist.claim", "Claim")}</button>
          </div>
        `;
      }
    } else {
      const canSeeClaims = this._hasPermission("can_see_wishlist_claims");
      if (!isOwner && canSeeClaims) {
        if (parsed.claimedBy) {
          const claimedLabel = claimedByMe
            ? this._t("todo.wishlist.claimed_by_you", "Claimed by you – tap to release")
            : (parsed.claimedByName ? this._t("todo.wishlist.claimed_by", "Claimed by %name%", { name: this._esc(parsed.claimedByName) }) : this._t("todo.wishlist.claimed", "Claimed"));
          claimHtml = `<button type="button" class="wishlist-claim-btn claimed${claimedByMe ? " claimed-by-me" : ""}" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}" ${claimedByMe ? "" : "disabled"}>${claimedLabel}</button>`;
        } else {
          claimHtml = `<button type="button" class="wishlist-claim-btn" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}">${this._t("todo.wishlist.claim", "Claim")}</button>`;
        }
      }
      // Only offered once (no reward tied yet) and only to whoever can add straight to the Rewards catalog
      if (this._hasPermission("can_add_rewards")) {
        claimHtml += `<button type="button" class="wishlist-tie-reward-btn" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}" title="${this._escAttr(this._t("todo.wishlist.tie_reward_title", "Tie this item to a one-time Rewards catalog entry"))}">&#127873; ${this._t("todo.wishlist.add_star_value", "Add star value")}</button>`;
      }
    }
    return `
      <div class="todo-item wishlist-item${completed ? " completed" : ""}" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}" draggable="${completed ? "false" : "true"}">
        <input type="checkbox" class="todo-check" ${completed ? "checked" : ""} data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}">
        ${imageHtml}
        <div class="todo-item-text wishlist-item-text">
          <div class="todo-item-summary">${this._esc(item.summary || this._t("todo.item.untitled", "(untitled)"))}</div>
          ${parsed.note ? `<div class="wishlist-item-note${sourceName ? " is-linked" : ""}">${this._esc(parsed.note)}</div>` : ""}
          <div class="wishlist-item-row">${metaHtml}${linkHtml}${claimHtml}</div>
          ${rewardHtml}
        </div>
        <button class="todo-delete-btn" title="${this._escAttr(this._t("todo.item.delete", "Delete"))}" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}">&#10005;</button>
      </div>
    `;
  }
  // A linked GoWish / Amazon list can be 100+ items, so on a wish list each one is its own collapsible section (named in
  // Settings > Users > their profile), under the wishes added here. Returns null for lists that aren't wish lists.
  _linkedGroups(descriptor, items) {
    if (descriptor.kind === "grocy" || !this._isWishlistList(descriptor.key)) return null;
    const own = [];
    const byLink = {};
    items.forEach((it) => {
      const link = String((_parseWishlistDescription(it.description || "").extra || {}).sourceList || "");
      if (!link) own.push(it);
      else (byLink[link] = byLink[link] || []).push(it);
    });
    const links = Object.keys(byLink);
    if (!links.length) return null;
    const ownerId = (this._wishlistConfig[descriptor.key] || {}).ownerUserId || "";
    const order = ((((this._settingsCache && this._settingsCache.userProfiles) || {})[ownerId] || {}).wishlistLinks || []).map((u) => this._wishlistLinkKey(u));
    links.sort((a, b) => (order.indexOf(a) < 0 ? 999 : order.indexOf(a)) - (order.indexOf(b) < 0 ? 999 : order.indexOf(b)));
    this._ensureLinkStatus();
    return { own, lists: links.map((link) => ({ link, name: this._linkedListName(link), items: byLink[link] })) };
  }
  _wishlistLinkKey(url) {
    let u = String(url || "").trim();
    if (u && !/^https?:\/\//i.test(u)) u = "https://" + u;
    return u.slice(0, 500);
  }
  // the name given in Settings, else the list's own title on GoWish / Amazon, else "GoWish list" / "Amazon list"
  _linkedListName(link) {
    const profiles = (this._settingsCache && this._settingsCache.userProfiles) || {};
    for (const uid of Object.keys(profiles)) {
      const names = (profiles[uid] && profiles[uid].wishlistLinkNames) || {};
      if (typeof names[link] === "string" && names[link].trim()) return names[link].trim();
    }
    const status = this._linkStatus || {};
    for (const uid of Object.keys(status)) {
      const st = (status[uid] || {})[link];
      if (st && st.title) return st.title;
    }
    if (/gowish\./i.test(link)) return this._t("todo.linked.gowish", "GoWish list");
    if (/amazon\.|\/\/a\.co\/|amzn\./i.test(link)) return this._t("todo.linked.amazon", "Amazon list");
    return this._t("todo.linked.other", "Linked list");
  }
  _ensureLinkStatus() {
    if (!this._hass || !this._hass.connection || this._linkStatusLoading || Date.now() - (this._linkStatusAt || 0) < 10 * 60000) return;
    this._linkStatusLoading = true;
    this._hass.connection.sendMessagePromise({ type: "family_hub/wishlist_links/status" })
      .then((r) => { this._linkStatus = (r && r.status) || {}; this._linkStatusAt = Date.now(); this._render(); })
      .catch(() => { this._linkStatusAt = Date.now(); })
      .then(() => { this._linkStatusLoading = false; });
  }
  _linkedSectionHtml(key, group, bodyHtml) {
    const open = !!this._linkedOpen[`${key}|${group.link}`];
    return `
      <div class="linked-list${open ? " open" : ""}">
        <button type="button" class="linked-list-header" data-list-key="${this._escAttr(key)}" data-link="${this._escAttr(group.link)}" aria-expanded="${open ? "true" : "false"}">
          <span class="completed-toggle-icon">${open ? "&#9662;" : "&#9656;"}</span>
          <span class="linked-list-name">&#127873; ${this._esc(group.name)}</span>
          <span class="completed-badge">${group.items.length}</span>
        </button>
        ${open ? bodyHtml : ""}
      </div>`;
  }
  _fullScreenBtnHtml(key) {
    return `<button type="button" class="list-full-btn" data-list-key="${this._escAttr(key)}" title="${this._escAttr(this._t("todo.column.full_screen", "Full screen (or double-tap the name)"))}">&#10530;</button>`;
  }
  _completedAccordionHtml(key) {
    const completed = this._completedItems(key);
    if (!completed.length) return "";
    const open = !!this._completedOpen[key];
    const body = open ? `<div class="completed-body">${completed.map((it) => this._itemHtml(key, it)).join("")}</div>` : "";
    return `
      <div class="completed-row">
        <div class="completed-header" data-list-key="${this._escAttr(key)}">
          <span class="completed-toggle-icon">${open ? "&#9662;" : "&#9656;"}</span>
          <span class="completed-title">${this._t("todo.column.completed", "Completed")}</span>
          <span class="completed-badge">${completed.length}</span>
        </div>
        ${body}
      </div>
    `;
  }
  _columnHtml(descriptor) {
    const key = descriptor.key;
    // kid-friendly view: a wish list becomes picture tiles with hearts (see _kidWishColumnHtml)
    if (descriptor.kind !== "grocy" && this._isWishlistList(key) && this._kidViewActive()) {
      return `<div class="todo-column kid-wish-column" data-list-key="${this._escAttr(key)}">${this._kidWishColumnHtml(descriptor)}</div>`;
    }
    const color = this._listColor(key);
    const active = this._activeItems(key);
    const groups = this._linkedGroups(descriptor, active);
    const shown = groups ? groups.own : active;
    const itemsHtml = shown.length
      ? shown.map((it) => this._itemHtml(key, it)).join("")
      : groups ? "" : `<div class="empty-state">${this._t("todo.column.nothing_here", "Nothing here")}</div>`;
    const linkedHtml = groups
      ? groups.lists.map((g) => this._linkedSectionHtml(key, g, `<div class="linked-list-body">${g.items.map((it) => this._itemHtml(key, it)).join("")}</div>`)).join("")
      : "";
    // a small "Grocy" tag on Grocy-backed columns, so the board makes it obvious at a glance which lists are shared with Grocy's own separate
    const grocyTag = descriptor.kind === "grocy" ? `<span class="todo-column-source-tag">${this._t("todo.column.grocy_tag", "Grocy")}</span>` : "";
    // Wish Lists: same small tag treatment as the Grocy one above
    const wishlistTag = this._isWishlistList(key) ? `<span class="todo-column-source-tag wishlist-column-tag">${this._t("todo.column.wishlist_tag", "Wish List")}</span>` : "";
    const shopTag = descriptor.kind !== "grocy" && this._isShoppingList(key) ? `<span class="todo-column-source-tag shopping-column-tag">${this._t("todo.column.shopping_tag", "Shopping")}</span>` : "";
    const eventTag = descriptor.kind !== "grocy" && (this._listTypes || {})[descriptor.entity] === "event" ? `<span class="todo-column-source-tag event-column-tag">${this._t("todo.column.event_tag", "Event")}</span>` : "";
    return `
      <div class="todo-column" data-list-key="${this._escAttr(key)}">
        <div class="todo-column-header" style="border-top-color:${color}">
          <span class="todo-column-title" data-list-key="${this._escAttr(key)}">${this._esc(this._listName(descriptor))}</span>
          ${grocyTag}
          ${wishlistTag}
          ${shopTag}
          ${eventTag}
          <span class="todo-column-count">${active.length}</span>
          ${this._slMenuBtnHtml(key)}
          ${this._fullScreenBtnHtml(key)}
        </div>
        ${this._slToolsHtml(key)}
        <div class="todo-column-items" data-list-key="${this._escAttr(key)}">${itemsHtml}</div>
        ${linkedHtml}
        ${this._wooliesTotalHtml(key, active)}
        ${this._completedAccordionHtml(key)}
      </div>
    `;
  }
  _boardHtml() {
    const descriptors = this._listDescriptors();
    if (!descriptors.length) {
      const hint = this._grocyConfigured
        ? this._t("todo.board.no_lists_grocy", "No lists yet - tap the + button and pick one or more to-do or Grocy lists on its List(s) tab.")
        : this._t("todo.board.no_lists", "No lists yet - tap the + button and pick one or more to-do lists on its List(s) tab.");
      return `<div class="empty-state">${hint}</div>`;
    }
    // one `.todo-board-row` per chosen stack.
    const groups = this._boardRowGroups();
    const multi = groups.length > 1;
    // when fit-to-screen is on and there's more than one row, each row gets an inline flex-grow weight
    const weights = this._fitToScreen() && multi ? this._rowHeightWeights(groups.length) : null;
    return groups
      .map((group, i) => {
        const weightStyle = weights ? ` style="flex:${weights[i]} 1 0"` : "";
        const rowHtml = `<div class="todo-board-row${multi ? " multi-row" : ""}"${weightStyle}>${group.map((d) => this._columnHtml(d)).join("")}</div>`;
        const handleHtml =
          weights && i < groups.length - 1
            ? `<div class="todo-board-row-resize" data-row-index="${i}" title="${this._escAttr(this._t("todo.board.drag_to_resize", "Drag to resize rows"))}"><span class="todo-board-row-resize-grip"></span></div>`
            : "";
        return rowHtml + handleHtml;
      })
      .join("");
  }
  // -- Kid-friendly wish lists (2026.11.1) -------------------------------------
  // kid_view: true draws every wish-list column as big picture tiles with 1-3 hearts. Prices and claims are never shown
  // there, so the surprise is safe on any screen; the setting alone decides.
  _kidViewActive() {
    if (!this._config || !this._config.kid_view) return false;
    return true;
  }
  _kidHearts(parsed) {
    const n = Number(parsed && parsed.extra && parsed.extra.hearts);
    return Number.isFinite(n) ? Math.max(0, Math.min(3, Math.round(n))) : 0;
  }
  _kidOwnerPicture(uid) {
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
  // "🎂 Birthday in 12 days!" from the household's countdowns: one whose label has the owner's first name and a birthday word
  _kidBirthday(ownerName) {
    const first = String(ownerName || "").trim().split(/\s+/)[0].toLowerCase().replace(/['\u2019]s$/, "");
    const items = (this._settingsCache && Array.isArray(this._settingsCache.countdownItems)) ? this._settingsCache.countdownItems : [];
    if (!first) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    let best = null;
    items.forEach((c) => {
      const label = String((c && c.label) || "").toLowerCase();
      if (!label.includes(first) || !/birthday|bday|b-day|geburtstag|anniversaire|cumplea|compleanno|verjaardag|urodzin|anivers[aá]rio/.test(label)) return;
      const m = String(c.date || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (!m) return;
      const d = new Date(+m[1], +m[2] - 1, +m[3]);
      const days = Math.round((d - today) / 86400000);
      if (days >= 0 && (!best || days < best)) best = days;
    });
    return best;
  }
  _kidWishTileHtml(key, item, rank) {
    const parsed = _parseWishlistDescription(item.description || "");
    const hearts = this._kidHearts(parsed);
    const extra = parsed.extra || {};
    const sourceName = /^gowish:/.test(String(extra.source || "")) ? "GoWish" : /^amazon:/.test(String(extra.source || "")) ? "Amazon" : "";
    const labels = [
      this._t("todo.kid.hearts_0", "Tap the hearts"),
      this._t("todo.kid.hearts_1", "Would be nice"),
      this._t("todo.kid.hearts_2", "Really want"),
      this._t("todo.kid.hearts_3", "Really, really want"),
    ];
    const heartsHtml = [1, 2, 3].map((n) => `<button type="button" class="kid-heart-btn${n <= hearts ? " on" : ""}" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}" data-n="${n}" aria-label="${this._escAttr(labels[n])}">${n <= hearts ? "&#10084;&#65039;" : "&#129293;"}</button>`).join("");
    const photo = parsed.image
      ? `<span class="kid-wish-ph" style="background-image:url('${String(parsed.image).replace(/["'()\\\s]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"))}')"></span>`
      : `<span class="kid-wish-ph is-empty">&#127873;</span>`;
    return `
      <div class="kid-wish${rank ? " top" : ""}" data-list-key="${this._escAttr(key)}" data-uid="${this._escAttr(item.uid)}">
        ${rank ? `<span class="kid-wish-rank">&#128150; ${this._esc(this._t("todo.kid.most_wanted", "Most wanted"))}</span>` : ""}
        ${sourceName ? `<span class="kid-wish-src">${this._esc(sourceName)}</span>` : ""}
        ${photo}
        <b class="kid-wish-t">${this._esc(item.summary || this._t("todo.item.untitled", "(untitled)"))}</b>
        ${parsed.note ? `<span class="kid-wish-n">${this._esc(parsed.note.split("\n")[0].slice(0, 80))}</span>` : ""}
        <span class="kid-wish-hearts">${heartsHtml}<span class="kid-wish-lbl">${this._esc(labels[hearts])}</span></span>
      </div>`;
  }
  _kidWishColumnHtml(descriptor) {
    const key = descriptor.key;
    const rec = this._wishlistConfig[key] || {};
    const ownerId = rec.ownerUserId || "";
    const listName = this._listName(descriptor);
    const profiles = (this._settingsCache && this._settingsCache.userProfiles) || {};
    const color = (profiles[ownerId] && profiles[ownerId].color) || this._listColor(key);
    const ownerName = (this._hass && this._hass.states && Object.values(this._hass.states).find((s) => s && s.entity_id && s.entity_id.startsWith("person.") && s.attributes && s.attributes.user_id === ownerId && s.attributes.friendly_name) || {}).attributes;
    const name = (ownerName && ownerName.friendly_name) || listName;
    const pic = this._kidOwnerPicture(ownerId);
    const initial = (String(name || "?").trim().charAt(0) || "?").toUpperCase();
    const active = this._activeItems(key);
    const byHearts = (list) => list
      .map((it, i) => ({ it, i, h: this._kidHearts(_parseWishlistDescription(it.description || "")) }))
      .sort((a, b) => b.h - a.h || a.i - b.i);
    const groups = this._linkedGroups(descriptor, active);
    const ordered = byHearts(groups ? groups.own : active);
    const topUid = ordered.length && ordered[0].h === 3 ? ordered[0].it.uid : null;
    const linkedHtml = groups
      ? groups.lists.map((g) => this._linkedSectionHtml(key, g, `<div class="kid-wish-grid">${byHearts(g.items).map((o) => this._kidWishTileHtml(key, o.it, false)).join("")}</div>`)).join("")
      : "";
    const bday = this._kidBirthday(name);
    const bdayHtml = bday === null ? ""
      : `<span class="kid-bday">&#127874; ${this._esc(bday === 0 ? this._t("todo.kid.birthday_today", "Happy birthday!") : bday === 1 ? this._t("todo.kid.birthday_tomorrow", "Birthday tomorrow!") : this._t("todo.kid.birthday_in", "Birthday in %n% days!", { n: String(bday) }))}</span>`;
    return `
      <div class="kid-wishes" data-list-key="${this._escAttr(key)}" style="--kid-c:${this._escAttr(color)}">
        <div class="kid-wish-top">
          <span class="kid-wish-av${pic ? " has-pic" : ""}" style="background-color:${this._escAttr(color)};${pic ? `background-image:url('${String(pic).replace(/["'()\\\s]/g, (c) => "%" + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0"))}')` : ""}">${pic ? "" : this._esc(initial)}</span>
          <h3 class="todo-column-title" data-list-key="${this._escAttr(key)}">${this._esc(listName)}</h3>
          ${bdayHtml}
          ${this._fullScreenBtnHtml(key)}
        </div>
        <div class="kid-wish-scroll">
          <div class="kid-wish-grid">
            ${ordered.map((o) => this._kidWishTileHtml(key, o.it, o.it.uid === topUid)).join("")}
            <button type="button" class="kid-wish-add" data-list-key="${this._escAttr(key)}"><span class="kid-wish-plus">+</span>${this._esc(this._t("todo.kid.add_wish", "Add a wish"))}</button>
          </div>
          ${linkedHtml}
        </div>
      </div>`;
  }
  async _kidSetHearts(key, uid, n) {
    const item = this._itemsFor(key).find((it) => it.uid === uid);
    if (!item) return;
    const parsed = _parseWishlistDescription(item.description || "");
    const cur = this._kidHearts(parsed);
    const next = cur === n ? n - 1 : n;
    const extra = Object.assign({}, parsed.extra || {});
    if (next > 0) extra.hearts = next;
    else delete extra.hearts;
    const description = _buildWishlistDescription(parsed.note, {
      link: parsed.link, image: parsed.image, claimedBy: parsed.claimedBy, claimedByName: parsed.claimedByName,
      rewardItemId: parsed.rewardItemId, rewardCostStars: parsed.rewardCostStars, extra,
    });
    item.description = description;
    this._render();
    if (!this._todoEntitySupportsDescription(key)) return;
    try {
      await this._hass.callService("todo", "update_item", { item: uid, description }, { entity_id: key });
    } catch (e) {
      // the next poll puts the hearts back the way they really are
    }
  }
  _kidAddWish(key) {
    this._openCreateModal();
    const sel = this._root.querySelector(".create-modal .f-list");
    if (sel && Array.from(sel.options).some((o) => o.value === key)) {
      sel.value = key;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  _onKidWishClick(e) {
    const heart = e.target.closest(".kid-heart-btn");
    if (heart) {
      this._kidSetHearts(heart.dataset.listKey, heart.dataset.uid, Number(heart.dataset.n) || 0);
      return true;
    }
    const add = e.target.closest(".kid-wish-add");
    if (add) {
      this._kidAddWish(add.dataset.listKey);
      return true;
    }
    return !!e.target.closest(".kid-wishes");
  }
  _render() {
    if (!this._root) return;
    const board = this._root.querySelector(".board");
    board.innerHTML = this._boardHtml();
    // the full-screen list (closed by its ✕, a tap outside, or Back - any of which drops the "open" class)
    const fullOverlay = this._root.querySelector(".list-full-modal");
    if (fullOverlay) {
      if (this._fullKey && !fullOverlay.classList.contains("open")) this._fullKey = null;
      const d = this._fullKey ? this._listDescriptors().find((x) => x.key === this._fullKey) : null;
      if (!d) { this._fullKey = null; fullOverlay.classList.remove("open"); }
      fullOverlay.querySelector(".list-full-board").innerHTML = d ? this._columnHtml(d) : "";
      this.toggleAttribute("list-full", !!d);
    }
    // toggled on the persistent `.board` node itself (unlike everything _boardHtml returns
    board.classList.toggle("fit-to-screen", this._fitToScreen());
    // Mirrors onto a host attribute too (same [fab-position="card"]-style pattern _registerFabCoordinator already uses) so the CSS that needs to
    if (this._fitToScreen()) this.setAttribute("fit-screen", "");
    else this.removeAttribute("fit-screen");
    this._syncTodoCardHeight();
  }

  // -- Build / events ----------------------------------------------------------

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
            <button data-fh-t="text.login" data-fh-title="text.log_in_as_a_specific_household_member" class="kiosk-login-btn" title="${__fhT("text.log_in_as_a_specific_household_member", "Log in as a specific household member on this kiosk display", null, "h")}" hidden>${__fhT("text.login", "🔒 Login", null, "h")}</button>
          </div>
        </div>
        <div class="board todo-board"></div>
      </ha-card>
      <div class="modal-overlay list-full-modal"><div class="list-full-box"><button type="button" class="list-full-close" title="Close" data-i18n-title="common.close">&#10005;</button><div class="board todo-board list-full-board"></div></div></div>
      <div class="modal-overlay create-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay putaway-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay item-detail-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay tie-reward-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay woolies-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay saved-modal"><div class="modal-box"></div></div>
      <div class="modal-overlay kiosk-login-overlay">
        <div class="modal-box kiosk-login-box">
          <button type="button" class="detail-close-btn kiosk-login-close" data-i18n-title="common.close" title="Close">&#10005;</button>
          <h2>&#128274; <span data-i18n="todo.kiosk_login.heading">Kiosk login</span></h2>
          <div class="kiosk-login-user-picker"></div>
          <input type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" class="kiosk-login-pin-input" placeholder="PIN" />
          <div class="kiosk-login-error"></div>
          <div class="modal-actions">
            <button class="cancel-btn kiosk-login-cancel" data-i18n="common.cancel">Cancel</button>
            <button class="save-btn kiosk-login-submit" data-i18n="todo.kiosk_login.submit">Log in</button>
          </div>
        </div>
      </div>
      <button class="add-todo-fab" data-i18n-title="todo.fab.add_item_title" title="Add an item" aria-haspopup="true">&#65291;</button>
    `;
    this._root = root;
    root.querySelector(".title").textContent = this._config.title;
    root.querySelector(".add-todo-fab").addEventListener("click", () => this._openCreateModal());
    root.querySelectorAll(".modal-overlay").forEach((overlay) => {
      overlay.addEventListener("click", (e) => {
        if (e.target === overlay) overlay.classList.remove("open");
      });
    });
    // kiosk PIN login - see _onKioskLoginBtnClick's own docstring for the full picture.
    root.querySelector(".kiosk-login-btn").addEventListener("click", () => this._onKioskLoginBtnClick());
    root.querySelector(".kiosk-login-close").addEventListener("click", () => this._closeKioskLoginModal());
    root.querySelector(".kiosk-login-cancel").addEventListener("click", () => this._closeKioskLoginModal());
    root.querySelector(".kiosk-login-submit").addEventListener("click", () => this._submitKioskLogin());
    root.querySelector(".kiosk-login-pin-input").addEventListener("keydown", (e) => {
      if (e.key === "Enter") this._submitKioskLogin();
    });
    root.querySelector(".list-full-close").addEventListener("click", () => this._closeFullList());
    // the board and the full-screen copy of one list work the same
    root.querySelectorAll(".board").forEach((board) => {
      board.addEventListener("click", (e) => {
        if (this._onListChromeClick(e)) return;
        if (this._kidViewActive() && this._onKidWishClick(e)) return;
        this._onBoardClick(e);
      });
      board.addEventListener("change", (e) => this._onBoardChange(e));
      board.addEventListener("dragstart", (e) => this._onDragStart(e));
      board.addEventListener("dragend", (e) => this._onDragEnd(e));
      board.addEventListener("dragover", (e) => this._onDragOver(e));
      board.addEventListener("dragleave", (e) => this._onDragLeave(e));
      board.addEventListener("drop", (e) => this._onDrop(e));
      if (!board.classList.contains("list-full-board")) board.addEventListener("pointerdown", (e) => this._onRowResizePointerDown(e));
    });
  }
  // a linked list's section header, the full-screen button, and a double-tap on a list's name
  _onListChromeClick(e) {
    const head = e.target.closest(".linked-list-header");
    if (head) {
      const k = `${head.dataset.listKey}|${head.dataset.link}`;
      this._linkedOpen[k] = !this._linkedOpen[k];
      this._render();
      return true;
    }
    const full = e.target.closest(".list-full-btn");
    if (full) {
      this._openFullList(full.dataset.listKey);
      return true;
    }
    const title = e.target.closest(".todo-column-title");
    if (title && !e.target.closest(".list-full-board")) {
      const key = title.dataset.listKey;
      const now = Date.now();
      // our own double-tap: a touch screen's dblclick isn't dependable
      if (this._lastTitleTap && this._lastTitleTap.key === key && now - this._lastTitleTap.at < 400) {
        this._lastTitleTap = null;
        this._openFullList(key);
      } else this._lastTitleTap = { key, at: now };
      return true;
    }
    return false;
  }
  _openFullList(key) {
    if (!key) return;
    this._fullKey = key;
    const overlay = this._root.querySelector(".list-full-modal");
    overlay.classList.add("open");
    this._render();
  }
  _closeFullList() {
    this._fullKey = null;
    this._root.querySelector(".list-full-modal").classList.remove("open");
    this._render();
  }
  _onBoardClick(e) {
    const completedHeader = e.target.closest(".completed-header");
    if (completedHeader) {
      const key = completedHeader.dataset.listKey;
      this._completedOpen[key] = !this._completedOpen[key];
      this._render();
      return;
    }
    const putawayBtn = e.target.closest(".todo-putaway-btn");
    if (putawayBtn) {
      this._openPutAwayModal(putawayBtn.dataset.listKey, putawayBtn.dataset.uid);
      return;
    }
    const moreBtn = e.target.closest(".sl-more");
    if (moreBtn) {
      e.stopPropagation();
      this._slMenuKey = this._slMenuKey === moreBtn.dataset.listKey ? null : moreBtn.dataset.listKey;
      this._render();
      return;
    }
    const slBtn = e.target.closest(".sl-tool");
    if (slBtn) {
      e.stopPropagation();
      this._slMenuKey = null;
      this._render();
      this._slToolClick(slBtn);
      return;
    }
    // a tap anywhere else closes the ⋯ menu
    if (this._slMenuKey && !e.target.closest(".sl-menu")) { this._slMenuKey = null; this._render(); }
    const qtyBtn = e.target.closest(".todo-qty-btn");
    if (qtyBtn) {
      e.stopPropagation();
      const it = this._itemsFor(qtyBtn.dataset.listKey).find((x) => x.uid === qtyBtn.dataset.uid);
      if (it) this._setQty(qtyBtn.dataset.listKey, qtyBtn.dataset.uid, this._qtyOf(qtyBtn.dataset.listKey, it).qty + Number(qtyBtn.dataset.d));
      return;
    }
    const pxBtn = e.target.closest(".woolies-px");
    if (pxBtn) {
      e.stopPropagation();
      if (!pxBtn.classList.contains("lock")) this._wooliesOpenPicker(pxBtn.dataset.listKey, pxBtn.dataset.uid);
      return;
    }
    const deleteBtn = e.target.closest(".todo-delete-btn");
    if (deleteBtn) {
      this._deleteItem(deleteBtn.dataset.listKey, deleteBtn.dataset.uid);
      return;
    }
    // Wish Lists: the Claim/Claimed button and the "View" link both live inside .todo-item-text
    const claimBtn = e.target.closest(".wishlist-claim-btn");
    if (claimBtn) {
      if (!claimBtn.disabled) this._toggleWishlistClaim(claimBtn.dataset.listKey, claimBtn.dataset.uid);
      return;
    }
    // "tie a wish list item to a reward" - see
    // _openTieRewardModal/_claimWishlistReward's own comments.
    const tieRewardBtn = e.target.closest(".wishlist-tie-reward-btn");
    if (tieRewardBtn) {
      this._openTieRewardModal(tieRewardBtn.dataset.listKey, tieRewardBtn.dataset.uid);
      return;
    }
    const claimRewardBtn = e.target.closest(".wishlist-claim-reward-btn");
    if (claimRewardBtn) {
      if (!claimRewardBtn.disabled) this._claimWishlistReward(claimRewardBtn.dataset.listKey, claimRewardBtn.dataset.uid);
      return;
    }
    if (e.target.closest(".wishlist-item-link")) return;
    // Trello-style item detail - only the text/summary part of a row opens it, never the checkbox/delete/put-away buttons or a drag gesture
    const itemText = e.target.closest(".todo-item-text");
    if (itemText) {
      const itemEl = itemText.closest(".todo-item");
      if (itemEl) this._openItemDetailModal(itemEl.dataset.listKey, itemEl.dataset.uid);
    }
  }
  _onBoardChange(e) {
    const check = e.target.closest(".todo-check");
    if (check) {
      this._toggleItem(check.dataset.listKey, check.dataset.uid, check.checked);
    }
  }

  // - Drag and drop ----------------------------------------------------------- Native HTML5 drag/drop (no library)

  _onDragStart(e) {
    const el = e.target.closest(".todo-item");
    if (!el || el.classList.contains("completed")) return;
    const key = el.dataset.listKey;
    const uid = el.dataset.uid;
    const item = this._itemsFor(key).find((it) => it.uid === uid);
    if (!item) return;
    this._dragState = { sourceKey: key, item };
    el.classList.add("dragging");
    try {
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", uid);
    } catch (err) {
      // Some test/headless DOM environments don't implement dataTransfer
      // fully - the drag still works off this._dragState alone.
    }
  }
  _onDragEnd(e) {
    const el = e.target.closest(".todo-item");
    if (el) el.classList.remove("dragging");
    this._root.querySelectorAll(".todo-column-items.drag-over").forEach((c) => c.classList.remove("drag-over"));
    this._dragState = null;
  }
  _closestItemBelow(container, clientY) {
    const items = Array.from(container.querySelectorAll(".todo-item:not(.dragging)"));
    let closest = null;
    let closestOffset = -Infinity;
    for (const item of items) {
      const box = item.getBoundingClientRect();
      const offset = clientY - box.top - box.height / 2;
      if (offset < 0 && offset > closestOffset) {
        closestOffset = offset;
        closest = item;
      }
    }
    return closest;
  }
  _onDragOver(e) {
    if (!this._dragState) return;
    const container = e.target.closest(".todo-column-items");
    if (!container) return;
    e.preventDefault();
    try {
      e.dataTransfer.dropEffect = "move";
    } catch (err) {
    }
    this._root.querySelectorAll(".todo-column-items.drag-over").forEach((c) => {
      if (c !== container) c.classList.remove("drag-over");
    });
    container.classList.add("drag-over");
  }
  _onDragLeave(e) {
    const container = e.target.closest(".todo-column-items");
    if (container && e.target === container) container.classList.remove("drag-over");
  }
  _onDrop(e) {
    const container = e.target.closest(".todo-column-items");
    const state = this._dragState;
    if (!container || !state) return;
    e.preventDefault();
    container.classList.remove("drag-over");
    const destKey = container.dataset.listKey;
    const below = this._closestItemBelow(container, e.clientY);
    if (destKey === state.sourceKey) {
      // Same-list reorder: previous_uid is whichever item now sits right above the drop point (null/undefined at the very top).
      const previousUid = below ? this._prevSiblingUid(below) : this._lastItemUid(container);
      if (previousUid !== state.item.uid) this._reorderItem(destKey, state.item.uid, previousUid);
    } else {
      this._moveItemAcrossLists(state.sourceKey, state.item, destKey);
    }
    this._dragState = null;
  }
  _prevSiblingUid(itemEl) {
    const prev = itemEl.previousElementSibling;
    return prev && prev.classList.contains("todo-item") ? prev.dataset.uid : undefined;
  }
  _lastItemUid(container) {
    const items = Array.from(container.querySelectorAll(".todo-item:not(.dragging)"));
    const last = items[items.length - 1];
    return last ? last.dataset.uid : undefined;
  }

  // - Row resizing ----------------------------------------------- "add a way to todo card to fit to screen and also be able to resize rows." A
  _onRowResizePointerDown(e) {
    const handle = e.target.closest(".todo-board-row-resize");
    if (!handle) return;
    e.preventDefault();
    const board = this._root.querySelector(".board");
    const rows = Array.from(board.querySelectorAll(".todo-board-row"));
    const i = parseInt(handle.dataset.rowIndex, 10);
    const rowAbove = rows[i];
    const rowBelow = rows[i + 1];
    if (!rowAbove || !rowBelow) return;
    const weights = this._rowHeightWeights(rows.length).slice();
    const startHeightAbove = rowAbove.getBoundingClientRect().height;
    const startHeightBelow = rowBelow.getBoundingClientRect().height;
    const pairHeight = startHeightAbove + startHeightBelow;
    const pairWeight = (weights[i] || 1) + (weights[i + 1] || 1);
    // Below this, a row reads as broken (its own header barely fits, let alone anything under it)
    const MIN_ROW_PX = 64;
    this._rowResizeDrag = {
      handle, weights, i, startY: e.clientY, startHeightAbove, pairHeight, pairWeight,
      minHeight: Math.min(MIN_ROW_PX, pairHeight / 2),
    };
    handle.classList.add("dragging");
    handle.setPointerCapture(e.pointerId);
    if (!this._boundRowResizeMove) this._boundRowResizeMove = this._onRowResizePointerMove.bind(this);
    if (!this._boundRowResizeUp) this._boundRowResizeUp = this._onRowResizePointerUp.bind(this);
    window.addEventListener("pointermove", this._boundRowResizeMove);
    window.addEventListener("pointerup", this._boundRowResizeUp);
    window.addEventListener("pointercancel", this._boundRowResizeUp);
  }
  _onRowResizePointerMove(e) {
    const drag = this._rowResizeDrag;
    if (!drag) return;
    const deltaY = e.clientY - drag.startY;
    const rawHeightAbove = drag.startHeightAbove + deltaY;
    const clampedHeightAbove = Math.max(drag.minHeight, Math.min(drag.pairHeight - drag.minHeight, rawHeightAbove));
    const ratioAbove = drag.pairHeight > 0 ? clampedHeightAbove / drag.pairHeight : 0.5;
    const weightAbove = drag.pairWeight * ratioAbove;
    const weightBelow = drag.pairWeight - weightAbove;
    drag.liveWeights = drag.weights.slice();
    drag.liveWeights[drag.i] = weightAbove;
    drag.liveWeights[drag.i + 1] = weightBelow;
    const board = this._root.querySelector(".board");
    const rows = board.querySelectorAll(".todo-board-row");
    if (rows[drag.i]) rows[drag.i].style.flex = `${weightAbove} 1 0`;
    if (rows[drag.i + 1]) rows[drag.i + 1].style.flex = `${weightBelow} 1 0`;
  }
  _onRowResizePointerUp() {
    const drag = this._rowResizeDrag;
    if (!drag) return;
    const finalWeights = (drag.liveWeights || drag.weights).map((w) => Math.max(0.1, Math.round(w * 100) / 100));
    this._endRowResizeDrag();
    this._backendRowHeights = finalWeights;
    this._persistRowHeights(finalWeights);
  }
  // Tears down whatever a resize drag left behind - the window-level pointermove/pointerup listeners (pointer capture alone isn't enough
  _endRowResizeDrag() {
    const drag = this._rowResizeDrag;
    if (drag && drag.handle) drag.handle.classList.remove("dragging");
    this._rowResizeDrag = null;
    if (this._boundRowResizeMove) window.removeEventListener("pointermove", this._boundRowResizeMove);
    if (this._boundRowResizeUp) {
      window.removeEventListener("pointerup", this._boundRowResizeUp);
      window.removeEventListener("pointercancel", this._boundRowResizeUp);
    }
  }
  // The concrete Grocy list-id selection to send on a save that isn't driven by the List(s) tab's own checkboxes
  _currentGrocyListIdsForSave() {
    if (Array.isArray(this._backendGrocyListIds)) return this._backendGrocyListIds;
    const resolved = this._grocySelectedListIds();
    if (Array.isArray(resolved)) return resolved;
    return (this._grocyLists || []).map((l) => l.id);
  }
  // Persists the row-height weights a resize drag just settled on
  async _persistRowHeights(weights) {
    if (!this._hass) return;
    try {
      await this._hass.connection.sendMessagePromise({
        type: "family_hub/set_todo_card_config",
        entities: this._selectedTodoEntities(),
        grocy_list_ids: this._currentGrocyListIdsForSave(),
        rows: this._boardRows(),
        fit_to_screen: this._fitToScreen(),
        row_heights: weights,
        card_id: this._config.cardId,
      });
    } catch (e) {
    }
  }

  // - Add / List(s) modal --------------------------------------------------- a two-tab modal opened by the FAB - "Add Item"

  _openCreateModal() {
    const overlay = this._root.querySelector(".create-modal");
    const box = overlay.querySelector(".modal-box");
    box.innerHTML = `
      <div class="modal-tabs">
        <button type="button" class="modal-tab-btn active" data-tab="add">${this._t("todo.create_modal.add_item_tab", "Add Item")}</button>
        <button type="button" class="modal-tab-btn" data-tab="lists">${this._t("todo.create_modal.lists_tab", "List(s)")}</button>
      </div>
      <div class="modal-tab-panel" data-tab-panel="add"></div>
      <div class="modal-tab-panel" data-tab-panel="lists" hidden></div>
    `;
    const switchTab = (name) => {
      box.querySelectorAll(".modal-tab-btn").forEach((b) => b.classList.toggle("active", b.dataset.tab === name));
      box.querySelectorAll(".modal-tab-panel").forEach((p) => { p.hidden = p.dataset.tabPanel !== name; });
    };
    box.querySelectorAll(".modal-tab-btn").forEach((btn) => btn.addEventListener("click", () => switchTab(btn.dataset.tab)));
    overlay.classList.add("open");
    this._renderAddItemTab(box.querySelector('[data-tab-panel="add"]'), overlay, switchTab);
    this._renderListsTab(box.querySelector('[data-tab-panel="lists"]'), overlay);
    // Refresh the Grocy list-of-lists on every open so a list created/ renamed/deleted in Grocy itself since the card last polled shows up
    this._fetchGrocyLists().then(() => this._renderListsTab(box.querySelector('[data-tab-panel="lists"]'), overlay));
  }
  _renderAddItemTab(panel, overlay, switchTab) {
    const descriptors = this._listDescriptors();
    if (!descriptors.length) {
      panel.innerHTML = `<div class="empty-state">${this._t("todo.create_modal.no_lists", "No lists configured yet - switch to the List(s) tab to pick one or more to-do or Grocy lists first.")}</div><div class="modal-actions"><button type="button" class="goto-lists-btn">${this._t("todo.create_modal.lists_tab", "List(s)")}</button></div>`;
      panel.querySelector(".goto-lists-btn").addEventListener("click", () => switchTab("lists"));
      return;
    }
    const listOptions = descriptors
      .map((d) => `<option value="${this._escAttr(d.key)}" data-kind="${d.kind}">${this._esc(this._listName(d))}${d.kind === "grocy" ? ` (${this._t("todo.column.grocy_tag", "Grocy")})` : ""}</option>`)
      .join("");
    panel.innerHTML = `
      <label>${this._t("todo.add_item.list_label", "List")}<select class="f-list">${listOptions}</select></label>
      <label>${this._t("todo.add_item.summary_label", "What do you need to do/get?")}<input data-fh-placeholder="text.e_g_milk" type="text" class="f-summary" placeholder="${__fhT("text.e_g_milk", "e.g. Milk", null, "h")}" autofocus></label>
      <label class="f-desc-label">${this._t("todo.add_item.description_label", "Description (optional)")}<textarea class="f-desc" rows="2" placeholder="${this._escAttr(this._t("todo.add_item.description_placeholder", "e.g. 2 x 500 g"))}"></textarea></label>
      <label class="f-wishlist-link-label">${this._t("todo.add_item.link_label", "Link (optional)")}<input type="url" class="f-wishlist-link" placeholder="https://…"></label>
      <label class="f-wishlist-image-label">${this._t("todo.add_item.image_label", "Image URL (optional)")}<input type="url" class="f-wishlist-image" placeholder="https://…"></label>
      <div class="f-wishlist-image-controls-wrap wishlist-image-controls">
        <label class="wishlist-upload-btn">${this._t("todo.add_item.upload_photo", "Upload photo…")}<input type="file" accept="image/*" class="f-wishlist-image-file" hidden></label>
        <img class="wishlist-image-preview" alt="" hidden>
        <span class="wishlist-image-upload-status"></span>
      </div>
      <label class="f-due-label">${this._t("todo.add_item.due_label", "Due date (optional)")}<input type="date" class="f-due"></label>
      <div class="modal-actions">
        <button class="cancel-btn">${this._t("common.cancel", "Cancel")}</button>
        <button class="save-btn">${this._t("common.add", "Add")}</button>
      </div>
      <div class="form-error"></div>
    `;
    const listSelect = panel.querySelector(".f-list");
    if (this._dragState && this._dragState.sourceKey) listSelect.value = this._dragState.sourceKey;
    else if (this._fullKey) listSelect.value = this._fullKey;
    const dueLabel = panel.querySelector(".f-due-label");
    const descLabel = panel.querySelector(".f-desc-label");
    const wishlistLinkLabel = panel.querySelector(".f-wishlist-link-label");
    const wishlistImageLabel = panel.querySelector(".f-wishlist-image-label");
    const wishlistImageControlsWrap = panel.querySelector(".f-wishlist-image-controls-wrap");
    // Grocy shopping list rows have no due date - hide the field entirely once a Grocy list is selected
    const syncFieldVisibility = () => {
      const selected = listSelect.options[listSelect.selectedIndex];
      const key = selected && selected.value;
      const isGrocy = !!(selected && selected.dataset.kind === "grocy");
      dueLabel.hidden = isGrocy || !(key && this._todoEntitySupportsDueDate(key));
      // GitHub #49: only lists whose integration takes a description on an item (SET_DESCRIPTION_ON_ITEM)
      descLabel.hidden = isGrocy || !(key && this._todoEntitySupportsDescription(key));
      const showWishlistFields = !isGrocy && key && this._isWishlistList(key) && this._todoEntitySupportsDescription(key);
      wishlistLinkLabel.hidden = !showWishlistFields;
      wishlistImageLabel.hidden = !showWishlistFields;
      wishlistImageControlsWrap.hidden = !showWishlistFields;
    };
    syncFieldVisibility();
    listSelect.addEventListener("change", syncFieldVisibility);
    // Upload a photo - see _wireWishlistImageUpload's own comment for why this writes straight into the same Image URL text input rather than a
    this._wireWishlistImageUpload(
      panel.querySelector(".f-wishlist-image-file"),
      panel.querySelector(".f-wishlist-image"),
      panel.querySelector(".wishlist-image-preview"),
      panel.querySelector(".wishlist-image-upload-status")
    );
    const summaryInput = panel.querySelector(".f-summary");
    setTimeout(() => summaryInput.focus(), 0);
    const submit = () => {
      const errEl = panel.querySelector(".form-error");
      const listKey = listSelect.value;
      const summary = summaryInput.value;
      const due = panel.querySelector(".f-due").value;
      if (!summary || !summary.trim()) {
        errEl.textContent = this._t("todo.add_item.name_required", "Give the item a name.");
        return;
      }
      const wishlistExtra = wishlistLinkLabel.hidden ? undefined : {
        link: panel.querySelector(".f-wishlist-link").value.trim(),
        image: panel.querySelector(".f-wishlist-image").value.trim(),
      };
      const note = descLabel.hidden ? "" : panel.querySelector(".f-desc").value.trim();
      this._addItem(listKey, summary, due || null, wishlistExtra, note);
      overlay.classList.remove("open");
    };
    panel.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    panel.querySelector(".save-btn").addEventListener("click", submit);
    summaryInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") submit();
    });
  }
  // List selection - the household ticks which todo.* entities and which specific Grocy shopping lists to show
  _renderListsTab(panel, overlay) {
    // 2026.11.3.19: search, then groups by type (Shopping, Wish lists, Event lists, Other, Grocy, All lists). Every
    // list can be marked as a type here - a list another integration made (Bring!, OurGroceries...) included.
    const todoIds = Object.keys((this._hass && this._hass.states) || {}).filter((id) => id.startsWith("todo."));
    const grocySelected = this._grocySelectedListIds();
    this._ltDraft = {
      checked: new Set(this._selectedTodoEntities()),
      grocy: new Set((this._grocyLists || []).filter((l) => grocySelected === null || grocySelected.includes(l.id)).map((l) => l.id)),
      types: {},
      q: "",
      open: null,
    };
    todoIds.forEach((id) => { this._ltDraft.types[id] = this._listTypeOf(id, this._todoEntityLabel(id)); });
    this._ltTodoIds = todoIds.sort((x, y) => this._todoEntityLabel(x).localeCompare(this._todoEntityLabel(y)));
    const currentRows = this._boardRows();
    const layoutBtnsHtml = Array.from({ length: TODO_CARD_MAX_BOARD_ROWS }, (_, i) => i + 1)
      .map(
        (n) =>
          `<button type="button" class="layout-btn${n === currentRows ? " active" : ""}" data-rows="${n}">${n === 1 ? this._t("todo.layout_hint.row_count_one", "1 row") : this._t("todo.layout_hint.row_count_other", "%n% rows", { n })}</button>`
      )
      .join("");

    panel.innerHTML = `
      <div class="settings-section lt-section">
        <input type="search" class="lt-search" placeholder="${this._escAttr(this._t("todo.lists_tab.search_ph", "Search all lists"))}">
        <div class="lt-area"></div>
      </div>
      <div class="settings-section layout-section">
        <div class="settings-section-title">${this._t("todo.lists_tab.layout_heading", "Layout")}</div>
        <div class="layout-row">${layoutBtnsHtml}</div>
        <div class="layout-hint"></div>
        <label class="settings-check-row fit-screen-row">
          <input type="checkbox" class="settings-fit-screen-check" ${this._fitToScreen() ? "checked" : ""}>
          <span>${this._fitScreenHintText(currentRows)}</span>
        </label>
      </div>
      <div class="modal-actions">
        <button class="cancel-btn lists-cancel-btn">${this._t("common.cancel", "Cancel")}</button>
        <button class="save-btn lists-save-btn">${this._t("common.save", "Save")}</button>
      </div>
      <div class="form-error"></div>
    `;
    // the layout picker is a small row of preset buttons rather than a number stepper.
    this._listsTabRowsDraft = this._boardRows();
    // same draft-until-Save pattern as the row count above - the hint text mentioning row-dragging only makes sense once BOTH this and the row
    this._listsTabFitScreenDraft = this._fitToScreen();
    const syncFitScreenHint = () => {
      const hint = panel.querySelector(".fit-screen-row span");
      const rows = this._listsTabRowsDraft || 1;
      hint.textContent = this._fitScreenHintText(rows);
    };
    const syncLayoutUi = () => {
      panel.querySelectorAll(".layout-btn").forEach((btn) => {
        btn.classList.toggle("active", parseInt(btn.dataset.rows, 10) === this._listsTabRowsDraft);
      });
      panel.querySelector(".layout-hint").textContent = this._layoutHintText(this._listsTabRowsDraft);
      syncFitScreenHint();
    };
    panel.querySelectorAll(".layout-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        this._listsTabRowsDraft = parseInt(btn.dataset.rows, 10) || 1;
        syncLayoutUi();
      });
    });
    panel.querySelector(".settings-fit-screen-check").addEventListener("change", (e) => {
      this._listsTabFitScreenDraft = !!e.target.checked;
    });
    syncLayoutUi();
    panel.querySelector(".lists-cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    panel.querySelector(".lists-save-btn").addEventListener("click", () => this._saveListsTab(panel, overlay));
    const search = panel.querySelector(".lt-search");
    search.addEventListener("input", () => { this._ltDraft.q = search.value; this._ltRenderArea(panel); });
    const area = panel.querySelector(".lt-area");
    area.addEventListener("change", (e) => {
      const el = e.target;
      if (el.classList.contains("settings-todo-check")) {
        if (el.checked) this._ltDraft.checked.add(el.value); else this._ltDraft.checked.delete(el.value);
      } else if (el.classList.contains("settings-grocy-check")) {
        const id = parseInt(el.value, 10);
        if (el.checked) this._ltDraft.grocy.add(id); else this._ltDraft.grocy.delete(id);
      } else if (el.classList.contains("lt-type")) {
        this._ltDraft.types[el.dataset.entity] = el.value;
      } else return;
      this._ltRenderArea(panel);
    });
    area.addEventListener("toggle", (e) => {
      const d = e.target;
      if (!d.dataset || !d.dataset.group) return;
      if (!this._ltDraft.open) this._ltDraft.open = new Set();
      if (d.open) this._ltDraft.open.add(d.dataset.group); else this._ltDraft.open.delete(d.dataset.group);
    }, true);
    this._ltRenderArea(panel);
  }
  _ltTypeLabel(t) {
    return t === "wish" ? this._t("todo.lists_tab.type_wish", "Wish list")
      : t === "shopping" ? this._t("todo.lists_tab.type_shopping", "Shopping")
      : t === "event" ? this._t("todo.lists_tab.type_event", "Event")
      : t === "grocy" ? "Grocy" : this._t("todo.lists_tab.type_other", "Other");
  }
  _ltTodoRow(id) {
    const d = this._ltDraft, t = d.types[id] || "other";
    const opts = ["other", "shopping", "wish", "event"].map((v) => `<option value="${v}" ${v === t ? "selected" : ""}>${this._esc(this._ltTypeLabel(v))}</option>`).join("");
    return `<div class="settings-check-row settings-todo-row lt-row">
        <label class="settings-check-row-main">
          <input type="checkbox" class="settings-todo-check" value="${this._escAttr(id)}" ${d.checked.has(id) ? "checked" : ""}>
          <span>${this._esc(this._todoEntityLabel(id))}<small class="lt-id">${this._esc(id)}</small></span>
        </label>
        <select class="lt-type" data-entity="${this._escAttr(id)}" title="${this._escAttr(this._t("todo.lists_tab.type_title", "What kind of list this is, on every screen"))}">${opts}</select>
      </div>`;
  }
  _ltGrocyRow(l) {
    return `<label class="settings-check-row lt-row">
        <input type="checkbox" class="settings-grocy-check" value="${l.id}" ${this._ltDraft.grocy.has(l.id) ? "checked" : ""}>
        <span>${this._esc(l.name)}</span><span class="lt-chip">Grocy</span>
      </label>`;
  }
  _ltRenderArea(panel) {
    const area = panel.querySelector(".lt-area");
    if (!area) return;
    const d = this._ltDraft;
    const q = d.q.trim().toLowerCase();
    const ids = this._ltTodoIds || [];
    const grocy = this._grocyLists || [];
    const match = (txt) => !q || String(txt).toLowerCase().includes(q);
    if (q) {
      const rows = ids.filter((id) => match(this._todoEntityLabel(id) + " " + id)).map((id) => this._ltTodoRow(id))
        .concat(grocy.filter((l) => match(l.name + " grocy")).map((l) => this._ltGrocyRow(l)));
      area.innerHTML = `<div class="settings-check-list">${rows.join("") || `<div class="empty-state">${this._esc(this._t("todo.lists_tab.search_none", "No lists match."))}</div>`}</div>`;
      return;
    }
    const groups = [
      ["shopping", this._t("todo.lists_tab.group_shopping", "Shopping lists"), ids.filter((id) => d.types[id] === "shopping")],
      ["wish", this._t("todo.lists_tab.group_wish", "Wish lists"), ids.filter((id) => d.types[id] === "wish")],
      ["event", this._t("todo.lists_tab.group_event", "Event lists"), ids.filter((id) => d.types[id] === "event")],
      ["other", this._t("todo.lists_tab.group_other", "Other lists"), ids.filter((id) => !["shopping", "wish", "event"].includes(d.types[id]))],
      ["grocy", this._t("todo.lists_tab.group_grocy", "Grocy lists"), null],
      ["all", this._t("todo.lists_tab.group_all", "All lists"), ids],
    ];
    // first time: open the groups that have a list on this card
    if (!d.open) {
      d.open = new Set(groups.filter(([g, , arr]) => g !== "all" && (g === "grocy" ? grocy.some((l) => d.grocy.has(l.id)) : arr.some((id) => d.checked.has(id)))).map(([g]) => g));
    }
    area.innerHTML = groups.map(([g, title, arr]) => {
      let body, total, on;
      if (g === "grocy") {
        total = grocy.length; on = grocy.filter((l) => d.grocy.has(l.id)).length;
        body = this._grocyConfigured === false
          ? `<div class="empty-state">${this._t("todo.lists_tab.grocy_not_set_up", "Grocy isn't set up in Family Hub yet - add it under Settings &rarr; Devices &amp; Services &rarr; Family Hub &rarr; Configure &rarr; Grocy to show its shopping lists here.")}</div>`
          : this._grocyConfigured === undefined ? `<div class="settings-loading">${this._t("todo.lists_tab.loading", "Loading…")}</div>`
          : grocy.map((l) => this._ltGrocyRow(l)).join("") || (this._grocyError
            ? `<div class="empty-state grocy-error">${this._esc(this._t("todo.lists_tab.grocy_error", "Family Hub couldn't reach Grocy ({error}). If Grocy uses HTTPS with its own certificate, turn off \"Check Grocy's security certificate\" under Settings → Devices & Services → Family Hub → Configure → Grocy.").replace("{error}", this._grocyError.slice(0, 160)))}</div>`
            : `<div class="empty-state">${this._t("todo.lists_tab.no_grocy_lists", "No Grocy shopping lists found yet.")}</div>`);
        if (g === "grocy" && this._grocyConfigured === false && !d.open.has("grocy")) return "";
      } else {
        total = arr.length; on = arr.filter((id) => d.checked.has(id)).length;
        body = arr.map((id) => this._ltTodoRow(id)).join("") || `<div class="empty-state lt-empty">${this._esc(this._t("todo.lists_tab.group_empty", "None yet. Pick a type for any list to put it here."))}</div>`;
        if (g === "all") body += grocy.map((l) => this._ltGrocyRow(l)).join("");
        if (g === "all") { total += grocy.length; on += grocy.filter((l) => d.grocy.has(l.id)).length; }
      }
      return `<details class="lt-group" data-group="${g}" ${d.open.has(g) ? "open" : ""}><summary><span class="lt-title">${this._esc(title)}</span><span class="lt-count">${this._esc(this._t("todo.lists_tab.on_card", "%n% of %m% on this card", { n: on, m: total }))}</span></summary><div class="settings-check-list">${body}</div></details>`;
    }).join("");
  }
  // Describes the chosen layout in terms of the lists actually selected right now ("6 lists across 2 rows - 3 per row")
  _fitScreenHintText(rows) {
    return rows > 1
      ? this._t(
          "todo.lists_tab.fit_screen_hint_resizable",
          "Fit to screen - the card fills the space below it instead of growing the page; each list scrolls on its own, and rows can be resized by dragging the handle between them."
        )
      : this._t(
          "todo.lists_tab.fit_screen_hint",
          "Fit to screen - the card fills the space below it instead of growing the page; each list scrolls on its own."
        );
  }
  _layoutHintText(rows) {
    const total = this._listDescriptors().length;
    if (rows <= 1) {
      if (!total) return this._t("todo.layout_hint.all_lists_one_row", "All lists side by side in one row.");
      const listWord = total === 1 ? this._t("todo.layout_hint.list_one", "list") : this._t("todo.layout_hint.list_other", "lists");
      return this._t("todo.layout_hint.one_row", "All %total% %list_word% side by side in one row.", { total, list_word: listWord });
    }
    if (!total) return this._t("todo.layout_hint.stacked_rows", "Lists split across %rows% stacked rows.", { rows });
    const perRow = Math.ceil(total / rows);
    const usedRows = Math.ceil(total / perRow);
    if (usedRows < rows) {
      const listWord = total === 1 ? this._t("todo.layout_hint.list_one", "list") : this._t("todo.layout_hint.list_other", "lists");
      const rowWord = usedRows === 1 ? this._t("todo.layout_hint.row_one", "row") : this._t("todo.layout_hint.row_other", "rows");
      return this._t("todo.layout_hint.underfilled", "%total% %list_word% only fill %used_rows% %row_word% - pick more lists to use all %rows%.", { total, list_word: listWord, used_rows: usedRows, row_word: rowWord, rows });
    }
    return this._t("todo.layout_hint.filled", "%total% lists across %rows% rows - up to %per_row% per row.", { total, rows, per_row: perRow });
  }
  _todoEntityLabel(entityId) {
    const st = this._hass && this._hass.states && this._hass.states[entityId];
    return (st && st.attributes && st.attributes.friendly_name) || entityId.replace(/^todo\./, "").replace(/_/g, " ");
  }
  // Persists straight to the backend (family_hub/ set_todo_card_config) rather than through setConfig + a config-changed event
  async _saveListsTab(panel, overlay) {
    const draft = this._ltDraft;
    const entities = draft ? (this._ltTodoIds || []).filter((id) => draft.checked.has(id)).concat(Array.from(draft.checked).filter((id) => !(this._ltTodoIds || []).includes(id)))
      : Array.from(panel.querySelectorAll(".settings-todo-check:checked")).map((el) => el.value);
    // Only meaningful when the Grocy section actually rendered checkboxes (Grocy configured and at least one list exists)
    const grocyCheckboxes = panel.querySelectorAll(".settings-grocy-check");
    const grocyListIds = draft && (this._grocyLists || []).length ? (this._grocyLists || []).map((l) => l.id).filter((id) => draft.grocy.has(id))
      : grocyCheckboxes.length
      ? Array.from(grocyCheckboxes)
          .filter((el) => el.checked)
          .map((el) => parseInt(el.value, 10))
      : this._grocySelectedListIds() || [];
    // board layout, saved through the very same store as the list selection (and in the same round trip)
    const rows = Math.max(1, Math.min(TODO_CARD_MAX_BOARD_ROWS, this._listsTabRowsDraft || 1));
    // Wish Lists - only the entities whose checkbox actually CHANGED get a family_hub/set_wishlist_flag call
    // 2026.11.3.19: the type picker - Wish list keeps its own flag, the rest are list types
    const wishlistChanges = [];
    const typeChanges = [];
    Object.keys((draft && draft.types) || {}).forEach((id) => {
      const want = draft.types[id];
      const was = this._listTypeOf(id, this._todoEntityLabel(id));
      if (want === was) return;
      if ((want === "wish") !== this._isWishlistList(id)) wishlistChanges.push({ entity_id: id, is_wishlist: want === "wish" });
      if (want !== "wish") typeChanges.push({ entity_id: id, list_type: want });
    });
    wishlistChanges.forEach(({ entity_id, is_wishlist }) => {
      if (is_wishlist) {
        this._wishlistConfig[entity_id] = { ownerUserId: this._myUserId() };
      } else {
        delete this._wishlistConfig[entity_id];
      }
    });
    this._listTypes = this._listTypes || {};
    this._shopTypes = this._shopTypes || {};
    typeChanges.forEach((c) => { this._listTypes[c.entity_id] = c.list_type; this._shopTypes[c.entity_id] = c.list_type === "shopping"; });
    const fitToScreen = !!this._listsTabFitScreenDraft;
    if (rows !== this._backendBoardRows) this._backendRowHeights = null;
    this._backendEntities = entities;
    this._backendGrocyListIds = grocyListIds;
    this._backendBoardRows = rows;
    this._backendFitToScreen = fitToScreen;
    overlay.classList.remove("open");
    this._render();
    try {
      await this._hass.connection.sendMessagePromise({
        type: "family_hub/set_todo_card_config",
        entities,
        grocy_list_ids: grocyListIds,
        rows,
        fit_to_screen: fitToScreen,
        card_id: this._config.cardId,
      });
    } catch (e) {
    }
    await Promise.all(
      wishlistChanges.map(({ entity_id, is_wishlist }) =>
        this._hass.connection.sendMessagePromise({ type: "family_hub/set_wishlist_flag", entity_id, is_wishlist }).catch(() => {})
      )
    );
    if (wishlistChanges.length) await this._fetchWishlistConfig();
    await Promise.all(typeChanges.map((c) => this._hass.connection.sendMessagePromise({ type: "family_hub/list_types/set", entity_id: c.entity_id, list_type: c.list_type }).catch(() => {})));
    if (typeChanges.length) await this._fetchListTypes();
    this._fetchAllLists();
  }

  // - Put Away modal --------------------------------------------- Grocy's own "scan it home" flow: add a shopping-list item into real Grocy

  async _openPutAwayModal(key, uid) {
    const descriptor = this._descriptorByKey(key);
    const item = this._itemsFor(key).find((it) => it.uid === uid);
    if (!descriptor || descriptor.kind !== "grocy" || !item) return;
    const overlay = this._root.querySelector(".putaway-modal");
    const box = overlay.querySelector(".modal-box");

    // Resolved product for this put-away - starts as the row's own product_id when Grocy already linked one
    let selectedProductId = item.productId;
    let selectedProductName = item.productId != null ? item.rawName : null;
    const wasLinked = item.productId != null;

    const renderShell = () => {
      box.innerHTML = `
        <h3>${this._t("todo.putaway.heading", "Put away")}</h3>
        <div class="putaway-item-name">${this._esc(item.rawName || item.summary || "")}</div>
        <div class="putaway-product-section"></div>
        <div class="putaway-fields" hidden>
          <label>${this._t("todo.putaway.location_label", "Location")}<select class="pa-location"><option value="">${this._t("todo.putaway.loading", "Loading…")}</option></select></label>
          <label>${this._t("todo.putaway.expires_label", "Expires")}<input type="date" class="pa-date"></label>
          <label>${this._t("todo.putaway.price_label", "Price")}<input data-fh-placeholder="text.optional" type="number" class="pa-price" min="0" step="0.01" placeholder="${__fhT("text.optional", "Optional", null, "h")}"></label>
        </div>
        <div class="modal-actions">
          <button class="cancel-btn">${this._t("common.cancel", "Cancel")}</button>
          <button class="save-btn putaway-confirm-btn">${this._t("todo.putaway.confirm_btn", "Put Away")}</button>
        </div>
        <div class="form-error"></div>
      `;
      box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
      box.querySelector(".putaway-confirm-btn").addEventListener("click", confirm);
    };

    const fieldsEl = () => box.querySelector(".putaway-fields");
    const productSectionEl = () => box.querySelector(".putaway-product-section");

    const showFields = async () => {
      fieldsEl().hidden = false;
      const locationSelect = box.querySelector(".pa-location");
      const dateInput = box.querySelector(".pa-date");
      if (item.defaultBestBeforeDays != null && item.defaultBestBeforeDays > 0 && !dateInput.value) {
        const d = new Date();
        d.setDate(d.getDate() + item.defaultBestBeforeDays);
        dateInput.value = d.toISOString().slice(0, 10);
      }
      const locations = await this._fetchGrocyLocationsCached();
      const defaultId = item.defaultLocationId != null && locations.some((loc) => loc.id === item.defaultLocationId) ? item.defaultLocationId : null;
      locationSelect.innerHTML = locations.length
        ? locations.map((loc) => `<option value="${loc.id}"${defaultId === loc.id ? " selected" : ""}>${this._esc(loc.name)}</option>`).join("")
        : `<option value="">${this._t("todo.putaway.no_locations", "No locations yet")}</option>`;
    };

    const renderProductSection = () => {
      const sectionEl = productSectionEl();
      if (selectedProductId != null) {
        sectionEl.innerHTML = `
          <div class="putaway-product-label">${this._t("todo.putaway.product_label", "Product:")} <strong>${this._esc(selectedProductName || "")}</strong>
            ${wasLinked ? "" : `<button type="button" class="putaway-change-btn">${this._t("todo.putaway.change_btn", "Change")}</button>`}
          </div>
        `;
        const changeBtn = sectionEl.querySelector(".putaway-change-btn");
        if (changeBtn) changeBtn.addEventListener("click", () => { selectedProductId = null; selectedProductName = null; fieldsEl().hidden = true; renderProductSection(); });
        showFields();
        return;
      }
      fieldsEl().hidden = true;
      sectionEl.innerHTML = `
        <div class="putaway-search-row">
          <input data-fh-placeholder="text.search_grocy_products" type="text" class="pa-search-text" value="${this._escAttr(item.rawName || "")}" placeholder="${__fhT("text.search_grocy_products", "Search Grocy products", null, "h")}">
          <button type="button" class="pa-search-btn">${this._t("todo.putaway.search_btn", "Search")}</button>
        </div>
        <div class="putaway-match-list"><div class="putaway-searching">${this._t("todo.putaway.searching", "Searching…")}</div></div>
      `;
      const searchInput = sectionEl.querySelector(".pa-search-text");
      const searchBtn = sectionEl.querySelector(".pa-search-btn");
      const runSearch = async () => {
        const matchListEl = sectionEl.querySelector(".putaway-match-list");
        matchListEl.innerHTML = `<div class="putaway-searching">${this._t("todo.putaway.searching", "Searching…")}</div>`;
        const text = searchInput.value.trim();
        if (!text) {
          matchListEl.innerHTML = `<div class="empty-state">${this._t("todo.putaway.type_to_search", "Type a product name to search.")}</div>`;
          return;
        }
        try {
          const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/match_grocy_product", text });
          if (result && result.configured === false) {
            matchListEl.innerHTML = `<div class="empty-state">${this._t("todo.putaway.grocy_not_connected", "Grocy isn't connected yet.")}</div>`;
            return;
          }
          const matches = (result && Array.isArray(result.matches)) ? result.matches : [];
          if (!matches.length) {
            matchListEl.innerHTML = `<div class="empty-state">${this._t("todo.putaway.no_matches", "No close matches found - try a different search.")}</div>`;
            return;
          }
          matchListEl.innerHTML = matches
            .map(
              (m) => `<button type="button" class="putaway-match-option" data-product-id="${m.product_id}" data-name="${this._escAttr(m.name)}">${this._esc(m.name)} <span class="putaway-match-score">${Math.round(m.score * 100)}%</span></button>`
            )
            .join("");
          matchListEl.querySelectorAll(".putaway-match-option").forEach((btn) => {
            btn.addEventListener("click", () => {
              selectedProductId = parseInt(btn.dataset.productId, 10);
              selectedProductName = btn.dataset.name;
              renderProductSection();
            });
          });
        } catch (e) {
          matchListEl.innerHTML = `<div class="empty-state">${this._t("todo.putaway.cant_reach_grocy", "Couldn't reach Grocy.")}</div>`;
        }
      };
      searchBtn.addEventListener("click", runSearch);
      searchInput.addEventListener("keydown", (e) => {
        if (e.key === "Enter") runSearch();
      });
      runSearch();
    };

    const confirm = async () => {
      const errEl = box.querySelector(".form-error");
      if (selectedProductId == null) {
        errEl.textContent = this._t("todo.putaway.pick_product_first", "Pick a product first.");
        return;
      }
      const locationSelect = box.querySelector(".pa-location");
      const locationId = parseInt(locationSelect.value, 10);
      if (!locationId) {
        errEl.textContent = this._t("todo.putaway.pick_location_first", "Pick a location before putting this away.");
        return;
      }
      const dateInput = box.querySelector(".pa-date");
      const priceInput = box.querySelector(".pa-price");
      const priceRaw = priceInput.value.trim();
      const price = priceRaw ? parseFloat(priceRaw) : undefined;
      errEl.textContent = "";
      const confirmBtn = box.querySelector(".putaway-confirm-btn");
      confirmBtn.disabled = true;
      try {
        const result = await this._hass.connection.sendMessagePromise({
          type: "family_hub/put_away_grocy_shopping_list_item",
          item_id: parseInt(item.uid, 10),
          product_id: selectedProductId,
          amount: item.amount || 1,
          location_id: locationId,
          best_before_date: dateInput.value || undefined,
          price: price != null && !Number.isNaN(price) ? price : undefined,
          list_id: descriptor.listId,
          // True whenever the product link came from a fuzzy match/search here rather than Grocy's own row-to-product link
          unlink_by_row_id: !wasLinked,
        });
        if (result && result.configured === false) {
          errEl.textContent = this._t("todo.putaway.grocy_not_connected", "Grocy isn't connected yet.");
          confirmBtn.disabled = false;
          return;
        }
        if (!result || !result.success) {
          errEl.textContent = this._t("todo.putaway.put_away_failed", "Couldn't put that away: %error%", { error: (result && result.error) || this._t("todo.putaway.unknown_error", "unknown error") });
          confirmBtn.disabled = false;
          return;
        }
        overlay.classList.remove("open");
        this._fetchAllLists();
      } catch (e) {
        errEl.textContent = this._t("todo.putaway.cant_reach_grocy", "Couldn't reach Grocy.");
        confirmBtn.disabled = false;
      }
    };

    renderShell();
    overlay.classList.add("open");
    renderProductSection();
  }
  // Cached for the card's session, same convention as family-week-calendar-card.js's own _fetchGrocyLocations
  async _fetchGrocyLocationsCached() {
    if (this._grocyLocationsCache) return this._grocyLocationsCache;
    if (!this._hass) return [];
    try {
      const result = await this._hass.connection.sendMessagePromise({ type: "family_hub/get_grocy_locations" });
      const locations = Array.isArray(result.locations) ? result.locations : [];
      this._grocyLocationsCache = locations;
      return locations;
    } catch (e) {
      return [];
    }
  }

  // - Item detail modal ------------------------------------------ "Todo lists natively have descriptions and due dates when you click an item

  _openItemDetailModal(key, uid) {
    const descriptor = this._descriptorByKey(key);
    const item = this._itemsFor(key).find((it) => it.uid === uid);
    if (!descriptor || !item) return;
    const overlay = this._root.querySelector(".item-detail-modal");
    const box = overlay.querySelector(".modal-box");
    const isGrocy = descriptor.kind === "grocy";
    const completed = item.status === "completed";
    const originalTitle = isGrocy ? (item.rawName || "") : (item.summary || "");
    // A Grocy row already linked to a product shows its title read-only - that name always comes from the linked product record in Grocy itself
    const titleEditable = !isGrocy || item.productId == null;
    // A todo.* item's description/due-date fields are only shown when the list's own entity actually supports them
    const supportsDescription = isGrocy || this._todoEntitySupportsDescription(key);
    const supportsDueDate = isGrocy || this._todoEntitySupportsDueDate(key);
    // Wish Lists - only offered on a todo.* item whose list is flagged AND whose entity actually supports description
    const isWishlist = !isGrocy && this._isWishlistList(key);
    const wishlistParsed = isWishlist ? _parseWishlistDescription(item.description || "") : null;

    box.innerHTML = `
      <div class="detail-header">
        <label class="detail-check-wrap">
          <input type="checkbox" class="detail-check" ${completed ? "checked" : ""}>
          <span class="detail-check-label">${this._t("todo.item_detail.done", "Done")}</span>
        </label>
        <div class="detail-title-field">
          <span class="detail-field-label">${this._t("todo.item_detail.title_label", "Title")}</span>
          ${titleEditable
            ? `<input type="text" class="detail-title" value="${this._escAttr(originalTitle)}">`
            : `<div class="detail-title detail-title-readonly">${this._esc(originalTitle)}</div>`}
        </div>
      </div>
      ${isGrocy
        ? `<label>${this._t("todo.item_detail.note_label", "Note")}<textarea data-fh-placeholder="text.add_a_note" class="detail-note" rows="4" placeholder="${__fhT("text.add_a_note", "Add a note…", null, "h")}">${this._esc(item.note || "")}</textarea></label>
           <label>${this._t("todo.item_detail.amount_label", "Amount")}<input type="number" class="detail-amount" min="0" step="0.01" value="${item.amount || 1}"></label>`
        : `<label ${supportsDescription ? "" : "hidden"}>${this._t("todo.item_detail.description_label", "Description")}<textarea data-fh-placeholder="text.add_a_description" class="detail-description" rows="4" placeholder="${__fhT("text.add_a_description", "Add a description…", null, "h")}">${this._esc(isWishlist ? wishlistParsed.note : (item.description || ""))}</textarea></label>
           ${isWishlist ? `
           <label>${this._t("todo.item_detail.link_label", "Link")}<input type="url" class="detail-wishlist-link" placeholder="https://…" value="${this._escAttr(wishlistParsed.link)}"></label>
           <label>${this._t("todo.item_detail.image_label", "Image URL")}<input type="url" class="detail-wishlist-image" placeholder="https://…" value="${this._escAttr(wishlistParsed.image)}"></label>
           <div class="wishlist-image-controls">
             <label class="wishlist-upload-btn">${this._t("todo.add_item.upload_photo", "Upload photo…")}<input type="file" accept="image/*" class="detail-wishlist-image-file" hidden></label>
             <img class="wishlist-image-preview" alt="" src="${this._escAttr(wishlistParsed.image)}" ${wishlistParsed.image ? "" : "hidden"}>
             <span class="wishlist-image-upload-status"></span>
           </div>` : ""}
           <label ${supportsDueDate ? "" : "hidden"}>${this._t("todo.item_detail.due_date_label", "Due date")}<input type="date" class="detail-due" value="${item.due ? this._escAttr(item.due) : ""}"></label>
           ${(!supportsDescription && !supportsDueDate) ? `<div class="detail-unsupported-hint">${this._t("todo.item_detail.unsupported_hint", "This list doesn't support descriptions or due dates.")}</div>` : ""}`}
      <div class="modal-actions detail-actions">
        <button type="button" class="detail-delete-btn">${this._t("todo.item.delete", "Delete")}</button>
        ${isGrocy ? `<button type="button" class="detail-putaway-btn">${this._t("todo.item_detail.put_away_btn", "Put away")}</button>` : ""}
        <span class="detail-actions-spacer"></span>
        <button type="button" class="cancel-btn">${this._t("common.close", "Close")}</button>
        <button type="button" class="save-btn detail-save-btn">${this._t("common.save", "Save")}</button>
      </div>
      <div class="form-error"></div>
    `;
    box.querySelector(".cancel-btn").addEventListener("click", () => overlay.classList.remove("open"));
    if (isWishlist) {
      this._wireWishlistImageUpload(
        box.querySelector(".detail-wishlist-image-file"),
        box.querySelector(".detail-wishlist-image"),
        box.querySelector(".wishlist-image-preview"),
        box.querySelector(".wishlist-image-upload-status")
      );
    }
    box.querySelector(".detail-check").addEventListener("change", (e) => this._toggleItem(key, uid, e.target.checked));
    box.querySelector(".detail-delete-btn").addEventListener("click", () => {
      this._deleteItem(key, uid);
      overlay.classList.remove("open");
    });
    const putawayBtn = box.querySelector(".detail-putaway-btn");
    if (putawayBtn) {
      putawayBtn.addEventListener("click", () => {
        overlay.classList.remove("open");
        this._openPutAwayModal(key, uid);
      });
    }
    box.querySelector(".detail-save-btn").addEventListener("click", () => {
      const titleInput = box.querySelector(".detail-title:not(.detail-title-readonly)");
      const newTitle = titleInput ? titleInput.value : originalTitle;
      if (isGrocy) {
        this._updateGrocyItemDetails(uid, {
          name: titleEditable ? newTitle : undefined,
          note: box.querySelector(".detail-note").value,
          amount: parseFloat(box.querySelector(".detail-amount").value) || undefined,
        });
      } else {
        let description = supportsDescription ? box.querySelector(".detail-description").value : undefined;
        if (isWishlist && supportsDescription) {
          // Recombine the edited note with the link/image just typed and whatever claim data this item already had (never editable from here
          description = _buildWishlistDescription(box.querySelector(".detail-description").value, {
            link: box.querySelector(".detail-wishlist-link").value.trim(),
            image: box.querySelector(".detail-wishlist-image").value.trim(),
            claimedBy: wishlistParsed.claimedBy,
            claimedByName: wishlistParsed.claimedByName,
            // a reward tie (see _openTieRewardModal) is never editable from this plain note/link/image editor
            rewardItemId: wishlistParsed.rewardItemId,
            rewardCostStars: wishlistParsed.rewardCostStars,
            extra: wishlistParsed.extra,
          });
        }
        this._updateTodoItemDetails(key, uid, {
          title: newTitle,
          originalTitle,
          description,
          dueDate: supportsDueDate ? (box.querySelector(".detail-due").value || null) : undefined,
        });
      }
      overlay.classList.remove("open");
    });
    overlay.classList.add("open");
  }

  _css() {
    return `
      /* 2026.11.1 kid-friendly wish lists (kid_view) */
      .todo-column.kid-wish-column { flex: 3 1 460px; max-width: none; padding: 0; background: none; box-shadow: none; }
      .kid-wishes { flex: 1; display: flex; flex-direction: column; gap: 12px; border-radius: 22px; padding: 14px; min-height: 0;
        background: linear-gradient(180deg, color-mix(in srgb, var(--kid-c) 28%, var(--fc-bg)), color-mix(in srgb, var(--kid-c) 10%, var(--fc-bg))); }
      .kid-wish-top { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
      .kid-wish-top h3 { margin: 0; font-size: 22px; font-weight: 800; }
      .kid-wish-av { width: 52px; height: 52px; border-radius: 50%; display: flex; align-items: center; justify-content: center; color: #fff; font-size: 24px; font-weight: 800; border: 4px solid #fff; box-shadow: 0 2px 6px rgba(0,0,0,0.12); background-size: cover; background-position: center; }
      .kid-wish-av.has-pic { color: transparent; }
      .kid-bday { background: #fff3c4; color: #8a6100; border-radius: 999px; padding: 6px 14px; font-weight: 800; font-size: 14px; }
      .kid-wish-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(170px, 1fr)); gap: 14px 12px; overflow-y: auto; min-height: 0; padding: 12px 2px 2px; margin-top: -8px; }
      .kid-wish { position: relative; background: var(--fc-card); border-radius: 20px; padding: 10px; display: flex; flex-direction: column; gap: 6px; box-shadow: 0 2px 0 rgba(0,0,0,0.06); }
      .kid-wish.top { box-shadow: 0 0 0 3px #e91e63; }
      .kid-wish-rank { position: absolute; top: -10px; left: 10px; z-index: 1; background: #e91e63; color: #fff; font-size: 12px; font-weight: 800; border-radius: 999px; padding: 3px 10px; }
      .kid-wish-src { position: absolute; top: 16px; right: 16px; z-index: 1; background: rgba(255,255,255,0.9); color: #6b6253; font-size: 10px; font-weight: 800; letter-spacing: 0.05em; text-transform: uppercase; border-radius: 6px; padding: 2px 6px; }
      .kid-wish-ph { display: flex; align-items: center; justify-content: center; aspect-ratio: 4 / 3; border-radius: 14px; background: #fff center / contain no-repeat; font-size: 54px; line-height: 1; }
      .kid-wish-ph.is-empty { background: color-mix(in srgb, var(--kid-c) 20%, #fff); }
      .kid-wish-t { font-size: 16px; line-height: 1.2; overflow-wrap: anywhere; }
      .kid-wish-n { font-size: 13px; color: var(--fc-text-secondary); }
      .kid-wish-hearts { display: flex; align-items: center; flex-wrap: wrap; gap: 2px; margin-top: auto; }
      .kid-heart-btn { border: none; background: none; padding: 2px; font-size: 22px; line-height: 1; cursor: pointer; -webkit-tap-highlight-color: transparent; }
      .kid-heart-btn:active { transform: scale(0.85); }
      .kid-wish-lbl { margin-left: 4px; font-size: 12px; font-weight: 700; color: var(--fc-text-secondary); }
      .kid-wish-add { border: 3px dashed color-mix(in srgb, var(--kid-c) 70%, #8c7f6e); background: color-mix(in srgb, var(--fc-card) 60%, transparent); border-radius: 20px; min-height: 180px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font: inherit; font-size: 16px; font-weight: 800; color: var(--fc-text); cursor: pointer; }
      .kid-wish-plus { width: 52px; height: 52px; border-radius: 50%; background: var(--kid-c); color: #fff; font-size: 32px; display: flex; align-items: center; justify-content: center; }
      .wishlist-item-hearts { font-size: 11px; letter-spacing: -2px; }
      :host([eink]) .kid-wishes, :host([eink]) .kid-wish { background: #fff !important; border: 3px solid #000; }
      :host([eink]) .kid-wish-ph { filter: grayscale(1); }
      :host([eink]) .kid-wish-rank, :host([eink]) .kid-wish-plus { background: #000 !important; }
      /* position:relative is the containing block .add-todo-fab
         needs when [fab-position="card"] switches it to position:absolute. */
      :host { display: block; position: relative; font-family: var(--fc-font-family, 'Varela Round', sans-serif); }
      ha-card { background: var(--fc-bg); background-image: var(--fc-bg-overlay-image, none), var(--fc-bg-image, none); background-size: cover, var(--fc-bg-size, cover); background-position: center, var(--fc-bg-position, center); color: var(--fc-text); padding: 14px; }
      .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; }
      .title { font-size: 18px; font-weight: 800; }
      .actions { display: flex; gap: 8px; }
      .board { display: block; }
      /* "fit to screen" - see _fitToScreen/_syncTodoCardHeight.
         Off by default (no [fit-screen] attribute, no .fit-to-screen
         class), in which case every rule below is simply inert and the
         card looks exactly like it always has: it grows with its content
         and the dashboard page scrolls. Once on, _syncTodoCardHeight pins
         :host's own height to whatever viewport is left below it, and
         these rules turn that fixed height into a flex chain all the way
         down to each list's own items, so every column scrolls on its own
         instead of the page having anything left to scroll. */
      :host([fit-screen]) ha-card { display: flex; flex-direction: column; height: 100%; box-sizing: border-box; }
      :host([fit-screen]) .header { flex: 0 0 auto; }
      .board.fit-to-screen { flex: 1 1 auto; min-height: 0; overflow: hidden; display: flex; flex-direction: column; }
      .board.fit-to-screen .todo-board-row { flex: 1 1 0; min-height: 0; }
      /* Only multi-row loses the single-row rule's own horizontal scroll -
         evenly-shared columns never need it - a single fit-to-screen row
         keeps scrolling sideways if there are more columns than fit, same
         as it always has. */
      .board.fit-to-screen .todo-board-row.multi-row { overflow: hidden; }
      .board.fit-to-screen .todo-column { height: 100%; overflow-y: auto; }
      .board.fit-to-screen .todo-column-header { position: sticky; top: 0; background: var(--fc-surface2); z-index: 1; }
      /* the drag handle between two adjacent rows - only ever
         rendered (see _boardHtml) when fit-to-screen is on AND there's
         more than one row, since dragging two rows against each other
         means nothing otherwise. touch-action:none stops a touchscreen
         from also trying to scroll the page while dragging one. */
      .todo-board-row-resize { flex: 0 0 auto; height: 14px; margin: -3px 0; display: flex; align-items: center; justify-content: center; cursor: row-resize; touch-action: none; }
      .todo-board-row-resize-grip { width: 48px; height: 5px; border-radius: 3px; background: var(--fc-border); transition: background-color 0.1s ease; }
      .todo-board-row-resize:hover .todo-board-row-resize-grip,
      .todo-board-row-resize.dragging .todo-board-row-resize-grip { background: var(--fc-accent); }
      .empty-state { font-size: 12px; color: var(--fc-text-secondary); padding: 8px 2px; }
      /* the board is now one or more stacked rows (see
         _boardRowGroups). A SINGLE row is untouched from every version
         before this - one scrolling line of fixed-ish-width columns - so
         the default layout is byte-for-byte what it always was. Only when
         the household actually picks 2+ stacks does .multi-row kick in and
         switch the columns to sharing the width evenly, which is the whole
         point of stacking: two genuinely tiled rows, not two independently
         side-scrolling strips (which is what leaving overflow-x:auto on
         would have produced, and reads as broken). */
      /* Layout picker in the FAB's List(s) tab - a segmented
         row of presets, one active, matching this app's existing shape for
         a short enumerated choice. */
      .layout-row { display: flex; flex-wrap: wrap; gap: 6px; }
      .layout-btn { flex: 1 1 auto; border: 2px solid var(--fc-border, rgba(0,0,0,0.12)); border-radius: 10px; padding: 8px 10px; font-size: 12px; font-weight: 700; background: var(--fc-surface2); color: var(--fc-text); cursor: pointer; }
      .layout-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .layout-hint { font-size: 11px; color: var(--fc-text-secondary); margin-top: 6px; }
      .todo-board { display: flex; flex-direction: column; gap: 12px; }
      .todo-board-row { display: flex; gap: 12px; overflow-x: auto; padding-bottom: 6px; }
      .todo-board-row.multi-row { overflow-x: visible; }
      .todo-board-row.multi-row > .todo-column { flex: 1 1 0; min-width: 0; max-width: none; }
      .todo-column { flex: 1 1 240px; min-width: 220px; max-width: 340px; display: flex; flex-direction: column; background: var(--fc-surface2); border-radius: 12px; padding: 8px; box-shadow: var(--fc-shadow, 0 2px 5px rgba(0,0,0,0.06)); }
      .todo-column-header { display: flex; align-items: center; gap: 6px; padding: 4px 4px 8px; border-top: 4px solid; border-radius: 3px 3px 0 0; margin: -8px -8px 6px; padding-top: 8px; padding-left: 8px; padding-right: 8px; }
      .todo-column-title { font-weight: 800; font-size: 13px; flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; }
      .todo-column-source-tag { flex: 0 0 auto; font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; background: var(--fc-accent2); color: var(--fc-accent-text); border-radius: 6px; padding: 1px 6px; }
      /* Wish Lists: its own color, distinct from the Grocy
         tag's, so the two are never confused at a glance when a board has
         both kinds of tagged column. */
      .wishlist-column-tag { background: var(--fc-accent3); }
      .shopping-column-tag { background: #2f7d4f; }
      .event-column-tag { background: #3b6ea8; }
      .modal-box .lt-search { width: 100%; margin-top: 0; box-sizing: border-box; font: inherit; font-size: 15px; padding: 10px 12px; border-radius: 12px; border: 1px solid rgba(0,0,0,.18); background: var(--fc-surface, #fff); color: inherit; margin-bottom: 10px; }
      .lt-group { border-radius: 12px; background: var(--fc-surface, rgba(0,0,0,.03)); margin-bottom: 8px; }
      .lt-group > summary { display: flex; align-items: center; gap: 8px; padding: 10px 12px; cursor: pointer; font-weight: 700; list-style: none; }
      .lt-group > summary::-webkit-details-marker { display: none; }
      .lt-group > summary::before { content: "▸"; font-size: 12px; opacity: .6; transition: transform .15s; }
      .lt-group[open] > summary::before { transform: rotate(90deg); }
      .lt-count { margin-left: auto; font-size: 12px; font-weight: 600; opacity: .6; }
      .lt-group .settings-check-list { padding: 0 8px 8px; }
      .lt-row { align-items: center; }
      .lt-row .settings-check-row-main span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .lt-id { display: block; font-size: 11px; opacity: .5; font-weight: 400; }
      .modal-box .lt-type { width: auto; max-width: 42%; margin: 0; font: inherit; font-size: 12px; font-weight: 700; padding: 4px 6px; border-radius: 8px; border: 1px solid rgba(0,0,0,.18); background: var(--fc-surface, #fff); color: inherit; flex: 0 0 auto; }
      label.lt-row > span:not(.lt-chip) { flex: 1 1 auto; }
      .lt-chip { margin-left: auto; flex: 0 0 auto; font-size: 11px; font-weight: 800; padding: 2px 8px; border-radius: 99px; background: #2c5e45; color: #fff; }
      .lt-empty { font-size: 13px; }
      .todo-column-count { flex: 0 0 auto; background: var(--fc-surface-alt); color: var(--fc-accent2); border-radius: 8px; padding: 1px 7px; font-size: 11px; font-weight: 700; }
      .todo-column-items { display: flex; flex-direction: column; gap: 6px; min-height: 40px; border-radius: 8px; transition: background-color 0.1s ease; }
      .todo-column-items.drag-over { background: var(--fc-surface-alt); outline: 2px dashed var(--fc-accent); outline-offset: 2px; }
      .todo-item { display: flex; align-items: center; gap: 8px; background: var(--fc-card); border-radius: 10px; padding: 8px 10px; box-shadow: var(--fc-shadow, 0 2px 5px rgba(0,0,0,0.08)); cursor: grab; }
      .todo-item.dragging { opacity: 0.4; }
      .todo-item.completed { opacity: 0.55; cursor: default; }
      .todo-item, .cancel-btn {
        backdrop-filter: var(--fc-glass-filter, none);
        -webkit-backdrop-filter: var(--fc-glass-filter, none);
      }
      .todo-check { flex: 0 0 auto; width: 18px; height: 18px; cursor: pointer; accent-color: var(--fc-accent); }
      .todo-item-text { flex: 1 1 auto; min-width: 0; }
      .todo-item-summary { font-size: 13px; font-weight: 700; overflow-wrap: anywhere; }
      .todo-qty { display: flex; align-items: center; flex: none; align-self: center; background: var(--fc-surface-alt, rgba(0,0,0,.05)); border-radius: 10px; }
      .todo-qty-btn { border: none; background: none; width: 28px; height: 30px; font: inherit; font-size: 17px; font-weight: 800; color: var(--fc-accent, #6a5ae0); cursor: pointer; padding: 0; }
      .todo-qty-btn:disabled { opacity: .3; cursor: default; }
      .todo-qty span { min-width: 22px; text-align: center; font-size: 13px; font-weight: 800; }
      .woolies-px { flex: none; border: none; cursor: pointer; border-radius: 10px; padding: 3px 8px; font: inherit; font-size: 12px; font-weight: 800; background: rgba(22,163,74,.12); color: #15803d; white-space: nowrap; align-self: center; }
      .woolies-px.none { background: rgba(0,0,0,.06); color: var(--fc-text-secondary, #888); font-weight: 600; }
      .woolies-px.sp { background: #fee2e2; color: #b91c1c; }
      .woolies-px.lock { background: #fef3c7; color: #92400e; cursor: default; }
      .woolies-thumb { flex: none; display: inline-flex; align-self: center; }
      .woolies-thumb img { width: 30px; height: 30px; border-radius: 6px; object-fit: contain; background: #fff; box-shadow: 0 0 0 1px rgba(0,0,0,.08); }
      .todo-column { position: relative; }
      .sl-more { border: none; background: none; color: var(--fc-text-secondary); font-size: 18px; font-weight: 800; line-height: 1; padding: 0 6px 4px; border-radius: 8px; cursor: pointer; }
      .sl-more.on { background: var(--fc-surface-alt, rgba(0,0,0,.08)); color: var(--fc-text); }
      .sl-menu { position: absolute; z-index: 5; top: 40px; right: 8px; min-width: 190px; display: flex; flex-direction: column; padding: 6px; border-radius: 12px; background: var(--fc-surface, #fff); box-shadow: 0 8px 24px rgba(0,0,0,.18); }
      .sl-tool { display: flex; align-items: center; gap: 10px; border: none; background: none; text-align: left; border-radius: 8px; padding: 9px 10px; font: inherit; font-size: 14px; font-weight: 600; cursor: pointer; color: var(--fc-text, #3d3529); }
      .sl-tool:hover { background: var(--fc-surface-alt, rgba(0,0,0,.06)); }
      .sl-tool.red { color: #b42318; }
      .sl-ico { width: 20px; text-align: center; }
      .sl-sep { height: 1px; margin: 4px 6px; background: rgba(0,0,0,.1); }
      .saved-modal .modal-box { max-width: 520px; }
      .sl-cards { display: flex; flex-direction: column; gap: 10px; max-height: 55vh; overflow: auto; }
      .sl-card { border-radius: 12px; padding: 10px 12px; background: var(--fc-surface, rgba(0,0,0,.04)); }
      .sl-hd { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-size: 16px; }
      .sl-mv button { border: none; background: none; cursor: pointer; font-size: 13px; padding: 2px 6px; color: inherit; }
      .sl-mv button[disabled] { opacity: .3; cursor: default; }
      .sl-sub { font-size: 12.5px; opacity: .7; margin: 3px 0 8px; }
      .sl-acts { display: flex; flex-wrap: wrap; gap: 6px; }
      .sl-acts button { border: none; border-radius: 10px; font-weight: 700; cursor: pointer; }
      .sl-acts button, .saved-modal .modal-actions button { font-size: 13px; padding: 7px 12px; }
      .sl-acts .cancel-btn { background: var(--fc-surface-alt, rgba(0,0,0,.07)); }
      .sl-label { display: flex; flex-direction: column; gap: 4px; font-size: 13px; font-weight: 700; margin-bottom: 10px; }
      .sl-label input, .sl-label textarea { font: inherit; font-weight: 400; font-size: 15px; padding: 8px 10px; border-radius: 10px; border: 1px solid rgba(0,0,0,.2); background: var(--fc-surface, #fff); color: inherit; }
      .sl-err { color: #b42318; font-size: 13px; margin-bottom: 6px; }
      .sl-text { font-size: 14px; line-height: 1.4; }
      .save-btn.danger, .cancel-btn.red { background: #b42318; color: #fff; }
      .sl-prog { height: 8px; border-radius: 99px; background: rgba(0,0,0,.08); overflow: hidden; }
      .sl-prog i { display: block; height: 100%; background: #16a34a; transition: width .25s; }
      .sl-rows { display: flex; flex-direction: column; gap: 6px; max-height: 50vh; overflow: auto; }
      .sl-row { display: flex; align-items: center; gap: 10px; border: none; text-align: left; font: inherit; font-size: 15px; padding: 9px 10px; border-radius: 10px; background: var(--fc-surface, rgba(0,0,0,.04)); color: inherit; cursor: pointer; }
      .sl-row.on .sl-nm { text-decoration: line-through; opacity: .55; }
      .sl-ck { width: 22px; height: 22px; flex: none; border-radius: 6px; border: 2px solid currentColor; display: flex; align-items: center; justify-content: center; font-weight: 800; opacity: .8; }
      .sl-row.on .sl-ck { background: #16a34a; border-color: #16a34a; color: #fff; }
      .sl-toast { min-height: 18px; margin-top: 8px; text-align: center; font-size: 13px; font-weight: 700; color: #16a34a; }
      .woolies-total { display: flex; justify-content: space-between; align-items: center; gap: 8px; margin: 6px 0 2px; padding: 8px 10px; border-radius: 10px; background: var(--fc-surface, rgba(255,255,255,.8)); font-size: 13px; }
      .woolies-total small { display: block; color: var(--fc-text-secondary, #888); font-size: 11px; }
      .woolies-total b { font-size: 16px; }
      .woolies-search { display: flex; gap: 8px; margin: 8px 0; }
      .woolies-search .woolies-go { border: none; border-radius: 10px; padding: 8px 14px; font: inherit; font-weight: 700; cursor: pointer; }
      .woolies-hint { font-size: 12px; color: var(--fc-text-secondary, #888); margin: 8px 2px 0; line-height: 1.35; }
      .woolies-results .woolies-more { align-self: center; margin-top: 4px; }
      .woolies-search input { flex: 1; min-width: 0; font: inherit; padding: 8px 10px; border-radius: 10px; border: 1px solid var(--fc-border, #ddd); background: var(--fc-surface, #fff); color: inherit; }
      .woolies-results { display: flex; flex-direction: column; gap: 6px; max-height: 50vh; overflow-y: auto; }
      .woolies-prod { display: flex; align-items: center; gap: 10px; text-align: left; font: inherit; color: inherit; background: var(--fc-surface, #fff); border: 2px solid transparent; border-radius: 12px; padding: 6px 8px; cursor: pointer; }
      .woolies-prod.on { border-color: #16a34a; }
      .woolies-prod img, .woolies-noimg { width: 44px; height: 44px; object-fit: contain; border-radius: 8px; background: #fff; flex: none; }
      .woolies-pn { flex: 1; min-width: 0; font-size: 13px; }
      .woolies-pn small { display: block; color: var(--fc-text-secondary, #888); font-size: 11px; margin-top: 2px; }
      .woolies-pp { font-weight: 800; white-space: nowrap; text-align: right; }
      .woolies-pp s { display: block; font-weight: 400; font-size: 11px; color: var(--fc-text-secondary, #888); }
      .woolies-badge { display: inline-block; background: #ef4444; color: #fff; font-size: 10px; font-weight: 800; border-radius: 6px; padding: 1px 5px; vertical-align: middle; }
      .todo-item-desc { font-size: 12px; color: var(--fc-text-secondary, #666); overflow-wrap: anywhere; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin-top: 1px; }
      .todo-item-desc a.fh-link { color: inherit; text-decoration: underline; }
      .todo-item.completed .todo-item-desc { opacity: 0.6; }
      .todo-item.completed .todo-item-summary { text-decoration: line-through; }
      .todo-item-due { font-size: 10px; color: var(--fc-text-secondary); margin-top: 1px; }
      .todo-delete-btn { flex: 0 0 auto; border: none; background: transparent; color: var(--fc-text-secondary); font-size: 12px; cursor: pointer; padding: 2px 4px; border-radius: 6px; }
      .todo-delete-btn:hover { color: var(--fc-accent3); }
      .todo-putaway-btn { flex: 0 0 auto; border: none; background: transparent; color: var(--fc-text-secondary); font-size: 14px; cursor: pointer; padding: 2px 4px; border-radius: 6px; }
      .todo-putaway-btn:hover { color: var(--fc-accent); }
      .completed-row { border-top: 1px solid var(--fc-border); margin-top: 8px; padding-top: 4px; }
      .completed-header { display: flex; align-items: center; gap: 6px; padding: 6px 2px; font-size: 11px; font-weight: 700; cursor: pointer; color: var(--fc-text-secondary); }
      .completed-title { flex: 1; }
      .completed-badge { background: var(--fc-surface-alt); color: var(--fc-accent2); border-radius: 8px; padding: 1px 6px; font-size: 10px; }
      .completed-body { display: flex; flex-direction: column; gap: 6px; margin-top: 2px; }
      /* bottom offset by --fh-fab-offset - see family-hub-chores-card.js's identical comment. */
      .add-todo-fab { position: fixed; right: 18px; bottom: calc(18px + var(--fh-fab-offset, 0px)); z-index: 900; width: 56px; height: 56px; border-radius: 50%; border: none; background: var(--fc-accent); color: var(--fc-accent-text); font-size: 28px; line-height: 1; cursor: pointer; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 14px rgba(58,53,44,0.35); transition: transform 0.15s ease, bottom 0.15s ease; }
      .add-todo-fab:active { transform: scale(0.94); }
      /* Hidden (not just z-indexed behind) while ANY Family Hub card on
         this dashboard has a full-screen modal open - see
         family-hub-chores-card.js's identical .add-chore-fab[hidden] rule
         for the same mechanism. */
      .add-todo-fab[hidden] { display: none; }
      /* fab_position: "card" - see family-hub-chores-card.js's
         identical .add-chore-fab rule for the same mechanism. */
      :host([fab-position="card"]) .add-todo-fab { position: absolute; bottom: 18px; }
      /* a list shown full screen keeps its + button (drawn after the popups so the Add pop-up still covers it) */
      :host([list-full]) .add-todo-fab { position: fixed; bottom: 18px; z-index: 1001; }
      :host([list-full]) .modal-overlay.open:not(.list-full-modal) { z-index: 1002; }
      .modal-overlay { display: none; position: fixed; inset: 0; background: rgba(0,0,0,0.4); z-index: 1000; align-items: center; justify-content: center; }
      .modal-tabs { display: flex; gap: 4px; margin-bottom: 12px; border-bottom: 1px solid var(--fc-border); }
      .modal-tab-btn { border: none; background: none; color: var(--fc-text-secondary); font-weight: 700; font-size: 13px; padding: 8px 4px 10px; cursor: pointer; border-bottom: 2px solid transparent; margin-bottom: -1px; }
      .modal-tab-btn.active { color: var(--fc-accent); border-bottom-color: var(--fc-accent); }
      .modal-overlay.open { display: flex; }
      /* 2026.12.3 (#60): on a phone a pop-up starts below Home Assistant's top bar (--fh-modal-top, measured when it
         opens; 0 with no bar) and its X stays in reach while the pop-up scrolls. The full-screen viewers keep their own. */
      @media (max-width: 700px) {
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) { top: var(--fh-modal-top, 0px); }
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) > .modal-box { box-sizing: border-box; max-height: calc(100% - 24px); }
        .modal-overlay:not(.grocy-recipe-viewer-overlay):not(.fh-step-editor-overlay) > .modal-box > .modal-close { position: sticky; top: 0; right: auto; float: right; margin: -8px -8px 4px 8px; z-index: 10; }
      }
      .linked-list { margin-top: 6px; }
      .linked-list-header { display: flex; align-items: center; gap: 6px; width: 100%; padding: 8px 6px; border: none; border-radius: 8px; background: var(--fc-surface-alt, rgba(0,0,0,0.04)); color: var(--fc-text); font: inherit; font-size: 13px; font-weight: 700; cursor: pointer; text-align: left; }
      .linked-list-name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .linked-list-body { display: flex; flex-direction: column; gap: 6px; padding-top: 6px; }
      .list-full-btn { border: none; background: none; color: var(--fc-text-secondary); font-size: 16px; line-height: 1; padding: 2px 4px; cursor: pointer; margin-left: 2px; }
      .todo-column-title { cursor: default; -webkit-user-select: none; user-select: none; }
      .list-full-box { position: absolute; top: 0; left: 0; right: 0; bottom: 0; background: var(--fc-bg, var(--card-background-color, #fff)); color: var(--fc-text, var(--primary-text-color, #222)); display: flex; flex-direction: column; padding: 12px; box-sizing: border-box; }
      .list-full-close { align-self: flex-end; border: none; background: var(--fc-surface2); color: var(--fc-text); border-radius: 50%; width: 36px; height: 36px; font-size: 16px; cursor: pointer; flex: 0 0 auto; }
      .list-full-board { flex: 1; min-height: 0; display: flex; overflow: hidden; margin-top: 8px; }
      .list-full-board .todo-column { flex: 1 1 auto; max-width: none; min-width: 0; overflow-y: auto; }
      .list-full-board .list-full-btn { display: none; }
      .list-full-board .todo-column-items, .list-full-board .linked-list-body { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 8px; }
      .list-full-board .kid-wish-column { flex: 1; display: flex; }
      .kid-wish-scroll { flex: 1; min-height: 0; overflow-y: auto; }
      .kid-wish-scroll .kid-wish-grid { overflow: visible; }
      .kid-wishes .linked-list-header { background: rgba(255,255,255,0.6); font-size: 16px; padding: 10px 12px; border-radius: 14px; }
      .modal-box { background: var(--fc-bg); color: var(--fc-text); border-radius: 14px; padding: 18px; width: min(90vw, 420px); max-height: 85vh; overflow-y: auto; }
      .modal-box label { display: block; margin: 8px 0; font-size: 13px; font-weight: 700; }
      .modal-box label[hidden] { display: none; }
      .modal-box input, .modal-box select, .modal-box textarea { width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 13px; font-family: inherit; }
      .modal-actions { display: flex; justify-content: flex-end; gap: 8px; margin-top: 12px; }
      .modal-actions button { border: none; border-radius: 10px; padding: 8px 16px; font-weight: 700; cursor: pointer; }
      .save-btn { background: var(--fc-accent); color: var(--fc-accent-text); }
      .cancel-btn { background: var(--fc-surface-alt); color: var(--fc-text); }
      .form-error { color: var(--fc-accent3); font-size: 12px; margin-top: 6px; }
      .settings-section { margin-top: 10px; }
      .settings-section-title { font-size: 12px; font-weight: 800; text-transform: uppercase; letter-spacing: .03em; color: var(--fc-text-secondary); margin-bottom: 6px; }
      .settings-check-list { display: flex; flex-direction: column; gap: 2px; max-height: 180px; overflow-y: auto; border: 1px solid var(--fc-border); border-radius: 10px; padding: 6px; }
      .settings-check-row { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 500; padding: 4px 6px; margin: 0; border-radius: 6px; }
      .settings-check-row:hover { background: var(--fc-surface-alt); }
      .settings-check-row input { width: auto; margin: 0; accent-color: var(--fc-accent); }
      .settings-loading { font-size: 12px; color: var(--fc-text-secondary); padding: 6px 2px; font-style: italic; }
      /* Wish Lists: each to-do entity row in the List(s) tab
         gets a second, smaller "Wish list" checkbox alongside its main
         show/hide one - see _renderListsTab. Both classes on the labels
         below deliberately outrank the generic .modal-box label rule
         (display:block/margin:8px 0) so they stay a tight inline row
         rather than stacking. */
      .settings-todo-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 2px 6px; border-radius: 6px; }
      .settings-todo-row:hover { background: var(--fc-surface-alt); }
      .settings-todo-row .settings-check-row-main { display: flex; align-items: center; gap: 8px; font-size: 13px; font-weight: 500; margin: 4px 0; flex: 1 1 auto; min-width: 0; }
      .settings-todo-row .settings-wishlist-check-wrap { display: flex; align-items: center; gap: 4px; font-size: 11px; font-weight: 700; margin: 4px 0; color: var(--fc-text-secondary); white-space: nowrap; flex: 0 0 auto; }
      .settings-todo-row input { width: auto; margin: 0; accent-color: var(--fc-accent); }
      /* Wish Lists: item rendering on the board itself - see
         _wishlistItemHtml. */
      .wishlist-item { align-items: flex-start; }
      .wishlist-item-image { flex: 0 0 auto; width: 40px; height: 40px; border-radius: 8px; object-fit: cover; background: var(--fc-surface-alt); }
      .wishlist-item-image-placeholder { display: flex; align-items: center; justify-content: center; font-size: 18px; }
      .wishlist-item-text { display: flex; flex-direction: column; gap: 2px; }
      .wishlist-item-note { font-size: 11px; color: var(--fc-text-secondary); overflow-wrap: anywhere; }
      .wishlist-item-note.is-linked { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
      .wishlist-item-price { font-size: 12px; font-weight: 800; color: var(--fc-text); }
      .wishlist-item-source { font-size: 10px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.03em; padding: 2px 7px; border-radius: 999px; background: var(--fc-surface-alt); color: var(--fc-text-secondary); }
      .wishlist-item-row { display: flex; align-items: center; gap: 8px; margin-top: 2px; flex-wrap: wrap; }
      .wishlist-item-link { font-size: 11px; font-weight: 700; color: var(--fc-accent); text-decoration: none; }
      .wishlist-item-link:hover { text-decoration: underline; }
      .wishlist-claim-btn { border: none; border-radius: 8px; padding: 3px 8px; font-size: 10px; font-weight: 800; cursor: pointer; background: var(--fc-accent2); color: var(--fc-accent-text); }
      .wishlist-claim-btn.claimed { background: var(--fc-surface-alt); color: var(--fc-text-secondary); cursor: default; }
      .wishlist-claim-btn.claimed-by-me { background: var(--fc-accent3); color: var(--fc-accent-text); cursor: pointer; }
      /* "tie a wish list item to a reward" - see
         _wishlistItemHtml/_openTieRewardModal/_claimWishlistReward. */
      .wishlist-tie-reward-btn { border: none; border-radius: 8px; padding: 3px 8px; font-size: 10px; font-weight: 700; cursor: pointer; background: var(--fc-surface-alt); color: var(--fc-text-secondary); }
      .wishlist-reward-row { display: flex; align-items: center; gap: 8px; margin-top: 2px; }
      .wishlist-reward-badge { font-size: 11px; font-weight: 800; color: var(--fc-text); background: var(--fc-surface-alt); border-radius: 8px; padding: 3px 8px; }
      .wishlist-claim-reward-btn { border: none; border-radius: 8px; padding: 3px 10px; font-size: 10px; font-weight: 800; cursor: pointer; background: var(--fc-accent2); color: var(--fc-accent-text); }
      .wishlist-claim-reward-btn:disabled { background: var(--fc-surface-alt); color: var(--fc-text-secondary); cursor: default; }
      .tie-reward-modal .modal-box label { display: block; margin-bottom: 10px; font-size: 13px; font-weight: 700; color: var(--fc-text); }
      .tie-reward-modal .modal-box input { display: block; width: 100%; box-sizing: border-box; margin-top: 4px; padding: 8px 10px; border-radius: 8px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); font-size: 14px; font-family: inherit; }
      /* Upload a photo - the Add/item detail modals' Upload
         photo control, see _wireWishlistImageUpload. */
      .wishlist-image-controls { display: flex; align-items: center; gap: 10px; margin: 8px 0; }
      /* an ordinary list's Add dialog had "Upload photo..." showing (display:flex beat [hidden]) though nothing used the photo */
      .wishlist-image-controls[hidden] { display: none; }
      .wishlist-upload-btn { display: inline-flex; align-items: center; margin: 0; border: 2px dashed var(--fc-border, rgba(0,0,0,0.2)); border-radius: 10px; padding: 6px 12px; font-size: 12px; font-weight: 700; color: var(--fc-text-secondary); cursor: pointer; }
      .wishlist-upload-btn:hover { border-color: var(--fc-accent); color: var(--fc-accent); }
      .wishlist-image-preview { width: 44px; height: 44px; border-radius: 8px; object-fit: cover; background: var(--fc-surface-alt); }
      .wishlist-image-upload-status { font-size: 11px; color: var(--fc-text-secondary); }
      .putaway-item-name { font-size: 13px; font-weight: 700; margin: 4px 0 10px; }
      .putaway-product-section { margin-bottom: 4px; }
      .putaway-product-label { font-size: 13px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .putaway-change-btn { border: none; background: var(--fc-surface-alt); color: var(--fc-accent2); font-size: 11px; font-weight: 700; border-radius: 8px; padding: 3px 8px; cursor: pointer; }
      .putaway-search-row { display: flex; gap: 6px; }
      .putaway-search-row input { margin-top: 0; }
      .putaway-search-row .pa-search-btn { flex: 0 0 auto; border: none; border-radius: 8px; padding: 0 12px; font-weight: 700; cursor: pointer; background: var(--fc-accent); color: var(--fc-accent-text); }
      .putaway-match-list { display: flex; flex-direction: column; gap: 4px; margin-top: 8px; max-height: 160px; overflow-y: auto; }
      .putaway-match-option { display: flex; align-items: center; justify-content: space-between; gap: 8px; text-align: left; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); border-radius: 8px; padding: 6px 10px; font-size: 13px; cursor: pointer; }
      .putaway-match-option:hover { background: var(--fc-surface-alt); }
      .putaway-match-score { flex: 0 0 auto; font-size: 10px; color: var(--fc-text-secondary); }
      .putaway-searching { font-size: 12px; color: var(--fc-text-secondary); padding: 4px 2px; font-style: italic; }
      .detail-header { display: flex; align-items: flex-start; gap: 10px; margin-bottom: 6px; }
      .detail-check-wrap { display: flex; flex-direction: column; align-items: center; gap: 2px; flex: 0 0 auto; cursor: pointer; padding-top: 4px; }
      .detail-check { width: 20px; height: 20px; cursor: pointer; accent-color: var(--fc-accent); margin: 0; }
      .detail-check-label { font-size: 10px; font-weight: 700; color: var(--fc-text-secondary); }
      .detail-title-field { flex: 1 1 auto; min-width: 0; }
      .detail-field-label { display: block; font-size: 11px; font-weight: 700; color: var(--fc-text-secondary); margin-bottom: 2px; }
      .detail-title { width: 100%; box-sizing: border-box; font-size: 16px; font-weight: 800; margin: 0 !important; padding: 4px 6px; }
      .detail-title-readonly { border: 1px solid transparent; padding: 4px 6px; color: var(--fc-text); overflow-wrap: anywhere; }
      .detail-unsupported-hint { font-size: 12px; color: var(--fc-text-secondary); margin: 8px 0; }
      .detail-actions { align-items: center; }
      .detail-actions-spacer { flex: 1 1 auto; }
      .detail-delete-btn, .detail-putaway-btn { border: none; border-radius: 10px; padding: 8px 14px; font-weight: 700; cursor: pointer; background: var(--fc-surface-alt); color: var(--fc-accent3); }
      .detail-putaway-btn { color: var(--fc-accent2); }
      /* kiosk PIN login - byte-identical to family-hub-chores-
         card.js/family-hub-rewards-card.js's own copy of these rules. */
      .detail-close-btn { border: none; background: none; color: var(--fc-text-secondary); font-size: 16px; cursor: pointer; line-height: 1; padding: 4px; }
      .kiosk-login-btn { border: 1px solid var(--fc-border); border-radius: 12px; padding: 6px 12px; font-size: 12px; font-weight: 700; background: var(--fc-surface-alt); color: var(--fc-text); cursor: pointer; }
      .kiosk-login-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .kiosk-login-box { max-width: 360px; }
      .kiosk-login-user-picker { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0; }
      .kiosk-login-user-btn { border: 2px solid var(--fc-border); border-radius: 12px; padding: 10px 14px; font-weight: 700; background: var(--fc-card); color: var(--fc-text); cursor: pointer; }
      .kiosk-login-user-btn.active { background: var(--fc-accent); color: var(--fc-accent-text); border-color: var(--fc-accent); }
      .kiosk-login-empty { color: var(--fc-text-secondary); font-size: 13px; }
      .kiosk-login-pin-input { width: 100%; box-sizing: border-box; font-size: 22px; letter-spacing: 6px; text-align: center; padding: 10px; border-radius: 10px; border: 1px solid var(--fc-border); background: var(--fc-card); color: var(--fc-text); }
      .kiosk-login-error { color: #b3462c; font-size: 13px; min-height: 18px; margin-top: 6px; }
      @media (max-width: 700px) {
        .todo-board-row { gap: 8px; }
        .todo-column { flex: 0 0 82vw; min-width: 0; }
        /* On a phone, stacking is undone deliberately: at this width a
           column is already a full screen wide (82vw, swipe for the next),
           so tiling 2-4 of them per row would give slivers nothing fits in.
           The chosen row COUNT is still honoured - the lists stay grouped
           into the same stacks, in the same order - each stack just goes
           back to being its own side-scrolling line, exactly like the
           single-row layout. Nothing about the saved setting changes; this
           is purely how it renders narrow, keeping the card's existing
           small-display behavior intact. */
        .todo-board-row.multi-row { overflow-x: auto; }
        .todo-board-row.multi-row > .todo-column { flex: 0 0 82vw; max-width: none; }
      }
    `;
  }
}

// See FamilyHubTodoCard.getConfigElement's own comment for why this exists at all instead of just returning getConfigForm() and letting Home
class FamilyHubTodoCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = config || {};
    this._render();
  }
  set hass(hass) {
    this._hass = hass;
    if (this._form) this._form.hass = hass;
    if (!this._themeOptions) this._fetchThemeOptions();
  }
  // per-card Theme override options - duplicated (not shared/ imported) from family-hub-goals-card.js's own editor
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
  _formData() {
    return {
      title: this._config.title,
      entities: this._config.entities,
      include_grocy_shopping_lists: this._config.include_grocy_shopping_lists,
      fab_position: this._config.fab_position === "card" ? "card" : "dashboard",
      theme_override: (typeof this._config.theme_override === "string") ? this._config.theme_override : "",
      kid_view: !!this._config.kid_view,
      hide_prices: !!this._config.hide_prices,
      hide_descriptions: !!this._config.hide_descriptions,
      ...(this._config.woolies_lists ? { woolies_lists: this._config.woolies_lists } : {}),
      ...(this._config.woolies === false ? { woolies: false } : {}),
      ...(this._config.shopping_lists ? { shopping_lists: this._config.shopping_lists } : {}),
      ...(this._config.quantity_buttons === false ? { quantity_buttons: false } : {}),
      ...(this._config.saved_lists === false ? { saved_lists: false } : {}),
    };
  }
  _schema() {
    const base = FamilyHubTodoCard.getConfigForm().schema;
    return base.concat([
      {
        name: "theme_override",
        selector: { select: { mode: "dropdown", options: this._themeOptions || [{ value: "", label: "Use device settings (default)" }] } },
      },
    ]);
  }
  _render() {
    const { computeLabel } = FamilyHubTodoCard.getConfigForm();
    if (this._built) {
      this._form.schema = this._schema();
      this._form.data = this._formData();
      return;
    }
    this._built = true;
    this.innerHTML = "";
    const form = document.createElement("ha-form");
    form.schema = this._schema();
    form.computeLabel = (s) => (s.name === "theme_override" ? "Theme" : computeLabel(s));
    form.computeHelper = (s) => (
      s.name === "kid_view"
        ? "Wish lists show as big pictures with 1 to 3 hearts for how much they want each one. Prices and claims are hidden, so surprises stay safe on any screen. Turn this off for the normal lists."
        : s.name === "hide_prices"
        ? "Wish lists on this card don't show what anything costs."
        : s.name === "hide_descriptions"
        ? "Items show only their name, not the description under it (like a quantity from Bring!)."
        : s.name === "shopping_lists"
        ? "Which lists are shopping lists. Leave empty for todo.shopping_list and any list with shopping or groceries in its name."
        : s.name === "quantity_buttons"
        ? "On shopping lists, each item gets - x2 + to change how many."
        : s.name === "saved_lists"
        ? "Under shopping and Grocy lists: Saved lists (lists you buy again and again), Save as a list, Clear ticked and Clear list."
        : s.name === "woolies_lists"
        ? "Needs the Woolworths prices (woolies) integration. Leave empty to price your shopping lists (todo.shopping_list, or any list with shopping or groceries in its name)."
        : s.name === "theme_override"
        ? "Pin this one card to a specific theme, or leave on \"Use device settings\" to follow whatever this device/household normally shows."
        : undefined
    );
    form.data = this._formData();
    if (this._hass) form.hass = this._hass;
    form.addEventListener("value-changed", (e) => {
      e.stopPropagation();
      // ha-form's own emitted value only ever carries the schema's fields - merge it into a COPY of the full config
      const merged = Object.assign({}, this._config, e.detail.value);
      this._config = merged;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config: merged }, bubbles: true, composed: true }));
    });
    this._form = form;
    this.appendChild(form);
  }
}

if (!customElements.get("family-hub-todo-card")) customElements.define("family-hub-todo-card", FamilyHubTodoCard);
if (!customElements.get("family-hub-todo-card-editor")) customElements.define("family-hub-todo-card-editor", FamilyHubTodoCardEditor);

window.customCards = window.customCards || [];
if (!window.customCards.some((c) => c.type === "family-hub-todo-card")) {
  window.customCards.push({
    type: "family-hub-todo-card",
    name: "Family Hub To-Do Lists",
    description: "A Family Hub-styled board over your Home Assistant to-do lists and (optionally) Grocy shopping lists - multiple lists side by side, drag and drop between them, and a FAB to quickly add an item.",
  });
}
