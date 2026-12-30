import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { parseGameSave } from "../src/logic/game-save.ts";
import { currentMonthIndex } from "../src/logic/edicts.ts";
import { buildingStatus } from "../src/logic/building-status.ts";
import { calmMonths, currentWeather, damageOdds, newWeather, repairMonths, stormDamage, weatherKinds } from "../src/logic/weather.ts";
import { weatherLevels } from "../src/scene/weather-effects.ts";

const founded = 1950 * 12;

function island(weatherSeed = 1) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", population: 30, money: 100000, weatherSeed });
  for (let spot = 0; spot < 16; spot++) game.addShack(-40 + (spot % 8) * 12, 60 + Math.floor(spot / 8) * 12);
  for (let index = 0; index < 6; index++) assert.ok(game.place("pub", -120 + index * 30, -60));
  game.setSimulationModifiers({ approvalModifier: 60, populationGrowthMultiplier: 0 });
  return game;
}

const begin = (game, kind, months = 2) => {
  const month = currentMonthIndex(game.getSnapshot());
  game.update({ weather: { kind, startsAt: month, until: month + months, struck: false } });
};
const books = (game) => { const { ledger, ledgerHistory } = game.getSnapshot(); return [ledger, ...ledgerHistory].reduce((sum, month) => sum + (month?.entries.storms ?? 0), 0); };

test("weather keeps to its season, spares the first year, and never comes without a seed", () => {
  const seen = Object.fromEntries(weatherKinds.map((kind) => [kind, 0]));
  let months = 0;
  for (let seed = 1; seed <= 200; seed++) for (let month = founded; month < founded + 240; month++) {
    const weather = newWeather({ weather: null, weatherSeed: seed }, month, founded);
    months++;
    if (!weather) continue;
    seen[weather.kind]++;
    const calendar = month % 12 + 1;
    if (weather.kind !== "rain") assert.ok(month >= founded + calmMonths);
    if (weather.kind === "hurricane") { assert.ok(calendar >= 8 && calendar <= 10); assert.equal(weather.startsAt, month + 1, "seen a month ahead"); }
    if (weather.kind === "storm") assert.ok(calendar >= 6 && calendar <= 11);
    if (weather.kind === "drought") assert.ok(calendar === 12 || calendar <= 4);
  }
  const years = months / 12;
  for (const kind of weatherKinds) assert.ok(seen[kind] > 0, kind);
  assert.ok(seen.hurricane / years < 0.12, "a hurricane is a once-in-a-decade affair");
  assert.ok(seen.rain > seen.storm && seen.storm > seen.hurricane);
  assert.equal(newWeather({ weather: null, weatherSeed: null }, founded + 100, founded), null);
});

test("rain helps the fields and drought withers them, until it passes", () => {
  const farmOutput = (kind) => {
    const game = island();
    if (kind) begin(game, kind);
    return game.effectiveModifiers().outputMultipliers.farm ?? 1;
  };
  assert.equal(farmOutput(null), 1);
  assert.ok(farmOutput("rain") > 1);
  assert.ok(farmOutput("drought") < 1);
  const game = island();
  begin(game, "drought");
  game.advanceMonth();
  assert.ok(game.getSnapshot().modifiers.outputMultipliers.farm < 1);
  game.advanceMonth();
  assert.equal(currentWeather(game.getSnapshot(), currentMonthIndex(game.getSnapshot())), null);
  assert.equal(game.getSnapshot().modifiers.outputMultipliers.farm ?? 1, 1);
});

test("a hurricane flattens shacks, closes workplaces for repairs and is paid for once", () => {
  const game = island();
  begin(game, "hurricane");
  const before = game.getSnapshot();
  const month = currentMonthIndex(before) + 1;
  const toll = stormDamage(before.placed, "hurricane", 1, month);
  assert.ok(toll.shacks.length > 0 && toll.damaged.length > 0);
  assert.ok(toll.damaged.length <= damageOdds.hurricane.most);
  game.advanceMonth();
  const after = game.getSnapshot();
  assert.ok(after.weather.struck);
  for (const id of toll.shacks) assert.equal(after.placed.find((building) => building.id === id).type, "rubble");
  for (const id of toll.damaged) {
    const index = after.placed.findIndex((building) => building.id === id);
    assert.ok(after.placed[index].repairedAt > month);
    assert.equal(after.buildingStaffing[index], 0);
    assert.equal(buildingStatus(after, index).label, "Storm damage");
  }
  assert.ok(!after.placed.some((building) => building.type === "palace" && building.repairedAt !== undefined));
  assert.ok(after.nextFreighterAt >= after.weather.until, "ships stay away");
  const paid = books(game);
  assert.ok(paid < 0);
  for (let count = 0; count < repairMonths; count++) game.advanceMonth();
  assert.equal(books(game), paid);
  assert.ok(game.getSnapshot().placed.every((building) => building.repairedAt === undefined), "repairs finish");
});

test("weather and damage survive saving", () => {
  const game = island();
  begin(game, "hurricane");
  game.advanceMonth();
  const save = parseGameSave(JSON.parse(JSON.stringify(game.createSave())));
  const loaded = new GameState();
  loaded.restoreSave(save);
  assert.deepEqual(loaded.getSnapshot().weather, game.getSnapshot().weather);
  assert.equal(loaded.getSnapshot().weatherSeed, 1);
  // New islands draw seeds up to a billion.
  game.update({ weatherSeed: 999999999 });
  assert.equal(parseGameSave(JSON.parse(JSON.stringify(game.createSave()))).state.weatherSeed, 999999999);
  const damage = (from) => from.getSnapshot().placed.map(({ id, type, repairedAt }) => [id, type, repairedAt]);
  assert.ok(damage(game).some(([, , repairedAt]) => repairedAt !== undefined));
  assert.deepEqual(damage(loaded), damage(game));
});

test("the sky clouds over before a hurricane and is worst when it strikes", () => {
  const at = (weather) => weatherLevels({ weather, year: 1955, month: 9 });
  const month = currentMonthIndex({ year: 1955, month: 9 });
  const coming = at({ kind: "hurricane", startsAt: month + 1, until: month + 3, struck: false });
  const building = at({ kind: "hurricane", startsAt: month, until: month + 2, struck: false });
  const worst = at({ kind: "hurricane", startsAt: month - 1, until: month + 1, struck: true });
  assert.equal(at(null).cloud, 0);
  assert.equal(coming.rain, 0);
  assert.ok(coming.cloud > 0 && building.cloud > coming.cloud && worst.cloud > building.cloud && worst.wind > building.wind);
});

test("loading a save keeps what the weather does to output", () => {
  const game = island();
  begin(game, "drought", 6);
  game.setSimulationModifiers({});
  const before = game.getSnapshot();
  assert.equal(before.modifiers.outputMultipliers.farm, 0.6);
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.deepEqual(loaded.getSnapshot().modifiers.outputMultipliers, before.modifiers.outputMultipliers);
});
