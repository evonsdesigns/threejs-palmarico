import { test } from "node:test";
import assert from "node:assert/strict";
import { createMapTerrain, mapDefinitions, mapIds } from "../src/logic/maps.ts";
import { defaultScenarioId, findScenario, parseLaunch, scenarios, scenarioStatus, scenarioUrl } from "../src/logic/scenarios.ts";
import { GameState } from "../src/logic/game.ts";
import { DRY_HEIGHT } from "../src/logic/terrain.ts";

// Is there a valid footprint (per terrain.evaluate) within `ring` tiles of `near`?
function fits(terrain, tiles, rotation, coastal, near, ring) {
  for (let r = 0; r <= ring; r++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
    if (Math.max(Math.abs(dx), Math.abs(dz)) !== r) continue;
    const footprint = { minX: near.tx + dx, minZ: near.tz + dz, sizeX: tiles[0], sizeZ: tiles[1] };
    if (!terrain.evaluate(footprint, rotation, coastal).error) return true;
  }
  return false;
}

// The starting palace, farm, dock and landmarks all have room on the map.
function assertSpawnWorks(mapId) {
  const map = mapDefinitions[mapId];
  const terrain = map.create();
  assert.ok(fits(terrain, [6, 5], 0, false, map.origin, 12), `${mapId} palace`);
  assert.ok(fits(terrain, [4, 3], 0, false, { tx: map.origin.tx + 2, tz: map.origin.tz }, 20), `${mapId} farm`);
  const probe = map.shoreProbes[0];
  if (!probe) return; // The original island keeps the default dock search.
  assert.deepEqual([probe.dx, probe.dz], [0, 1]);
  let steps = 0;
  while ((terrain.heightAt(probe.tx * 4, (probe.tz + steps) * 4) ?? -1) >= 0) steps++;
  assert.ok(steps > 1 && steps < 30, `${mapId}: sea ${steps} tiles south of the palace`);
  assert.ok(fits(terrain, [6, 4], 0, true, { tx: probe.tx, tz: probe.tz + steps }, 16), `${mapId} dock`);
  for (const landmark of map.landmarks) assert.ok(fits(terrain, [4, 4], 0, false, landmark, 14), `${mapId} ${landmark.type}`);
}

const state = (overrides = {}) => ({ population: 8, money: 3000, approval: 50, year: 1950, tourists: 0, ratings: { tourism: 0 }, ...overrides });

test("every scenario names a real map and has unique ids", () => {
  assert.equal(new Set(scenarios.map((scenario) => scenario.id)).size, scenarios.length);
  for (const scenario of scenarios) assert.ok(mapIds.includes(scenario.map), scenario.id);
  assert.ok(findScenario(defaultScenarioId));
  assert.ok(scenarios.some((scenario) => scenario.mode === "open" && scenario.map === "old-san-juan"));
  assert.ok(scenarios.some((scenario) => scenario.mode === "scenario" && scenario.map === "old-san-juan"));
  for (const mapId of mapIds) {
    assert.ok(scenarios.some((scenario) => scenario.mode === "open" && scenario.map === mapId), `${mapId} has an open game`);
    assert.ok(scenarios.some((scenario) => scenario.mode === "scenario" && scenario.map === mapId), `${mapId} has a scenario`);
  }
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

test("Old San Juan is a deterministic islet: Atlantic to the north, land cut off at the east, south and west edges", () => {
  const a = createMapTerrain("old-san-juan");
  const b = createMapTerrain("old-san-juan");
  assert.deepEqual(a.heights, b.heights);
  assert.deepEqual(a.types, b.types);
  assert.equal(a.size, 256);
  const edge = (fn) => { let land = 0; for (let i = -a.half; i < a.half; i++) if (fn(i) !== "water") land++; return land; };
  assert.equal(edge((i) => a.tileType(i, -a.half)), 0, "north edge is open ocean");
  assert.ok(edge((i) => a.tileType(a.half - 1, i)) > 10, "Puerta de Tierra and the shore run off the east edge");
  assert.ok(edge((i) => a.tileType(i, a.half - 1)) > 100, "the mainland across the bay runs off the south edge");
  assert.ok(edge((i) => a.tileType(-a.half, i)) > 10, "the west shore runs off the west edge");
  let land = 0;
  let buildable = 0;
  for (let z = -a.half; z < a.half; z++) for (let x = -a.half; x < a.half; x++) {
    const type = a.tileType(x, z);
    if (type !== "water") land++;
    if (type === "grass" || type === "dirt") buildable++;
  }
  assert.ok(land > 5000 && land < 40000, `land ${land}`);
  assert.ok(buildable > 3000, `buildable ${buildable}`);
  // Cliffs along the Atlantic side: some rock tiles exist.
  assert.ok(Array.from(a.types).some((type) => type === 5));
  // The old city lies on a north-west to south-east diagonal: El Morro is north-west of San Cristobal.
  const [morro, cristobal] = mapDefinitions["old-san-juan"].landmarks;
  assert.ok(morro.tx < cristobal.tx && morro.tz < cristobal.tz);
});

test("every map has room for the palace, the dock and its landmarks near their places", () => {
  for (const mapId of mapIds) assertSpawnWorks(mapId);
});

test("St. Thomas is a long island cut off at its east and west ends, with a harbour, Magens Bay and offshore islands", () => {
  const terrain = createMapTerrain("st-thomas");
  assert.deepEqual(terrain.heights, mapDefinitions["st-thomas"].create().heights);
  const edge = (fn) => { let land = 0; for (let i = -terrain.half; i < terrain.half; i++) if (fn(i) !== "water") land++; return land; };
  assert.ok(edge((i) => terrain.tileType(-terrain.half, i)) > 40, "the island runs off the west edge");
  assert.ok(edge((i) => terrain.tileType(terrain.half - 1, i)) > 40, "and off the east edge");
  assert.equal(edge((i) => terrain.tileType(i, -terrain.half)), 0, "open sea to the north");
  assert.equal(edge((i) => terrain.tileType(i, terrain.half - 1)), 0, "and to the south");
  // Magens Bay: sea well inland on the north coast, between land to either side.
  assert.equal(terrain.tileType(-3, -45), "water");
  assert.notEqual(terrain.tileType(-40, -45), "water");
  assert.notEqual(terrain.tileType(40, -45), "water");
  // Charlotte Amalie's harbour: sea in the south-centre, land at the same latitude to either side.
  assert.equal(terrain.tileType(-8, 2), "water");
  assert.notEqual(terrain.tileType(-60, 2), "water");
  assert.notEqual(terrain.tileType(50, 2), "water");
  // A mountain spine, steep rock somewhere, and Water Island to the south.
  assert.ok(Math.max(...terrain.heights) > 18);
  assert.ok(Array.from(terrain.types).some((type) => type === 5));
  assert.notEqual(terrain.tileType(-40, 84), "water");
  let buildable = 0;
  for (let z = -terrain.half; z < terrain.half; z++) for (let x = -terrain.half; x < terrain.half; x++) {
    const type = terrain.tileType(x, z);
    if (type === "grass" || type === "dirt") buildable++;
  }
  assert.ok(buildable > 4000, `buildable ${buildable}`);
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

test("the real islands' hills are there: St. Thomas has mountains behind the town, Old San Juan a high north rim over a low bay shore", () => {
  const stt = createMapTerrain("st-thomas");
  const high = (terrain, tx, tz) => terrain.heightAt(tx * 4 + 2, tz * 4 + 2);
  assert.ok(high(stt, -42, -24) > 26, "Crown Mountain");
  assert.ok(high(stt, -8, -31) > 20, "Mountain Top");
  assert.ok(high(stt, 44, -22) > 18, "Signal Hill");
  assert.ok(high(stt, -4, -4) < 4, "the waterfront stays low");
  assert.ok(high(stt, -42, -24) - high(stt, -40, 4) > 15, "mountains rise steeply behind the harbour hills");
  const sj = createMapTerrain("old-san-juan");
  const [morro, cristobal] = mapDefinitions["old-san-juan"].landmarks;
  assert.ok(high(sj, morro.tx, morro.tz) > 15, "El Morro's headland");
  assert.ok(high(sj, cristobal.tx, cristobal.tz) > 10, "San Cristobal's hill");
  // Between the north rim and the bay the ground falls away.
  const palace = mapDefinitions["old-san-juan"].origin;
  assert.ok(high(sj, cristobal.tx, cristobal.tz) - high(sj, palace.tx, palace.tz) > 3);
  // Steep, unbuildable rock appears on the cliffs and summits of both.
  const rock = (terrain) => Array.from(terrain.types).filter((type) => type === 5).length;
  assert.ok(rock(stt) > 100 && rock(sj) > 50);
});
