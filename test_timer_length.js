// Plain node test (no jsdom) for the active timers card's _formatTimerLength.
//
//   node test_timer_length.js
//
// The custom-length box in "Start a timer" sends fractional minutes (minutes + seconds / 60),
// so 119 min 59 s arrives as 119.9833 and must not be shown as "1h60m".
const fs = require("fs");
const path = require("path");

const CARD = process.env.CARD || path.join(__dirname, "custom_components", "family_hub", "card", "family-hub-active-timers-card.js");
const src = fs.readFileSync(CARD, "utf8");
const start = src.indexOf("  _formatTimerLength(minutes) {");
const end = src.indexOf("  // Repaints only the countdown text", start);
if (start < 0 || end < 0) throw new Error("FAIL: _formatTimerLength not found");
const format = new Function("return ({" + src.slice(start, end).trim().replace(/,\s*$/, "") + "})")().
  _formatTimerLength;

function check(actual, expected) {
  if (actual !== expected) throw new Error(`FAIL: expected ${expected}, got ${actual}`);
}

check(format(119 + 59 / 60), "2h");
check(format(60 + 59.6 / 60), "1h1m");
check(format(119.4), "1h59m");
check(format(125), "2h5m");
check(format(120), "2h");
check(format(59 + 59 / 60), "59m59s");
check(format(90), "1h30m");
console.log("ok");
