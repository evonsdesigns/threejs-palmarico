import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { defaultIslandModifiers } from "../src/logic/island.ts";
import { selfHaulLoads,
  advanceInventory, airFreightFee, commodityPrice, dockStorage, freighterInterval, importMarkup, producerStorage, total,
} from "../src/logic/inventory.ts";

/** A minimal inventory world: buildings at x positions, all fully operating. */
function world(buildings, extra = {}) {
  const placed = buildings.map((building, index) => ({ id: index + 1, x: index * 20, z: 0, ...building }));
  return {
    placed, inventories: {}, inbound: {}, money: 100000,
    buildingOperation: placed.map(() => 1), buildingProductivity: placed.map(() => 1), powered: placed.map(() => false),
    food: 0, population: 8, modifiers: { ...defaultIslandModifiers }, nextFreighterAt: 9999, ...extra,
  };
}

/** Runs months, carrying stock forward, and totals the flows. */
function run(state, months, start = 100) {
  const totals = { harvested: 0, sold: 0, revenue: 0, imported: 0, importCost: 0 };
  let current = state;
  for (let month = start; month < start + months; month++) {
    const result = advanceInventory(current, month);
    totals.harvested += total(result.harvested);
    totals.sold += total(result.sold);
    totals.revenue += result.revenue;
    totals.imported += total(result.imported);
    totals.importCost += result.importCost;
    current = { ...current, inventories: result.inventories, inbound: result.inbound, nextFreighterAt: result.nextFreighterAt,
      money: current.money + result.revenue - result.importCost };
    totals.last = result;
  }
  return { state: current, totals };
}

const stockTotal = (state) => [...Object.values(state.inventories), ...Object.values(state.inbound)].reduce((sum, stock) => sum + total(stock), 0);

test("producers stock their own harvest and pause when storage is full", () => {
  const { state, totals } = run(world([{ type: "farm", crop: "tobacco" }]), 12);
  assert.equal(state.inventories[1].tobacco, producerStorage);
  assert.equal(totals.harvested, producerStorage, "nothing is produced beyond storage");
  assert.deepEqual(totals.last.fullStorage, [1]);
});

test("food crops feed islanders first and stock only the surplus", () => {
  const result = advanceInventory(world([{ type: "farm", crop: "corn" }], { food: 16, population: 8 }), 100);
  assert.equal(result.inventories[1].corn, 0.5);
});

test("haulers carry inputs to factories, which process them one-for-one; stock is conserved", () => {
  const { state, totals } = run(world([{ type: "farm", crop: "tobacco" }, { type: "cigar-factory" }, { type: "teamsters-office" }]), 6);
  assert.ok((state.inventories[2].cigars ?? 0) > 0, "the factory makes cigars from hauled tobacco");
  assert.ok(Math.abs(stockTotal(state) - totals.harvested) < 1e-9, "every harvested load is still somewhere");
});

test("a producer's own worker hauls only once storage is full, and carries little", () => {
  const start = world([{ type: "farm", crop: "coffee" }, { type: "dock" }]);
  let state = start;
  for (let month = 0; month < 40; month++) {
    const before = state.inventories[1]?.coffee ?? 0;
    const result = advanceInventory(state, 100 + month);
    const kept = result.inventories[1].coffee;
    if (result.routes.length) {
      assert.ok(result.routes.every((route) => route.self));
      assert.ok(before + 1 >= producerStorage - 1, "nothing leaves until the store is full");
      assert.ok(result.hauled <= selfHaulLoads);
    } else assert.ok(kept < producerStorage);
    state = { ...state, inventories: result.inventories };
  }
  assert.ok(state.inventories[2].coffee > 0, "goods do reach the dock in the end");
  // With teamsters about, nobody leaves the fields.
  const helped = advanceInventory(world([{ type: "farm", crop: "coffee" }, { type: "dock" }, { type: "teamsters-office" }], { inventories: { 1: { coffee: producerStorage } } }), 100);
  assert.ok(helped.hauled > selfHaulLoads && helped.routes.every((route) => !route.self));
});

test("freighters buy dock stock on schedule and pay exactly once", () => {
  const start = world([{ type: "farm", crop: "coffee" }, { type: "dock" }, { type: "teamsters-office" }], { nextFreighterAt: 103 });
  const before = run(start, 3);
  assert.equal(before.totals.revenue, 0, "goods earn nothing while waiting");
  const docked = before.state.inventories[2].coffee;
  const visit = advanceInventory(before.state, 103);
  assert.ok(visit.freighterArrived);
  const sold = visit.sold.coffee;
  assert.ok(sold >= docked);
  assert.equal(visit.revenue, Math.round(sold * commodityPrice("coffee")));
  assert.equal(visit.nextFreighterAt, 103 + freighterInterval);
  const after = advanceInventory({ ...before.state, inventories: visit.inventories, nextFreighterAt: visit.nextFreighterAt }, 104);
  assert.equal(after.revenue, 0, "no second payment before the next call");
});

test("the airport flies light valuables monthly with a freight fee; bulk goods wait for the dock", () => {
  const start = world([
    { type: "farm", crop: "tobacco" }, { type: "cigar-factory" }, { type: "teamsters-office" }, { type: "airport" }, { type: "dock" },
  ]);
  const { totals, state } = run(start, 6);
  assert.ok(totals.revenue > 0, "air cargo pays without a freighter call");
  assert.ok(Object.keys(totals.last.sold).every((good) => good === "cigars"));
  const visit = advanceInventory(state, 106);
  if (visit.revenue) assert.equal(visit.revenue, Math.round(visit.sold.cigars * commodityPrice("cigars") * (1 - airFreightFee)));
  assert.equal(state.inventories[4]?.tobacco, undefined, "tobacco is never flown");
});

test("factories set to import buy missing inputs at a markup, delivered to the gateway and hauled in", () => {
  const start = world([{ type: "rum-distillery", importInputs: true }, { type: "dock" }, { type: "teamsters-office" }], { nextFreighterAt: 100 });
  const call = advanceInventory(start, 100);
  assert.ok(call.imported.sugar > 0);
  assert.equal(call.importCost, Math.round(call.imported.sugar * commodityPrice("sugar") * importMarkup));
  assert.equal(call.inbound[2].sugar, call.imported.sugar);
  const next = advanceInventory({ ...start, inventories: call.inventories, inbound: call.inbound, nextFreighterAt: call.nextFreighterAt }, 101);
  assert.ok((next.inventories[1].rum ?? 0) + (next.inventories[1].sugar ?? 0) > 0, "imported sugar reaches the distillery");
  const broke = advanceInventory({ ...start, money: 0 }, 100);
  assert.equal(broke.importCost, 0, "nothing is bought without funds");
  const airGold = advanceInventory(world([{ type: "jewelry-factory", importInputs: true }, { type: "airport" }]), 100);
  assert.ok(airGold.imported.gold > 0, "gold arrives by monthly air cargo");
});

test("dock storage is limited", () => {
  const farms = Array.from({ length: 12 }, () => ({ type: "farm", crop: "sugar" }));
  const { state } = run(world([...farms, { type: "dock" }, { type: "teamsters-office" }, { type: "teamsters-office" }]), 12);
  assert.ok(total(state.inventories[13]) <= dockStorage + 1e-9);
});

test("inventory islands earn export income only from sales, and saves keep stock", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { crops: "instant", construction: "instant", life: "adults" });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0 });
  const state = game.getSnapshot();
  assert.equal(state.economyMode, "inventory");
  const farm = state.placed.findIndex((building) => building.type === "farm");
  game.setBuildingCrop(farm, "tobacco");
  const before = game.getSnapshot();
  const expected = before.money + before.balance - before.exportIncome;
  game.advanceMonth();
  assert.equal(game.getSnapshot().money, expected, "no monthly export income without a sale");
  assert.ok(total(game.getSnapshot().inventories[before.placed[farm].id]) > 0);
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)).state.inventories, save.state.inventories);
  const corrupt = structuredClone(save);
  corrupt.state.inventories[999] = { sugar: 1 };
  assert.throws(() => parseGameSave(corrupt), /Invalid save/);
  const legacy = new GameState();
  legacy.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { crops: "instant", construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  assert.equal(legacy.enableInventoryEconomy(), null);
  assert.equal(legacy.getSnapshot().economyMode, "inventory");
  assert.equal(legacy.setBuildingImportInputs(legacy.getSnapshot().placed[1].id, true), "Only factories import inputs.");
});
