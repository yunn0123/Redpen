/** The eyedropper's text is what agents read, so its formatting is locked down here. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { insertColor, rgbText, rgbToHex } from "../src/color";

test("formats sampled colors as lowercase HEX and CSS rgb()", () => {
  assert.equal(rgbToHex({ r: 200, g: 233, b: 223 }), "#c8e9df");
  assert.equal(rgbToHex({ r: 0, g: 5, b: 255 }), "#0005ff");
  assert.equal(rgbToHex({ r: -4, g: 300, b: 12.6 }), "#00ff0d");
  assert.equal(rgbText({ r: 1, g: 2, b: 3 }), "rgb(1, 2, 3)");
});

test("inserts a color code at the caret with spacing only where words would touch", () => {
  assert.deepEqual(insertColor("", "#c8e9df"), { text: "#c8e9df", caret: 7 });
  assert.deepEqual(insertColor("改成", "#c8e9df"), { text: "改成 #c8e9df", caret: 10 });
  assert.deepEqual(insertColor("Use  here", "#abcdef", 4), { text: "Use #abcdef here", caret: 11 });
  assert.deepEqual(insertColor("Use red.", "#abcdef", 4, 7), { text: "Use #abcdef.", caret: 11 });
  assert.deepEqual(insertColor("背景改成。", "#abcdef", 4), { text: "背景改成 #abcdef。", caret: 12 });
});

test("an out-of-range caret falls back to appending", () => {
  assert.deepEqual(insertColor("Match", "#abcdef", 99), { text: "Match #abcdef", caret: 13 });
});
