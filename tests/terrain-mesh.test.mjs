import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { Terrain } from "../src/logic/terrain.ts";
import { TerrainMesh } from "../src/map/TerrainMesh.ts";

test("redrawing a changed patch matches redrawing the whole island", () => {
  const terrain = Terrain.generate(7, 64);
  const { geometry } = new TerrainMesh(terrain, new THREE.Texture()).mesh;
  const raise = (minX, maxX, minZ, maxZ) => {
    for (let z = minZ; z <= maxZ; z++) for (let x = minX; x <= maxX; x++) terrain.heights[terrain.cornerIndex(x, z)] += 1 + Math.abs(Math.sin(x * 3 + z * 7)) * 5;
    terrain.touch({ minX, maxX, minZ, maxZ });
  };
  raise(-6, 9, -3, 4);
  raise(-32, -20, 25, 32);
  const normals = geometry.getAttribute("normal").clone();
  const heights = geometry.getAttribute("position");
  geometry.computeVertexNormals();
  const whole = geometry.getAttribute("normal");
  for (let index = 0; index < 65 * 65; index++) {
    assert.equal(heights.getY(index), terrain.heights[index]);
    for (const axis of ["getX", "getY", "getZ"]) assert.ok(Math.abs(normals[axis](index) - whole[axis](index)) < 1e-4, `corner ${index}`);
  }
});
