import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", crops: "instant", money: 100000 });
  game.setSimulationModifiers({ populationGrowthMultiplier: 0 });
  let spot = 0;
  while (game.shelterShortfall() > 0) {
    assert.ok(game.addShack(-120 + (spot % 6) * 12, 80 + Math.floor(spot / 6) * 12));
    spot++;
  }
  return game;
}

const homes = (game) => ({ ...game.getSnapshot().citizenHomes });

test("everyone has a home of their own, recorded by building", () => {
  const game = island();
  const state = game.getSnapshot();
  for (const id of state.citizenIds) {
    const home = state.placed.find((building) => building.id === state.citizenHomes[id]);
    assert.equal(home?.type, "shack", `citizen #${id} lives in a shack`);
    assert.ok(game.residentsOf(home.id).includes(id), "the residents list agrees");
  }
});

test("homes are kept when the town changes around them", () => {
  const game = island();
  const before = homes(game);
  assert.ok(game.place("market", 0, 40));
  assert.ok(game.place("bunkhouse", 0, 140));
  assert.deepEqual(homes(game), before, "nobody is shuffled into another home by new buildings");
});

test("at the month's turn households move up to a better home they can afford, and then stay", () => {
  const game = island();
  const before = homes(game);
  assert.ok(game.place("bunkhouse", 0, 140));
  game.advanceMonth();
  const bunkhouse = game.getSnapshot().placed.find((building) => building.type === "bunkhouse").id;
  const moved = Object.entries(homes(game)).filter(([id, home]) => home !== before[id]);
  assert.ok(moved.length > 0 && moved.every(([, home]) => home === bunkhouse), "shack dwellers moved into the bunkhouse");
  const settled = homes(game);
  game.advanceMonth();
  assert.deepEqual(homes(game), settled, "with nothing better on offer, they stay put");
});

test("losing a home or being priced out sends a household looking; homes survive saves", () => {
  const game = island();
  assert.ok(game.place("bunkhouse", 0, 140));
  game.advanceMonth();
  const bunkhouse = game.getSnapshot().placed.find((building) => building.type === "bunkhouse").id;
  const tenants = Object.entries(homes(game)).filter(([, home]) => home === bunkhouse).map(([id]) => Number(id));
  assert.ok(tenants.length > 0);

  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)).state.citizenHomes, save.state.citizenHomes);
  const loaded = new GameState();
  loaded.restoreSave(save);
  assert.deepEqual(homes(loaded), homes(game), "a loaded island remembers who lives where");

  assert.equal(game.setBuildingRent(bunkhouse, 30), null);
  for (const id of tenants) assert.notEqual(game.getSnapshot().citizenHomes[id], bunkhouse, "a $30 rent drives the tenants out");
});
