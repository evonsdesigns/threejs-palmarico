import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { Terrain } from "../src/logic/terrain.ts";
import { defaultSeed, difficultyMoney, parseSetup, sandboxMoney, setupParams, startingMoney } from "../src/logic/setup.ts";

test("setup parses from the URL with safe defaults and round-trips", () => {
  const defaults = parseSetup(new URLSearchParams("normal-start"));
  assert.deepEqual(defaults, { map: "palmarico", seed: defaultSeed, size: "medium", shape: "varied", terrain: "rolling", minerals: "normal", difficulty: "normal", population: 30, stability: "normal", sandbox: false, explicitDifficulty: false, goal: "open", circumstances: [] });
  const invalid = parseSetup(new URLSearchParams("seed=-4&difficulty=insane&population=7&stability=chaos"));
  assert.equal(invalid.seed, defaultSeed);
  assert.equal(invalid.difficulty, "normal");
  assert.equal(invalid.population, 30);
  assert.equal(invalid.stability, "normal");
  const chosen = { map: "palmarico", seed: 4242, size: "small", shape: "crescent", terrain: "flat", minerals: "scarce", difficulty: "hard", population: 20, stability: "unstable", sandbox: true, goal: "tycoon", circumstances: ["closedShores", "farAway"] };
  assert.deepEqual(parseSetup(setupParams(chosen)), { ...chosen, explicitDifficulty: true });
});

test("starting money follows difficulty and sandbox; development builds start rich unless a difficulty is chosen", () => {
  const hard = parseSetup(new URLSearchParams("difficulty=hard"));
  assert.equal(startingMoney(hard, false, 100000), difficultyMoney.hard);
  assert.equal(startingMoney(hard, true, 100000), difficultyMoney.hard, "an explicit choice wins in development too");
  assert.equal(startingMoney(parseSetup(new URLSearchParams("")), true, 100000), 100000);
  assert.equal(startingMoney(parseSetup(new URLSearchParams("sandbox")), false, 100000), sandboxMoney);
});

test("a chosen starting population founds the island with complete citizens and couples", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", population: 12 });
  const state = game.getSnapshot();
  assert.equal(state.population, 12);
  assert.deepEqual(state.citizenIds, Array.from({ length: 12 }, (_, index) => index + 1));
  for (const id of state.citizenIds) {
    assert.ok(state.citizenProfiles[id] && state.citizenNeeds[id], `citizen ${id} is complete`);
    assert.ok(state.citizenWorkplaces[id] !== undefined && state.citizenSchools[id] !== undefined);
  }
  assert.ok(state.citizenIds.filter((id) => state.citizenProfiles[id].spouseId).length >= 4, "founding couples form among the larger group");
  game.advanceMonth();
  const arrivals = game.getSnapshot().citizenIds.filter((id) => !state.citizenIds.includes(id));
  assert.ok(arrivals.every((id) => id > 12), "new arrivals never reuse a founder's identity");
  assert.throws(() => new GameState().initializeIsland([{ type: "palace", x: 0, z: 0 }, { type: "farm", x: 30, z: 0 }], { population: 0 }), /Invalid starting population/);
});

test("different seeds make different islands", () => {
  const a = Terrain.generate(1, 64);
  const b = Terrain.generate(2, 64);
  assert.notDeepEqual(Array.from(a.heights.slice(0, 200)), Array.from(b.heights.slice(0, 200)));
  assert.deepEqual(Array.from(Terrain.generate(1, 64).heights.slice(0, 200)), Array.from(a.heights.slice(0, 200)), "the same seed repeats");
});
