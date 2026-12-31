import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameState } from "../src/logic/game.ts";
import { advanceCrime, beatStops, patrolBeat, patrolRadius, recentlyPatrolled } from "../src/logic/crime.ts";
import { policingRadius } from "../src/logic/neighborhood.ts";
import { currentMonthIndex } from "../src/logic/edicts.ts";
import { countEducation } from "../src/logic/employment.ts";
import { Residents } from "../src/scene/residents.ts";

/** A town with a staffed police station and homes around it. */
function town() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", population: 30, money: 100000 });
  for (let spot = 0; game.shelterShortfall() > 0 && spot < 60; spot++) game.addShack(-40 + (spot % 8) * 12, 60 + Math.floor(spot / 8) * 12);
  assert.ok(game.place("police-station", 0, 120));
  // Policemen need a high-school education.
  const save = game.createSave();
  for (const id of save.state.citizenIds) if (save.state.citizenWorkplaces[id] === null) save.state.citizenProfiles[id].education = "high-school";
  save.state.educated = countEducation(save.state.citizenProfiles, save.state.citizenIds);
  const loaded = new GameState();
  loaded.restoreSave(save);
  const station = loaded.getSnapshot().placed.findIndex((building) => building.type === "police-station");
  const id = loaded.getSnapshot().placed[station].id;
  loaded.setBuildingWage(id, 40);
  return { game: loaded, station, id };
}

function sceneFor(game) {
  const models = game.getSnapshot().placed.map((building) => {
    const size = building.type === "shack" ? 3 : 10;
    const model = new THREE.Mesh(new THREE.BoxGeometry(size, 3, size));
    model.position.set(building.x, 2, building.z);
    return model;
  });
  const scene = new THREE.Scene();
  const residents = new Residents(scene, () => 2, [], (index) => models[index]);
  residents.sync(game.getSnapshot());
  game.subscribe(() => residents.sync(game.getSnapshot()));
  return { scene, residents };
}

const staffOf = (state, id) => state.citizenIds.filter((citizen) => state.citizenWorkplaces[citizen] === id);

test("a beat covers nearby homes, prefers unpatrolled streets and halves robberies there", () => {
  const { game, station } = town();
  const state = game.getSnapshot();
  const month = currentMonthIndex(state);
  const beat = patrolBeat(state, station, 1, month);
  assert.equal(beat.length, beatStops);
  for (const index of beat) assert.ok(Math.hypot(state.placed[index].x - state.placed[station].x, state.placed[index].z - state.placed[station].z) <= policingRadius);
  const stop = state.placed[beat[0]];
  game.recordPatrol(stop.id);
  const after = game.getSnapshot();
  assert.ok(recentlyPatrolled(after, stop.id, month) && !recentlyPatrolled(after, stop.id, month + 2), "the effect fades");
  for (const building of after.placed) if (after.patrolled[building.id]) assert.ok(Math.hypot(building.x - stop.x, building.z - stop.z) <= patrolRadius);
  assert.equal("patrolled" in game.createSave().state, false);

  const rough = { ...after, citizenProfiles: Object.fromEntries(after.citizenIds.map((id) => [id, { ...after.citizenProfiles[id], wealth: 50 }])),
    placed: [...after.placed, ...[0, 1, 2, 3].map((i) => ({ id: 900 + i, type: "casino", x: i * 12, z: 80 }))] };
  rough.buildingOperation = rough.placed.map((b) => b.type === "police-station" ? 0 : 1);
  const robberies = (patrolled) => { let total = 0; for (let m = 0; m < 60; m++) total += advanceCrime({ ...rough, patrolled: patrolled ? Object.fromEntries(rough.placed.map((b) => [b.id, month + m])) : {} }, month + m).incidents.length; return total; };
  const [without, withPatrols] = [robberies(false), robberies(true)];
  assert.ok(without > 0 && withPatrols < without * 0.75, `${without} robberies without patrols, ${withPatrols} with`);
});

test("policemen come off a spell at the station, walk past homes and then go home", () => {
  const { game, station, id } = town();
  const officers = staffOf(game.getSnapshot(), id);
  assert.ok(officers.length > 0, "the station has policemen");
  const { residents } = sceneFor(game);
  const visited = [];
  residents.onPatrol = (buildingId) => visited.push(buildingId);
  const officer = residents.people.find((person) => person.model.userData.citizenId === officers[0]);
  residents.holdInside(officers[0], station, 0.1);
  officer.step = 2;
  let walked = false;
  for (let i = 0; i < 6000 && !(walked && officer.inside === officer.plan.home); i++) {
    residents.update(0.05, game.getSnapshot());
    if (officer.beat.length && officer.model.visible) walked = true;
  }
  assert.ok(walked, "the officer is out on the beat");
  assert.ok(visited.length >= beatStops, "every stop is reported");
  assert.equal(officer.inside, officer.plan.home, "and ends the day at home");
});

test("an arrest is carried out by one of the station's own policemen, who then returns to the station", () => {
  const { game, station, id } = town();
  assert.ok(game.place("prison", 100, 120));
  const officers = staffOf(game.getSnapshot(), id);
  const { scene, residents } = sceneFor(game);
  const target = game.getSnapshot().citizenIds.find((citizen) => !officers.includes(citizen));
  const base = game.getSnapshot();
  const order = { id: 1, citizenId: target, action: "eliminate", source: station, destination: null, cost: 0, status: "queued" };
  // Drive the walking code directly with an order from this station (its source type is checked by the logic tests).
  const guards = { ...base, placed: base.placed.map((b, i) => i === station ? { ...b, type: "guard-station" } : b), citizenOrders: [order] };
  residents.updateOrders(0.05, guards);
  const figure = scene.children.find((model) => model.userData.citizenOrderId === 1);
  assert.ok(figure, "an officer sets out");
  const { staff } = residents.officers.get(1);
  assert.ok(officers.includes(staff), "a real employee of the station");
  const person = residents.people.find((entry) => entry.model.userData.citizenId === staff);
  for (let i = 0; i < 100; i++) residents.update(0.05, guards);
  assert.equal(person.model.visible, false, "they are not also strolling about town");
  assert.ok(residents.positionOf(staff).distanceTo(figure.position) < 0.01, "the inspector finds them on the job");
  residents.officers.clear();
  for (let i = 0; i < 60 && !person.model.visible; i++) residents.update(0.05, base);
  assert.ok(person.model.visible, "off the job, they come out of the station");
});

test("marchers called out mid-month walk to the palace with placards, then put them away", () => {
  const { game } = town();
  const { residents } = sceneFor(game);
  const state = game.getSnapshot();
  const id = state.citizenIds[0];
  const palace = state.placed.findIndex((building) => building.type === "palace");
  const marching = { ...state, marchers: [id] };
  residents.sync(marching);
  const person = residents.people.find((entry) => entry.model.userData.citizenId === id);
  assert.equal(person.plan.march, palace, "the scene hears about the march at once");
  for (const other of residents.people) if (other !== person) other.wait = 1e6;
  person.step = 1;
  for (let i = 0; i < 6000 && !person.protesting; i++) residents.update(0.05, marching);
  assert.ok(person.protesting && person.placard.visible && person.model.visible, "demonstrating outside the palace");
  const box = new THREE.Box3();
  const heights = [];
  for (let i = 0; i < 20; i++) {
    residents.update(0.05, marching);
    person.model.updateMatrixWorld(true);
    heights.push(box.setFromObject(person.placard).max.y - person.model.position.y);
  }
  assert.ok(Math.min(...heights) > 2.2, `the board is held above the head (${Math.min(...heights).toFixed(2)})`);
  residents.sync({ ...state, marchers: [] });
  for (let i = 0; i < 600; i++) residents.update(0.05, { ...state, marchers: [] });
  assert.equal(person.placard.visible, false);
});

test("a staffed clinic is seldom left empty, and its staff gain experience", () => {
  const { game } = town();
  assert.ok(game.place("clinic", 60, 130));
  const save = game.createSave();
  const post = save.state.placed.findIndex((building) => building.type === "clinic");
  const clinic = save.state.placed[post].id;
  const loaded = new GameState();
  loaded.restoreSave(save);
  loaded.setBuildingWage(clinic, 60);
  const { residents } = sceneFor(loaded);
  assert.ok(staffOf(loaded.getSnapshot(), clinic).length > 1, "the clinic has staff");
  let covered = 0;
  let shifts = 0;
  for (let i = 0; i < 9000; i++) {
    for (const event of residents.update(0.05, loaded.getSnapshot())) if (event.type === "work" && event.buildingIndex === post) shifts++;
    if (i >= 4000 && residents.people.some((person) => person.inside === post && person.insideRole === "staff")) covered++;
  }
  assert.ok(covered / 5000 > 0.9, `someone is in ${Math.round(covered / 50)}% of the time`);
  assert.ok(shifts > 5, `${shifts} shifts completed`);
});
