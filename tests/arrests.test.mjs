import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { citizenStatus } from "../src/logic/citizens.ts";
import { countEducation } from "../src/logic/employment.ts";
import { breaksFree, outrageMonths, outrageRespect, suspectReaction } from "../src/logic/arrests.ts";
import { Residents } from "../src/scene/residents.ts";

function town(approvalModifier = 0) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", population: 30, money: 100000 });
  for (let spot = 0; game.shelterShortfall() > 0 && spot < 60; spot++) game.addShack(-40 + (spot % 8) * 12, 60 + Math.floor(spot / 8) * 12);
  assert.ok(game.place("police-station", 0, 130));
  assert.ok(game.place("prison", 60, 130));
  const save = game.createSave();
  for (const id of save.state.citizenIds) if (save.state.citizenWorkplaces[id] === null) save.state.citizenProfiles[id].education = "high-school";
  save.state.educated = countEducation(save.state.citizenProfiles, save.state.citizenIds);
  const loaded = new GameState();
  loaded.restoreSave(save);
  loaded.setSimulationModifiers({ approvalModifier, populationGrowthMultiplier: 0 });
  for (const type of ["police-station", "prison"]) loaded.setBuildingWage(loaded.getSnapshot().placed.find((b) => b.type === type).id, 40);
  return loaded;
}

const jobless = (state) => state.citizenIds.filter((id) => state.citizenWorkplaces[id] === null);

/** Orders an arrest and plays it out on the street with the suspect set to react a given way. */
function playArrest(game, reaction, { apart = 25, nobodyNear = false } = {}) {
  const models = game.getSnapshot().placed.map((building) => {
    const size = building.type === "shack" ? 3 : 10;
    const model = new THREE.Mesh(new THREE.BoxGeometry(size, 3, size));
    model.position.set(building.x, 2, building.z);
    return model;
  });
  const scene = new THREE.Scene();
  const residents = new Residents(scene, (x, z) => Math.abs(x) < 400 && Math.abs(z) < 400 ? 2 : null, [], (index) => models[index]);
  residents.sync(game.getSnapshot());
  game.subscribe(() => residents.sync(game.getSnapshot()));
  const state = game.getSnapshot();
  const target = jobless(state).find((id) => !state.prisoners.some((entry) => entry.citizenId === id));
  assert.equal(game.issueEdict("arrest", target), null);
  const order = game.getSnapshot().citizenOrders[0];
  residents.people.forEach((person, index) => {
    if (person.model.userData.citizenId !== target) { person.wait = 1e6; person.inside = null; person.model.visible = true; person.model.position.set(nobodyNear ? -300 : -30 + index * 3, 2, -120); }
  });
  const suspect = residents.people.find((person) => person.model.userData.citizenId === target);
  suspect.inside = null; suspect.model.visible = true; suspect.wait = 1e6;
  suspect.model.position.set(0, 2, 130 + 8 + apart);
  const statuses = new Set();
  let seconds = 0;
  const calledAway = game.getSnapshot().placed.findIndex((b) => b.type === "farm");
  let farthest = 0;
  let cast = false;
  while (game.getSnapshot().citizenOrders.length && seconds < 200) {
    const officer = residents.officers.get(order.id);
    if (officer && !cast) { officer.reaction = reaction; cast = true; }
    for (const event of residents.update(0.05, game.getSnapshot())) {
      if (event.type === "status") { statuses.add(event.status); game.setCitizenOrderStatus(event.orderId, event.status); }
      else if (event.type === "arrived") game.completeCitizenOrder(event.orderId, event.witnesses);
      else if (event.type === "escaped") game.escapeCitizenOrder(event.orderId);
    }
    // Being sent out with a handcart must not spirit a struggling or running suspect away.
    if (residents.suspects.has(target)) { residents.holdInside(target, calledAway, 5); assert.equal(suspect.inside, null, "still in the street"); }
    farthest = Math.max(farthest, suspect.model.position.distanceTo(new THREE.Vector3(0, 2, 130 + 8 + apart)));
    seconds += 0.05;
  }
  if (process.env.SHOW) console.log(reaction, [...statuses].join(','), seconds.toFixed(1), farthest.toFixed(0), game.getSnapshot().notice);
  return { residents, scene, target, order, statuses, seconds, farthest };
}

test("the loyal go quietly; the disaffected often run or fight", () => {
  const count = (game) => {
    const state = game.getSnapshot();
    const seen = { comply: 0, flee: 0, resist: 0 };
    for (const citizenId of jobless(state)) for (let id = 1; id <= 20; id++) seen[suspectReaction(state, { id, citizenId, action: "arrest", source: 0 })]++;
    return seen;
  };
  const calm = count(town(40));
  assert.equal(calm.flee + calm.resist, 0, "content citizens comply");
  const angry = count(town(-60));
  assert.ok(angry.flee > 0 && angry.resist > 0 && angry.comply > 0, JSON.stringify(angry));
});

test("a suspect runs, is chased down and is walked to the cells", () => {
  const game = town();
  const { residents, statuses, target, farthest } = playArrest(game, "flee");
  const state = game.getSnapshot();
  assert.ok(statuses.has("fleeing"));
  assert.ok(farthest > 15, `they made a run for it (${farthest.toFixed(0)} units)`);
  if (!state.prisoners.length) { assert.equal(state.citizenIds.includes(target), state.rebelBand.every((rebel) => rebel.citizenId !== target)); return; }
  assert.equal(state.prisoners[0].citizenId, target);
  const escort = residents.leavers.filter((leaver) => leaver.escort);
  assert.deepEqual(escort.map((leaver) => leaver.escort).sort(), ["officer", "prisoner"]);
  assert.equal(residents.leaving, 0, "an escort is not emigration");
  for (let i = 0; i < 4000 && residents.leavers.length; i++) residents.update(0.05, game.getSnapshot());
  assert.equal(residents.leavers.length, 0, "they reach the cells");
});

test("a suspect who fights holds the officer up, and either breaks loose or is taken", () => {
  const outcomes = new Set();
  for (let extra = 0; extra < 6; extra++) {
    const game = town();
    // Different order numbers roll differently.
    for (let i = 0; i < extra; i++) { const id = jobless(game.getSnapshot())[1]; assert.equal(game.issueEdict("arrest", id), null); game.cancelCitizenOrder(game.getSnapshot().citizenOrders[0].id); }
    const { statuses, order } = playArrest(game, "resist");
    assert.ok(statuses.has("resisting"));
    assert.equal(statuses.has("fleeing"), breaksFree(game.getSnapshot(), order), "only those who break loose run");
    outcomes.add(statuses.has("fleeing"));
  }
  assert.equal(outcomes.size, 2, "both outcomes happen");
});

test("getting away costs the treasury and sends the suspect to the rebels; spouses left behind are single and the game still saves", () => {
  const game = town();
  const state = game.getSnapshot();
  const target = state.citizenIds.find((id) => state.citizenProfiles[id].spouseId !== undefined);
  assert.ok(target, "a married founder");
  const spouse = state.citizenProfiles[target].spouseId;
  assert.equal(game.issueEdict("arrest", target), null);
  const money = game.getSnapshot().money;
  assert.equal(game.escapeCitizenOrder(game.getSnapshot().citizenOrders[0].id), null);
  const after = game.getSnapshot();
  assert.equal(after.citizenOrders.length, 0);
  assert.equal(after.money, money, "no refund");
  assert.ok(after.rebelBand.some((rebel) => rebel.citizenId === target) && !after.citizenIds.includes(target));
  assert.equal(after.citizenProfiles[spouse].spouseId, undefined);
  assert.doesNotThrow(() => parseGameSave(structuredClone(game.createSave())));
});

test("relatives and witnesses hold it against El Presidente for a year; older saves still load", () => {
  const game = town();
  const state = game.getSnapshot();
  const target = state.citizenIds.find((id) => state.citizenProfiles[id].spouseId !== undefined);
  const spouse = state.citizenProfiles[target].spouseId;
  const witness = state.citizenIds.find((id) => id !== target && id !== spouse);
  const effect = (id) => citizenStatus(game.getSnapshot(), id).temporaryEffects.filter((entry) => /ecurity/.test(entry.label));
  assert.equal(game.issueEdict("arrest", target), null);
  assert.equal(game.completeCitizenOrder(game.getSnapshot().citizenOrders[0].id, [witness, spouse]), null);
  assert.equal(effect(spouse)[0].respect, -outrageRespect.relative.detained);
  assert.equal(effect(witness)[0].respect, -outrageRespect.witness.detained);
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)).state.outrages, save.state.outrages);
  const old = structuredClone(save); delete old.state.outrages;
  assert.deepEqual(parseGameSave(old).state.outrages, []);
  for (let month = 0; month < outrageMonths; month++) game.advanceMonth();
  if (game.getSnapshot().citizenIds.includes(spouse)) assert.equal(effect(spouse).length, 0, "it fades after a year");
});
