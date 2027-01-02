import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildings, GameState } from "../src/logic/game.ts";
import { Residents } from "../src/scene/residents.ts";
import { createCitizenNeeds, visitSatisfaction } from "../src/logic/citizen-needs.ts";
import { BuildingOccupants } from "../src/logic/building-occupants.ts";
import { camouflage, citizenAppearance } from "../src/logic/citizen-appearance.ts";

test("indoor citizens and unfinished visits follow building identities and safely leave demolished buildings", () => {
  const game = new GameState();
  game.initializeShowcase(buildings.map((building, index) => ({ type: building.id, x: index * 40, z: 0, ...(building.id === "colonial-fort" ? { development: "dungeon" } : {}) })));
  const models = new Map();
  const modelAt = (index) => {
    const building = game.getSnapshot().placed[index];
    if (!models.has(building.id)) {
      const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
      model.position.set(building.x, 2, building.z);
      models.set(building.id, model);
    }
    return models.get(building.id);
  };
  const residents = new Residents(new THREE.Scene(), () => 2, [], modelAt);
  residents.sync(game.getSnapshot());
  const market = game.getSnapshot().placed.findIndex((building) => building.type === "market");
  const marketId = game.getSnapshot().placed[market].id;
  const person = residents.people[0];
  person.inside = market;
  person.insideRole = "guest";
  person.plan.service = market;
  person.model.visible = false;
  person.wait = 3;
  person.visit = { type: "service", citizenId: 1, buildingIndex: market, need: "food" };
  assert.equal(game.demolishBuilding(game.getSnapshot().placed.find((building) => building.type === "house").id), null);
  residents.sync(game.getSnapshot());
  assert.equal(game.getSnapshot().placed[person.inside].id, marketId);
  assert.equal(person.visit.buildingIndex, person.inside);
  assert.equal(person.plan.service, person.inside);
  assert.equal(person.wait, 3);
  assert.deepEqual(residents.occupantsOf(person.inside), [{ citizenId: 1, role: "guest" }]);
  assert.equal(game.demolishBuilding(marketId), null);
  residents.sync(game.getSnapshot());
  assert.equal(person.inside, null);
  assert.equal(person.insideRole, null);
  assert.equal(person.visit, null);
  assert.equal(person.plan.service, null);
  assert.equal(person.wait, 0);
  assert.equal(person.model.visible, true);
  assert.ok(Number.isFinite(residents.positionOf(1).x));
});

test("building occupancy subscriptions publish identity and role changes, not identical frames", () => {
  const store = new BuildingOccupants();
  let updates = 0;
  const unsubscribe = store.subscribe(() => updates++);
  store.update(2, [{ citizenId: 7, role: "guest" }]);
  const snapshot = store.getSnapshot();
  store.update(2, [{ citizenId: 7, role: "guest" }]);
  assert.equal(updates, 1);
  assert.equal(store.getSnapshot(), snapshot);
  store.update(2, [{ citizenId: 7, role: "staff" }]);
  assert.equal(updates, 2);
  assert.equal(snapshot.people[0].role, "guest");
  store.update(3, []);
  assert.equal(store.getSnapshot().people.length, 0);
  assert.equal(updates, 3);
  unsubscribe();
  store.update(null, []);
  assert.equal(updates, 3);
});

/** Open country, with nobody about until they are put there. */
function crowd(count) {
  const game = new GameState();
  game.place("house", 500, 500);
  const citizenIds = Array.from({ length: count }, (_, i) => i + 1);
  const state = {
    ...game.getSnapshot(), population: count, citizenIds,
    citizenNeeds: Object.fromEntries(citizenIds.map((id) => [id, createCitizenNeeds()])),
  };
  const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
  model.position.set(500, 2, 500);
  const residents = new Residents(new THREE.Scene(), () => 2, [], () => model);
  residents.sync(state);
  const send = (person, from, to, speed = 3) => {
    person.plan.home = 0;
    person.model.position.set(from.x * 2, 2, from.z * 2);
    person.model.visible = true;
    person.wait = 0;
    person.step = 1;
    person.speed = speed;
    person.path = [to];
  };
  return { residents, state, send };
}

test("people coming towards each other keep right and never slow down", () => {
  const { residents, state, send } = crowd(2);
  const [a, b] = residents.people;
  send(a, { x: -20, z: 0 }, { x: 20, z: 0 });
  send(b, { x: 20, z: 0 }, { x: -20, z: 0 });
  let nearest = Infinity;
  for (let frame = 0; frame < 600; frame++) {
    const before = [a, b].map((person) => person.model.position.clone());
    residents.update(1 / 60, state);
    [a, b].forEach((person, i) => assert.ok(person.model.position.distanceTo(before[i]) > 0.0499, "full pace"));
    nearest = Math.min(nearest, a.model.position.distanceTo(b.model.position));
    if (frame === 300) {
      assert.ok(a.model.position.z > 0.5, "heading east, right is south");
      assert.ok(b.model.position.z < -0.5);
    }
  }
  assert.ok(nearest > 1, `${nearest}`);
});

test("a throng crossing from all sides keeps walking, and nobody ever turns back", () => {
  const { residents, state, send } = crowd(120);
  const ends = residents.people.map((person, i) => {
    const angle = i / 120 * Math.PI * 2;
    const from = { x: Math.round(Math.cos(angle) * 20), z: Math.round(Math.sin(angle) * 20) };
    const to = { x: -from.x, z: -from.z };
    send(person, from, to, 2.6 + i % 9 / 10);
    return { x: to.x * 2, z: to.z * 2 };
  });
  const left = () => residents.people.map(({ model }, i) => Math.hypot(ends[i].x - model.position.x, ends[i].z - model.position.z));
  let before = left();
  for (let frame = 0; frame < 700; frame++) {
    residents.update(1 / 60, state);
    const now = left();
    residents.people.forEach((person, i) => { if (person.path && now[i] > 2) assert.ok(now[i] < before[i] - 0.02, `${i} at frame ${frame}`); });
    before = now;
  }
});

test("quicker walkers pass slower ones on the left", () => {
  const { residents, state, send } = crowd(2);
  const [slow, quick] = residents.people;
  send(slow, { x: -10, z: 0 }, { x: 40, z: 0 }, 2);
  send(quick, { x: -14, z: 0 }, { x: 40, z: 0 }, 3.4);
  let passed = 0;
  for (let frame = 0; frame < 900; frame++) {
    residents.update(1 / 60, state);
    if (Math.abs(slow.model.position.x - quick.model.position.x) < 0.1) {
      passed++;
      assert.ok(slow.model.position.z - quick.model.position.z > 0.45);
    }
  }
  assert.ok(passed > 0);
  assert.ok(quick.model.position.x > slow.model.position.x + 3);
});

test("cached walking tiles are invalidated after terrain changes and new building bounds", () => {
  const game = new GameState();
  game.place("house", 0, 0);
  let height = 2;
  const models = [];
  const modelAt = (index) => {
    if (!models[index]) {
      const building = game.getSnapshot().placed[index];
      const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
      model.position.set(building.x, 2, building.z);
      models[index] = model;
    }
    return models[index];
  };
  const residents = new Residents(new THREE.Scene(), () => height, [], modelAt);
  residents.sync(game.getSnapshot());
  const tile = { x: 10, z: 10 };
  assert.equal(residents.walkable(tile), true);
  height = 0;
  residents.invalidateTerrain();
  assert.equal(residents.walkable(tile), false);
  height = 2;
  residents.invalidateTerrain();
  assert.equal(residents.walkable(tile), true);
  assert.equal(game.place("house", 20, 20), true);
  residents.sync(game.getSnapshot());
  assert.equal(residents.walkable(tile), false);
});

test("citizen picking returns the nearest visible person's stable identity, never hidden residents", () => {
  const game = new GameState();
  game.place("house", 0, 0);
  const scene = new THREE.Scene();
  const house = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
  const residents = new Residents(scene, () => 2, [], () => house);
  residents.sync(game.getSnapshot());
  const models = scene.children.filter((model) => model.userData.citizenId !== undefined);
  models.forEach((model, index) => model.position.set(20 + index * 3, 2, 0));
  const [first, second] = models;
  first.position.set(0, 2, 0);
  second.position.set(0, 2, -5);
  const raycaster = new THREE.Raycaster(new THREE.Vector3(0, 3.3, 10), new THREE.Vector3(0, 0, -1));
  assert.equal(residents.pick(raycaster).citizenId, game.getSnapshot().citizenIds[0]);
  first.visible = false;
  assert.equal(residents.pick(raycaster).citizenId, game.getSnapshot().citizenIds[1]);
  second.visible = false;
  assert.equal(residents.pick(raycaster), null);
});

test("detention and release hide and restore the same citizen model, and elimination preserves everyone else's identity", () => {
  const game = new GameState();
  game.initializeShowcase(buildings.map((building, index) => ({ type: building.id, x: index * 40, z: 0, ...(building.id === "colonial-fort" ? { development: "dungeon" } : {}) })));
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 5000 });
  const scene = new THREE.Scene();
  const buildingModels = game.getSnapshot().placed.map((building) => {
    const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
    model.position.set(building.x, 2, building.z);
    return model;
  });
  const residents = new Residents(scene, () => 2, [], (index) => buildingModels[index]);
  residents.sync(game.getSnapshot());
  const models = new Map(scene.children.filter((model) => model.userData.citizenId !== undefined).map((model) => [model.userData.citizenId, model]));
  const ids = game.getSnapshot().citizenIds;
  const detained = ids[2];
  const eliminated = ids[4];
  assert.equal(game.issueEdict("capture", detained), null);
  assert.equal(models.get(detained).visible, true);
  assert.equal(game.completeCitizenOrder(game.getSnapshot().citizenOrders[0].id), null);
  residents.sync(game.getSnapshot());
  assert.equal(models.get(detained).visible, false);
  const cellPosition = models.get(detained).position.clone();
  residents.update(0.1, game.getSnapshot());
  assert.deepEqual(models.get(detained).position, cellPosition);
  assert.equal(game.issueEdict("eliminate", eliminated), null);
  assert.equal(game.completeCitizenOrder(game.getSnapshot().citizenOrders[0].id), null);
  residents.sync(game.getSnapshot());
  assert.equal(scene.children.includes(models.get(eliminated)), false);
  for (const id of game.getSnapshot().citizenIds) {
    assert.equal(scene.children.find((model) => model.userData.citizenId === id), models.get(id));
  }
  for (let month = 0; month < 36; month++) game.advanceMonth();
  assert.equal(game.getSnapshot().gameOver, null);
  residents.sync(game.getSnapshot());
  assert.equal(scene.children.includes(models.get(detained)), true);
  assert.equal(models.get(detained).visible, true);
});

test("the citizen selection ring follows the selected resident and hides indoors", () => {
  const game = new GameState();
  game.place("house", 0, 0);
  const scene = new THREE.Scene();
  const residents = new Residents(scene, () => 2, [], () => new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8)));
  residents.sync(game.getSnapshot());
  const id = game.getSnapshot().citizenIds[0];
  const model = scene.children.find((entry) => entry.userData.citizenId === id);
  const ring = scene.children.find((entry) => entry.geometry?.type === "RingGeometry");
  assert.equal(ring.visible, false);
  game.inspectCitizen(id);
  residents.sync(game.getSnapshot());
  assert.equal(ring.visible, true);
  model.position.x += 4;
  residents.update(0, game.getSnapshot());
  assert.equal(ring.position.x, model.position.x);
  model.visible = false;
  residents.update(0, game.getSnapshot());
  assert.equal(ring.visible, false);
  game.inspectBuilding(0);
  assert.equal(game.getSnapshot().inspectedCitizen, null);
});

function dispatchFixture(heightAt = () => 2) {
  const game = new GameState();
  const locations = {
    house: [0, 0], farm: [10, 12], "police-station": [40, 0],
    "guard-station": [60, 0], "colonial-fort": [80, 0],
  };
  game.initializeShowcase(buildings.map((building, index) => {
    const [x, z] = locations[building.id] ?? [400 + index * 40, 0];
    return { type: building.id, x, z, ...(building.id === "colonial-fort" ? { development: "dungeon" } : {}) };
  }));
  const scene = new THREE.Scene();
  const models = game.getSnapshot().placed.map((building) => {
    const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
    model.position.set(building.x, 2, building.z);
    return model;
  });
  const residents = new Residents(scene, heightAt, [], (index) => models[index]);
  residents.sync(game.getSnapshot());
  residents.people.forEach((person, index) => {
    person.model.position.set(-20 - index * 3, 2, 20);
    person.wait = 10000;
  });
  const tick = (delta = 0.1) => {
    const events = residents.update(delta, game.getSnapshot());
    for (const event of events) {
      if (event.type === "arrived") {
        const order = game.getSnapshot().citizenOrders.find((entry) => entry.id === event.orderId);
        const officer = scene.children.find((model) => model.userData.citizenOrderId === event.orderId);
        const target = scene.children.find((model) => model.userData.citizenId === order.citizenId);
        const prisoner = game.getSnapshot().prisoners.find((entry) => entry.citizenId === order.citizenId);
        if (prisoner) {
          const facility = game.getSnapshot().placed[prisoner.buildingIndex];
          assert.ok(Math.hypot(officer.position.x - facility.x, officer.position.z - facility.z) < 12);
        } else {
          assert.ok(target.visible);
          assert.ok(officer.position.distanceTo(target.position) <= 1.6, "Effects require real contact, not just an elapsed timer.");
        }
        assert.equal(game.completeCitizenOrder(event.orderId), null);
      } else if (event.type === "status") {
        assert.equal(game.setCitizenOrderStatus(event.orderId, event.status), null);
      } else {
        assert.equal(game.completeCitizenService(event.citizenId, event.buildingIndex, event.need), null);
      }
    }
    residents.sync(game.getSnapshot());
    return events;
  };
  return { game, scene, residents, tick };
}

function serviceFixture() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 100, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 5000 });
  game.advanceMonth();
  assert.equal(game.place("house", 0, 0), true);
  assert.equal(game.place("market", 20, 0), true);
  for (let month = 0; month < 10; month++) game.advanceMonth();
  const models = game.getSnapshot().placed.map((building) => {
    const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
    model.position.set(building.x, 2, building.z);
    return model;
  });
  const residents = new Residents(new THREE.Scene(), () => 2, [], (index) => models[index]);
  residents.sync(game.getSnapshot());
  residents.people.forEach((person, index) => {
    person.model.position.set(-20 - index * 3, 2, 40);
    person.wait = 10000;
  });
  const person = residents.people[0];
  person.model.position.set(6, 2, 2);
  person.step = 3;
  person.wait = 0;
  const market = game.getSnapshot().placed.findIndex((building) => building.type === "market");
  return { game, residents, person, market, models, id: person.model.userData.citizenId };
}

test("employment-only changes update resident jobs and release former staff from an indoor workplace", () => {
  const { game, residents, market } = serviceFixture();
  const worker = residents.people.find((person) => person.plan.work === market);
  assert.ok(worker);
  worker.inside = market;
  worker.insideRole = "staff";
  worker.model.visible = false;
  worker.wait = 10000;
  const placed = game.getSnapshot().placed;
  game.setSimulationModifiers({ closedBuildingTypes: ["market"] });
  assert.equal(game.getSnapshot().placed, placed);
  residents.sync(game.getSnapshot());
  assert.equal(worker.plan.work, null);
  assert.equal(worker.wait, 0);
  residents.update(0.1, game.getSnapshot());
  assert.notEqual(worker.inside, market);
  assert.ok(!residents.occupantsOf(market).some((person) => person.citizenId === worker.model.userData.citizenId && person.role === "staff"));
});

test("recruited citizens enter near their arrival dock without relocating survivors or respawning after load", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  game.advanceMonth();
  assert.equal(game.place("house", 0, 30), true);
  assert.equal(game.place("dock", 60, 0), true);
  const dock = game.getSnapshot().placed.at(-1);
  assert.equal(game.place("church", 100, 0), true);
  const church = game.getSnapshot().placed.at(-1);
  assert.equal(game.recruitEducatedWorker(church.id, 500), null);
  const models = new Map();
  const modelAt = (index) => {
    const building = game.getSnapshot().placed[index];
    if (!models.has(building.id)) {
      const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
      model.position.set(building.x, 2, building.z);
      models.set(building.id, model);
    }
    return models.get(building.id);
  };
  const residents = new Residents(new THREE.Scene(), () => 2, [], modelAt);
  residents.sync(game.getSnapshot());
  const survivors = new Map(residents.people.map((person) => [person.model.userData.citizenId, person.model.position.clone()]));
  game.advanceMonth();
  residents.sync(game.getSnapshot());
  const newcomer = residents.people.find((person) => !survivors.has(person.model.userData.citizenId));
  assert.ok(newcomer.model.visible);
  const home = game.getSnapshot().placed[newcomer.plan.home];
  const position = newcomer.model.position;
  assert.ok(Math.hypot(position.x - dock.x, position.z - dock.z) < Math.hypot(position.x - home.x, position.z - home.z));
  for (const person of residents.people) {
    const previous = survivors.get(person.model.userData.citizenId);
    if (previous) assert.deepEqual(person.model.position, previous);
  }
  const saved = residents.createSave(game.getSnapshot());
  const restored = new Residents(new THREE.Scene(), () => 2, [], modelAt);
  restored.restoreSave(saved, game.getSnapshot());
  restored.sync(game.getSnapshot());
  assert.deepEqual(restored.createSave(game.getSnapshot()), saved);
});

test("ordinary immigrants enter through the open dock, walk away, and retain saved positions and historic gateway identity", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  game.advanceMonth();
  assert.equal(game.place("house", 0, 30), true);
  assert.equal(game.place("house", 0, -30), true);
  assert.equal(game.place("dock", 60, 0), true);
  const dock = game.getSnapshot().placed.at(-1);
  assert.equal(game.place("logging-camp", 100, 0), true);
  const models = new Map();
  const modelAt = (index) => {
    const building = game.getSnapshot().placed[index];
    if (!models.has(building.id)) {
      const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
      model.position.set(building.x, 2, building.z);
      models.set(building.id, model);
    }
    return models.get(building.id);
  };
  const residents = new Residents(new THREE.Scene(), () => 2, [], modelAt);
  residents.sync(game.getSnapshot());
  const survivors = new Map(residents.people.map((person) => [person.model.userData.citizenId, person.model.position.clone()]));
  game.setSimulationModifiers({ populationGrowthMultiplier: 1 });
  game.advanceMonth();
  residents.sync(game.getSnapshot());
  const newcomers = residents.people.filter((person) => !survivors.has(person.model.userData.citizenId));
  assert.equal(newcomers.length, 2);
  for (const newcomer of newcomers) {
    assert.equal(game.getSnapshot().citizenProfiles[newcomer.model.userData.citizenId].arrivalDockId, dock.id);
    const home = game.getSnapshot().placed[newcomer.plan.home];
    assert.ok(newcomer.model.visible);
    assert.ok(Math.hypot(newcomer.model.position.x - dock.x, newcomer.model.position.z - dock.z)
      < Math.hypot(newcomer.model.position.x - home.x, newcomer.model.position.z - home.z));
  }
  for (const person of residents.people) {
    const previous = survivors.get(person.model.userData.citizenId);
    if (previous) assert.deepEqual(person.model.position, previous);
  }
  const moving = newcomers[0];
  const landed = moving.model.position.clone();
  moving.wait = 0;
  residents.update(0.1, game.getSnapshot());
  assert.ok(moving.model.position.distanceTo(landed) > 0);
  assert.ok(moving.model.position.distanceTo(landed) <= moving.speed * 0.1 + 1e-9);
  const saved = residents.createSave(game.getSnapshot());
  const restored = new Residents(new THREE.Scene(), () => 2, [], modelAt);
  restored.restoreSave(saved, game.getSnapshot());
  restored.sync(game.getSnapshot());
  assert.deepEqual(restored.createSave(game.getSnapshot()), saved);
  assert.equal(game.demolishBuilding(dock.id), null);
  restored.sync(game.getSnapshot());
  assert.deepEqual(restored.people.find((person) => person.model.userData.citizenId === moving.model.userData.citizenId).model.position, moving.model.position);
  const loaded = new GameState();
  loaded.restoreSave(game.createSave());
  assert.equal(loaded.getSnapshot().citizenProfiles[moving.model.userData.citizenId].arrivalDockId, dock.id);
});

test("occupational clothes follow job changes and unemployment without rebuilding bodies or losing saved identity", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  game.advanceMonth();
  assert.equal(game.place("house", 0, 30), true);
  for (const [type, x] of [["clinic", 60], ["church", 90], ["police-station", 120], ["bank", 150]]) {
    assert.equal(game.place(type, x, 0), true);
  }
  const modelAt = (index) => {
    const site = game.getSnapshot().placed[index];
    const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
    model.position.set(site.x, 2, site.z);
    return model;
  };
  const residents = new Residents(new THREE.Scene(), () => 2, [], modelAt);
  residents.sync(game.getSnapshot());
  const person = residents.people.find((person) => person.model.userData.citizenId === 1);
  const model = person.model;
  const meshCount = model.children.length;
  const garments = [...person.clothing];
  const profile = game.getSnapshot().citizenProfiles[1];
  let previous;
  for (const type of ["clinic", "church", "police-station", "bank", "farm"]) {
    const site = game.getSnapshot().placed.find((site) => site.type === type);
    if (previous) assert.equal(game.setBuildingWage(previous.id, 49), null);
    const staff = game.getSnapshot().citizenIds.filter((id) => game.getSnapshot().citizenWorkplaces[id] === site.id);
    for (const id of staff) assert.equal(game.dismissCitizenWorker(id, site.id, true), null);
    assert.equal(game.setBuildingWorkerLimit(site.id, 0), null);
    assert.equal(game.setBuildingWage(site.id, 50), null);
    assert.equal(game.setBuildingWorkerLimit(site.id, type === "clinic" ? 2 : 1), null);
    residents.sync(game.getSnapshot());
    assert.equal(game.getSnapshot().citizenWorkplaces[1], site.id);
    const appearance = citizenAppearance(1, type);
    assert.ok(person.clothing.every((mesh) => mesh.material.color.getHex() === appearance.shirt));
    assert.equal(person.hat.visible, appearance.hat);
    assert.equal(person.model, model);
    assert.equal(person.model.children.length, meshCount);
    assert.deepEqual(person.clothing, garments);
    assert.equal(game.getSnapshot().citizenProfiles[1], profile);
    if (type === "clinic") {
      const colleague = residents.people.find((worker) => worker !== person && worker.plan.work === person.plan.work);
      assert.equal(colleague.clothing[0].material, person.clothing[0].material);
    }
    previous = site;
  }
  const workTypes = ["farm", "clinic", "church", "police-station", "bank"];
  game.setSimulationModifiers({ closedBuildingTypes: workTypes });
  residents.sync(game.getSnapshot());
  assert.equal(person.plan.work, null);
  assert.ok(person.clothing.every((mesh) => mesh.material.color.getHex() === citizenAppearance(1).shirt));
  assert.equal(person.hat.visible, false);
  assert.equal(person.model, model);
  game.setSimulationModifiers({ closedBuildingTypes: workTypes.filter((type) => type !== "bank") });
  residents.sync(game.getSnapshot());
  const saved = residents.createSave(game.getSnapshot());
  const restored = new Residents(new THREE.Scene(), () => 2, [], modelAt);
  restored.restoreSave(saved, game.getSnapshot());
  const banker = restored.people.find((person) => person.model.userData.citizenId === 1);
  assert.ok(banker.clothing.every((mesh) => mesh.material.color.getHex() === citizenAppearance(1, "bank").shirt));
  assert.deepEqual(restored.createSave(game.getSnapshot()), saved);
  assert.equal(game.getSnapshot().citizenProfiles[1], profile);
});

test("needs improve only after walking to a useful service and completing the indoor visit, without monthly path resets", () => {
  const { game, residents, person, market, id } = serviceFixture();
  assert.deepEqual(residents.occupantsOf(market), []);
  const before = game.getSnapshot().citizenNeeds[id].levels.food;
  assert.deepEqual(residents.update(0.1, game.getSnapshot()), []);
  assert.equal(person.plan.service, market);
  assert.ok(person.path?.length);
  const path = person.path;
  game.advanceMonth();
  residents.sync(game.getSnapshot());
  assert.equal(person.path, path, "Calendar changes must not restart residents' journeys.");
  assert.equal(game.getSnapshot().citizenNeeds[id].levels.food, before - 4);
  let steps = 0;
  while (person.inside === null && steps++ < 200) {
    const previous = person.model.position.clone();
    assert.deepEqual(residents.update(0.1, game.getSnapshot()), []);
    assert.ok(person.model.position.distanceTo(previous) <= person.speed * 0.1 + 0.000001);
  }
  assert.ok(steps > 1 && steps < 200);
  assert.equal(person.inside, market);
  assert.deepEqual(residents.occupantsOf(market), [{ citizenId: id, role: "guest" }]);
  assert.equal(person.model.visible, false);
  assert.equal(game.getSnapshot().citizenNeeds[id].levels.food, before - 4);
  const wait = person.wait;
  game.togglePause();
  assert.deepEqual(residents.update(10, game.getSnapshot()), []);
  assert.equal(person.wait, wait);
  game.togglePause();
  let visits = 0;
  for (let step = 0; step < 100; step++) {
    for (const event of residents.update(0.1, game.getSnapshot())) {
      assert.deepEqual(event, { type: "service", citizenId: id, buildingIndex: market, need: "food" });
      assert.equal(game.completeCitizenService(event.citizenId, event.buildingIndex, event.need), null);
      visits++;
      residents.sync(game.getSnapshot());
    }
  }
  assert.equal(visits, 1, "A completed dwell must not emit repeated service events.");
  assert.equal(game.getSnapshot().citizenNeeds[id].levels.food, visitSatisfaction(game.getSnapshot(), market, "food"));
  assert.deepEqual(residents.occupantsOf(market), []);
});

test("people who are out see to their other pressing needs before going home", () => {
  const { game, residents, person, models, id } = serviceFixture();
  assert.equal(game.place("pub", 40, 60), true);
  models.push(new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8)));
  models.at(-1).position.set(40, 2, 60);
  game.update({ citizenNeeds: { ...game.getSnapshot().citizenNeeds, [id]: { levels: { food: 5, health: 80, religion: 80, entertainment: 5 }, lastVisits: {} } } });
  const pub = game.getSnapshot().placed.length - 1;
  // Someone has to pull the pints.
  const operation = [...game.getSnapshot().buildingOperation];
  operation[pub] = 1;
  game.update({ buildingOperation: operation });
  residents.sync(game.getSnapshot());
  const met = [];
  for (let step = 0; step < 1500 && person.step !== 1; step++) {
    for (const event of residents.update(0.1, game.getSnapshot())) {
      if (event.type !== "service" || event.citizenId !== id) continue;
      assert.equal(game.completeCitizenService(id, event.buildingIndex, event.need), null);
      met.push(event.need);
    }
  }
  assert.deepEqual(met.sort(), ["entertainment", "food"], "both needs are met on one outing");
  assert.equal(person.errands, 0, "the count starts afresh at home");
});

test("a full service is not queued for: the visitor tries the next best service and forgets it once home", () => {
  const { game, residents, person, market, id } = serviceFixture();
  const realGuests = residents.guestsInside.bind(residents);
  residents.guestsInside = (index) => index === market ? 999 : realGuests(index);
  assert.equal(residents.update(0.1, game.getSnapshot()).length, 0);
  assert.equal(person.plan.service, market);
  let steps = 0;
  while (!person.full.has(market) && steps++ < 300) residents.update(0.1, game.getSnapshot());
  assert.ok(person.full.has(market), "the citizen reached the full market");
  assert.equal(person.inside, null, "nobody waits inside a full building");
  assert.notEqual(person.plan.service, market, "another service is chosen");
  assert.equal(game.getSnapshot().citizenNeeds[id].lastVisits.food, undefined, "no benefit from the full market");
  if (person.plan.service !== null) assert.equal(person.step, 3, "still heading out to a service");
  residents.guestsInside = realGuests;
  person.full.add(market);
  person.step = 0;
  person.path = null;
  person.model.position.set(-55, 2, 3);
  for (let step = 0; step < 300 && person.full.size; step++) residents.update(0.1, game.getSnapshot());
  assert.equal(person.full.size, 0, "arriving home clears the list of full services");
});

test("work and home arrivals retain the citizen identity and distinguish staff from guests", () => {
  const { game, residents, person, id } = serviceFixture();
  person.step = 1;
  person.model.position.set(-56, 2, 2);
  person.path = [{ x: -28, z: 1 }];
  residents.update(0.1, game.getSnapshot());
  assert.deepEqual(residents.occupantsOf(person.plan.work), [{ citizenId: id, role: "staff" }]);
  const workplace = person.plan.work;
  person.wait = 0;
  person.shifts = 100;
  person.visit = null;
  residents.update(0.1, game.getSnapshot());
  assert.deepEqual(residents.occupantsOf(workplace), []);
  person.step = 2;
  person.wait = 0;
  person.model.position.set(4, 2, 2);
  person.path = [{ x: 2, z: 1 }];
  residents.update(0.1, game.getSnapshot());
  assert.deepEqual(residents.occupantsOf(person.plan.home), [{ citizenId: id, role: "resident" }]);
});

test("a service that closes while the citizen is inside is revalidated and cannot improve needs", () => {
  const { game, residents, person, market, id } = serviceFixture();
  for (let step = 0; person.inside === null && step < 200; step++) residents.update(0.1, game.getSnapshot());
  assert.equal(person.inside, market);
  const needs = game.getSnapshot().citizenNeeds[id];
  game.setSimulationModifiers({ closedBuildingTypes: ["market"] });
  residents.sync(game.getSnapshot());
  let completions = 0;
  for (let step = 0; step < 100; step++) {
    for (const event of residents.update(0.1, game.getSnapshot())) {
      assert.equal(event.type, "service");
      assert.match(game.completeCitizenService(event.citizenId, event.buildingIndex, event.need), /closed/i);
      completions++;
    }
  }
  assert.equal(completions, 1);
  assert.equal(game.getSnapshot().citizenNeeds[id], needs);
  assert.equal(game.getSnapshot().citizenServiceUsage[market], undefined);
});

for (const action of ["capture", "eliminate"]) {
  test(`${action} dispatches a visible unit from the correct facility and walks around buildings before affecting the exact target`, () => {
    const { game, scene, tick } = dispatchFixture();
    const ids = game.getSnapshot().citizenIds;
    assert.equal(game.issueEdict(action, ids[0]), null);
    const order = game.getSnapshot().citizenOrders[0];
    const source = game.getSnapshot().placed[order.source];
    assert.equal(source.type, action === "capture" ? "police-station" : "guard-station");
    tick();
    const officer = scene.children.find((model) => model.userData.citizenOrderId === order.id);
    assert.ok(officer?.visible);
    assert.ok(Math.hypot(officer.position.x - source.x, officer.position.z - source.z) < 12);
    assert.equal(game.getSnapshot().population, 8);
    assert.equal(game.getSnapshot().jailUsed, 0);
    let steps = 0;
    while (game.getSnapshot().citizenOrders.length && steps++ < 600) {
      const previous = officer.position.clone();
      tick();
      assert.ok(officer.position.distanceTo(previous) <= 0.400001, "Dispatch must walk, not teleport.");
      assert.equal(officer.position.x > 6 && officer.position.x < 14 && officer.position.z > 8 && officer.position.z < 16, false, "Dispatch must not cross the intervening building.");
    }
    assert.ok(steps > 5 && steps < 600);
    assert.equal(game.getSnapshot().citizenOrders.length, 0);
    assert.equal(scene.children.includes(officer), false);
    if (action === "capture") {
      assert.equal(game.getSnapshot().prisoners[0].citizenId, ids[0]);
      assert.equal(game.getSnapshot().population, 8);
    } else {
      assert.deepEqual(game.getSnapshot().citizenIds, ids.slice(1));
    }
  });
}

test("one officer serves each station's queue; cancellation removes the officer and releases the next order", () => {
  const { game, scene, residents, tick } = dispatchFixture();
  const open = ["police-station", "guard-station", "colonial-fort", "palace", "house", "farm"];
  game.setSimulationModifiers({ closedBuildingTypes: buildings.filter((building) => !open.includes(building.id)).map((building) => building.id) });
  const [first, second] = game.getSnapshot().citizenIds;
  assert.equal(game.issueEdict("capture", first), null);
  assert.equal(game.issueEdict("capture", second), null);
  const [one, two] = game.getSnapshot().citizenOrders;
  tick();
  const officers = () => scene.children.filter((model) => model.userData.citizenOrderId !== undefined);
  assert.deepEqual(officers().map((model) => model.userData.citizenOrderId), [one.id]);
  const beforeClosure = officers()[0].position.clone();
  game.setSimulationModifiers({ closedBuildingTypes: ["police-station"] });
  tick(1);
  assert.equal(game.getSnapshot().citizenOrders[0].status, "waiting-for-staff");
  assert.deepEqual(officers()[0].position, beforeClosure);
  game.setSimulationModifiers({ closedBuildingTypes: [] });
  game.togglePause();
  const stopped = officers()[0].position.clone();
  assert.deepEqual(tick(10), []);
  assert.deepEqual(officers()[0].position, stopped);
  game.togglePause();
  assert.equal(game.cancelCitizenOrder(one.id), null);
  residents.sync(game.getSnapshot());
  assert.equal(officers().length, 0);
  tick();
  assert.deepEqual(officers().map((model) => model.userData.citizenOrderId), [two.id]);
  assert.equal(game.getSnapshot().jailUsed, 0);
});

test("police wait for an indoor target instead of capturing someone through the building", () => {
  const { game, scene, residents, tick } = dispatchFixture();
  const target = residents.people[0];
  target.inside = target.plan.home;
  target.model.visible = false;
  assert.equal(game.issueEdict("capture", target.model.userData.citizenId), null);
  for (let step = 0; step < 300; step++) tick();
  assert.equal(game.getSnapshot().jailUsed, 0);
  assert.equal(game.getSnapshot().citizenOrders[0].status, "waiting-for-target");
  target.inside = null;
  target.model.visible = true;
  tick();
  assert.equal(game.getSnapshot().jailUsed, 1);
  assert.equal(scene.children.some((model) => model.userData.citizenOrderId !== undefined), false);
});

test("an unreachable target leaves a visible blocked order; restoring the walking route allows completion", () => {
  let river = false;
  const { game, residents, tick } = dispatchFixture((x, z) => {
    if (!river) return 2;
    if (Math.abs(x) > 100 || Math.abs(z) > 100) return null;
    return x >= 0 && x <= 20 ? 0 : 2;
  });
  river = true;
  residents.invalidateTerrain();
  const id = game.getSnapshot().citizenIds[0];
  assert.equal(game.issueEdict("capture", id), null);
  tick();
  assert.equal(game.getSnapshot().citizenOrders[0].status, "blocked");
  assert.equal(game.getSnapshot().jailUsed, 0);
  assert.match(game.getSnapshot().notice, /no safe walking route/i);
  river = false;
  residents.invalidateTerrain();
  for (let step = 0; step < 600 && game.getSnapshot().citizenOrders.length; step++) tick();
  assert.equal(game.getSnapshot().prisoners[0]?.citizenId, id);
});

test("a soldier visits a detained target's facility instead of waiting years for that citizen to reappear outside", () => {
  const { game, tick } = dispatchFixture();
  const id = game.getSnapshot().citizenIds[0];
  assert.equal(game.issueEdict("capture", id), null);
  assert.equal(game.completeCitizenOrder(game.getSnapshot().citizenOrders[0].id), null);
  assert.equal(game.issueEdict("eliminate", id), null);
  assert.equal(game.getSnapshot().population, 8);
  for (let step = 0; step < 300 && game.getSnapshot().citizenOrders.length; step++) tick();
  assert.equal(game.getSnapshot().citizenOrders.length, 0);
  assert.equal(game.getSnapshot().citizenIds.includes(id), false);
  assert.equal(game.getSnapshot().jailUsed, 0);
});

test("teamsters and farmers are told apart by everything they wear, and change with the job", () => {
  for (const id of [1, 2]) {
    const [farmer, teamster, idle] = [citizenAppearance(id, "farm"), citizenAppearance(id, "teamsters-office"), citizenAppearance(id)];
    assert.ok(farmer.hat && farmer.barefoot && !farmer.cap);
    assert.ok(teamster.cap && !teamster.hat && !teamster.barefoot);
    assert.notEqual(farmer.shirt, teamster.shirt);
    assert.notEqual(farmer.trousers, teamster.trousers);
    assert.ok(!idle.hat && !idle.cap);
    assert.equal(farmer.skin, teamster.skin, "the same person underneath");
  }
  assert.notEqual(citizenAppearance(1, "farm").shirt, citizenAppearance(2, "farm").shirt, "men wear shirts and women dresses");
  assert.deepEqual([citizenAppearance(2, "farm").wearsSkirt, citizenAppearance(2, "teamsters-office").wearsSkirt], [true, false]);
});

test("soldiers wear camouflage and a cap, men and women alike; others do not", () => {
  for (const post of ["palace", "army-base", "armory", "guard-station"]) for (const id of [1, 2, 3]) {
    const { shirt, trousers, cap, wearsSkirt } = citizenAppearance(id, post);
    assert.deepEqual([shirt, trousers, cap, wearsSkirt], [camouflage, camouflage, camouflage, false]);
  }
  assert.notEqual(citizenAppearance(1, "police-station").shirt, camouflage);
  assert.equal(citizenAppearance(1).cap, null);
});

test("a month's news or a house built elsewhere turns nobody back", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 60, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  const models = new Map();
  const modelAt = (index) => {
    const site = game.getSnapshot().placed[index];
    if (!models.has(site.id)) {
      const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
      model.position.set(site.x, 2, site.z);
      models.set(site.id, model);
    }
    return models.get(site.id);
  };
  const residents = new Residents(new THREE.Scene(), () => 2, [], modelAt);
  residents.sync(game.getSnapshot());
  const person = residents.people[0];
  const start = person.model.position;
  const tile = { x: Math.floor(start.x / 2), z: Math.floor(start.z / 2) };
  const path = [1, 2, 3, 4].map((step) => ({ x: tile.x, z: tile.z + step }));
  person.path = [...path];
  const state = game.getSnapshot();
  residents.sync({ ...state, placed: state.placed.map((site) => ({ ...site })) });
  assert.deepEqual(person.path, path);
  game.setSimulationModifiers({ monthlyIncome: 20000 });
  game.advanceMonth();
  assert.equal(game.place("house", 0, 60), true);
  residents.sync(game.getSnapshot());
  person.path = [...path];
  const before = { ...person.plan };
  assert.equal(game.place("house", 120, 120), true);
  residents.sync(game.getSnapshot());
  assert.deepEqual({ home: person.plan.home, work: person.plan.work }, { home: before.home, work: before.work });
  assert.deepEqual(person.path, path);
});
