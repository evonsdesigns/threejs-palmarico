import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameState, buildingFootprint, placementConflict, buildings } from "../src/logic/game.ts";
import { definitionOf, developments, effectOf } from "../src/logic/building-form.ts";
import { advanceGunboats, demandMet, demandText, newDemand, rentLost } from "../src/logic/diplomacy.ts";
import { islandPlanting, isPlant, maxIslandPlanting, plantTypes } from "../src/logic/landscaping.ts";
import { neighborhoodAtPoint } from "../src/logic/neighborhood.ts";
import { Gunboats, patrolRing } from "../src/scene/gunboats.ts";
import { createSettlementBuilding, designsOf } from "../src/scene/settlement-buildings.ts";

function island(options = {}) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { money: 100000, population: 16, ...options });
  return game;
}
const reload = (game) => {
  const save = JSON.parse(JSON.stringify(game.createSave()));
  const loaded = new GameState();
  loaded.restoreSave(save);
  assert.deepEqual(JSON.parse(JSON.stringify(loaded.createSave())), save);
  return loaded;
};

test("plants go in at once, give way to buildings, and stand clear of nothing but each other", () => {
  const game = island();
  const cash = game.getSnapshot().money;
  assert.equal(game.place("flowers", 2, 82), true);
  assert.equal(game.getSnapshot().placed.at(-1).underConstruction, undefined);
  assert.equal(game.getSnapshot().money, cash - 20);
  assert.equal(game.getSnapshot().constructionSites.length, 0);
  const { placed } = game.getSnapshot();
  const spot = buildingFootprint(placed.at(-1));
  assert.match(placementConflict("shrubs", spot, placed), /in the way/);
  assert.equal(placementConflict("church", spot, placed), null);
  assert.match(placementConflict("shack", spot, placed), /in the way/, "squatters leave gardens alone");
  assert.equal(game.place("church", 0, 80), true);
  assert.equal(game.getSnapshot().placed.some((building) => isPlant(building.type)), false, "the church takes the flower bed's ground");
  assert.equal(game.place("hedgerow", 2, 122), true);
  const hedge = game.getSnapshot().placed.at(-1);
  reload(game);
  assert.equal(game.demolishBuilding(hedge.id), null);
  assert.equal(game.getSnapshot().placed.some((building) => building.id === hedge.id), false, "and they are pulled up at once");
});

test("planting beautifies less and less the more there is", () => {
  const beds = (count) => Array.from({ length: count }, (_, i) => ({ id: i + 1, type: "flowers", x: i % 10, z: Math.floor(i / 10) }));
  const one = islandPlanting(beds(1));
  assert.ok(one > 0 && islandPlanting(beds(2)) < one * 2);
  assert.ok(islandPlanting(beds(2000)) <= maxIslandPlanting);
  const near = (count) => neighborhoodAtPoint({ placed: beds(count), buildingOperation: beds(count).map(() => 1) }, 0, 0).beauty;
  assert.ok(near(4) > near(1) && near(400) <= 5);
});

test("every plant is drawn within its tile", () => {
  for (const type of plantTypes) {
    assert.ok(buildings.some((item) => item.id === type));
    for (let kind = 0; kind < designsOf(type); kind++) {
      const model = createSettlementBuilding(type, false, "corn", kind);
      const bounds = new THREE.Box3().setFromObject(model);
      assert.ok(bounds.max.y > 0.3 && bounds.min.y > -0.3, type);
      assert.ok(Math.max(bounds.max.x, -bounds.min.x, bounds.max.z, -bounds.min.z) <= 2.25, `${type} ${kind} spreads too wide`);
      let triangles = 0;
      model.traverse((part) => { if (part.isMesh) triangles += (part.geometry.index ?? part.geometry.attributes.position).count / 3 * (part.count ?? 1); });
      assert.ok(triangles < 9000, `${type} takes ${triangles} triangles`);
    }
  }
});

test("the colonial fort becomes one thing for good", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { money: 100000, population: 16, landmarks: [{ type: "colonial-fort", x: 100, z: 100 }] });
  const fort = () => game.getSnapshot().placed.find((building) => building.type === "colonial-fort");
  assert.equal(definitionOf(fort()).jobs, 0);
  assert.equal(game.developFort(fort().id, "museum"), null);
  assert.equal(definitionOf(fort()).name, "Fort Museum");
  assert.equal(effectOf(fort()).capacity, developments.museum.effect.capacity);
  assert.match(game.developFort(fort().id, "dungeon"), /already a museum/);
  assert.equal(definitionOf(reload(game).getSnapshot().placed.find((building) => building.type === "colonial-fort")).jobs, 3);
});

test("one order pays every building of a type, or every job at a level of schooling", () => {
  const game = island({ construction: "instant" });
  assert.equal(game.place("farm", 30, 80), true);
  assert.equal(game.place("pub", -20, 80), true);
  const wages = (type) => game.getSnapshot().placed.filter((building) => building.type === type).map((building) => building.wage);
  assert.equal(game.setWages({ type: "farm" }, 17), null);
  assert.deepEqual(wages("farm"), [17, 17]);
  assert.notEqual(wages("pub")[0], 17);
  assert.equal(game.setWages({ education: "none" }, 12), null);
  assert.deepEqual([...wages("farm"), ...wages("pub")], [12, 12, 12]);
  assert.notEqual(game.setWages({ type: "farm" }, 500), null);
  reload(game);
});

test("citizens and places take new names, tidied up, and keep them in saves", () => {
  const game = island();
  const [id] = game.getSnapshot().citizenIds;
  assert.equal(game.renameCitizen(id, "  Rosa   del Mar "), null);
  assert.equal(game.getSnapshot().citizenProfiles[id].name, "Rosa del Mar");
  assert.notEqual(game.renameCitizen(id, "   "), null);
  assert.equal(game.addPlace("Old Town", 12, -8), null);
  assert.equal(game.addPlace("Harbour", 80, 0), null);
  const [town] = game.getSnapshot().places;
  game.renamePlace(town.id, "New Town");
  const loaded = reload(game);
  assert.deepEqual(loaded.getSnapshot().places.map((place) => place.name), ["New Town", "Harbour"]);
  loaded.renamePlace(town.id, "");
  assert.equal(loaded.getSnapshot().places.length, 1);
});

test("gunboats come, wait half a year, and leave if relations mend", () => {
  const clear = { us: null, ussr: null };
  const arrive = advanceGunboats(clear, { us: 15, ussr: 5 }, [], [], 100);
  assert.deepEqual(arrive.arrived, ["us"], "Moscow only sends ships to an island with its base");
  assert.equal(advanceGunboats(arrive.gunboats, { us: 15, ussr: 50 }, [], [], 110).invader, null, "bad is not yet war");
  assert.equal(advanceGunboats(arrive.gunboats, { us: 5, ussr: 50 }, [], [], 103).invader, null);
  assert.equal(advanceGunboats(arrive.gunboats, { us: 5, ussr: 50 }, [], [], 106).invader, "us");
  assert.deepEqual(advanceGunboats(arrive.gunboats, { us: 30, ussr: 50 }, [], [], 103).left, ["us"]);
  assert.deepEqual(advanceGunboats(clear, { us: 5, ussr: 50 }, ["ussr"], ["us"], 100).arrived, [], "a rival base keeps them away");
});

test("allies ask for things the island can do, and refusals cost rent", () => {
  const state = { placed: [{ id: 1, type: "farm", x: 0, z: 0 }], superpowers: { us: 80, ussr: 60 }, edictCooldowns: {} };
  for (const roll of [0, 0.3, 0.6, 0.99]) {
    const demand = newDemand("us", state, 100, roll);
    assert.ok(demandText(demand).startsWith("Washington"));
    assert.equal(demandMet(demand, state), false);
  }
  const garrison = newDemand("us", state, 100, 0);
  assert.equal(demandMet(garrison, { ...state, placed: [...state.placed, { id: 2, type: "guard-station", x: 9, z: 9 }] }), true);
  assert.equal(rentLost({ us: 0, ussr: 0 }, ["us"]), 0);
  assert.ok(rentLost({ us: 2, ussr: 0 }, ["us"]) > rentLost({ us: 1, ussr: 0 }, ["us"]));
  assert.equal(rentLost({ us: 2, ussr: 0 }, []), 0);
});

test("gunboats circle clear of a ragged coast and keep out of a freighter's way", () => {
  // A lumpy island with a long peninsula and an offshore islet.
  const ground = (x, z) => {
    const angle = Math.atan2(x, z);
    const land = 120 + 40 * Math.sin(angle * 3) + (Math.abs(angle - 1) < 0.08 ? 80 : 0);
    return Math.hypot(x, z) < land || Math.hypot(x + 190, z - 60) < 14 ? 3 : -8;
  };
  const ring = patrolRing(ground, 256);
  for (const point of ring.getSpacedPoints(1500)) {
    for (let a = 0; a < 12; a++) assert.ok(ground(point.x + Math.sin(a) * 9, point.z + Math.cos(a) * 9) < 0, "the hull stays in deep water");
  }
  // A freighter runs in along +x to a berth off the coast and out again, every 40 seconds.
  let clock = 0;
  const freighter = (time) => {
    const t = ((time % 40) + 40) % 40;
    return t > 30 ? [] : [{ x: 180 + Math.abs(t - 15) * 45, z: 20 }];
  };
  const scene = new THREE.Scene();
  const boats = new Gunboats(scene, ground, 256, (ahead) => freighter(clock + ahead));
  boats.sync({ gunboats: { us: 100, ussr: 101 } });
  assert.equal(scene.children.length, 2);
  let travelled = 0;
  let last = boats.positions()[0];
  for (let step = 0; step < 6000; step++) {
    clock += 0.1;
    boats.update(0.1);
    const [one, two] = boats.positions();
    assert.ok(Math.hypot(one.x - two.x, one.z - two.z) > 25, "the gunboats never meet");
    for (const boat of [one, two]) {
      assert.ok(ground(boat.x, boat.z) < 0);
      for (const ship of freighter(clock)) assert.ok(Math.hypot(ship.x - boat.x, ship.z - boat.z) > 26, `too close at ${clock.toFixed(1)}`);
    }
    travelled += Math.hypot(one.x - last.x, one.z - last.z);
    last = one;
  }
  assert.ok(travelled > 1000, "they do patrol");
  boats.sync({ gunboats: { us: null, ussr: 101 } });
  assert.equal(scene.children.length, 1);
});
