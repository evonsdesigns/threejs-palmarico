import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { CargoPlanes, PLANE_TIMES, STAND } from "../src/scene/planes.ts";
import { airlinerLength, airlinerSpan } from "../src/scene/models/airliner.ts";

function world(scene, sites = [[100, 50, 0]], operation = 1) {
  const models = sites.map(([x, z, yaw]) => {
    const airport = new THREE.Group();
    airport.position.set(x, 2, z);
    airport.rotation.y = yaw;
    scene.add(airport);
    return airport;
  });
  let month = 0;
  const state = (airCargo = true) => ({
    placed: sites.map(([x, z], id) => ({ id, type: "airport", x, z })), buildingOperation: sites.map(() => operation),
    lastTrade: { month: month++, exports: 0, imports: 0, airCargo, freighter: false },
  });
  return { models, state };
}
const aircraft = (scene, models) => scene.children.filter((child) => child instanceof THREE.Group && !models.includes(child));

test("an air-cargo month sends a jet that lands, parks at the terminal, is pushed back and takes off", () => {
  const scene = new THREE.Scene();
  const planes = new CargoPlanes(scene);
  const { state, models } = world(scene);
  planes.sync(state(), models);
  assert.equal(planes.count, 1);
  const [plane] = aircraft(scene, models);
  assert.ok(plane.position.y > 20, "it starts high on the approach");
  planes.update(PLANE_TIMES.approach + 0.01);
  assert.deepEqual(planes.phases, ["rolling"]);
  assert.ok(Math.abs(plane.position.y - 2.35) < 0.1, "it touches down on the runway");
  planes.update(PLANE_TIMES.rolling);
  planes.update(PLANE_TIMES.taxi);
  assert.deepEqual(planes.phases, ["parked"]);
  const parked = plane.position.clone();
  assert.ok(Math.hypot(parked.x - 100 - STAND.x, parked.z - 50 - STAND.z) < 0.01 && Math.abs(plane.rotation.y) < 0.01, "nose to the terminal");
  planes.update(PLANE_TIMES.parked * 0.5);
  assert.ok(plane.position.distanceTo(parked) < 0.01, "it stands still while unloading");
  for (const phase of ["parked", "pushback", "takeoff"]) planes.update(PLANE_TIMES[phase]);
  planes.update(0.1);
  assert.equal(planes.count, 0, "it has flown away");
  assert.equal(aircraft(scene, models).length, 0);
});

test("the next plane waits until the last has left, at any speed and however many airports there are", () => {
  for (const sites of [[[0, 0, 0]], [[0, 0, 0], [30, 60, Math.PI / 2], [-60, 20, Math.PI]]]) for (const step of [0.05, 0.4]) {
    const scene = new THREE.Scene();
    const planes = new CargoPlanes(scene);
    const { state, models } = world(scene, sites);
    let most = 0;
    for (let time = 0, landings = new Set(); time < 400; time += step) {
      if (Math.floor(time / 10) !== Math.floor((time - step) / 10)) planes.sync(state(), models);
      planes.update(step);
      const flying = aircraft(scene, models);
      flying.forEach((plane) => landings.add(plane.uuid));
      most = Math.max(most, planes.count);
      assert.ok(planes.count <= sites.length);
      assert.ok(planes.phases.filter((phase) => phase !== "parked" && phase !== "taxi").length <= 1, "one in the air or on a runway at a time");
      for (const [i, a] of flying.entries()) for (const b of flying.slice(i + 1)) {
        if (a.position.y < 5 && b.position.y < 5) assert.ok(Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z) > Math.max(airlinerLength, airlinerSpan));
      }
      if (time > 390) assert.ok(landings.size >= 10, `flights keep coming: ${landings.size}`);
    }
    assert.ok(most >= 1);
  }
});

test("no plane without air cargo or a staffed airport, and a loaded month is not replayed", () => {
  const scene = new THREE.Scene();
  const planes = new CargoPlanes(scene);
  const quiet = world(scene);
  planes.sync(quiet.state(false), quiet.models);
  assert.equal(planes.count, 0);
  const closed = world(scene, [[100, 50, 0]], 0);
  planes.sync(closed.state(), closed.models);
  assert.equal(planes.count, 0);
  const busy = world(scene);
  const loaded = busy.state();
  planes.clear(loaded);
  planes.sync(loaded, busy.models);
  assert.equal(planes.count, 0);
});
