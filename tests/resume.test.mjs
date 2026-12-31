import { test } from "node:test";
import assert from "node:assert/strict";
import { autosaveToResume, resumeWindow } from "../src/logic/resume.ts";

const now = Date.parse("2026-12-31T12:00:00Z");
const header = (slot, age) => ({ slot, savedAt: new Date(now - age).toISOString(), year: 1951, month: 3, population: 40 });

test("a page picks up an autosave from the last two hours only", () => {
  assert.equal(autosaveToResume([header("1", 1000), header("autosave", resumeWindow)], now)?.slot, "autosave");
  assert.equal(autosaveToResume([header("autosave", resumeWindow + 1)], now), null);
  assert.equal(autosaveToResume([header("1", 1000)], now), null);
  assert.equal(autosaveToResume([], now), null);
});

test("starting over is not undone by an autosave from before", () => {
  assert.equal(autosaveToResume([header("autosave", 60000)], now, now - 30000), null);
  assert.ok(autosaveToResume([header("autosave", 10000)], now, now - 30000));
});
