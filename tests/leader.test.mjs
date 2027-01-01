import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { defaultIslandModifiers } from "../src/logic/island.ts";
import { applyLeader, flawFunding, leaderRelations, leaderFactionTotals, leaderParams, leaderProblem, parseLeader } from "../src/logic/leader.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { crops: "instant", construction: "instant", life: "adults", money: 5000 });
  return game;
}

test("dossier effects add offsets and multiply rates", () => {
  const leader = { background: "organizer", rise: "usChoice", traits: ["negotiator", "diplomat"], flaws: ["liar"] };
  const modifiers = applyLeader(defaultIslandModifiers, leader);
  assert.deepEqual(modifiers.superpowerAdjustments, { us: 0, ussr: 0 }, "relations are not a monthly drift");
  assert.deepEqual(leaderRelations(leader), { us: -10 + 20 + 10 - 5, ussr: 10 - 15 + 10 - 5 });
  assert.equal(modifiers.factionAdjustments.communists, 10);
  assert.equal(modifiers.factionAdjustments.intellectuals, -10);
  assert.ok(Math.abs(modifiers.exportPriceMultiplier - 1.1) < 1e-9);
  assert.deepEqual(defaultIslandModifiers.superpowerAdjustments, { us: 0, ussr: 0 }, "defaults are not mutated");
  assert.deepEqual(leaderFactionTotals({ background: "planter", rise: "uprising", traits: [], flaws: [] }), { capitalists: -10, communists: 5, nationalists: 10 });
});

test("invalid dossiers are refused", () => {
  assert.match(leaderProblem({ background: "pirate", rise: "coup", traits: [], flaws: [] }), /background/);
  assert.match(leaderProblem({ background: "planter", rise: "coup", traits: ["frugal", "frugal"], flaws: [] }), /traits/);
  assert.match(leaderProblem({ background: "planter", rise: "coup", traits: [], flaws: ["gambler", "liar", "paranoid"] }), /flaws/);
  assert.equal(leaderProblem({ background: "planter", rise: "coup", traits: ["frugal"], flaws: ["gambler"] }), null);
});

test("the dossier travels in the URL", () => {
  const params = new URLSearchParams();
  leaderParams({ background: "hotelier", rise: "heir", traits: ["charismatic"], flaws: ["gambler", "drinker"] }, params);
  assert.deepEqual(parseLeader(params), { background: "hotelier", rise: "heir", traits: ["charismatic"], flaws: ["gambler", "drinker"] });
  assert.equal(parseLeader(new URLSearchParams("background=nobody")), null);
  assert.deepEqual(parseLeader(new URLSearchParams("background=colonel&traits=frugal,bogus,frugal")).traits, ["frugal"]);
});

test("a planter's farms out-produce a professor's, and flaws fund the treasury", () => {
  const planter = island();
  const professor = island();
  const before = planter.getSnapshot().money;
  assert.equal(planter.setLeader({ background: "planter", rise: "landslide", traits: [], flaws: ["gambler", "liar"] }), null);
  professor.setLeader({ background: "professor", rise: "landslide", traits: [], flaws: [] });
  const farm = planter.getSnapshot().placed.findIndex((building) => building.type === "farm");
  assert.ok(planter.getSnapshot().buildingProductivity[farm] > professor.getSnapshot().buildingProductivity[farm]);
  assert.equal(planter.getSnapshot().money, before + 2 * flawFunding);
  assert.match(planter.setLeader({ background: "colonel", rise: "coup", traits: [], flaws: [] }), /already/);
});

test("dossier relations shift once and do not drift into an invasion", () => {
  const game = island();
  const start = game.getSnapshot().superpowers.us;
  game.setLeader({ background: "organizer", rise: "sovietChoice", traits: [], flaws: ["xenophobe"] });
  assert.equal(game.getSnapshot().superpowers.us, start - 10 - 15 - 10);
  for (let month = 0; month < 6; month++) game.advanceMonth();
  assert.ok(game.getSnapshot().superpowers.us > 10, "no monthly −35 slide");
  assert.equal(game.getSnapshot().gameOver, null);
});

test("the dossier and its modifiers survive saves", () => {
  const game = island();
  game.setLeader({ background: "engineer", rise: "sovietChoice", traits: ["lawman"], flaws: ["xenophobe"] });
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  const state = loaded.getSnapshot();
  assert.deepEqual(state.leader, { background: "engineer", rise: "sovietChoice", traits: ["lawman"], flaws: ["xenophobe"] });
  assert.equal(state.modifiers.outputMultipliers.mine, 1.2);
  assert.deepEqual(state.modifiers.superpowerAdjustments, { us: 0, ussr: 0 });
  assert.deepEqual(state.superpowers, { us: 50 - 15 - 10, ussr: 50 + 20 - 10 });
  assert.ok(Math.abs(state.modifiers.crimeMultiplier - 0.8) < 1e-9);
});

test("the dossier says what each choice and the whole of them come to", async () => {
  const { backgrounds, effectRows, flaws, leaderOptions, rises, traits } = await import("../src/logic/leader.ts");
  for (const option of [backgrounds, rises, traits, flaws].flatMap((list) => Object.values(list))) {
    const rows = effectRows([option]);
    assert.ok(rows.length, `${option.label} has effects to show`);
    assert.ok(rows.every((row) => row.label && !row.label.includes("-") || /Duty-Free/.test(row.label)), `${option.label}: ${rows.map((row) => row.label)}`);
  }
  const rows = effectRows(leaderOptions({ background: "moscow", rise: "workersRevolt", traits: ["charismatic"], flaws: [] }));
  const value = (label) => rows.find((row) => row.label === label)?.value;
  assert.equal(value("Communist Faction"), "+20%");
  assert.equal(value("Relations With USSR"), "+30%");
  assert.equal(value("Education"), "+10%");
  assert.equal(value("Democracy Expectations"), "Low");
});
