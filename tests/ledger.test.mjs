import { test } from "node:test";
import assert from "node:assert/strict";
import { buildings, GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { ledgerHistoryMonths, ledgerTotal } from "../src/logic/ledger.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", money: 50000 });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0 });
  return game;
}

const reconciled = (month) => Math.abs(month.opening + ledgerTotal(month.entries) - month.closing) < 1e-6;

test("the books open at the starting treasury with no transactions", () => {
  const game = island();
  const { ledger, money } = game.getSnapshot();
  assert.deepEqual(ledger.entries, {});
  assert.equal(ledger.opening, money);
});

test("every treasury change is booked to a category and each month reconciles with nothing unexplained", () => {
  const game = island();
  const before = game.getSnapshot().money;
  assert.equal(game.place("house", 0, 60), true);
  const cost = before - game.getSnapshot().money;
  assert.equal(game.getSnapshot().ledger.entries.construction, -cost);
  assert.equal(game.placeRoadTiles([{ x: 5, z: 20 }, { x: 6, z: 20 }]), null);
  const house = game.getSnapshot().placed.find((building) => building.type === "house");
  assert.equal(game.upgradeHomeAmenities(house.id, game.amenityCost(house.id)), null);
  assert.equal(game.issueEdict("tax-cut"), null);
  game.place("church", -20, 80);
  const church = game.getSnapshot().placed.find((building) => building.type === "church");
  assert.equal(game.recruitEducatedWorker(church.id, 500), null, "the first high-school recruit costs $500");
  const sited = new GameState();
  sited.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { money: 50000 });
  sited.place("market", 0, 60);
  const site = sited.getSnapshot().constructionSites[0];
  sited.cancelConstruction(site.buildingId);
  assert.equal(sited.getSnapshot().ledger.entries.construction, undefined, "a full refund nets construction to zero");
  for (let month = 0; month < 6; month++) game.advanceMonth();
  const state = game.getSnapshot();
  assert.equal(state.ledgerHistory.length, 6);
  for (const month of state.ledgerHistory) {
    assert.ok(reconciled(month), `month ${month.month} reconciles`);
    assert.equal(month.entries.other, undefined, "nothing unexplained");
  }
  const first = state.ledgerHistory[0];
  for (const category of ["construction", "edicts", "recruitment", "payroll", "upkeep", "grant"]) {
    assert.ok(first.entries[category] !== undefined, `${category} is booked`);
  }
  assert.ok(state.ledgerHistory.some((month) => month.entries.rent > 0), "rent is booked when paid");
  assert.ok(Math.abs(state.ledger.opening + ledgerTotal(state.ledger.entries) - state.money) < 1e-6);
  assert.equal(state.ledgerHistory.at(-1).closing, state.ledger.opening, "each month opens where the last closed");
});

test("the monthly balance breakdown sums to the balance", () => {
  const game = island();
  game.place("market", 0, 60);
  const { balance, balanceBreakdown } = game.getSnapshot();
  assert.ok(Math.abs(Object.values(balanceBreakdown).reduce((sum, amount) => sum + amount, 0) - balance) < 1e-6);
  assert.equal(balanceBreakdown.grant, 100);
  assert.ok(balanceBreakdown.upkeep < 0 && balanceBreakdown.payroll <= 0);
});

test("history keeps twelve months and survives saving", () => {
  const game = island();
  for (let month = 0; month < ledgerHistoryMonths + 3; month++) game.advanceMonth();
  const state = game.getSnapshot();
  assert.equal(state.ledgerHistory.length, ledgerHistoryMonths);
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)).state.ledgerHistory, state.ledgerHistory);
  const loaded = new GameState();
  loaded.restoreSave(save);
  assert.deepEqual(loaded.getSnapshot().ledger, state.ledger);
  assert.ok(buildings.length > 0);
});

test("island history records one row per month for the charts and survives saving", async () => {
  const { islandHistoryMonths, recordIslandMonth } = await import("../src/logic/history.ts");
  const game = island();
  for (let month = 0; month < 3; month++) game.advanceMonth();
  const state = game.getSnapshot();
  assert.equal(state.islandHistory.length, 3);
  const last = state.islandHistory.at(-1);
  assert.equal(last.treasury, Math.round(state.money));
  assert.equal(last.net, Math.round(state.ledgerHistory.at(-1).closing - state.ledgerHistory.at(-1).opening));
  assert.equal(last.population, state.population);
  let capped = state.islandHistory;
  for (let month = 0; month < islandHistoryMonths + 5; month++) capped = recordIslandMonth(capped, { ...last, month: last.month + month + 1 });
  assert.equal(capped.length, islandHistoryMonths, "five years are kept");
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)).state.islandHistory, save.state.islandHistory);
});
