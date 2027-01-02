import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildingFootprint, GameState } from "../src/logic/game.ts";
import { continuousTiles, findWalkPath } from "../src/logic/grid.ts";
import { Terrain } from "../src/logic/terrain.ts";
import { parseWorldSave } from "../src/logic/world-save.ts";
import { Residents } from "../src/scene/residents.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  game.advanceMonth();
  return game;
}

function actors(game, heightAt = () => 3) {
  const models = new Map();
  const residents = new Residents(new THREE.Scene(), heightAt, [], (index) => {
    const site = game.getSnapshot().placed[index];
    if (!models.has(site.id)) {
      const model = new THREE.Mesh(new THREE.BoxGeometry(site.type === "road" ? 4 : 8, site.type === "road" ? 0.08 : 3, site.type === "road" ? 4 : 8));
      model.position.set(site.x, 3, site.z);
      models.set(site.id, model);
    }
    return models.get(site.id);
  });
  residents.sync(game.getSnapshot());
  residents.people.forEach((person, index) => {
    person.model.position.set(-20 - index * 3, 3, 40);
    person.wait = 10000;
  });
  return residents;
}

function traveler(residents, x = 2) {
  const worker = residents.people.find((person) => person.model.userData.citizenId === 1);
  worker.model.position.set(x, 3, 2);
  worker.speed = 3;
  worker.wait = 0;
  worker.step = 1;
  worker.path = [{ x: 3, z: 1 }];
  return worker;
}

function world(game, residents) {
  const terrain = new Terrain(128);
  terrain.heights.fill(3);
  terrain.types.fill(2);
  game.getSnapshot().placed.forEach((site) => terrain.grade(buildingFootprint(site), 3));
  return parseWorldSave({
    version: 25, savedAt: "2026-11-27T20:00:00.000Z", game: game.createSave(), terrain: terrain.createSave(), trees: [],
    residents: residents.createSave(game.getSnapshot()),
    view: { dayElapsed: 70, camera: { x: 80, y: 100, z: 80 }, target: { x: 0, y: 3, z: 0 }, zoom: 1, grid: 1 },
  });
}

test("continuous tile strokes are gap-free cardinal paths in every direction and reject invalid or excessive input", () => {
  for (const end of [{ x: 7, z: 3 }, { x: -7, z: 3 }, { x: 3, z: -7 }, { x: -3, z: -7 }, { x: 0, z: 7 }, { x: -7, z: 0 }]) {
    const path = continuousTiles({ x: 0, z: 0 }, end);
    assert.deepEqual(path[0], { x: 0, z: 0 });
    assert.deepEqual(path.at(-1), end);
    assert.equal(path.length, Math.abs(end.x) + Math.abs(end.z) + 1);
    assert.equal(new Set(path.map((tile) => `${tile.x},${tile.z}`)).size, path.length);
    assert.ok(path.every((tile, i) => i === 0 || Math.abs(tile.x - path[i - 1].x) + Math.abs(tile.z - path[i - 1].z) === 1));
  }
  assert.throws(() => continuousTiles({ x: 0, z: 0 }, { x: NaN, z: 0 }), /Invalid/);
  assert.throws(() => continuousTiles({ x: 0, z: 0 }, { x: 0.5, z: 0 }), /Invalid/);
  assert.throws(() => continuousTiles({ x: 0, z: 0 }, { x: 4097, z: 0 }), /excessively long/);
});

test("weighted paths prefer genuinely faster detours without changing ordinary shortest paths", () => {
  const walkable = (tile) => tile.x >= 0 && tile.x <= 9 && tile.z >= 0 && tile.z <= 2;
  const start = { x: 0, z: 1 };
  const goals = [{ x: 9, z: 1 }];
  const ordinary = findWalkPath(start, goals, walkable);
  assert.ok(ordinary.every((tile) => tile.z === 1));
  const fast = findWalkPath(start, goals, walkable, () => true, (a, b) => a.z === 0 && b.z === 0 ? 1 : 2);
  assert.ok(fast.some((tile) => tile.z === 0));
  const cost = fast.slice(1).reduce((sum, tile, i) => sum + Math.hypot(tile.x - fast[i].x, tile.z - fast[i].z)
    * (tile.z === 0 && fast[i].z === 0 ? 1 : 2), 0);
  assert.ok(cost < 18);
  assert.throws(() => findWalkPath(start, goals, walkable, () => true, () => 0.5), /at least one/);
});

test("road batches cost once per fresh tile, preserve payroll and employment, and reserve no IDs on rejection", () => {
  const game = island();
  const before = game.createSave();
  game.setSimulationModifiers({ swissSkimRate: 0.15 });
  const cash = game.getSnapshot().money;
  const payroll = game.getSnapshot().buildingPayroll.reduce((sum, value) => sum + value, 0);
  assert.equal(game.placeRoadTiles([{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 1, z: 0 }]), null);
  assert.equal(game.getSnapshot().money, cash - 20);
  assert.equal(game.getSnapshot().slushFund, 2);
  assert.equal(game.getSnapshot().buildingPayroll.reduce((sum, value) => sum + value, 0), payroll);
  assert.deepEqual(game.getSnapshot().citizenWorkplaces, before.state.citizenWorkplaces);
  const saved = game.createSave();
  const displaced = structuredClone(saved);
  displaced.state.placed.find((site) => site.type === "road").x += 0.5;
  assert.throws(() => game.restoreSave(displaced), /centered on the grid/);
  assert.deepEqual(game.createSave(), saved);
  assert.equal(game.placeRoadTiles([{ x: 1, z: 0 }]), null);
  assert.deepEqual(game.createSave(), saved);
  assert.match(game.placeRoadTiles([{ x: 7, z: 0 }]), /overlap/);
  assert.match(game.placeRoadTiles([{ x: 0.5, z: 0 }]), /valid road/);
  assert.deepEqual(game.createSave(), saved);
  const broke = game.createSave();
  broke.state.money = 0;
  game.restoreSave(broke);
  const rejected = game.createSave();
  assert.match(game.placeRoadTiles([{ x: 2, z: 0 }]), /treasury/);
  assert.deepEqual(game.createSave(), rejected);
});

/** How far a traveler has come from where they set out. */
const setOut = 2;
const went = (person) => Math.hypot(person.model.position.x - 2, person.model.position.z - setOut);

test("roads speed movement by exactly 50%, remain walkable and removal restores the original pace", () => {
  const game = island();
  game.place("house", 0, 30);
  const plain = actors(game);
  const walker = traveler(plain);
  plain.update(0.1, game.getSnapshot());
  assert.ok(Math.abs(went(walker) - 0.3) < 1e-9);
  assert.equal(game.placeRoadTiles([{ x: 0, z: 0 }, { x: 1, z: 0 }]), null);
  const paved = actors(game);
  const faster = traveler(paved);
  assert.equal(paved.walkable({ x: 1, z: 0 }), true);
  paved.update(0.1, game.getSnapshot());
  assert.ok(Math.abs(went(faster) - 0.45) < 1e-9);
  game.togglePause();
  paved.update(1, game.getSnapshot());
  assert.ok(Math.abs(went(faster) - 0.45) < 1e-9);
  game.togglePause();
  game.removeRoadTiles([{ x: 0, z: 0 }, { x: 1, z: 0 }]);
  paved.sync(game.getSnapshot());
  traveler(paved);
  paved.update(0.1, game.getSnapshot());
  assert.ok(Math.abs(went(faster) - 0.3) < 1e-9);
});

test("crossing a road boundary consumes the correct road and off-road travel time, including negative coordinates", () => {
  for (const [tile, start, target, expected] of [
    [{ x: 0, z: 0 }, 3.8, 7, 4 + (0.1 - 0.2 / 4.5) * 3],
    [{ x: -1, z: 0 }, -3.8, -7, -4 - (0.1 - 0.2 / 4.5) * 3],
  ]) {
    const game = island();
    game.place("house", 0, 30);
    game.placeRoadTiles([tile]);
    const residents = actors(game);
    const worker = traveler(residents, start);
    worker.path = [{ x: Math.floor(target / 2), z: 1 }];
    residents.update(0.1, game.getSnapshot());
    assert.ok(Math.abs(Math.hypot(worker.model.position.x - start, worker.model.position.z - setOut) - Math.abs(expected - start)) < 0.02);
  }
  const game = island();
  game.place("house", 0, 30);
  game.placeRoadTiles([{ x: 0, z: 0 }]);
  const residents = actors(game);
  const worker = traveler(residents, 4);
  worker.model.position.z = 1;
  const distance = residents.travelDistance(worker, { x: 4 - Number.EPSILON * 4, z: 2 }, 0.1);
  assert.ok(Math.abs(distance - 0.45) < 1e-9);
});

test("road-aware path smoothing preserves paved corners instead of cutting across slower ground, and never permits water", () => {
  const game = island();
  game.place("house", 0, 30);
  game.placeRoadTiles([{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 }, { x: 2, z: 1 }, { x: 2, z: 2 }]);
  let height = 3;
  const residents = actors(game, () => height);
  const path = residents.shortenPath({ x: 3, z: 3 },
    [{ x: 1, z: 1 }, { x: 3, z: 1 }, { x: 5, z: 1 }, { x: 5, z: 3 }, { x: 5, z: 5 }], () => true);
  assert.ok(path.length >= 2);
  let previous = { x: 3, z: 3 };
  for (const tile of path) {
    const target = { x: tile.x * 2, z: tile.z * 2 };
    for (let fraction = 0; fraction <= 1; fraction += 0.1) {
      assert.equal(residents.onRoad({ x: previous.x + (target.x - previous.x) * fraction, z: previous.z + (target.z - previous.z) * fraction }), true);
    }
    previous = target;
  }
  height = 0;
  residents.invalidateTerrain();
  assert.equal(residents.walkable({ x: 0, z: 0 }), false);
});

test("a useful road detour shortens the actual walk to work, while distant roads retain the direct-path shortcut", () => {
  const walkToWork = (paved) => {
    const game = island();
    game.place("house", 0, 30);
    if (paved) game.placeRoadTiles(continuousTiles({ x: 0, z: 0 }, { x: 4, z: 0 }));
    const residents = actors(game);
    const worker = traveler(residents);
    worker.model.position.z = 8;
    worker.path = null;
    let frames = 0;
    for (; frames < 1000 && worker.inside !== 1; frames++) residents.update(0.05, game.getSnapshot());
    assert.equal(worker.inside, 1);
    assert.equal(game.getSnapshot().citizenProfiles[1].experience.farm, undefined);
    return frames;
  };
  assert.ok(walkToWork(true) < walkToWork(false));
  const game = island();
  game.place("house", 0, 30);
  game.placeRoadTiles([{ x: 50, z: 0 }]);
  const residents = actors(game);
  const worker = traveler(residents);
  worker.model.position.z = 8;
  worker.path = null;
  residents.update(0.05, game.getSnapshot());
  assert.equal(worker.path.length, 1);
});

test("road removal safely remaps housing, inspection, service receipts and a saved pending shift", () => {
  const game = island();
  game.placeRoadTiles([{ x: 0, z: 0 }]);
  game.place("house", 0, 30);
  game.place("clinic", 60, 0);
  const clinic = game.getSnapshot().placed.at(-1);
  const index = game.getSnapshot().placed.length - 1;
  const saved = game.createSave();
  saved.state.citizenNeeds[1].levels.health = 20;
  game.restoreSave(saved);
  assert.equal(game.completeCitizenService(1, index, "health"), null);
  const residents = actors(game);
  const worker = residents.people.find((person) => person.plan.work === index);
  worker.inside = index;
  worker.insideRole = "staff";
  worker.model.visible = false;
  worker.wait = 1.5;
  worker.step = 2;
  worker.visit = { type: "work", citizenId: worker.model.userData.citizenId, buildingIndex: index };
  game.inspectBuilding(index);
  const cash = game.getSnapshot().money;
  assert.equal(game.removeRoadTiles([{ x: 0, z: 0 }, { x: 15, z: 0 }]), null);
  const next = game.getSnapshot();
  const nextIndex = next.placed.findIndex((site) => site.id === clinic.id);
  assert.equal(next.inspectedBuilding, nextIndex);
  assert.equal(next.citizenNeeds[1].lastVisits.health.buildingIndex, nextIndex);
  assert.equal(next.citizenServiceUsage[nextIndex], 1);
  assert.equal(next.money, cash);
  residents.sync(next);
  assert.equal(worker.inside, nextIndex);
  assert.equal(worker.visit.buildingIndex, nextIndex);
  assert.equal(worker.wait, 1.5);
  const full = world(game, residents);
  const loaded = new GameState();
  loaded.restoreSave(full.game);
  const restored = actors(loaded);
  restored.restoreSave(full.residents, loaded.getSnapshot());
  assert.deepEqual(restored.createSave(loaded.getSnapshot()), full.residents);
});

test("road terrain and resident continuation round-trip, and speculative grading does not mutate the live terrain", () => {
  const game = island();
  game.place("house", 0, 30);
  game.placeRoadTiles(continuousTiles({ x: 0, z: 0 }, { x: 4, z: 0 }));
  const residents = actors(game);
  traveler(residents);
  residents.update(0.1, game.getSnapshot());
  const save = world(game, residents);
  for (const mutate of [
    (person, id) => { person.insideId = id; person.insideRole = "resident"; },
    (person, id) => { person.serviceId = id; },
  ]) {
    const invalid = structuredClone(save);
    mutate(invalid.residents.people[0], invalid.game.state.placed.find((site) => site.type === "road").id);
    assert.throws(() => parseWorldSave(invalid), /outdoor travel surfaces/);
  }
  const loaded = new GameState();
  loaded.restoreSave(save.game);
  const restored = actors(loaded);
  restored.restoreSave(save.residents, loaded.getSnapshot());
  for (let frame = 0; frame < 5; frame++) {
    assert.deepEqual(restored.update(0.1, loaded.getSnapshot()), residents.update(0.1, game.getSnapshot()));
  }
  assert.deepEqual(restored.createSave(loaded.getSnapshot()), residents.createSave(game.getSnapshot()));
  const terrain = new Terrain(128);
  terrain.restoreSave(save.terrain);
  const before = terrain.createSave();
  const trial = terrain.clone();
  trial.grade({ minX: 10, minZ: 10, sizeX: 1, sizeZ: 1 }, 6);
  assert.deepEqual(terrain.createSave(), before);
  assert.notDeepEqual(trial.createSave(), before);
});
