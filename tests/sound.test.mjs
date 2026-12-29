import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { ambience, calls, cuesBetween } from "../src/sound/cues.ts";

const around = { sea: 0, trees: 0, people: 0, protesters: 0, daylight: 1, rain: 0, wind: 0, plane: 0, zoom: 1 };
const names = (before, after) => cuesBetween(before, after).map(({ cue }) => cue);

function island(construction = "instant") {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction, money: 100000 });
  return game;
}

test("building, finishing and losing a building are each heard where they happen", () => {
  const game = island("sites");
  const start = game.getSnapshot();
  assert.deepEqual(cuesBetween(start, start), []);
  assert.ok(game.place("pub", 0, -60));
  const placed = game.getSnapshot();
  assert.deepEqual(cuesBetween(start, placed).filter(({ cue }) => cue === "place"), [{ cue: "place", x: 0, z: -60 }]);
  const pub = placed.placed.at(-1);
  const { underConstruction: _, ...finished } = pub;
  const built = { ...placed, placed: placed.placed.map((building) => building === pub ? finished : building) };
  assert.deepEqual(names(placed, built), ["built"]);
  assert.deepEqual(names(built, { ...built, placed: built.placed.filter((building) => building !== finished) }), ["crumble"]);
});

test("citizens' shacks go up quietly but come down with a crash", () => {
  const game = island();
  const before = game.getSnapshot();
  game.addShack(0, 60);
  const after = game.getSnapshot();
  assert.ok(!names(before, after).includes("place"));
  const flattened = { ...after, placed: after.placed.map((building) => building.type === "shack" ? { ...building, type: "rubble" } : building) };
  assert.deepEqual(names(after, flattened), ["crumble"]);
});

test("danger, elections and the end of a reign drown out the notice chime", () => {
  const state = island().getSnapshot();
  const told = { ...state, noticeLog: [...state.noticeLog, { month: 1, text: "News" }] };
  assert.deepEqual(names(state, told), ["notice"]);
  assert.deepEqual(names(state, { ...told, weather: { kind: "hurricane", startsAt: 2, until: 4, struck: false } }), ["alarm"]);
  assert.deepEqual(names(state, { ...told, lastElectionResult: { heldAt: 9, won: true } }), ["fanfare"]);
  assert.deepEqual(names(state, { ...told, lastElectionResult: { heldAt: 9, won: false }, gameOver: "Voted out" }), ["dirge"]);
});

test("steady sounds follow the view and stay between silence and full", () => {
  assert.deepEqual(ambience({ ...around, zoom: 2 }), { sea: 0, rain: 0, wind: 0, crowd: 0, plane: 0 });
  assert.ok(ambience({ ...around, sea: 0.5 }).sea > 0);
  assert.ok(ambience({ ...around, people: 20 }).crowd > ambience({ ...around, people: 20, rain: 1 }).crowd);
  for (const level of Object.values(ambience({ sea: 1, trees: 900, people: 900, protesters: 90, daylight: 1, rain: 1, wind: 1, plane: 1, zoom: 4 }))) assert.ok(level <= 1);
});

test("birds sing by day, frogs and crickets by night, and none in a hurricane", () => {
  const wood = { ...around, trees: 80 };
  const day = calls(wood);
  const night = calls({ ...wood, daylight: 0 });
  assert.ok(day.bird > 0 && !day.coqui && !day.cricket);
  assert.ok(!night.bird && night.coqui > 0 && night.cricket > 0);
  for (const daylight of [0, 1]) for (const rate of Object.values(calls({ ...wood, daylight, rain: 1, wind: 1, sea: 1 }))) assert.equal(rate, 0);
});
