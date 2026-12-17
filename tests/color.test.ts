/** The eyedropper's text is what agents read, so its formatting is locked down here. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { appendLine, colorRequest, rgbText, rgbToHex } from "../src/color";

test("formats sampled colors as lowercase HEX and CSS rgb()", () => {
  assert.equal(rgbToHex({ r: 200, g: 233, b: 223 }), "#c8e9df");
  assert.equal(rgbToHex({ r: 0, g: 5, b: 255 }), "#0005ff");
  assert.equal(rgbToHex({ r: -4, g: 300, b: 12.6 }), "#00ff0d");
  assert.equal(rgbText({ r: 1, g: 2, b: 3 }), "rgb(1, 2, 3)");
});

test("color requests name the value and the canvas pixel it came from", () => {
  assert.equal(colorRequest({ r: 200, g: 233, b: 223 }, { x: 425.7, y: 226.2 }), "Sampled color #c8e9df (rgb(200, 233, 223)) at x=425, y=226.");
});

test("appends on a new line without disturbing existing request text", () => {
  assert.equal(appendLine("", "A"), "A");
  assert.equal(appendLine("Match this.\n\n", "A"), "Match this.\nA");
});
