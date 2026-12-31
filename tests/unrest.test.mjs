import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { advanceUnrest, calmUnrest, patientMonths, raidLoot, rebelRecruits, rebelsCaptured, strikeProductivity } from "../src/logic/unrest.ts";

function island(approval) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", money: 50000 });
  game.setSimulationModifiers({ approvalModifier: approval, populationGrowthMultiplier: 0 });
  return game;
}

test("strike pressure builds with widespread unhappiness, strikes at 100, and fades when people are content", () => {
  let unrest = calmUnrest;
  const input = { unhappy: 0.8, militaristRespect: 60, military: 0, month: 1960 * 12, protestModifier: 0 };
  const warned = [];
  let strike = null;
  for (let step = 0; step < 3 && !strike; step++) {
    const result = advanceUnrest(unrest, { ...input, month: input.month + step });
    warned.push(...result.warnings);
    unrest = result.unrest;
    if (result.strikeStarted) strike = unrest.strikeUntil;
  }
  assert.ok(warned.some((warning) => /general strike/.test(warning)), "a warning comes first");
  assert.ok(strike !== null, "the strike breaks out");
  assert.equal(unrest.protest, 0, "pressure resets once the strike begins");
  assert.equal(advanceUnrest({ ...unrest, protest: 40 }, { ...input, unhappy: 0.1 }).unrest.protest, 25);
});

test("settlers give a new island three years before they protest", () => {
  const input = { unhappy: 1, militaristRespect: 60, military: 0, protestModifier: 0 };
  const start = 1950 * 12;
  assert.equal(advanceUnrest(calmUnrest, { ...input, month: start + patientMonths - 1 }).unrest.protest, 0);
  assert.ok(advanceUnrest(calmUnrest, { ...input, month: start + patientMonths }).unrest.protest > 0);
});

test("coups build only while militarists are unhappy and an army exists, with warnings before they strike", () => {
  let unrest = calmUnrest;
  const warnings = [];
  let struck = false;
  for (let month = 0; month < 12 && !struck; month++) {
    const result = advanceUnrest(unrest, { unhappy: 0, militaristRespect: 10, military: 6, month, protestModifier: 0 });
    warnings.push(...result.warnings);
    unrest = result.unrest;
    struck = result.coupStruck;
  }
  assert.ok(struck);
  assert.equal(warnings.filter((warning) => /officers/.test(warning)).length, 2, "rumors, then open plotting");
  assert.equal(advanceUnrest(calmUnrest, { unhappy: 0, militaristRespect: 10, military: 0, month: 0, protestModifier: 0 }).unrest.coup, 0, "no army, no coup");
  assert.equal(advanceUnrest({ ...calmUnrest, coup: 30 }, { unhappy: 0, militaristRespect: 50, military: 6, month: 0, protestModifier: 0 }).unrest.coup, 20);
});

test("raids need rebels to outnumber soldiers; captures scale with security forces", () => {
  assert.equal(raidLoot(3, 5, 1000), 0);
  assert.equal(raidLoot(8, 5, 1000), 300);
  assert.equal(raidLoot(8, 0, 20), 20, "raids cannot take more than the treasury holds");
  assert.equal(rebelsCaptured(5, 6, 6), 2);
  assert.equal(rebelsCaptured(1, 30, 0), 1);
});

test("the miserable take up arms and leave town; the content stay; amnesty brings them home", () => {
  assert.deepEqual(rebelRecruits(island(100).getSnapshot(), 100, 1), [], "content citizens never join");
  const game = island(-200);
  const before = game.getSnapshot().population;
  for (let month = 0; month < 18 && !game.getSnapshot().rebelBand.length; month++) game.advanceMonth();
  let state = game.getSnapshot();
  assert.ok(state.rebelBand.length > 0, "someone joined the rebels");
  assert.equal(state.rebels, state.rebelBand.length);
  for (const rebel of state.rebelBand) assert.ok(!state.citizenIds.includes(rebel.citizenId), "rebels leave the town");
  assert.ok(state.population < before + 1);
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)).state.rebelBand, save.state.rebelBand);
  game.setSimulationModifiers({ approvalModifier: 100, factionAdjustments: { militarists: 100 } });
  assert.equal(game.place("armory", 0, 60), true);
  const band = game.getSnapshot().rebelBand.map((rebel) => rebel.citizenId);
  assert.equal(game.issueEdict("amnesty"), null);
  state = game.getSnapshot();
  assert.deepEqual(state.rebelBand, []);
  assert.equal(state.rebels, 0);
  for (const id of band) assert.ok(state.citizenIds.includes(id), "rebels come home as the same people");
});

test("a general strike cuts productivity while it lasts", () => {
  const game = island(50);
  const save = game.createSave();
  const month = save.state.year * 12 + save.state.month - 1;
  save.state.unrest = { protest: 0, coup: 0, strikeUntil: month + 2 };
  const striking = new GameState();
  striking.restoreSave(save);
  striking.setSimulationModifiers({});
  assert.equal(striking.getSnapshot().modifiers.productivityMultiplier, strikeProductivity);
});

test("amnesty wins back only rebels who can see conditions improved since they fled", () => {
  let game = island(-200);
  for (let month = 0; month < 18 && !game.getSnapshot().rebelBand.length; month++) game.advanceMonth();
  const band = game.getSnapshot().rebelBand;
  assert.ok(band.length > 0);
  assert.ok(band.every((rebel) => typeof rebel.approvalAtJoin === "number"), "each rebel remembers how things were when they fled");
  // Pretend they fled from a golden age: no amount of goodwill now looks like an improvement.
  const remember = (approvalAtJoin) => {
    const save = structuredClone(game.createSave());
    save.state.rebelBand = save.state.rebelBand.map((rebel) => ({ ...rebel, approvalAtJoin }));
    const next = new GameState();
    next.restoreSave(save);
    next.setSimulationModifiers({ approvalModifier: 100, factionAdjustments: { militarists: 100 }, populationGrowthMultiplier: 0 });
    return next;
  };
  game = remember(100);
  assert.equal(game.place("armory", 0, 60), true);
  assert.equal(game.issueEdict("amnesty"), null);
  let state = game.getSnapshot();
  assert.equal(state.rebelBand.length, band.length, "nobody returns while things look no better");
  assert.match(state.notice, /still doubt/);
  // Remembered as worse times, and with Amnesty still in effect, they drift home month by month.
  game = remember(0);
  for (let month = 0; month < 24 && game.getSnapshot().rebelBand.length; month++) game.advanceMonth();
  state = game.getSnapshot();
  assert.ok(state.rebelBand.length < band.length, "better conditions bring rebels home");
  const home = band.filter((rebel) => state.citizenIds.includes(rebel.citizenId));
  assert.ok(home.length > 0);
  for (const rebel of home) assert.equal(state.citizenProfiles[rebel.citizenId].name, rebel.profile.name, "they come home as the same people");
});

test("return chances follow the manual: nothing under 5%, more at 10%, four times more under Amnesty", async () => {
  const { rebelReturnChance, acceptsAmnesty } = await import("../src/logic/unrest.ts");
  const rebel = { citizenId: 1, joinedAt: 0, profile: {}, approvalAtJoin: 40 };
  assert.equal(rebelReturnChance(rebel, 44, false), 0);
  assert.ok(rebelReturnChance(rebel, 50, false) > rebelReturnChance(rebel, 46, false));
  assert.equal(rebelReturnChance(rebel, 46, true), rebelReturnChance(rebel, 46, false) * 4);
  assert.equal(acceptsAmnesty(rebel, 44, 0), false);
  assert.equal(acceptsAmnesty(rebel, 46, 0.2), true);
  assert.equal(acceptsAmnesty(rebel, 46, 0.8), false);
  assert.equal(acceptsAmnesty(rebel, 51, 0.99), true);
});
