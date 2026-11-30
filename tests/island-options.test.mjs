import { test } from "node:test";
import assert from "node:assert/strict";
import { Terrain } from "../src/logic/terrain.ts";
import { islandSizeOf, islandSizeTiles, parseSetup, setupParams } from "../src/logic/setup.ts";

test("island size, terrain and minerals travel in the setup URL with safe defaults", () => {
  const defaults = parseSetup(new URLSearchParams(""));
  assert.equal(defaults.size, "medium");
  assert.equal(defaults.terrain, "rolling");
  assert.equal(defaults.minerals, "normal");
  const odd = parseSetup(new URLSearchParams("size=huge&terrain=lava&minerals=all"));
  assert.deepEqual([odd.size, odd.terrain, odd.minerals], ["medium", "rolling", "normal"]);
  const chosen = { ...defaults, seed: 42, size: "large", terrain: "mountainous", minerals: "rich" };
  const parsed = parseSetup(setupParams(chosen));
  assert.deepEqual([parsed.seed, parsed.size, parsed.terrain, parsed.minerals], [42, "large", "mountainous", "rich"]);
  assert.equal(islandSizeOf(islandSizeTiles.small), "small");
  assert.equal(islandSizeOf(100), null);
});

test("the default island is unchanged; sizes scale the map and keep its landmarks", () => {
  const medium = Terrain.generate(1959, 256);
  assert.deepEqual(Array.from(Terrain.generate(1959, 256, { style: "rolling", minerals: "normal" }).heights), Array.from(medium.heights));
  for (const size of Object.values(islandSizeTiles)) {
    const terrain = Terrain.generate(1959, size);
    assert.equal(terrain.size, size);
    // The north-western massif scales with the island.
    const peak = terrain.heightAt(-58 * size / 256 * 4, -52 * size / 256 * 4);
    assert.ok(peak > 20, `${size}: massif peak ${peak}`);
  }
});

test("terrain styles change the relief and minerals change how many veins there are", () => {
  const top = (terrain) => Math.max(...terrain.heights);
  const rock = (terrain) => terrain.types.filter((type) => type === 5).length;
  const flat = Terrain.generate(1959, 256, { style: "flat" });
  const rolling = Terrain.generate(1959, 256);
  const mountainous = Terrain.generate(1959, 256, { style: "mountainous" });
  assert.ok(top(flat) < top(rolling) && top(rolling) < top(mountainous));
  assert.ok(rock(flat) < rock(rolling) && rock(rolling) < rock(mountainous));
  const veins = (minerals) => Terrain.generate(1959, 256, { minerals }).veins.length;
  assert.ok(veins("scarce") < veins("normal") && veins("normal") < veins("rich"));
});
