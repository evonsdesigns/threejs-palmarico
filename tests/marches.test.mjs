import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState, planCitizenAssignments } from "../src/logic/game.ts";
import { chooseMarchers, maxDemonstrators, protestWarning } from "../src/logic/unrest.ts";

test("when workers talk of a strike the most disgruntled march on the palace instead of working", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "farm", x: 30, z: 60 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", population: 30, money: 100000 });
  game.setSimulationModifiers({ approvalModifier: -60 });
  const state = game.getSnapshot();
  const month = state.year * 12 + state.month - 1;
  assert.deepEqual(chooseMarchers(state, month), [], "no march while protest is quiet");
  const restless = { ...state, unrest: { ...state.unrest, protest: protestWarning } };
  const marchers = chooseMarchers(restless, month);
  assert.ok(marchers.length > 0 && marchers.length <= maxDemonstrators, "a crowd gathers, not the whole island");
  const striking = { ...restless, unrest: { ...restless.unrest, strikeUntil: month + 2 }, marchers };
  const palace = state.placed.findIndex((building) => building.type === "palace");
  const plans = planCitizenAssignments(striking);
  for (const id of marchers) assert.equal(plans[state.citizenIds.indexOf(id)].march, palace, "marchers head for the palace");
});

test("the staff of clinics, churches and pubs stay at their posts", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "farm", x: 30, z: 60 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", population: 30, money: 100000 });
  game.setSimulationModifiers({ approvalModifier: -60 });
  const state = { ...game.getSnapshot() };
  const month = state.year * 12 + state.month - 1;
  state.unrest = { ...state.unrest, strikeUntil: month + 2 };
  const [medic] = chooseMarchers(state, month);
  const clinic = { ...state.placed[1], id: 9001, type: "clinic" };
  const staffed = { ...state, placed: [...state.placed, clinic], citizenWorkplaces: { ...state.citizenWorkplaces, [medic]: clinic.id } };
  assert.ok(!chooseMarchers(staffed, month).includes(medic));
});
