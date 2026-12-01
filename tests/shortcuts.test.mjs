import { test } from "node:test";
import assert from "node:assert/strict";
import { shortcutList, typingTarget } from "../src/hud/shortcuts.ts";

test("the help card lists each shortcut once, including pause, speed, panels and help", () => {
  const keys = shortcutList.map((entry) => entry.keys);
  assert.equal(new Set(keys).size, keys.length);
  for (const expected of ["Space", "1 – 5", "B / E / V", "O", "H or ?"]) assert.ok(keys.includes(expected), expected);
  assert.ok(shortcutList.every((entry) => entry.action.length > 0));
});

test("key presses outside the page's elements are game keys", () => {
  assert.equal(typingTarget(null), false);
});
