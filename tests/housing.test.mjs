import { test } from "node:test";
import assert from "node:assert/strict";
import { buildings, GameState, planCitizenAssignments } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { citizenStatus } from "../src/logic/citizens.ts";
import { buildingRent, householdBudget, housingQuality, marketHomes, rentShareOfWages, savingsMonths } from "../src/logic/housing.ts";
import { citizenThoughts } from "../src/logic/thoughts.ts";

const defs = (placed) => placed.map((building) => buildings.find((item) => item.id === building.type));

test("richer households choose the best home they can afford; families stay together", () => {
  const placed = [
    { type: "palace", x: 0, z: 0 }, { type: "luxury-house", x: 40, z: 0, rent: 10 },
    { type: "bunkhouse", x: 80, z: 0 }, { type: "shack", x: 120, z: 0 }, { type: "shack", x: 130, z: 0 },
  ];
  const homes = marketHomes(placed, defs(placed), 6, [[0, 1], [2], [3], [4, 5]], [12, 1, 0, 0.5]);
  assert.deepEqual([homes[0], homes[1]], [1, 1], "the wealthy couple takes the luxury house");
  assert.equal(homes[2], 2, "a $1 budget affords the bunkhouse");
  assert.deepEqual([homes[4], homes[5]], [3, 3], "a $0.50 budget cannot pay the $1 bunkhouse, so the couple shares a free shack");
  assert.equal(homes[3], 4, "the poorest single takes the remaining shack");
});

test("affordability is a share of wages plus a slice of savings", () => {
  const sites = new Map([[7, { id: 7, type: "market", x: 0, z: 0, wage: 10 }]]);
  const budget = householdBudget({
    citizenProfiles: { 1: { wealth: 120 }, 2: { wealth: 0 } }, citizenWorkplaces: { 1: 7, 2: null },
  }, [1, 2], sites);
  assert.equal(budget, 10 * rentShareOfWages + 120 / savingsMonths);
});

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate" });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  return game;
}

/** Gives one citizen savings directly in the saved state and reloads. */
function withWealth(game, citizenId, wealth) {
  const save = game.createSave();
  save.state.citizenProfiles[citizenId].wealth = wealth;
  const loaded = new GameState();
  loaded.restoreSave(save);
  return loaded;
}

test("unaffordable homes leave residents short of shelter; savings let them rent, and rent is paid once a month", () => {
  const original = island();
  assert.equal(original.getSnapshot().housingMode, "market");
  original.place("luxury-house", 0, 60);
  const index = original.getSnapshot().placed.findIndex((building) => building.type === "luxury-house");
  assert.equal(original.setBuildingRent(original.getSnapshot().placed[index].id, 30), null);
  const shortfall = original.shelterShortfall();
  assert.ok(shortfall > 0, "nobody can afford $30 rent, so shacks are still needed");
  const rich = original.getSnapshot().citizenIds.find((id) => original.getSnapshot().citizenWorkplaces[id] === null)
    ?? original.getSnapshot().citizenIds[0];
  const game = withWealth(original, rich, 30 * savingsMonths * 3);
  const home = () => planCitizenAssignments(game.getSnapshot())[game.getSnapshot().citizenIds.indexOf(rich)].home;
  assert.notEqual(home(), index, "a newly rich resident does not move the same instant");
  game.advanceMonth();
  assert.equal(home(), index, "at the month's look at the market, savings make the luxury house affordable");
  assert.equal(game.shelterShortfall(), shortfall - 1);
  const before = game.getSnapshot();
  game.advanceMonth();
  const after = game.getSnapshot();
  assert.equal(after.lastRent, 30, "exactly one household paid this month's rent");
  if (before.citizenWorkplaces[rich] === null && after.citizenWorkplaces[rich] === null) {
    assert.equal(after.citizenProfiles[rich].wealth, before.citizenProfiles[rich].wealth - 30, "rent comes out of the tenant's savings");
  }
});

test("rent controls apply only to rented homes and survive saves", () => {
  const game = island();
  game.place("house", 0, 60);
  const house = game.getSnapshot().placed.find((building) => building.type === "house");
  const farm = game.getSnapshot().placed.find((building) => building.type === "farm");
  assert.equal(game.setBuildingRent(farm.id, 3), "Only rented homes charge rent.");
  assert.equal(game.setBuildingRent(house.id, 31), "Rent must be a whole number from $0 to $30.");
  assert.equal(game.setBuildingRent(house.id, 7), null);
  const save = game.createSave();
  assert.equal(save.state.placed.find((building) => building.id === house.id).rent, 7);
  const corrupt = structuredClone(save);
  corrupt.state.placed.find((building) => building.id === farm.id).rent = 2;
  assert.throws(() => parseGameSave(corrupt), /Invalid save/);
  assert.equal(buildingRent({ type: "shack", rent: 5 }), 0, "shacks are always free");
  const legacy = new GameState();
  legacy.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  assert.equal(legacy.setBuildingRent(1, 3), "Enable rent and housing choice in the Game menu first.");
  assert.equal(legacy.enableHousingMarket(), null);
  assert.equal(legacy.getSnapshot().housingMode, "market");
});

test("housing satisfaction feeds respect, and thoughts explain unmet needs and housing", () => {
  const game = island();
  game.place("country-house", 0, 60);
  game.setBuildingRent(game.getSnapshot().placed.find((building) => building.type === "country-house").id, 0);
  const state = game.getSnapshot();
  const plans = planCitizenAssignments(state);
  const homeless = state.citizenIds.find((id, index) => !housingQuality[state.placed[plans[index].home]?.type]);
  const housed = state.citizenIds.find((id, index) => state.placed[plans[index].home]?.type === "country-house");
  assert.ok(homeless !== undefined && housed !== undefined, "four of eight fit the free country house");
  assert.equal(citizenStatus(state, homeless).housingSatisfaction, 0);
  assert.ok(citizenThoughts(state, homeless).some((thought) => /no home of my own/.test(thought.text)));
  assert.equal(citizenStatus(state, housed).housingSatisfaction, housingQuality["country-house"]);
  assert.ok(citizenStatus(state, housed).housingAdjustment > citizenStatus(state, homeless).housingAdjustment);
  const hungry = withHunger(game, state.citizenIds[0]);
  assert.ok(citizenThoughts(hungry.getSnapshot(), state.citizenIds[0]).some((thought) => thought.text.startsWith("I'm hungry.")));
});

function withHunger(game, citizenId) {
  const save = game.createSave();
  save.state.citizenNeeds[citizenId].levels.food = 5;
  const loaded = new GameState();
  loaded.restoreSave(save);
  return loaded;
}
