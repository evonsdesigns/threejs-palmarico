import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { currentMonthIndex } from "../src/logic/edicts.ts";
import { cropGrowthStage, cropGrowMonths } from "../src/logic/resources.ts";

function island(construction = "instant") {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction, life: "adults", money: 100000 });
  // Shelter as the scene would build it: homeless founders would soon give up and leave.
  for (let spot = 0; game.shelterShortfall() > 0 && spot < 40; spot++) game.addShack(-150 + (spot % 6) * 12, 90 + Math.floor(spot / 6) * 12);
  return game;
}

test("crops grow from bare soil in visible stages", () => {
  assert.equal(cropGrowthStage({ sownAt: 10 }, 10), 0);
  assert.equal(cropGrowthStage({ sownAt: 10 }, 11), 1 / 3);
  assert.equal(cropGrowthStage({ sownAt: 10 }, 12), 2 / 3);
  assert.equal(cropGrowthStage({ sownAt: 10 }, 10 + cropGrowMonths), 1);
  assert.equal(cropGrowthStage({ sownAt: 10 }, 40), 1);
  assert.equal(cropGrowthStage({}, 5), 1, "farms without a sowing date show a full crop");
  assert.equal(cropGrowthStage({ underConstruction: true }, 5), 0, "construction sites have bare fields");
});

test("the starting farm and new farms are freshly sown, and replanting sows again", () => {
  const game = island();
  const start = currentMonthIndex(game.getSnapshot());
  const farm = () => game.getSnapshot().placed.find((building) => building.type === "farm");
  assert.equal(farm().sownAt, start);
  assert.equal(cropGrowthStage(farm(), start), 0, "the island does not start with a grown crop");
  game.advanceMonth();
  game.advanceMonth();
  game.advanceMonth();
  const later = currentMonthIndex(game.getSnapshot());
  assert.equal(cropGrowthStage(farm(), later), 1);
  const index = game.getSnapshot().placed.indexOf(farm());
  game.setBuildingCrop(index, "sugar");
  assert.equal(farm().sownAt, later);
  game.place("farm", 0, 80);
  assert.equal(game.getSnapshot().placed.at(-1).sownAt, later);
});

test("a farm built by a crew is sown when it is finished", () => {
  const game = island("sites");
  game.place("farm", 0, 80);
  const site = game.getSnapshot().placed.at(-1);
  assert.equal(site.underConstruction, true);
  assert.equal(site.sownAt, undefined);
});

test("a newly sown farm harvests nothing until its crop has grown; legacy islands harvest at once", () => {
  const game = island();
  const farmIndex = () => game.getSnapshot().placed.findIndex((building) => building.type === "farm");
  assert.equal(game.getSnapshot().cropMode, "growing");
  assert.equal(game.getSnapshot().buildingProductivity[farmIndex()], 0, "no harvest from bare fields");
  const founders = game.getSnapshot().population;
  for (let month = 0; month < cropGrowMonths; month++) {
    game.advanceMonth();
    assert.ok(game.getSnapshot().approval > 30, "food on hand keeps the wait from reading as a famine");
  }
  assert.equal(game.getSnapshot().population, founders, "no founders leave while the first crop grows");
  assert.ok(game.getSnapshot().buildingProductivity[farmIndex()] > 0, "the grown crop is harvested");
  const legacy = new GameState();
  legacy.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { crops: "instant", construction: "instant", life: "adults", money: 100000 });
  const legacyFarm = legacy.getSnapshot().placed.find((building) => building.type === "farm");
  assert.equal(legacyFarm.sownAt, undefined);
  assert.ok(legacy.getSnapshot().buildingProductivity[legacy.getSnapshot().placed.indexOf(legacyFarm)] > 0);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.equal(loaded.getSnapshot().cropMode, "growing");
});
