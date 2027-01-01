import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { Terrain } from "../src/logic/terrain.ts";
import { defaultSeed, difficultyMoney, parseSetup, sandboxMoney, setupParams, startingMoney } from "../src/logic/setup.ts";

test("setup parses from the URL with safe defaults and round-trips", () => {
  const defaults = parseSetup(new URLSearchParams("normal-start"));
  assert.deepEqual(defaults, { map: "palmarico", seed: defaultSeed, size: "medium", shape: "varied", terrain: "rolling", minerals: "normal", vegetation: 3, water: 3, events: 2, years: 20, difficulty: "normal", population: 30, stability: "normal", sandbox: false, explicitDifficulty: false, goal: "open", circumstances: [] });
  const invalid = parseSetup(new URLSearchParams("seed=-4&difficulty=insane&population=7&stability=chaos"));
  assert.equal(invalid.seed, defaultSeed);
  assert.equal(invalid.difficulty, "normal");
  assert.equal(invalid.population, 30);
  assert.equal(invalid.stability, "normal");
  const chosen = { map: "palmarico", seed: 4242, size: "small", shape: "crescent", terrain: "flat", minerals: "scarce", vegetation: 1, water: 5, events: 4, years: 70, difficulty: "hard", population: 20, stability: "unstable", sandbox: true, goal: "tycoon", circumstances: ["closedShores", "farAway"] };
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

test("vegetation, water, random events and game length travel in the URL and shape the land and the reign", async () => {
  const { setupDifficulty, setupRules } = await import("../src/logic/setup.ts");
  const { reckoningYear } = await import("../src/logic/rules.ts");
  const { newWeather } = await import("../src/logic/weather.ts");
  const usual = parseSetup(new URLSearchParams(""));
  assert.deepEqual([usual.vegetation, usual.water, usual.events, usual.years], [3, 3, 2, 20]);
  assert.equal(setupDifficulty(usual), 100);
  const chosen = { ...usual, vegetation: 5, water: 1, events: 0, years: 50 };
  const parsed = parseSetup(setupParams(chosen));
  assert.deepEqual([parsed.vegetation, parsed.water, parsed.events, parsed.years], [5, 1, 0, 50]);
  assert.equal(parseSetup(new URLSearchParams("vegetation=9&events=0&years=7")).vegetation, 3);
  assert.equal(reckoningYear(setupRules(parsed)), 2000);
  assert.equal(reckoningYear({}), 1970);
  const tiles = (terrain, type) => terrain.types.filter((value) => value === type).length;
  const island = (options) => Terrain.generate(1959, 192, options);
  assert.deepEqual(Array.from(island({ vegetation: 3, water: 3 }).types), Array.from(island({}).types), "the middle stops are the usual island");
  assert.ok(tiles(island({ vegetation: 5 }), 3) > tiles(island({}), 3) * 1.3 && tiles(island({ vegetation: 1 }), 3) < tiles(island({}), 3) * 0.7, "jungle follows the vegetation pin");
  assert.ok(tiles(island({ water: 5 }), 0) > tiles(island({}), 0) && tiles(island({ water: 1 }), 0) < tiles(island({}), 0), "the sea follows the water pin");
  const fronts = (events) => Array.from({ length: 600 }, (_, month) => newWeather({ weather: null, weatherSeed: 5, rules: { events } }, 1951 * 12 + month, 1950 * 12)).filter(Boolean).length;
  assert.equal(fronts(0), 0);
  assert.ok(fronts(5) > fronts(2) && fronts(2) > fronts(1));
});

test("every size, water level and elevation leaves room to found a town", async () => {
  const { foundingProblem } = await import("../src/logic/custom-island.ts");
  for (const size of [160, 224, 288]) for (const water of [1, 5]) for (const style of ["flat", "mountainous"]) for (const seed of [1959, 42]) {
    assert.equal(foundingProblem(Terrain.generate(seed, size, { water, style, vegetation: 5 }), null), null, `${size} ${water} ${style} ${seed}`);
  }
});
