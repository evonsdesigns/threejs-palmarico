import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { setUpgradeAdditions, upgradeKey } from "../src/scene/models/upgrade-additions.ts";
import { upgradeDefinitions } from "../src/logic/building-upgrades.ts";

function building() {
  const model = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(10, 5, 10));
  body.position.y = 2.5;
  model.add(body);
  return model;
}

test("each bought upgrade is drawn on the building, inside its lot", () => {
  for (const upgrade of upgradeDefinitions) {
    const model = building();
    setUpgradeAdditions(model, [upgrade.id], 12, 12);
    const additions = model.getObjectByName("upgrade-additions");
    assert.ok(additions && additions.children.length > 0, `${upgrade.name} is visible`);
    const bounds = new THREE.Box3().setFromObject(additions);
    assert.ok(bounds.min.x >= -6.01 && bounds.max.x <= 6.01 && bounds.min.z >= -6.01 && bounds.max.z <= 6.01, `${upgrade.name} stays on the lot`);
  }
});

test("skylights sit on the roof, and buying another upgrade redraws rather than duplicates", () => {
  const model = building();
  setUpgradeAdditions(model, ["skylights"], 16, 16);
  const roof = new THREE.Box3().setFromObject(model.getObjectByName("upgrade-additions"));
  assert.ok(roof.min.y > 4.5, "the lanterns are up on the roof");
  setUpgradeAdditions(model, ["skylights", "jewelers-guild"], 16, 16);
  assert.equal(model.children.filter((child) => child.name === "upgrade-additions").length, 1);
  assert.equal(model.userData.upgrades, upgradeKey(["skylights", "jewelers-guild"]));
  setUpgradeAdditions(model, [], 16, 16);
  assert.equal(model.getObjectByName("upgrade-additions"), undefined);
});
