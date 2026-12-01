import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { constructionCrews } from "../src/logic/construction.ts";
import { buildingStatus } from "../src/logic/building-status.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "sites", life: "adults", money: 100000 });
  assert.ok(game.place("market", 0, 90));
  const index = game.getSnapshot().placed.length - 1;
  return { game, index, id: game.getSnapshot().placed[index].id };
}

test("builders skip a site nobody can walk to, and the site says why", () => {
  const { game, index, id } = island();
  assert.ok((constructionCrews(game.getSnapshot()).laborers.get(id) ?? 0) > 0, "a reachable site gets a crew");
  game.reportUnreachable(id);
  const state = game.getSnapshot();
  assert.deepEqual(state.unreachableBuildings, [id]);
  assert.equal(constructionCrews(state).laborers.get(id) ?? 0, 0, "no crew is sent to finish it from afar");
  assert.match(state.notice, /cannot reach the Market site/);
  const status = buildingStatus(state, index);
  assert.ok(status.issues.some((issue) => issue.label === "Builders can't reach it" && /road/.test(issue.fix)));
  game.reportUnreachable(id);
  assert.equal(game.getSnapshot().unreachableBuildings.length, 1, "reported once");
});

test("a changed map lets everyone try again, and the list is never saved", () => {
  const { game, id } = island();
  game.reportUnreachable(id);
  const save = game.createSave();
  assert.equal("unreachableBuildings" in save.state, false);
  const loaded = new GameState();
  loaded.restoreSave(save);
  assert.deepEqual(loaded.getSnapshot().unreachableBuildings, []);
  game.clearUnreachable();
  assert.deepEqual(game.getSnapshot().unreachableBuildings, []);
  assert.ok((constructionCrews(game.getSnapshot()).laborers.get(id) ?? 0) > 0);
});
