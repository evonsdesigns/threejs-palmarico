import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { citizenStatus } from "../src/logic/citizens.ts";
import { categorySatisfaction, citizenPriorities, happinessCategories, needWeights, topPriorities, weightedHappiness, weightedWellbeing } from "../src/logic/happiness.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", money: 100000, population: 16 });
  return game;
}

test("citizens weigh the parts of life differently, averaging one", () => {
  const state = island().getSnapshot();
  const all = state.citizenIds.map((id) => citizenPriorities(state, id));
  for (const priorities of all) {
    const mean = happinessCategories.reduce((sum, category) => sum + priorities[category], 0) / happinessCategories.length;
    assert.ok(Math.abs(mean - 1) < 0.02);
  }
  assert.ok(new Set(all.map((priorities) => topPriorities(priorities)[0])).size >= 2, "not everyone cares most about the same thing");
  assert.deepEqual(citizenPriorities(state, state.citizenIds[0]), all[0], "priorities are stable");
});

test("equal service levels keep the old wellbeing; a favourite service counts more", () => {
  const priorities = { food: 1, health: 1, religion: 2, entertainment: 0.5, housing: 1, job: 1, environment: 1, safety: 1, liberty: 1 };
  const weights = needWeights(priorities);
  assert.ok(Math.abs(Object.values(weights).reduce((sum, value) => sum + value, 0) - 1) < 1e-9);
  const flat = { levels: { food: 60, health: 60, religion: 60, entertainment: 60 }, lastVisits: {} };
  assert.ok(Math.abs(weightedWellbeing(flat, priorities) - 60) < 1e-9);
  const godless = { levels: { food: 80, health: 80, religion: 0, entertainment: 80 }, lastVisits: {} };
  const bored = { levels: { food: 80, health: 80, religion: 80, entertainment: 0 }, lastVisits: {} };
  assert.ok(weightedWellbeing(godless, priorities) < weightedWellbeing(bored, priorities), "the devout mind a missing church more");
});

test("happiness weights each applicable category by priority", () => {
  const needs = { levels: { food: 100, health: 100, religion: 100, entertainment: 100 }, lastVisits: {} };
  const satisfaction = categorySatisfaction(needs, 0, null, null);
  assert.equal(satisfaction.housing, undefined, "missing categories are left out");
  const even = Object.fromEntries(happinessCategories.map((category) => [category, 1]));
  assert.equal(weightedHappiness(satisfaction, even), 80);
  assert.ok(weightedHappiness(satisfaction, { ...even, job: 3 }) < 80, "a career-minded citizen minds unemployment more");
});

test("status separates happiness, respect and temporary policy effects", () => {
  const game = island();
  game.place("bank", 0, -80);
  const id = game.getSnapshot().citizenIds[0];
  const before = citizenStatus(game.getSnapshot(), id);
  assert.ok(before.happiness >= 0 && before.happiness <= 100);
  assert.equal(before.cares.length, 2);
  assert.deepEqual(before.temporaryEffects, []);
  assert.equal(game.issueEdict("bribe", id), null);
  const bribed = citizenStatus(game.getSnapshot(), id);
  assert.equal(bribed.happiness, before.happiness, "a bribe buys respect, not happiness");
  assert.ok(bribed.respect > before.respect);
  assert.equal(bribed.temporaryEffects[0].label, "Bribed");
  assert.ok(bribed.temporaryEffects[0].months > 0);
});
