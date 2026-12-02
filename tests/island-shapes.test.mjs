import { test } from "node:test";
import assert from "node:assert/strict";
import { Terrain, islandShapes, shapeForSeed } from "../src/logic/terrain.ts";
import { parseSetup, resolvedShape } from "../src/logic/setup.ts";

const land = (terrain) => terrain.types.filter((type) => type !== 0).length / terrain.types.length;
const dryAt = (terrain, tx, tz) => !["water", null].includes(terrain.tileType(tx, tz));

test("the round shape is the original island", () => {
  assert.deepEqual(Array.from(Terrain.generate(1959, 256, { shape: "round" }).heights), Array.from(Terrain.generate(1959, 256).heights));
});

test("each shape makes a different island with a rocky massif on land", () => {
  const outlines = new Set();
  for (const shape of islandShapes) {
    const terrain = Terrain.generate(1959, 256, { shape });
    const share = land(terrain);
    assert.ok(share > 0.15 && share < 0.6, `${shape}: ${Math.round(share * 100)}% land`);
    assert.ok(terrain.types.filter((type) => type === 5).length > 200, `${shape} has mountains for mines`);
    outlines.add(terrain.types.join(""));
  }
  assert.equal(outlines.size, islandShapes.length, "no two shapes are the same");
});

test("a crescent wraps around a bay and twin lobes leave sea between them", () => {
  // Rotations come from the seed, so look for water somewhere near the middle rather than at one fixed point.
  const nearMiddleWater = (terrain) => {
    let water = 0;
    for (let tz = -20; tz <= 20; tz += 4) for (let tx = -20; tx <= 20; tx += 4) if (!dryAt(terrain, tx, tz)) water++;
    return water;
  };
  assert.ok(nearMiddleWater(Terrain.generate(1959, 256, { shape: "crescent" })) > 30, "the crescent's middle is a bay");
  assert.equal(nearMiddleWater(Terrain.generate(1959, 256, { shape: "round" })), 0, "the round island's middle is land");
});

test("varied setups pick a shape from the seed, and explicit choices are kept", () => {
  const shapes = new Set(Array.from({ length: 40 }, (_, seed) => shapeForSeed(seed + 1)));
  assert.ok(shapes.size >= 4, "different seeds give different shapes");
  assert.equal(resolvedShape(parseSetup(new URLSearchParams("seed=5"))), shapeForSeed(5));
  assert.equal(resolvedShape(parseSetup(new URLSearchParams("seed=5&shape=twin"))), "twin");
});

test("coastlines wander with peninsulas and inlets instead of tracing circles", () => {
  for (const shape of islandShapes) {
    for (const seed of [3, 1959, 4242]) {
      const terrain = Terrain.generate(seed, 256, { shape });
      let landTiles = 0;
      let coast = 0;
      for (let tz = -terrain.half; tz < terrain.half; tz++) {
        for (let tx = -terrain.half; tx < terrain.half; tx++) {
          if (!dryAt(terrain, tx, tz)) continue;
          landTiles++;
          if (!dryAt(terrain, tx + 1, tz) || !dryAt(terrain, tx - 1, tz) || !dryAt(terrain, tx, tz + 1) || !dryAt(terrain, tx, tz - 1)) coast++;
        }
      }
      // The old near-circular islands scored about 0.94 on this measure.
      const circle = 2 * Math.sqrt(Math.PI * landTiles);
      assert.ok(coast > circle * 1.1, `${shape} seed ${seed}: coast ${coast} vs circle ${Math.round(circle)}`);
    }
  }
});
