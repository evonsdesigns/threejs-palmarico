import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameState } from "../src/logic/game.ts";
import { constructionCrews, laborerPointsPerMonth, onSitePace } from "../src/logic/construction.ts";
import { buildingStatus } from "../src/logic/building-status.ts";
import { monthSeconds } from "../src/logic/calendar.ts";
import { Residents } from "../src/scene/residents.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "sites", life: "adults", money: 100000 });
  // Shelter as the scene would build it, so nobody leaves the island homeless mid-test.
  for (let spot = 0; game.shelterShortfall() > 0 && spot < 40; spot++) game.addShack(-150 + (spot % 6) * 12, 90 + Math.floor(spot / 6) * 12);
  assert.ok(game.place("market", 0, 60));
  const index = game.getSnapshot().placed.length - 1;
  return { game, index, id: game.getSnapshot().placed[index].id };
}

const progress = (game, id) => game.getSnapshot().constructionSites.find((site) => site.buildingId === id).progress;

test("without an office the palace drafts idle adults who must walk to the site", () => {
  const { game, id } = island();
  const crews = constructionCrews(game.getSnapshot());
  assert.equal(crews.palaceCrewSite, id);
  const drafted = [...crews.assignments].filter(([, site]) => site === id).map(([citizen]) => citizen);
  assert.equal(drafted.length, 2, "two real citizens are sent out");
  for (const citizen of drafted) assert.equal(game.getSnapshot().citizenWorkplaces[citizen], null, "only the jobless are drafted");
});

test("a site only advances while its laborers are physically on it", () => {
  const { game, index, id } = island();
  const drafted = [...constructionCrews(game.getSnapshot()).assignments.keys()];
  game.setLaborersOnSite([]);
  let crews = constructionCrews(game.getSnapshot());
  assert.equal(crews.laborers.get(id), 2, "the crew is still assigned");
  assert.equal(crews.rates.get(id) ?? 0, 0, "but builds nothing from afar");
  assert.match(buildingStatus(game.getSnapshot(), index).issues[0].detail, /none is on site/);
  const before = progress(game, id);
  game.advanceTime(monthSeconds);
  assert.equal(progress(game, id), before, "a month passes with nobody on site and nothing is built");

  game.setLaborersOnSite([drafted[0]]);
  crews = constructionCrews(game.getSnapshot());
  assert.equal(crews.onSite.get(id), 1);
  assert.equal(crews.baseRates.get(id), laborerPointsPerMonth * onSitePace, "time on site makes up for time on the road");
  assert.match(buildingStatus(game.getSnapshot(), index).issues[0].detail, /1 of 2 laborers are on site/);
  game.advanceTime(5);
  assert.ok(progress(game, id) > before, "work resumes once someone is there");
});

test("presence is never saved; a restored island waits for the scene to report again", () => {
  const { game } = island();
  game.setLaborersOnSite([1]);
  const save = game.createSave();
  assert.equal("laborersOnSite" in save.state, false);
  const loaded = new GameState();
  loaded.restoreSave(save);
  assert.equal(loaded.getSnapshot().laborersOnSite, null);
});

test("laborers on site swing a hammer and are reported to the game; it is put away when they leave", () => {
  const { game, index } = island();
  const state = game.getSnapshot();
  const models = state.placed.map((building) => {
    const model = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 6));
    model.position.set(building.x, 2, building.z);
    return model;
  });
  const residents = new Residents(new THREE.Scene(), () => 2, [], (i) => models[i]);
  const reports = [];
  residents.onCrewOnSite = (ids) => reports.push(ids);
  residents.sync(state);
  const laborer = residents.people.find((person) => person.plan.site === index);
  assert.ok(laborer, "a drafted citizen is planned to the site");
  for (const person of residents.people) if (person !== laborer) person.wait = 10000;
  const site = state.placed[index];
  laborer.model.position.set(site.x - 9, 2, site.z);
  laborer.step = 1;
  laborer.wait = 0;
  laborer.path = null;
  for (let i = 0; i < 400 && laborer.working === null; i++) residents.update(0.05, game.getSnapshot());
  assert.deepEqual(reports[0], [], "the game hears at once that nobody is on site yet");
  assert.equal(laborer.working, index, "the laborer reaches the site and starts work");
  assert.equal(laborer.hammer.visible, true);
  assert.deepEqual(reports.at(-1), [laborer.model.userData.citizenId]);

  const angles = [];
  for (let i = 0; i < 40; i++) residents.update(0.05, game.getSnapshot());
  for (let i = 0; i < 30; i++) {
    residents.update(0.05, game.getSnapshot());
    angles.push(laborer.limbs[3].rotation.x);
  }
  assert.ok(Math.min(...angles) < -2.2 && Math.max(...angles) > -1.2, "the arm raises the hammer overhead and brings it down");
  const box = new THREE.Box3().setFromObject(models[index]);
  const { x, z } = laborer.model.position;
  const gap = Math.hypot(Math.max(box.min.x - x, 0, x - box.max.x), Math.max(box.min.z - z, 0, z - box.max.z));
  assert.ok(gap < 0.6, `the laborer works right against the site, ${gap.toFixed(2)} from its edge`);

  laborer.wait = 0.01;
  for (let i = 0; i < 3; i++) residents.update(0.05, game.getSnapshot());
  assert.equal(laborer.working, null);
  assert.equal(laborer.hammer.visible, false);
  assert.deepEqual(reports.at(-1), [], "the game hears that nobody is on site any more");
});

test("laborers go on from site to site; standing against one never makes the next unreachable", () => {
  const { game, index, id } = island();
  assert.ok(game.place("house", 16, 60), "a second site beside the first");
  const second = game.getSnapshot().placed.length - 1;
  const models = game.getSnapshot().placed.map((building) => {
    const model = new THREE.Mesh(new THREE.BoxGeometry(building.type === "shack" ? 3 : 10, 3, building.type === "shack" ? 3 : 10));
    model.position.set(building.x, 2, building.z);
    return model;
  });
  // The island, with an islet across the water to the east.
  const land = (x, z) => z > -80 && z < 180 && ((x > -220 && x < 120) || (x > 280 && x < 320 && z < 40)) ? 2 : null;
  const residents = new Residents(new THREE.Scene(), land, [], (i) => models[i]);
  const reports = [];
  residents.onUnreachable = (building) => { if (building !== null) reports.push(building); };
  residents.sync(game.getSnapshot());
  const laborer = residents.people.find((person) => person.plan.site === index);
  for (const person of residents.people) if (person !== laborer) person.wait = 1e6;
  // Hard up against the first site, where hammering leaves them, bound for the second.
  const box = new THREE.Box3().setFromObject(models[index]);
  laborer.model.position.set(box.min.x - 0.4, 2, models[index].position.z);
  laborer.inside = null;
  laborer.model.visible = true;
  laborer.plan.site = second;
  laborer.step = 1;
  laborer.wait = 0;
  laborer.path = null;
  for (let i = 0; i < 1200 && laborer.working === null; i++) residents.update(0.05, game.getSnapshot());
  assert.equal(laborer.working, second, "they walk over and start work");
  assert.deepEqual(reports, []);
  // Someone marooned across the water is brought home; the site is not to blame.
  laborer.working = null; laborer.wait = 0; laborer.step = 1; laborer.path = null; laborer.unreachable.clear();
  laborer.model.position.set(300, 2, 0);
  for (let i = 0; i < 3000 && laborer.working === null; i++) residents.update(0.05, game.getSnapshot());
  assert.deepEqual(reports, []);
  assert.equal(laborer.working, second);
  assert.ok(id);
});

test("crews get as much built per month, and walk as far, at every game speed", () => {
  const results = [1, 3, 5].map((speed) => {
    const { game, id } = island();
    const state = game.getSnapshot();
    const models = state.placed.map((building) => {
      const model = new THREE.Mesh(new THREE.BoxGeometry(6, 3, 6));
      model.position.set(building.x, 2, building.z);
      return model;
    });
    const residents = new Residents(new THREE.Scene(), () => 2, [], (i) => models[i]);
    residents.onCrewOnSite = (ids) => game.setLaborersOnSite(ids);
    residents.sync(state);
    game.setSpeed(speed);
    // Stop short of the month's end, when people come and go.
    const frames = Math.floor(monthSeconds * 0.98 * 60 / speed);
    const crew = residents.people.filter((person) => person.plan.site !== null);
    for (const person of crew) {
      person.model.position.set(-9, 2, 60);
      person.step = 1;
      person.wait = 0;
    }
    for (let frame = 0; frame < frames; frame++) residents.update(game.advanceTime(1 / 60), game.getSnapshot());
    return progress(game, id);
  });
  assert.ok(results[0] > 0, "the crew arrives and builds within the month");
  for (const built of results) assert.ok(Math.abs(built - results[0]) <= results[0] * 0.3, `about the same is built: ${results}`);
});
