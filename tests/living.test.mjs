import { test } from "node:test";
import assert from "node:assert/strict";
import { buildings, buildingUpkeep, GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { citizenServiceBlock } from "../src/logic/citizen-needs.ts";
import { amenityQuality, homeQuality, housingQuality, marketHomes } from "../src/logic/housing.ts";
import { neighborhoodAdjustment, neighborhoodAt } from "../src/logic/neighborhood.ts";
import { servicePrice } from "../src/logic/services.ts";
import { citizenThoughts } from "../src/logic/thoughts.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", economy: "aggregate" });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  return game;
}
const find = (game, type) => game.getSnapshot().placed.find((building) => building.type === type);

test("maintenance trades upkeep for quality, and amenities are a one-time paid upgrade", () => {
  const game = island();
  game.place("house", 0, 60);
  const house = find(game, "house");
  const base = buildings.find((item) => item.id === "house").upkeep;
  assert.equal(game.setHomeMaintenance(house.id, "high"), null);
  assert.equal(homeQuality(find(game, "house")), housingQuality.house + 10);
  assert.equal(buildingUpkeep(find(game, "house")), Math.round(base * 1.75));
  assert.equal(game.setHomeMaintenance(find(game, "farm").id, "low"), "Only rented homes have maintenance levels.");
  const cost = game.amenityCost(house.id);
  assert.equal(game.upgradeHomeAmenities(house.id, cost + 1), "The upgrade price changed. Review the new quote.");
  const money = game.getSnapshot().money;
  assert.equal(game.upgradeHomeAmenities(house.id, cost), null);
  assert.equal(game.getSnapshot().money, money - cost);
  assert.equal(homeQuality(find(game, "house")), housingQuality.house + 10 + amenityQuality);
  assert.equal(game.upgradeHomeAmenities(house.id, cost), "This home already has modern amenities.");
  assert.equal(homeQuality({ type: "shack", maintenance: "high", amenities: true }), housingQuality.shack);
  const save = game.createSave();
  assert.equal(parseGameSave(structuredClone(save)).state.placed.find((item) => item.id === house.id).amenities, true);
  const corrupt = structuredClone(save);
  corrupt.state.placed.find((item) => item.type === "farm").maintenance = "high";
  assert.throws(() => parseGameSave(corrupt), /Invalid save/);
});

const area = (buildingsNear, operation = buildingsNear.map(() => 1)) => ({
  placed: [{ id: 1, type: "house", x: 0, z: 0 }, ...buildingsNear.map((building, index) => ({ id: index + 2, ...building }))],
  buildingOperation: [1, ...operation],
});

test("crime, pollution and beauty radiate from nearby buildings; police cut crime but watch the street", () => {
  const quiet = neighborhoodAt(area([]), 0);
  assert.deepEqual(quiet, { crime: 0, pollution: 0, beauty: 0, environment: 0, liberty: 0 });
  const rowdy = neighborhoodAt(area([{ type: "casino", x: 10, z: 0 }, { type: "tenement", x: 0, z: 10 }]), 0);
  assert.ok(rowdy.crime > 8);
  const policed = neighborhoodAt(area([{ type: "casino", x: 10, z: 0 }, { type: "tenement", x: 0, z: 10 }, { type: "police-station", x: 20, z: 20 }]), 0);
  assert.ok(policed.crime < rowdy.crime);
  assert.ok(policed.liberty < 0);
  const unstaffed = neighborhoodAt(area([{ type: "casino", x: 10, z: 0 }, { type: "police-station", x: 20, z: 20 }], [1, 0]), 0);
  assert.equal(unstaffed.liberty, 0, "an empty police station neither patrols nor watches");
  const pretty = neighborhoodAt(area([{ type: "large-fountain", x: 8, z: 0 }]), 0);
  const dirty = neighborhoodAt(area([{ type: "mine", x: 8, z: 0 }]), 0);
  assert.ok(pretty.environment > 0 && dirty.environment < 0);
  assert.equal(neighborhoodAt(area([{ type: "casino", x: 200, z: 0 }]), 0).crime, 0, "distant buildings do not count");
  assert.ok(neighborhoodAdjustment(rowdy) < 0 && neighborhoodAdjustment(pretty) > 0);
});

test("the richest household takes the home in the better neighborhood", () => {
  const placed = [{ type: "palace", x: 0, z: 0 }, { type: "house", x: 100, z: 0 }, { type: "house", x: 300, z: 0 }];
  const defs = placed.map((building) => buildings.find((item) => item.id === building.type));
  const homes = marketHomes(placed, defs, 2, [[0], [1]], [10, 5], [0, 30, 60]);
  assert.equal(homes[0], 2, "the higher-desirability house goes to the higher budget");
  assert.equal(homes[1], 2, "it still has room for the second household");
});

test("citizens pay for completed visits from their own cash, credited once; the monthly estimate is dropped", () => {
  const game = island();
  game.place("pub", 0, 60);
  let state = game.getSnapshot();
  const pub = state.placed.findIndex((building) => building.type === "pub");
  assert.equal(servicePrice(state, state.placed[pub]), 1);
  const id = state.citizenIds[0];
  const save = game.createSave();
  save.state.citizenNeeds[id].levels.entertainment = 5;
  save.state.citizenProfiles[id].wealth = 0;
  game.restoreSave(save);
  state = game.getSnapshot();
  assert.ok(state.buildingOperation[pub] > 0, "the pub is staffed");
  {
    assert.match(citizenServiceBlock(state, id, pub, "entertainment"), /cannot afford/);
    assert.ok(citizenThoughts(state, id).some((thought) => /can't afford the \$1/.test(thought.text)));
    const funded = game.createSave();
    funded.state.citizenProfiles[id].wealth = 5;
    game.restoreSave(funded);
    const before = game.getSnapshot();
    assert.equal(game.completeCitizenService(id, pub, "entertainment"), null);
    const after = game.getSnapshot();
    assert.equal(after.citizenProfiles[id].wealth, 4);
    assert.equal(after.money, before.money + 1);
    assert.equal(after.serviceReceipts[before.placed[pub].id], 1);
    assert.notEqual(game.completeCitizenService(id, pub, "entertainment"), null, "the same need is not served twice a month");
  }
  const month = game.getSnapshot();
  const expected = month.money + month.balance - month.serviceIncomeEstimate;
  game.advanceMonth();
  assert.ok(Math.abs(game.getSnapshot().money - game.getSnapshot().lastRent - expected) < 1, "estimated visitor receipts are no longer credited");
  assert.deepEqual(game.getSnapshot().serviceReceipts, {});
  assert.equal(game.setServicePrice(month.placed[pub].id, 11), "Prices must be whole dollars from $0 to $10.");
  assert.equal(game.setServicePrice(find(game, "farm").id, 2), "This building does not charge visitors.");
  assert.equal(game.setServicePrice(month.placed[pub].id, 0), null);
});
