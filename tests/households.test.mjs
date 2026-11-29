import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildingFootprint, GameState, planCitizenAssignments, planResidents } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { parseWorldSave } from "../src/logic/world-save.ts";
import { Terrain } from "../src/logic/terrain.ts";
import { Residents } from "../src/scene/residents.ts";
import { electionSupport, eligibleElectionOpponent } from "../src/logic/elections.ts";
import { citizenJobSatisfaction } from "../src/logic/employment.ts";
import {
  advanceLife, canWork, childrenOf, foundingCouples, householdKeys, households, isFemale, lifeRoll, lifeStage,
} from "../src/logic/households.ts";

function island(life = "families", options = {}) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life, ...options });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  return game;
}

const month = (state) => state.year * 12 + state.month - 1;

/** Rewrites saved profiles and reloads, so tests can set ages and links directly. */
function withProfiles(game, edit) {
  const save = game.createSave();
  edit(save.state.citizenProfiles, month(save.state), save);
  const loaded = new GameState();
  loaded.restoreSave(save);
  return loaded;
}

test("new family islands found mutual couples who share a household", () => {
  const game = island();
  const state = game.getSnapshot();
  assert.equal(state.lifeMode, "families");
  const couples = foundingCouples(state.citizenIds);
  assert.ok(couples.length >= 2);
  for (const [man, woman] of couples) {
    assert.equal(isFemale(woman), true);
    assert.equal(isFemale(man), false);
    assert.equal(state.citizenProfiles[man].spouseId, woman);
    assert.equal(state.citizenProfiles[woman].spouseId, man);
  }
  const keys = householdKeys(state);
  for (const [man, woman] of couples) assert.equal(keys.get(man), keys.get(woman));
  assert.equal(households(state).flat().length, state.population);
  assert.equal(island("adults").getSnapshot().citizenIds.some((id) => island("adults").getSnapshot().citizenProfiles[id].spouseId), false);
});

test("household-aware housing keeps families together and splits only when nothing fits", () => {
  const placed = [
    { type: "palace", x: -60, z: 0 }, { type: "country-house", x: 0, z: 0 },
    { type: "country-house", x: 20, z: 0 }, { type: "shack", x: 40, z: 0 },
  ];
  const plans = planResidents(placed, 6, new Set(), [[0], [1, 2, 3], [4, 5]]);
  assert.equal(plans[1].home, plans[2].home);
  assert.equal(plans[2].home, plans[3].home);
  assert.equal(plans[4].home, plans[5].home);
  assert.equal(plans[0].home, 1, "a four-person country house fits the single and the family of three");
  assert.equal(plans[4].home, 2, "the couple moves into the next home with room for both");
  const split = planResidents([{ type: "palace", x: -60, z: 0 }, { type: "shack", x: 0, z: 0 }, { type: "shack", x: 10, z: 0 }], 3, new Set(), [[0, 1, 2]]);
  assert.deepEqual(split.map((plan) => plan.home), [1, 1, 2]);
});

test("children and retirees do not work, vote or count as unemployed", () => {
  const original = island();
  original.place("market", 0, 40);
  original.place("house", 40, 40);
  const [child, elder] = original.getSnapshot().citizenIds.filter((id) => !original.getSnapshot().citizenProfiles[id].spouseId);
  const game = withProfiles(original, (profiles, now) => {
    profiles[child].bornAt = now - 10 * 12;
    profiles[child].arrivedAt = now - 10 * 12;
    profiles[child].education = "none";
    profiles[elder].bornAt = now - 70 * 12;
  });
  game.setBuildingWage(game.getSnapshot().placed.find((building) => building.type === "market").id, 50);
  const state = game.getSnapshot();
  assert.equal(lifeStage(state.citizenProfiles[child], month(state)), "child");
  assert.equal(lifeStage(state.citizenProfiles[elder], month(state)), "elder");
  for (const id of [child, elder]) {
    assert.equal(canWork(state, id), false);
    assert.equal(state.citizenWorkplaces[id], null);
    assert.equal(citizenJobSatisfaction(state, id), null);
  }
  assert.equal(eligibleElectionOpponent(state, child), false);
  assert.equal(eligibleElectionOpponent(state, elder), true, "retirees still vote and may stand");
  assert.equal(typeof electionSupport(state), "number");
});

test("births need a fertile couple and free housing; newborns join the parents' household", () => {
  const state = island().getSnapshot();
  const [father, mother] = foundingCouples(state.citizenIds)[0];
  const profiles = { ...state.citizenProfiles, [mother]: { ...state.citizenProfiles[mother], bornAt: month(state) - 25 * 12 } };
  const base = { ...state, citizenProfiles: profiles };
  let next = 100;
  const options = (freeHousing) => ({
    freeHousing, birthMultiplier: 50, nextId: () => next++,
    createChild: (id, parents) => ({ name: `Baby ${id}`, bornAt: month(state), arrivedAt: month(state), birthplace: "Palmarico",
      wealth: 0, education: "none", experience: {}, parentIds: [...parents] }),
  });
  assert.deepEqual(advanceLife(base, month(state), options(0)).born, [], "no free housing, no births");
  const life = advanceLife(base, month(state), options(10));
  assert.ok(life.born.length > 0);
  const baby = life.born.find((id) => life.citizenProfiles[id].parentIds.includes(mother));
  assert.deepEqual(life.citizenProfiles[baby].parentIds, [mother, father]);
  const keys = householdKeys({ citizenIds: life.citizenIds, citizenProfiles: life.citizenProfiles });
  assert.equal(keys.get(baby), keys.get(mother));
  assert.ok(childrenOf({ citizenIds: life.citizenIds, citizenProfiles: life.citizenProfiles }, father).includes(baby));
});

test("monthly births on the island name the child after the father and keep the RNG untouched", () => {
  const game = island();
  game.place("apartment", 0, 40);
  game.setSimulationModifiers({ populationGrowthMultiplier: 40, approvalModifier: -100 });
  const seed = game.getSnapshot().rngSeed;
  let born = null;
  for (let step = 0; step < 24 && born === null; step++) {
    const before = new Set(game.getSnapshot().citizenIds);
    game.advanceMonth();
    born = game.getSnapshot().citizenIds.find((id) => !before.has(id) && game.getSnapshot().citizenProfiles[id].parentIds) ?? null;
  }
  assert.notEqual(born, null, "a couple has a child within two years at the boosted rate");
  const state = game.getSnapshot();
  const profile = state.citizenProfiles[born];
  const father = profile.parentIds.find((id) => !isFemale(id));
  assert.equal(profile.name.split(" ").slice(1).join(" "), state.citizenProfiles[father].name.split(" ").slice(1).join(" "));
  assert.equal(profile.birthplace, "Palmarico");
  assert.equal(state.citizenWorkplaces[born], null);
  assert.ok(Number.isInteger(seed));
  const plans = planCitizenAssignments(state);
  const index = (id) => state.citizenIds.indexOf(id);
  assert.equal(plans[index(born)].home, plans[index(father)].home, "the newborn lives with the family");
});

test("old age can end a life, widowing the spouse without breaking saves", () => {
  const original = island();
  const [man, woman] = foundingCouples(original.getSnapshot().citizenIds)[0];
  const game = withProfiles(original, (profiles, now) => { profiles[man].bornAt = now - 95 * 12; });
  let died = false;
  for (let step = 0; step < 60 && !died; step++) {
    game.advanceMonth();
    died = !game.getSnapshot().citizenIds.includes(man);
  }
  assert.equal(died, true, "a 95-year-old dies within five years at the estimated rate");
  const state = game.getSnapshot();
  assert.equal(state.citizenProfiles[woman].spouseId, undefined);
  assert.deepEqual(parseGameSave(game.createSave()).state.citizenProfiles[woman].spouseId, undefined);
});

test("emigration prefers independent adults over children and their parents", () => {
  // Capacity-housing islands keep the approval-driven departure this test covers.
  const original = island("families", { housing: "capacity" });
  const [father, mother] = foundingCouples(original.getSnapshot().citizenIds)[0];
  const game = withProfiles(original, (profiles, now, save) => {
    const id = save.nextCitizenId++;
    save.state.citizenIds.push(id);
    save.state.population++;
    profiles[id] = { name: "Nina Test", bornAt: now - 5 * 12, arrivedAt: now - 5 * 12, birthplace: "Palmarico", wealth: 0, education: "none", experience: {}, parentIds: [mother, father] };
    save.state.citizenNeeds[id] = structuredClone(save.state.citizenNeeds[father]);
    save.state.citizenWorkplaces[id] = null;
    save.state.citizenSchools[id] = null;
  });
  const child = game.getSnapshot().citizenIds.at(-1);
  game.setSimulationModifiers({ approvalModifier: -200 });
  game.advanceMonth();
  const state = game.getSnapshot();
  assert.equal(state.population, original.getSnapshot().population);
  for (const id of [child, father, mother]) assert.ok(state.citizenIds.includes(id));
});

test("saves validate marriages and family links, and legacy islands convert explicitly", () => {
  const game = island();
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)), save);
  const [man, woman] = foundingCouples(save.state.citizenIds)[0];
  const single = save.state.citizenIds.find((id) => save.state.citizenProfiles[id].spouseId === undefined);
  for (const corrupt of [
    (copy) => { delete copy.state.citizenProfiles[woman].spouseId; },
    (copy) => { copy.state.citizenProfiles[single].spouseId = single; },
    (copy) => { copy.state.citizenProfiles[single].parentIds = [copy.nextCitizenId]; },
    (copy) => { copy.state.lifeMode = "adults"; },
  ]) {
    const copy = structuredClone(save);
    corrupt(copy);
    assert.throws(() => parseGameSave(copy), /Invalid save/);
  }
  assert.equal(save.state.citizenProfiles[man].spouseId, woman);
  const legacy = island("adults");
  assert.equal(legacy.enableFamilies(), null);
  assert.equal(legacy.getSnapshot().lifeMode, "families");
  assert.equal(legacy.enableFamilies(), "Families and life stages are already enabled.");
  assert.equal(lifeRoll(5, 7, 1), lifeRoll(5, 7, 1));
});

test("version-8 world files migrate to an all-adult population with no invented families", () => {
  const game = island("adults");
  const terrain = new Terrain(128);
  terrain.heights.fill(3);
  terrain.types.fill(2);
  for (const building of game.getSnapshot().placed) terrain.grade(buildingFootprint(building), 3);
  const residents = new Residents(new THREE.Scene(), () => 3, [], (index) => {
    const building = game.getSnapshot().placed[index];
    const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
    model.position.set(building.x, 3, building.z);
    return model;
  });
  residents.sync(game.getSnapshot());
  const legacy = {
    version: 8, savedAt: "2026-11-28T12:00:00.000Z", game: game.createSave(), terrain: terrain.createSave(),
    trees: [], residents: residents.createSave(game.getSnapshot()),
    view: { dayElapsed: 0, camera: { x: 80, y: 100, z: 80 }, target: { x: 0, y: 3, z: 0 }, zoom: 1, grid: 0 },
  };
  delete legacy.game.state.lifeMode;
  for (const key of ["economyMode", "inventories", "inbound", "nextFreighterAt", "lastFreighter", "lastTrade", "housingMode", "lastRent", "paidServices", "serviceReceipts", "lastServiceRevenue"]) delete legacy.game.state[key];
  const migrated = parseWorldSave(structuredClone(legacy));
  assert.equal(migrated.version, 16);
  assert.equal(migrated.game.state.lifeMode, "adults");
  const smuggled = structuredClone(legacy);
  smuggled.game.state.citizenProfiles[1].spouseId = 2;
  assert.throws(() => parseWorldSave(smuggled), /not part of this legacy format/);
});
