import { test } from "node:test";
import assert from "node:assert/strict";
import { climateAt, plainRain, smokeDrift, windForSeed, windVector } from "../src/logic/climate.ts";
import { climateFit, cropTileScore, grazing, nextPasture, siteYield, surveyFields } from "../src/logic/resources.ts";
import { neighborhoodAtPoint } from "../src/logic/neighborhood.ts";
import { GameState } from "../src/logic/game.ts";
import { advanceInventory } from "../src/logic/inventory.ts";

test("hills are wet on the side facing the wind and dry behind", () => {
  const ridge = (x) => x < -40 || x > 40 ? null : 1 + Math.max(0, 12 - Math.abs(x));
  const at = (x) => climateAt((tx) => ridge(tx), x, 0, 0);
  assert.ok(at(-8).rain > plainRain, "windward");
  assert.ok(at(14).rain < 0.4, "leeward");
  assert.ok(climateAt(() => 1, 0, 0, 0).rain >= plainRain && climateAt(() => 1, 0, 0, 0).rain < plainRain + 0.05);
  assert.ok(at(-6).drainage > at(-30).drainage, "slopes drain");
  assert.equal(windForSeed(7), windForSeed(7));
});

test("crops want different weather", () => {
  const dry = { type: "grass", height: 2, rain: 0.35, drainage: 0.4 };
  const wet = { ...dry, rain: 0.9 };
  assert.ok(cropTileScore(wet, "bananas") > cropTileScore(dry, "bananas"));
  assert.ok(cropTileScore(dry, "papaya") > cropTileScore(wet, "papaya"));
  assert.equal(cropTileScore(dry, "corn"), 1);
  assert.equal(climateFit({}, "coffee"), 0, "unsurveyed tiles are unaffected");
  assert.ok(climateFit({ rain: 0.7, drainage: 0.9 }, "coffee") > climateFit({ rain: 0.7, drainage: 0.1 }, "coffee"));
});

test("a full herd wears its pasture down; goats and rain spare it", () => {
  const settle = (extra) => {
    let ranch = { type: "ranch", livestock: 20, pasture: 1, rain: 0.6, ...extra };
    for (let month = 0; month < 240; month++) ranch = { ...ranch, pasture: nextPasture(ranch) };
    return ranch.pasture;
  };
  assert.ok(settle({}) < 0.8 && settle({}) > 0.4);
  assert.ok(settle({ rain: 0.15 }) < settle({}));
  assert.ok(settle({ policy: "goats", rain: 0.15 }) > settle({}));
  assert.equal(grazing(undefined), 1);
  assert.ok(siteYield({ type: "ranch", livestock: 12, pasture: 0.4 }, 0) < 1);
  assert.deepEqual(surveyFields("ranch", { rain: 0.7 }), { livestock: 6, pasture: 1, rain: 0.7 });
});

test("smoke settles downwind", () => {
  const state = { placed: [{ id: 1, type: "rum-distillery", x: 0, z: 0 }], buildingOperation: [1], wind: 0 };
  assert.ok(neighborhoodAtPoint(state, smokeDrift, 0).pollution > neighborhoodAtPoint(state, -smokeDrift, 0).pollution);
  assert.deepEqual(windVector(0), { x: 1, z: 0 });
});

test("wind and herds survive saves; a new herd starts small", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", money: 100000, wind: 1.5 });
  assert.ok(game.place("ranch", -40, 140, 0, { rain: 0.5 }));
  for (let month = 0; month < 4; month++) game.advanceMonth();
  const ranch = game.getSnapshot().placed.at(-1);
  assert.equal(game.setBuildingPolicy(ranch.id, "goats"), null);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.equal(loaded.getSnapshot().wind, 1.5);
  assert.equal(loaded.getSnapshot().placed.at(-1).livestock, 6);
  assert.equal(loaded.getSnapshot().placed.at(-1).policy, "goats");
});

test("ranches stock meat for export only beyond what islanders eat", () => {
  const month = (population) => advanceInventory({
    placed: [{ id: 1, type: "ranch", x: 0, z: 0 }], inventories: {}, inbound: {}, buildingOperation: [1], buildingProductivity: [1], powered: [false],
    food: 12, population, modifiers: { foodConsumptionMultiplier: 1, closedBuildingTypes: [], exportPriceMultiplier: 1 }, nextFreighterAt: 99, money: 0,
  }, 1);
  assert.equal(month(6).harvested.beef, 0.5);
  assert.equal(month(20).harvested.beef, undefined);
});
