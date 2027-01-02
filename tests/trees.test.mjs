import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { createTreeGrove, treeKindForTerrain } from "../src/scene/palms.ts";
import { createMapTerrain, mapDefinitions } from "../src/logic/maps.ts";
import { scatterTrees } from "../src/scene/palms.ts";

test("terrain distributes palms, fan palms and broadleaf trees", () => {
  const kinds = new Set(Array.from({ length: 100 }, (_, i) => treeKindForTerrain("jungle", i / 100)));
  assert.deepEqual(kinds, new Set(["palm", "fan-palm", "broadleaf", "tall-broadleaf"]));
  assert.equal(treeKindForTerrain("sand", 0.1), "palm");
  assert.equal(treeKindForTerrain("sand", 0.9), "fan-palm");
});

test("a young tree is drawn small and grows where the felled one stood", () => {
  const spot = { kind: "palm", x: 3, y: 0, z: 4, seed: 0.5 };
  const grove = createTreeGrove([spot]);
  const mesh = grove.group.children.find((child) => child instanceof THREE.InstancedMesh && child.count === 1);
  const size = () => { const matrix = new THREE.Matrix4(); mesh.getMatrixAt(0, matrix); return matrix.getMaxScaleOnAxis(); };
  const full = size();
  grove.remove(0);
  grove.grow(0, { ...spot, grown: 0 });
  const sprout = size();
  grove.grow(0, { ...spot, grown: 0.5 });
  const half = size();
  assert.ok(sprout > 0 && sprout < 0.3 * full && half > sprout && half < full);
  grove.grow(0, spot);
  assert.equal(size(), full);
});

test("clearing a tree hides only its own instances, regardless of species", () => {
  const grove = createTreeGrove([
    { kind: "broadleaf", x: 1, y: 0, z: 2, seed: 0.2 },
    { kind: "palm", x: 3, y: 0, z: 4, seed: 0.4 },
    { kind: "broadleaf", x: 5, y: 0, z: 6, seed: 0.6 },
    { kind: "fan-palm", x: 7, y: 0, z: 8, seed: 0.8 },
    { kind: "tall-broadleaf", x: 9, y: 0, z: 10, seed: 0.3 },
  ]);
  const mesh = grove.group.children.find((child) => child instanceof THREE.InstancedMesh && child.count === 2);
  assert.ok(mesh);
  const casters = grove.group.children.filter((child) => child.castShadow);
  assert.equal(casters.length, grove.group.children.filter((child) => child.count > 0).length, "one simple shadow shape for each patch of trees");
  const shade = casters.find((child) => child.instanceMatrix === mesh.instanceMatrix);
  assert.equal(shade.count, 0, "never seen");
  shade.onBeforeShadow();
  assert.equal(shade.count, 2);
  shade.onAfterShadow();
  assert.equal(shade.count, 0);
  const before = new THREE.Matrix4();
  mesh.getMatrixAt(1, before);
  grove.remove(0);
  const removed = new THREE.Matrix4();
  const other = new THREE.Matrix4();
  mesh.getMatrixAt(0, removed);
  mesh.getMatrixAt(1, other);
  assert.equal(removed.determinant(), 0);
  assert.deepEqual(other.elements, before.elements);
  for (const index of [1, 3, 4]) grove.remove(index);
  const meshes = grove.group.children.filter((child) => child instanceof THREE.InstancedMesh);
  for (const single of meshes.filter((child) => child.count === 1)) {
    single.getMatrixAt(0, removed);
    assert.equal(removed.determinant(), 0);
  }
  mesh.getMatrixAt(1, other);
  assert.deepEqual(other.elements, before.elements);
  assert.throws(() => grove.remove(99), /missing tree/);
});

test("groves add trees to open ground on Old San Juan and leave clearings", () => {
  const terrain = createMapTerrain("old-san-juan");
  const { groves } = mapDefinitions["old-san-juan"];
  const onGrass = (trees) => trees.filter((tree) => terrain.tileType(tree.tileX, tree.tileZ) === "grass").length;
  const bare = scatterTrees(terrain);
  const grown = scatterTrees(terrain, undefined, groves);
  assert.ok(onGrass(grown) > onGrass(bare) * 3);
  assert.equal(grown.length - bare.length, grown.filter((tree) => ["grass", "dirt"].includes(terrain.tileType(tree.tileX, tree.tileZ))).length
    - bare.filter((tree) => ["grass", "dirt"].includes(terrain.tileType(tree.tileX, tree.tileZ))).length, "jungle and beach are unchanged");
  assert.deepEqual(scatterTrees(terrain, undefined, groves), grown, "the same trees every time");
});
