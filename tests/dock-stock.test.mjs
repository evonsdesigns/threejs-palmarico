import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { DockStock, buildCrates, crateSize, planStacks, stackHeight, DockLedger, yardSpots } from "../src/scene/dock-stock.ts";
import { commodityLabels, dockStorage } from "../src/logic/inventory.ts";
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
  const goods = Object.keys(commodityLabels);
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
