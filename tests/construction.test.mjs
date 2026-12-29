import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { buildingCost, buildingFootprint, GameState, planCitizenAssignments } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { parseWorldSave } from "../src/logic/world-save.ts";
import { Terrain } from "../src/logic/terrain.ts";
import { Residents } from "../src/scene/residents.ts";
import {
  advanceSite, constructionCrews, constructionEta, constructionFraction, constructionPhase, constructionPoints,
  constructionRefund, constructionTotal, laborerPointsPerMonth, palaceCrewLaborers,
} from "../src/logic/construction.ts";

function island(options) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { life: "adults", ...options });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  return game;
}

const site = (game, type) => {
  const state = game.getSnapshot();
  const building = state.placed.find((entry) => entry.type === type);
  return { building, index: state.placed.indexOf(building), site: state.constructionSites.find((entry) => entry.buildingId === building?.id) };
};

/** Finishes every queued site with the palace crew by advancing whole months. */
function finishAll(game, limit = 120) {
  for (let month = 0; month < limit && game.getSnapshot().constructionSites.length; month++) game.advanceMonth();
  assert.equal(game.getSnapshot().constructionSites.length, 0, "construction should finish");
}

test("new normal islands mark construction sites that provide nothing until complete", () => {
  const game = island();
  assert.equal(game.getSnapshot().constructionMode, "sites");
  const before = game.getSnapshot();
  const cost = buildingCost("house", before);
  assert.equal(game.place("house", 0, 40, 3), true);
  const state = game.getSnapshot();
  const { building, index, site: pending } = site(game, "house");
  assert.equal(building.underConstruction, true);
  assert.equal(state.money, before.money - cost, "the price is charged once at placement");
  assert.equal(state.housing, before.housing, "an unfinished house shelters nobody");
  assert.deepEqual({ ...pending, buildingId: undefined, placedAt: undefined },
    { ...constructionPoints("house", 0, 3), buildingId: undefined, cost, progress: 0, priority: false, placedAt: undefined });
  assert.equal(pending.clearing, 3 * 40);
  assert.equal(constructionPhase(pending), "clearing");
  assert.equal(state.buildingOperation[index], 0);
  assert.ok(planCitizenAssignments(state).every((plan) => plan.home !== index));
});

test("without a staffed office a palace crew builds only the first queued site", () => {
  const game = island();
  assert.equal(game.place("house", 0, 40), true);
  assert.equal(game.place("country-house", 40, 40), true);
  const crews = constructionCrews(game.getSnapshot());
  const first = site(game, "house").site;
  assert.equal(crews.palaceCrewSite, first.buildingId);
  assert.equal(crews.laborers.get(first.buildingId), palaceCrewLaborers);
  assert.equal(crews.rates.size, 1, "the second site waits");
  game.advanceMonth();
  const after = game.getSnapshot();
  assert.equal(site(game, "house").site.progress, palaceCrewLaborers * laborerPointsPerMonth);
  assert.equal(after.constructionSites.find((entry) => entry.buildingId !== first.buildingId).progress, 0);
});

test("priority moves a site to the front of the crew queue without charging again", () => {
  const game = island();
  game.place("house", 0, 40);
  game.place("country-house", 40, 40);
  const money = game.getSnapshot().money;
  const second = site(game, "country-house").site;
  assert.equal(game.setConstructionPriority(second.buildingId, true), null);
  assert.equal(constructionCrews(game.getSnapshot()).palaceCrewSite, second.buildingId);
  assert.equal(game.getSnapshot().money, money);
  assert.equal(game.setConstructionPriority(999, true), "This building is not under construction.");
});

test("completed buildings start housing residents and hiring workers", () => {
  const game = island();
  game.place("market", 0, 40);
  const { building } = site(game, "market");
  assert.ok(Object.values(game.getSnapshot().citizenWorkplaces).every((workplace) => workplace !== building.id),
    "nobody is hired by an unfinished workplace");
  finishAll(game);
  const done = game.getSnapshot();
  const market = done.placed.find((entry) => entry.id === building.id);
  assert.equal(market.underConstruction, undefined);
  assert.match(done.notice, /Market is complete/);
  assert.ok(Object.values(done.citizenWorkplaces).some((workplace) => workplace === building.id), "workers apply once it is finished");
});

test("prerequisites and edicts require finished buildings", () => {
  const game = island();
  game.place("clinic", 0, 40);
  assert.equal(game.place("hospital", 40, 40), false);
  assert.match(game.getSnapshot().notice, /Requires a Clinic/);
  finishAll(game);
  assert.equal(game.place("hospital", 40, 40), true);
});

test("office laborers form crews of eight, apply experience to the structure only, and finish the site", () => {
  const game = island();
  game.place("construction-office", 0, 40);
  finishAll(game);
  const office = site(game, "construction-office");
  const workers = game.getSnapshot().citizenIds.filter((id) => game.getSnapshot().citizenWorkplaces[id] === office.building.id);
  assert.ok(workers.length > 0, "laborers are hired after the office is finished");
  game.place("house", -20, 60);
  const state = game.getSnapshot();
  const crews = constructionCrews(state);
  const pending = site(game, "house").site;
  assert.equal(crews.palaceCrewSite, null);
  assert.equal(crews.laborers.get(pending.buildingId), workers.length);
  assert.deepEqual(new Set(crews.assignments.keys()), new Set(workers));
  const plans = planCitizenAssignments(state);
  workers.forEach((id) => assert.equal(plans[state.citizenIds.indexOf(id)].site, site(game, "house").index,
    "laborers are dispatched to the site instead of the office"));
  // Experience only speeds the structure phase; groundwork uses the base rate.
  const skilled = advanceSite({ ...pending, progress: 0 }, 400, 100, 1);
  assert.equal(skilled.progress, Math.min(constructionTotal(pending), pending.preparation + (1 - pending.preparation / 100) * 400));
  assert.equal(constructionEta({ ...pending, progress: 0 }, 400, 100), pending.preparation / 100 + pending.structure / 400);
  finishAll(game);
});

test("cancelling refunds the unspent share, and demolishing a site cancels it", () => {
  const game = island();
  game.place("house", 0, 40);
  game.advanceMonth();
  const pending = site(game, "house").site;
  const refund = constructionRefund(pending);
  assert.equal(refund, Math.floor(pending.cost * (1 - constructionFraction(pending))));
  assert.ok(refund > 0 && refund < pending.cost);
  const money = game.getSnapshot().money;
  assert.equal(game.demolishBuilding(pending.buildingId), null);
  const after = game.getSnapshot();
  assert.equal(after.money, money + refund);
  assert.equal(after.constructionSites.length, 0);
  assert.ok(!after.placed.some((entry) => entry.id === pending.buildingId));
  assert.equal(game.cancelConstruction(pending.buildingId), "This building is not under construction.");
});

test("partial-month labor is applied once, survives saving, and is not repeated after loading", () => {
  const steady = island();
  steady.place("statue", 0, 40);
  const original = island();
  original.place("statue", 0, 40);
  original.advanceTime(2.4);
  const partial = site(original, "statue").site.progress;
  assert.ok(partial > 0, "labor accrues within the month");
  const loaded = new GameState();
  loaded.restoreSave(original.createSave());
  loaded.advanceTime(2.6);
  steady.advanceTime(5);
  assert.equal(site(loaded, "statue").site.progress, site(steady, "statue").site.progress);
});

test("instant islands, landmarks, shacks and roads skip construction sites", () => {
  const instant = island({ construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  instant.place("house", 0, 40);
  assert.equal(instant.getSnapshot().constructionSites.length, 0);
  assert.equal(site(instant, "house").building.underConstruction, undefined);
  const game = island();
  assert.equal(game.placeRoadTiles([{ x: 0, z: 10 }]), null);
  assert.equal(game.getSnapshot().constructionSites.length, 0);
  assert.equal(instant.enableConstructionSites(), null);
  assert.equal(instant.getSnapshot().constructionMode, "sites");
  assert.equal(instant.enableConstructionSites(), "Construction sites are already enabled.");
});

test("saves validate construction sites against unfinished buildings and employment", () => {
  const game = island();
  game.place("market", 0, 40);
  game.advanceMonth();
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)), save);
  const marketIndex = save.state.placed.findIndex((entry) => entry.type === "market");
  const market = save.state.placed[marketIndex];
  for (const corrupt of [
    (copy) => { delete copy.state.placed[marketIndex].underConstruction; },
    (copy) => { copy.state.constructionSites = []; },
    (copy) => { copy.state.constructionSites[0].progress = constructionTotal(copy.state.constructionSites[0]); },
    (copy) => { copy.state.constructionMode = "instant"; },
    (copy) => { copy.state.citizenWorkplaces[copy.state.citizenIds[0]] = market.id; },
    (copy) => { copy.state.placed[0].underConstruction = true; copy.state.constructionSites.push({ ...copy.state.constructionSites[0], buildingId: copy.state.placed[0].id }); },
  ]) {
    const copy = structuredClone(save);
    corrupt(copy);
    assert.throws(() => parseGameSave(copy), /Invalid save/);
  }
});

test("version-7 world files migrate to instant construction with no invented sites", () => {
  const game = island({ construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  game.place("house", 0, 40);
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
  const current = {
    version: 25, savedAt: "2026-11-28T10:00:00.000Z", game: game.createSave(), terrain: terrain.createSave(),
    trees: [], residents: residents.createSave(game.getSnapshot()),
    view: { dayElapsed: 0, camera: { x: 80, y: 100, z: 80 }, target: { x: 0, y: 3, z: 0 }, zoom: 1, grid: 0 },
  };
  const legacy = structuredClone(current);
  legacy.version = 7;
  delete legacy.game.state.lifeMode;
  for (const key of ["economyMode", "inventories", "inbound", "nextFreighterAt", "lastFreighter", "lastTrade", "housingMode", "lastRent", "paidServices", "serviceReceipts", "lastServiceRevenue"]) delete legacy.game.state[key];
  delete legacy.game.state.constructionMode;
  delete legacy.game.state.constructionSites;
  const migrated = parseWorldSave(legacy);
  assert.equal(migrated.version, 25);
  assert.equal(migrated.game.state.constructionMode, "instant");
  assert.deepEqual(migrated.game.state.constructionSites, []);
  const smuggled = structuredClone(legacy);
  smuggled.game.state.placed[2].underConstruction = true;
  assert.throws(() => parseWorldSave(smuggled), /not part of this legacy format/);
});

test("a farm still being built changes crop without a replanting wait", () => {
  const game = island();
  assert.equal(game.place("farm", 0, 80, 0, { soil: { corn: 0.9, coffee: 0.4 } }), true);
  const index = game.getSnapshot().placed.length - 1;
  game.setBuildingCrop(index, "coffee");
  const farm = game.getSnapshot().placed[index];
  assert.equal(farm.underConstruction, true);
  assert.equal(farm.crop, "coffee");
  assert.equal(farm.cropReadyAt, undefined);
  assert.equal(farm.sownAt, undefined);
});
