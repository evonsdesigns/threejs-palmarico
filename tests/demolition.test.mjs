import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { constructionCrews, demolitionPoints, demolitionWait } from "../src/logic/construction.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "sites", life: "adults", crops: "instant", money: 100000 });
  game.setSimulationModifiers({ populationGrowthMultiplier: 0 });
  let spot = 0;
  while (game.shelterShortfall() > 0) {
    assert.ok(game.addShack(-120 + (spot % 6) * 12, 80 + Math.floor(spot / 6) * 12));
    spot++;
  }
  return game;
}

const find = (game, id) => game.getSnapshot().placed.find((building) => building.id === id);

test("demolition waits for construction workers, and residents stay until the building comes down", () => {
  const game = island();
  const shack = game.getSnapshot().placed.find((building) => building.type === "shack");
  const residents = game.residentsOf(shack.id);
  assert.ok(residents.length > 0);
  assert.equal(game.demolishBuilding(shack.id), null);
  assert.match(game.getSnapshot().notice, /marked for demolition/);
  assert.equal(find(game, shack.id).demolishing, true, "the shack still stands");
  const site = game.getSnapshot().constructionSites.find((entry) => entry.buildingId === shack.id);
  assert.equal(site.demolition, true);
  assert.equal(site.structure, demolitionPoints("shack"));
  assert.deepEqual(game.residentsOf(shack.id), residents, "residents stay while it waits");
  assert.deepEqual(game.getSnapshot().evictions, []);
  assert.match(game.demolishBuilding(shack.id), /already/);
  assert.match(game.cancelConstruction(shack.id), /not under construction/);

  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.equal(find(loaded, shack.id).demolishing, true);

  for (let month = 0; month < 8 && find(game, shack.id); month++) game.advanceTime(5);
  assert.equal(find(game, shack.id), undefined, "the palace crew took it down");
  assert.deepEqual(game.getSnapshot().evictions.map((entry) => entry.citizenId).sort(), [...residents].sort());
  assert.ok(!game.getSnapshot().constructionSites.some((entry) => entry.buildingId === shack.id));
});

test("a demolition can be called off, and roads are lifted at once", () => {
  const game = island();
  const farm = game.getSnapshot().placed.find((building) => building.type === "farm");
  game.demolishBuilding(farm.id);
  assert.equal(game.cancelDemolition(farm.id), null);
  assert.equal(find(game, farm.id).demolishing, undefined);
  assert.equal(game.getSnapshot().constructionSites.length, 0);
  assert.match(game.cancelDemolition(farm.id), /not being demolished/);

  assert.ok(game.place("road", 0, 120));
  const road = game.getSnapshot().placed.find((building) => building.type === "road");
  game.demolishBuilding(road.id);
  assert.equal(find(game, road.id), undefined);
});

test("builders wait ten seconds before a demolition, whatever the game speed; once they start it cannot be called off", () => {
  const game = island();
  game.setSpeed(5);
  const farm = game.getSnapshot().placed.find((building) => building.type === "farm");
  assert.equal(demolitionWait, 10);
  game.demolishBuilding(farm.id);
  for (let i = 0; i < 95; i++) game.advanceTime(0.1);
  assert.equal(constructionCrews(game.getSnapshot()).laborers.size, 0, "nobody is sent yet");
  assert.equal(game.getSnapshot().constructionSites[0].progress, 0);
  for (let i = 0; i < 30; i++) game.advanceTime(0.1);
  assert.ok(game.getSnapshot().constructionSites[0].progress > 0);
  assert.match(game.cancelDemolition(farm.id), /already started/);
});

test("a building plotted over shacks has its crew clear them first; cancelling spares those still standing", () => {
  const game = island();
  const shack = game.getSnapshot().placed.find((building) => building.type === "shack");
  const money = game.getSnapshot().money;
  assert.ok(game.place("market", shack.x, shack.z));
  const id = game.getSnapshot().placed.at(-1).id;
  const site = () => game.getSnapshot().constructionSites.find((entry) => entry.buildingId === id);
  const doomed = site().shacks.map((entry) => entry.buildingId);
  assert.ok(doomed.includes(shack.id));
  assert.ok(site().clearing >= doomed.length * demolitionPoints("shack"));
  assert.ok(game.residentsOf(shack.id).length > 0, "people stay until the crew comes");
  assert.match(game.demolishBuilding(shack.id), /Making way/);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.equal(JSON.stringify(loaded.getSnapshot().constructionSites.map((entry) => entry.shacks)), JSON.stringify(game.getSnapshot().constructionSites.map((entry) => entry.shacks)));

  assert.equal(game.cancelConstruction(id), null);
  assert.ok(find(game, shack.id), "nothing had been pulled down");
  assert.equal(game.getSnapshot().money, money);

  assert.ok(game.place("market", shack.x, shack.z));
  const second = game.getSnapshot().placed.at(-1).id;
  let clearedBefore = false;
  for (let i = 0; i < 400 && find(game, second).underConstruction; i++) {
    game.advanceTime(1);
    const now = game.getSnapshot().constructionSites.find((entry) => entry.buildingId === second);
    if (now && now.progress > 0 && !find(game, shack.id)) clearedBefore = true;
    if (now && now.progress > now.clearing) assert.ok(!now.shacks, "the lot is empty before leveling");
  }
  assert.ok(clearedBefore);
  assert.equal(find(game, shack.id), undefined);
  assert.equal(find(game, second).underConstruction, undefined);
});

test("bigger buildings take longer to take down than shacks", () => {
  assert.ok(demolitionPoints("apartment") > demolitionPoints("shack"));
  assert.ok(demolitionPoints("shack") >= 40);
});
