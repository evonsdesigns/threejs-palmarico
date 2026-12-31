import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { bake } from "../src/scene/bake.ts";
import { Crowd, crowdLayer } from "../src/scene/crowd.ts";
import { findWalkPathFromStarts, tileKey } from "../src/logic/grid.ts";

const box = (color, x) => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color }));
  mesh.position.x = x;
  return mesh;
};

test("baking joins plain parts in place and leaves anything named or glowing alone", () => {
  const model = new THREE.Group();
  const flag = box(0x00ff00, 9);
  flag.name = "flag";
  const window = box(0xffffff, 3);
  window.material.emissive.set(0xffc16a);
  model.add(box(0xff0000, -4), box(0x0000ff, 4), flag, window);
  bake(model);
  assert.equal(model.children.length, 3);
  assert.ok(model.children.includes(flag) && model.children.includes(window));
  const joined = model.children.find((child) => child !== flag && child !== window);
  joined.geometry.computeBoundingBox();
  assert.deepEqual([joined.geometry.boundingBox.min.x, joined.geometry.boundingBox.max.x], [-4.5, 4.5]);
});

test("models baked under one key share their shapes, marked so that nobody disposes of them", () => {
  const build = () => { const model = new THREE.Group(); model.add(box(1, 0), box(2, 2)); return bake(model, "twin"); };
  const [first, second] = [build(), build()].map((model) => model.children[0]);
  assert.equal(first.geometry, second.geometry);
  assert.notEqual(first.material, second.material);
  assert.ok(first.userData.sharedGeometry && second.userData.sharedGeometry);
});

test("a crowd draws only those in view and hands back whoever leaves it", () => {
  const scene = new THREE.Scene();
  const crowd = new Crowd(scene);
  const geometry = new THREE.BoxGeometry(1, 1, 1);
  const material = new THREE.MeshStandardMaterial();
  const people = [0, 5, 500].map((x) => {
    const person = new THREE.Group();
    person.add(new THREE.Mesh(geometry, material));
    person.position.x = x;
    scene.add(person);
    return person;
  });
  const camera = new THREE.OrthographicCamera(-20, 20, 20, -20, 0.1, 100);
  camera.position.z = 50;
  crowd.draw(people, camera);
  const batch = scene.children.find((child) => child.isInstancedMesh);
  assert.equal(batch.count, 2);
  crowd.draw(people);
  assert.equal(batch.count, 3);
  assert.equal(people[0].children[0].layers.mask, 1 << crowdLayer);
  crowd.aside(() => assert.ok(people.every((person) => !person.visible)));
  assert.ok(people.every((person) => person.visible));
  crowd.draw(people.slice(1));
  assert.equal(people[0].children[0].layers.mask, 1);
  assert.equal(people[0].matrixWorldAutoUpdate, true);
});

test("a hasty search covers less ground, and a fruitless one reports what it could reach", () => {
  const wall = (tile) => Math.abs(tile.x) <= 30 && Math.abs(tile.z) <= 30 && !(tile.x === 5 && Math.abs(tile.z) < 20);
  const search = (haste) => {
    let covered = 0;
    const path = findWalkPathFromStarts([{ x: -20, z: 3 }], [{ x: 20, z: -2 }], wall, undefined, undefined, { haste, onCovered: (tiles) => { covered = tiles; } });
    return { covered, steps: path.length };
  };
  const [best, quick] = [search(1), search(1.2)];
  assert.ok(quick.covered < best.covered);
  assert.ok(quick.steps <= best.steps * 1.25);
  let reached = null;
  const pocket = (tile) => Math.abs(tile.x) <= 1 && Math.abs(tile.z) <= 1;
  const options = { onExhausted: (tiles) => { reached = new Set(tiles); } };
  assert.equal(findWalkPathFromStarts([{ x: 0, z: 0 }], [{ x: 9, z: 9 }], pocket, undefined, undefined, options), null);
  assert.equal(reached.size, 9);
  assert.ok(reached.has(tileKey({ x: -1, z: 1 })));
  reached = null;
  assert.equal(findWalkPathFromStarts([{ x: 0, z: 0 }], [{ x: 99, z: 99 }], () => true, undefined, undefined, { ...options, limit: 50 }), null);
  assert.equal(reached, null);
});
