import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { harvestCrates, DockStock, buildCrates, crateSize, planStacks, stackHeight, DockLedger, yardSpots } from "../src/scene/dock-stock.ts";
import { commodityLabels, dockStorage } from "../src/logic/inventory.ts";
import { ShipLoading } from "../src/scene/ship-loading.ts";
import { Freighters, MOOR_TIME } from "../src/scene/ships.ts";

const crates = (stacks) => stacks.reduce((sum, stack) => sum + stack.crates, 0);

test("one crate a load, three high, and each good has one open crate", () => {
  const stacks = planStacks({ coffee: 7, rum: 2, corn: 0.1, gold: 0.4 });
  assert.equal(crates(stacks), 10, "7 coffee, 2 rum, 1 part-filled gold; a trace of corn is not worth a crate");
  assert.ok(stacks.every((stack) => stack.crates <= stackHeight));
  assert.deepEqual(stacks.filter((stack) => stack.open).map((stack) => stack.good), ["coffee", "rum", "gold"]);
  assert.deepEqual(planStacks({}), []);
});

test("a full dock fits on its yards, whatever the mix, without crates overlapping", () => {
  // More kinds than any island makes at once.
  const goods = Object.keys(commodityLabels).slice(0, 20);
  for (const stock of [{ sugar: dockStorage }, Object.fromEntries(goods.map((good) => [good, dockStorage / goods.length]))]) {
    const total = Object.values(stock).reduce((sum, loads) => sum + Math.round(loads), 0);
    assert.equal(crates(planStacks(stock)), total);
  }
  for (const spot of yardSpots) {
    assert.ok(Math.abs(spot.x) + crateSize / 2 < 12 && spot.z - crateSize / 2 > -8 && spot.z + crateSize / 2 < 0, "on the landward yards");
    assert.ok(spot.x + crateSize / 2 < 1 || spot.x - crateSize / 2 > 5, "the pier stays clear");
  }
  for (const [i, a] of yardSpots.entries()) for (const b of yardSpots.slice(i + 1)) assert.ok(Math.max(Math.abs(a.x - b.x), Math.abs(a.z - b.z)) > crateSize);
});

test("open crates stand on the side the player sees, whichever way that is", () => {
  const stock = { sugar: 14, coffee: 9, rum: 4, gold: 2 };
  for (const [x, z] of [[0, 1], [1, 0], [0, -1], [-1, 0], [0.7, 0.7]]) {
    const stacks = planStacks(stock, { x, z });
    const near = (stack) => stack.x * x + stack.z * z;
    assert.ok(Math.min(...stacks.filter((s) => s.open).map(near)) >= Math.max(...stacks.filter((s) => !s.open).map(near)) - 1e-9);
    assert.equal(crates(stacks), 29);
  }
});

test("open crates show the good itself", () => {
  const group = buildCrates({ bananas: 4, rum: 1 });
  const open = group.children.filter((child) => child.name === "open-crate");
  assert.deepEqual(open.map((crate) => crate.getObjectByName("load").userData.good), ["bananas", "rum"]);
  assert.equal(group.children.find((child) => child.name === "crates-bananas").count, 3, "the rest are closed");
});

test("sold goods wait on the dock until the freighter ties up, then go aboard", () => {
  const ledger = new DockLedger();
  const at = (stock, ...callers) => ledger.standing(stock, callers.map(([ship, loaded]) => ({ ship, loaded })));
  assert.deepEqual(at({ coffee: 10 }), { coffee: 10 });
  assert.deepEqual(at({ rum: 2 }, [1, 0]), { rum: 2, coffee: 10 }, "ship 1 has bought the coffee but is not in yet");
  assert.deepEqual(at({ rum: 4 }, [1, 0]), { rum: 4, coffee: 10 }, "deliveries go on meanwhile");
  assert.deepEqual(at({}, [1, 0.5], [2, 0]), { coffee: 5, rum: 4 }, "ship 2 has bought the rum while ship 1 loads coffee");
  assert.deepEqual(at({}, [2, 0]), { rum: 4 }, "ship 1 sailed with its coffee");
  assert.deepEqual(at({}), {});

  const scene = new THREE.Scene();
  const freighters = new Freighters(scene, (x) => x > 40 ? -10 : 2, 300);
  const dock = { id: 9, type: "dock", x: 34, z: 0, rotation: 1 };
  const model = new THREE.Group();
  const stock = new DockStock(scene);
  const show = (inventories) => { stock.update({ placed: [dock], inventories }, () => model, (id) => freighters.callersAt(id)); return crates(planStacksShown()); };
  const planStacksShown = () => { let n = 0; scene.traverse((child) => { if (child.name.startsWith("crates-")) n += child.count; if (child.name === "open-crate") n++; }); return [{ crates: n }]; };
  assert.equal(show({ 9: { coffee: 12 } }), 12);
  freighters.sync({ placed: [dock], buildingOperation: [1], lastTrade: { month: 1, exports: 1, imports: 0, airCargo: false, freighter: true } });
  assert.deepEqual(freighters.callersAt(9).map((caller) => caller.loaded), [0]);
  assert.equal(show({ 9: {} }), 12, "sold, but the ship is still at sea");
  const seen = new Set();
  let waited = 0;
  while (freighters.callersAt(9).length && waited < 300) { freighters.update(0.1); waited += 0.1; seen.add(show({ 9: {} })); }
  assert.ok(waited > MOOR_TIME && seen.size > 5, `crates go aboard a few at a time (${[...seen].join(", ")})`);
  assert.equal(show({ 9: {} }), 0, "the ship leaves with everything");
});

test("teamsters meet the ship, carry crates up the gangway and are all ashore before it sails", () => {
  const scene = new THREE.Scene();
  const freighters = new Freighters(scene, (x) => x > 42 ? -10 : 2, 300);
  const dock = { id: 9, type: "dock", x: 34, z: 0, rotation: 1 };
  const office = { id: 5, type: "teamsters-office", x: -30, z: 0 };
  const model = new THREE.Group();
  model.position.set(34, 2, 0);
  model.rotation.y = Math.PI / 2;
  const state = { placed: [office, dock], buildingOperation: [1, 1], employmentMode: "individual", prisoners: [], citizenOrders: [],
    citizenIds: [1, 2, 3], citizenWorkplaces: { 1: 5, 2: 5, 3: 9 }, lastTrade: { month: 1, exports: 1, imports: 0, airCargo: false, freighter: true } };
  const people = [];
  const loading = new ShipLoading(scene, {
    ground: () => 2, route: () => [{ x: -26, z: 0 }, { x: 20, z: 14 }, { x: 31, z: 14 }], dispatch: () => {},
    figure: (id) => { const figure = { model: new THREE.Group(), limbs: [] }; figure.model.name = `person-${id}`; people.push(figure.model); return figure; },
    modelAt: () => model, visit: (id) => freighters.visit(id), cargo: () => "coffee", busy: () => [],
  });
  freighters.sync(state);
  const ship = scene.children[0];
  assert.ok(ship.scale.x > 1.5, "a big ship calls where there is room");
  let boarded = 0;
  const crew = new Set();
  for (let i = 0; i < 3000 && freighters.count; i++) {
    freighters.update(0.1);
    loading.update(0.1, state);
    for (const id of loading.crew) crew.add(id);
    const visit = freighters.visit(9);
    const side = 34 + 9;
    const beyond = people.filter((person) => person.parent && person.position.x > side);
    if (!visit || visit.due > 0) assert.equal(beyond.length, 0, "nobody is on the gangway without a ship alongside");
    if (beyond.some((person) => person.position.y > 2.5 && person.position.x > 44)) boarded++;
  }
  assert.deepEqual([...crew].sort(), [1, 2], "the office's own teamsters, not the dockworker");
  assert.ok(boarded > 10, "they go up onto the deck");
  assert.equal(loading.crew.length, 0, "and walk home afterwards");
});

test("a farm's harvest stands in its yard until it is hauled off, every stack open", async () => {
  const { farmYard } = await import("../src/scene/dock-stock.ts");
  const { producerStorage } = await import("../src/logic/inventory.ts");
  const full = planStacks({ bananas: producerStorage }, undefined, farmYard);
  assert.equal(crates(full), producerStorage, "a full store fits in the yard");
  assert.ok(full.every((stack) => stack.open && stack.crates <= farmYard.high));
  for (const spot of farmYard.spots) assert.ok(spot.x - crateSize / 2 > 0.3 && spot.x + crateSize / 2 < 7.8 && spot.z + crateSize / 2 < 5.7, "inside the fence, clear of the gate");
  const scene = new THREE.Scene();
  const yards = new DockStock(scene);
  const model = new THREE.Group();
  const show = (stock, building = {}) => { yards.update({ placed: [{ id: 3, type: "farm", crop: "bananas", ...building }], inventories: { 3: stock } }, () => model, () => []); };
  const open = () => { let count = 0; scene.traverse((child) => { if (child.name === "open-crate") count++; }); return count; };
  show({ bananas: 6 });
  assert.equal(open(), 3);
  show({ bananas: 1 });
  assert.equal(open(), 1, "the teamsters took the rest");
  show({});
  assert.equal(open(), 0);
  assert.deepEqual(harvestCrates("bananas", 13, { bananas: 0.1 }, {}), { bananas: 3 }, "food the town has yet to collect, and a small load for the Dock");
  assert.deepEqual(harvestCrates("coffee", 0, {}, { coffee: 2.2 }), { coffee: 2 });
});

test("crops come in a few shapes each, and only a grown one bears fruit", async () => {
  const { cropPlant, plantKinds } = await import("../src/scene/models/crop-plants.ts");
  for (const crop of ["bananas", "papaya", "pineapple", "corn", "coffee", "tobacco", "sugar"]) for (let kind = 0; kind < plantKinds; kind++) {
    const grown = cropPlant(crop, kind, true);
    grown.computeBoundingBox();
    const { min, max } = grown.boundingBox;
    assert.ok(min.y > -0.1 && max.y < 4.2 && Math.max(-min.x, max.x, -min.z, max.z) < 2, `${crop} ${kind} stays on its plot`);
    assert.ok(grown.attributes.position.array.every(Number.isFinite));
    assert.ok(cropPlant(crop, kind, false).attributes.position.count <= grown.attributes.position.count);
    assert.equal(cropPlant(crop, kind, true), grown, "shaped once");
  }
});
