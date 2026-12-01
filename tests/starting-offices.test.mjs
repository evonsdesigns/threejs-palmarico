import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState, starterFarmCount, starterOfficeSlots, starterOffices } from "../src/logic/game.ts";

const starting = [{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 },
  { type: "construction-office", x: -10, z: 70 }, { type: "teamsters-office", x: 60, z: 70 }];

test("a new island starts with a Construction Office and a Teamster's Office, finished and partly staffed", () => {
  const game = new GameState();
  game.initializeIsland(starting, { money: 3000, population: 20 });
  const state = game.getSnapshot();
  assert.deepEqual(state.placed.map((building) => building.type).slice(3), [...starterOffices]);
  for (const type of starterOffices) {
    const office = state.placed.find((building) => building.type === type);
    assert.equal(office.underConstruction, undefined, `${type} is ready from the start`);
    assert.equal(office.workerLimit, starterOfficeSlots);
    assert.equal(state.citizenIds.filter((id) => state.citizenWorkplaces[id] === office.id).length, starterOfficeSlots, `${type} has its first workers`);
  }
  const farm = state.placed.find((building) => building.type === "farm");
  assert.equal(state.citizenIds.filter((id) => state.citizenWorkplaces[id] === farm.id).length, 4, "the farm is still fully staffed");
  assert.equal(state.money, 3000, "the starting buildings are free");
  assert.match(state.notice, /Construction Office and Teamster's Office/);
});

test("bigger founding populations receive more farms, one per twenty founders", () => {
  assert.equal(starterFarmCount(20), 1);
  assert.equal(starterFarmCount(30), 2);
  assert.equal(starterFarmCount(40), 2);
  const game = new GameState();
  game.initializeIsland([starting[0], starting[1], { type: "farm", x: 30, z: 60 }, ...starting.slice(2)], { population: 30, money: 3000 });
  const state = game.getSnapshot();
  assert.equal(state.population, 30);
  assert.equal(state.placed.filter((building) => building.type === "farm").length, 2);
  for (const farm of state.placed.filter((building) => building.type === "farm")) {
    assert.equal(state.citizenIds.filter((id) => state.citizenWorkplaces[id] === farm.id).length, 4, "both farms are worked");
  }
});

test("starting settlements must list the offices in order after the palace, farm and dock", () => {
  const game = new GameState();
  assert.throws(() => game.initializeIsland([starting[0], starting[1], starting[4], starting[3]]), /Invalid starting settlement/);
});
