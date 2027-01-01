import { test } from "node:test";
import assert from "node:assert/strict";
import { buildings, GameState, planCitizenAssignments } from "../src/logic/game.ts";
import { buildingWage, citizenWage, jobTier, overseasRecruitmentCost } from "../src/logic/employment.ts";
import { citizenStatus } from "../src/logic/citizens.ts";
import { electionSupport } from "../src/logic/elections.ts";
import { buildingServiceQuality, citizenServiceQuality } from "../src/logic/citizen-needs.ts";

function normalIsland() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0, workerLimit: 0 }, { type: "farm", x: 30, z: 0 }], { crops: "instant", construction: "instant", life: "adults", economy: "aggregate", housing: "capacity", services: false });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 20000 });
  game.advanceMonth();
  assert.equal(game.place("house", 0, 30), true);
  return game;
}

function add(game, type, x) {
  assert.equal(game.place(type, x, 0), true);
  return game.getSnapshot().placed.at(-1);
}

function assertStaffing(state) {
  const plans = planCitizenAssignments(state);
  state.placed.forEach((building, index) => {
    const definition = buildings.find((definition) => definition.id === building.type);
    if (!definition.jobs) return;
    const workers = state.citizenIds.filter((id) => state.citizenWorkplaces[id] === building.id);
    assert.ok(workers.length <= definition.jobs);
    assert.ok(workers.length <= (building.workerLimit ?? definition.jobs));
    assert.equal(state.buildingStaffing[index], workers.length / definition.jobs);
    assert.equal(state.buildingPayroll[index], workers.reduce((sum, id) => sum + citizenWage(state.citizenProfiles[id], building), 0));
    assert.deepEqual(plans.flatMap((plan, citizen) => plan.work === index ? [state.citizenIds[citizen]] : []), workers);
  });
}

test("one qualified job per citizen drives staffing, service capacity and wages; higher pay recruits real applicants", () => {
  const game = normalIsland();
  const bank = add(game, "bank", 60);
  const post = add(game, "immigration-office", 90);
  add(game, "pub", 120);
  const state = game.getSnapshot();
  assert.equal(state.employmentMode, "individual");
  assert.equal(state.citizenWorkplaces[1], bank.id);
  assert.equal(state.citizenWorkplaces[2], post.id);
  assert.equal(state.citizenProfiles[1].education, "college");
  assert.equal(state.citizenProfiles[2].education, "high-school");
  assertStaffing(state);
  const restaurant = add(game, "restaurant", 150);
  const index = game.getSnapshot().placed.findIndex((building) => building.id === restaurant.id);
  assert.equal(game.getSnapshot().buildingStaffing[index], 0);
  assert.equal(game.getSnapshot().restaurantVisitors[index], 0);
  assert.equal(game.setBuildingWage(restaurant.id, 10), null);
  const hired = game.getSnapshot();
  assert.ok(hired.citizenIds.some((id) => hired.citizenWorkplaces[id] === restaurant.id));
  assert.equal(hired.citizenWorkplaces[1], bank.id, "The better-paid banker must not become a restaurant worker.");
  assert.ok(hired.restaurantVisitors[index] > 0);
  assertStaffing(hired);
  const before = game.getSnapshot();
  for (const wage of [0, 51, 1.5, NaN]) assert.match(game.setBuildingWage(restaurant.id, wage), /whole dollars/);
  assert.equal(game.getSnapshot(), before);
});

test("monthly payroll is deducted once, credited to actual workers, and saved with profession experience and job identity", () => {
  const game = normalIsland();
  const legacy = game.createSave();
  legacy.state.workExperienceMode = "assigned";
  game.restoreSave(legacy);
  const bank = add(game, "bank", 60);
  const before = game.getSnapshot();
  const wages = before.buildingPayroll.reduce((sum, value) => sum + value, 0);
  const totalCash = (state) => state.citizenIds.reduce((sum, id) => sum + state.citizenProfiles[id].wealth, 0);
  game.advanceMonth();
  const paid = game.getSnapshot();
  assert.equal(paid.money, before.money + before.balance);
  assert.equal(totalCash(paid) - totalCash(before), wages);
  assert.equal(paid.citizenProfiles[1].wealth - before.citizenProfiles[1].wealth, 12);
  assert.equal(paid.citizenProfiles[1].experience.bank, 1);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.deepEqual(loaded.createSave(), game.createSave());
  assert.equal(loaded.getSnapshot().citizenWorkplaces[1], bank.id);
  const savedCash = totalCash(loaded.getSnapshot());
  loaded.advanceTime(1);
  assert.equal(totalCash(loaded.getSnapshot()), savedCash);
  loaded.advanceMonth();
  assert.equal(loaded.getSnapshot().citizenProfiles[1].experience.bank, 2);
  assertStaffing(loaded.getSnapshot());
});

test("closing and demolishing workplaces clears their jobs without losing qualifications or redirecting durable IDs", () => {
  const game = normalIsland();
  const bank = add(game, "bank", 60);
  const pub = add(game, "pub", 90);
  const previous = game.getSnapshot();
  game.setSimulationModifiers({ closedBuildingTypes: ["pub"] });
  const closed = game.getSnapshot();
  const index = closed.placed.findIndex((building) => building.id === pub.id);
  assert.equal(closed.buildingStaffing[index], 0);
  assert.equal(closed.buildingPayroll[index], 0);
  assert.equal(closed.pubVisitors[index], 0);
  assert.ok(closed.citizenIds.every((id) => closed.citizenWorkplaces[id] !== pub.id));
  assert.equal(game.demolishBuilding(bank.id), null);
  assert.equal(game.getSnapshot().citizenProfiles[1].education, previous.citizenProfiles[1].education);
  assert.ok(game.getSnapshot().citizenIds.every((id) => game.getSnapshot().citizenWorkplaces[id] !== bank.id));
  const replacement = add(game, "bank", 60);
  assert.ok(replacement.id > bank.id);
  assert.equal(game.getSnapshot().citizenWorkplaces[1], replacement.id);
  assertStaffing(game.getSnapshot());
});

test("fractional teaching credits graduate real people without allocating one qualification to multiple workplaces", () => {
  const game = normalIsland();
  const legacy = game.createSave();
  legacy.state.schoolingMode = "credits";
  game.restoreSave(legacy);
  add(game, "high-school", 60);
  const college = add(game, "college", 90);
  assert.equal(game.setBuildingWage(college.id, 14), null);
  game.setSimulationModifiers({ educationMultiplier: 3 });
  const before = game.getSnapshot();
  game.advanceMonth();
  const first = game.getSnapshot();
  assert.equal(first.educated.highSchool + first.educated.college, before.educated.highSchool + before.educated.college + 1);
  assert.ok(first.educationProgress.college > 0 && first.educationProgress.college < 1);
  game.advanceMonth();
  assert.equal(game.getSnapshot().educated.college, before.educated.college);
  game.advanceMonth();
  assert.ok(game.getSnapshot().educated.college > before.educated.college);
  assertStaffing(game.getSnapshot());
  assert.doesNotThrow(() => game.createSave());
});

test("invalid employment references, qualifications and excess staff reject the save without mutating the island", () => {
  const game = normalIsland();
  const bank = add(game, "bank", 60);
  const save = game.createSave();
  const before = game.getSnapshot();
  const farm = before.placed.find((building) => building.type === "farm");
  for (const corrupt of [
    (save) => { save.state.citizenWorkplaces[1] = 999999; },
    (save) => { save.state.citizenWorkplaces[3] = bank.id; },
    (save) => { save.state.citizenWorkplaces[6] = farm.id; },
    (save) => { save.state.educated.college = 2; },
    (save) => { save.state.placed.find((building) => building.id === bank.id).wage = 51; },
    (save) => { save.state.placed.find((building) => building.id === bank.id).workerLimit = 0; },
  ]) {
    const invalid = structuredClone(save);
    corrupt(invalid);
    assert.throws(() => game.restoreSave(invalid), /Invalid save/);
    assert.equal(game.getSnapshot(), before);
    assert.deepEqual(game.createSave(), save);
  }
});

test("dismissal bars only the former workplace for exactly two years, survives loading, and does not pay idle citizens", () => {
  const game = normalIsland();
  const bank = add(game, "bank", 60);
  const cash = game.getSnapshot().citizenProfiles[1].wealth;
  assert.equal(game.dismissCitizenWorker(1, bank.id), null);
  assert.equal(game.getSnapshot().citizenWorkplaces[1], null);
  assert.equal(game.getSnapshot().buildingStaffing.at(-1), 0);
  assert.equal(game.getSnapshot().citizenProfiles[1].wealth, cash);
  for (let month = 0; month < 23; month++) game.advanceMonth();
  assert.equal(game.getSnapshot().citizenWorkplaces[1], null);
  assert.equal(game.getSnapshot().citizenProfiles[1].wealth, cash);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  loaded.advanceMonth();
  assert.equal(loaded.getSnapshot().employmentDismissals.length, 0);
  assert.equal(loaded.getSnapshot().citizenWorkplaces[1], bank.id);
  assert.equal(loaded.getSnapshot().citizenProfiles[1].wealth, cash);
  loaded.advanceMonth();
  assert.equal(loaded.getSnapshot().citizenProfiles[1].wealth, cash + 12);
  assertStaffing(loaded.getSnapshot());
});

test("dismiss-and-close preserves remaining workers, reduces output/payroll, and never silently evicts occupied slots", () => {
  const game = normalIsland();
  const farm = game.getSnapshot().placed.find((building) => building.type === "farm");
  const before = game.getSnapshot();
  assert.match(game.setBuildingWorkerLimit(farm.id, 3), /dismiss employees/i);
  assert.equal(game.getSnapshot(), before);
  assert.equal(game.dismissCitizenWorker(1, farm.id, true), null);
  const closed = game.getSnapshot();
  const index = closed.placed.findIndex((building) => building.id === farm.id);
  assert.equal(closed.placed[index].workerLimit, 3);
  assert.equal(closed.jobs, 3);
  assert.equal(closed.buildingStaffing[index], 0.75);
  assert.equal(closed.buildingPayroll[index], 18);
  assert.equal(closed.food, 12);
  assert.deepEqual([2, 3, 4].map((id) => closed.citizenWorkplaces[id]), [farm.id, farm.id, farm.id]);
  assert.match(game.dismissCitizenWorker(1, farm.id), /no longer works/);
  assert.equal(game.getSnapshot(), closed);
  for (const limit of [-1, 5, NaN, 1.5]) assert.match(game.setBuildingWorkerLimit(farm.id, limit), /whole number/);
  assert.equal(game.setBuildingWorkerLimit(farm.id, 4), null);
  assert.equal(game.getSnapshot().citizenWorkplaces[1], null);
  assert.equal(game.getSnapshot().buildingStaffing[index], 1);
  assertStaffing(game.getSnapshot());
});

test("a demolished employer keeps historic dismissal identity without barring a newly built replacement", () => {
  const game = normalIsland();
  const bank = add(game, "bank", 60);
  assert.equal(game.dismissCitizenWorker(1, bank.id), null);
  assert.equal(game.demolishBuilding(bank.id), null);
  assert.equal(game.getSnapshot().employmentDismissals[0].buildingId, bank.id);
  const replacement = add(game, "bank", 60);
  assert.notEqual(replacement.id, bank.id);
  assert.equal(game.getSnapshot().citizenWorkplaces[1], replacement.id);
  assert.doesNotThrow(() => game.createSave());
});

test("salary raises improve personal job satisfaction and election support; losing the job reverses that benefit", () => {
  const game = normalIsland();
  const farm = game.getSnapshot().placed.find((building) => building.type === "farm");
  const before = citizenStatus(game.getSnapshot(), 1);
  const support = electionSupport(game.getSnapshot());
  assert.equal(game.setBuildingWage(farm.id, 12), null);
  const raised = citizenStatus(game.getSnapshot(), 1);
  assert.ok(raised.jobSatisfaction > before.jobSatisfaction);
  assert.ok(raised.respect > before.respect);
  assert.ok(electionSupport(game.getSnapshot()) > support);
  assert.equal(game.dismissCitizenWorker(1, farm.id, true), null);
  const idle = citizenStatus(game.getSnapshot(), 1);
  assert.ok(idle.jobSatisfaction < raised.jobSatisfaction);
  assert.ok(idle.respect < raised.respect);
  add(game, "police-station", 60);
  const prison = add(game, "prison", 120);
  const detained = game.createSave();
  detained.state.citizenWorkplaces[1] = null;
  detained.state.prisoners = [{ citizenId: 1, buildingIndex: detained.state.placed.findIndex((building) => building.id === prison.id),
    releaseAt: detained.state.year * 12 + detained.state.month - 1 + 84 }];
  game.restoreSave(detained);
  assert.equal(citizenStatus(game.getSnapshot(), 1).jobSatisfaction, null);
  assert.equal(citizenStatus(game.getSnapshot(), 1).jobAdjustment, 0);
  const legacy = new GameState();
  assert.equal(citizenStatus(legacy.getSnapshot(), 1).jobSatisfaction, null);
});

test("education rewards from delegations create real qualified arrivals rather than silently discarding a pooled bonus", () => {
  const game = normalIsland();
  const educated = game.createSave();
  educated.state.citizenProfiles[2].education = "college";
  educated.state.educated = { highSchool: 0, college: 2 };
  game.restoreSave(educated);
  const ministry = add(game, "diplomatic-ministry", 60);
  assert.equal(game.dismissCitizenWorker(2, ministry.id, true), null);
  game.advanceMonth();
  const dock = add(game, "dock", 90);
  add(game, "airport", 120);
  const seeded = game.createSave();
  seeded.state.rngSeed = 2;
  game.restoreSave(seeded);
  const before = game.getSnapshot();
  assert.equal(game.issueEdict("trade-us"), null);
  const after = game.getSnapshot();
  assert.equal(after.population, before.population + 2);
  assert.equal(after.money, before.money - 1000);
  assert.equal(after.educated.highSchool, before.educated.highSchool + 2);
  const arrivals = after.citizenIds.filter((id) => !before.citizenIds.includes(id));
  assert.equal(arrivals.length, 2);
  assert.ok(arrivals.every((id) => after.citizenProfiles[id].education === "high-school"
    && after.citizenProfiles[id].birthplace === "Overseas" && after.citizenProfiles[id].wealth === 0
    && after.citizenProfiles[id].arrivalDockId === dock.id));
  assert.match(after.notice, /immigrants arrived/);
  assert.equal(after.rngSeed, 1017233273);
  assert.deepEqual(after.citizenIds.slice(0, before.population), before.citizenIds);
  for (const id of before.citizenIds) assert.deepEqual(after.citizenProfiles[id], before.citizenProfiles[id]);
  assertStaffing(after);
  const loaded = new GameState();
  loaded.restoreSave(game.createSave());
  assert.deepEqual(loaded.createSave(), game.createSave());
});

test("professional experience improves completed services, follows workers, and refreshes when novices replace them", () => {
  const game = normalIsland();
  const restaurant = add(game, "restaurant", 60);
  assert.equal(game.setBuildingWage(restaurant.id, 9), null);
  const early = game.createSave();
  early.state.workExperienceMode = "assigned";
  early.state.citizenNeeds[7].levels.entertainment = 20;
  game.restoreSave(early);
  const index = game.getSnapshot().placed.findIndex((building) => building.id === restaurant.id);
  const initialQuality = citizenServiceQuality(game.getSnapshot(), index, "entertainment");
  for (let month = 0; month < 4; month++) game.advanceMonth();
  const experienced = game.getSnapshot();
  const quality = citizenServiceQuality(experienced, index, "entertainment");
  assert.ok(quality > initialQuality);
  assert.equal(game.completeCitizenService(7, index, "entertainment"), null);
  assert.equal(game.getSnapshot().citizenNeeds[7].levels.entertainment, 50 + quality / 2);
  const second = add(game, "restaurant", 90);
  const recruits = game.getSnapshot().citizenIds.filter((id) => game.getSnapshot().citizenWorkplaces[id] === second.id);
  for (const id of recruits) assert.equal(game.dismissCitizenWorker(id, second.id, true), null);
  const farm = game.getSnapshot().placed.find((building) => building.type === "farm");
  assert.equal(game.setBuildingWage(farm.id, 13), null);
  assert.equal(game.setBuildingWage(second.id, 12), null);
  assert.equal(game.setBuildingWorkerLimit(second.id, 2), null);
  const current = game.getSnapshot();
  const nextIndex = current.placed.findIndex((building) => building.id === second.id);
  assert.equal(citizenServiceQuality(current, nextIndex, "entertainment"), quality);
  assert.equal(citizenServiceQuality(current, index, "entertainment"), initialQuality);
  assert.equal(citizenServiceQuality(experienced, index, "entertainment"), quality);
  const loaded = new GameState();
  loaded.restoreSave(game.createSave());
  assert.equal(citizenServiceQuality(loaded.getSnapshot(), nextIndex, "entertainment"), quality);
  const mixed = game.createSave();
  const staff = mixed.state.citizenIds.filter((id) => mixed.state.citizenWorkplaces[id] === second.id);
  mixed.state.citizenProfiles[staff[0]].experience = { restaurant: 120, clinic: 60 };
  mixed.state.citizenProfiles[staff[1]].experience = { clinic: 60 };
  loaded.restoreSave(mixed);
  assert.equal(citizenServiceQuality(loaded.getSnapshot(), nextIndex, "entertainment"), initialQuality + 7);
  mixed.state.citizenProfiles[staff[1]].experience.restaurant = 120;
  loaded.restoreSave(mixed);
  assert.equal(citizenServiceQuality(loaded.getSnapshot(), nextIndex, "entertainment"), initialQuality + 15);
  loaded.setSimulationModifiers({ foodQuality: 95 });
  assert.equal(citizenServiceQuality(loaded.getSnapshot(), nextIndex, "food"), 100);
  const legacy = new GameState();
  assert.equal(legacy.place("restaurant", 0, 0), true);
  const old = legacy.createSave();
  old.state.citizenProfiles[1].experience.restaurant = 120;
  legacy.restoreSave(old);
  assert.equal(citizenServiceQuality(legacy.getSnapshot(), 0, "entertainment"), initialQuality);
});

function recruitingIsland() {
  const game = normalIsland();
  const church = add(game, "church", 100);
  assert.match(game.recruitmentUnavailableReason(church.id), /Dock/);
  const dock = add(game, "dock", 60);
  game.advanceMonth();
  const bank = add(game, "bank", 140);
  return { game, church, dock, bank };
}

test("completed shifts gradually improve production without extra wages or idle experience, and survive saving", () => {
  const game = normalIsland();
  const initial = game.getSnapshot();
  const index = initial.placed.findIndex((site) => site.type === "farm");
  const staff = initial.citizenIds.filter((id) => initial.citizenWorkplaces[id] === initial.placed[index].id);
  for (let month = 0; month < 4; month++) {
    if (month) game.advanceMonth();
    const beforeShift = game.getSnapshot();
    for (const id of staff) assert.equal(game.completeCitizenWork(id, index), null);
    const worked = game.getSnapshot();
    assert.equal(worked.money, beforeShift.money);
    for (const id of staff) assert.equal(worked.citizenProfiles[id].wealth, beforeShift.citizenProfiles[id].wealth);
  }
  const practiced = game.getSnapshot();
  assert.equal(practiced.buildingSkill[index], 1);
  assert.equal(practiced.goods.corn.produced, initial.goods.corn.produced * 1.01);
  assert.equal(practiced.buildingIncome[index], initial.buildingIncome[index] * 1.01);
  assert.deepEqual(practiced.buildingStaffing, initial.buildingStaffing);
  assert.deepEqual(practiced.buildingPayroll, initial.buildingPayroll);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.deepEqual(loaded.getSnapshot().buildingSkill, practiced.buildingSkill);
  assert.deepEqual(loaded.getSnapshot().goods, practiced.goods);
  assert.deepEqual(loaded.getSnapshot().buildingIncome, practiced.buildingIncome);
  for (let month = 0; month < 4; month++) loaded.advanceMonth();
  assert.equal(loaded.getSnapshot().buildingSkill[index], 1);
  assert.equal(loaded.getSnapshot().goods.corn.produced, practiced.goods.corn.produced);
  assert.equal(initial.buildingSkill[index], 0);
  assertStaffing(loaded.getSnapshot());
});

test("producer skill is capped per worker, diluted by novices, and follows the profession rather than the building", () => {
  const game = normalIsland();
  const initial = game.getSnapshot();
  const farm = initial.placed.find((site) => site.type === "farm");
  const index = initial.placed.indexOf(farm);
  const staff = initial.citizenIds.filter((id) => initial.citizenWorkplaces[id] === farm.id);
  const saved = game.createSave();
  for (const [veterans, bonus] of [[0, 0], [1, 3], [2, 7], [4, 15]]) {
    staff.forEach((id, worker) => {
      saved.state.citizenProfiles[id].experience = worker < veterans ? { farm: 120 } : { mine: 120 };
    });
    game.restoreSave(saved);
    const state = game.getSnapshot();
    assert.equal(state.buildingSkill[index], bonus);
    assert.equal(state.goods.corn.produced, 1 + bonus / 100);
    assert.equal(state.food, Math.floor(16 * (1 + bonus / 100)));
    assert.deepEqual(state.buildingPayroll, initial.buildingPayroll);
  }
  const second = add(game, "farm", 60);
  const recruits = game.getSnapshot().citizenIds.filter((id) => game.getSnapshot().citizenWorkplaces[id] === second.id);
  for (const id of recruits) assert.equal(game.dismissCitizenWorker(id, second.id, true), null);
  assert.equal(game.setBuildingWage(second.id, 9), null);
  assert.equal(game.setBuildingWorkerLimit(second.id, 4), null);
  let current = game.getSnapshot();
  let destination = current.placed.findIndex((site) => site.id === second.id);
  assert.equal(current.buildingSkill[index], 0);
  assert.equal(current.buildingSkill[destination], 15);
  assert.ok(staff.every((id) => current.citizenWorkplaces[id] === second.id));
  assert.equal(game.demolishBuilding(farm.id), null);
  current = game.getSnapshot();
  destination = current.placed.findIndex((site) => site.id === second.id);
  assert.equal(current.buildingSkill[destination], 15);
  assert.equal(current.goods.corn.produced, 1.15);
  game.setSimulationModifiers({ closedBuildingTypes: ["farm"] });
  assert.equal(game.getSnapshot().goods.corn.produced, 0);
  assert.equal(game.getSnapshot().food, 0);
  assertStaffing(game.getSnapshot());
});

test("skilled factories increase processing capacity without bypassing raw-material shortages", () => {
  const game = normalIsland();
  const wharf = add(game, "fishermans-wharf", 60);
  const cannery = add(game, "cannery", 100);
  assert.equal(game.setBuildingWorkerLimit(cannery.id, 1), null);
  assert.equal(game.setBuildingWage(cannery.id, 9), null);
  const initial = game.getSnapshot();
  const index = initial.placed.findIndex((site) => site.id === cannery.id);
  const worker = initial.citizenIds.find((id) => initial.citizenWorkplaces[id] === cannery.id);
  const saved = game.createSave();
  saved.state.citizenProfiles[worker].experience.cannery = 120;
  game.restoreSave(saved);
  const skilled = game.getSnapshot();
  assert.equal(skilled.goods.fish.produced, initial.goods.fish.produced);
  assert.equal(skilled.goods.fish.processed, initial.goods.fish.processed * 1.15);
  assert.equal(skilled.buildingIncome[index], initial.buildingIncome[index] * 1.15);
  assert.equal(skilled.buildingOperation[index], initial.buildingOperation[index]);
  assert.deepEqual(skilled.buildingPayroll, initial.buildingPayroll);
  const fishermen = skilled.citizenIds.filter((id) => skilled.citizenWorkplaces[id] === wharf.id);
  for (const id of fishermen.slice(1)) assert.equal(game.dismissCitizenWorker(id, wharf.id, true), null);
  const limited = game.getSnapshot();
  assert.ok(limited.goods.fish.produced < skilled.goods.fish.processed);
  assert.equal(limited.goods.fish.processed, limited.goods.fish.produced);
  game.setSimulationModifiers({ closedBuildingTypes: ["fishermans-wharf"] });
  const stopped = game.getSnapshot();
  assert.equal(stopped.goods.fish.produced, 0);
  assert.equal(stopped.goods.fish.processed, 0);
  assert.equal(stopped.buildingIncome[index], 0);
  assert.equal(stopped.citizenWorkplaces[worker], cannery.id);
  assertStaffing(stopped);
});

test("individual mills produce lumber only from logs, while legacy pooled production stays unchanged by skills", () => {
  const game = normalIsland();
  add(game, "logging-camp", 60);
  const mill = add(game, "lumber-mill", 100);
  const workers = game.getSnapshot().citizenIds.filter((id) => game.getSnapshot().citizenWorkplaces[id] === mill.id);
  for (const id of workers.slice(1)) assert.equal(game.dismissCitizenWorker(id, mill.id, true), null);
  const initial = game.getSnapshot();
  assert.ok(initial.goods.lumber.produced > 0);
  assert.equal(initial.goods.lumber.produced, initial.goods.logs.processed);
  const saved = game.createSave();
  for (const id of saved.state.citizenIds) saved.state.citizenProfiles[id].experience["lumber-mill"] = 120;
  game.restoreSave(saved);
  assert.equal(game.getSnapshot().goods.lumber.produced, initial.goods.lumber.produced * 1.15);
  game.setSimulationModifiers({ closedBuildingTypes: ["logging-camp"] });
  assert.equal(game.getSnapshot().goods.lumber.produced, 0);
  assert.equal(game.getSnapshot().buildingIncome[game.getSnapshot().placed.findIndex((site) => site.id === mill.id)], 0);
  const legacy = new GameState();
  legacy.setSimulationModifiers({ monthlyIncome: 20000, populationGrowthMultiplier: 0, approvalModifier: 100 });
  legacy.advanceMonth();
  assert.equal(legacy.place("logging-camp", 0, 0), true);
  assert.equal(legacy.place("lumber-mill", 40, 0), true);
  legacy.setSimulationModifiers({ closedBuildingTypes: ["logging-camp"] });
  const before = legacy.getSnapshot();
  const old = legacy.createSave();
  for (const id of old.state.citizenIds) old.state.citizenProfiles[id].experience["lumber-mill"] = 120;
  legacy.restoreSave(old);
  assert.deepEqual(legacy.getSnapshot().goods, before.goods);
  assert.deepEqual(legacy.getSnapshot().buildingIncome, before.buildingIncome);
  assert.equal(legacy.getSnapshot().balance, before.balance);
});

test("ordinary immigration retains its existing inland fallback when docks are missing or closed", () => {
  for (const closed of [false, true]) {
    const game = normalIsland();
    assert.equal(game.place("house", 0, -30), true);
    if (closed) add(game, "dock", 60);
    add(game, "logging-camp", 100);
    const before = game.getSnapshot();
    game.setSimulationModifiers({ populationGrowthMultiplier: 1, closedBuildingTypes: closed ? ["dock"] : [] });
    game.advanceMonth();
    const state = game.getSnapshot();
    const newcomers = state.citizenIds.filter((id) => !before.citizenIds.includes(id));
    assert.equal(newcomers.length, 1);
    assert.equal(state.citizenProfiles[newcomers[0]].arrivalDockId, undefined);
    assert.equal(state.citizenProfiles[newcomers[0]].birthplace, "Overseas");
    assert.equal(state.citizenProfiles[newcomers[0]].wealth, 0);
  }
});

test("ordinary immigrants and paid recruits arriving in the same month share the dock without extra charges or rewards", () => {
  const { game, church, dock } = recruitingIsland();
  assert.equal(game.place("house", 0, -30), true);
  game.setSimulationModifiers({ populationGrowthMultiplier: 1 });
  assert.equal(game.recruitEducatedWorker(church.id, 500), null);
  const before = game.getSnapshot();
  game.advanceMonth();
  const state = game.getSnapshot();
  const newcomers = state.citizenIds.filter((id) => !before.citizenIds.includes(id));
  assert.equal(newcomers.length, 3);
  assert.equal(newcomers.filter((id) => state.citizenProfiles[id].education === "high-school").length, 1);
  assert.ok(newcomers.every((id) => state.citizenProfiles[id].arrivalDockId === dock.id
    && state.citizenProfiles[id].wealth === 0 && Object.keys(state.citizenProfiles[id].experience).length === 0));
  assert.equal(state.money, before.money + before.balance);
  assert.equal(state.overseasHires, 1);
  assert.equal(state.recruitmentOrders.length, 0);
  const loaded = new GameState();
  loaded.restoreSave(game.createSave());
  assert.deepEqual(loaded.createSave(), game.createSave());
});

test("completed hotel practice improves tourist service quality, survives saving and is diluted by staff replacement", () => {
  const game = normalIsland();
  const hotel = add(game, "hotel", 60);
  const index = game.getSnapshot().placed.findIndex((building) => building.id === hotel.id);
  const staff = game.getSnapshot().citizenIds.filter((id) => game.getSnapshot().citizenWorkplaces[id] === hotel.id);
  assert.equal(staff.length, 3);
  assert.equal(buildingServiceQuality(game.getSnapshot(), index), 50);
  for (let month = 0; month < 4; month++) {
    for (const id of staff) assert.equal(game.completeCitizenWork(id, index), null);
    if (month < 3) game.advanceMonth();
  }
  const experienced = game.getSnapshot();
  assert.equal(buildingServiceQuality(experienced, index), 51);
  const loaded = new GameState();
  loaded.restoreSave(game.createSave());
  assert.equal(buildingServiceQuality(loaded.getSnapshot(), index), 51);
  assert.equal(game.dismissCitizenWorker(staff[0], hotel.id), null);
  assert.equal(game.getSnapshot().citizenWorkplaces[8], hotel.id);
  assert.equal(buildingServiceQuality(game.getSnapshot(), index), 50);
  assert.equal(buildingServiceQuality(experienced, index), 51);
  const unrelated = game.createSave();
  for (const id of unrelated.state.citizenIds.filter((id) => unrelated.state.citizenWorkplaces[id] === hotel.id)) {
    unrelated.state.citizenProfiles[id].experience = { farm: 120 };
  }
  loaded.restoreSave(unrelated);
  assert.equal(buildingServiceQuality(loaded.getSnapshot(), index), 50);
});

test("tourist service skill remains bounded and never changes legacy pooled quality", () => {
  const game = normalIsland();
  add(game, "hotel", 60);
  const spa = add(game, "spa", 90);
  const index = game.getSnapshot().placed.findIndex((building) => building.id === spa.id);
  const saved = game.createSave();
  for (const id of saved.state.citizenIds.filter((id) => saved.state.citizenWorkplaces[id] === spa.id)) {
    saved.state.citizenProfiles[id].experience.spa = 120;
  }
  game.restoreSave(saved);
  assert.equal(buildingServiceQuality(game.getSnapshot(), index), 100);
  const pooled = new GameState();
  pooled.setSimulationModifiers({ monthlyIncome: 20000, populationGrowthMultiplier: 0 });
  pooled.advanceMonth();
  assert.equal(pooled.place("hotel", 0, 0), true);
  assert.equal(pooled.place("spa", 60, 0), true);
  const legacy = pooled.createSave();
  for (const id of legacy.state.citizenIds) legacy.state.citizenProfiles[id].experience.spa = 120;
  pooled.restoreSave(legacy);
  assert.equal(buildingServiceQuality(pooled.getSnapshot(), 1), 90);
});

test("confirmed recruitment charges one quoted fee, increases both price classes, and restores queued arrivals without retroactive wages", () => {
  const { game, church, dock, bank } = recruitingIsland();
  const before = game.getSnapshot();
  const schoolFee = overseasRecruitmentCost("high-school", before.overseasHires);
  assert.equal(game.recruitEducatedWorker(church.id, schoolFee), null);
  const queued = game.getSnapshot();
  assert.equal(queued.population, before.population);
  assert.equal(queued.money, before.money - schoolFee);
  assert.match(game.recruitEducatedWorker(church.id, schoolFee), /fee changed/);
  assert.equal(game.getSnapshot(), queued);
  const collegeFee = overseasRecruitmentCost("college", queued.overseasHires);
  assert.equal(collegeFee, overseasRecruitmentCost("college", before.overseasHires) + 100);
  assert.equal(game.recruitEducatedWorker(bank.id, collegeFee), null);
  game.togglePause();
  const save = game.createSave();
  const loaded = new GameState();
  loaded.restoreSave(save);
  loaded.advanceMonth();
  assert.deepEqual(loaded.createSave(), save);
  loaded.togglePause();
  const paid = loaded.getSnapshot();
  loaded.advanceMonth();
  const arrived = loaded.getSnapshot();
  assert.equal(arrived.money, paid.money + paid.balance);
  assert.equal(arrived.population, before.population + 2);
  assert.equal(arrived.recruitmentOrders.length, 0);
  const ids = arrived.citizenIds.filter((id) => !before.citizenIds.includes(id));
  assert.deepEqual(ids.map((id) => arrived.citizenProfiles[id].education), ["high-school", "college"]);
  assert.ok(ids.every((id) => arrived.citizenProfiles[id].arrivalDockId === dock.id
    && arrived.citizenProfiles[id].wealth === 0 && Object.keys(arrived.citizenProfiles[id].experience).length === 0));
  assertStaffing(arrived);
  loaded.advanceMonth();
  const working = loaded.getSnapshot();
  assert.equal(working.population, arrived.population);
  for (const id of ids) {
    const workplace = working.placed.find((building) => building.id === working.citizenWorkplaces[id]);
    assert.equal(working.citizenProfiles[id].wealth, buildingWage(workplace));
    assert.equal(working.citizenProfiles[id].experience[workplace.type] ?? 0, 0);
  }
});

test("recruits wait through a missing dock, survive demolished employers, and arrive once through the replacement dock", () => {
  const { game, church, dock } = recruitingIsland();
  assert.equal(game.recruitEducatedWorker(church.id, overseasRecruitmentCost("high-school", 0)), null);
  assert.equal(game.demolishBuilding(dock.id), null);
  assert.equal(game.demolishBuilding(church.id), null);
  game.advanceMonth();
  assert.equal(game.getSnapshot().recruitmentOrders.length, 1);
  assert.match(game.getSnapshot().notice, /waiting for an open Dock/);
  const loaded = new GameState();
  loaded.restoreSave(game.createSave());
  const before = loaded.getSnapshot();
  const replacement = add(loaded, "dock", 60);
  loaded.advanceMonth();
  const arrived = loaded.getSnapshot();
  const id = arrived.citizenIds.find((id) => !before.citizenIds.includes(id));
  assert.equal(arrived.population, before.population + 1);
  assert.equal(arrived.citizenProfiles[id].arrivalDockId, replacement.id);
  assert.notEqual(replacement.id, dock.id);
  assert.notEqual(arrived.citizenWorkplaces[id], church.id);
  assert.equal(arrived.recruitmentOrders.length, 0);
  assert.equal(arrived.overseasHires, 1);
  assert.doesNotThrow(() => loaded.createSave());
});

test("recruitment rejects oversubscribed vacancies, missing funds, invalid pending identities and altered fees without mutation", () => {
  const { game, church } = recruitingIsland();
  const assigned = game.getSnapshot().citizenIds.filter((id) => game.getSnapshot().citizenWorkplaces[id] === church.id).length;
  assert.equal(game.setBuildingWorkerLimit(church.id, assigned + 1), null);
  assert.equal(game.recruitEducatedWorker(church.id, overseasRecruitmentCost("high-school", 0)), null);
  const queued = game.getSnapshot();
  assert.match(game.recruitEducatedWorker(church.id, overseasRecruitmentCost("high-school", 1)), /No open vacancy/);
  assert.equal(game.getSnapshot(), queued);
  const save = game.createSave();
  for (const corrupt of [
    (save) => save.state.recruitmentOrders.push({ ...save.state.recruitmentOrders[0] }),
    (save) => { save.state.recruitmentOrders[0].cost++; },
    (save) => { save.state.recruitmentOrders[0].arrivesAt++; },
    (save) => { save.state.recruitmentOrders[0].buildingId = save.nextBuildingId; },
  ]) {
    const invalid = structuredClone(save);
    corrupt(invalid);
    assert.throws(() => game.restoreSave(invalid), /Invalid save/);
    assert.deepEqual(game.createSave(), save);
  }
  const broke = structuredClone(save);
  broke.state.money = 0;
  broke.state.recruitmentOrders = [];
  game.restoreSave(broke);
  const poor = game.getSnapshot();
  assert.match(game.recruitEducatedWorker(church.id, overseasRecruitmentCost("high-school", 1)), /requires \$/);
  assert.equal(game.getSnapshot(), poor);
});

test("two years in one line of work make a senior and four an elite, until they change jobs", () => {
  const game = normalIsland();
  const farm = game.getSnapshot().placed.findIndex((building) => building.type === "farm");
  const building = game.getSnapshot().placed[farm];
  const crew = () => game.getSnapshot().citizenIds.filter((id) => game.getSnapshot().citizenWorkplaces[id] === building.id);
  const [id] = crew();
  const reach = (months) => {
    for (let guard = 0; guard < 60 && game.getSnapshot().citizenProfiles[id].job.months < months; guard++) {
      const { election } = game.getSnapshot();
      if (election?.phase === "petition") game.respondElection("hold");
      else if (election?.phase === "ballot" && election.conduct === null) game.respondElection("fair");
      game.advanceMonth();
    }
    return game.getSnapshot();
  };
  const tierOf = () => jobTier(game.getSnapshot().citizenProfiles[id], "farm")?.id ?? null;
  assert.equal(reach(23).buildingSeniority[farm], 1);
  assert.equal(tierOf(), null);
  for (const [months, tier, output, pay] of [[24, "senior", 1.25, 7], [47, "senior", 1.25, 7], [48, "elite", 1.75, 8]]) {
    const state = reach(months);
    assert.equal(tierOf(), tier);
    assert.equal(state.buildingSeniority[farm], output);
    assert.equal(citizenWage(state.citizenProfiles[id], building), pay);
    assert.equal(state.buildingPayroll[farm], crew().length * pay);
  }
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.deepEqual(loaded.getSnapshot().buildingSeniority, game.getSnapshot().buildingSeniority);

  assert.equal(game.dismissCitizenWorker(id, building.id, true), null);
  game.advanceMonth();
  assert.equal(tierOf(), null, "losing the job ends it");
  assertStaffing(game.getSnapshot());
});
