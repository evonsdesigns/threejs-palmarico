import { performance } from "node:perf_hooks";
import * as THREE from "three";
import { GameState, planCitizen, planCitizens } from "../src/logic/game.ts";
import { createCitizenNeeds } from "../src/logic/citizen-needs.ts";
import { Residents } from "../src/scene/residents.ts";

function fixture(population, buildingCount) {
  const base = new GameState().getSnapshot();
  const types = ["house", "market", "house", "clinic", "house", "farm", "house", "church"];
  const placed = Array.from({ length: buildingCount }, (_, index) => ({
    type: types[index % types.length], x: (index % 16) * 32, z: 100 + Math.floor(index / 16) * 32,
  }));
  const citizenIds = Array.from({ length: population }, (_, index) => index + 1);
  const state = {
    ...base, population, placed, citizenIds,
    citizenNeeds: Object.fromEntries(citizenIds.map((id) => [id, { ...createCitizenNeeds(), levels: { food: 30, health: 30, religion: 30, entertainment: 30 } }])),
    buildingStaffing: placed.map(() => 1), buildingOperation: placed.map(() => 1), food: population,
  };
  const models = placed.map((building) => {
    const model = new THREE.Mesh(new THREE.BoxGeometry(8, 3, 8));
    model.position.set(building.x, 2, building.z);
    return model;
  });
  const residents = new Residents(new THREE.Scene(), (x, z) => Math.abs(x) < 2048 && Math.abs(z) < 2048 ? 2 : null, [], (index) => models[index]);
  residents.sync(state);
  residents.people.forEach((person, index) => {
    person.model.position.set((index % 40) * 3, 2, -100 - Math.floor(index / 40) * 3);
    person.model.visible = true;
    person.inside = null;
    person.wait = 0;
    person.step = 1;
    person.speed = 3;
    person.stride = 0;
    person.path = [{ x: 900, z: Math.floor(person.model.position.z / 2) }];
  });
  return { state, residents };
}

function sample(fn, iterations, runs = 5) {
  for (let i = 0; i < 10; i++) fn();
  const times = [];
  for (let run = 0; run < runs; run++) {
    const start = performance.now();
    for (let i = 0; i < iterations; i++) fn();
    times.push((performance.now() - start) / iterations);
  }
  times.sort((a, b) => a - b);
  return Number(times[Math.floor(times.length / 2)].toFixed(3));
}

const output = [];
for (const population of [100, 400, 800]) {
  const { state, residents } = fixture(population, 256);
  const planning = sample(() => planCitizens({ ...state }), 3);
  const individual = sample(() => planCitizen({ ...state }, population), 20);
  const walking = sample(() => residents.update(1 / 60, state), 40);
  const checks = sample(() => {
    for (let i = 0; i < 200; i++) residents.clear({ x: (i % 40) * 3, z: -100 }, { x: (i % 40) * 3 + 0.1, z: -100.05 });
  }, 10);
  const checksum = residents.people.reduce((sum, person) => sum + person.model.position.x + person.model.position.z, 0);
  output.push({ population, buildings: 256, planMs: planning, individualPlanMs: individual, walkingFrameMs: walking, collisionBatchMs: checks, checksum: Number(checksum.toFixed(5)) });
}
console.log(JSON.stringify(output, null, 2));
