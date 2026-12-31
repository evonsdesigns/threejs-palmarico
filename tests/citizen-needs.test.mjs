import { test } from "node:test";
import assert from "node:assert/strict";
import { buildings, GameState, planCitizen, planCitizens } from "../src/logic/game.ts";
import { citizenStatus } from "../src/logic/citizens.ts";
import { citizenServiceBlock, citizenServiceCapacity, chooseCitizenService, dietBonus, visitSatisfaction } from "../src/logic/citizen-needs.ts";
import { electionSupport } from "../src/logic/elections.ts";

function island() {
  const game = new GameState();
  game.initializeShowcase(buildings.map((building, index) => ({ type: building.id, x: index * 40, z: 0, ...(building.id === "colonial-fort" ? { development: "dungeon" } : {}) })));
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 5000 });
  return game;
}

function advance(game, months) {
  for (let month = 0; month < months; month++) game.advanceMonth();
}

const indexOf = (state, type) => state.placed.findIndex((building) => building.type === type);

test("demolition preserves service history and monthly usage without transferring rewards to a replacement", () => {
  const game = island();
  advance(game, 10);
  const state = game.getSnapshot();
  const id = state.citizenIds[0];
  const market = indexOf(state, "market");
  const marketId = state.placed[market].id;
  assert.equal(game.completeCitizenService(id, market, "food"), null);
  const served = game.getSnapshot();
  const visit = served.citizenNeeds[id].lastVisits.food;
  assert.equal(game.demolishBuilding(served.placed[indexOf(served, "house")].id), null);
  const shifted = game.getSnapshot();
  const newIndex = indexOf(shifted, "market");
  assert.equal(shifted.citizenServiceUsage[newIndex], 1);
  assert.equal(shifted.citizenNeeds[id].lastVisits.food.buildingIndex, newIndex);
  assert.equal(shifted.citizenNeeds[id].lastVisits.food.buildingId, marketId);
  assert.equal(game.demolishBuilding(marketId), null);
  const removed = game.getSnapshot();
  assert.deepEqual(removed.citizenNeeds[id].levels, served.citizenNeeds[id].levels);
  assert.deepEqual(removed.citizenNeeds[id].lastVisits.food, { ...visit, buildingIndex: null });
  assert.equal(game.place("market", 3000, 0), true);
  const replacement = game.getSnapshot().placed.length - 1;
  assert.equal(game.getSnapshot().citizenServiceUsage[replacement] ?? 0, 0);
  assert.match(game.completeCitizenService(id, replacement, "food"), /already been served/);
  assert.equal(served.citizenNeeds[id].lastVisits.food.buildingIndex, market);
});

test("service planning lookups refresh on closures, reopening and completed visits without changing older snapshots", () => {
  const game = island();
  advance(game, 10);
  const before = game.getSnapshot();
  const id = before.citizenIds[0];
  const market = indexOf(before, "market");
  const origin = before.placed[market];
  assert.equal(chooseCitizenService(before, id, origin), market);
  game.setSimulationModifiers({ closedBuildingTypes: ["market"] });
  assert.notEqual(chooseCitizenService(game.getSnapshot(), id, origin), market);
  assert.equal(chooseCitizenService(before, id, origin), market);
  game.setSimulationModifiers({ closedBuildingTypes: [] });
  assert.equal(chooseCitizenService(game.getSnapshot(), id, origin), market);
  assert.equal(game.completeCitizenService(id, market, "food"), null);
  assert.notEqual(chooseCitizenService(game.getSnapshot(), id, origin), market);
  assert.equal(chooseCitizenService(before, id, origin), market);
});

test("personal needs decay monthly, do not improve just because services exist, and respect pause and food consumption", () => {
  const game = island();
  const before = game.getSnapshot();
  const id = before.citizenIds[0];
  game.advanceMonth();
  assert.deepEqual(game.getSnapshot().citizenNeeds[id].levels, { food: 76, health: 79, religion: 78.5, entertainment: 78.5 });
  assert.deepEqual(before.citizenNeeds[id].levels, { food: 80, health: 80, religion: 80, entertainment: 80 });
  game.togglePause();
  const paused = game.getSnapshot();
  game.advanceMonth();
  assert.equal(game.getSnapshot(), paused);
  game.togglePause();
  game.setSimulationModifiers({ foodConsumptionMultiplier: 2 });
  game.advanceMonth();
  assert.equal(game.getSnapshot().citizenNeeds[id].levels.food, 68);
  advance(game, 20);
  assert.equal(game.getSnapshot().citizenNeeds[id].levels.food, 0);
});

test("completed visits improve only the served person's need without charging or crediting aggregate income again", () => {
  const game = island();
  advance(game, 10);
  const before = game.getSnapshot();
  const [id, other] = before.citizenIds;
  const market = indexOf(before, "market");
  game.togglePause();
  const paused = game.getSnapshot();
  assert.match(game.completeCitizenService(id, market, "food"), /resume/i);
  assert.equal(game.getSnapshot(), paused);
  game.togglePause();
  assert.equal(game.completeCitizenService(id, market, "food"), null);
  const after = game.getSnapshot();
  const food = 50 + (55 + dietBonus(before)) / 2;
  assert.equal(after.citizenNeeds[id].levels.food, food);
  assert.deepEqual(after.citizenNeeds[id].levels, { ...before.citizenNeeds[id].levels, food });
  assert.equal(after.citizenNeeds[other], before.citizenNeeds[other]);
  assert.equal(after.money, before.money);
  assert.equal(after.balance, before.balance);
  assert.ok(citizenStatus(after, id).respect > citizenStatus(before, id).respect);
  assert.match(game.completeCitizenService(id, market, "food"), /already been served/i);
  assert.equal(game.getSnapshot(), after);
  game.advanceMonth();
  assert.equal(game.completeCitizenService(id, market, "food"), null);
});

test("clinic care, worship and entertainment require their own completed visits and retain facility quality differences", () => {
  const game = island();
  advance(game, 36);
  assert.equal(game.respondElection("hold"), null);
  advance(game, 11);
  assert.equal(game.respondElection("fair"), null);
  game.advanceMonth();
  const before = game.getSnapshot();
  const id = before.citizenIds[0];
  for (const [type, need, quality] of [["clinic", "health", 35], ["church", "religion", 60], ["pub", "entertainment", 35]]) {
    const previous = game.getSnapshot().citizenNeeds[id];
    assert.ok(previous.levels[need] < quality);
    assert.equal(game.completeCitizenService(id, indexOf(before, type), need), null);
    assert.deepEqual(game.getSnapshot().citizenNeeds[id].levels, { ...previous.levels, [need]: 50 + quality / 2 });
  }
  assert.equal(game.getSnapshot().citizenNeeds[id].levels.food, before.citizenNeeds[id].levels.food);
});

test("a plain clinic helps the moderately unwell, not only the desperate, and a hospital helps more", () => {
  const game = island();
  const state = game.getSnapshot();
  const id = state.citizenIds[0];
  const feeling = (health) => ({ ...state, citizenNeeds: { ...state.citizenNeeds, [id]: { levels: { food: 100, health, religion: 100, entertainment: 100 }, lastVisits: {} } } });
  const clinic = indexOf(state, "clinic");
  assert.equal(citizenServiceBlock(feeling(50), id, clinic, "health"), null);
  assert.match(citizenServiceBlock(feeling(70), id, clinic, "health"), /cannot improve/);
  assert.ok(visitSatisfaction(state, indexOf(state, "hospital"), "health") > visitSatisfaction(state, clinic, "health"));
});

test("services have seats, not monthly caps: completed visits are counted but never refused for volume", () => {
  const game = island();
  advance(game, 10);
  const state = game.getSnapshot();
  const market = indexOf(state, "market");
  const seats = citizenServiceCapacity(state, market);
  assert.ok(seats > 0);
  for (const id of state.citizenIds) assert.equal(game.completeCitizenService(id, market, "food"), null);
  assert.equal(game.getSnapshot().citizenServiceUsage[market], state.population, "every visit is recorded");
  game.advanceMonth();
  assert.equal(game.getSnapshot().citizenServiceUsage[market], undefined, "the visit count resets monthly");
});

test("closed, unpowered, foodless, inappropriate and ineligible services never grant benefits", () => {
  const game = island();
  advance(game, 10);
  let state = game.getSnapshot();
  const id = state.citizenIds.at(-1);
  const market = indexOf(state, "market");
  const pub = indexOf(state, "pub");
  const hospital = indexOf(state, "hospital");
  assert.equal(state.buildingOperation[hospital], 0);
  assert.match(game.completeCitizenService(id, hospital, "health"), /electricity/i);
  assert.match(game.completeCitizenService(id, market, "health"), /cannot meet/i);
  game.setSimulationModifiers({ closedBuildingTypes: ["market"] });
  const closed = game.getSnapshot();
  assert.match(game.completeCitizenService(id, market, "food"), /closed/i);
  assert.equal(game.getSnapshot(), closed);
  game.setSimulationModifiers({ closedBuildingTypes: ["farm", "ranch", "fishermans-wharf"] });
  state = game.getSnapshot();
  assert.equal(state.food, 0);
  assert.match(game.completeCitizenService(id, market, "food"), /no food/i);
  const eligible = {
    ...state,
    placed: state.placed.map((building, index) => index === pub ? { ...building, dressCode: "upscale" } : building),
    citizenNeeds: { ...state.citizenNeeds, [id]: { ...state.citizenNeeds[id], levels: { ...state.citizenNeeds[id].levels, entertainment: 0 } } },
  };
  assert.match(citizenServiceBlock(eligible, id, pub, "entertainment"), /upscale/i);
  assert.equal(citizenServiceBlock({ ...eligible, citizenIds: [id, ...state.citizenIds.slice(0, -1)] }, id, pub, "entertainment"), null);
});

test("routing prioritizes useful care and nearby food, and excludes cash crops and blocked or full services", () => {
  const game = island();
  const state = game.getSnapshot();
  const id = state.citizenIds[0];
  const farm = indexOf(state, "farm");
  const market = indexOf(state, "market");
  const hungry = {
    ...state,
    citizenNeeds: { ...state.citizenNeeds, [id]: { ...state.citizenNeeds[id], levels: { food: 0, health: 100, religion: 100, entertainment: 100 } } },
  };
  const origin = state.placed[market];
  assert.equal(chooseCitizenService(hungry, id, origin), market);
  assert.notEqual(chooseCitizenService(hungry, id, origin, new Set([market])), market);
  const cashCrop = { ...hungry, placed: state.placed.map((building, index) => index === farm ? { ...building, crop: "coffee" } : building) };
  assert.match(citizenServiceBlock(cashCrop, id, farm, "food"), /cannot meet/i);
  const satisfied = { ...hungry, citizenNeeds: { ...hungry.citizenNeeds, [id]: { levels: { food: 100, health: 100, religion: 100, entertainment: 100 }, lastVisits: {} } } };
  assert.equal(chooseCitizenService(satisfied, id, origin), null);
  const withoutServices = { ...hungry, buildingOperation: state.placed.map(() => 0) };
  assert.equal(chooseCitizenService(withoutServices, id, origin), null);
  assert.equal(planCitizens(withoutServices)[0].service, null);
  const ill = { ...state, citizenNeeds: { ...state.citizenNeeds, [id]: { levels: { food: 100, health: 0, religion: 100, entertainment: 100 }, lastVisits: {} } } };
  assert.equal(planCitizens(ill)[0].service, indexOf(state, "clinic"));
});

test("stable identities retain needs through detention and release, departed data is removed, and new arrivals start fresh", () => {
  const game = island();
  advance(game, 4);
  const before = game.getSnapshot();
  const [detained, eliminated] = before.citizenIds;
  const plans = planCitizens(before);
  before.citizenIds.forEach((id, index) => assert.deepEqual(planCitizen(before, id), plans[index]));
  assert.equal(game.issueEdict("capture", detained), null);
  assert.equal(game.completeCitizenOrder(game.getSnapshot().citizenOrders[0].id), null);
  const needs = game.getSnapshot().citizenNeeds[detained];
  game.advanceMonth();
  assert.equal(game.getSnapshot().citizenNeeds[detained], needs);
  assert.equal(planCitizens(game.getSnapshot())[0].service, null);
  assert.deepEqual(planCitizen(game.getSnapshot(), detained), planCitizens(game.getSnapshot())[0]);
  assert.match(game.completeCitizenService(detained, indexOf(before, "market"), "food"), /detained/i);
  assert.equal(game.issueEdict("eliminate", eliminated), null);
  assert.equal(game.completeCitizenOrder(game.getSnapshot().citizenOrders[0].id), null);
  assert.equal(game.getSnapshot().citizenNeeds[eliminated], undefined);
  advance(game, 30);
  assert.equal(game.getSnapshot().election, null);
  game.advanceMonth();
  assert.equal(game.respondElection("hold"), null);
  advance(game, 4);
  assert.equal(citizenStatus(game.getSnapshot(), detained).prisoner, undefined);
  assert.deepEqual(game.getSnapshot().citizenNeeds[detained], needs);
  game.advanceMonth();
  assert.ok(game.getSnapshot().citizenNeeds[detained].levels.food < needs.levels.food);
  const oldIds = new Set(game.getSnapshot().citizenIds);
  game.setSimulationModifiers({ populationGrowthMultiplier: 1 });
  game.advanceMonth();
  const newcomer = game.getSnapshot().citizenIds.find((id) => !oldIds.has(id));
  assert.ok(newcomer > Math.max(...oldIds));
  assert.equal(game.getSnapshot().citizenNeeds[newcomer].levels.food, 80);
  game.setSimulationModifiers({ approvalModifier: -200 });
  game.advanceMonth();
  const after = game.getSnapshot();
  assert.deepEqual(Object.keys(after.citizenNeeds).map(Number), after.citizenIds);
});

test("wellbeing contributes to personal respect and election support independently of bribes", () => {
  const game = island();
  // Long after the founding, when people expect to be looked after in full.
  const state = { ...game.getSnapshot(), year: 1960 };
  const unhappy = {
    ...state,
    citizenNeeds: Object.fromEntries(state.citizenIds.map((id) => [id, { levels: { food: 0, health: 0, religion: 0, entertainment: 0 }, lastVisits: {} }])),
  };
  const id = state.citizenIds[0];
  assert.equal(citizenStatus(unhappy, id).respectAdjustment, 0);
  assert.equal(citizenStatus(unhappy, id).wellbeingAdjustment, -20);
  assert.equal(electionSupport(state) - electionSupport(unhappy), 20);
  const activeEdicts = [{ id: "bribe", expiresAt: 1960 * 12 + state.month - 1 + 36, citizenId: id }];
  const bribed = { ...unhappy, activeEdicts };
  assert.equal(citizenStatus(bribed, id).respectAdjustment, 25);
  assert.equal(citizenStatus(bribed, id).wellbeingAdjustment, -20);
  assert.ok(electionSupport(bribed) > electionSupport(unhappy));
});
