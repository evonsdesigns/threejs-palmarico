import assert from "node:assert/strict";
import test from "node:test";
import { foundingProblem, IslandDraft, landAnchor, openSea, parseCustomIsland, terrainOf } from "../src/logic/custom-island.ts";
import { parseLaunch } from "../src/logic/scenarios.ts";
import { parseSetup, setupParams } from "../src/logic/setup.ts";
import { Terrain } from "../src/logic/terrain.ts";
import { createMapTerrain, mapDefinitions } from "../src/logic/maps.ts";

const hold = (draft, brush, x, z, radius, seconds, strength = 1) => {
  draft.begin(brush, x, z);
  for (let t = 0; t < seconds; t += 0.05) draft.dab(x, z, radius, strength, 0.05);
  draft.end();
};
/** A broad, gently domed island: raised, then levelled. */
const plateau = () => {
  const draft = new IslandDraft(openSea(192));
  hold(draft, { tool: "raise" }, 0, 0, 60, 0.7);
  return draft;
};

test("raising the sea floor makes beaches and grass, and digging brings the sea back", () => {
  const draft = plateau();
  const { terrain } = draft;
  assert.equal(terrain.tileType(0, 0), "grass");
  assert.equal(terrain.tileType(-90, -90), "water");
  assert.ok(terrain.types.includes(1), "there is a beach between them");
  hold(draft, { tool: "lower" }, 0, 0, 10, 2);
  assert.equal(terrain.tileType(0, 0), "water");
});

test("steep ground turns to rock and smoothing softens it", () => {
  const draft = plateau();
  hold(draft, { tool: "raise" }, 0, 0, 6, 2);
  const rocks = () => draft.terrain.types.filter((type) => type === 5).length;
  const before = rocks();
  assert.ok(before > 10);
  hold(draft, { tool: "smooth" }, 0, 0, 14, 4);
  assert.ok(rocks() < before);
});

test("level brings the ground to the height where the stroke began", () => {
  const draft = plateau();
  const target = draft.terrain.cornerHeight(0, 0);
  draft.begin({ tool: "level" }, 0, 0);
  for (let i = 0; i < 40; i++) draft.dab(20, 0, 8, 1, 0.05);
  draft.end();
  assert.ok(Math.abs(draft.terrain.cornerHeight(20, 0) - target) < 0.01);
});

test("paint covers land without gaps, never sea, and lasts until the land changes form", () => {
  const draft = plateau();
  draft.begin({ tool: "ground", ground: "jungle" }, -20, 0);
  draft.dab(20, 0, 2, 1, 0.01);
  draft.end();
  for (let x = -20; x < 20; x++) assert.equal(draft.terrain.tileType(x, 0), "jungle");
  hold(draft, { tool: "raise" }, 0, 0, 30, 0.05);
  assert.equal(draft.terrain.tileType(0, 0), "jungle");
  hold(draft, { tool: "ground", ground: "rock" }, -90, -90, 4, 0.05);
  assert.equal(draft.terrain.tileType(-90, -90), "water");
  assert.equal(draft.getSnapshot().canUndo, true);
});

test("each stroke undoes and redoes whole, and a stroke that changes nothing is not kept", () => {
  const draft = new IslandDraft(openSea(192));
  hold(draft, { tool: "ground", ground: "sand" }, 0, 0, 5, 0.1);
  assert.equal(draft.getSnapshot().canUndo, false);
  const sea = draft.terrain.heights.slice();
  hold(draft, { tool: "raise" }, 0, 0, 20, 1);
  const land = draft.terrain.heights.slice();
  draft.undo();
  assert.deepEqual(draft.terrain.heights, sea);
  assert.equal(draft.terrain.tileType(0, 0), "water");
  draft.redo();
  assert.deepEqual(draft.terrain.heights, land);
  assert.equal(draft.getSnapshot().canRedo, false);
});

test("ore and the palace site need dry land, and sink with it", () => {
  const draft = plateau();
  hold(draft, { tool: "ore", ore: "gold" }, -90, -90, 2, 0.05);
  hold(draft, { tool: "start" }, -90, -90, 2, 0.05);
  assert.deepEqual([draft.terrain.veins.length, draft.getSnapshot().start], [0, null]);
  hold(draft, { tool: "ore", ore: "gold" }, 5, 5, 2, 0.2);
  hold(draft, { tool: "start" }, 5, 5, 2, 0.05);
  assert.deepEqual([draft.terrain.veins.length, draft.terrain.veins[0].resource, draft.getSnapshot().start], [1, "gold", { tx: 5, tz: 5 }]);
  hold(draft, { tool: "lower" }, 5, 5, 12, 2);
  assert.deepEqual([draft.terrain.veins.length, draft.getSnapshot().start], [0, null]);
  draft.undo();
  assert.deepEqual([draft.terrain.veins.length, draft.getSnapshot().start], [1, { tx: 5, tz: 5 }]);
  hold(draft, { tool: "ore", ore: "none" }, 5, 5, 1, 0.05);
  assert.equal(draft.terrain.veins.length, 0);
});

test("a drawn island survives saving, and damaged files are refused", () => {
  const draft = plateau();
  draft.setName("Isla Prueba");
  draft.scatterOre(4);
  hold(draft, { tool: "start" }, 2, 3, 1, 0.05);
  const island = parseCustomIsland(JSON.parse(JSON.stringify(draft.createIsland())));
  assert.equal(draft.createIsland().id, island.id, "saving again replaces the same island");
  const terrain = terrainOf(island);
  assert.deepEqual(terrain.types, draft.terrain.types);
  assert.ok(terrain.veins.length > 0);
  assert.ok(terrain.heights.every((height, index) => Math.abs(height - draft.terrain.heights[index]) < 0.006));
  assert.deepEqual([island.name, island.start], ["Isla Prueba", { tx: 2, tz: 3 }]);
  assert.throws(() => parseCustomIsland({ ...island, name: " " }));
  assert.throws(() => parseCustomIsland({ ...island, start: { tx: 200, tz: 0 } }));
  assert.throws(() => parseCustomIsland({ ...island, terrain: { ...island.terrain, heights: [] } }));
});

test("islands without room, shore or open sea are caught before play", () => {
  assert.match(foundingProblem(openSea(192), null), /no land/);
  const all = new Terrain(192);
  all.heights.fill(3);
  all.types.fill(2);
  assert.match(foundingProblem(all, null), /No shore/);
  const good = plateau();
  assert.equal(foundingProblem(good.terrain, null), null);
  assert.equal(foundingProblem(good.terrain, { tx: 10, tz: 10 }), null);
  const lake = new IslandDraft(all.clone());
  hold(lake, { tool: "lower" }, 0, 0, 25, 1);
  assert.match(foundingProblem(lake.terrain, { tx: 30, tz: 0 }), /lake/);
  const islet = new IslandDraft(openSea(192));
  hold(islet, { tool: "raise" }, 0, 0, 14, 0.8);
  assert.notEqual(foundingProblem(islet.terrain, null), null);
});

test("every built-in map passes the same check", () => {
  for (const seed of [1959, 7, 42]) assert.equal(foundingProblem(Terrain.generate(seed), null), null, `seed ${seed}`);
  for (const id of ["old-san-juan", "st-thomas"]) {
    const { origin } = mapDefinitions[id];
    assert.equal(foundingProblem(createMapTerrain(id), { tx: Math.round(origin.tx), tz: Math.round(origin.tz) }), null, id);
  }
  assert.equal(landAnchor(openSea(192)), null);
});

test("the page address opens the editor or plays a drawn island", () => {
  const editor = parseLaunch("?editor&custom=abc", false);
  assert.deepEqual([editor.editor, editor.needsMenu, editor.scenario], [true, false, null]);
  const setup = parseSetup(new URLSearchParams("custom=abc&map=st-thomas"));
  assert.deepEqual([setup.custom, setup.map], ["abc", "palmarico"]);
  assert.equal(parseSetup(setupParams(setup)).custom, "abc");
  assert.equal(parseLaunch("?normal-start&custom=abc", false).needsMenu, false);
});
