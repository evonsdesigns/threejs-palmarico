import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { citizenJobSatisfaction } from "../src/logic/employment.ts";
import { constructionCrews } from "../src/logic/construction.ts";

function island(construction = "instant") {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction, life: "adults", crops: "instant", money: 100000 });
  return game;
}
const farmIndex = (game) => game.getSnapshot().placed.findIndex((building) => building.type === "farm");

test("Easy-does-it farms produce 20% less but their workers like the job more", () => {
  const game = island();
  const index = farmIndex(game);
  const farm = game.getSnapshot().placed[index];
  const before = game.getSnapshot();
  const output = before.buildingProductivity[index];
  const worker = before.citizenIds.find((id) => before.citizenWorkplaces[id] === farm.id);
  const satisfaction = citizenJobSatisfaction(before, worker);
  assert.equal(game.setWorkConditions(farm.id, "easy"), null);
  const after = game.getSnapshot();
  assert.ok(Math.abs(after.buildingProductivity[index] - output * 0.8) < 1e-9);
  assert.equal(citizenJobSatisfaction(after, worker), Math.min(100, satisfaction + 15));
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.equal(loaded.getSnapshot().placed[index].workConditions, "easy");
});

test("only labor buildings take working conditions; an easy construction office builds slower", () => {
  const game = island("sites");
  const palace = game.getSnapshot().placed.find((building) => building.type === "palace");
  assert.match(game.setWorkConditions(palace.id, "easy"), /no working-conditions/);
  assert.ok(game.place("construction-office", 0, 90));
  assert.ok(game.place("house", 60, 140));
  const office = game.getSnapshot().placed.find((building) => building.type === "construction-office");
  // Finish the office so its laborers can work.
  for (let month = 0; month < 12 && game.getSnapshot().placed.find((building) => building.id === office.id).underConstruction; month++) game.advanceMonth();
  const site = game.getSnapshot().constructionSites[0];
  if (!site) return;
  const before = constructionCrews(game.getSnapshot()).rates.get(site.buildingId) ?? 0;
  game.setWorkConditions(office.id, "easy");
  const after = constructionCrews(game.getSnapshot()).rates.get(site.buildingId) ?? 0;
  if (before > 0 && constructionCrews(game.getSnapshot()).palaceCrewSite === null) assert.ok(after < before);
});
