import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { advanceResources, siteYield, treesPerLoad } from "../src/logic/resources.ts";

test("selective harvest produces less but fells half as many trees per load", () => {
  const camp = { type: "logging-camp", x: 0, z: 0, timber: 20, timberCapacity: 20 };
  const selective = { ...camp, harvestMode: "selective" };
  assert.equal(siteYield(camp, 0), 1);
  assert.equal(siteYield(selective, 0), 0.7);
  const [clearCut] = advanceResources([camp], [1], [1]).placed;
  const [careful] = advanceResources([selective], [1], [1]).placed;
  assert.ok(20 - careful.timber < 20 - clearCut.timber, "the forest shrinks more slowly");
  assert.ok(Math.abs((20 - clearCut.timber) - 2 * (20 - careful.timber)) < 0.6, `about half the felling (${20 - clearCut.timber} vs ${20 - careful.timber}, ${treesPerLoad} per load)`);
});

test("the harvest mode is set on logging camps only and saved", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", crops: "instant", money: 100000, population: 20 });
  assert.ok(game.place("logging-camp", -40, 140));
  const camp = game.getSnapshot().placed.at(-1);
  assert.equal(game.setHarvestMode(camp.id, "selective"), null);
  const farm = game.getSnapshot().placed.find((building) => building.type === "farm");
  assert.match(game.setHarvestMode(farm.id, "selective"), /Only logging camps/);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.equal(loaded.getSnapshot().placed.at(-1).harvestMode, "selective");
});
