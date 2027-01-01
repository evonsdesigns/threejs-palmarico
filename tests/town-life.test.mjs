import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { constructionQueue } from "../src/logic/construction.ts";
import { settleHomes } from "../src/logic/housing.ts";
import { Terrain } from "../src/logic/terrain.ts";
import { roadSurfaceGeometry } from "../src/scene/road-surface.ts";
import { homeAffiliation } from "../src/logic/politics.ts";

const start = (options = {}) => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", population: 12, money: 100000, ...options });
  return game;
};

test("losing the vote ends even an open-ended game, and the result sticks", () => {
  const game = start();
  game.setOpenEnded(true);
  game.update({ nextElectionAt: game.getSnapshot().year * 12 + 12 });
  game.setSimulationModifiers({ approvalModifier: -100 });
  for (let month = 0; month < 40 && !game.getSnapshot().gameOver; month++) {
    const { election } = game.getSnapshot();
    if (election?.phase === "petition") assert.equal(game.respondElection("hold"), null);
    else if (election?.phase === "ballot") {
      // Nobody has a good word for El Presidente.
      game.update({ citizenProfiles: game.getSnapshot().citizenProfiles, factions: Object.fromEntries(Object.entries(game.getSnapshot().factions).map(([id, entry]) => [id, { ...entry, respect: 0 }])) });
      assert.equal(game.respondElection("fair"), null);
    }
    game.advanceMonth();
  }
  const state = game.getSnapshot();
  assert.equal(state.lastElectionResult?.won, false);
  assert.match(state.gameOver, /lost the election/);
  assert.equal(state.paused, true);
  game.notify("Anything else.");
  assert.match(game.getSnapshot().gameOver, /lost the election/);
});

test("an idle construction office clears rubble by itself, and drops it for real work", () => {
  const game = start({ construction: "sites", population: 20 });
  const save = game.createSave();
  const office = { id: save.nextBuildingId++, type: "construction-office", x: 0, z: 80 };
  const heaps = [0, 1].map((i) => ({ id: save.nextBuildingId++, type: "rubble", x: 2 + i * 40, z: 142 }));
  game.update({ placed: [...save.state.placed, office, ...heaps] });
  game.nextBuildingId = save.nextBuildingId;
  const rubble = () => game.getSnapshot().placed.filter((building) => building.type === "rubble");
  game.advanceMonth();
  game.advanceMonth();
  assert.ok(game.getSnapshot().constructionSites.every((site) => site.tidying) && game.getSnapshot().constructionSites.length <= 1);
  for (let month = 0; month < 12 && rubble().length; month++) {
    game.advanceMonth();
    game.restoreSave(game.createSave());
  }
  assert.equal(rubble().length, 0);
});

test("spare-time rubble clearing waits for every other job", () => {
  const site = (buildingId, extra = {}) => ({ buildingId, cost: 0, clearing: 0, preparation: 0, structure: 40, progress: 0, priority: false, placedAt: 0, ...extra });
  assert.deepEqual(constructionQueue([site(1, { demolition: true, tidying: true }), site(2), site(3, { priority: true })]).map((entry) => entry.buildingId), [3, 2, 1]);
});

/** Where one household, kept to a single chosen citizen, would settle. */
function chooses(homes, { affiliation = null, extra = [], work = false } = {}) {
  const game = start({ population: 30 });
  const state = game.getSnapshot();
  const profile = { ...state.citizenProfiles[state.citizenIds[0]], education: "none", wealth: 500 };
  const id = Array.from({ length: 300 }, (_, i) => i + 1).find((id) => homeAffiliation({ ...state, citizenProfiles: { [id]: profile }, citizenWorkplaces: {} }, id) === affiliation);
  assert.ok(id, `someone is ${affiliation}`);
  const placed = [...state.placed, ...homes.map(([type, x, z, rent], i) => ({ id: 9000 + i, type, x, z, ...(rent === undefined ? {} : { rent }) })),
    ...extra.map(([type, x, z], i) => ({ id: 9500 + i, type, x, z }))];
  const settled = settleHomes({
    ...state, placed, buildingOperation: placed.map(() => 1), citizenIds: [id], citizenHomes: {}, lifeMode: "adults",
    citizenProfiles: { [id]: profile }, citizenWorkplaces: { [id]: work ? state.placed[1].id : null },
  }, { upgrade: false })[id];
  return homes[settled - 9000];
}

test("households weigh rent and the walk to work", () => {
  const near = ["house", 30, 140], far = ["house", 30, 440];
  assert.deepEqual(chooses([far, near], { work: true }), near);
  const dear = ["house", 30, 440, 20], cheap = ["house", 330, 440, 2];
  assert.deepEqual(chooses([dear, cheap]), cheap);
});

test("the devout settle by a church, and nature lovers in the prettiest spot", () => {
  const plain = ["house", 300, 400], pious = ["house", 300, -400];
  assert.deepEqual(chooses([plain, pious], { affiliation: "religious", extra: [["church", 300, -360]] }), pious);
  // A slightly better home in a dull street loses to a lovely view.
  const dull = ["house", 300, 400, 2], pretty = ["house", 300, -400, 6];
  const gardens = [0, 1, 2, 3].map((i) => ["large-fountain", 276 + i * 16, -380]);
  assert.deepEqual(chooses([dull, pretty], { affiliation: "environmentalists", extra: gardens }), pretty);
});

test("roads may climb a slope but not a cliff, and the paving lies on the ground", () => {
  const terrain = new Terrain(32);
  terrain.types.fill(2);
  for (let z = -16; z <= 16; z++) for (let x = -16; x <= 16; x++) terrain.heights[terrain.cornerIndex(x, z)] = x < 10 ? 20 + x : 40;
  assert.equal(terrain.roadError(0, 0), null);
  assert.match(terrain.roadError(9, 0), /steep/);
  const tiles = [{ x: 0, z: 0 }, { x: 1, z: 0 }, { x: 2, z: 0 }];
  const before = terrain.heights.slice();
  const surface = roadSurfaceGeometry(tiles, terrain);
  const points = surface.getAttribute("position");
  const verge = surface.getAttribute("verge");
  assert.ok(points.count > 8);
  // The crown runs on unbroken from tile to tile; the verges lie along the outside only.
  for (let i = 0; i < points.count; i++) {
    const [x, z] = [points.getX(i) / 4, points.getZ(i) / 4];
    if (z === 0.5 && x >= 0.5 && x <= 2.5) assert.ok(verge.getX(i) > 0.49);
    if (z === 0 || z === 1 || x === 0 || x === 3) assert.ok(verge.getX(i) < 1e-6);
  }
  for (let i = 0; i < points.count; i++) {
    const above = points.getY(i) - terrain.heightAt(points.getX(i), points.getZ(i));
    assert.ok(above > 0 && above < 0.2);
  }
  assert.deepEqual(terrain.heights, before);
});
