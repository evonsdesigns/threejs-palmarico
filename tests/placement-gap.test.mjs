import { test } from "node:test";
import assert from "node:assert/strict";
import { buildingFootprint, placementConflict } from "../src/logic/game.ts";
import { footprintAt, footprintsCrowd, GRID_TILE_SIZE } from "../src/logic/grid.ts";

// A 2×2 country house whose footprint covers tiles 0–1 on both axes.
const house = { type: "country-house", x: 2 * GRID_TILE_SIZE / 2, z: 2 * GRID_TILE_SIZE / 2 };
const at = (type, tileX, tileZ, size) => footprintAt((tileX + size / 2) * GRID_TILE_SIZE, (tileZ + size / 2) * GRID_TILE_SIZE, size, size);

test("footprints crowd when they touch or come within the gap", () => {
  const a = buildingFootprint(house);
  assert.deepEqual(a, { minX: 0, minZ: 0, sizeX: 2, sizeZ: 2 });
  assert.ok(footprintsCrowd(a, at("x", 2, 0, 2), 1), "edge to edge");
  assert.ok(footprintsCrowd(a, at("x", 2, 2, 2), 1), "corner to corner");
  assert.ok(!footprintsCrowd(a, at("x", 3, 0, 2), 1), "one clear tile");
});

test("buildings need a one-tile gap; overlaps are still refused", () => {
  assert.match(placementConflict("country-house", at("x", 1, 1, 2), [house]), /in the way/);
  assert.match(placementConflict("country-house", at("x", 2, 0, 2), [house]), /one-tile gap/);
  assert.match(placementConflict("country-house", at("x", -2, -2, 2), [house]), /one-tile gap/, "diagonal neighbours too");
  assert.equal(placementConflict("country-house", at("x", 3, 0, 2), [house]), null);
  assert.equal(placementConflict("country-house", at("x", 0, 3, 2), [house]), null);
});

test("roads, fountains, statues and substations may stand right beside buildings", () => {
  for (const type of ["road", "small-fountain", "statue", "electric-substation"]) {
    assert.equal(placementConflict(type, at("x", 2, 0, 1), [house]), null, type);
  }
  const road = { type: "road", x: 2.5 * GRID_TILE_SIZE, z: 0.5 * GRID_TILE_SIZE };
  assert.equal(placementConflict("country-house", at("x", 3, 0, 2), [house, road]), null, "a house may sit against a road");
  assert.equal(placementConflict("road", at("x", 2, 0, 1), [road]), null, "roads may cross roads");
  assert.match(placementConflict("road", at("x", 1, 0, 1), [house]), /in the way/);
});
