import { test } from "node:test";
import assert from "node:assert/strict";
import { buildings, GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { aidMonthly, aidPayments, aidRelationFloor, newAidProgram } from "../src/logic/diplomacy.ts";

/** The showcase has a staffed Diplomatic Ministry; relations are set high enough for any foreign edict. */
function island(relations = 90) {
  const game = new GameState();
  game.initializeShowcase(buildings.map((building, index) => ({ type: building.id, x: (index % 8) * 50 - 175, z: Math.floor(index / 8) * 50 - 225 })), { money: 100000 });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 5000 });
  const save = game.createSave();
  save.state.superpowers = { us: relations, ussr: relations };
  const loaded = new GameState();
  loaded.restoreSave(save);
  return loaded;
}

test("aid pays monthly for a year, pausing while relations with the donor are poor", () => {
  const programs = [newAidProgram("us", 100)];
  assert.equal(aidPayments(programs, { us: 60, ussr: 50 }, 101).paid, aidMonthly);
  const sour = aidPayments(programs, { us: aidRelationFloor - 1, ussr: 50 }, 101);
  assert.equal(sour.paid, 0);
  assert.deepEqual(sour.suspended, ["us"]);
  assert.equal(aidPayments(programs, { us: 60, ussr: 50 }, 111).remaining.length, 0, "the program ends after twelve months");
});

test("an aid edict starts payments and brings real experts", () => {
  const game = island();
  const before = game.getSnapshot();
  assert.equal(game.issueEdict("us-aid"), null);
  const state = game.getSnapshot();
  assert.equal(state.aidPrograms.length, 1);
  assert.equal(state.aidPrograms[0].donor, "us");
  if (state.employmentMode === "individual") {
    const arrivals = state.citizenIds.filter((id) => !before.citizenIds.includes(id));
    assert.equal(arrivals.length, 2);
    assert.ok(arrivals.every((id) => state.citizenProfiles[id].education === "college"));
  }
  game.advanceMonth();
  assert.equal(game.getSnapshot().ledgerHistory.at(-1).entries.aid >= aidMonthly, true, "aid is booked when paid");
});

test("an alliance waits for a base; the base adds foreign soldiers, costs nothing and cannot be demolished", () => {
  const game = island();
  assert.equal(game.issueEdict("us-alliance"), null);
  assert.deepEqual(game.pendingAllyBases(), ["us"]);
  const military = game.getSnapshot().military;
  assert.equal(game.placeAllyBase("us", 400, 400), null);
  const state = game.getSnapshot();
  const index = state.placed.findIndex((building) => building.ally === "us");
  assert.ok(index >= 0);
  assert.equal(state.buildingStaffing[index], 1, "fully manned by foreign troops");
  assert.ok(state.military >= military + 15 - 1e-9, "15 more soldiers");
  assert.equal(state.buildingPayroll[index], 0);
  assert.ok(!state.citizenIds.some((id) => state.citizenWorkplaces[id] === state.placed[index].id), "no islander works there");
  assert.match(game.demolitionUnavailableReason(state.placed[index].id), /foreign territory/);
  assert.deepEqual(game.pendingAllyBases(), []);
  assert.equal(game.placeAllyBase("us", 0, 0), "No alliance is waiting for a base.");
  const ussr = state.superpowers.ussr;
  game.advanceMonth();
  assert.ok(game.getSnapshot().superpowers.ussr <= ussr - 1 + 2, "relations with the rival cool each month");
  const save = game.createSave();
  assert.equal(parseGameSave(structuredClone(save)).state.placed.find((building) => building.ally).ally, "us");
});

test("a trade delegation's building grant makes the next building of that type free", () => {
  const game = island();
  const save = game.createSave();
  save.state.buildingGrants = ["clinic"];
  const loaded = new GameState();
  loaded.restoreSave(save);
  const money = loaded.getSnapshot().money;
  assert.equal(loaded.place("clinic", 600, 600), true);
  assert.equal(loaded.getSnapshot().money, money, "the granted clinic is free");
  assert.deepEqual(loaded.getSnapshot().buildingGrants, []);
  assert.equal(loaded.place("clinic", 650, 650), true);
  assert.ok(loaded.getSnapshot().money < money, "the next one is paid for");
});
