import { test } from "node:test";
import assert from "node:assert/strict";
import { buildingUpkeep, GameState, upkeepScale } from "../src/logic/game.ts";
import { lossMonths, treasuryDrain } from "../src/logic/ledger.ts";
import { bestExportCrop } from "../src/logic/resources.ts";

const scale = (population) => upkeepScale({ population, employmentMode: "individual" });

test("upkeep is cheap in a small town and steps up with every 150 people", () => {
  assert.ok(scale(30) < 1);
  assert.equal(scale(149), scale(1));
  for (const people of [150, 300, 450, 600]) {
    assert.ok(scale(people) > scale(people - 1), `dearer at ${people}`);
    assert.equal(scale(people + 149), scale(people));
  }
  assert.ok(scale(450) > 1, "big islands pay more than the listed price");
  assert.equal(upkeepScale({ population: 900, employmentMode: "pooled" }), 1);
});

test("the books charge the same upkeep the building shows", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", money: 50000 });
  const before = game.getSnapshot().balanceBreakdown.upkeep;
  assert.ok(game.place("tenement", 0, 80));
  const state = game.getSnapshot();
  assert.equal(before - state.balanceBreakdown.upkeep, buildingUpkeep(state.placed.at(-1), upkeepScale(state)));
});

test("steady losses are noticed, but not building costs or a deep treasury", () => {
  const months = (entries) => Array.from({ length: lossMonths }, (_, month) => ({ month, opening: 0, entries }));
  const losing = months({ grant: 100, upkeep: -300, payroll: -150 });
  assert.deepEqual(treasuryDrain(losing, 1000), { loss: 350, cost: "upkeep" });
  assert.equal(treasuryDrain(losing, 100000), null);
  assert.equal(treasuryDrain(losing.slice(1), 1000), null);
  assert.equal(treasuryDrain(months({ grant: 500, upkeep: -300, construction: -5000 }), 1000), null);
});

test("a losing island is told so", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", money: 8300 });
  for (let index = 0; index < 10; index++) assert.ok(game.place("tenement", (index % 5) * 40, 80 + Math.floor(index / 5) * 40));
  for (let month = 0; month < 12; month++) game.advanceMonth();
  assert.ok(game.getSnapshot().noticeLog.some(({ text }) => text.startsWith("The treasury is losing about $")));
});

test("the export farm grows what sells best on its soil", () => {
  assert.equal(bestExportCrop({ corn: 1, tobacco: 0.9, sugar: 0.2, coffee: 0.2 }), "tobacco");
  assert.equal(bestExportCrop({ corn: 1, tobacco: 0.1, sugar: 0.9, coffee: 0.1 }), "sugar");
});
