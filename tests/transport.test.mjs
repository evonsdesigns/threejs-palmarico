import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameState } from "../src/logic/game.ts";
import { defaultIslandModifiers } from "../src/logic/island.ts";
import { advanceInventory, total } from "../src/logic/inventory.ts";
import { Carts } from "../src/scene/carts.ts";
import { citizenAppearance } from "../src/logic/citizen-appearance.ts";
import { Residents } from "../src/scene/residents.ts";
import { TouristWalkers } from "../src/scene/tourist-walkers.ts";
import { Freighters, MOOR_TIME } from "../src/scene/ships.ts";

test("islands may start with a Dock after the palace and farm, and nothing else", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults" });
  const dock = game.getSnapshot().placed.find((building) => building.type === "dock");
  assert.ok(dock && !dock.underConstruction, "the starting Dock is finished and free");
  assert.equal(game.getSnapshot().money, 3000);
  assert.throws(() => new GameState().initializeIsland([{ type: "palace", x: 0, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "market", x: 60, z: 0 }]), /Invalid starting settlement/);
});

function world() {
  const placed = [
    { id: 1, type: "farm", crop: "coffee", x: 0, z: 0 },
    { id: 2, type: "dock", x: 60, z: 0, rotation: 1 },
    { id: 3, type: "teamsters-office", x: 30, z: 30 },
  ];
  return {
    placed, inventories: { 1: { coffee: 4 } }, inbound: {}, money: 0,
    buildingOperation: placed.map(() => 1), buildingProductivity: placed.map(() => 1), powered: placed.map(() => false),
    food: 0, population: 8, modifiers: { ...defaultIslandModifiers }, nextFreighterAt: 9999,
  };
}

test("monthly hauling records each route with the loads it carried", () => {
  const result = advanceInventory(world(), 100);
  const route = result.routes.find((entry) => entry.from === 1 && entry.to === 2);
  assert.equal(route.good, "coffee");
  assert.ok(Math.abs(result.routes.reduce((sum, entry) => sum + entry.loads, 0) - result.hauled) < 1e-9);
  assert.equal(total(result.inventories[2]), route.loads);
});

test("teamsters walk out from their office with handcarts, haul the load and walk back", () => {
  const scene = new THREE.Scene();
  const state = world();
  const result = advanceInventory(state, 100);
  const snapshot = { placed: state.placed, buildingOperation: state.buildingOperation, goodsFlow: { harvested: 0, processed: 0, hauled: result.hauled, fullStorage: [], routes: result.routes } };
  const carts = new Carts(scene, () => 2, () => null);
  carts.sync(snapshot);
  const started = carts.count;
  assert.ok(started >= 1 && started <= 3);
  assert.equal(carts.teamsterCount, started, "every trip is a teamster's");
  assert.ok(carts.origins.every((point) => point.x === 30 && point.z === 30), "teamsters set out from the Teamster's Office");
  carts.sync(snapshot);
  assert.equal(carts.count, started, "the same month does not spawn twice");
  const hauled = snapshot.goodsFlow.routes.reduce((sum, route) => sum + route.loads, 0);
  assert.ok(Math.abs(carts.waitingAt(1).coffee - hauled) < 1e-9, "the crates wait at the farm for the carts");
  const teamster = scene.children[0];
  // The load rides in the cart bed and looks like the good being hauled.
  const load = () => teamster.getObjectByName("load");
  assert.equal(load().userData.good, "coffee");
  assert.equal(load().visible, false, "the cart goes out empty");
  for (let step = 0; step < 30 && !load().visible; step++) carts.update(0.5);
  assert.equal(load().visible, true, "it is loaded at the farm");
  assert.ok((carts.waitingAt(1).coffee ?? 0) < hauled, "and its crates are gone from the yard");
  for (let step = 0; step < 20; step++) carts.update(0.5);
  assert.deepEqual(carts.waitingAt(1), {}, "until the last cart has been");
  for (let step = 0; step < 200 && carts.count; step++) carts.update(0.5);
  assert.equal(carts.count, 0, "teamsters walk home and finish");
  assert.equal(scene.children.length, 0);
  const next = { ...snapshot, goodsFlow: { ...snapshot.goodsFlow } };
  carts.clear(next);
  carts.sync(next);
  assert.equal(carts.count, 0, "a loaded month is not replayed");
});

test("a full producer sends its own worker, whether or not there are teamsters", () => {
  const routes = [{ from: 1, to: 2, good: "coffee", loads: 1, self: true }];
  for (const operation of [[1, 1, 0], [1, 1, 1]]) {
    const carts = new Carts(new THREE.Scene(), () => 2, () => null);
    carts.sync({ placed: world().placed, buildingOperation: operation, goodsFlow: { harvested: 0, processed: 0, hauled: 1, fullStorage: [1], routes } });
    assert.equal(carts.count, 1);
    assert.equal(carts.teamsterCount, 0);
    assert.ok(carts.origins.every((point) => point.x === 0 && point.z === 0), "the farm worker sets out from the farm");
  }
});

test("each trip is pushed by one of the office's own teamsters, who leaves the street crowd meanwhile", () => {
  const scene = new THREE.Scene();
  const state = world();
  const result = advanceInventory(state, 100);
  const dispatched = [];
  const carts = new Carts(scene, () => 2, () => null, (citizenId, office, seconds) => dispatched.push({ citizenId, office, seconds }));
  const snapshot = {
    placed: state.placed, buildingOperation: state.buildingOperation, employmentMode: "individual", prisoners: [],
    citizenIds: [11, 12, 13], citizenWorkplaces: { 11: 3, 12: 1, 13: 3 },
    goodsFlow: { harvested: 0, processed: 0, hauled: result.hauled, fullStorage: [], routes: [{ from: 1, to: 2, good: "coffee", loads: 3 }] },
  };
  carts.sync(snapshot);
  assert.equal(carts.count, 2, "two teamsters, two carts: nobody is made up for the third load");
  assert.equal(carts.teamsterCount, 2);
  assert.deepEqual(carts.haulers.sort(), [11, 13]);
  assert.deepEqual(dispatched.map((entry) => entry.citizenId).sort(), [11, 13]);
  assert.ok(dispatched.every((entry) => entry.office === 2 && entry.seconds > 0), "they wait at the office for the trip's length");
  // Month after month there are never more carts than teamsters.
  for (let month = 0; month < 6; month++) {
    carts.sync({ ...snapshot, goodsFlow: { ...snapshot.goodsFlow } });
    carts.update(1);
    assert.ok(carts.count <= 2);
  }
  dispatched.length = 0;
  carts.update(0.1);
  assert.deepEqual(dispatched.map((entry) => entry.citizenId).sort(), [11, 13], "and they stay off the street while out");
  const ray = new THREE.Raycaster(new THREE.Vector3(30, 50, 30), new THREE.Vector3(0, -1, 0));
  const picked = carts.pick(ray);
  assert.ok(picked === null || [11, 13].includes(picked.citizenId), "clicking a cart finds its teamster");
});

test("freighters sail to each operating dock, moor and leave", () => {
  const scene = new THREE.Scene();
  // An open sea everywhere east of x = 40 (the shore the dock stands on).
  const freighters = new Freighters(scene, (x) => x > 40 ? -10 : 2, 300);
  const state = { ...world(), lastTrade: { month: 100, exports: 500, imports: 0, airCargo: false, freighter: true } };
  freighters.sync(state);
  assert.equal(freighters.count, 1);
  const ship = scene.children[0];
  const start = ship.position.clone();
  const track = [start];
  let moored = -1;
  for (let step = 0; step < 2000 && moored < 0; step++) {
    const before = ship.position.clone();
    freighters.update(0.1);
    track.push(ship.position.clone());
    if (step > 5 && Math.hypot(ship.position.x - before.x, ship.position.z - before.z) < 1e-6) moored = step;
  }
  assert.ok(moored > 0, "the ship comes to rest");
  assert.ok(ship.position.distanceTo(start) > 100, "the ship reached the berth");
  assert.ok(Math.abs(ship.position.x - (60 + 8 + 6)) < 1, "berth lies alongside the dock's sea edge");
  const early = track[1].distanceTo(track[2]);
  const late = track.at(-3).distanceTo(track.at(-2));
  assert.ok(late < early, "it slows down as it comes in");
  freighters.update(MOOR_TIME);
  for (let step = 0; step < 2000 && freighters.count; step++) freighters.update(0.1);
  assert.equal(freighters.count, 0, "it sails away and leaves the map");
  freighters.sync({ ...state, lastTrade: { ...state.lastTrade, freighter: false } });
  assert.equal(freighters.count, 0, "no ship without a freighter call");
  freighters.sync({ ...state, buildingOperation: [1, 0, 1], lastTrade: { ...state.lastTrade, month: 103 } });
  assert.equal(freighters.count, 0, "an unstaffed dock gets no ship");
});

test("teamsters push their carts faster along roads", () => {
  const legs = [[{ x: 0, z: 0 }, { x: 60, z: 0 }]];
  const offRoad = new Carts(new THREE.Scene(), () => 2, () => null);
  const onRoad = new Carts(new THREE.Scene(), () => 2, () => null, null, () => true);
  assert.equal(offRoad.tripSeconds(legs), 12);
  assert.equal(onRoad.tripSeconds(legs), 8, "roads speed carts up by the same 1.5x as walkers");
  const state = world();
  const result = advanceInventory(state, 100);
  const snapshot = { placed: state.placed, buildingOperation: state.buildingOperation, goodsFlow: { harvested: 0, processed: 0, hauled: result.hauled, fullStorage: [], routes: result.routes.slice(0, 1) } };
  const finish = (carts) => { carts.sync(snapshot); let time = 0; while (carts.count && time < 500) { carts.update(0.25); time += 0.25; } return time; };
  assert.ok(finish(onRoad) < finish(offRoad), "the trip by road ends sooner");
});

test("whoever pushes a cart is the same figure as in the street, in the same clothes; sacked haulers stop", () => {
  const state = world();
  const scene = new THREE.Scene();
  const residents = new Residents(new THREE.Scene(), () => 2, [], () => new THREE.Object3D());
  const carts = new Carts(scene, () => 2, () => null, null, () => false, (id, profession) => residents.createHauler(id, profession));
  const snapshot = {
    placed: state.placed, buildingOperation: [1, 1, 0], employmentMode: "individual", prisoners: [],
    citizenIds: [11, 12], citizenWorkplaces: { 11: 1, 12: 1 },
    goodsFlow: { harvested: 0, processed: 0, hauled: 1, fullStorage: [1], routes: [{ from: 1, to: 2, good: "coffee", loads: 3, self: true }] },
  };
  carts.sync(snapshot);
  assert.deepEqual(carts.haulers, [11], "one real farmer, not three strangers");
  const shape = (root) => { const parts = []; root.traverse((part) => { if (part.isMesh && part.visible) parts.push(`${part.geometry.type}:${part.material.color.getHexString()}`); }); return parts.sort().join(); };
  const pushing = scene.children[0].children.at(-1);
  assert.equal(shape(pushing), shape(residents.createHauler(11, "farm").model));
  const colors = new Set();
  pushing.traverse((part) => { if (part.isMesh) colors.add(part.material.color.getHex()); });
  assert.ok(colors.has(citizenAppearance(11, "farm").shirt) && !colors.has(citizenAppearance(11, "teamsters-office").shirt));
  carts.sync({ ...snapshot, citizenWorkplaces: { 11: null, 12: 1 } });
  assert.equal(carts.count, 0);
  const empty = new Carts(new THREE.Scene(), () => 2, () => null);
  empty.sync({ ...snapshot, citizenWorkplaces: { 11: null, 12: null } });
  assert.equal(empty.count, 0, "nobody works there, so nobody hauls");
});

test("a liner calls when tourists land or leave, a yacht for the wealthy, and guests come ashore once it is in", () => {
  const sea = (x) => x > 40 ? -10 : 2;
  const base = { ...world(), lastTrade: null, visitors: [{ id: 7, touristClass: "middle" }, { id: 8, touristClass: "luxury" }] };
  base.placed = base.placed.map((building) => building.type === "dock" ? { ...building, policy: "passengers" } : building);
  const flow = (arrivals, departures = []) => ({ arrivals: arrivals.map((touristId) => ({ touristId, from: 2, to: 1 })), departures: departures.map((touristId) => ({ touristId, from: 1, to: 2 })), visits: [] });
  const calls = (tourismFlow) => {
    const scene = new THREE.Scene();
    const ships = new Freighters(scene, sea, 300);
    ships.sync({ ...base, tourismFlow });
    return { scene, ships };
  };
  assert.equal(calls(flow([])).ships.count, 0, "no guests, no ship");
  assert.equal(calls(flow([], [7])).ships.count, 1, "a ship collects those leaving");
  const yacht = calls(flow([8]));
  const { scene, ships } = calls(flow([7, 8]));
  assert.ok(yacht.scene.children[0].scale.x < scene.children[0].scale.x);
  assert.equal(ships.visit(2), null, "no cargo is carried to it");
  ships.sync({ ...base, tourismFlow: flow([7]) });
  assert.equal(ships.count, 1, "one at a time");

  const walkers = new TouristWalkers(scene, () => 2, () => null, (dock) => ships.passengersDue(dock));
  walkers.sync({ ...base, tourismFlow: flow([7]) });
  const due = ships.passengersDue(2);
  assert.ok(due > 5);
  for (let time = 0; time < due - 1; time += 0.1) { ships.update(0.1); walkers.update(0.1); }
  assert.equal(walkers.figureOf(7), null);
  for (let time = 0; time < 2; time += 0.1) { ships.update(0.1); walkers.update(0.1); }
  assert.ok(walkers.figureOf(7));
  assert.equal(ships.passengersDue(2), 0);
  for (let step = 0; step < 2000 && ships.count; step++) ships.update(0.1);
  assert.equal(ships.count, 0);
});

test("freighters and liners share a dock without getting in each other's way", () => {
  const scene = new THREE.Scene();
  const ships = new Freighters(scene, (x) => x > 40 ? -10 : 2, 300);
  ships.sync({ ...world(), visitors: [], lastTrade: { month: 100, freighter: true }, tourismFlow: { arrivals: [{ touristId: 7, from: 2, to: 1 }], departures: [], visits: [] } });
  assert.equal(ships.count, 2);
  for (let step = 0; step < 4000 && ships.count; step++) {
    ships.update(0.1);
    const [a, b] = scene.children.filter((ship) => ship.visible);
    if (a && b) assert.ok(a.position.distanceTo(b.position) > 10);
  }
  assert.equal(ships.count, 0);
});
