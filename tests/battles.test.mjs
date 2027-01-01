import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { countEducation } from "../src/logic/employment.ts";
import { currentMonthIndex } from "../src/logic/edicts.ts";
import { advanceShare, battleMonths, battleProgress, coupAttempt, fightShare, garrison, landing, marineForce, maxSoldiersLost, rebelAttack } from "../src/logic/battles.ts";
import { Residents } from "../src/scene/residents.ts";
import { Battles } from "../src/scene/battles.ts";

/** A quiet town with a staffed guard station. */
function town(stations = 1) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", population: 30, money: 100000 });
  for (let spot = 0; game.shelterShortfall() > 0 && spot < 60; spot++) game.addShack(-40 + (spot % 8) * 12, 60 + Math.floor(spot / 8) * 12);
  assert.ok(game.place("armory", 0, -60));
  for (let index = 0; index < stations; index++) assert.ok(game.place("guard-station", 40 + index * 30, -60));
  const save = game.createSave();
  for (const id of save.state.citizenIds) if (save.state.citizenWorkplaces[id] === null) save.state.citizenProfiles[id].education = "high-school";
  save.state.educated = countEducation(save.state.citizenProfiles, save.state.citizenIds);
  const loaded = new GameState();
  loaded.restoreSave(save);
  for (const building of loaded.getSnapshot().placed) if (building.type === "guard-station" || building.type === "armory") loaded.setBuildingWage(building.id, 40);
  loaded.setSimulationModifiers({ approvalModifier: 60, populationGrowthMultiplier: 0 });
  return loaded;
}

function withRebels(game, count) {
  const state = game.getSnapshot();
  const profile = state.citizenProfiles[state.citizenIds[0]];
  // They remember a golden age, so none drift home meanwhile.
  const rebelBand = Array.from({ length: count }, (_, index) => ({ citizenId: 5000 + index, joinedAt: 0, profile, approvalAtJoin: 100 }));
  game.update({ rebelBand, rebels: count });
}

function begin(game, battle) {
  game.update({ battle });
  return battle;
}

const finish = (game) => { for (let month = 0; month < battleMonths && !game.getSnapshot().gameOver; month++) game.advanceMonth(); };

test("rebels who outnumber the army raid a business and carry off money months later", () => {
  const game = town();
  assert.ok(garrison(game.getSnapshot()).length > 0, "soldiers are on hand");
  withRebels(game, 9);
  const state = game.getSnapshot();
  assert.ok(state.military < 9);
  const battle = rebelAttack(state, currentMonthIndex(state));
  assert.equal(battle.kind, "raid");
  assert.ok(battle.attackersWin);
  assert.notEqual(state.placed.find((building) => building.id === battle.buildingId).type, "palace");
  assert.ok(battle.fallen.filter((id) => battle.defenders.includes(id)).length <= maxSoldiersLost);
  begin(game, battle);
  const raids = () => { const { ledger, ledgerHistory } = game.getSnapshot(); return JSON.stringify([ledger, ledgerHistory]); };
  const before = raids();
  for (let month = 0; month < battleMonths - 1; month++) game.advanceMonth();
  assert.ok(game.getSnapshot().battle, "still fighting");
  assert.ok(battle.fallen.every((id) => id >= 5000 || game.getSnapshot().citizenIds.includes(id)), "nobody is gone before the end");
  game.advanceMonth();
  const after = game.getSnapshot();
  assert.equal(after.battle, null);
  assert.equal(after.gameOver, null);
  assert.notEqual(raids(), before);
  for (const id of battle.fallen) assert.ok(!after.citizenIds.includes(id) && !after.rebelBand.some((rebel) => rebel.citizenId === id), "the fallen stay dead");
  assert.ok(after.nextRaidAt > currentMonthIndex(after), "a lull follows");
  assert.equal(after.population, after.citizenIds.length);
});

test("a battle survives saving, and an amnesty in the middle ends it without loss", () => {
  const game = town();
  withRebels(game, 9);
  const state = game.getSnapshot();
  begin(game, rebelAttack(state, currentMonthIndex(state)));
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)).state.battle, save.state.battle);
  game.update({ rebelBand: [], rebels: 0 });
  finish(game);
  assert.equal(game.getSnapshot().battle, null);
  assert.match(JSON.stringify(game.getSnapshot().noticeLog), /driven off/);
});

test("an overwhelming band storms the palace and ends the reign only when the battle is over", () => {
  const game = town();
  withRebels(game, 40);
  const state = game.getSnapshot();
  const battle = begin(game, rebelAttack(state, currentMonthIndex(state)));
  assert.equal(battle.kind, "overthrow");
  game.advanceMonth();
  assert.equal(game.getSnapshot().gameOver, null);
  finish(game);
  assert.match(game.getSnapshot().gameOver, /overthrown by the rebels/);
  assert.equal(game.getSnapshot().paused, true);
});

test("loyal troops can put down a coup; the surviving mutineers join the rebels", () => {
  const game = town(3);
  const state = game.getSnapshot();
  const attempt = coupAttempt(state, currentMonthIndex(state));
  assert.ok(attempt.attackers.length >= 1);
  const army = garrison(state);
  const plot = begin(game, { ...attempt, attackers: army.slice(0, 2), defenders: army.slice(2), fallen: [army[0]], attackersWin: false });
  game.update({ unrest: { ...state.unrest, coup: 100 } });
  finish(game);
  const after = game.getSnapshot();
  assert.equal(after.gameOver, null);
  assert.ok(!after.citizenIds.includes(plot.attackers[0]) && !after.citizenIds.includes(plot.attackers[1]));
  assert.ok(after.rebelBand.some((rebel) => rebel.citizenId === plot.attackers[1]));
  const lost = town();
  const now = lost.getSnapshot();
  begin(lost, { ...coupAttempt(now, currentMonthIndex(now)), attackersWin: true });
  finish(lost);
  assert.match(lost.getSnapshot().gameOver, /staged a coup/);
});

test("marines overrun a small army but can be thrown back by a large one", () => {
  const game = town();
  const state = game.getSnapshot();
  const month = currentMonthIndex(state);
  assert.equal(landing(state, month, "us").attackersWin, true);
  const strong = begin(game, landing({ ...state, military: marineForce + 1 }, month, "us"));
  assert.equal(strong.attackersWin, false);
  game.update({ gunboats: { us: month - 6, ussr: null }, superpowers: { us: 0, ussr: 50 } });
  finish(game);
  assert.equal(game.getSnapshot().gameOver, null);
  assert.match(JSON.stringify(game.getSnapshot().noticeLog), /thrown back into the sea/);
});

test("a battle plays out on open ground: both sides arrive, some fall, and the raiders run", () => {
  const game = town();
  withRebels(game, 9);
  const state = game.getSnapshot();
  const month = currentMonthIndex(state);
  const battle = begin(game, rebelAttack(state, month));
  const models = state.placed.map((building) => {
    const size = building.type === "shack" ? 3 : 10;
    const model = new THREE.Mesh(new THREE.BoxGeometry(size, 3, size));
    model.position.set(building.x, 2, building.z);
    return model;
  });
  const scene = new THREE.Scene();
  const residents = new Residents(scene, () => 2, [], (index) => models[index]);
  residents.sync(state);
  const held = new Set();
  const battles = new Battles(scene, {
    ground: () => 2, routes: (...args) => residents.battleRoutes(...args), figure: (...args) => residents.createHauler(...args),
    dispatch: (id) => held.add(id), hideout: () => ({ x: battle.x + 150, z: battle.z + 90 }), beach: () => null,
  });
  const at = (progress) => {
    const months = progress * battleMonths;
    const now = month + Math.floor(months);
    battles.update({ ...game.getSnapshot(), year: Math.floor(now / 12), month: now % 12 + 1 }, months % 1);
    return battles.positions();
  };
  const distance = (spot) => Math.hypot(spot.x - battle.x, spot.z - battle.z);
  const start = at(0.05);
  assert.equal(start.filter((spot) => spot.attacker).length, battle.attackers.length);
  assert.equal(start.filter((spot) => !spot.attacker).length, battle.defenders.length);
  assert.deepEqual([...held].sort(), [...battle.defenders].sort(), "soldiers leave the street crowd");
  const fight = at(advanceShare + 0.01);
  const attackers = fight.filter((spot) => spot.attacker);
  assert.ok(attackers.every((spot) => distance(spot) < 45), "they close in");
  assert.equal(new Set(fight.map((spot) => `${spot.x},${spot.z}`)).size, fight.length, "no two stand on the same spot");
  assert.equal(fight.filter((spot) => spot.down).length, 0);
  let last = at(0.02);
  for (let step = 3; step <= 100; step++) {
    const next = at(step / 100);
    next.forEach((spot, index) => assert.ok(Math.hypot(spot.x - last[index].x, spot.z - last[index].z) < 4, "nobody jumps"));
    for (const spot of next) for (const building of state.placed) {
      assert.ok(Math.abs(spot.x - building.x) > (building.type === "shack" ? 1.5 : 5) || Math.abs(spot.z - building.z) > (building.type === "shack" ? 1.5 : 5), "nobody walks through a building");
    }
    last = next;
  }
  const end = at(1);
  assert.deepEqual(end.filter((spot) => spot.down).map((spot) => spot.id).sort(), [...battle.fallen].sort());
  assert.ok(advanceShare + fightShare < 1);
  const runner = end.find((spot) => spot.attacker && !spot.down);
  const stood = fight.find((spot) => spot.id === runner.id);
  assert.ok(Math.hypot(runner.x - stood.x, runner.z - stood.z) > 10, "the raiders make off");
  battles.update({ ...state, battle: null }, 0);
  assert.equal(battles.positions().length, 0);
  assert.equal(battleProgress(battle, month + battleMonths + 3, 0), 1);
});
