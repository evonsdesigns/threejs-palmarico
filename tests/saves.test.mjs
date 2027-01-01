import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildingFootprint, buildings, GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { decodeWorldSave, parseWorldSave } from "../src/logic/world-save.ts";
import { Terrain } from "../src/logic/terrain.ts";
import { Residents } from "../src/scene/residents.ts";

function island() {
  const game = new GameState();
  game.initializeShowcase(buildings.map((building, index) => ({
    type: building.id, x: (index % 10) * 48 - 216, z: Math.floor(index / 10) * 50 - 225, ...(building.id === "colonial-fort" ? { development: "dungeon" } : {}),
  })));
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 5000 });
  return game;
}

function routines(game) {
  const models = new Map();
  const residents = new Residents(new THREE.Scene(), () => 3, [], (index) => {
    const building = game.getSnapshot().placed[index];
    if (!models.has(building.id)) {
      const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
      model.position.set(building.x, 3, building.z);
      models.set(building.id, model);
    }
    return models.get(building.id);
  });
  residents.sync(game.getSnapshot());
  return residents;
}

function world(game, residents) {
  const terrain = new Terrain(128);
  terrain.heights.fill(3);
  terrain.types.fill(2);
  for (const building of game.getSnapshot().placed) terrain.grade(buildingFootprint(building), 3);
  return parseWorldSave({
    version: 25, savedAt: "2026-11-27T20:00:00.000Z", game: game.createSave(), terrain: terrain.createSave(),
    trees: [], residents: residents.createSave(game.getSnapshot()),
    view: { dayElapsed: 70, camera: { x: 80, y: 100, z: 80 }, target: { x: 0, y: 3, z: 0 }, zoom: 1, grid: 1 },
  });
}

function removeRecruitment(save) {
  removeSchooling(save);
  delete save.game.state.recruitmentOrders;
  delete save.game.state.overseasHires;
  for (const profile of Object.values(save.game.state.citizenProfiles)) delete profile.arrivalDockId;
}

function removeSchooling(save) {
  removeWorkAttendance(save);
  delete save.game.state.schoolingMode;
  delete save.game.state.citizenSchools;
  for (const profile of Object.values(save.game.state.citizenProfiles)) delete profile.learning;
}

function removeLife(save) {
  for (const key of ["economyMode", "inventories", "inbound", "nextFreighterAt", "lastFreighter", "lastTrade", "housingMode", "lastRent", "paidServices", "serviceReceipts", "lastServiceRevenue"]) delete save.game.state[key];
  delete save.game.state.lifeMode;
  for (const profile of Object.values(save.game.state.citizenProfiles)) { delete profile.spouseId; delete profile.parentIds; delete profile.crimes; delete profile.hunger; }
}

function removeConstruction(save) {
  removeLife(save);
  delete save.game.state.constructionMode;
  delete save.game.state.constructionSites;
  for (const building of save.game.state.placed) delete building.underConstruction;
}

function removeWorkAttendance(save) {
  removeConstruction(save);
  delete save.game.state.workExperienceMode;
  for (const profile of Object.values(save.game.state.citizenProfiles)) delete profile.lastWorkedAt;
}

test("save/load preserves clocks, RNG, policy and election state, reservations, and never-reused identities", () => {
  const original = island();
  original.setSimulationModifiers({ swissSkimRate: 0.1 });
  original.advanceMonth();
  original.issueEdict("special-building-permit");
  assert.equal(original.issueEdict("bribe", 1), null);
  assert.equal(original.issueEdict("capture", 2), null);
  original.setCitizenOrderStatus(original.getSnapshot().citizenOrders[0].id, "en-route");
  assert.equal(original.issueEdict("early-elections"), null);
  original.advanceTime(4.6);
  const house = original.getSnapshot().placed.find((building) => building.type === "house");
  assert.equal(original.demolishBuilding(house.id), null);
  const save = original.createSave();
  const loaded = new GameState();
  let updates = 0;
  loaded.subscribe(() => updates++);
  loaded.restoreSave(JSON.parse(JSON.stringify(save)));
  assert.equal(updates, 1);
  assert.deepEqual(loaded.createSave(), save);
  assert.equal(loaded.getSnapshot().prisoners.length, 0);
  for (const game of [original, loaded]) {
    game.advanceTime(5.2);
    assert.equal(game.getSnapshot().month, save.state.month);
    game.advanceTime(0.4);
    assert.equal(game.getSnapshot().month, save.state.month + 1);
    assert.equal(game.place("house", house.x, house.z), true);
    assert.ok(game.getSnapshot().placed.at(-1).id > house.id);
    assert.equal(game.completeCitizenOrder(game.getSnapshot().citizenOrders[0].id), null);
  }
  assert.deepEqual(loaded.createSave(), original.createSave());
  assert.equal(loaded.getSnapshot().money, original.getSnapshot().money);
  assert.equal(loaded.getSnapshot().slushFund, original.getSnapshot().slushFund);
});

test("invalid saves are rejected before mutating the running game", () => {
  const game = island();
  const save = game.createSave();
  const snapshot = game.getSnapshot();
  for (const corrupt of [
    (save) => { save.state.citizenIds[1] = save.state.citizenIds[0]; },
    (save) => { save.state.placed[1].id = save.state.placed[0].id; },
    (save) => { save.nextBuildingId = 1; },
    (save) => { save.state.placed[0].type = "not-a-building"; },
    (save) => { save.state.citizenNeeds[1].levels.food = NaN; },
    (save) => { delete save.state.citizenNeeds[1]; },
    (save) => { delete save.state.citizenProfiles[1]; },
    (save) => { save.state.citizenProfiles[1].wealth = -1; },
    (save) => { save.state.citizenProfiles[1].bornAt = save.state.citizenProfiles[1].arrivedAt + 1; },
    (save) => { save.state.citizenProfiles[1].name = " "; },
    (save) => { save.state.touristGuests[0] = [1]; },
    (save) => { save.unrecognized = true; },
  ]) {
    const changed = structuredClone(save);
    corrupt(changed);
    assert.throws(() => game.restoreSave(changed), /Invalid save/);
    assert.equal(game.getSnapshot(), snapshot);
    assert.deepEqual(game.createSave(), save);
  }
});

test("world files preserve terrain locks and routes and reject broken dimensions, identities and unsupported versions", () => {
  const game = island();
  const residents = routines(game);
  const save = world(game, residents);
  const decoded = decodeWorldSave(JSON.stringify(save));
  assert.deepEqual(decoded, save);
  const restoredTerrain = new Terrain(save.terrain.size);
  let redraws = 0;
  restoredTerrain.onChange(() => redraws++);
  restoredTerrain.restoreSave(decoded.terrain);
  assert.equal(redraws, 1);
  assert.deepEqual(restoredTerrain.createSave(), save.terrain);
  for (const corrupt of [
    (save) => { save.version = 26; },
    (save) => { save.terrain.heights.pop(); },
    (save) => { save.residents.people[0].insideId = 999999; save.residents.people[0].insideRole = "guest"; },
    (save) => { save.residents.people[0].x = 99999; },
    (save) => { save.game.state.placed[1].x = save.game.state.placed[0].x; save.game.state.placed[1].z = save.game.state.placed[0].z; },
  ]) {
    const changed = structuredClone(save);
    corrupt(changed);
    assert.throws(() => parseWorldSave(changed), /Invalid save/);
  }
  assert.throws(() => decodeWorldSave("{broken"), SyntaxError);
  assert.throws(() => decodeWorldSave(" ".repeat(16000001)), /16 MB/);
});

test("save during an indoor visit restores its remaining wait and rewards it exactly once", () => {
  const game = island();
  for (let month = 0; month < 10; month++) game.advanceMonth();
  const residents = routines(game);
  const state = game.getSnapshot();
  const market = state.placed.findIndex((building) => building.type === "market");
  const person = residents.people[0];
  person.inside = market;
  person.insideRole = "guest";
  person.model.visible = false;
  person.step = 0;
  person.wait = 1.5;
  person.visit = { type: "service", citizenId: 1, buildingIndex: market, need: "food" };
  const save = world(game, residents);
  const loaded = new GameState();
  loaded.restoreSave(save.game);
  const restored = routines(loaded);
  restored.restoreSave(save.residents, loaded.getSnapshot());
  assert.deepEqual(restored.createSave(loaded.getSnapshot()), save.residents);
  assert.equal(restored.update(1, loaded.getSnapshot()).filter((event) => event.type === "service").length, 0);
  restored.update(0.6, loaded.getSnapshot());
  const events = restored.update(0.01, loaded.getSnapshot()).filter((event) => event.type === "service");
  assert.equal(events.length, 1);
  assert.equal(loaded.completeCitizenService(events[0].citizenId, events[0].buildingIndex, events[0].need), null);
  assert.match(loaded.completeCitizenService(1, market, "food"), /already been served/);
  assert.equal(restored.update(0.01, loaded.getSnapshot()).filter((event) => event.type === "service" && event.citizenId === 1).length, 0);
  assert.equal(loaded.getSnapshot().citizenServiceUsage[market], 1);
});

test("restored walking and officer paths preserve RNG and pending dispatch without creating payments or arrivals", () => {
  const game = island();
  assert.equal(game.issueEdict("capture", 2), null);
  const residents = routines(game);
  residents.update(0.01, game.getSnapshot());
  const state = game.getSnapshot();
  const beforeMoney = state.money;
  const save = residents.createSave(state);
  assert.equal(save.officers.length, 1);
  const restored = routines(game);
  restored.restoreSave(save, state);
  assert.deepEqual(restored.createSave(state), save);
  const events = restored.update(0, state);
  assert.deepEqual(events, []);
  assert.equal(game.getSnapshot().money, beforeMoney);
  assert.equal(game.getSnapshot().prisoners.length, 0);
  assert.equal(game.getSnapshot().citizenOrders.length, 1);
  assert.equal(parseGameSave(game.createSave()).state.citizenOrders[0].id, state.citizenOrders[0].id);
});

test("version-1 islands migrate profiles once without replaying historical bribes or tax cuts", () => {
  const game = island();
  game.advanceMonth();
  assert.equal(game.issueEdict("bribe", 1), null);
  assert.equal(game.issueEdict("tax-cut"), null);
  const save = world(game, routines(game));
  const legacy = structuredClone(save);
  legacy.version = 1;
  removeRecruitment(legacy);
  delete legacy.game.state.citizenProfiles;
  delete legacy.game.state.employmentMode;
  delete legacy.game.state.citizenWorkplaces;
  delete legacy.game.state.educationProgress;
  delete legacy.game.state.employmentDismissals;
  const migrated = decodeWorldSave(JSON.stringify(legacy));
  assert.equal(migrated.version, 25);
  assert.equal(migrated.game.state.citizenProfiles[1].wealth, 0);
  assert.equal(legacy.version, 1);
  assert.equal(legacy.game.state.citizenProfiles, undefined);
  const loaded = new GameState();
  loaded.restoreSave(migrated.game);
  assert.equal(loaded.getSnapshot().money, save.game.state.money);
  assert.deepEqual(loaded.getSnapshot().activeEdicts, save.game.state.activeEdicts);
  assert.deepEqual(parseWorldSave(migrated), migrated);
  assert.equal(loaded.createSave().state.citizenProfiles[1].wealth, 0);
});

test("version-2 profile saves retain names, ages and cash while preserving the old economy until explicit employment conversion", () => {
  const game = island();
  assert.equal(game.issueEdict("bribe", 1), null);
  const current = world(game, routines(game));
  const legacy = structuredClone(current);
  legacy.version = 2;
  removeRecruitment(legacy);
  for (const key of ["employmentMode", "citizenWorkplaces", "educationProgress", "employmentDismissals"]) delete legacy.game.state[key];
  for (const profile of Object.values(legacy.game.state.citizenProfiles)) {
    delete profile.education;
    delete profile.experience;
    delete profile.draft;
    delete profile.job;
  }
  const migrated = parseWorldSave(legacy);
  assert.equal(migrated.version, 25);
  assert.equal(migrated.game.state.employmentMode, "pooled");
  const loaded = new GameState();
  loaded.restoreSave(migrated.game);
  assert.equal(loaded.getSnapshot().money, game.getSnapshot().money);
  assert.equal(loaded.getSnapshot().balance, game.getSnapshot().balance);
  assert.equal(loaded.getSnapshot().citizenProfiles[1].wealth, 1000);
  assert.equal(loaded.getSnapshot().citizenProfiles[1].name, legacy.game.state.citizenProfiles[1].name);
  const before = loaded.getSnapshot();
  assert.equal(loaded.enableIndividualEmployment(), null);
  assert.equal(loaded.getSnapshot().money, before.money);
  assert.equal(loaded.getSnapshot().citizenProfiles[1].wealth, before.citizenProfiles[1].wealth);
  assert.equal(loaded.getSnapshot().employmentMode, "individual");
  assert.ok(loaded.getSnapshot().buildingPayroll.some((amount) => amount > 0));
  assert.equal(legacy.version, 2);
});

test("version-3 worker saves migrate without changing assignments, wages, cash, registrations or routines", () => {
  const game = island();
  assert.equal(game.enableIndividualEmployment(), null);
  game.advanceMonth();
  const current = world(game, routines(game));
  const legacy = structuredClone(current);
  legacy.version = 3;
  removeRecruitment(legacy);
  delete legacy.game.state.employmentDismissals;
  assert.deepEqual(parseWorldSave(legacy), current);
  const loaded = new GameState();
  loaded.restoreSave(parseWorldSave(legacy).game);
  assert.deepEqual(loaded.createSave(), game.createSave());
  assert.equal(legacy.version, 3);
});

test("version-4 dismissal saves migrate with their restrictions intact and no invented recruitment payments or arrivals", () => {
  const game = island();
  assert.equal(game.enableIndividualEmployment(), null);
  const state = game.getSnapshot();
  const id = state.citizenIds.find((id) => state.citizenWorkplaces[id] !== null);
  assert.equal(game.dismissCitizenWorker(id, state.citizenWorkplaces[id], true), null);
  const current = world(game, routines(game));
  const legacy = structuredClone(current);
  legacy.version = 4;
  removeRecruitment(legacy);
  assert.deepEqual(parseWorldSave(legacy), current);
  const injected = structuredClone(legacy);
  injected.game.state.recruitmentOrders = [];
  assert.throws(() => parseWorldSave(injected), /not part of this legacy format/);
  assert.equal(legacy.version, 4);
});

test("whole-island files retain a paid recruit in transit and preserve routines without charging or arriving on load", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  game.advanceMonth();
  assert.equal(game.place("church", 100, 0), true);
  const church = game.getSnapshot().placed.at(-1);
  assert.equal(game.place("dock", 60, 0), true);
  assert.equal(game.recruitEducatedWorker(church.id, 500), null);
  const save = world(game, routines(game));
  const decoded = decodeWorldSave(JSON.stringify(save));
  const loaded = new GameState();
  loaded.restoreSave(decoded.game);
  const restored = routines(loaded);
  restored.restoreSave(decoded.residents, loaded.getSnapshot());
  assert.deepEqual(loaded.createSave(), save.game);
  assert.deepEqual(restored.createSave(loaded.getSnapshot()), save.residents);
  assert.equal(loaded.getSnapshot().population, 8);
  assert.equal(loaded.getSnapshot().recruitmentOrders.length, 1);
});

test("version-5 recruitment saves retain legacy education until explicit attendance conversion, without losing degrees or fractions on load", () => {
  const game = island();
  assert.equal(game.enableIndividualEmployment(), null);
  game.advanceMonth();
  const current = world(game, routines(game));
  const legacy = structuredClone(current);
  legacy.version = 5;
  removeSchooling(legacy);
  const migrated = parseWorldSave(legacy);
  assert.deepEqual(migrated, current);
  assert.equal(migrated.game.state.schoolingMode, "credits");
  const loaded = new GameState();
  loaded.restoreSave(migrated.game);
  const before = loaded.createSave();
  assert.deepEqual(before.state.educationProgress, legacy.game.state.educationProgress);
  assert.equal(loaded.enableSchoolAttendance(), null);
  const converted = loaded.getSnapshot();
  assert.equal(converted.schoolingMode, "attendance");
  assert.equal(converted.money, before.state.money);
  assert.deepEqual(converted.citizenProfiles, before.state.citizenProfiles);
  assert.deepEqual(converted.educationProgress, { highSchool: 0, college: 0 });
  assert.doesNotThrow(() => loaded.createSave());
  for (const mutate of [
    (save) => { save.game.state.schoolingMode = "attendance"; },
    (save) => { save.game.state.citizenProfiles[1].learning = { highSchool: 0, college: 0, lastAttendedAt: null }; },
    (save) => { save.residents.people[0].insideRole = "student"; },
  ]) {
    const invalid = structuredClone(legacy);
    mutate(invalid);
    assert.throws(() => parseWorldSave(invalid), /not part of this legacy format/);
  }
  assert.equal(legacy.version, 5);
});

test("version-6 schooling saves preserve enrollment and learning while retaining assigned-month experience until conversion", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  game.advanceMonth();
  assert.equal(game.place("high-school", 60, 0), true);
  const school = game.getSnapshot().placed.at(-1);
  const student = game.getSnapshot().citizenIds.find((id) => game.getSnapshot().citizenSchools[id] === school.id);
  assert.ok(student);
  assert.equal(game.completeSchoolAttendance(student, game.getSnapshot().placed.length - 1), null);
  const saved = game.createSave();
  saved.state.workExperienceMode = "assigned";
  game.restoreSave(saved);
  const current = world(game, routines(game));
  const legacy = structuredClone(current);
  legacy.version = 6;
  removeWorkAttendance(legacy);
  const migrated = parseWorldSave(legacy);
  assert.deepEqual(migrated, current);
  assert.equal(migrated.game.state.workExperienceMode, "assigned");
  assert.equal(migrated.game.state.schoolingMode, "attendance");
  const loaded = new GameState();
  loaded.restoreSave(migrated.game);
  const profiles = loaded.getSnapshot().citizenProfiles;
  const schools = loaded.getSnapshot().citizenSchools;
  assert.equal(loaded.enableWorkAttendance(), null);
  assert.deepEqual(loaded.getSnapshot().citizenProfiles, profiles);
  assert.equal(loaded.getSnapshot().citizenSchools, schools);
  assert.doesNotThrow(() => loaded.createSave());
  for (const mutate of [
    (save) => { save.game.state.workExperienceMode = "attendance"; },
    (save) => { save.game.state.citizenProfiles[1].lastWorkedAt = save.game.state.year * 12 + save.game.state.month - 1; },
    (save) => { save.residents.people[0].visit = { buildingId: school.id, profession: "high-school" }; },
  ]) {
    const invalid = structuredClone(legacy);
    mutate(invalid);
    assert.throws(() => parseWorldSave(invalid), /not part of this legacy format/);
  }
  assert.equal(legacy.version, 6);
});

test("a game with shacks still standing on a building site saves and loads", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "sites", life: "adults", money: 100000 });
  for (let spot = 0; game.shelterShortfall() > 0 && spot < 40; spot++) game.addShack(-150 + (spot % 6) * 4 + 2, 90 + Math.floor(spot / 6) * 4 + 2);
  const shack = game.getSnapshot().placed.find((building) => building.type === "shack");
  assert.ok(game.place("market", shack.x, shack.z));
  assert.ok(game.getSnapshot().constructionSites[0].shacks.length > 0);
  const save = JSON.parse(JSON.stringify(world(game, routines(game))));
  assert.doesNotThrow(() => parseWorldSave(save));
  // Anywhere but on the lot replacing it, a shack may not overlap a building.
  delete save.game.state.constructionSites[0].shacks;
  assert.throws(() => parseWorldSave(save), /overlap/);
});

test("the game saves at any moment of the month", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { population: 20 });
  for (let step = 0; step < 24; step++) {
    game.advanceTime(0.9);
    const save = game.createSave();
    assert.deepEqual(parseGameSave(structuredClone(save)).elapsed, save.elapsed);
  }
});

test("goods waiting at an airport can be saved", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", population: 20, money: 100000 });
  assert.equal(game.place("airport", 120, 0), true);
  const airport = game.getSnapshot().placed.at(-1).id;
  game.update({ inventories: { [airport]: { jewelry: 5 } } });
  assert.deepEqual(parseGameSave(structuredClone(game.createSave())).state.inventories, { [airport]: { jewelry: 5 } });
});
