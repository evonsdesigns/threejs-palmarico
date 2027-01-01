import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { ledgerTotal } from "../src/logic/ledger.ts";
import { electionDecisionRequired } from "../src/logic/elections.ts";
import { citizenNeedIds, citizenServiceNeeds } from "../src/logic/citizen-needs.ts";

/**
 * Ten years on a normal island with every modern system on: construction crews,
 * families, inventories and freighters, rent and housing choice, growing crops and paid
 * services. A scripted build order stands in for a player; shacks are added and service
 * visits made the way the scene's residents make them. The run is saved and reloaded midway and must stay consistent.
 */
const buildOrder = {
  1: [["construction-office", -10, 70], ["bunkhouse", -60, 70], ["clinic", 40, 70]],
  4: [["market", 90, 70], ["church", -110, 70]],
  10: [["farm", 30, 130, { crop: "tobacco" }], ["bunkhouse", -60, 120]],
  18: [["tenement", -110, 130], ["pub", 90, 130]],
  20: [["farm", 90, -70]],
  26: [["cigar-factory", 150, 130], ["teamsters-office", 150, 70]],
  36: [["high-school", -170, 70], ["house", -170, 130]],
  32: [["farm", 150, -70]],
  40: [["farm", -230, 70], ["farm", 210, 70]],
  50: [["apartment", -60, 190], ["restaurant", 40, 190]],
  // Services keep pace as the island grows; neglected needs would cost the election.
  56: [["clinic", -170, 190], ["pub", 150, 190], ["market", -110, 190]],
  64: [["church", -170, 250], ["apartment", -60, 250], ["tenement", 40, 250]],
  // A hospital now would hold up the homes and services behind it for months.
  66: [["farm", -230, 130]],
  // People must eat: a famine loses the next election.
  58: [["farm", 210, 130], ["farm", 210, 190]],
  72: [["farm", 210, 250], ["farm", 210, 310], ["pub", -110, 250], ["market", -10, 310]],
  80: [["farm", 270, 70], ["farm", 270, 130], ["apartment", -170, 310], ["restaurant", 90, 310], ["clinic", 150, 310]],
  88: [["farm", 270, 190], ["farm", 270, 250], ["tenement", -110, 310], ["pub", 40, 370], ["market", -60, 370]],
};

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { money: 40000 });
  return game;
}

/**
 * Citizens' trips to the market, clinic, church and pub, which the scene's walkers make:
 * each month every citizen visits the nearest open provider of anything they need.
 */
function serviceVisits(game) {
  const state = game.getSnapshot();
  for (const id of state.citizenIds) {
    for (const need of citizenNeedIds) {
      if (state.citizenNeeds[id]?.levels[need] > 60) continue;
      const providers = game.getSnapshot().placed.flatMap((building, index) => citizenServiceNeeds(building).includes(need) ? [index] : []);
      for (const index of providers) if (game.completeCitizenService(id, index, need) === null) break;
    }
  }
}

let shackSpot = 0;
function shelter(game) {
  for (let guard = 0; guard < 50 && game.shelterShortfall() > 0; guard++) {
    const spot = shackSpot++;
    game.addShack(-230 + (spot % 20) * 12, -80 - Math.floor(spot / 20) * 12);
  }
}

function checkConsistent(game, month) {
  const state = game.getSnapshot();
  assert.ok(Number.isFinite(state.money), `money is a number in month ${month}`);
  assert.equal(state.citizenIds.length, state.population, `population matches citizens in month ${month}`);
  assert.equal(new Set(state.citizenIds).size, state.citizenIds.length, "citizen IDs are unique");
  const ids = new Set(state.placed.map((building) => building.id));
  assert.equal(ids.size, state.placed.length, "building IDs are unique");
  for (const id of state.citizenIds) {
    const work = state.citizenWorkplaces[id];
    assert.ok(work === null || ids.has(work), `citizen ${id} works somewhere that exists`);
    assert.ok(state.citizenProfiles[id] && state.citizenNeeds[id], `citizen ${id} has a profile and needs`);
  }
  for (const site of state.constructionSites) assert.ok(ids.has(site.buildingId), "every construction site has its building");
  assert.ok(state.approval >= 0 && state.approval <= 100);
}

test("a normal island runs ten years through a build order and a midway save", { timeout: 120000 }, () => {
  let game = island();
  const placedLog = [];
  let elections = 0;
  let months = 0;
  for (let month = 1; month <= 120; month++) {
    for (const [type, x, z, options] of buildOrder[month] ?? []) {
      const before = game.getSnapshot().placed.length;
      if (game.place(type, x, z)) {
        placedLog.push(type);
        const index = before;
        if (options?.crop) game.setBuildingCrop(index, options.crop);
      }
    }
    shelter(game);
    serviceVisits(game);
    // El Presidente agrees to hold elections and runs them fairly.
    for (let guard = 0; guard < 3 && electionDecisionRequired(game.getSnapshot().election); guard++) {
      const phase = game.getSnapshot().election.phase;
      assert.equal(game.respondElection(phase === "petition" ? "hold" : "fair"), null);
      elections++;
    }
    const opening = game.getSnapshot().ledger;
    const before = game.getSnapshot().month;
    game.advanceMonth();
    if (game.getSnapshot().gameOver) break;
    assert.notEqual(game.getSnapshot().month, before, `time moves on in month ${month}`);
    months++;
    const closed = game.getSnapshot().ledgerHistory.at(-1);
    if (closed && closed.month === opening.month) {
      assert.ok(Math.abs(closed.opening + ledgerTotal(closed.entries) - closed.closing) < 1, `ledger balances in month ${month}`);
    }
    checkConsistent(game, month);
    if (month === 60) {
      const save = JSON.parse(JSON.stringify(game.createSave()));
      const loaded = new GameState();
      loaded.restoreSave(save);
      assert.deepEqual(JSON.parse(JSON.stringify(loaded.createSave())), save, "a save reloads exactly");
      game = loaded;
    }
  }
  const state = game.getSnapshot();
  assert.equal(months, 120, "every month was simulated");
  assert.ok(elections > 0, "an election came up and was answered");
  assert.ok(placedLog.length >= 10, `most of the build order went up (${placedLog.join(", ")})`);
  assert.equal(state.gameOver, null, "the regime survives a decade of steady building");
  assert.ok(state.population >= 8, `the island holds its people (${state.population})`);
  assert.ok(state.constructionSites.length <= 2, "the crews keep up with the build order");
  assert.ok(state.placed.some((building) => building.type === "high-school" && !building.underConstruction), "the high school was finished");
});
