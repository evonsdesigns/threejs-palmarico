import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { canStudy, citizenIntelligence, suitedTo } from "../src/logic/aptitude.ts";
import { cabaretCheer, cabaretSatisfaction } from "../src/logic/employment.ts";
import { isFemale } from "../src/logic/households.ts";
import { basePollution } from "../src/logic/pollution.ts";
import { siteYield } from "../src/logic/resources.ts";
import { advanceInventory, dockingFee } from "../src/logic/inventory.ts";

const ids = Array.from({ length: 600 }, (_, index) => index + 1);

function island(population = 24) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", money: 200000, population });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0 });
  return game;
}
const staffOf = (state, id) => state.citizenIds.filter((citizen) => state.citizenWorkplaces[citizen] === id);

test("only women are showgirls and only devout men are priests", () => {
  assert.ok(ids.filter((id) => suitedTo(id, "cabaret")).every(isFemale));
  const priests = ids.filter((id) => suitedTo(id, "church"));
  assert.ok(priests.length > 150 && !priests.some(isFemale));
  assert.ok(priests.length < ids.filter((id) => !isFemale(id)).length, "some men lack the calling");

  const game = island();
  assert.equal(game.place("bungalow", 60, 60), true);
  assert.equal(game.place("cabaret", 0, 60), true);
  const cabaret = game.getSnapshot().placed.at(-1);
  assert.equal(game.setBuildingWage(cabaret.id, 20), null);
  const dancers = staffOf(game.getSnapshot(), cabaret.id);
  assert.equal(dancers.length, 3);
  assert.ok(dancers.every(isFemale));
});

test("a priest recruited overseas is one who can preach", () => {
  const game = island();
  assert.equal(game.place("church", 0, 60), true);
  const church = game.getSnapshot().placed.at(-1);
  const before = new Set(staffOf(game.getSnapshot(), church.id));
  let hires = 0;
  while (game.recruitmentUnavailableReason(church.id) === null) assert.equal(game.recruitEducatedWorker(church.id, 500 + hires++ * 100), null);
  assert.equal(hires, 4 - before.size);
  game.advanceMonth();
  const staff = staffOf(game.getSnapshot(), church.id);
  assert.equal(staff.length, 4);
  assert.ok(staff.every((id) => suitedTo(id, "church")));
});

test("schools take only the bright enough, and graduates always were", () => {
  const dull = ids.find((id) => citizenIntelligence(id) === 0);
  const slow = ids.find((id) => citizenIntelligence(id) === 1);
  const average = ids.find((id) => citizenIntelligence(id) === 2);
  assert.deepEqual([dull, slow, average].map((id) => canStudy(id, "none", "high-school")), [false, true, true]);
  assert.deepEqual([slow, average].map((id) => canStudy(id, "none", "college")), [false, true]);
  assert.equal(citizenIntelligence(dull, "college"), 2);
});

test("an open cabaret cheers soldiers most, then other working men", () => {
  const man = ids.find((id) => !isFemale(id));
  const woman = ids.find(isFemale);
  const open = { placed: [{ type: "cabaret" }], buildingOperation: [1] };
  assert.equal(cabaretSatisfaction(open, man, "guard-station"), cabaretCheer.soldiers);
  assert.equal(cabaretSatisfaction(open, man, "farm"), cabaretCheer.men);
  assert.equal(cabaretSatisfaction(open, woman, "farm"), 0);
  assert.equal(cabaretSatisfaction({ ...open, buildingOperation: [0] }, man, "guard-station"), 0);
});

test("wharves foul the water unless told to clean up", () => {
  assert.ok(basePollution({ type: "fishermans-wharf" }) > 0);
  assert.equal(basePollution({ type: "fishermans-wharf", policy: "clean-waste" }), 0);
});

test("trees left in the fields cut a harvest", () => {
  const farm = { type: "farm", crop: "corn", soil: { corn: 0.5 } };
  assert.equal(siteYield(farm, 0), 1);
  assert.equal(siteYield({ ...farm, fieldTrees: 0.25 }, 0), 0.75);
});

test("each freighter that calls pays the docking fee, and it shows in the books", () => {
  const game = island();
  const dock = game.getSnapshot().placed.findIndex((building) => building.type === "dock");
  assert.ok(game.getSnapshot().buildingOperation[dock] > 0);
  assert.equal(advanceInventory(game.getSnapshot(), game.getSnapshot().nextFreighterAt).dockingFees, dockingFee);
  let paid = 0;
  for (let month = 0; month < 6; month++) {
    game.advanceMonth();
    paid += game.getSnapshot().ledgerHistory.at(-1).entries.docking ?? 0;
    assert.equal(game.getSnapshot().ledgerHistory.at(-1).entries.other ?? 0, 0);
  }
  assert.ok(paid >= dockingFee);
});

test("the founders include enough graduates to open the first church and school, whatever their number", async () => {
  const { founderEducation, suitedTo } = await import("../src/logic/aptitude.ts");
  const { startingPopulations } = await import("../src/logic/setup.ts");
  const { GameState } = await import("../src/logic/game.ts");
  for (const population of startingPopulations) {
    const ids = Array.from({ length: population }, (_, index) => index + 1);
    const schooling = founderEducation(ids);
    const with_ = (level) => ids.filter((id) => schooling[id] === level);
    assert.ok(with_("college").length >= 1);
    assert.ok(with_("high-school").filter((id) => suitedTo(id, "church")).length >= Math.min(2, ids.filter((id) => suitedTo(id, "church")).length), "priests among them");
    assert.ok(with_("none").length >= population / 2, "most founders never went to school");
    const game = new GameState();
    game.initializeIsland([{ type: "palace", x: 0, z: 0 }, { type: "farm", x: 60, z: 0 }], { construction: "instant", population, money: 100000 });
    assert.equal(game.place("church", 0, 60), true);
    assert.equal(game.place("bank", 0, 100), true);
    game.advanceMonth();
    const state = game.getSnapshot();
    for (const type of ["church", "bank"]) {
      const site = state.placed.find((building) => building.type === type);
      assert.ok(state.citizenIds.some((id) => state.citizenWorkplaces[id] === site.id), `${type} opens with ${population} founders`);
    }
  }
});
