import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { Terrain } from "../src/logic/terrain.ts";
import { GRID_TILE_SIZE } from "../src/logic/grid.ts";
import { Shore } from "../src/map/shore.ts";
import { ShipLamps } from "../src/scene/lamps.ts";
import { createFreighter } from "../src/scene/freighter-model.ts";

const points = (shore) => {
  const { position } = shore.mesh.geometry.attributes;
  return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i));
};

test("the whole waterline is rounded, and meets the plain terrain without a gap", () => {
  const terrain = Terrain.generate(7, 64);
  const shore = new Shore(terrain, new THREE.MeshBasicMaterial());
  for (let z = -terrain.half + 3; z < terrain.half - 3; z++) for (let x = -terrain.half + 3; x < terrain.half - 3; x++) {
    const corners = terrain.tileCorners(x, z);
    if (Math.min(...corners) < 0 && Math.max(...corners) >= 0) assert.ok(shore.has(x, z), `tile ${x},${z}`);
  }
  const edge = points(shore).filter((point) => {
    const [x, z] = [point.x / GRID_TILE_SIZE, point.z / GRID_TILE_SIZE];
    const onX = Number.isInteger(x) && !(shore.has(x - 1, Math.floor(z)) && shore.has(x, Math.floor(z)));
    const onZ = Number.isInteger(z) && !(shore.has(Math.floor(x), z - 1) && shore.has(Math.floor(x), z));
    return (onX && !Number.isInteger(z)) || (onZ && !Number.isInteger(x));
  });
  assert.ok(edge.length > 50);
  for (const point of edge) assert.ok(Math.abs(point.y - terrain.heightAt(point.x, point.z)) < 1e-4);
});

test("the shore redrawn where the ground moved is the same as one drawn whole", () => {
  const terrain = Terrain.generate(7, 64);
  const shore = new Shore(terrain, new THREE.MeshBasicMaterial());
  const bounds = { minX: -20, maxX: -4, minZ: -6, maxZ: 9 };
  for (let z = bounds.minZ; z <= bounds.maxZ; z++) for (let x = bounds.minX; x <= bounds.maxX; x++) terrain.heights[terrain.cornerIndex(x, z)] -= 5;
  shore.update(bounds);
  const sorted = (each) => points(each).map((point) => point.toArray().map((value) => value.toFixed(3)).join()).sort();
  assert.deepEqual(sorted(shore), sorted(new Shore(terrain, new THREE.MeshBasicMaterial())));
});

test("ships come and go without changing the number of lights", () => {
  const scene = new THREE.Scene();
  const lamps = new ShipLamps(scene);
  const lights = () => { const found = []; scene.traverse((child) => { if (child instanceof THREE.Light) found.push(child); }); return found; };
  const before = lights().length;
  const ship = createFreighter(1, 1);
  ship.position.x = 50;
  scene.add(ship);
  lamps.update([ship], 1);
  assert.equal(lights().length, before);
  assert.equal(lights().filter((light) => light.intensity > 0 && Math.abs(light.position.x - 50) < 12).length, 2);
  lamps.update([ship], 0);
  assert.ok(lights().every((light) => light.intensity === 0));
});
