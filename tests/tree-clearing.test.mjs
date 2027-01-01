import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameState } from "../src/logic/game.ts";
import { Residents } from "../src/scene/residents.ts";
import { Terrain } from "../src/logic/terrain.ts";

function town(office = false) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", money: 100000 });
  for (let spot = 0; game.shelterShortfall() > 0 && spot < 40; spot++) game.addShack(-150 + (spot % 6) * 12, 90 + Math.floor(spot / 6) * 12);
  if (office) assert.ok(game.place("construction-office", 0, 0));
  const models = game.getSnapshot().placed.map((building) => {
    const model = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 6));
    model.position.set(building.x, 2, building.z);
    return model;
  });
  const trees = [new THREE.Vector2(0, 60), new THREE.Vector2(6, 64), new THREE.Vector2(60, 60)];
  const residents = new Residents(new THREE.Scene(), () => 2, trees, (index) => models[index]);
  const felled = [];
  residents.onFelled = (tree) => {
    trees.splice(trees.indexOf(tree), 1);
    residents.treeGone(tree);
    felled.push(tree);
  };
  residents.sync(game.getSnapshot());
  if (game.getSnapshot().paused) game.togglePause();
  return { game, residents, trees, felled };
}

function run(residents, game, seconds, watch) {
  for (let time = 0; time < seconds; time += 0.1) { residents.update(0.1, game.getSnapshot()); watch?.(); }
}

test("laborers walk to marked trees and fell them; the rest are left standing", () => {
  const { game, residents, trees, felled } = town(true);
  const office = game.getSnapshot().placed.find((building) => building.type === "construction-office");
  const [near, next, spared] = trees;
  residents.markedTrees.add(near);
  residents.markedTrees.add(next);
  const choppers = new Set();
  run(residents, game, 240, () => residents.people.forEach((person) => {
    if (!person.chopping) return;
    choppers.add(person.model.userData.citizenId);
    assert.ok(Math.hypot(person.model.position.x - person.chopping.x, person.model.position.z - person.chopping.y) < (person.approach ? 8 : 6), "standing at the tree");
    assert.ok(person.hammer.visible);
  }));
  assert.deepEqual(new Set(felled), new Set([near, next]));
  assert.deepEqual(trees, [spared]);
  assert.equal(residents.markedTrees.size, 0);
  for (const id of choppers) assert.equal(game.getSnapshot().citizenWorkplaces[id], office.id, "only laborers do it");
});

test("without a construction office somebody idle does it", () => {
  const { game, residents, felled, trees } = town();
  residents.markedTrees.add(trees[0]);
  assert.ok(Object.values(game.getSnapshot().citizenWorkplaces).includes(null));
  run(residents, game, 240);
  assert.equal(felled.length, 1);
});

test("farms report the trees in their fields to the game and it survives a save", () => {
  const { game } = town();
  const farm = game.getSnapshot().placed.find((building) => building.type === "farm");
  game.setFieldTrees(new Map([[farm.id, 0.251]]));
  assert.equal(game.getSnapshot().placed.find((building) => building.id === farm.id).fieldTrees, 0.25);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.equal(loaded.getSnapshot().placed.find((building) => building.id === farm.id).fieldTrees, 0.25);
  const same = loaded.getSnapshot();
  loaded.setFieldTrees(new Map([[farm.id, 0.25]]));
  assert.equal(loaded.getSnapshot(), same, "no change, no update");
  loaded.setFieldTrees(new Map([[farm.id, 0]]));
  assert.equal(loaded.getSnapshot().placed.find((building) => building.id === farm.id).fieldTrees, undefined);
});

test("strip mining pits free ground but never pads, trees, fields or the shore", () => {
  const terrain = new Terrain(64);
  terrain.heights.fill(6);
  terrain.types.fill(2);
  const mine = { minX: 0, minZ: 0, sizeX: 3, sizeZ: 3 };
  terrain.grade(mine, 6);
  terrain.lockTile(6, 6);
  let seed = 1;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const keep = (x, z) => x === -3 && z === -3;
  for (let quarter = 0; quarter < 80; quarter++) terrain.scar(mine, 5, 6, random, keep);
  const at = (x, z) => terrain.heights[terrain.cornerIndex(x, z)];
  let moved = 0;
  for (let x = -32; x <= 32; x++) for (let z = -32; z <= 32; z++) {
    if (at(x, z) !== 6) {
      moved++;
      assert.ok(x >= -5 && x <= 8 && z >= -5 && z <= 8, "stays near the mine");
      assert.ok(at(x, z) >= 1.5, "never dug down to the water");
    }
  }
  assert.ok(moved > 20);
  for (let x = 0; x <= 3; x++) for (let z = 0; z <= 3; z++) assert.equal(at(x, z), 6, "the mine itself stands level");
  for (const [x, z] of [[6, 6], [7, 6], [6, 7], [7, 7], [-3, -3], [-2, -2]]) assert.equal(at(x, z), 6);
});
