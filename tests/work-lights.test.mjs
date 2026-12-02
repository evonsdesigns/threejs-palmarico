import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createConstructionSite } from "../src/scene/construction-site.ts";
import { WorkLights } from "../src/scene/work-lights.ts";
import { GRID_TILE_SIZE } from "../src/logic/grid.ts";

function site(tilesX = 3, tilesZ = 3) {
  const structure = new THREE.Group();
  structure.add(new THREE.Mesh(new THREE.BoxGeometry(8, 4, 8)));
  const model = createConstructionSite(structure, tilesX, tilesZ);
  model.updateMatrixWorld(true);
  return model;
}

test("a construction site has a couple of work lights inside its lot", () => {
  const model = site();
  const lights = model.getObjectByName("work-lights");
  assert.ok(lights, "the site carries work lights");
  assert.equal(lights.visible, false, "a planned site stays dark until work starts");
  assert.equal(lights.userData.lamps.length, 2, "only two lamps, not floodlights");
  const half = (3 * GRID_TILE_SIZE) / 2;
  for (const lamp of lights.userData.lamps) {
    const position = lamp.getWorldPosition(new THREE.Vector3());
    assert.ok(Math.abs(position.x) < half && Math.abs(position.z) < half, "lamps stand within the footprint");
    assert.ok(position.y > 2, "lamps are raised on stands");
  }
});

test("the lamps' pools cover only part of the site", () => {
  const model = site(4, 4);
  const side = 4 * GRID_TILE_SIZE;
  let lit = 0;
  model.getObjectByName("work-lights").traverse((child) => {
    if (child.isMesh && child.geometry.type === "CircleGeometry") lit += Math.PI * child.scale.x * child.scale.y;
  });
  assert.ok(lit > 0 && lit < side * side * 0.75, "dark corners remain");
});

test("work lights stay off by day and come on after dark at the nearest sites", () => {
  const scene = new THREE.Scene();
  const work = new WorkLights(scene, 2);
  const near = site();
  const far = site();
  const planned = site();
  for (const model of [near, far]) model.getObjectByName("work-lights").visible = true;
  far.position.set(500, 0, 0);
  far.updateMatrixWorld(true);
  const lens = near.getObjectByName("work-lights").userData.lamps[0].children[1].material;
  const points = scene.children.filter((child) => child.isPointLight);
  work.update(1, new THREE.Vector3(), [near, far]);
  assert.equal(lens.emissiveIntensity, 0);
  assert.ok(points.every((light) => light.intensity === 0));
  work.update(0, new THREE.Vector3(), [planned]);
  assert.ok(points.every((light) => light.intensity === 0), "a site where work has not started gets no light");
  work.update(0, new THREE.Vector3(), [near, far]);
  assert.ok(lens.emissiveIntensity > 1, "the lamp faces glow");
  assert.ok(points.every((light) => light.intensity > 0 && light.position.length() < 20), "real lights go to the site near the camera");
});
