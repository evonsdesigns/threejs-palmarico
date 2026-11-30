import { test } from "node:test";
import assert from "node:assert/strict";
import { Terrain, parseTerrainSave } from "../src/logic/terrain.ts";
import { veinAt, veinDensity, veinResource } from "../src/logic/ore-veins.ts";
import { mineralDeposit, oreTileScore } from "../src/logic/resources.ts";

const terrain = Terrain.generate(1959, 256);

test("veins are scattered over open land, spaced apart and repeatable", () => {
  const { veins } = terrain;
  assert.ok(veins.length >= Math.round(256 * 256 * veinDensity / 10000) * 0.8, `${veins.length} veins`);
  for (const vein of veins) {
    const type = terrain.tileType(Math.floor(vein.x), Math.floor(vein.z));
    assert.ok(["grass", "dirt", "jungle", "sand"].includes(type), type);
  }
  for (const a of veins) for (const b of veins) if (a !== b) assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 14);
  // Not just the massif in the north-west: veins land across the whole island.
  assert.ok(veins.some((vein) => vein.x > 0) && veins.some((vein) => vein.z > 0));
  assert.ok(new Set(veins.map((vein) => vein.resource)).size >= 2);
  assert.deepEqual(Terrain.generate(1959, 256).veins, veins);
  assert.notDeepEqual(Terrain.generate(7, 256).veins, veins);
  assert.equal(veinResource(0.1), "iron");
  assert.equal(veinResource(0.6), "bauxite");
  assert.equal(veinResource(0.95), "gold");
});

test("a vein is strongest at its centre and absent beyond its edge", () => {
  const vein = { x: 10.5, z: 10.5, radius: 2, resource: "gold", richness: 0.8 };
  assert.deepEqual(veinAt([vein], 10, 10), { resource: "gold", strength: 0.8 });
  assert.ok(veinAt([vein], 12, 10).strength < 0.8);
  assert.equal(veinAt([vein], 14, 10), null);
});

test("a lowland mine on a vein finds a rich seam of its mineral", () => {
  const plain = Array.from({ length: 121 }, () => ({ type: "grass", height: 2 }));
  const veined = plain.map((tile, index) => index < 25 ? { ...tile, ore: { resource: "gold", strength: 0.9 } } : tile);
  const rocky = Array.from({ length: 121 }, () => ({ type: "rock", height: 14 }));
  assert.ok(mineralDeposit(veined, 40, 40).gold > mineralDeposit(plain, 40, 40).gold + 40);
  assert.ok(mineralDeposit(veined, 40, 40).gold > mineralDeposit(rocky, 40, 40).gold, "richer than the massif for its mineral");
  assert.equal(mineralDeposit(veined, 40, 40).iron, mineralDeposit(plain, 40, 40).iron);
  assert.ok(oreTileScore(veined[0]) >= 0.9 && oreTileScore(plain[0]) < 0.3);
});

test("veins survive saves and clones; older saves have none", () => {
  const save = JSON.parse(JSON.stringify(terrain.createSave()));
  const loaded = new Terrain(256);
  loaded.restoreSave(save);
  assert.deepEqual(loaded.veins, terrain.veins);
  assert.deepEqual(terrain.clone().veins, terrain.veins);
  delete save.veins;
  loaded.restoreSave(save);
  assert.deepEqual(loaded.veins, []);
  assert.throws(() => parseTerrainSave({ ...terrain.createSave(), veins: [{ x: 0, z: 0, radius: 2, resource: "coal", richness: 1 }] }));
});
