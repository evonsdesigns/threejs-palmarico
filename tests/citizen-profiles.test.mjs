import { test } from "node:test";
import assert from "node:assert/strict";
import { buildings, GameState } from "../src/logic/game.ts";
import { citizenAge } from "../src/logic/citizen-profiles.ts";
import { currentMonthIndex } from "../src/logic/edicts.ts";
import { citizenStatus } from "../src/logic/citizens.ts";

function island() {
  const game = new GameState();
  game.initializeShowcase(buildings.map((building, index) => ({ type: building.id, x: index * 40, z: 0 })));
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 5000 });
  return game;
}

test("citizen profiles retain names, dates and cash while newcomers get fresh identities and departed profiles are removed", () => {
  const game = new GameState();
  const initial = game.getSnapshot();
  const first = initial.citizenProfiles[1];
  const departed = initial.citizenIds.at(-1);
  game.advanceMonth();
  assert.equal(game.getSnapshot().citizenProfiles[1], first);
  assert.equal(game.getSnapshot().citizenProfiles[departed], undefined);
  assert.ok(initial.citizenProfiles[departed]);
  game.place("house", 0, 0);
  game.place("house", 20, 0);
  game.place("farm", 40, 0);
  game.place("market", 60, 0);
  game.place("market", 80, 0);
  game.advanceMonth();
  const newcomer = game.getSnapshot().citizenIds.at(-1);
  const profile = game.getSnapshot().citizenProfiles[newcomer];
  assert.ok(newcomer > departed);
  assert.equal(profile.birthplace, "Overseas");
  assert.equal(profile.arrivedAt, currentMonthIndex(game.getSnapshot()));
  assert.equal(profile.wealth, 0);
  assert.equal(game.getSnapshot().citizenProfiles[1], first);
});

test("bribes and tax cuts transfer cash exactly once, conserve treasury transfers, and survive expiry and loading", () => {
  const game = island();
  game.advanceMonth();
  assert.equal(game.issueEdict("special-building-permit"), null);
  const before = game.getSnapshot();
  assert.equal(game.issueEdict("bribe", 1), null);
  const bribed = game.getSnapshot();
  assert.equal(bribed.money, before.money - 1000);
  assert.equal(bribed.slushFund, before.slushFund);
  assert.equal(bribed.citizenProfiles[1].wealth, 1000);
  assert.equal(bribed.citizenProfiles[2].wealth, 0);
  assert.equal(before.citizenProfiles[1].wealth, 0);
  assert.match(game.issueEdict("bribe", 1), /already active/i);
  assert.equal(game.getSnapshot(), bribed);
  assert.equal(game.issueEdict("tax-cut"), null);
  const taxCut = game.getSnapshot();
  assert.equal(taxCut.money, bribed.money - taxCut.population * 100);
  assert.equal(taxCut.slushFund, bribed.slushFund);
  assert.equal(taxCut.citizenProfiles[1].wealth, 1100);
  assert.ok(taxCut.citizenIds.slice(1).every((id) => taxCut.citizenProfiles[id].wealth === 100));
  assert.match(game.issueEdict("tax-cut"), /cooldown|already active/i);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.equal(loaded.getSnapshot().citizenProfiles[1].wealth, 1100);
  const age = citizenAge(loaded.getSnapshot().citizenProfiles[1], currentMonthIndex(loaded.getSnapshot()));
  for (let month = 0; month < 36; month++) {
    loaded.advanceMonth();
    if (loaded.getSnapshot().election?.phase === "petition") loaded.respondElection("hold");
    if (loaded.getSnapshot().election?.phase === "ballot" && loaded.getSnapshot().election.conduct === null) loaded.respondElection("fair");
  }
  assert.equal(loaded.getSnapshot().citizenProfiles[1].wealth, 1100);
  assert.equal(citizenStatus(loaded.getSnapshot(), 1).bribeMonths, 0);
  assert.equal(citizenAge(loaded.getSnapshot().citizenProfiles[1], currentMonthIndex(loaded.getSnapshot())), age + 3);
});

test("detention and release keep a citizen's profile and wealth; elimination removes only its target's profile", () => {
  const game = island();
  game.advanceMonth();
  assert.equal(game.issueEdict("bribe", 1), null);
  const profile = game.getSnapshot().citizenProfiles[1];
  game.setSimulationModifiers({
    closedBuildingTypes: buildings.filter((building) => !["prison", "police-station", "guard-station", "armory", "palace", "house", "farm"].includes(building.id)).map((building) => building.id),
  });
  assert.equal(game.issueEdict("arrest", 1), null);
  assert.equal(game.completeCitizenOrder(game.getSnapshot().citizenOrders[0].id), null);
  assert.equal(game.getSnapshot().citizenProfiles[1], profile);
  const prison = game.getSnapshot().placed[game.getSnapshot().prisoners[0].buildingIndex];
  assert.equal(game.demolishBuilding(prison.id), null);
  assert.equal(game.getSnapshot().citizenProfiles[1], profile);
  assert.equal(game.getSnapshot().prisoners.length, 0);
  assert.equal(game.issueEdict("eliminate", 2), null);
  assert.equal(game.completeCitizenOrder(game.getSnapshot().citizenOrders[0].id), null);
  assert.equal(game.getSnapshot().citizenProfiles[2], undefined);
  assert.equal(game.getSnapshot().citizenProfiles[1], profile);
});
