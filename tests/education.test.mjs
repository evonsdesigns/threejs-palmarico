import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameState, buildingFootprint, planCitizenAssignments } from "../src/logic/game.ts";
import { createCitizenProfile } from "../src/logic/citizen-profiles.ts";
import { createCitizenNeeds } from "../src/logic/citizen-needs.ts";
import { citizenJobSatisfaction } from "../src/logic/employment.ts";
import { currentMonthIndex } from "../src/logic/edicts.ts";
import { schoolCapacity } from "../src/logic/education.ts";
import { Terrain } from "../src/logic/terrain.ts";
import { parseWorldSave } from "../src/logic/world-save.ts";
import { Residents } from "../src/scene/residents.ts";

function schoolIsland(course = "high-school") {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 50000 });
  game.advanceMonth();
  assert.equal(game.place("apartment", 0, 30), true);
  assert.equal(game.place("high-school", 60, 0), true);
  if (course === "college") assert.equal(game.place("college", 100, 0), true);
  assert.equal(game.place(course === "college" ? "bank" : "jewelry-factory", 140, 0), true);
  const save = game.createSave();
  const teachers = course === "college" ? 8 : 6;
  const ids = Array.from({ length: teachers + 2 }, (_, i) => i + 1);
  save.state.population = ids.length;
  save.state.citizenIds = ids;
  save.state.citizenProfiles = Object.fromEntries(ids.map((id) => [id, createCitizenProfile(id,
    currentMonthIndex(save.state), "Palmarico", id <= teachers ? course : course === "college" ? "high-school" : "none")]));
  save.state.citizenNeeds = Object.fromEntries(ids.map((id) => [id, createCitizenNeeds()]));
  save.state.citizenWorkplaces = Object.fromEntries(ids.map((id) => [id, null]));
  save.state.citizenSchools = Object.fromEntries(ids.map((id) => [id, null]));
  save.state.educated = { highSchool: course === "college" ? 2 : teachers, college: course === "college" ? teachers : 0 };
  save.state.placed.find((site) => site.type === "farm").workerLimit = 0;
  if (course === "college") save.state.placed.find((site) => site.type === "high-school").workerLimit = 0;
  save.nextCitizenId = ids.length + 1;
  game.restoreSave(save);
  const school = save.state.placed.find((site) => site.type === course);
  assert.equal(game.setBuildingWage(school.id, course === "college" ? 12 : 9), null);
  const index = game.getSnapshot().placed.findIndex((site) => site.id === school.id);
  assert.equal(game.getSnapshot().buildingOperation[index], 1);
  assert.equal(game.getSnapshot().citizenSchools[teachers + 1], school.id);
  return { game, school, index, id: teachers + 1 };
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

test("staffed seats enroll unemployed adults, preserve employed teachers, and never pay students or award automatic degrees", () => {
  const { game, school, index, id } = schoolIsland();
  const state = game.getSnapshot();
  assert.equal(schoolCapacity(state, index), 12);
  assert.equal(state.citizenIds.filter((id) => state.citizenSchools[id] === school.id).length, 2);
  assert.equal(citizenJobSatisfaction(state, id), null);
  assert.equal(planCitizenAssignments(state)[id - 1].school, index);
  const profiles = state.citizenProfiles;
  for (let month = 0; month < 13; month++) game.advanceMonth();
  const after = game.getSnapshot();
  assert.equal(after.citizenProfiles[id].education, "none");
  assert.equal(after.citizenProfiles[id].learning, undefined);
  assert.equal(after.citizenProfiles[id].wealth, profiles[id].wealth);
  assert.equal(after.citizenProfiles[1].wealth, profiles[1].wealth + 13 * 9);
  assert.equal(after.citizenWorkplaces[1], school.id);
});

test("completed monthly classes graduate real citizens at the estimated 12/24 visit thresholds, with no duplicate or retroactive wages", () => {
  for (const course of ["high-school", "college"]) {
    const { game, index, id } = schoolIsland(course);
    const duration = course === "high-school" ? 12 : 24;
    if (course === "college") {
      const transferred = game.createSave();
      transferred.state.citizenProfiles[id].learning = { highSchool: 0, college: 0, lastAttendedAt: currentMonthIndex(transferred.state) };
      game.restoreSave(transferred);
      assert.match(game.completeSchoolAttendance(id, index), /already attended/, "Changing course must not bypass the shared monthly attendance limit.");
      game.advanceMonth();
    }
    const before = game.getSnapshot().citizenProfiles[id].wealth;
    for (let visit = 1; visit <= duration; visit++) {
      assert.equal(game.completeSchoolAttendance(id, index), null);
      const snapshot = game.getSnapshot();
      if (visit < duration) {
        assert.notEqual(snapshot.citizenProfiles[id].education, course);
        assert.match(game.completeSchoolAttendance(id, index), /already attended/);
        assert.equal(game.getSnapshot(), snapshot);
        game.advanceMonth();
      }
    }
    const after = game.getSnapshot();
    assert.equal(after.citizenProfiles[id].education, course);
    assert.equal(after.citizenSchools[id], null);
    assert.notEqual(after.citizenWorkplaces[id], null);
    assert.equal(after.citizenProfiles[id].wealth, before);
    assert.equal(after.citizenProfiles[id].learning[course === "college" ? "college" : "highSchool"], 0);
    assert.match(game.completeSchoolAttendance(id, index), /not enrolled/);
    game.advanceMonth();
    assert.ok(game.getSnapshot().citizenProfiles[id].wealth > before);
    assert.doesNotThrow(() => game.createSave());
  }
});

test("partial staffing slows learning and retained students keep progress through closure, transfer, and demolition", () => {
  const { game, school, index, id } = schoolIsland();
  for (let teacher = 1; teacher <= 3; teacher++) assert.equal(game.dismissCitizenWorker(teacher, school.id, true), null);
  const partial = game.getSnapshot();
  assert.equal(partial.buildingOperation[index], 0.5);
  assert.equal(schoolCapacity(partial, index), 6);
  assert.equal(game.completeSchoolAttendance(id, index), null);
  const progress = game.getSnapshot().citizenProfiles[id].learning.highSchool;
  assert.equal(progress, 1 / 24);
  game.advanceMonth();
  game.setSimulationModifiers({ closedBuildingTypes: ["high-school"] });
  assert.equal(game.getSnapshot().citizenSchools[id], null);
  assert.match(game.completeSchoolAttendance(id, index), /not enrolled/);
  assert.equal(game.getSnapshot().citizenProfiles[id].learning.highSchool, progress);
  game.setSimulationModifiers({ closedBuildingTypes: [] });
  assert.equal(game.getSnapshot().citizenSchools[id], school.id);
  assert.equal(game.place("high-school", -100, 70), true);
  const replacement = game.getSnapshot().placed.at(-1);
  assert.equal(game.setBuildingWage(replacement.id, 15), null);
  assert.equal(game.getSnapshot().citizenSchools[id], replacement.id);
  assert.equal(game.demolishBuilding(school.id), null);
  assert.equal(game.getSnapshot().citizenProfiles[id].learning.highSchool, progress);
  assert.doesNotThrow(() => game.createSave());
});

test("prospective vacancies require higher pay and respect inbound hires; existing students are not expelled when demand changes", () => {
  const { game, id, school } = schoolIsland();
  const employer = game.getSnapshot().placed.find((site) => site.type === "jewelry-factory");
  assert.equal(game.setBuildingWage(employer.id, 6), null);
  assert.equal(game.getSnapshot().citizenSchools[id], school.id);
  const legacy = game.createSave();
  legacy.state.schoolingMode = "credits";
  for (const id of legacy.state.citizenIds) legacy.state.citizenSchools[id] = null;
  game.restoreSave(legacy);
  assert.equal(game.enableSchoolAttendance(), null);
  assert.ok(Object.values(game.getSnapshot().citizenSchools).every((school) => school === null));
  game.restoreSave(legacy);
  assert.equal(game.setBuildingWage(employer.id, 9), null);
  assert.equal(game.place("dock", 180, 0), true);
  for (let hire = 0; hire < 4; hire++) assert.equal(game.recruitEducatedWorker(employer.id, 500 + 100 * hire), null);
  assert.equal(game.enableSchoolAttendance(), null);
  assert.ok(Object.values(game.getSnapshot().citizenSchools).every((school) => school === null));
});

test("students walk to school, enter as students, and only receive learning after an unpaused completed dwell", () => {
  const { game, index, id } = schoolIsland();
  const residents = actors(game);
  const person = residents.people.find((person) => person.model.userData.citizenId === id);
  person.model.position.set(35, 3, 20);
  person.step = 1;
  person.wait = 0;
  assert.deepEqual(residents.update(0.1, game.getSnapshot()), []);
  const path = person.path;
  assert.ok(path?.length);
  game.advanceMonth();
  residents.sync(game.getSnapshot());
  assert.equal(person.path, path);
  for (let frame = 0; person.inside === null && frame < 500; frame++) assert.deepEqual(residents.update(0.1, game.getSnapshot()), []);
  assert.equal(person.inside, index);
  assert.deepEqual(residents.occupantsOf(index), [{ citizenId: id, role: "student" }]);
  assert.equal(game.getSnapshot().citizenProfiles[id].learning, undefined);
  const wait = person.wait;
  game.togglePause();
  assert.deepEqual(residents.update(10, game.getSnapshot()), []);
  assert.equal(person.wait, wait);
  assert.match(game.completeSchoolAttendance(id, index), /Resume/);
  game.togglePause();
  let completions = 0;
  for (let frame = 0; frame < 100; frame++) {
    for (const event of residents.update(0.1, game.getSnapshot())) {
      assert.equal(event.type, "school");
      assert.equal(game.completeSchoolAttendance(event.citizenId, event.buildingIndex), null);
      completions++;
      residents.sync(game.getSnapshot());
    }
  }
  assert.equal(completions, 1);
  assert.equal(game.getSnapshot().citizenProfiles[id].learning.highSchool, 1 / 12);
  assert.equal(person.model.visible, true);
});

test("school closure cancels an indoor reward and releases the student without losing prior learning", () => {
  const { game, index, id } = schoolIsland();
  assert.equal(game.completeSchoolAttendance(id, index), null);
  game.advanceMonth();
  const residents = actors(game);
  const person = residents.people.find((person) => person.model.userData.citizenId === id);
  person.inside = index;
  person.insideRole = "student";
  person.model.visible = false;
  person.wait = 3;
  person.visit = { type: "school", citizenId: id, buildingIndex: index };
  const learning = game.getSnapshot().citizenProfiles[id].learning;
  game.setSimulationModifiers({ educationMultiplier: 0 });
  assert.match(game.completeSchoolAttendance(id, index), /suspended/);
  assert.deepEqual(game.getSnapshot().citizenProfiles[id].learning, learning);
  game.setSimulationModifiers({ educationMultiplier: 1 });
  game.setSimulationModifiers({ closedBuildingTypes: ["high-school"] });
  residents.sync(game.getSnapshot());
  assert.equal(person.visit, null);
  assert.equal(person.wait, 0);
  assert.deepEqual(residents.update(0.1, game.getSnapshot()), []);
  assert.equal(person.inside, null);
  assert.equal(person.model.visible, true);
  assert.deepEqual(game.getSnapshot().citizenProfiles[id].learning, learning);
  assert.doesNotThrow(() => world(game, residents));
});

test("detention cancels an enrolled student's unfinished class without granting a degree or losing progress", () => {
  const { game, index, id } = schoolIsland();
  assert.equal(game.completeSchoolAttendance(id, index), null);
  game.advanceMonth();
  assert.equal(game.place("police-station", 180, 0), true);
  const police = game.getSnapshot().placed.at(-1);
  assert.equal(game.setBuildingWage(police.id, 20), null);
  assert.equal(game.place("prison", 220, 0), true);
  const residents = actors(game);
  const person = residents.people.find((person) => person.model.userData.citizenId === id);
  person.inside = index;
  person.insideRole = "student";
  person.wait = 3;
  person.visit = { type: "school", citizenId: id, buildingIndex: index };
  const learning = game.getSnapshot().citizenProfiles[id].learning;
  assert.equal(game.issueEdict("arrest", id), null);
  assert.equal(game.completeCitizenOrder(game.getSnapshot().citizenOrders[0].id), null);
  residents.sync(game.getSnapshot());
  assert.equal(game.getSnapshot().citizenSchools[id], null);
  assert.equal(person.visit, null);
  assert.equal(person.model.visible, false);
  assert.deepEqual(residents.update(10, game.getSnapshot()), []);
  assert.deepEqual(game.getSnapshot().citizenProfiles[id].learning, learning);
  assert.equal(game.getSnapshot().citizenProfiles[id].education, "none");
});

test("retained students have priority over younger new applicants when reduced staffing leaves only two seats", () => {
  const { game, school, index, id } = schoolIsland();
  for (let teacher = 1; teacher <= 5; teacher++) assert.equal(game.dismissCitizenWorker(teacher, school.id, true), null);
  assert.equal(schoolCapacity(game.getSnapshot(), index), 2);
  const save = game.createSave();
  const newcomer = save.nextCitizenId++;
  save.state.population++;
  save.state.citizenIds.push(newcomer);
  save.state.citizenProfiles[newcomer] = { ...createCitizenProfile(newcomer, currentMonthIndex(save.state), "Overseas"), bornAt: currentMonthIndex(save.state) - 18 * 12 };
  save.state.citizenNeeds[newcomer] = createCitizenNeeds();
  save.state.citizenWorkplaces[newcomer] = null;
  save.state.citizenSchools[newcomer] = null;
  game.restoreSave(save);
  assert.equal(game.setBuildingWage(school.id, 9), null);
  const state = game.getSnapshot();
  assert.equal(state.citizenSchools[id], school.id);
  assert.equal(state.citizenSchools[id + 1], school.id);
  assert.equal(state.citizenSchools[newcomer], null);
  assert.equal(state.citizenIds.filter((id) => state.citizenSchools[id] === school.id).length, 2);
});

test("mid-class version-6 saves retain progress, pending attendance, routes and RNG and complete exactly once after restore", () => {
  const { game, index, id } = schoolIsland();
  assert.equal(game.completeSchoolAttendance(id, index), null);
  game.advanceMonth();
  const residents = actors(game);
  const person = residents.people.find((person) => person.model.userData.citizenId === id);
  person.inside = index;
  person.insideRole = "student";
  person.model.visible = false;
  person.step = 2;
  person.wait = 1.5;
  person.visit = { type: "school", citizenId: id, buildingIndex: index };
  const save = world(game, residents);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(save.game)));
  const restored = actors(loaded);
  restored.restoreSave(save.residents, loaded.getSnapshot());
  assert.deepEqual(loaded.createSave(), save.game);
  assert.deepEqual(restored.createSave(loaded.getSnapshot()), save.residents);
  assert.equal(restored.update(1.6, loaded.getSnapshot()).length, 0);
  assert.doesNotThrow(() => world(loaded, restored), "A completed wait awaiting its reward must remain saveable.");
  const events = restored.update(0.01, loaded.getSnapshot());
  assert.deepEqual(events, [{ type: "school", citizenId: id, buildingIndex: index }]);
  assert.equal(loaded.completeSchoolAttendance(id, index), null);
  assert.equal(loaded.getSnapshot().citizenProfiles[id].learning.highSchool, 1 / 6);
  assert.match(loaded.completeSchoolAttendance(id, index), /already attended/);
  assert.equal(restored.update(0.01, loaded.getSnapshot()).length, 0);
});

test("invalid enrollment, learning dates, staffed seats and pending school rewards reject saves before mutation", () => {
  const { game, school, index, id } = schoolIsland();
  const save = game.createSave();
  const before = game.getSnapshot();
  for (const mutate of [
    (save) => { delete save.state.citizenSchools[id]; },
    (save) => { save.state.educationProgress.highSchool = 0.5; },
    (save) => { save.state.citizenSchools[id] = 999999; },
    (save) => { save.state.citizenSchools[1] = school.id; },
    (save) => { save.state.citizenProfiles[id].bornAt = currentMonthIndex(save.state) - 17 * 12; },
    (save) => { save.state.citizenProfiles[id].learning = { highSchool: 1, college: 0, lastAttendedAt: currentMonthIndex(save.state) }; },
    (save) => { save.state.citizenProfiles[id].learning = { highSchool: 0.5, college: 0, lastAttendedAt: null }; },
    (save) => { save.state.citizenProfiles[id].learning = { highSchool: 0, college: 0.5, lastAttendedAt: currentMonthIndex(save.state) }; },
    (save) => { save.state.citizenProfiles[id].learning = { highSchool: 0.5, college: 0, lastAttendedAt: currentMonthIndex(save.state) + 1 }; },
    (save) => { for (const id of save.state.citizenIds) save.state.citizenWorkplaces[id] = null; },
  ]) {
    const invalid = structuredClone(save);
    mutate(invalid);
    assert.throws(() => game.restoreSave(invalid), /Invalid save/);
    assert.equal(game.getSnapshot(), before);
  }
  const residents = actors(game);
  const person = residents.people.find((person) => person.model.userData.citizenId === id);
  person.inside = index;
  person.insideRole = "student";
  person.wait = 2;
  person.visit = { type: "school", citizenId: id, buildingIndex: index };
  const savedWorld = world(game, residents);
  for (const mutate of [
    (save) => { save.residents.people.find((person) => person.citizenId === id).visit.course = "college"; },
    (save) => { save.residents.people.find((person) => person.citizenId === id).insideRole = "guest"; },
    (save) => { save.game.state.citizenProfiles[id].learning = { highSchool: 0.5, college: 0, lastAttendedAt: currentMonthIndex(save.game.state) }; },
  ]) {
    const invalid = structuredClone(savedWorld);
    mutate(invalid);
    assert.throws(() => parseWorldSave(invalid), /Invalid save/);
  }
});
