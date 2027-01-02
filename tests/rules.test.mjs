import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState, buildingCost, electionGap, missingRequirement } from "../src/logic/game.ts";
import { applyDeals, dealFactor, tradableGoods } from "../src/logic/diplomacy.ts";
import { edictCost } from "../src/logic/edicts.ts";
import { riggedVotes } from "../src/logic/elections.ts";
import { exportPrice, commodityPrice } from "../src/logic/inventory.ts";
import { defaultIslandModifiers } from "../src/logic/island.ts";
import { backgroundIds, flawIds, leaderFunds, riseIds, traitIds } from "../src/logic/leader.ts";
import { defaultRules } from "../src/logic/rules.ts";
import { reignScore } from "../src/logic/score.ts";
import { setupDifficulty } from "../src/logic/setup.ts";

const town = [{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0, crop: "sugar" }, { type: "dock", x: 120, z: 0, rotation: 1 }];
function island(rules = {}, placed = town, options = {}) {
  const game = new GameState();
  game.initializeIsland(placed, { construction: "instant", money: 50000, ...options });
  game.setRules({ ...defaultRules, ...rules });
  return game;
}
const reload = (game) => {
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  return loaded.getSnapshot();
};
const plainly = (value) => JSON.parse(JSON.stringify(value));
const lead = (game, extra) => game.setLeader({ background: "planter", rise: "landslide", traits: [], flaws: [], ...extra });

test("every leader choice starts, runs and saves", () => {
  const leaders = [...backgroundIds.map((background) => ({ background })), ...riseIds.map((rise) => ({ rise })), ...traitIds.map((id) => ({ traits: [id] })), ...flawIds.map((id) => ({ flaws: [id] }))];
  for (const extra of leaders) {
    const game = island();
    const before = game.getSnapshot().money;
    assert.equal(lead(game, extra), null);
    const leader = game.getSnapshot().leader;
    assert.equal(game.getSnapshot().money, before + leader.flaws.length * 1500 + leaderFunds(leader), JSON.stringify(extra));
    game.advanceMonth();
    assert.deepEqual(plainly(reload(game).modifiers), plainly(game.getSnapshot().modifiers), JSON.stringify(extra));
  }
});

test("character limits what a leader can do", () => {
  const miser = island();
  lead(miser, { flaws: ["miser", "pompous"] });
  const farm = miser.getSnapshot().placed[1].id;
  assert.match(miser.setBuildingWage(farm, 13), /\$12/);
  assert.equal(miser.setBuildingWage(farm, 12), null);
  assert.equal(edictCost("praise-us", miser.getSnapshot()), 650);
  const dim = island();
  lead(dim, { flaws: ["dim"] });
  assert.match(missingRequirement("college", dim.getSnapshot()), /colleges/);
  const honest = island();
  lead(honest, { traits: ["incorruptible"] });
  assert.match(honest.transferToSwiss(10), /honest/);
  assert.match(lead(island({ goal: "fortune" }), { traits: ["incorruptible"] }), /Swiss/);
  const coup = island();
  const usual = buildingCost("armory", coup.getSnapshot());
  lead(coup, { rise: "coup" });
  assert.equal(buildingCost("armory", coup.getSnapshot()), usual * 0.75);
  const bought = island();
  lead(bought, { rise: "bought" });
  assert.equal(riggedVotes(bought.getSnapshot()), 25);
});

test("a diplomat brings a free ministry and its first clerk", () => {
  const game = island();
  const before = game.getSnapshot().population;
  lead(game, { traits: ["diplomat"] });
  const state = game.getSnapshot();
  assert.deepEqual(state.buildingGrants, ["diplomatic-ministry"]);
  assert.equal(state.population, before + 1);
  assert.equal(state.citizenProfiles[state.citizenIds.at(-1)].education, "high-school");
});

test("the way to power decides how often people expect to vote", () => {
  assert.deepEqual([electionGap(95), electionGap(), electionGap(10)], [36, 48, 60]);
  const eager = island(), patient = island(), usual = island().getSnapshot().nextElectionAt;
  lead(eager, { rise: "business" });
  lead(patient, { rise: "coup" });
  assert.equal(eager.getSnapshot().nextElectionAt, usual - 12);
  assert.equal(patient.getSnapshot().nextElectionAt, usual + 12);
});

test("trade deals lift one good's price or cut construction until they lapse", () => {
  assert.ok(dealFactor(100) === 1.65 && dealFactor(0) === 1.15);
  assert.deepEqual(tradableGoods(island().getSnapshot()), ["sugar"]);
  const deals = [{ power: "us", good: "sugar", factor: 1.4, until: 10 }, { power: "ussr", good: null, factor: 0.85, until: 10 }];
  const running = applyDeals(defaultIslandModifiers, deals, 9);
  assert.equal(exportPrice("sugar", running), commodityPrice("sugar") * 1.4);
  assert.equal(running.costMultiplier, 0.85);
  assert.equal(applyDeals(defaultIslandModifiers, deals, 10), defaultIslandModifiers);
});

test("closed shores take no immigrants; watched ballots cannot be rigged", () => {
  const closed = island({ circumstances: ["closedShores"] });
  for (let month = 0; month < 6; month++) closed.advanceMonth();
  assert.equal(closed.getSnapshot().lastMigration.arrivals, 0);
  assert.equal(closed.getSnapshot().immigrationCredit, 0);
  for (const [rules, refused] of [[{}, false], [{ circumstances: ["watchedBallots"] }, true]]) {
    const game = island(rules);
    game.setSimulationModifiers({ approvalModifier: 40 });
    for (let month = 0; month < 80 && game.getSnapshot().election?.phase !== "ballot" && !game.getSnapshot().gameOver; month++) {
      if (game.getSnapshot().election?.phase === "petition") game.respondElection("hold");
      game.advanceMonth();
    }
    assert.equal(game.getSnapshot().election?.phase, "ballot");
    assert.equal(game.respondElection("rig") !== null, refused);
  }
});

test("a reign with a goal is scored, harder setups for more, and judged once", () => {
  const plain = { vegetation: 3, water: 3, events: 2, difficulty: "normal", stability: "normal", terrain: "rolling", minerals: "normal", sandbox: false, circumstances: [] };
  assert.equal(setupDifficulty(plain), 100);
  assert.ok(setupDifficulty({ ...plain, circumstances: ["closedShores"], difficulty: "hard" }) > 150);
  assert.equal(reignScore(island().getSnapshot()), null);
  const swiss = island({ goal: "fortune", difficulty: 150 });
  const state = { ...swiss.getSnapshot(), slushFund: 10000 };
  assert.equal(reignScore(state).total, 300);
  for (let guard = 0; guard < 400 && swiss.getSnapshot().year < 1970 && !swiss.getSnapshot().gameOver; guard++) {
    const { election } = swiss.getSnapshot();
    if (election?.phase === "petition") swiss.respondElection("hold");
    else if (election?.phase === "ballot" && !election.conduct) swiss.respondElection("fair");
    swiss.advanceMonth();
  }
  if (!swiss.getSnapshot().gameOver) assert.equal(typeof swiss.getSnapshot().rules.finalScore, "number");
  const joy = reignScore({ ...state, rules: { ...state.rules, goal: "joy", difficulty: 100 } });
  assert.equal(joy.total, joy.happy * 4 + joy.content * 2 - joy.unhappy * 4);
  assert.deepEqual(plainly(reload(swiss).rules), swiss.getSnapshot().rules);
});

test("cheats work in any game", () => {
  const game = island();
  const before = game.getSnapshot();
  assert.equal(game.cheat("windfall"), null);
  assert.equal(game.getSnapshot().money, before.money + 20000);
  assert.equal(game.cheat("scholars"), null);
  assert.equal(game.getSnapshot().population, before.population + 3);
  assert.equal(game.cheat("siesta"), null);
  assert.match(game.cheat("farewell"), /Select/);
  game.inspectCitizen(before.citizenIds[0]);
  assert.equal(game.cheat("farewell"), null);
  assert.ok(!game.getSnapshot().citizenIds.includes(before.citizenIds[0]));
  assert.equal(game.cheat("exodus"), null);
  assert.ok(game.getSnapshot().population <= Math.ceil((before.population + 2) / 2));
  game.advanceMonth();
  reload(game);
});

test("the treasury stays in whole dollars", () => {
  const game = island();
  lead(game, { flaws: ["pompous"] });
  for (let month = 0; month < 18; month++) {
    game.advanceMonth();
    assert.ok(Number.isInteger(game.getSnapshot().money), `month ${month}: ${game.getSnapshot().money}`);
  }
});

test("the construction cheat finishes what is being built and takes down what is condemned", () => {
  const game = island({}, town, { construction: "sites" });
  assert.match(game.cheat("finish"), /Nothing/);
  assert.ok(game.place("tenement", 100, 60, 3));
  const id = game.getSnapshot().placed.at(-1).id;
  const farm = game.getSnapshot().placed.find((building) => building.type === "farm").id;
  assert.equal(game.demolishBuilding(farm), null);
  assert.equal(game.getSnapshot().constructionSites.length, 2);
  assert.equal(game.cheat("finish"), null);
  const { placed, constructionSites } = game.getSnapshot();
  assert.equal(constructionSites.length, 0);
  assert.ok(!placed.find((building) => building.id === id).underConstruction);
  assert.ok(!placed.some((building) => building.id === farm));
  reload(game);
});
