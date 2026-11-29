import { test } from "node:test";
import assert from "node:assert/strict";
import { buildingCost, buildings, GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";

/** The developer showcase has one staffed bank and some tourists. */
function island() {
  const game = new GameState();
  game.initializeShowcase(buildings.map((building, index) => ({ type: building.id, x: (index % 8) * 50 - 175, z: Math.floor(index / 8) * 50 - 225 })), { money: 50000 });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 5000 });
  return game;
}

const bankIndex = (game) => game.getSnapshot().placed.findIndex((building) => building.type === "bank");

test("bank modes: interest, Urban Development discounts and offshore deposits", () => {
  const game = island();
  const bank = game.getSnapshot().placed[bankIndex(game)];
  assert.ok(game.getSnapshot().buildingStaffing[bankIndex(game)] > 0, "the showcase bank is staffed");
  const interest = game.getSnapshot().balanceBreakdown.interest;
  assert.ok(interest > 0, "treasury interest by default");
  const price = buildingCost("hospital", game.getSnapshot());
  assert.equal(game.setBankMode(bank.id, "urban-development"), null);
  assert.equal(game.getSnapshot().balanceBreakdown.interest, 0, "no interest while developing");
  assert.ok(buildingCost("hospital", game.getSnapshot()) < price, "construction gets cheaper");
  assert.equal(game.setBankMode(bank.id, "offshore"), null);
  const state = game.getSnapshot();
  assert.equal(state.balanceBreakdown.interest, Math.round(state.tourists * 3 * state.buildingStaffing[bankIndex(game)]));
  assert.equal(game.setBankMode(state.placed.find((building) => building.type === "farm").id, "offshore"), "Only banks have operating modes.");
  const save = game.createSave();
  assert.equal(parseGameSave(structuredClone(save)).state.placed.find((building) => building.type === "bank").bankMode, "offshore");
});

test("Swiss transfers need a staffed bank, move treasury money into the account and are booked", () => {
  const game = island();
  const before = game.getSnapshot();
  assert.equal(game.transferToSwiss(1000), null);
  const after = game.getSnapshot();
  assert.equal(after.money, before.money - 1000);
  assert.equal(after.slushFund, before.slushFund + 1000);
  assert.equal(after.ledger.entries.swiss, -1000);
  assert.ok(after.policyLog.some((entry) => /Swiss/.test(entry.text)));
  assert.equal(game.transferToSwiss(10_000_000), "The treasury does not hold that much.");
  assert.equal(game.transferToSwiss(0), "Transfers must be whole dollars.");
  const plain = new GameState();
  plain.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant" });
  assert.equal(plain.transferToSwiss(100), "A staffed bank is needed to wire money abroad.");
});
