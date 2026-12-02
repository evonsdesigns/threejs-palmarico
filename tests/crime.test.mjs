import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { citizenStatus } from "../src/logic/citizens.ts";
import { citizenThoughts } from "../src/logic/thoughts.ts";
import { advanceCrime, policeCoverage, robberyChance, robberyRespect } from "../src/logic/crime.ts";

test("police coverage is strongest next to a staffed station and fades with distance", () => {
  const placed = [{ type: "police-station", x: 0, z: 0 }];
  assert.equal(policeCoverage({ placed, buildingOperation: [1] }, 0, 0), 0.6);
  assert.ok(policeCoverage({ placed, buildingOperation: [1] }, 30, 0) < 0.6);
  assert.equal(policeCoverage({ placed, buildingOperation: [1] }, 200, 0), 0);
  assert.equal(policeCoverage({ placed, buildingOperation: [0] }, 0, 0), 0, "an empty station solves nothing");
  assert.equal(robberyChance(0), 0);
  assert.equal(robberyChance(1000), 0.25);
});

/** A crime-ridden island: shacks and casinos around everyone's homes, cash in every pocket. */
function rough(withPolice) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", money: 100000 });
  game.setSimulationModifiers({ approvalModifier: 0, populationGrowthMultiplier: 0 });
  const save = game.createSave();
  for (const profile of Object.values(save.state.citizenProfiles)) profile.wealth = 50;
  const loaded = new GameState();
  loaded.restoreSave(save);
  // Homes are taken as they go up (and kept), so residents now cashed up move straight in.
  for (const [x, z] of [[0, 60], [20, 60], [0, 80], [20, 80]]) loaded.place("tenement", x, z);
  loaded.place("casino", 40, 70);
  if (withPolice) loaded.place("police-station", -20, 70);
  return loaded;
}

test("robberies hit residents of rough neighborhoods; unsolved ones move cash to the thief", () => {
  const game = rough(false);
  let incidents = [];
  let state = game.getSnapshot();
  for (let month = 0; month < 24 && !incidents.length; month++) {
    incidents = advanceCrime(state, 24000 + month).incidents;
  }
  assert.ok(incidents.length > 0, "crime happens over two years");
  const result = advanceCrime(state, incidents[0].month);
  const unsolved = result.incidents.find((incident) => !incident.solved);
  if (unsolved) {
    assert.equal(result.citizenProfiles[unsolved.victimId].wealth, 50 - unsolved.amount);
    if (unsolved.thiefId !== null) assert.equal(result.citizenProfiles[unsolved.thiefId].wealth, state.citizenProfiles[unsolved.thiefId].wealth + unsolved.amount);
  }
  const total = (profiles) => Object.values(profiles).reduce((sum, profile) => sum + profile.wealth, 0);
  if (result.incidents.every((incident) => incident.thiefId !== null || incident.solved)) {
    assert.equal(total(result.citizenProfiles), total(state.citizenProfiles), "stolen cash changes hands, it is not created");
  }
});

test("unsolved robberies cost respect and show in thoughts; the log survives saves", () => {
  const game = rough(false);
  for (let month = 0; month < 36 && !game.getSnapshot().crimeLog.length; month++) game.advanceMonth();
  const state = game.getSnapshot();
  assert.ok(state.crimeLog.length > 0);
  const incident = state.crimeLog.at(-1);
  if (state.citizenIds.includes(incident.victimId) && incident.month >= state.year * 12 + state.month - 2) {
    const status = citizenStatus(state, incident.victimId);
    assert.equal(status.crimeAdjustment, incident.solved ? 0 : -robberyRespect);
    assert.ok(citizenThoughts(state, incident.victimId).some((thought) => /robbed|thief/.test(thought.text)));
  }
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)).state.crimeLog, save.state.crimeLog);
});
