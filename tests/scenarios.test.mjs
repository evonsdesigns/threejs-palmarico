import { test } from "node:test";
import assert from "node:assert/strict";
import { createMapTerrain, mapDefinitions, mapIds } from "../src/logic/maps.ts";
import { defaultScenarioId, findScenario, parseLaunch, scenarios, scenarioStatus, scenarioUrl } from "../src/logic/scenarios.ts";
import { sanJuanTile } from "../src/logic/san-juan.ts";
import { GameState } from "../src/logic/game.ts";
import { parseSetup, setupParams } from "../src/logic/setup.ts";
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

test("launch parsing picks a scenario or map, and shows the start screen until something is chosen", () => {
  assert.equal(parseLaunch("?scenario=old-san-juan-open", false).map, "old-san-juan");
  assert.equal(parseLaunch("?scenario=old-san-juan-open", true).scenario.openEnded, true);
  const byHand = parseLaunch("?normal-start&map=st-thomas&seed=7", true);
  assert.deepEqual([byHand.scenario, byHand.map, byHand.needsMenu], [null, "st-thomas", false]);
  assert.equal(parseLaunch("?normal-start", true).map, "palmarico");
  assert.equal(parseLaunch("?showcase", true).showcase, true);
  assert.equal(parseLaunch("?showcase", false).showcase, false, "development builds only");
  for (const dev of [true, false]) {
    assert.equal(parseLaunch("", dev).needsMenu, true);
    assert.equal(parseLaunch("?scenario=nope", dev).needsMenu, true);
  }
  assert.equal(scenarioUrl("palmarico-open", "http://localhost:5173/?normal-start#x"), "http://localhost:5173/?scenario=palmarico-open#x");
  const setup = parseSetup(new URLSearchParams("map=old-san-juan&seed=5"));
  assert.equal(parseSetup(setupParams(setup)).map, "old-san-juan", "the New island form's choice survives the reload");
  assert.equal(parseSetup(new URLSearchParams("map=atlantis")).map, "palmarico");
});

test("real maps have ore to mine, scattered differently by each seed", () => {
  for (const id of ["old-san-juan", "st-thomas"]) {
    const terrain = createMapTerrain(id, 5);
    assert.ok(terrain.veins.length >= 2, `${id}: ${terrain.veins.length} veins`);
    assert.deepEqual(createMapTerrain(id, 5).veins, terrain.veins);
    assert.notDeepEqual(createMapTerrain(id, 6).veins, terrain.veins);
    assert.deepEqual(createMapTerrain(id, 6).heights, terrain.heights, "the land itself never changes");
  }
});

test("cargo ships reach the harbour on both real maps without touching land", async () => {
  const THREE = await import("three");
  const { Freighters } = await import("../src/scene/ships.ts");
  const { footprintAt, footprintCenter } = await import("../src/logic/grid.ts");
  for (const id of ["old-san-juan", "st-thomas"]) {
    const terrain = createMapTerrain(id);
    const [probe] = mapDefinitions[id].shoreProbes;
    let z = probe.tz * 4;
    while (terrain.heightAt(probe.tx * 4, z) >= 0) z += 4;
    let dock = null;
    for (let ring = 0; ring <= 16 && !dock; ring++) for (let dx = -ring; dx <= ring && !dock; dx++) for (let dz = -ring; dz <= ring && !dock; dz++) {
      const footprint = footprintAt(probe.tx * 4 + dx * 4, z + dz * 4, 6, 4);
      if (!terrain.evaluate(footprint, 0, true).error) dock = { id: 1, type: "dock", rotation: 0, ...footprintCenter(footprint) };
    }
    assert.ok(dock, `${id} has a dock site`);
    const scene = new THREE.Scene();
    const height = (x, zz) => terrain.heightAt(x, zz) ?? -10;
    const freighters = new Freighters(scene, height, terrain.worldSize / 2);
    freighters.sync({ placed: [dock], buildingOperation: [1], lastTrade: { month: 1, exports: 1, imports: 0, airCargo: false, freighter: true } });
    assert.equal(freighters.count, 1, `${id}: a ship can get in`);
    const ship = scene.children[0];
    for (let step = 0; step < 8000 && freighters.count; step++) {
      freighters.update(0.1);
      assert.ok(height(ship.position.x, ship.position.z) < 0, `${id}: ship over land at ${ship.position.x.toFixed(0)}, ${ship.position.z.toFixed(0)}`);
    }
  }
});

test("the default map is unchanged and the Palmarico map is the original island", () => {
  assert.deepEqual(createMapTerrain("palmarico").heights, mapDefinitions.palmarico.create().heights);
  assert.ok(createMapTerrain("palmarico").heightAt(0, 0) > DRY_HEIGHT);
});

test("Old San Juan follows the real harbour", () => {
  const terrain = createMapTerrain("old-san-juan");
  assert.deepEqual(terrain.heights, createMapTerrain("old-san-juan").heights);
  // Places as they sit in the traced aerial view.
  const at = (x, y) => { const { tx, tz } = sanJuanTile(x, y); return terrain.tileType(tx, tz); };
  for (const [name, x, y] of [["old city", 760, 460], ["El Morro", 580, 390], ["La Puntilla", 750, 570], ["Puerta de Tierra", 1250, 510], ["Isla Grande", 1200, 680],
    ["Condado strip", 1700, 578], ["Isla de Cabras", 265, 365], ["Cataño", 700, 1100], ["the port", 1500, 1220], ["Palo Seco sandbar", 425, 785]]) {
    assert.notEqual(at(x, y), "water", `${name} is land`);
  }
  for (const [name, x, y] of [["the Atlantic", 1000, 320], ["the harbour mouth", 430, 420], ["San Juan Bay", 700, 780], ["San Antonio channel", 1250, 578],
    ["Condado lagoon", 1740, 632], ["Palo Seco lagoon", 250, 740], ["Cataño's lake", 430, 1320], ["the inner bay", 1200, 1150]]) {
    assert.equal(at(x, y), "water", `${name} is water`);
  }
  // Everywhere a player can build round the bay can be walked to from the palace.
  const { tx, tz } = mapDefinitions["old-san-juan"].origin;
  const key = (x, z) => (x + terrain.half) * terrain.size + z + terrain.half;
  const seen = new Set([key(tx, tz)]);
  const queue = [[tx, tz]];
  while (queue.length) {
    const [x, z] = queue.pop();
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const type = terrain.tileType(x + dx, z + dz);
      if (type === null || type === "water" || seen.has(key(x + dx, z + dz))) continue;
      seen.add(key(x + dx, z + dz));
      queue.push([x + dx, z + dz]);
    }
  }
  for (const [name, x, y] of [["Santurce", 1800, 780], ["the port", 1500, 1220], ["Cataño", 700, 1100]]) {
    const tile = sanJuanTile(x, y);
    assert.ok(seen.has(key(tile.tx, tile.tz)), `${name} is reachable on foot`);
  }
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
  assert.ok(high(sj, morro.tx, morro.tz) > 12, "El Morro's headland");
  assert.ok(high(sj, cristobal.tx, cristobal.tz) > 10, "San Cristobal's hill");
  // Between the north rim and the bay the ground falls away.
  const palace = mapDefinitions["old-san-juan"].origin;
  assert.ok(high(sj, cristobal.tx, cristobal.tz) - high(sj, palace.tx, palace.tz) > 3);
  // Steep, unbuildable rock appears on the cliffs and summits of both.
  const rock = (terrain) => Array.from(terrain.types).filter((type) => type === 5).length;
  assert.ok(rock(stt) > 100 && rock(sj) > 50);
});
