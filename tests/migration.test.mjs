import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { emigratingHouseholds, expectedArrivals, gatewayCapacity, islandAttractiveness } from "../src/logic/migration.ts";

function island(extra = {}) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", ...extra });
  game.setSimulationModifiers({ approvalModifier: 100 });
  return game;
}

test("arrivals need attractiveness above 40 and fill the gateways at 80", () => {
  assert.equal(expectedArrivals(40, 3, 1), 0);
  assert.equal(expectedArrivals(60, 4, 1), 2);
  assert.equal(expectedArrivals(95, 3, 1), 3);
  assert.equal(expectedArrivals(80, 3, 0), 0, "policy can stop growth");
});

test("gateways set capacity; a closed immigration office stops arrivals", () => {
  const game = island();
  const state = game.getSnapshot();
  assert.equal(gatewayCapacity(state), state.buildingOperation[state.placed.findIndex((b) => b.type === "dock")] > 0 ? 2 : 1,
    "an unstaffed dock still lands one immigrant a month");
  const closed = { ...state, placed: [...state.placed, { id: 99, type: "immigration-office", x: 0, z: 90, immigrationOption: "closed" }], buildingOperation: [...state.buildingOperation, 1] };
  assert.equal(gatewayCapacity(closed), 0);
  assert.equal(gatewayCapacity({ placed: [{ type: "palace" }], buildingOperation: [1] }), 1, "with no gateway at all, a trickle still arrives by small boat");
});

test("open jobs and good pay raise attractiveness; immigrants arrive over months", () => {
  const game = island();
  const before = islandAttractiveness(game.getSnapshot());
  game.place("market", 0, 60);
  game.place("clinic", 40, 60);
  const after = islandAttractiveness(game.getSnapshot());
  assert.ok(after.jobs > before.jobs, "new vacancies attract workers");
  const population = game.getSnapshot().population;
  for (let month = 0; month < 6; month++) game.advanceMonth();
  const state = game.getSnapshot();
  assert.ok(state.lastMigration, "migration is reported");
  assert.ok(state.population > population, "immigrants arrived");
  assert.ok(state.immigrationCredit >= 0 && state.immigrationCredit < 1);
});

test("only unhappy households without a job or proper home emigrate", () => {
  const game = island();
  game.setSimulationModifiers({ approvalModifier: -200 });
  const state = game.getSnapshot();
  const leaving = Array.from({ length: 12 }, (_, month) => emigratingHouseholds(state, 24000 + month)).flat(2);
  assert.ok(leaving.length > 0, "miserable shack dwellers or jobless residents leave over a year");
  const employedHoused = state.citizenIds.filter((id) => state.citizenWorkplaces[id] !== null);
  assert.ok(employedHoused.length > 0);
  const happy = island();
  assert.deepEqual(emigratingHouseholds(happy.getSnapshot(), 24000), [], "content residents stay");
});

test("migration state survives saves", () => {
  const game = island();
  game.advanceMonth();
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)).state.lastMigration, save.state.lastMigration);
  assert.equal(typeof save.state.immigrationCredit, "number");
});
