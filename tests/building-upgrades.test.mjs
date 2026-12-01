import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { upgradeOutput, upgradePowerDemand, upgradeRegrowth, upgradesFor } from "../src/logic/building-upgrades.ts";
import { citizenJobSatisfaction } from "../src/logic/employment.ts";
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
  assert.equal(upgradeOutput({ upgrades: ["crusher"], mineResource: "gold" }, true), 1, "the crusher only helps iron");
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
