import { test } from "node:test";
import assert from "node:assert/strict";
import { buildings, GameState, starterBuildings, buildingCost } from "../src/logic/game.ts";
import { relationLabel, atLeast } from "../src/logic/island.ts";
import { buildingEffects } from "../src/logic/building-effects.ts";

function showcase() {
  const game = new GameState();
  game.initializeShowcase(buildings.map((item, index) => ({ type: item.id, x: index * 40, z: 0 })));
  return game;
}

test("normal starting islands preserve base needs and population growth while paying actual farm wages", () => {
  const game = new GameState();
  game.initializeIsland(starterBuildings.map((type, index) => ({ type, x: index * 30, z: 0 })), { crops: "instant", construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  for (let i = 0; i < 4; i++) game.addShack(i * 12, 30);
  const before = game.getSnapshot();
  assert.equal(before.approval, 78, "base approval less a small colony's neglect penalty");
  assert.equal(before.balance, 220);
  assert.equal(before.buildingPayroll.reduce((sum, amount) => sum + amount, 0), 42, "four farmhands and two palace guards");
  assert.equal(before.food, 16);
  assert.equal(before.ratings.health, 0);
  assert.equal(before.tourists, 0);
  game.advanceMonth();
  assert.equal(game.getSnapshot().population, 8);
  assert.equal(game.getSnapshot().money, before.money + 220);
});

test("farms feed value-added production chains and report processed goods", () => {
  const game = showcase();
  const farm = game.getSnapshot().placed.findIndex((building) => building.type === "farm");
  const distillery = game.getSnapshot().placed.findIndex((building) => building.type === "rum-distillery");
  game.setBuildingCrop(farm, "sugar");
  const state = game.getSnapshot();
  assert.ok(state.goods.sugar.produced > 0);
  assert.ok(state.goods.sugar.processed > 0);
  assert.ok(state.buildingIncome[distillery] > 0);
});

test("mine resource selection updates exports and jewelry inputs without changing other mines", () => {
  const game = showcase();
  const mine = game.getSnapshot().placed.findIndex((building) => building.type === "mine");
  const jewelry = game.getSnapshot().placed.findIndex((building) => building.type === "jewelry-factory");
  const gold = game.getSnapshot();
  assert.ok(gold.goods.gold.produced > 0);
  assert.ok(gold.goods.gold.processed > 0);
  assert.ok(gold.buildingIncome[jewelry] > 0);

  game.setBuildingMineResource(mine, "iron");
  const iron = game.getSnapshot();
  assert.equal(iron.goods.gold.produced, 0);
  assert.equal(iron.goods.gold.processed, 0);
  assert.equal(iron.goods.iron.produced, gold.goods.gold.produced);
  assert.equal(iron.buildingIncome[jewelry], 0);
  assert.ok(Math.abs(iron.buildingIncome[mine] / gold.buildingIncome[mine] - 160 / 260) < 1e-10);

  game.setBuildingMineResource(mine, "bauxite");
  const bauxite = game.getSnapshot();
  assert.equal(bauxite.goods.iron.produced, 0);
  assert.equal(bauxite.goods.bauxite.produced, gold.goods.gold.produced);
  assert.ok(Math.abs(bauxite.buildingIncome[mine] / gold.buildingIncome[mine] - 200 / 260) < 1e-10);
  game.setBuildingMineResource(mine, "gold");
  assert.equal(game.getSnapshot().buildingIncome[jewelry], gold.buildingIncome[jewelry]);
  assert.throws(() => game.setBuildingMineResource(mine, "copper"), /Invalid mine resource/);
  assert.throws(() => game.setBuildingMineResource(jewelry, "gold"), /non-mine/);
});

test("mines keep independent resource choices", () => {
  const game = new GameState();
  game.setSimulationModifiers({ monthlyIncome: 10000 });
  game.advanceMonth();
  assert.equal(game.place("mine", 0, 0), true);
  assert.equal(game.place("mine", 40, 0), true);
  game.setBuildingMineResource(1, "bauxite");
  const state = game.getSnapshot();
  assert.equal(state.placed[0].mineResource, undefined);
  assert.equal(state.placed[1].mineResource, "bauxite");
  assert.ok(state.goods.gold.produced > 0);
  assert.equal(state.goods.gold.produced, state.goods.bauxite.produced);
  game.advanceMonth();
  assert.equal(game.getSnapshot().money, state.money + state.balance);
});

test("power plant radius and connected substations extend coverage", () => {
  const game = new GameState();
  const placed = buildings.map((item, index) => ({ type: item.id, x: index * 40, z: 0 }));
  const index = (type) => placed.findIndex((building) => building.type === type);
  placed[index("electric-power-plant")].x = 0;
  placed[index("electric-substation")].x = 80;
  placed[index("hotel")].x = 96;
  placed[index("hospital")].x = 120;
  placed[index("tv-station")].x = 164;
  game.initializeShowcase(placed);
  const state = game.getSnapshot();
  assert.equal(state.powered[index("hotel")], true);
  assert.equal(state.powered[index("hospital")], true);
  assert.equal(state.powered[index("tv-station")], false);
});

function powerIsland() {
  const priority = ["electric-power-plant", "hospital", "college", "radio-station", "luxury-hotel", "sports-complex"];
  const ordered = [...priority, ...buildings.map(({ id }) => id).filter((id) => !priority.includes(id) && id !== "palace"), "palace"];
  const game = new GameState();
  game.initializeShowcase(ordered.map((type, index) => ({
    type,
    x: type === "electric-power-plant" ? 0 : type === "electric-substation" ? 96 : priority.includes(type) ? 176 : 10000 + index * 40,
    z: 0,
  })));
  const index = (type) => game.getSnapshot().placed.findIndex((building) => building.type === type);
  return { game, index };
}

test("substation chains reach their exact radius and disconnect when a relay closes", () => {
  const { game, index } = powerIsland();
  assert.equal(game.getSnapshot().powered[index("hospital")], false);
  assert.equal(game.place("electric-substation", 136, 0), true);
  let state = game.getSnapshot();
  assert.equal(state.powered[index("hospital")], true, "24 + 10 + 10 tiles should reach 176 world units");
  assert.equal(state.powered[index("college")], true);
  assert.ok(state.buildingOperation[index("hospital")] > 0);

  game.setSimulationModifiers({ closedBuildingTypes: ["electric-substation"] });
  state = game.getSnapshot();
  assert.equal(state.powered[index("hospital")], false);
  assert.equal(state.buildingOperation[index("hospital")], 0);
  game.setSimulationModifiers({ closedBuildingTypes: [] });
  assert.equal(game.getSnapshot().powered[index("hospital")], true);
});

test("substation chains work in reverse placement order but isolated loops cannot supply power", () => {
  const { game, index } = powerIsland();
  // The farther relay is visited before the nearer one.
  const placed = game.getSnapshot().placed.map((building) => building.type === "electric-substation"
    ? { ...building, x: 136 } : { ...building });
  const reversed = new GameState();
  reversed.initializeShowcase(placed);
  assert.equal(reversed.getSnapshot().powered[index("hospital")], false);
  assert.equal(reversed.place("electric-substation", 96, 0), true);
  assert.equal(reversed.getSnapshot().powered[index("hospital")], true);
  reversed.setSimulationModifiers({ closedBuildingTypes: ["electric-power-plant"] });
  assert.equal(reversed.getSnapshot().powered[index("hospital")], false);
  assert.equal(reversed.getSnapshot().powered[index("electric-substation")], false);
  reversed.setSimulationModifiers({ closedBuildingTypes: [] });
  assert.equal(reversed.getSnapshot().powered[index("hospital")], true);
});

test("outages stop services, entertainment revenue and tourist rooms without dismissing workers", () => {
  const { game, index } = powerIsland();
  const offline = game.getSnapshot();
  for (const type of ["hospital", "radio-station", "luxury-hotel", "sports-complex"]) {
    assert.ok(offline.buildingStaffing[index(type)] > 0, `${type} should have workers`);
    assert.equal(offline.buildingOperation[index(type)], 0);
    assert.equal(offline.buildingIncome[index(type)], 0);
  }
  assert.equal(offline.buildingTourists[index("luxury-hotel")], 0);
  assert.equal(game.place("electric-substation", 136, 0), true);
  const online = game.getSnapshot();
  for (const type of ["hospital", "college", "radio-station", "luxury-hotel", "sports-complex"]) {
    assert.equal(online.buildingStaffing[index(type)], offline.buildingStaffing[index(type)]);
    assert.ok(online.buildingOperation[index(type)] > 0);
  }
  assert.ok(online.ratings.health > offline.ratings.health);
  assert.ok(online.ratings.education > offline.ratings.education);
  assert.ok(online.ratings.media > offline.ratings.media);
  assert.ok(online.buildingIncome[index("sports-complex")] > 0);
  assert.ok(online.buildingTourists[index("luxury-hotel")] > 0);
  game.setSimulationModifiers({ closedBuildingTypes: ["electric-power-plant"] });
  assert.equal(game.getSnapshot().buildingIncome[index("sports-complex")], 0);
  assert.equal(game.getSnapshot().buildingTourists[index("luxury-hotel")], 0);
});

test("colleges and cathedrals operate without electricity, including during a plant shutdown", () => {
  const { game, index } = powerIsland();
  const before = game.getSnapshot();
  for (const type of ["college", "cathedral"]) {
    assert.equal(before.powered[index(type)], false);
    assert.ok(before.buildingOperation[index(type)] > 0);
  }
  game.advanceMonth();
  assert.ok(game.getSnapshot().educated.college > before.educated.college);
  game.setSimulationModifiers({ closedBuildingTypes: ["electric-power-plant"] });
  const shutdown = game.getSnapshot();
  game.advanceMonth();
  assert.ok(game.getSnapshot().educated.college > shutdown.educated.college);
});

test("a plant without college engineers cannot energize substations", () => {
  const { game } = powerIsland();
  const placed = [...game.getSnapshot().placed].sort((a, b) =>
    Number(a.type === "electric-power-plant") - Number(b.type === "electric-power-plant"));
  const unstaffed = new GameState();
  unstaffed.initializeShowcase(placed);
  const state = unstaffed.getSnapshot();
  const plant = placed.findIndex((building) => building.type === "electric-power-plant");
  assert.equal(state.buildingStaffing[plant], 0);
  assert.ok(state.powered.every((powered) => !powered));
});

test("overloads stop hospital services and clear when excess load is removed", () => {
  const consumers = ["sports-complex", "casino", "luxury-hotel", "radio-station", "tv-station", "gourmet-restaurant", "movie-theater", "nightclub", "hospital"];
  const priority = ["electric-power-plant", ...consumers];
  const ordered = [...priority, ...buildings.map(({ id }) => id).filter((id) => !priority.includes(id))];
  const game = new GameState();
  game.initializeShowcase(ordered.map((type, index) => ({ type, x: priority.includes(type) ? 0 : 10000 + index * 40, z: 0 })));
  const hospital = ordered.indexOf("hospital");
  const overloaded = game.getSnapshot();
  assert.ok(overloaded.power.coverage[hospital]);
  assert.ok(overloaded.power.demand > overloaded.power.generation);
  assert.equal(overloaded.powered[hospital], false);
  assert.equal(overloaded.buildingOperation[hospital], 0);

  game.setSimulationModifiers({ closedBuildingTypes: ["casino"] });
  const restored = game.getSnapshot();
  assert.ok(restored.power.demand < restored.power.generation);
  assert.equal(restored.powered[hospital], true);
  assert.ok(restored.buildingOperation[hospital] > 0);
  assert.ok(restored.ratings.health > overloaded.ratings.health);
  for (const grid of restored.power.grids) assert.ok(grid.supplied <= grid.generation + 1e-9);
});

test("monthly progression rotates blackout priority but same-month recalculation does not", () => {
  const consumers = buildings.filter(({ id }) => buildingEffects[id].powerDemand).map(({ id }) => id);
  const priority = ["electric-power-plant", ...consumers];
  const ordered = [...priority, ...buildings.map(({ id }) => id).filter((id) => !priority.includes(id))];
  const game = new GameState();
  game.initializeShowcase(ordered.map((type, index) => ({ type, x: priority.includes(type) ? 0 : 10000 + index * 40, z: 0 })));
  const blackouts = () => game.getSnapshot().placed.filter((building, index) =>
    buildingEffects[building.type].powerDemand && game.getSnapshot().power.coverage[index] && !game.getSnapshot().powered[index]).map(({ type }) => type);
  const before = blackouts();
  assert.ok(before.length > 0);
  game.setSimulationModifiers({ monthlyIncome: 10000 });
  assert.deepEqual(blackouts(), before);
  const outages = new Set([blackouts().join(",")]);
  for (let month = 0; month < consumers.length; month++) {
    game.advanceMonth();
    outages.add(blackouts().join(","));
  }
  assert.ok(outages.size > 1, "blackout priority should not permanently penalize the same facilities");
});

test("tourist beds produce no visitors without a staffed gateway", () => {
  const game = new GameState();
  assert.equal(game.place("bungalow", 0, 0), true);
  assert.equal(game.getSnapshot().tourists, 0);
  assert.equal(game.place("dock", 40, 0), true);
  assert.ok(game.getSnapshot().tourists > 0);
  assert.ok(game.getSnapshot().tourismIncome > 0);
  const occupied = game.getSnapshot();
  const guests = occupied.touristGuests[0];
  assert.equal(guests.length, occupied.buildingTourists[0]);
  assert.equal(new Set(guests).size, guests.length);
  game.togglePause();
  assert.equal(game.getSnapshot().touristGuests[0], guests);
  game.setSimulationModifiers({ tourismIncomeMultiplier: 0 });
  assert.deepEqual(game.getSnapshot().touristGuests[0], guests);
  game.setSimulationModifiers({ closedBuildingTypes: ["bungalow"] });
  assert.deepEqual(game.getSnapshot().touristGuests[0], []);
  assert.equal(occupied.touristGuests[0], guests);
  game.setSimulationModifiers({ closedBuildingTypes: [] });
  assert.ok(game.getSnapshot().touristGuests[0].length > 0);
  assert.ok(game.getSnapshot().touristGuests[0].every((id) => !guests.includes(id)));
  assert.equal(game.getSnapshot().population, occupied.population);
});

test("lodging guests retain their identities when earlier buildings are removed and new lodging never inherits them", () => {
  const game = new GameState();
  assert.equal(game.place("house", 0, 0), true);
  assert.equal(game.place("bungalow", 40, 0), true);
  assert.equal(game.place("dock", 80, 0), true);
  const occupied = game.getSnapshot();
  const lodgingId = occupied.placed[1].id;
  const guests = occupied.touristGuests[1];
  assert.ok(guests.length > 0);
  assert.equal(game.demolishBuilding(occupied.placed[0].id), null);
  assert.equal(game.getSnapshot().placed[0].id, lodgingId);
  assert.equal(game.getSnapshot().touristGuests[0], guests);
  assert.equal(game.demolishBuilding(lodgingId), null);
  assert.equal(game.getSnapshot().tourists, 0);
  assert.equal(game.place("bungalow", 40, 0), true);
  assert.ok(game.getSnapshot().touristGuests[1].length > 0);
  assert.ok(game.getSnapshot().touristGuests[1].every((id) => !guests.includes(id)));
  assert.equal(occupied.touristGuests[1], guests);
});

test("staffed schools graduate residents and colleges promote graduates", () => {
  const game = showcase();
  const beforeState = game.getSnapshot();
  const hospitalIndex = beforeState.placed.findIndex((building) => building.type === "hospital");
  assert.ok(beforeState.buildingStaffing[hospitalIndex] < beforeState.population / beforeState.jobs);
  const before = beforeState.educated;
  game.advanceMonth();
  const after = game.getSnapshot().educated;
  assert.ok(after.highSchool + after.college > before.highSchool + before.college);
  assert.ok(after.highSchool + after.college <= game.getSnapshot().population);
});

test("forced election hooks start one twelve-month campaign and are consumed once", () => {
  const winner = new GameState();
  winner.initializeIsland(starterBuildings.map((type, index) => ({ type, x: index * 30, z: 0 })), { crops: "instant", construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  for (let i = 0; i < 4; i++) winner.addShack(i * 12, 30);
  winner.setSimulationModifiers({ electionTrigger: true });
  winner.advanceMonth();
  assert.equal(winner.getSnapshot().gameOver, null);
  assert.equal(winner.getSnapshot().election.phase, "campaign");
  assert.equal(winner.getSnapshot().election.votingAt, 1951 * 12 + 1);
  assert.equal(winner.getSnapshot().modifiers.electionTrigger, false);
  const deadline = winner.getSnapshot().election.votingAt;
  winner.setSimulationModifiers({ electionTrigger: true });
  winner.advanceMonth();
  assert.equal(winner.getSnapshot().election.votingAt, deadline);
  assert.equal(winner.getSnapshot().modifiers.electionTrigger, false);
});

test("superpowers drift and hostile relations trigger invasion", () => {
  const drifting = new GameState();
  drifting.advanceMonth();
  assert.notEqual(drifting.getSnapshot().superpowers.us, 50);

  const invaded = new GameState();
  invaded.setSimulationModifiers({ superpowerAdjustments: { us: -50 } });
  invaded.advanceMonth();
  assert.equal(invaded.getSnapshot().gameOver, null, "gunboats warn before any landing");
  assert.notEqual(invaded.getSnapshot().gunboats.us, null);
  for (let month = 0; month < 12 && !invaded.getSnapshot().gameOver; month++) invaded.advanceMonth();
  assert.match(invaded.getSnapshot().gameOver, /marines have landed/);
  assert.equal(invaded.getSnapshot().paused, true);
});

test("construction offices discount placement costs and prerequisites are enforced", () => {
  const game = new GameState();
  assert.equal(game.place("construction-office", 0, 0), true);
  assert.equal(buildingCost("house", game.getSnapshot()), 380);
  assert.equal(game.place("house", 40, 0), true);
  assert.equal(game.getSnapshot().money, 1620);

  const blocked = new GameState();
  assert.equal(blocked.place("electric-substation", 0, 0), false);
  assert.match(blocked.getSnapshot().notice, /Requires a Electric Power Plant/);
  assert.equal(blocked.place("hospital", 0, 0), false);
  assert.match(blocked.getSnapshot().notice, /Requires a Clinic/);
  assert.equal(blocked.place("beach-site", 20, 0), false);
  assert.match(blocked.getSnapshot().notice, /Requires a hotel/);
});

test("relations use the documented label thresholds", () => {
  assert.equal(relationLabel(14), "Hostile");
  assert.equal(relationLabel(15), "Cold");
  assert.equal(relationLabel(56), "Cordial");
  assert.equal(relationLabel(85), "Allied");
  assert.equal(atLeast(56, "Cordial"), true);
  assert.equal(atLeast(55, "Cordial"), false);
});
