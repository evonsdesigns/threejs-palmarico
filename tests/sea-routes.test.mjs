import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { chartSea, routeToOpenSea } from "../src/scene/sea-routes.ts";
import { Freighters } from "../src/scene/ships.ts";
import { buildings } from "../src/logic/game.ts";

/** A round island with a long peninsula reaching east, past a dock on the south coast. */
const land = (x, z) => Math.hypot(x, z) < 200 || (x > 0 && x < 420 && Math.abs(z - 120) < 30);
const isWater = (x, z) => !land(x, z);

test("routes out to sea never cross land and end beyond the map", () => {
  const chart = chartSea(isWater, 600);
  const route = routeToOpenSea(chart, { x: 260, z: 40 });
  assert.ok(route, "a lane exists");
  for (let i = 1; i < route.length; i++) {
    const [a, b] = [route[i - 1], route[i]];
    for (let t = 0; t <= 1; t += 0.02) assert.ok(isWater(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t), "the lane stays at sea");
  }
  const end = route.at(-1);
  assert.ok(Math.max(Math.abs(end.x), Math.abs(end.z)) > 600, "it leaves the charted area");
  assert.equal(routeToOpenSea(chartSea((x, z) => Math.hypot(x, z) < 30, 600), { x: 0, z: 0 }), null, "a land-locked pond has no way out");
});

test("freighters steer around a peninsula to reach a dock tucked behind it", () => {
  const scene = new THREE.Scene();
  const freighters = new Freighters(scene, isWater, 500);
  // A dock on the island's east shore, facing east, just south of the peninsula's root.
  const depth = buildings.find((item) => item.id === "dock").tiles[1] * 4;
  const dock = { id: 1, type: "dock", x: 200 - depth / 2 + 2, z: 40, rotation: 1 };
  freighters.sync({ placed: [dock], buildingOperation: [1], lastTrade: { month: 1, exports: 1, imports: 0, airCargo: false, freighter: true } });
  const ship = scene.children[0];
  let onLand = 0;
  for (let step = 0; step < 3000 && freighters.count; step++) {
    freighters.update(0.1);
    if (land(ship.position.x, ship.position.z)) onLand++;
  }
  assert.equal(onLand, 0, "the hull never touches land, in or out");
  assert.equal(freighters.count, 0);
});

test("on generated islands, freighters reach coastal docks without running aground", async () => {
  const { Terrain, islandShapes } = await import("../src/logic/terrain.ts");
  const { GRID_TILE_SIZE } = await import("../src/logic/grid.ts");
  const depth = buildings.find((item) => item.id === "dock").tiles[1] * GRID_TILE_SIZE;
  let checked = 0;
  for (const [seed, shape] of [[1959, "round"], [42, "twin"], [7, "long"], [99, "crescent"], [5, "jagged"]]) {
    assert.ok(islandShapes.includes(shape));
    const terrain = Terrain.generate(seed, 256, { shape });
    const height = (x, z) => terrain.heightAt(x, z) ?? -10;
    const isWater = (x, z) => height(x, z) < -1.5;
    // Walk out from the middle in each compass direction to the first deep water: a dock faces it there.
    for (const rotation of [0, 1, 2, 3]) {
      const fx = Math.round(Math.sin(rotation * Math.PI / 2));
      const fz = Math.round(Math.cos(rotation * Math.PI / 2));
      let r = 0;
      while (r < 520 && !isWater(fx * r, fz * r)) r += 2;
      if (r >= 520) continue;
      const berth = { x: fx * (r + 4), z: fz * (r + 4) };
      const dock = { id: 1, type: "dock", x: berth.x - fx * (depth / 2 + 6), z: berth.z - fz * (depth / 2 + 6), rotation };
      const scene = new THREE.Scene();
      const freighters = new Freighters(scene, isWater, terrain.worldSize / 2);
      freighters.sync({ placed: [dock], buildingOperation: [1], lastTrade: { month: 1, exports: 1, imports: 0, airCargo: false, freighter: true } });
      // A dock in a land-locked lagoon gets no ship at all.
      if (!freighters.count) continue;
      const ship = scene.children[0];
      let aground = 0;
      for (let step = 0; step < 6000 && freighters.count; step++) {
        freighters.update(0.1);
        if (height(ship.position.x, ship.position.z) > -0.5) aground++;
      }
      assert.equal(aground, 0, `${shape} seed ${seed}, dock facing ${rotation}: hull over land`);
      assert.equal(freighters.count, 0);
      checked++;
    }
  }
  assert.ok(checked >= 16, `only ${checked} of 20 coastal docks got a ship`);
});
