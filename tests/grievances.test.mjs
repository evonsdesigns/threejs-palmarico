import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState, averageRespect } from "../src/logic/game.ts";
import { citizenStatus } from "../src/logic/citizens.ts";
import { citizenGrievances, expectationMonths, expectations, foundingExpectations, contentAt, grievanceCap, happinessCategories, maxGrievance } from "../src/logic/happiness.ts";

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
  game.setSimulationModifiers({ cancelElections: true });
  for (let month = 0; month < 60; month++) game.advanceMonth();
  const state = game.getSnapshot();
  const statuses = state.citizenIds.map((id) => citizenStatus(state, id));
  assert.ok(statuses.every((status) => status.grievances.some((grievance) => grievance.category === "entertainment")), "everyone misses having anything to do");
  assert.ok(statuses.some((status) => status.grievances.some((grievance) => grievance.category === "religion")), "the devout miss a church");
  assert.ok(statuses.every((status) => status.grievanceAdjustment < 0 && status.grievanceAdjustment >= -grievanceCap));
  assert.ok(state.averageRespect <= before - 15, `respect falls with neglect (${before} → ${state.averageRespect})`);
  assert.ok(state.averageRespect < state.approval, "the headline figure sits below government approval when needs go unmet");
});

test("people expect little of a new island, and everything after six years", () => {
  assert.equal(expectations(0), foundingExpectations);
  assert.ok(expectations(48) < 1 && expectations(48) > expectations(12));
  assert.equal(expectations(expectationMonths), 1);
  assert.equal(expectations(500), 1);
});

test("island approval falls where clinics, churches and entertainment do not cover the people", async () => {
  const { serviceNeglect, neglectPenalty } = await import("../src/logic/citizen-needs.ts");
  const none = serviceNeglect([], [], 60);
  assert.deepEqual(none, { health: neglectPenalty, religion: neglectPenalty, entertainment: neglectPenalty }, "a grown island with nothing loses the lot");
  assert.ok(serviceNeglect([], [], 8).health < neglectPenalty / 2, "a new colony gets time to build");
  const church = serviceNeglect([{ type: "church", x: 0, z: 0 }], [1], 60);
  assert.equal(church.religion, 0, "a staffed church covers sixty people");
  assert.equal(serviceNeglect([{ type: "church", x: 0, z: 0 }], [0], 60).religion, neglectPenalty, "an empty church covers no one");
  assert.ok(serviceNeglect([{ type: "pub", x: 0, z: 0 }], [1], 120).entertainment > 0, "one small pub cannot entertain a big island");

  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "farm", x: 30, z: 60 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", population: 30, money: 100000 });
  const before = game.getSnapshot();
  assert.ok(before.neglect.religion > 0);
  assert.ok(game.place("church", -120, -60));
  const after = game.getSnapshot();
  assert.ok(after.approval > before.approval, "building for the people's needs wins approval back");
});

test("left alone, a growing colony's people turn to protest", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "farm", x: 30, z: 60 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", population: 30, money: 100000 });
  let spot = 0;
  let protest = 0;
  let early = 0;
  for (let month = 0; month < 96; month++) {
    const { election } = game.getSnapshot();
    if (election?.phase === "petition") game.respondElection("hold");
    else if (election?.phase === "ballot" && election.conduct === null) game.respondElection("fair");
    if (month === 24) early = protest;
    for (let guard = 0; guard < 60 && game.shelterShortfall() > 0; guard++, spot++) game.addShack(-300 + (spot % 25) * 12, 120 + Math.floor(spot / 25) * 12);
    game.advanceMonth();
    // The unrest is what matters here, not the vote it loses.
    game.update({ gameOver: null, paused: false });
    protest = Math.max(protest, game.getSnapshot().unrest.protest);
  }
  assert.ok(early < 60, `founders are patient at first (protest ${early})`);
  assert.ok(protest >= 60, `workers talk of a general strike (protest ${protest})`);
});
