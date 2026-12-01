import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState, noticeLogLength } from "../src/logic/game.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", crops: "instant", money: 100000 });
  return game;
}

test("notices are kept in a dated history, skipping placement prompts and repeats", () => {
  const game = island();
  const start = game.getSnapshot().noticeLog.length;
  game.notify("Freighter exports: 2 corn for $100.");
  game.notify("Freighter exports: 2 corn for $100.");
  game.select("house");
  game.select(null);
  game.notify("A strike has begun.");
  const log = game.getSnapshot().noticeLog.slice(start);
  assert.deepEqual(log.map((entry) => entry.text), ["Freighter exports: 2 corn for $100.", "A strike has begun."]);
  assert.equal(typeof log[0].month, "number");
});

test("the history keeps the most recent notices and is not saved", () => {
  const game = island();
  for (let i = 0; i < noticeLogLength + 10; i++) game.notify(`Notice ${i}`);
  const log = game.getSnapshot().noticeLog;
  assert.equal(log.length, noticeLogLength);
  assert.equal(log.at(-1).text, `Notice ${noticeLogLength + 9}`);
  game.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.deepEqual(game.getSnapshot().noticeLog, []);
});
