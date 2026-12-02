import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState, evictionMonths, evictionRespect, shackCollapseMonths } from "../src/logic/game.ts";
import { citizenStatus } from "../src/logic/citizens.ts";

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

const shacks = (game) => game.getSnapshot().placed.filter((building) => building.type === "shack");

test("an abandoned shack falls into rubble after a year, and rubble clears for free", () => {
  const game = island();
  assert.ok(shacks(game).length > 0);
  // New homes empty the shacks once residents look for somewhere better at the month's turn.
  assert.ok(game.place("house", 0, 100));
  assert.ok(game.place("bunkhouse", 0, 140));
  assert.ok(shacks(game).every((shack) => game.residentsOf(shack.id).length > 0), "nobody leaves home the instant a house goes up");
  game.advanceMonth();
  const spareId = shacks(game).find((shack) => game.residentsOf(shack.id).length === 0)?.id;
  assert.ok(spareId !== undefined, "someone moved out of a shack");
  const vacant = game.getSnapshot().placed.find((building) => building.id === spareId);
  assert.equal(typeof vacant.vacantSince, "number", "an empty shack is marked vacant");
  for (let month = 0; month < shackCollapseMonths; month++) {
    assert.equal(game.getSnapshot().placed.find((building) => building.id === spareId).type, "shack", "it stands for a year");
    game.advanceMonth();
  }
  const ruin = game.getSnapshot().placed.find((building) => building.id === spareId);
  assert.equal(ruin.type, "rubble");
  assert.match(game.getSnapshot().notice, /fallen into rubble/);
  assert.ok(shacks(game).every((shack) => game.residentsOf(shack.id).length > 0), "occupied shacks still stand");
  assert.ok(shacks(game).every((shack) => shack.vacantSince === undefined));
  const money = game.getSnapshot().money;
  assert.equal(game.demolishBuilding(spareId), null);
  assert.equal(game.getSnapshot().money, money);
  assert.match(game.getSnapshot().notice, /Rubble cleared/);
  assert.ok(!game.getSnapshot().placed.some((building) => building.id === spareId));
  assert.equal(game.place("rubble", 0, 100), false, "rubble cannot be built");
});

test("demolishing an occupied home evicts its residents, who resent it for a year", () => {
  const game = island();
  const shack = shacks(game)[0];
  const residents = game.residentsOf(shack.id);
  assert.ok(residents.length > 0);
  const citizen = residents[0];
  const respect = citizenStatus(game.getSnapshot(), citizen).respect;
  assert.equal(game.demolishBuilding(shack.id), null);
  assert.match(game.getSnapshot().notice, /evicted/);
  assert.deepEqual(game.getSnapshot().evictions.map((entry) => entry.citizenId).sort(), [...residents].sort());
  const status = citizenStatus(game.getSnapshot(), citizen);
  assert.equal(status.evictionAdjustment, -evictionRespect);
  assert.ok(status.temporaryEffects.some((effect) => effect.label === "Evicted from home"));
  assert.ok(status.respect < respect);
  assert.ok(game.shelterShortfall() > 0, "the evicted need somewhere to live");
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.deepEqual(loaded.getSnapshot().evictions, game.getSnapshot().evictions);
  for (let month = 0; month < evictionMonths; month++) game.advanceMonth();
  if (game.getSnapshot().citizenIds.includes(citizen)) assert.equal(citizenStatus(game.getSnapshot(), citizen).evictionAdjustment, 0);
  assert.equal(game.getSnapshot().evictions.length, 0, "old evictions are forgotten");
});

test("demolishing an empty building evicts nobody", () => {
  const game = island();
  const farm = game.getSnapshot().placed.find((building) => building.type === "farm");
  assert.deepEqual(game.residentsOf(farm.id), []);
  game.demolishBuilding(farm.id);
  assert.deepEqual(game.getSnapshot().evictions, []);
});
