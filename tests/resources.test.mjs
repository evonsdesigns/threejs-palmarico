import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import {
  advanceResources, cropChangeMonths, fishingQuality, herdCapacity, mineralDeposit, siteYield, soilSuitability,
  startingLivestock, surveyFields, timberRegrowth, treesPerLoad,
} from "../src/logic/resources.ts";

const tiles = (type, height, count = 9) => Array.from({ length: count }, () => ({ type, height }));

test("soil suits crops by terrain and altitude", () => {
  const jungle = soilSuitability(tiles("jungle", 2));
  const grass = soilSuitability(tiles("grass", 2));
  assert.ok(jungle.bananas > grass.bananas, "bananas prefer jungle");
  assert.ok(grass.corn > jungle.corn, "corn prefers open grassland");
  assert.ok(soilSuitability(tiles("grass", 10)).coffee > grass.coffee, "coffee likes hills");
  assert.equal(soilSuitability(tiles("rock", 8)).corn, 0);
  assert.equal(soilSuitability([...tiles("grass", 2, 3), ...tiles("water", -1, 3)]).corn, 0.5, "water around the fields halves usable land");
});

test("rocky highlands hold richer ore; fishing is better over open deep water", () => {
  const rocky = mineralDeposit(tiles("rock", 10), 40, 40);
  const flat = mineralDeposit(tiles("grass", 1), 40, 40);
  assert.ok(rocky.iron > flat.iron && rocky.bauxite > flat.bauxite);
  assert.deepEqual(mineralDeposit(tiles("rock", 10), 40, 40), rocky, "surveys are deterministic");
  assert.ok(fishingQuality(tiles("water", -5)) > fishingQuality([...tiles("water", -1, 3), ...tiles("sand", 1, 6)]));
});

test("site yield follows soil, replanting, ore, timber, fishing and herds; unsurveyed sites keep the base rate", () => {
  assert.equal(siteYield({ type: "farm", crop: "corn" }, 0), 1);
  assert.equal(siteYield({ type: "farm", crop: "corn", soil: { corn: 0.8 } }, 0), 1.3);
  assert.equal(siteYield({ type: "farm", crop: "corn", soil: { corn: 0.8 }, cropReadyAt: 5 }, 4), 0);
  assert.equal(siteYield({ type: "mine", mineResource: "iron", deposit: { iron: 0 } }, 0), 0);
  assert.equal(siteYield({ type: "logging-camp", timber: 1 }, 0), 0.5);
  assert.equal(siteYield({ type: "fishermans-wharf", fishing: 1.3 }, 0), 1.3);
  assert.equal(siteYield({ type: "ranch", livestock: 6 }, 0), 0.5);
  assert.deepEqual(surveyFields("ranch", {}), { livestock: startingLivestock });
  assert.deepEqual(surveyFields("logging-camp", { timber: 12 }), { timber: 12, timberCapacity: 12 });
});

test("mines deplete, logging fells and regrows toward the original stand, and staffed herds grow", () => {
  const placed = [
    { type: "mine", mineResource: "gold", deposit: { gold: 1.5, iron: 20 } },
    { type: "logging-camp", timber: 10, timberCapacity: 12 },
    { type: "ranch", livestock: 19 },
  ];
  const month = advanceResources(placed, [1, 1, 1], [1, 1, 1]);
  assert.equal(month.placed[0].deposit.gold, 0.5);
  assert.equal(month.placed[1].timber, 10 - treesPerLoad + timberRegrowth);
  assert.equal(month.placed[2].livestock, herdCapacity);
  const exhausted = advanceResources(month.placed, [1, 0, 0], [1, 0, 0]);
  assert.equal(exhausted.placed[0].deposit.gold, 0);
  assert.match(exhausted.notices[0], /exhausted its gold/);
  const idle = advanceResources([{ type: "logging-camp", timber: 11.8, timberCapacity: 12 }], [0], [0]);
  assert.equal(idle.placed[0].timber, 12, "regrowth stops at the original stand");
  const unchanged = [{ type: "farm" }];
  assert.equal(advanceResources(unchanged, [1], [1]).placed, unchanged, "no change keeps the same array");
});

test("replanting a surveyed farm pauses its harvest, and survey fields survive saves", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0, crop: "corn", soil: { corn: 0.9, coffee: 0.2 } }],
    { crops: "instant", construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  const farm = game.getSnapshot().placed.findIndex((building) => building.type === "farm");
  assert.ok(game.getSnapshot().food > 0);
  game.setBuildingCrop(farm, "coffee");
  const state = game.getSnapshot();
  assert.equal(state.placed[farm].cropReadyAt, state.year * 12 + state.month - 1 + cropChangeMonths);
  assert.equal(state.buildingProductivity[farm], 0, "no harvest while the new crop grows");
  for (let month = 0; month < cropChangeMonths; month++) game.advanceMonth();
  assert.ok(game.getSnapshot().buildingProductivity[farm] > 0);
  assert.ok(game.place("mine", 120, 60, 0, { deposit: { gold: 3, iron: 50, bauxite: 40 } }));
  const save = game.createSave();
  const mine = save.state.placed.find((building) => building.type === "mine");
  assert.deepEqual(mine.deposit, { gold: 3, iron: 50, bauxite: 40 });
  assert.deepEqual(parseGameSave(structuredClone(save)).state.placed.find((building) => building.type === "mine").deposit, mine.deposit);
});

test("a mine digs for what is worth most under it, and a vein keeps it going for decades", () => {
  const tiles = Array.from({ length: 121 }, (_, i) => ({ type: "grass", height: 2, ore: Math.hypot(i % 11 - 5, Math.floor(i / 11) - 5) < 2.5 ? { resource: "iron", strength: 0.8 } : null }));
  const deposit = mineralDeposit(tiles, 40, 40);
  assert.ok(deposit.iron > 300, `${deposit.iron} loads`);
  assert.ok(deposit.gold < 20);
  const game = new GameState();
  game.place("palace", 0, 0);
  assert.ok(game.place("mine", 120, 60, 0, { deposit }));
  assert.equal(game.getSnapshot().placed.at(-1).mineResource, "iron");
});
