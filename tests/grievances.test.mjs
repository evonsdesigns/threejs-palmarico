import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState, averageRespect } from "../src/logic/game.ts";
import { citizenStatus } from "../src/logic/citizens.ts";
import { citizenGrievances, contentAt, grievanceCap, happinessCategories, maxGrievance } from "../src/logic/happiness.ts";

const even = Object.fromEntries(happinessCategories.map((category) => [category, 1]));

test("unmet needs become grievances that cost respect, more for what a citizen cares about", () => {
  assert.deepEqual(citizenGrievances({ religion: 60, health: 40, entertainment: 35 }, even), [], "needs that are being met are no grievance");
  const neglected = citizenGrievances({ religion: 0, entertainment: 15, health: 40 }, even);
  assert.deepEqual(neglected.map((grievance) => grievance.category), ["religion", "entertainment"], "worst first, only the unmet ones");
  assert.equal(neglected[0].respect, -maxGrievance, "a need left at zero costs the full grievance");
  const devout = citizenGrievances({ religion: 0 }, { ...even, religion: 1.8 });
  assert.ok(devout[0].respect < neglected[0].respect, "the devout mind a missing church more");
  assert.deepEqual(citizenGrievances({ housing: 25 }, even), [], "a basic home such as a tenement is no grievance");
  assert.equal(citizenGrievances({ housing: 0 }, even)[0].category, "housing", "having no home is");
  assert.equal(citizenGrievances({ environment: 10 }, even)[0].category, "environment", "an ugly or polluted neighbourhood is");
  assert.ok(contentAt <= 35, "a basic clinic or pub (quality 35) counts as being looked after");
});

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }], { construction: "instant" });
  for (let spot = 0; game.shelterShortfall() > 0 && spot < 40; spot++) game.addShack(-150 + (spot % 6) * 12, 90 + Math.floor(spot / 6) * 12);
  return game;
}

test("left without church, clinic or entertainment, citizens grow disgruntled and the headline figure shows it", () => {
  const game = island();
  const start = game.getSnapshot();
  assert.equal(typeof start.averageRespect, "number", "the HUD figure is counted from the start");
  const before = averageRespect(start);
  for (let month = 0; month < 36; month++) game.advanceMonth();
  const state = game.getSnapshot();
  const statuses = state.citizenIds.map((id) => citizenStatus(state, id));
  assert.ok(statuses.every((status) => status.grievances.some((grievance) => grievance.category === "entertainment")), "everyone misses having anything to do");
  assert.ok(statuses.some((status) => status.grievances.some((grievance) => grievance.category === "religion")), "the devout miss a church");
  assert.ok(statuses.every((status) => status.grievanceAdjustment < 0 && status.grievanceAdjustment >= -grievanceCap));
  assert.ok(state.averageRespect <= before - 15, `respect falls with neglect (${before} → ${state.averageRespect})`);
  assert.ok(state.averageRespect < state.approval, "the headline figure sits below government approval when needs go unmet");
});
