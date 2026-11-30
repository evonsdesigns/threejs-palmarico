import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { currentMonthIndex } from "../src/logic/edicts.ts";
import { cropGrowthStage, cropGrowMonths } from "../src/logic/resources.ts";

function island(construction = "instant") {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction, life: "adults", money: 100000 });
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
