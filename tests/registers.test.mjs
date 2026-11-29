import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { columnAverage, registerColumns, registerRows, sortRegister } from "../src/logic/registers.ts";

function island() {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", money: 100000 });
  game.place("tenement", 0, 60);
  return game;
}

test("every citizen and building gets a row with every column", () => {
  const state = island().getSnapshot();
  const citizens = registerRows(state, "citizens");
  assert.equal(citizens.length, state.citizenIds.length);
  assert.deepEqual(citizens.map((row) => row.id), state.citizenIds);
  for (const row of citizens) for (const column of registerColumns.citizens) assert.ok(column.key in row.cells, column.key);
  assert.ok(citizens.every((row) => row.cells.name === state.citizenProfiles[row.id].name));
  const buildingRows = registerRows(state, "buildings");
  assert.equal(buildingRows.length, state.placed.length);
  assert.ok(buildingRows.some((row) => row.cells.name === "Tenement"));
  for (const row of buildingRows) assert.equal(row.cells.profit, row.cells.income - row.cells.costs);
  const farm = state.placed.findIndex((building) => building.type === "farm");
  const farmWorkers = state.citizenIds.filter((id) => state.citizenWorkplaces[id] === state.placed[farm].id).length;
  assert.equal(buildingRows.find((row) => row.id === farm).cells.workers, farmWorkers);
  assert.deepEqual(registerRows(state, "tourists"), []);
});

test("rows sort by text or number in either direction and filter by every word", () => {
  const rows = [
    { id: 1, cells: { name: "Ana Cruz", job: "Farm", cash: 30 } },
    { id: 2, cells: { name: "Luis Vega", job: "Dock", cash: 5 } },
    { id: 3, cells: { name: "Bea Cruz", job: "Farm", cash: 90 } },
  ];
  assert.deepEqual(sortRegister(rows, "name", false).map((row) => row.id), [1, 3, 2]);
  assert.deepEqual(sortRegister(rows, "cash", true).map((row) => row.id), [3, 1, 2]);
  assert.deepEqual(sortRegister(rows, "cash", false, "cruz farm").map((row) => row.id), [1, 3]);
  assert.deepEqual(sortRegister(rows, "cash", false, "nobody"), []);
  assert.equal(rows[0].id, 1, "sorting does not mutate the input");
  assert.equal(columnAverage(rows, "cash"), 125 / 3);
  assert.equal(columnAverage(rows, "name"), null);
});
