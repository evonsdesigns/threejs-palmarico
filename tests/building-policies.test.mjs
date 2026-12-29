import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { buildingPolicies, careCoverage, policyOf } from "../src/logic/building-policies.ts";
import { classroomChance, mediaIncome, mediaLiberty, mediaRespect, programFee, programsAt } from "../src/logic/media.ts";
import { calculateIsland } from "../src/logic/island.ts";
import { mismatchLoss, mismatchPenalty } from "../src/logic/employment.ts";
import { skilledEducation } from "../src/logic/migration.ts";
import { advanceTourism } from "../src/logic/tourism.ts";
import { createCitizenProfile } from "../src/logic/citizen-profiles.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", crops: "instant", money: 100000, population: 20 });
  return game;
}
const audience = (stations) => ({
  placed: stations.map((station, id) => ({ id, x: 0, z: 0, ...station })),
  buildingOperation: stations.map(() => 1), buildingSkill: stations.map(() => 0), leader: null,
});

test("every policy set has unique options and defaults to its first", () => {
  for (const [type, set] of Object.entries(buildingPolicies)) {
    assert.equal(new Set(set.options.map((option) => option.id)).size, set.options.length, type);
    assert.equal(policyOf({ type }).id, set.options[0].id);
  }
  assert.equal(policyOf({ type: "farm" }), null);
});

test("policies are checked, take effect, and survive saves", () => {
  const game = island();
  assert.ok(game.place("clinic", -40, 140));
  const clinic = game.getSnapshot().placed.at(-1);
  assert.match(game.setBuildingPolicy(clinic.id, "opera"), /Unknown/);
  assert.match(game.setBuildingPolicy(game.getSnapshot().placed[1].id, "opera"), /no policy/);
  assert.equal(game.setBuildingPolicy(clinic.id, "preventive"), null);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.equal(loaded.getSnapshot().placed.at(-1).policy, "preventive");
  assert.equal(loaded.setBuildingPolicy(clinic.id, "general"), null);
  assert.equal("policy" in loaded.getSnapshot().placed.at(-1), false, "the default is not stored");
  const save = JSON.parse(JSON.stringify(game.createSave()));
  save.state.placed.at(-1).policy = "opera";
  assert.throws(() => new GameState().restoreSave(save), /fit their building/);
});

test("stations reach nearby homes, fade with distance, and do not stack", () => {
  const one = programsAt(audience([{ type: "radio-station" }]), 10, 0);
  const two = programsAt(audience([{ type: "radio-station" }, { type: "radio-station" }]), 10, 0);
  assert.deepEqual(one, two);
  assert.equal(mediaRespect(one), 9);
  assert.deepEqual(programsAt(audience([{ type: "radio-station" }]), 400, 0), {});
  const free = programsAt(audience([{ type: "tv-station", policy: "world-news" }, { type: "newspaper" }]), 0, 0);
  assert.equal(mediaLiberty(free), 45);
  const charming = { ...audience([{ type: "tv-station" }]), leader: { background: "planter", rise: "heir", traits: ["charismatic"], flaws: [] } };
  assert.ok(mediaRespect(programsAt(charming, 0, 0)) > 13);
});

test("programs charge only the people who watch them", () => {
  const month = 1950 * 12;
  const child = { ...createCitizenProfile(1, month, "Overseas"), bornAt: month - 10 * 12 };
  const graduate = createCitizenProfile(2, month, "Overseas", "college");
  assert.equal(programFee("pop-parade", child, 1, month), 2);
  assert.equal(programFee("opera", child, 1, month), 0);
  assert.equal(programFee("opera", graduate, 2, month), 4);
  assert.equal(programFee("wrestling", graduate, 2, month), 0);
  const state = island().getSnapshot();
  assert.equal(mediaIncome(state, month), 0);
  assert.equal(classroomChance(state, state.citizenIds[0]), 0);
});

test("censored outlets do not raise liberty, elite training costs some, and gas burns cleaner", () => {
  const rate = (building) => calculateIsland({ placed: [building], population: 20, buildingStaffing: [1], jobs: 20, educated: { highSchool: 0, college: 0 }, money: 0, superpowers: { us: 50, ussr: 50 }, food: 20 });
  assert.equal(rate({ type: "radio-station", x: 0, z: 0, policy: "open-mic" }).ratings.liberty - rate({ type: "radio-station", x: 0, z: 0 }).ratings.liberty, 5);
  const standard = rate({ type: "police-station", x: 0, z: 0 });
  const elite = rate({ type: "police-station", x: 0, z: 0, policy: "elite" });
  assert.ok(elite.ratings.crime < standard.ratings.crime && elite.ratings.liberty < standard.ratings.liberty);
  const litter = rate({ type: "house", x: 0, z: 0 }).pollution;
  assert.ok(Math.abs(rate({ type: "electric-power-plant", x: 0, z: 0, policy: "gas" }).pollution - litter - 4) < 1e-9);
});

test("clinics cover people under their policy", () => {
  const state = { placed: [{ type: "clinic", x: 0, z: 0, policy: "maternity" }], buildingOperation: [0.5], population: 96 };
  assert.equal(careCoverage(state, "maternity"), 0.5);
  assert.equal(careCoverage(state, "preventive"), 0);
});

test("graduates resent unskilled work, and offices can favor the skilled", () => {
  assert.equal(mismatchPenalty("college", { type: "farm" }), mismatchLoss);
  assert.equal(mismatchPenalty("college", { type: "church" }), 0);
  assert.equal(mismatchPenalty("high-school", { type: "farm" }), 0);
  assert.equal(skilledEducation({ placed: [{ type: "bank" }] }, 0.1), "college");
  assert.equal(skilledEducation({ placed: [{ type: "farm" }] }, 0.1), "none");
});

test("freight docks land no tourists; first class brings wealthier ones who pay a fee", () => {
  const visit = (gateway, policy) => {
    let id = 1;
    const placed = [{ id: 1, type: gateway, x: 0, z: 0, policy }, { id: 2, type: "luxury-hotel", x: 50, z: 0 }, { id: 3, type: "hotel", x: 90, z: 0 }, { id: 4, type: "cheap-motel", x: 90, z: 60 }];
    return advanceTourism({ placed, buildingOperation: [1, 1, 1, 1], ratings: { tourism: 100 }, modifiers: {}, visitors: [], tourismCredit: 10, tourismReputation: 60 }, 24000, () => id++);
  };
  assert.equal(visit("dock", "freight").visitors.length, 0);
  assert.ok(visit("dock").visitors.length > 0);
  const luxury = (month) => month.visitors.filter((tourist) => tourist.touristClass === "luxury").length / month.visitors.length;
  const first = visit("airport", "first-class");
  assert.ok(luxury(first) > luxury(visit("airport")));
  assert.equal(first.receipts[1], first.visitors.length * 20);
});
