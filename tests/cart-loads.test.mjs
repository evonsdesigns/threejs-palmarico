import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createCartLoad } from "../src/scene/cart-loads.ts";
import { footprintAt } from "../src/logic/grid.ts";
import { placementConflict } from "../src/logic/game.ts";

const goods = ["sugar", "tobacco", "pineapple", "coffee", "papaya", "bananas", "corn", "logs", "lumber", "gold", "iron", "bauxite", "fish", "rum", "cigars", "jewelry", "furniture", "beef", "goat", "canned-fish", "canned-pineapple", "canned-coffee", "canned-fruit", "freeze-dried-coffee", "fine-jewelry", "machine-cigars", "spiced-rum"];

test("every good has its own cart load that fits on the bed", () => {
  const looks = new Set();
  for (const good of goods) {
    const load = createCartLoad(good);
    assert.equal(load.userData.good, good);
    const bounds = new THREE.Box3().setFromObject(load);
    assert.ok(!bounds.isEmpty(), `${good} has something in the cart`);
    assert.ok(bounds.max.x - bounds.min.x < 1.0 && bounds.max.z - bounds.min.z < 1.2 && bounds.min.y >= -0.05 && bounds.max.y < 0.7, `${good} fits the bed`);
    looks.add(load.children.map((mesh) => `${mesh.geometry.uuid}:${mesh.material.color.getHex()}`).join("|"));
  }
  assert.equal(looks.size, goods.length, "no two goods look the same");
});

test("squatters' shacks may stand side by side, other buildings keep their gap", () => {
  const shack = { type: "shack", x: 8, z: 8 };
  assert.equal(placementConflict("shack", footprintAt(12, 8, 1, 1), [shack]), null);
  assert.match(placementConflict("market", footprintAt(20, 8, 2, 2), [{ type: "shack", x: 12, z: 8 }]) ?? "", /gap/);
});
