import { test } from "node:test";
import assert from "node:assert/strict";
import { createMapTerrain, mapDefinitions, mapIds } from "../src/logic/maps.ts";
import { defaultScenarioId, findScenario, parseLaunch, scenarios, scenarioStatus, scenarioUrl } from "../src/logic/scenarios.ts";
import { GameState } from "../src/logic/game.ts";
import { DRY_HEIGHT } from "../src/logic/terrain.ts";

const state = (overrides = {}) => ({ population: 8, money: 3000, approval: 50, year: 1950, tourists: 0, ratings: { tourism: 0 }, ...overrides });

test("every scenario names a real map and has unique ids", () => {
  assert.equal(new Set(scenarios.map((scenario) => scenario.id)).size, scenarios.length);
  for (const scenario of scenarios) assert.ok(mapIds.includes(scenario.map), scenario.id);
  assert.ok(findScenario(defaultScenarioId));
  assert.ok(scenarios.some((scenario) => scenario.mode === "open" && scenario.map === "old-san-juan"));
  assert.ok(scenarios.some((scenario) => scenario.mode === "scenario" && scenario.map === "old-san-juan"));
  for (const scenario of scenarios.filter((item) => item.mode === "open")) assert.equal(scenario.openEnded, true);
});

test("launch parsing picks a scenario, keeps ?normal-start, and shows the picker in production", () => {
  assert.equal(parseLaunch("?scenario=old-san-juan-open", false).scenario.map, "old-san-juan");
  assert.equal(parseLaunch("?scenario=old-san-juan-open", true).showcase, false);
  assert.equal(parseLaunch("?normal-start", true).scenario.id, defaultScenarioId);
  assert.equal(parseLaunch("?normal-start", true).needsMenu, false);
  assert.equal(parseLaunch("", true).showcase, true);
  assert.equal(parseLaunch("", true).needsMenu, false);
  assert.equal(parseLaunch("", false).needsMenu, true);
  assert.equal(parseLaunch("?scenario=nope", false).needsMenu, true);
  assert.equal(scenarioUrl("palmarico-open", "http://localhost:5173/?normal-start#x"), "http://localhost:5173/?scenario=palmarico-open#x");
});

test("the default map is unchanged and the Palmarico map is the original island", () => {
  assert.deepEqual(createMapTerrain("palmarico").heights, mapDefinitions.palmarico.create().heights);
  assert.ok(createMapTerrain("palmarico").heightAt(0, 0) > DRY_HEIGHT);
});

test("Old San Juan is a deterministic islet with sea on every side and buildable ground", () => {
  const a = createMapTerrain("old-san-juan");
  const b = createMapTerrain("old-san-juan");
  assert.deepEqual(a.heights, b.heights);
  assert.deepEqual(a.types, b.types);
  assert.equal(a.size, 256);
  // Open sea along the whole map edge, so the islet never touches the border.
  for (let i = -a.half; i < a.half; i++) {
    for (const [x, z] of [[i, -a.half], [i, a.half - 1], [-a.half, i], [a.half - 1, i]]) assert.equal(a.tileType(x, z), "water", `${x},${z}`);
  }
  let land = 0;
  let buildable = 0;
  for (let z = -a.half; z < a.half; z++) for (let x = -a.half; x < a.half; x++) {
    const type = a.tileType(x, z);
    if (type !== "water") land++;
    if (type === "grass" || type === "dirt") buildable++;
  }
  assert.ok(land > 2500 && land < 12000, `land ${land}`);
  assert.ok(buildable > 1500, `buildable ${buildable}`);
  // Cliffs on the Atlantic side: some rock tiles exist.
  assert.ok(Array.from(a.types).some((type) => type === 5));
});

test("Old San Juan's spawn point is dry, flat enough, and the bay lies to its south", () => {
  const map = mapDefinitions["old-san-juan"];
  const terrain = map.create();
  const x = (map.origin.tx + 3) * 4;
  const z = (map.origin.tz + 2.5) * 4;
  assert.ok(terrain.heightAt(x, z) > DRY_HEIGHT);
  const probe = map.shoreProbes[0];
  assert.deepEqual([probe.dx, probe.dz], [0, 1]);
  let steps = 0;
  while ((terrain.heightAt(probe.tx * 4, (probe.tz + steps) * 4) ?? -1) >= 0) steps++;
  assert.ok(steps > 1 && steps < 25, `shore ${steps} tiles away`);
  assert.equal(map.landmarks.length, 2);
  for (const landmark of map.landmarks) assert.ok(terrain.heightAt(landmark.tx * 4 + 8, landmark.tz * 4 + 8) !== null);
});

test("objectives are checked against the game, and a deadline marks them missed", () => {
  const heritage = findScenario("old-san-juan-heritage");
  assert.equal(scenarioStatus(heritage, state()), "playing");
  assert.equal(scenarioStatus(heritage, state({ year: 1966 })), "missed");
  const done = state({ population: 70, money: 25000, approval: 65, tourists: 25 });
  assert.equal(scenarioStatus(heritage, done), "won");
  assert.equal(scenarioStatus(heritage, { ...done, year: 1970 }), "won");
  assert.equal(scenarioStatus(findScenario("palmarico-open"), state({ year: 3000 })), "playing");
});

test("open games ignore game-over conditions and normal games keep them", () => {
  for (const [open, expected] of [[true, null], [false, "The military has staged a coup."]]) {
    const game = new GameState();
    game.setOpenEnded(open);
    game.update({ gameOver: "The military has staged a coup.", paused: true, notice: "The military has staged a coup." });
    assert.equal(game.getSnapshot().gameOver, expected);
    assert.equal(game.getSnapshot().paused, !open);
  }
});

test("historic landmarks can be pre-placed, and nothing else", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { landmarks: [{ type: "colonial-fort", x: 100, z: 100 }] });
  assert.equal(game.getSnapshot().placed.at(-1).type, "colonial-fort");
  assert.throws(() => new GameState().initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { landmarks: [{ type: "house", x: 100, z: 100 }] }), /landmarks/);
});
