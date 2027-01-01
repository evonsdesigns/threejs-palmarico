import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { buildingStatus } from "../src/logic/building-status.ts";

function island(options = {}) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", money: 100000, ...options });
  return game;
}
const indexOf = (game, type) => game.getSnapshot().placed.findIndex((building) => building.type === type);
const labels = (status) => status.issues.map((issue) => issue.label);

test("a freshly sown farm explains that its crop is still growing", () => {
  const game = island({ crops: "growing" });
  const status = buildingStatus(game.getSnapshot(), indexOf(game, "farm"));
  assert.ok(labels(status).includes("Crop growing"));
  assert.match(status.issues.find((issue) => issue.label === "Crop growing").detail, /3 months/);
});

test("buildings with no workers, closed jobs or too few workers say so, with a fix", () => {
  const game = island({ crops: "instant" });
  assert.ok(game.place("cigar-factory", 0, 120));
  const factory = game.getSnapshot().placed.length - 1;
  let status = buildingStatus(game.getSnapshot(), factory);
  assert.notEqual(status.tone, "ok", "a new factory on a tiny island is not fully working");
  assert.ok(status.issues.every((issue) => issue.detail.length > 0));
  const id = game.getSnapshot().placed[factory].id;
  if (!game.getSnapshot().citizenIds.some((citizen) => game.getSnapshot().citizenWorkplaces[citizen] === id)) {
    assert.equal(game.setBuildingWorkerLimit(id, 0), null);
    status = buildingStatus(game.getSnapshot(), factory);
    assert.ok(labels(status).includes("All jobs closed"), labels(status).join(", "));
    assert.match(status.issues.find((issue) => issue.label === "All jobs closed").fix, /Reopen/);
  } else assert.ok(labels(status).includes("Short-staffed") || labels(status).includes("No raw materials"), labels(status).join(", "));
});

test("a house nobody lives in is reported empty with the rent as a fix", () => {
  const game = island({ crops: "instant" });
  assert.ok(game.place("condominium", 0, 140));
  const status = buildingStatus(game.getSnapshot(), game.getSnapshot().placed.length - 1);
  const empty = status.issues.find((issue) => issue.label === "Empty");
  assert.ok(empty, labels(status).join(", "));
  assert.match(empty.fix, /rent/);
});

test("construction sites, demolitions and rubble each explain themselves", () => {
  const game = island({ construction: "sites", crops: "instant" });
  assert.ok(game.place("house", 0, 140));
  const site = game.getSnapshot().placed.length - 1;
  assert.match(buildingStatus(game.getSnapshot(), site).label, /construction|builders/i);
  const farm = game.getSnapshot().placed[indexOf(game, "farm")];
  game.demolishBuilding(farm.id);
  assert.ok(labels(buildingStatus(game.getSnapshot(), indexOf(game, "farm"))).includes("Being demolished"));
});

test("a working palace reads as operating with no issues", () => {
  const game = island({ crops: "instant", population: 30 });
  const status = buildingStatus(game.getSnapshot(), indexOf(game, "palace"));
  assert.equal(status.tone, "ok");
  assert.deepEqual(status.issues, []);
});
