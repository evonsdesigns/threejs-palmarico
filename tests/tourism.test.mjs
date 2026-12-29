import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { defaultIslandModifiers } from "../src/logic/island.ts";
import { advanceTourism, attractionFee, startingReputation } from "../src/logic/tourism.ts";

function world(buildings, extra = {}) {
  const placed = buildings.map((building, index) => ({ id: index + 1, x: index * 20, z: 0, ...building }));
  return {
    placed, buildingOperation: placed.map(() => 1), ratings: { tourism: 100 }, modifiers: { ...defaultIslandModifiers },
    visitors: [], tourismCredit: 0, tourismReputation: startingReputation, ...extra,
  };
}

const ids = () => { let next = 1; return () => next++; };

test("tourists arrive through staffed gateways only when a room of their class is free", () => {
  const none = advanceTourism(world([{ type: "hotel" }]), 100, ids());
  assert.equal(none.visitors.length, 0, "no gateway, no tourists");
  const result = advanceTourism(world([{ type: "airport" }, { type: "hotel" }]), 100, ids());
  assert.ok(result.visitors.length > 0);
  for (const tourist of result.visitors) assert.equal(tourist.lodgingId, 2);
  assert.ok(result.visitors.length <= 12, "never more guests than rooms");
  const full = advanceTourism(world([{ type: "airport" }, { type: "cheap-motel" }], { buildingOperation: [1, 0.1] }), 100, ids());
  assert.ok(full.flow.turnedAway > 0, "guests are turned away when rooms run out");
});

test("guests pay for rooms and affordable attractions from their own budgets; seats run out", () => {
  const start = advanceTourism(world([{ type: "airport" }, { type: "hotel" }, { type: "pool" }]), 100, ids());
  const tourist = start.visitors[0];
  const pool = 3;
  assert.ok(start.flow.visits.some((visit) => visit.to === pool), "guests visit the pool");
  assert.equal(start.flow.revenue, Object.values(start.receipts).reduce((sum, amount) => sum + amount, 0));
  assert.ok(tourist.spent > 0 && tourist.budget >= 0);
  const fee = attractionFee({ type: "pool" }, tourist.touristClass);
  assert.ok(start.receipts[pool] >= fee);
  const broke = advanceTourism(world([{ type: "hotel" }, { type: "spa" }], {
    visitors: [{ id: 9, origin: "Rome", touristClass: "budget", budget: 0, arrivedAt: 99, leavesAt: 105, lodgingId: 1, gateway: "dock", spent: 0, satisfaction: 60 }],
  }), 100, ids());
  assert.equal(broke.flow.revenue, 0, "a guest with no money left spends nothing");
  assert.ok(broke.visitors[0].satisfaction < 60, "nothing affordable to do disappoints them");
});

test("departing guests shape reputation", () => {
  const happy = { id: 1, origin: "Paris", touristClass: "middle", budget: 100, arrivedAt: 98, leavesAt: 100, lodgingId: 1, gateway: "airport", spent: 400, satisfaction: 100 };
  const result = advanceTourism(world([{ type: "hotel" }], { visitors: [happy] }), 100, ids());
  assert.equal(result.flow.departed, 1);
  assert.equal(result.visitors.length, 0);
  assert.ok(result.reputation > startingReputation);
  const sad = advanceTourism(world([{ type: "hotel" }], { visitors: [{ ...happy, satisfaction: 0 }] }), 100, ids());
  assert.ok(sad.reputation < startingReputation);
});

test("on the island, tourism income comes only from what visitors pay, and visitors survive saves", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", money: 100000, population: 16 });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, tourismModifier: 60 });
  game.place("hotel", 0, 60);
  game.place("pool", 40, 60);
  for (let month = 0; month < 6 && !game.getSnapshot().visitors.length; month++) game.advanceMonth();
  const state = game.getSnapshot();
  assert.ok(state.visitors.length > 0, "tourists came");
  const booked = state.ledgerHistory.at(-1).entries.tourism ?? 0;
  assert.equal(booked, state.tourismFlow.revenue, "the ledger books exactly what visitors paid");
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)).state.visitors, save.state.visitors);
});

test("checking out walks guests back to the gateway they came through; visits are remembered", () => {
  const guest = { id: 5, origin: "Rome", touristClass: "middle", budget: 500, arrivedAt: 98, leavesAt: 100, lodgingId: 3, gateway: "airport", spent: 0, satisfaction: 70 };
  const result = advanceTourism(world([{ type: "dock" }, { type: "airport" }, { type: "hotel" }], { visitors: [guest] }), 100, () => 99);
  assert.deepEqual(result.flow.departures, [{ touristId: 5, from: 3, to: 2 }], "back to the airport, not the dock");
  const staying = advanceTourism(world([{ type: "hotel" }, { type: "pool" }], { visitors: [{ ...guest, lodgingId: 1, leavesAt: 105 }] }), 100, () => 99);
  assert.deepEqual(staying.visitors[0].visits, [2]);
});

test("the tourist inspector follows guests and closes when they leave", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", money: 100000, population: 16 });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, tourismModifier: 60 });
  game.place("hotel", 0, 60);
  for (let month = 0; month < 8 && !game.getSnapshot().visitors.length; month++) game.advanceMonth();
  const guest = game.getSnapshot().visitors[0];
  assert.ok(guest, "a tourist arrived");
  game.inspectTourist(guest.id);
  assert.equal(game.getSnapshot().inspectedTourist, guest.id);
  assert.equal(game.getSnapshot().inspectedCitizen, null);
  game.inspectCitizen(game.getSnapshot().citizenIds[0]);
  assert.equal(game.getSnapshot().inspectedTourist, null, "inspecting a citizen replaces the tourist");
  game.inspectTourist(guest.id);
  for (let month = 0; month < 6; month++) game.advanceMonth();
  if (!game.getSnapshot().visitors.some((tourist) => tourist.id === guest.id)) assert.equal(game.getSnapshot().inspectedTourist, null, "the panel closes when the guest leaves");
  assert.throws(() => game.inspectTourist(999999), /left/);
});

test("campaigns change who visits: the ad campaign brings more, richer guests; Spring Break brings budget travelers", async () => {
  const { campaignEffects } = await import("../src/logic/tourism.ts");
  const base = world([{ type: "airport" }, { type: "luxury-hotel" }, { type: "hotel" }, { type: "cheap-motel" }], { tourismCredit: 0 });
  const plain = advanceTourism(base, 100, ids());
  const ad = advanceTourism({ ...base, activeEdicts: [{ id: "tourism-ad-campaign" }] }, 100, ids());
  assert.ok(ad.visitors.length + ad.flow.turnedAway >= plain.visitors.length + plain.flow.turnedAway, "more arrivals");
  const wealth = (result) => result.visitors.filter((tourist) => tourist.touristClass !== "budget").length / Math.max(1, result.visitors.length);
  assert.ok(wealth(ad) >= wealth(plain));
  const spring = advanceTourism({ ...base, activeEdicts: [{ id: "spring-break-package" }] }, 100, ids());
  assert.ok(spring.visitors.some((tourist) => tourist.kind === "spring-breaker"), "students arrive");
  assert.ok(spring.visitors.filter((tourist) => tourist.kind === "spring-breaker").every((tourist) => tourist.leavesAt === 101 && tourist.touristClass === "budget"), "spring breakers stay one month");
  const green = advanceTourism({ ...base, activeEdicts: [{ id: "world-geographic-package" }] }, 100, ids());
  assert.ok(green.visitors.some((tourist) => tourist.kind === "eco-tourist"));
  assert.equal(campaignEffects([{ id: "mardi-gras" }]).visits, 3);
});
