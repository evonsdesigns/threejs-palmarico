import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { upgradeExperience, upgradeInput, upgradeOutput, upgradePollution, upgradePowerDemand, upgradeRegrowth, upgradesFor } from "../src/logic/building-upgrades.ts";
import { citizenJobSatisfaction } from "../src/logic/employment.ts";
import { advanceInventory, commodityPrice, productFor } from "../src/logic/inventory.ts";
import { calculatePower } from "../src/logic/power.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", crops: "instant", money: 100000, population: 20 });
  return game;
}

test("each industry offers the manual's upgrades; others offer none", () => {
  assert.deepEqual(upgradesFor("logging-camp").map((upgrade) => upgrade.name), ["Toolshop", "Horticulture Station"]);
  assert.ok(upgradesFor("mine").some((upgrade) => upgrade.name === "Crusher"));
  assert.ok(upgradesFor("cigar-factory").some((upgrade) => upgrade.name === "Skylights"));
  assert.deepEqual(upgradesFor("house"), []);
});

test("upgrade effects: output, mineral-specific output, power, satisfaction and regrowth", () => {
  assert.equal(upgradeOutput({ upgrades: ["toolshop"] }, false), 1.4);
  assert.equal(upgradeOutput({ upgrades: ["crusher"], mineResource: "iron" }, true), 1.15);
  assert.equal(upgradeOutput({ upgrades: ["crusher"], mineResource: "gold" }, true), 1, "the crusher does nothing for gold");
  assert.equal(upgradeOutput({ upgrades: ["crusher"], mineResource: "iron" }, false), 1, "powered upgrades idle without power");
  assert.equal(upgradePowerDemand({ upgrades: ["crusher", "screener"] }), 15);
  assert.equal(upgradeRegrowth({ upgrades: ["horticulture-station"] }), 2);
  const placed = [{ type: "mine", x: 0, z: 0, upgrades: ["crusher"] }];
  assert.equal(calculatePower(placed, [1], 0).power.grids.length, 0, "no plant, no grid");
});

test("buying an upgrade charges the treasury once, saves, and raises output or satisfaction", () => {
  const game = island();
  assert.ok(game.place("logging-camp", -40, 140));
  const index = game.getSnapshot().placed.length - 1;
  const camp = game.getSnapshot().placed[index];
  game.advanceMonth();
  const before = game.getSnapshot();
  const output = before.buildingProductivity[index];
  const money = before.money;
  assert.equal(game.buyUpgrade(camp.id, "toolshop"), null);
  const after = game.getSnapshot();
  assert.equal(after.money, money - game.upgradeCost("toolshop"));
  if (output > 0) assert.ok(Math.abs(after.buildingProductivity[index] - output * 1.4) < 1e-9);
  assert.match(game.buyUpgrade(camp.id, "toolshop"), /already installed/);
  assert.match(game.buyUpgrade(camp.id, "skylights"), /does not fit/);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.deepEqual(loaded.getSnapshot().placed[index].upgrades, ["toolshop"]);

  assert.ok(game.place("cigar-factory", 60, 140));
  const factory = game.getSnapshot().placed.at(-1);
  game.advanceMonth();
  const state = game.getSnapshot();
  const worker = state.citizenIds.find((id) => state.citizenWorkplaces[id] === factory.id);
  if (worker !== undefined) {
    const satisfaction = citizenJobSatisfaction(state, worker);
    game.buyUpgrade(factory.id, "skylights");
    assert.equal(citizenJobSatisfaction(game.getSnapshot(), worker), Math.min(100, satisfaction + 15));
  }
});

test("saves reject upgrades that do not fit their building", () => {
  const game = island();
  const save = JSON.parse(JSON.stringify(game.createSave()));
  save.state.placed[1].upgrades = ["toolshop"];
  assert.throws(() => new GameState().restoreSave(save), /upgrades must fit/);
});

test("factory upgrades change what is made, what it takes and what it sells for", () => {
  assert.equal(productFor({ type: "cannery" }, "fish", false), "canned-fish");
  assert.equal(productFor({ type: "cannery", upgrades: ["flash-freezer"] }, "coffee", true), "freeze-dried-coffee");
  assert.equal(productFor({ type: "cannery", upgrades: ["flash-freezer"] }, "coffee", false), "canned-coffee", "no power, no freezing");
  assert.equal(productFor({ type: "rum-distillery", upgrades: ["flavoring-facility"] }, "sugar", true), "spiced-rum");
  assert.ok(commodityPrice("canned-coffee") > commodityPrice("canned-pineapple") && commodityPrice("canned-pineapple") > commodityPrice("canned-fish"));
  assert.equal(commodityPrice("machine-cigars"), Math.round(commodityPrice("cigars") * 0.9));
  assert.equal(upgradeInput({ upgrades: ["climate-control"] }, true), 0.8);
  assert.equal(upgradeInput({ upgrades: ["log-debarker"] }, false), 1.1);
  assert.equal(upgradePollution({ upgrades: ["sawdust-burner"] }), 0.5);
  assert.equal(upgradeExperience({ upgrades: ["jewelers-guild"] }), 1.5);
});

test("climate control stretches tobacco, canneries keep products apart, and dear goods sail first", () => {
  const month = (placed, inventories, extra = {}) => advanceInventory({
    placed: placed.map((building, index) => ({ id: index + 1, x: 0, z: index * 20, ...building })), inventories, inbound: {},
    buildingOperation: placed.map(() => 1), buildingProductivity: placed.map(() => 1), powered: placed.map(() => true),
    food: 0, population: 1, modifiers: { foodConsumptionMultiplier: 1, closedBuildingTypes: [], exportPriceMultiplier: 1 }, nextFreighterAt: 99, money: 0, ...extra,
  }, 1);
  const cigars = month([{ type: "cigar-factory", upgrades: ["climate-control"] }], { 1: { tobacco: 1.6 } });
  assert.ok(Math.abs(cigars.inventories[1].cigars - 2) < 1e-9);
  const cans = month([{ type: "cannery" }], { 1: { coffee: 1, fish: 1 } });
  assert.deepEqual(cans.inventories[1], { "canned-coffee": 1, "canned-fish": 1 });
  const dock = month([{ type: "dock" }], { 1: { fish: 50, jewelry: 50 } }, { nextFreighterAt: 0 });
  assert.equal(dock.sold.jewelry, 50);
  assert.equal(dock.sold.fish, 10);
  const deal = month([{ type: "dock" }], { 1: { rum: 1 } }, { nextFreighterAt: 0, modifiers: { foodConsumptionMultiplier: 1, closedBuildingTypes: [], exportPriceMultiplier: 1, goodPrices: { rum: 1.5 } } });
  assert.equal(deal.revenue, Math.round(commodityPrice("rum") * 1.5));
});
