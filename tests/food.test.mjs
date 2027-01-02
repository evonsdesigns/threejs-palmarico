import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { Carts } from "../src/scene/carts.ts";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { citizenThoughts } from "../src/logic/thoughts.ts";
import { chooseCitizenService, citizenServiceBlock } from "../src/logic/citizen-needs.ts";
import { citizenStatus } from "../src/logic/citizens.ts";
import { advanceHunger, isFamine, keepRate, marketPantry, pantryFor, producerPantry, restockPantries, starvationGrace } from "../src/logic/food.ts";

test("producers stock meals, stocks spoil, and staffed markets buy from the nearest producer", () => {
  const placed = [{ id: 1, type: "farm", crop: "corn", x: 0, z: 0 }, { id: 2, type: "market", x: 10, z: 0 }, { id: 3, type: "market", x: 200, z: 0 }];
  const first = restockPantries({ placed, buildingProductivity: [1, 0, 0], buildingOperation: [1, 1, 0], foodStocks: {} });
  assert.ok(first.produced > 0);
  assert.ok(first.stocks[2] > 0, "the staffed market buys food");
  assert.equal(first.stocks[3], undefined, "an unstaffed market buys nothing");
  assert.ok(first.stocks[2] <= marketPantry && (first.stocks[1] ?? 0) <= producerPantry);
  const idle = restockPantries({ placed, buildingProductivity: [0, 0, 0], buildingOperation: [1, 0, 0], foodStocks: { 2: 50 } });
  assert.equal(idle.stocks[2], 50 * keepRate, "meals spoil each month");
  const gone = restockPantries({ placed: placed.slice(0, 1), buildingProductivity: [0], buildingOperation: [0], foodStocks: { 2: 50 } });
  assert.equal(gone.stocks[2], undefined, "demolished pantries lose their stock");
});

function citizen(levels) {
  return { levels: { food: 50, health: 80, ...levels }, lastVisits: {} };
}

test("hunger counts months, wears down health, and starvation follows only after the grace months", () => {
  const state = {
    citizenIds: [1, 2], prisoners: [], placed: [], month: 0, year: 1950,
    citizenProfiles: { 1: { name: "A", birthMonth: -12 * 30, wealth: 0 }, 2: { name: "B", birthMonth: -12 * 30, wealth: 0, hunger: 1 } },
    citizenNeeds: { 1: citizen({ food: 60 }), 2: citizen({ food: 5 }) },
  };
  const month = advanceHunger(state, 100);
  assert.equal(month.hungry, 1);
  assert.equal(month.citizenProfiles[2].hunger, 2);
  assert.equal(month.citizenNeeds[2].levels.health, 72);
  assert.equal(month.citizenProfiles[1].hunger, undefined);
  assert.deepEqual(month.starved, [], "no one starves within the grace months");

  let starved = false;
  for (let m = 0; m < 40 && !starved; m++) {
    starved = advanceHunger({ ...state, citizenProfiles: { ...state.citizenProfiles, 2: { ...state.citizenProfiles[2], hunger: starvationGrace + 3 } } }, 200 + m).starved.includes(2);
  }
  assert.ok(starved, "long hunger can kill");
});

test("hungry households buy a meal from the nearest stocked pantry", () => {
  const state = {
    citizenIds: [1], prisoners: [], month: 0, year: 1950,
    placed: [{ id: 7, type: "market", x: 0, z: 0 }],
    citizenProfiles: { 1: { name: "A", birthMonth: -12 * 30, wealth: 0, hunger: 2 } },
    citizenNeeds: { 1: citizen({ food: 5 }) },
  };
  const fed = advanceHunger(state, 100, { 7: 3 });
  assert.equal(fed.shopped, 1);
  assert.equal(fed.stocks[7], 2);
  assert.equal(fed.hungry, 0);
  assert.equal(fed.citizenProfiles[1].hunger, 1, "one meal does not undo months of hunger");
  const empty = advanceHunger(state, 100, { 7: 0.5 });
  assert.equal(empty.shopped, 0);
  assert.equal(empty.hungry, 1);
});

/** A market-housing island with homes but no food at all. */
function foodless() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", money: 100000, population: 8 });
  game.setSimulationModifiers({ approvalModifier: 0, populationGrowthMultiplier: 0 });
  game.demolishBuilding(game.getSnapshot().placed.find((building) => building.type === "farm").id);
  for (const [x, z] of [[0, 60], [20, 60]]) game.place("tenement", x, z);
  return game;
}

test("an island without food goes hungry, thinks about it, and people eventually starve", () => {
  const game = foodless();
  const start = game.getSnapshot().population;
  let report = null;
  // Food-minded citizens may emigrate first; keep going until hunger claims someone.
  const starved = () => game.getSnapshot().policyLog.some((entry) => /died of hunger/.test(entry.text));
  for (let month = 0; month < 24 && !starved(); month++) {
    game.advanceMonth();
    report = game.getSnapshot().foodReport;
  }
  const state = game.getSnapshot();
  assert.ok(state.population < start, "someone died of hunger");
  assert.ok(starved());
  const survivor = state.citizenIds.find((id) => state.citizenProfiles[id].hunger);
  if (survivor !== undefined) assert.ok(citizenThoughts(state, survivor).some((thought) => /starving|hungry/.test(thought.text)));
  for (const id of state.citizenIds) {
    const spouse = state.citizenProfiles[id].spouseId;
    if (spouse !== undefined) assert.ok(state.citizenIds.includes(spouse), "no one stays married to the dead");
  }
  assert.ok(report.starved > 0 || report.hungry > 0);
});

test("an empty pantry turns food visitors away and the stock survives saves", () => {
  const game = foodless();
  game.place("market", 40, 60);
  const state = game.getSnapshot();
  const index = state.placed.findIndex((building) => building.type === "market");
  assert.match(citizenServiceBlock(state, state.citizenIds[0], index, "food") ?? "", /No food left|No food is being produced/);
  const save = game.createSave();
  save.state.foodStocks = { [state.placed[index].id]: 12.5 };
  const loaded = new GameState();
  loaded.restoreSave(parseGameSave(JSON.parse(JSON.stringify(save))));
  assert.equal(loaded.getSnapshot().foodStocks[state.placed[index].id], 12.5);
});

test("a town that outgrows its farms is warned once, goes hungry and turns on El Presidente", () => {
  const counts = { produced: 50, eaten: 50, stored: 0, unfed: 50, hungry: 10, starved: 0 };
  assert.equal(isFamine(counts, 100, 1950 * 12 + 3, false), false, "settlers land with full stomachs");
  assert.equal(isFamine(counts, 100, 1952 * 12, false), true);
  assert.equal(isFamine({ ...counts, produced: 80 }, 100, 1952 * 12, false), false);
  assert.equal(isFamine({ ...counts, produced: 80 }, 100, 1952 * 12, true), true, "no flickering");
  assert.equal(isFamine({ ...counts, stored: 60 }, 100, 1952 * 12, true), false, "full pantries end it");
  const game = foodless();
  const warnings = [];
  let last = false;
  for (let month = 0; month < 12; month++) {
    game.advanceMonth();
    const { famine } = game.getSnapshot().foodReport;
    if (famine && !last) warnings.push(month);
    last = famine;
  }
  assert.equal(warnings.length, 1);
  const state = foodless().getSnapshot();
  const id = state.citizenIds[0];
  const fed = { ...state, citizenProfiles: { ...state.citizenProfiles, [id]: { ...state.citizenProfiles[id], hunger: 0 } } };
  const starving = { ...state, citizenProfiles: { ...state.citizenProfiles, [id]: { ...state.citizenProfiles[id], hunger: 2 } } };
  assert.ok(citizenStatus(starving, id).temporaryEffects.some((effect) => effect.label === "Going hungry" && effect.respect === -20));
  assert.ok(citizenStatus(starving, id).respect <= citizenStatus(fed, id).respect);
});

test("a restaurant cooks with food from the nearest pantry and serves nothing without it", () => {
  const state = { foodStocks: { 1: 5, 2: 5, 3: 0.5 }, placed: [
    { id: 1, type: "market", x: 50, z: 0 }, { id: 2, type: "farm", crop: "corn", x: 10, z: 0 }, { id: 3, type: "market", x: 1, z: 0 }, { id: 4, type: "restaurant", x: 0, z: 0 }] };
  assert.equal(pantryFor(state, state.placed[3]), 2);
  assert.equal(pantryFor(state, state.placed[2]), null, "a market sells only its own");
  assert.equal(pantryFor({ ...state, foodStocks: {} }, state.placed[3]), null);
});

test("people shop at a stocked market rather than at the wharf that supplies it", () => {
  const game = foodless();
  game.place("market", 40, 60);
  const base = game.getSnapshot();
  const market = base.placed.findIndex((building) => building.type === "market");
  const wharf = { id: 900, type: "fishermans-wharf", x: 0, z: 10, rotation: 0 };
  const id = base.citizenIds[0];
  const state = {
    ...base, food: 50, placed: [...base.placed, wharf],
    buildingOperation: [...base.buildingOperation.map((value, i) => i === market ? 1 : value), 1], buildingSkill: [...base.buildingSkill, 0],
    foodStocks: { [base.placed[market].id]: 30, 900: 30 },
    citizenNeeds: { ...base.citizenNeeds, [id]: { levels: { food: 5, health: 100, religion: 100, entertainment: 100 }, lastVisits: {} } },
  };
  const choice = (foodStocks, origin = { x: 0, z: 12 }) => chooseCitizenService({ ...state, foodStocks }, id, origin);
  assert.equal(choice(state.foodStocks), market, "right beside the wharf");
  assert.equal(choice({ 900: 30 }), state.placed.length - 1, "with the market sold out");
  assert.equal(choice(state.foodStocks, { x: -600, z: 0 }), state.placed.length - 1, "with no market in reach");
});

test("fish is taken from the wharf to the market, and seen on the way", () => {
  const placed = [{ id: 1, type: "fishermans-wharf", x: 0, z: 0 }, { id: 2, type: "market", x: 60, z: 0 }, { id: 3, type: "teamsters-office", x: 30, z: 30 }];
  const { stocks, deliveries } = restockPantries({ placed, buildingProductivity: [2, 0, 0], buildingOperation: [1, 1, 1], foodStocks: {} });
  assert.deepEqual(deliveries, [{ from: 1, to: 2, good: "fish", meals: stocks[2] }]);
  const carts = new Carts(new THREE.Scene(), () => 2, () => null);
  carts.sync({
    placed, buildingOperation: [1, 1, 1], employmentMode: "pooled", citizenIds: [], citizenWorkplaces: {},
    goodsFlow: { harvested: 0, processed: 0, hauled: 0, fullStorage: [], routes: [] }, foodDeliveries: deliveries,
  });
  assert.ok(carts.count > 0);
  assert.ok(carts.waitingAt(1).fish > 0);
});
