import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameState } from "../src/logic/game.ts";
import { Residents } from "../src/scene/residents.ts";

function town(withDock) {
  const game = new GameState();
  game.initializeIsland([
    { type: "palace", x: -40, z: 0 }, { type: "farm", x: 20, z: 0 },
    ...(withDock ? [{ type: "dock", x: 90, z: 0, rotation: 1 }] : []),
  ], { construction: "instant", life: "adults" });
  const scene = new THREE.Scene();
  const residents = new Residents(scene, () => 3, [], (index) => {
    const building = game.getSnapshot().placed[index];
    const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
    model.position.set(building.x, 3, building.z);
    return model;
  });
  const before = game.getSnapshot();
  residents.sync(before);
  const leaving = before.citizenIds[0];
  const after = {
    ...before, citizenIds: before.citizenIds.slice(1), population: before.population - 1,
    lastMigration: { month: 0, capacity: 1, arrivals: 0, departures: 1, emigrants: [leaving], attractiveness: { score: 0, jobs: 0, wages: 0, housing: 0, wellbeing: 0, approval: 0 } },
  };
  return { residents, scene, before, after, leaving };
}

test("emigrants walk down to the Dock before they leave the island", () => {
  const { residents, scene, after, leaving } = town(true);
  const people = scene.children.length;
  residents.sync(after);
  assert.equal(residents.leaving, 1, "the emigrant sets off for the Dock");
  assert.equal(scene.children.length, people, "their figure stays on the map meanwhile");
  assert.equal(residents.positionOf(leaving), null, "they are no longer a citizen to inspect");
  let time = 0;
  while (residents.leaving && time < 120) { residents.update(0.25, after); time += 0.25; }
  assert.equal(residents.leaving, 0, "they reach the Dock");
  assert.equal(scene.children.length, people - 1, "and sail away");
});

test("without a Dock emigrants simply disappear", () => {
  const { residents, scene, after } = town(false);
  const people = scene.children.length;
  residents.sync(after);
  assert.equal(residents.leaving, 0);
  assert.equal(scene.children.length, people - 1);
});
