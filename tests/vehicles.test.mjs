import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameState } from "../src/logic/game.ts";
import { defaultIslandModifiers } from "../src/logic/island.ts";
import { advanceInventory, truckLoads } from "../src/logic/inventory.ts";
import { Carts } from "../src/scene/carts.ts";
import { carSavings, Residents } from "../src/scene/residents.ts";
import { createVehicle, steer } from "../src/scene/vehicles.ts";

function yard(upgrades) {
  const placed = [
    { id: 1, type: "farm", crop: "coffee", x: 0, z: 0 },
    { id: 2, type: "dock", x: 200, z: 0, rotation: 1 },
    { id: 3, type: "teamsters-office", x: 30, z: 30, ...(upgrades ? { upgrades } : {}) },
  ];
  return {
    placed, inventories: { 1: { coffee: 6 } }, inbound: {}, money: 0,
    buildingOperation: [1, 1, 0.1], buildingProductivity: placed.map(() => 0), powered: placed.map(() => false),
    food: 0, population: 8, modifiers: { ...defaultIslandModifiers }, nextFreighterAt: 9999,
  };
}

test("vehicles stand on their wheels, face forward and turn the short way round", () => {
  for (const kind of ["truck", "pickup", "car"]) {
    const { model, wheels } = createVehicle(kind, 3);
    const box = new THREE.Box3().setFromObject(model);
    assert.ok(Math.abs(box.min.y) < 0.02, `${kind} touches the ground`);
    assert.ok(box.max.z - box.min.z > (box.max.x - box.min.x) * 1.8, `${kind} is longer than wide`);
    assert.ok(box.max.x - box.min.x < 2.2, `${kind} fits a lane`);
    assert.equal(wheels.length, 4);
  }
  assert.ok(steer(3, -3, 0.05) > 3, "across the back, not all the way round");
});

test("trucks carry more goods", () => {
  const hauled = (upgrades) => advanceInventory(yard(upgrades), 100).hauled;
  assert.ok(hauled() > 0 && hauled() < 25, "teamsters are the bottleneck");
  assert.ok(Math.abs(hauled(["trucks"]) / hauled() - truckLoads) < 0.01);
});

test("a truck fetches the load, waits on the quay while it is carried aboard, and is back sooner than a cart", () => {
  const run = (upgrades) => {
    const scene = new THREE.Scene();
    const state = yard(upgrades);
    const carts = new Carts(scene, () => 2, () => null);
    carts.aboard = (_dock, from) => [{ ...from, y: 2 }, { x: from.x + 6, z: from.z, y: 5 }];
    carts.sync({ placed: state.placed, buildingOperation: [1, 1, 1], goodsFlow: { harvested: 0, processed: 0, hauled: 1, fullStorage: [], routes: [{ from: 1, to: 2, good: "coffee", loads: 1 }] } });
    let time = 0;
    let parked = 0;
    let highest = 0;
    while (carts.count && time < 500) {
      carts.update(0.1);
      time += 0.1;
      const [cart, truck] = scene.children;
      if (cart?.visible) highest = Math.max(highest, cart.position.y);
      if (truck && cart.visible) { parked++; assert.ok(truck.visible && truck.position.y === 2, "the truck stays ashore"); }
    }
    assert.equal(scene.children.length, 0);
    return { time, parked, highest };
  };
  const cart = run();
  const truck = run(["trucks"]);
  assert.ok(truck.time < cart.time, `${truck.time} against ${cart.time} seconds`);
  assert.ok(truck.parked > 0);
  assert.ok(truck.highest > 4 && cart.highest > 4, "the goods go aboard either way");
});

/** An island with a site far from everything, joined to town by a road. */
function town(upgrades) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }, { type: "construction-office", x: -20, z: 40 }, { type: "teamsters-office", x: 30, z: 60 }],
    { construction: "sites", life: "adults", money: 100000, population: 20 });
  for (let spot = 0; game.shelterShortfall() > 0 && spot < 40; spot++) game.addShack(-60 + (spot % 6) * 12, 90 + Math.floor(spot / 6) * 12);
  game.placeRoadTiles(Array.from({ length: 70 }, (_, index) => ({ x: -20 + index, z: 18 })));
  game.advanceMonth();
  if (upgrades) assert.equal(game.buyUpgrade(game.getSnapshot().placed[3].id, "trucks"), null);
  assert.ok(game.place("market", 230, 90));
  return game;
}
function people(game) {
  const scene = new THREE.Scene();
  const residents = new Residents(scene, () => 2, [], (index) => {
    const { type, x, z } = game.getSnapshot().placed[index];
    const size = type === "road" ? 4 : 8;
    const model = new THREE.Mesh(new THREE.BoxGeometry(size, 4, size));
    model.position.set(x, 2, z);
    return model;
  });
  residents.sync(game.getSnapshot());
  return { scene, residents };
}

test("builders with a pickup reach a far site much sooner", () => {
  const presence = (upgrades) => {
    const game = town(upgrades);
    let crew = 0;
    let present = 0;
    const { residents } = people(game);
    residents.onCrewOnSite = (ids) => { crew = ids.length; };
    let drove = 0;
    for (let step = 0; step < 3000; step++) {
      residents.update(0.1, game.getSnapshot());
      present += crew;
      drove += residents.people.filter((person) => person.driving === "pickup").length;
    }
    return { present, drove };
  };
  const walked = presence(false);
  const driven = presence(true);
  assert.equal(walked.drove, 0);
  assert.ok(driven.drove > 0);
  assert.ok(driven.present > walked.present * 1.3, `${driven.present} against ${walked.present}`);
});

test("people with savings drive where there are roads, and get out on arrival", () => {
  const game = town(false);
  const { citizenProfiles, citizenIds } = game.getSnapshot();
  const rich = citizenIds[0];
  game.update({ citizenProfiles: { ...citizenProfiles, [rich]: { ...citizenProfiles[rich], wealth: carSavings } } });
  const { residents } = people(game);
  const drivers = new Set();
  let parked = 0;
  for (let step = 0; step < 3000; step++) {
    residents.update(0.1, game.getSnapshot());
    for (const person of residents.people) {
      if (person.driving) drivers.add(person.model.userData.citizenId);
      assert.equal(person.body.visible, person.driving === null, "either walking or driving");
      if (person.vehicle && !person.driving) parked++;
    }
  }
  assert.deepEqual([...drivers], [rich]);
  assert.ok(parked > 0);
});
