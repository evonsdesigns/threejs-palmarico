import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { BuildingBatches } from "../src/scene/building-batches.ts";
import { isWeathered, weatherBuilding } from "../src/scene/grit.ts";
import { Terrain } from "../src/logic/terrain.ts";
import { TerrainMesh } from "../src/map/TerrainMesh.ts";

test("walls are weathered, while lamps and see-through parts stay clean", () => {
  const material = (options) => new THREE.MeshStandardMaterial(options);
  const [wall, glass, lamp] = [material({}), material({ transparent: true }), material({})];
  lamp.userData.nightLight = true;
  const house = new THREE.Group().add(...[wall, glass, lamp].map((each) => new THREE.Mesh(new THREE.BoxGeometry(), each)));
  weatherBuilding(house);
  assert.deepEqual([wall, glass, lamp].map(isWeathered), [true, false, false]);
});

test("weathered buildings alike are still drawn together", () => {
  const scene = new THREE.Scene();
  const houses = [0, 20].map((x) => {
    const house = weatherBuilding(new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial())));
    house.position.x = x;
    return house;
  });
  scene.add(...houses);
  new BuildingBatches(scene).sync(houses);
  assert.equal(scene.children.filter((child) => child instanceof THREE.InstancedMesh).length, 1);
});

test("the turf wears away under and around buildings, and grows back when they go", () => {
  const ground = new TerrainMesh(Terrain.generate(7, 64));
  const wear = (x, z) => ground.wearTexture.image.data[(z + 32) * 64 + x + 32];
  ground.setWear([{ minX: 2, minZ: 3, sizeX: 2, sizeZ: 1 }, { minX: -32, minZ: -32, sizeX: 1, sizeZ: 1 }]);
  assert.equal(wear(3, 3), 255);
  assert.ok(wear(1, 2) > 0 && wear(1, 2) < 255);
  assert.equal(wear(6, 3), 0);
  assert.equal(wear(31, -32), 0, "nothing wraps round the edge of the map");
  ground.setWear([]);
  assert.equal(wear(3, 3), 0);
});
