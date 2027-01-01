import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameState, buildingFootprint } from "../src/logic/game.ts";
import { currentMonthIndex } from "../src/logic/edicts.ts";
import { citizenServiceQuality } from "../src/logic/citizen-needs.ts";
import { Terrain } from "../src/logic/terrain.ts";
import { parseWorldSave } from "../src/logic/world-save.ts";
import { Residents } from "../src/scene/residents.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }], { crops: "instant", construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  game.advanceMonth();
  assert.equal(game.place("house", 0, 30), true);
  const index = game.getSnapshot().placed.findIndex((site) => site.type === "farm");
  return { game, index, farm: game.getSnapshot().placed[index] };
}

function actors(game) {
  const models = new Map();
  const residents = new Residents(new THREE.Scene(), () => 3, [], (index) => {
    const site = game.getSnapshot().placed[index];
    if (!models.has(site.id)) {
      const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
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

function startShift(residents, index) {
  const worker = residents.people.find((person) => person.plan.work === index);
  worker.inside = index;
  worker.insideRole = "staff";
  worker.model.visible = false;
  worker.model.position.set(30, 3, 0);
  worker.step = 2;
  worker.wait = 1.5;
  worker.visit = { type: "work", citizenId: worker.model.userData.citizenId, buildingIndex: index };
  return worker;
}

function world(game, residents) {
  const terrain = new Terrain(128);
  terrain.heights.fill(3);
  terrain.types.fill(2);
  for (const site of game.getSnapshot().placed) terrain.grade(buildingFootprint(site), 3);
  return parseWorldSave({
    version: 25, savedAt: "2026-11-27T20:00:00.000Z", game: game.createSave(), terrain: terrain.createSave(),
    trees: [], residents: residents.createSave(game.getSnapshot()),
    view: { dayElapsed: 70, camera: { x: 80, y: 100, z: 80 }, target: { x: 0, y: 3, z: 0 }, zoom: 1, grid: 1 },
  });
}

test("new islands award no automatic work experience, while preserving monthly salary and output", () => {
  const { game, index, farm } = island();
  const before = game.getSnapshot();
  assert.equal(before.workExperienceMode, "attendance");
  const workers = before.citizenIds.filter((id) => before.citizenWorkplaces[id] === farm.id);
  assert.equal(workers.length, 4);
  for (let month = 0; month < 4; month++) game.advanceMonth();
  const after = game.getSnapshot();
  for (const id of workers) {
    assert.equal(after.citizenProfiles[id].experience.farm ?? 0, 0);
    assert.equal(after.citizenProfiles[id].wealth, before.citizenProfiles[id].wealth + 24);
  }
  assert.equal(after.buildingOperation[index], before.buildingOperation[index]);
  assert.equal(after.buildingPayroll[index], before.buildingPayroll[index]);
  assert.equal(after.food, before.food);
});

test("completed practice follows the profession, never pays twice and shares one monthly cap across job changes", () => {
  const { game, index, farm } = island();
  const id = game.getSnapshot().citizenIds.find((id) => game.getSnapshot().citizenWorkplaces[id] === farm.id);
  const cash = game.getSnapshot().citizenProfiles[id].wealth;
  assert.equal(game.completeCitizenWork(id, index), null);
  assert.equal(game.getSnapshot().citizenProfiles[id].experience.farm, 1);
  assert.equal(game.getSnapshot().citizenProfiles[id].wealth, cash);
  const after = game.getSnapshot();
  assert.match(game.completeCitizenWork(id, index), /already gained/);
  assert.equal(game.getSnapshot(), after);
  assert.equal(game.place("farm", 90, 0), true);
  const replacement = game.getSnapshot().placed.at(-1);
  assert.equal(game.setBuildingWage(replacement.id, 15), null);
  const incumbent = game.getSnapshot().citizenIds.find((id) => game.getSnapshot().citizenWorkplaces[id] === replacement.id);
  assert.equal(game.dismissCitizenWorker(incumbent, replacement.id), null);
  const nextIndex = game.getSnapshot().placed.length - 1;
  assert.equal(game.getSnapshot().citizenWorkplaces[id], replacement.id);
  assert.match(game.completeCitizenWork(id, nextIndex), /already gained/);
  game.advanceMonth();
  assert.equal(game.completeCitizenWork(id, nextIndex), null);
  assert.equal(game.getSnapshot().citizenProfiles[id].experience.farm, 2);
  assert.equal(game.place("market", 140, 0), true);
  const market = game.getSnapshot().placed.at(-1);
  assert.equal(game.setBuildingWage(market.id, 20), null);
  const marketIndex = game.getSnapshot().placed.length - 1;
  assert.match(game.completeCitizenWork(id, marketIndex), /already gained/);
  game.advanceMonth();
  assert.equal(game.completeCitizenWork(id, marketIndex), null);
  assert.equal(game.getSnapshot().citizenProfiles[id].experience.market, 1);
  assert.equal(game.getSnapshot().citizenProfiles[id].experience.farm, 2);
});

test("actual professional practice refreshes service quality without triggering payroll or losing cached earlier snapshots", () => {
  const { game, index, farm } = island();
  const before = game.getSnapshot();
  const initialQuality = citizenServiceQuality(before, index, "food");
  const staff = before.citizenIds.filter((id) => before.citizenWorkplaces[id] === farm.id);
  for (let month = 0; month < 4; month++) {
    for (const id of staff) {
      const cash = game.getSnapshot().citizenProfiles[id].wealth;
      assert.equal(game.completeCitizenWork(id, index), null);
      assert.equal(game.getSnapshot().citizenProfiles[id].wealth, cash);
    }
    if (month < 3) game.advanceMonth();
  }
  assert.equal(citizenServiceQuality(game.getSnapshot(), index, "food"), initialQuality + 1);
  assert.equal(citizenServiceQuality(before, index, "food"), initialQuality);
});

test("legacy conversion retains experience, jobs and cash and stops only future assigned-month accrual", () => {
  const { game, index } = island();
  const legacy = game.createSave();
  legacy.state.workExperienceMode = "assigned";
  game.restoreSave(legacy);
  game.advanceMonth();
  const before = game.getSnapshot();
  assert.equal(before.citizenProfiles[1].experience.farm, 1);
  assert.equal(game.enableWorkAttendance(), null);
  assert.deepEqual(game.getSnapshot().citizenProfiles, before.citizenProfiles);
  assert.equal(game.getSnapshot().citizenWorkplaces, before.citizenWorkplaces);
  assert.equal(game.getSnapshot().money, before.money);
  game.advanceMonth();
  assert.equal(game.getSnapshot().citizenProfiles[1].experience.farm, 1);
  assert.equal(game.completeCitizenWork(1, index), null);
  assert.equal(game.getSnapshot().citizenProfiles[1].experience.farm, 2);
  assert.match(game.enableWorkAttendance(), /already enabled/);
  const pooled = new GameState();
  const original = pooled.getSnapshot();
  assert.match(pooled.enableWorkAttendance(), /individual employment/);
  assert.equal(pooled.getSnapshot(), original);
});

test("workers must walk to their job and complete an unpaused indoor shift before gaining experience", () => {
  const { game, index } = island();
  const residents = actors(game);
  const worker = residents.people.find((person) => person.plan.work === index);
  const id = worker.model.userData.citizenId;
  worker.model.position.set(6, 3, 2);
  worker.step = 1;
  worker.wait = 0;
  assert.deepEqual(residents.update(0.1, game.getSnapshot()), []);
  const path = worker.path;
  assert.ok(path?.length);
  game.advanceMonth();
  residents.sync(game.getSnapshot());
  assert.equal(worker.path, path);
  for (let frame = 0; worker.inside === null && frame < 500; frame++) assert.deepEqual(residents.update(0.1, game.getSnapshot()), []);
  assert.equal(worker.inside, index);
  assert.equal(worker.insideRole, "staff");
  assert.equal(game.getSnapshot().citizenProfiles[id].experience.farm, undefined);
  game.togglePause();
  const wait = worker.wait;
  assert.deepEqual(residents.update(10, game.getSnapshot()), []);
  assert.equal(worker.wait, wait);
  assert.match(game.completeCitizenWork(id, index), /Resume/);
  game.togglePause();
  let completions = 0;
  for (let frame = 0; frame < 300; frame++) {
    for (const event of residents.update(0.1, game.getSnapshot())) {
      assert.deepEqual(event, { type: "work", citizenId: id, buildingIndex: index });
      assert.equal(game.completeCitizenWork(id, index), null);
      completions++;
    }
  }
  assert.equal(completions, 1);
  assert.equal(game.getSnapshot().citizenProfiles[id].experience.farm, 1);
});

test("closure, job changes and demolition interrupt pending shifts without awarding work or relocating other citizens", () => {
  for (const reason of ["closure", "new-job", "demolition"]) {
    const { game, index, farm } = island();
    const residents = actors(game);
    const worker = startShift(residents, index);
    const id = worker.model.userData.citizenId;
    const profile = game.getSnapshot().citizenProfiles[id];
    if (reason === "closure") game.setSimulationModifiers({ closedBuildingTypes: ["farm"] });
    else if (reason === "demolition") assert.equal(game.demolishBuilding(farm.id), null);
    else {
      assert.equal(game.place("farm", 90, 0), true);
      const replacement = game.getSnapshot().placed.at(-1);
      assert.equal(game.setBuildingWage(replacement.id, 15), null);
      const incumbent = game.getSnapshot().citizenIds.find((id) => game.getSnapshot().citizenWorkplaces[id] === replacement.id);
      assert.equal(game.dismissCitizenWorker(incumbent, replacement.id), null);
    }
    const others = residents.people.filter((person) => person !== worker).map((person) => person.model.position.clone());
    residents.sync(game.getSnapshot());
    assert.equal(worker.visit, null);
    assert.equal(worker.wait, 0);
    assert.deepEqual(residents.update(0.1, game.getSnapshot()), []);
    assert.deepEqual(game.getSnapshot().citizenProfiles[id], profile);
    assert.equal(worker.model.visible, true);
    residents.people.filter((person) => person !== worker).forEach((person, i) => assert.deepEqual(person.model.position, others[i]));
  }
});

test("food visits to the citizen's own farm are guest services, not work shifts", () => {
  const { game, index } = island();
  const saved = game.createSave();
  saved.state.citizenNeeds[1].levels.food = 20;
  game.restoreSave(saved);
  const residents = actors(game);
  const worker = residents.people.find((person) => person.model.userData.citizenId === 1);
  worker.model.position.set(25, 3, 3);
  worker.step = 3;
  worker.plan.service = index;
  worker.path = [{ x: 12, z: 1 }];
  worker.wait = 0;
  residents.update(0.1, game.getSnapshot());
  assert.equal(worker.insideRole, "guest");
  assert.equal(worker.visit.type, "service");
  assert.equal(game.getSnapshot().citizenProfiles[1].lastWorkedAt, undefined);
});

test("mid-shift saves retain RNG, paths, cash and remaining work without gaining duplicate experience on restore", () => {
  const { game, index } = island();
  const residents = actors(game);
  const worker = startShift(residents, index);
  const id = worker.model.userData.citizenId;
  const save = world(game, residents);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(save.game)));
  const restored = actors(loaded);
  restored.restoreSave(save.residents, loaded.getSnapshot());
  assert.deepEqual(loaded.createSave(), save.game);
  assert.deepEqual(restored.createSave(loaded.getSnapshot()), save.residents);
  assert.deepEqual(restored.update(1.6, loaded.getSnapshot()), []);
  assert.doesNotThrow(() => world(loaded, restored));
  const events = restored.update(0.01, loaded.getSnapshot());
  assert.deepEqual(events, [{ type: "work", citizenId: id, buildingIndex: index }]);
  const cash = loaded.getSnapshot().citizenProfiles[id].wealth;
  assert.equal(loaded.completeCitizenWork(id, index), null);
  assert.equal(loaded.getSnapshot().citizenProfiles[id].wealth, cash);
  assert.equal(loaded.getSnapshot().citizenProfiles[id].experience.farm, 1);
  assert.match(loaded.completeCitizenWork(id, index), /already gained/);
  assert.deepEqual(restored.update(0.01, loaded.getSnapshot()), []);
  assert.doesNotThrow(() => world(loaded, restored));
});

test("invalid work history and mismatched or already-rewarded pending shifts reject saves before mutation", () => {
  const { game, index } = island();
  const before = game.getSnapshot();
  const save = game.createSave();
  for (const mutate of [
    (save) => { delete save.state.workExperienceMode; },
    (save) => { save.state.citizenProfiles[1].lastWorkedAt = currentMonthIndex(save.state) + 1; },
    (save) => { save.state.citizenProfiles[1].lastWorkedAt = save.state.citizenProfiles[1].arrivedAt - 1; },
    (save) => { save.state.citizenProfiles[1].lastWorkedAt = currentMonthIndex(save.state); },
  ]) {
    const invalid = structuredClone(save);
    mutate(invalid);
    assert.throws(() => game.restoreSave(invalid), /Invalid save/);
    assert.equal(game.getSnapshot(), before);
  }
  assert.match(game.completeCitizenWork(999999, index), /no longer works/);
  assert.match(game.completeCitizenWork(1, 999999), /no longer exists/);
  assert.equal(game.getSnapshot(), before);
  const residents = actors(game);
  startShift(residents, index);
  const full = world(game, residents);
  for (const mutate of [
    (save) => { save.residents.people.find((person) => person.citizenId === 1).visit.profession = "market"; },
    (save) => { save.residents.people.find((person) => person.citizenId === 1).insideRole = "guest"; },
    (save) => { save.game.state.citizenWorkplaces[1] = null; },
    (save) => { save.game.state.citizenProfiles[1].experience.farm = 1; save.game.state.citizenProfiles[1].lastWorkedAt = currentMonthIndex(save.game.state); },
  ]) {
    const invalid = structuredClone(full);
    mutate(invalid);
    assert.throws(() => parseWorldSave(invalid), /Invalid save/);
  }
});
