import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildings, GameState } from "../src/logic/game.ts";
import { Residents } from "../src/scene/residents.ts";

/** An island whose buildings fill their lots. */
function town(shacks) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 100, z: 0 }], { construction: "instant", population: 60, money: 100000 });
  for (const [x, z] of shacks) assert.equal(game.addShack(x, z), true, `shack at ${x}, ${z}`);
  const residents = new Residents(new THREE.Scene(), () => 3, [], (index) => {
    const site = game.getSnapshot().placed[index];
    const [width, depth] = buildings.find((item) => item.id === site.type).tiles;
    const model = new THREE.Mesh(new THREE.BoxGeometry(width * 4 - 0.1, 3, depth * 4 - 0.1));
    model.position.set(site.x, 3, site.z);
    return model;
  });
  residents.sync(game.getSnapshot());
  return { game, residents };
}

// Two shacks side by side, one lot each: x 0–4 and 4–8.
const pair = [[2, 42], [6, 42]];

test("people can walk between two shacks standing side by side, but never through one", () => {
  const { residents } = town(pair);
  assert.equal(residents.clear({ x: 4, z: 36 }, { x: 4, z: 48 }), true, "along the line between them");
  assert.equal(residents.clear({ x: 2, z: 36 }, { x: 2, z: 48 }), false, "not through the middle");
  for (let z = 19; z <= 23; z++) assert.equal(residents.walkable({ x: 2, z }), true);
  assert.equal(residents.walkable({ x: 1, z: 21 }), false);
});

test("a gap is used only where it saves a good way round", () => {
  const row = Array.from({ length: 12 }, (_, i) => [2 + i * 4, 42]);
  const { residents } = town(row);
  const through = residents.findWay([{ x: 12, z: 17 }], [{ x: 12, z: 25 }]);
  assert.ok(through.length <= 12, "straight through a long row");
  const open = residents.findWay([{ x: -2, z: 17 }], [{ x: -2, z: 25 }]);
  assert.ok(open.every((tile) => !residents.tight(tile)), "past the end of the row, nobody hugs the wall");
});

test("a shack hemmed in on all sides can still be reached", () => {
  const block = [-1, 0, 1].flatMap((x) => [-1, 0, 1].map((z) => [2 + x * 4, 42 + z * 4]));
  const { game, residents } = town(block);
  const middle = game.getSnapshot().placed.findIndex((site) => site.x === 2 && site.z === 42);
  const doors = residents.edge(middle);
  assert.ok(doors.length > 0);
  assert.ok(residents.findWay([{ x: 1, z: 10 }], doors)?.length);
});

test("a saved route that runs into a building is dropped and found again", () => {
  const { game, residents } = town(pair);
  const walker = residents.people.find((person) => person.inside === null);
  const id = walker.model.userData.citizenId;
  walker.model.position.set(2, 3, 34);
  const load = (path) => {
    walker.path = path;
    const save = residents.createSave(game.getSnapshot());
    const { residents: loaded } = town(pair);
    loaded.restoreSave(save, game.getSnapshot());
    return loaded.people.find((person) => person.model.userData.citizenId === id).path;
  };
  assert.deepEqual(load([{ x: 1, z: 24 }]), null);
  assert.deepEqual(load([{ x: 1, z: 18 }, { x: 2, z: 24 }]), null, "a corner clipped on the way");
  assert.deepEqual(load([{ x: 2, z: 17 }, { x: 2, z: 24 }]), [{ x: 2, z: 17 }, { x: 2, z: 24 }]);
});

test("two people meeting in a gap between shacks slip past each other without stopping", () => {
  const { game, residents } = town(Array.from({ length: 12 }, (_, i) => [2 + i * 4, 42]));
  const state = { ...game.getSnapshot(), paused: false };
  residents.people.forEach((person) => { person.model.visible = false; person.wait = 10000; });
  const [a, b] = residents.people;
  for (const [person, from, to] of [[a, 18, 24], [b, 24, 18]]) {
    person.plan.home = 0;
    person.inside = null;
    person.model.visible = true;
    person.model.position.set(24, 3, from * 2);
    person.path = [{ x: 12, z: to }];
    person.step = 1;
    person.speed = 3;
    person.wait = 0;
  }
  const passed = () => a.model.position.z > 47 && b.model.position.z < 37;
  let time = 0;
  for (; time < 6 && !passed(); time += 0.05) residents.update(0.05, state);
  assert.ok(time < 4.5, `took ${time.toFixed(1)} s`);
});
