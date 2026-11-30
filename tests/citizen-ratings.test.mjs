import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { citizenStatus } from "../src/logic/citizens.ts";
import { citizenRating, citizenRatingIds, citizenRatings, pleasedAt, ratingColor, ratingSummary, unhappyBelow } from "../src/logic/citizen-ratings.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", crops: "instant", money: 100000 });
  return game;
}

test("each rating reads the citizen's own happiness, respect or factor satisfaction", () => {
  const game = island();
  const state = game.getSnapshot();
  const id = state.citizenIds[0];
  const status = citizenStatus(state, id);
  assert.equal(citizenRating(state, id, "happiness"), status.happiness);
  assert.equal(citizenRating(state, id, "respect"), status.respect);
  assert.equal(citizenRating(state, id, "food"), status.satisfaction.food);
  assert.equal(citizenRating(state, 99999, "food"), null, "departed citizens are not rated");
  for (const rating of citizenRatingIds) {
    for (const value of citizenRatings(state, rating).values()) assert.ok(value === null || (value >= 0 && value <= 100), rating);
  }
});

test("the summary sorts citizens into pleased, middling and unhappy, least pleased first", () => {
  const game = island();
  const state = game.getSnapshot();
  for (const rating of citizenRatingIds) {
    const summary = ratingSummary(state, rating);
    assert.equal(summary.pleased + summary.neutral + summary.unhappy, summary.rated, rating);
    assert.equal(summary.lowest.length, summary.rated);
    for (let i = 1; i < summary.lowest.length; i++) assert.ok(summary.lowest[i - 1].value <= summary.lowest[i].value);
    assert.equal(summary.unhappy, summary.lowest.filter((entry) => entry.value < unhappyBelow).length);
    assert.equal(summary.pleased, summary.lowest.filter((entry) => entry.value >= pleasedAt).length);
  }
});

test("arrows run from red through yellow to green", () => {
  const channels = (color) => [color >> 16, (color >> 8) & 0xff, color & 0xff];
  const [r0, g0] = channels(ratingColor(0));
  const [r50, g50] = channels(ratingColor(50));
  const [r100, g100] = channels(ratingColor(100));
  assert.ok(r0 > g0, "low is red");
  assert.ok(r50 > 150 && g50 > 150, "middle is yellow");
  assert.ok(g100 > r100, "high is green");
  assert.equal(ratingColor(-10), ratingColor(0));
  assert.equal(ratingColor(140), ratingColor(100));
});

test("choosing a rating is view state and is not saved", () => {
  const game = island();
  game.setCitizenRating("housing");
  assert.equal(game.getSnapshot().citizenRating, "housing");
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.equal(loaded.getSnapshot().citizenRating, null);
  game.setCitizenRating(null);
  assert.equal(game.getSnapshot().citizenRating, null);
});
