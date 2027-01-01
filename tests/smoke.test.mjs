import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Smoke, smokes } from "../src/scene/smoke.ts";

const model = () => {
  const group = new THREE.Group();
  group.add(new THREE.Mesh(new THREE.BoxGeometry(4, 6, 4)));
  return group;
};
const state = (operation) => ({
  placed: [{ id: 1, type: "cigar-factory", x: 0, z: 0 }, { id: 2, type: "house", x: 20, z: 0 }],
  buildingOperation: [operation, 1],
});

test("only polluting buildings smoke", () => {
  assert.equal(smokes("cigar-factory"), true);
  assert.equal(smokes("electric-power-plant"), true);
  assert.equal(smokes("house"), false);
});

test("working polluters puff smoke that rises and fades; idle ones stay clear", () => {
  const scene = new THREE.Scene();
  const smoke = new Smoke(scene);
  const models = [model(), model()];
  for (let i = 0; i < 20; i++) smoke.update(0.1, state(0), models);
  assert.equal(smoke.count, 0, "an unstaffed factory does not smoke");
  for (let i = 0; i < 20; i++) smoke.update(0.1, state(1), models);
  assert.ok(smoke.count > 0);
  const puff = scene.children.find((child) => child instanceof THREE.Sprite && child.visible);
  assert.ok(puff.position.y > 3, "smoke leaves from the top of the building");
  for (let i = 0; i < 80; i++) smoke.update(0.1, state(0), models);
  assert.equal(smoke.count, 0, "puffs fade away");
});

test("a mine with no ore left, or a camp with no timber, stops smoking though still staffed", () => {
  const puffs = (site) => {
    const smoke = new Smoke(new THREE.Scene());
    const model = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 4));
    const state = { year: 1955, month: 1, placed: [{ id: 1, x: 0, z: 0, ...site }], buildingOperation: [1] };
    for (let i = 0; i < 20; i++) smoke.update(0.1, state, [model]);
    return smoke.count;
  };
  assert.ok(puffs({ type: "mine", mineResource: "iron", deposit: { gold: 0, iron: 5, bauxite: 0 } }) > 0);
  assert.equal(puffs({ type: "mine", mineResource: "iron", deposit: { gold: 9, iron: 0, bauxite: 0 } }), 0);
  assert.ok(puffs({ type: "logging-camp", timber: 50 }) > 0);
  assert.equal(puffs({ type: "logging-camp", timber: 0 }), 0);
});
