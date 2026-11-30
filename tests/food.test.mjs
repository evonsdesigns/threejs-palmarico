import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { citizenThoughts } from "../src/logic/thoughts.ts";
import { citizenServiceBlock } from "../src/logic/citizen-needs.ts";
import { advanceHunger, keepRate, marketPantry, producerPantry, restockPantries, starvationGrace } from "../src/logic/food.ts";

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
  assert.equal(fed.citizenProfiles[1].hunger, 0);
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
