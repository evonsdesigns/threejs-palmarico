import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { chartSea, routeToOpenSea } from "../src/scene/sea-routes.ts";
import { Freighters } from "../src/scene/ships.ts";
import { buildings } from "../src/logic/game.ts";

/** Whether a world point lies on a dock's 24 × 16 footprint. */
function onDock(dock, x, z) {
  const rotation = dock.rotation ?? 0;
  const fx = Math.sin(rotation * Math.PI / 2);
  const fz = Math.cos(rotation * Math.PI / 2);
  const dx = x - dock.x;
  const dz = z - dock.z;
  return Math.abs(dx * fx + dz * fz) < 8 && Math.abs(dx * fz - dz * fx) < 12;
}

/** Whether a dock-footprint corner pokes into the hull at its pose (catches the dock's edge between hull samples). */
function dockInHull(dock, ship) {
  const rotation = dock.rotation ?? 0;
  const fx = Math.sin(rotation * Math.PI / 2);
  const fz = Math.cos(rotation * Math.PI / 2);
  const local = (x, z) => ship.worldToLocal(new THREE.Vector3(x, ship.position.y, z));
  for (const [a, b] of [[8, 12], [8, -12], [-8, 12], [-8, -12], [8, 0], [-8, 0], [0, 12], [0, -12]]) {
    const p = local(dock.x + fx * a + fz * b, dock.z + fz * a - fx * b);
    if (Math.abs(p.x) < 2.5 && Math.abs(p.z) < 12) return true;
  }
  return false;
}

/** Bow, stern, both beams and the quarters of a 24 × 5 freighter at its current pose. */
function hullPoints(ship) {
  const points = [];
  for (const [x, z] of [[0, 12], [0, -12], [2.5, 0], [-2.5, 0], [2.5, 8], [-2.5, 8], [2.5, -8], [-2.5, -8], [0, 0]]) {
    points.push(ship.localToWorld(new THREE.Vector3(x, 0, z)));
  }
  return points;
}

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
  const freighters = new Freighters(scene, (x, z) => land(x, z) ? 3 : -10, 500);
  // A dock on the island's east shore, facing east, just south of the peninsula's root.
  const depth = buildings.find((item) => item.id === "dock").tiles[1] * 4;
  const dock = { id: 1, type: "dock", x: 200 - depth / 2 + 2, z: 40, rotation: 1 };
  freighters.sync({ placed: [dock], buildingOperation: [1], lastTrade: { month: 1, exports: 1, imports: 0, airCargo: false, freighter: true } });
  const ship = scene.children[0];
  let onLand = 0;
  for (let step = 0; step < 3000 && freighters.count; step++) {
    freighters.update(0.1);
    ship.updateMatrixWorld();
    if (hullPoints(ship).some((p) => land(p.x, p.z))) onLand++;
  }
  assert.equal(onLand, 0, "the hull never touches land, in or out");
  assert.equal(freighters.count, 0);
});

test("on generated islands, freighters reach every legal dock without any part of the hull over land", async () => {
  const { Terrain, islandShapes } = await import("../src/logic/terrain.ts");
  const { footprintAt, footprintCenter, rotatedTiles } = await import("../src/logic/grid.ts");
  const dockTiles = buildings.find((item) => item.id === "dock").tiles;
  let checked = 0;
  let served = 0;
  for (const [seed, shape] of [[1959, "round"], [42, "twin"], [7, "long"], [99, "crescent"], [5, "jagged"]]) {
    assert.ok(islandShapes.includes(shape));
    const terrain = Terrain.generate(seed, 256, { shape });
    const height = (x, z) => terrain.heightAt(x, z) ?? -10;
    // Walk out from the middle along several bearings to the first spot the game itself
    // would accept a Dock facing the sea (back on dry land, front over water).
    for (let bearing = 0; bearing < 8; bearing++) {
      const angle = bearing * Math.PI / 4 + 0.3;
      let dock = null;
      for (let r = 0; r < 520 && !dock; r += 4) {
        const x = Math.cos(angle) * r;
        const z = Math.sin(angle) * r;
        for (const rotation of [0, 1, 2, 3]) {
          const footprint = footprintAt(x, z, ...rotatedTiles(dockTiles, rotation));
          if (terrain.evaluate(footprint, rotation, true).error) continue;
          const centre = footprintCenter(footprint);
          dock = { id: 1, type: "dock", x: centre.x, z: centre.z, rotation };
          break;
        }
      }
      if (!dock) continue;
      checked++;
      const scene = new THREE.Scene();
      const freighters = new Freighters(scene, height, terrain.worldSize / 2);
      freighters.sync({ placed: [dock], buildingOperation: [1], lastTrade: { month: 1, exports: 1, imports: 0, airCargo: false, freighter: true } });
      // A dock in a land-locked lagoon gets no ship at all.
      if (!freighters.count) continue;
      served++;
      const ship = scene.children[0];
      let aground = 0;
      let struck = 0;
      let still = 0;
      let last = ship.position.clone();
      let lastHeading = null;
      let moored = false;
      for (let step = 0; step < 8000 && freighters.count; step++) {
        freighters.update(0.1);
        if (!ship.visible) continue;
        ship.updateMatrixWorld();
        // Any part of the hull over ground above the waterline is aground.
        if (hullPoints(ship).some((p) => height(p.x, p.z) > 0)) aground++;
        if (hullPoints(ship).some((p) => onDock(dock, p.x, p.z)) || dockInHull(dock, ship)) struck++;
        // Moored (not moving): the hull lies parallel to the dock's sea edge.
        // (A ship pivoting in open water also stands still, but its heading keeps changing.)
        const heading = new THREE.Vector3(0, 0, 1).applyQuaternion(ship.quaternion).setY(0).normalize();
        const steady = lastHeading && heading.dot(lastHeading) > 0.99999;
        lastHeading = heading;
        // Ships stay moored for seconds; a pivot never holds one heading that long.
        if (Math.hypot(ship.position.x - last.x, ship.position.z - last.z) < 1e-6 && steady) still++;
        else still = 0;
        if (still > 20) {
          const front = new THREE.Vector3(Math.sin(dock.rotation * Math.PI / 2), 0, Math.cos(dock.rotation * Math.PI / 2));
          assert.ok(Math.abs(heading.dot(front)) < 0.06, `${shape} seed ${seed}: moored ship lines up with the dock`);
          moored = true;
        }
        last = ship.position.clone();
      }
      assert.equal(aground, 0, `${shape} seed ${seed}, dock at (${dock.x}, ${dock.z}) facing ${dock.rotation}: hull over land`);
      assert.equal(struck, 0, `${shape} seed ${seed}, dock at (${dock.x}, ${dock.z}): hull ran into the dock`);
      assert.ok(moored, "the ship moored");
      assert.equal(freighters.count, 0);
    }
  }
  assert.ok(checked >= 20, `${checked} legal docks found`);
  assert.ok(served >= checked * 0.85, `only ${served} of ${checked} legal docks got a ship`);
});

test("cargo ships never meet: one waits at sea until the lanes and berth are clear", () => {
  const scene = new THREE.Scene();
  // Open sea east of x = 40; two docks side by side on that shore.
  const freighters = new Freighters(scene, (x) => x > 40 ? -10 : 2, 400);
  const docks = [{ id: 1, type: "dock", x: 34, z: 0, rotation: 1 }, { id: 2, type: "dock", x: 34, z: 40, rotation: 1 }];
  const call = (month) => freighters.sync({ placed: docks, buildingOperation: [1, 1], lastTrade: { month, exports: 1, imports: 0, airCargo: false, freighter: true } });
  call(1);
  call(2);
  assert.equal(freighters.count, 2, "ships already on their way collect the next sale too");
  // The next freighters are sent while the first are still at their berths, loading.
  const loading = () => [1, 2].every((id) => !freighters.callersAt(id).some((caller) => caller.loaded === 0));
  for (let i = 0; i < 4000 && !loading(); i++) freighters.update(0.1);
  call(3);
  assert.ok(freighters.count >= 3, `${freighters.count} ships about at once`);
  const ships = scene.children.filter((child) => child.isGroup || child.type === "Group");
  let meetings = 0;
  for (let step = 0; step < 12000 && freighters.count; step++) {
    freighters.update(0.1);
    const visible = ships.filter((ship) => ship.visible && ship.parent);
    for (const ship of visible) ship.updateMatrixWorld();
    for (let a = 0; a < visible.length; a++) {
      for (let b = a + 1; b < visible.length; b++) {
        // Hull outlines (24 × 5) must never overlap.
        const inside = hullPoints(visible[a]).some((p) => {
          const local = visible[b].worldToLocal(p.clone());
          return Math.abs(local.x) < 2.5 && Math.abs(local.z) < 12;
        });
        if (inside) meetings++;
      }
    }
  }
  assert.equal(meetings, 0, "no two hulls ever overlap");
  assert.equal(freighters.count, 0, "every ship got its turn and sailed away");
});

test("a dock in a notch: the ship comes straight in, turns to line up and eases sideways onto the berth", () => {
  // Shore at x = 40 with headlands 26 units either side of the dock reaching 50 units out to sea.
  const land = (x, z) => x < 40 || (x < 90 && Math.abs(z) > 26 && Math.abs(z) < 60);
  const height = (x, z) => land(x, z) ? 2 : -6;
  const dock = { id: 1, type: "dock", x: 34, z: 0, rotation: 1 };
  const scene = new THREE.Scene();
  const freighters = new Freighters(scene, height, 400);
  freighters.sync({ placed: [dock], buildingOperation: [1], lastTrade: { month: 1, exports: 1, imports: 0, airCargo: false, freighter: true } });
  assert.equal(freighters.count, 1, "the notched dock still gets a ship");
  const ship = scene.children[0];
  let aground = 0;
  let struck = 0;
  let alignedStill = 0;
  let last = null;
  let lastHeading = null;
  for (let step = 0; step < 8000 && freighters.count; step++) {
    freighters.update(0.1);
    if (!ship.visible) continue;
    ship.updateMatrixWorld();
    if (hullPoints(ship).some((p) => land(p.x, p.z))) aground++;
    if (hullPoints(ship).some((p) => onDock(dock, p.x, p.z)) || dockInHull(dock, ship)) struck++;
    const heading = new THREE.Vector3(0, 0, 1).applyQuaternion(ship.quaternion).setY(0).normalize();
    if (last && Math.hypot(ship.position.x - last.x, ship.position.z - last.z) < 1e-6 && heading.dot(lastHeading) > 0.99999 && Math.abs(heading.x) < 0.06) alignedStill++;
    last = ship.position.clone();
    lastHeading = heading;
  }
  assert.equal(aground, 0, "the hull never touches the headlands or the shore");
  assert.equal(struck, 0, "the hull never touches the dock");
  assert.ok(alignedStill > 20, "it moors lying parallel to the dock");
  assert.equal(freighters.count, 0);
});

test("the way to a dock is worked out a little at a time, and kept while nothing is built across it", () => {
  const freighters = new Freighters(new THREE.Scene(), (x, z) => z < 0 ? 3 : -10, 200);
  const dock = { id: 1, type: "dock", x: 0, z: 4, rotation: 0 };
  const state = { placed: [dock], buildingOperation: [1], lastTrade: null, tourismFlow: { arrivals: [], departures: [], visits: [] }, visitors: [] };
  freighters.sync(state);
  let frames = 0;
  while (freighters.planning.size && frames < 2000) { freighters.update(0); frames++; }
  const [course] = freighters.courses.values();
  assert.ok(course, "a way in");
  const later = { ...state, placed: [dock, { id: 2, type: "house", x: 0, z: -60 }], buildingOperation: [1, 1] };
  freighters.sync(later);
  while (freighters.planning.size) freighters.update(0);
  assert.equal([...freighters.courses.values()][0], course);
});
