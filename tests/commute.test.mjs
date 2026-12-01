import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { commutePenalty, commuteTiles, citizenJobSatisfaction, freeCommuteTiles, maxCommutePenalty } from "../src/logic/employment.ts";

test("short walks are free; long commutes cost job satisfaction up to a cap", () => {
  assert.equal(commutePenalty(null), 0);
  assert.equal(commutePenalty(freeCommuteTiles), 0);
  assert.equal(commutePenalty(freeCommuteTiles + 10), 5);
  assert.equal(commutePenalty(500), maxCommutePenalty);
});

test("only citizens with a real home have a commute, and it lowers their job satisfaction", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", crops: "instant", money: 100000 });
  const before = game.getSnapshot();
  const worker = before.citizenIds.find((id) => before.citizenWorkplaces[id] !== null);
  assert.equal(commuteTiles(before, worker), null, "sleeping at the palace is not a commute");
  const satisfaction = citizenJobSatisfaction(before, worker);
  // A home far from every workplace.
  game.addShack(-300, -300);
  for (let spot = 1; game.shelterShortfall() > 0; spot++) game.addShack(-300 + spot * 8, -310);
  const after = game.getSnapshot();
  const tiles = commuteTiles(after, worker);
  assert.ok(tiles !== null && tiles > freeCommuteTiles, `commute ${tiles}`);
  assert.equal(citizenJobSatisfaction(after, worker), Math.max(0, satisfaction - commutePenalty(tiles)));
});
