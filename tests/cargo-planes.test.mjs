import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { CargoPlanes, PLANE_TIMES } from "../src/scene/planes.ts";

function world(airCargo, operation = 1) {
  const airport = new THREE.Group();
  airport.position.set(100, 2, 50);
  return {
    models: [airport],
    state: { placed: [{ id: 1, type: "airport", x: 100, z: 50 }], buildingOperation: [operation], lastTrade: { month: 5, exports: 0, imports: 0, airCargo, freighter: false } },
  };
}

test("an air-cargo month sends a plane that lands, stops, turns and takes off", () => {
  const scene = new THREE.Scene();
  const planes = new CargoPlanes(scene);
  const { state, models } = world(true);
  planes.sync(state, models);
  assert.equal(planes.count, 1);
  const plane = scene.children.find((child) => child instanceof THREE.Group);
  assert.ok(plane.position.y > 20, "it starts high on the approach");
  planes.update(PLANE_TIMES.approach + 0.01);
  assert.deepEqual(planes.phases, ["rolling"]);
  assert.ok(Math.abs(plane.position.y - 2.35) < 0.1, "it touches down on the runway");
  planes.update(PLANE_TIMES.rolling);
  const parked = plane.position.clone();
  planes.update(PLANE_TIMES.parked * 0.5);
  assert.ok(plane.position.distanceTo(parked) < 0.01, "it stands still while loading");
  for (const phase of ["parked", "turning", "takeoff"]) planes.update(PLANE_TIMES[phase]);
  planes.update(0.1);
  assert.equal(planes.count, 0, "it has flown away");
});

test("no plane without air cargo or a staffed airport, and a loaded month is not replayed", () => {
  const scene = new THREE.Scene();
  const planes = new CargoPlanes(scene);
  const quiet = world(false);
  planes.sync(quiet.state, quiet.models);
  assert.equal(planes.count, 0);
  const closed = world(true, 0);
  planes.sync(closed.state, closed.models);
  assert.equal(planes.count, 0);
  const busy = world(true);
  planes.clear(busy.state);
  planes.sync(busy.state, busy.models);
  assert.equal(planes.count, 0);
});
