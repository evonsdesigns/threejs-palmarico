import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { currentMonthIndex } from "../src/logic/edicts.ts";
import { calmMonths } from "../src/logic/weather.ts";
import { dilemmaKinds, dilemmas, newDilemma, outcomeText, quietMonths, replyMonths } from "../src/logic/dilemmas.ts";

const founded = 1950 * 12;

function island(weatherSeed = 1, money = 50000) {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "farm", x: 70, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life: "adults", population: 30, money, weatherSeed });
  game.setSimulationModifiers({ populationGrowthMultiplier: 0 });
  return game;
}
const ask = (game, kind, buildingId = null) => game.update({ dilemma: { kind, until: currentMonthIndex(game.getSnapshot()) + replyMonths, buildingId } });
const events = (game) => { const { ledger, ledgerHistory } = game.getSnapshot(); return [ledger, ...ledgerHistory].reduce((sum, month) => sum + (month.entries.events ?? 0), 0); };

test("the second answer is always free, and every answer says what it does", () => {
  for (const kind of dilemmaKinds) {
    const [first, second] = dilemmas[kind].outcomes(40);
    assert.ok((second.money ?? 0) >= 0, kind);
    for (const outcome of [first, second]) {
      assert.ok(outcomeText(outcome), `${kind}: ${outcome.label}`);
      const lasting = ["approval", "crime", "tourism", "work", "output"].some((key) => outcome[key] !== undefined);
      assert.equal(lasting, outcome.months !== undefined, `${kind}: ${outcome.label} lasts a stated time`);
    }
  }
  assert.equal(outcomeText({ label: "", money: -600, months: 6, approval: 3 }), "−$600 · approval +3 for 6 months");
});

test("letters spare the first year, keep their distance, do not repeat soon and need a seed", () => {
  let letters = 0;
  for (let seed = 1; seed <= 60; seed++) {
    const state = { ...island(seed).getSnapshot(), dilemmaLog: [] };
    for (let month = founded; month < founded + 240; month++) {
      const letter = newDilemma(state, month);
      if (!letter) continue;
      letters++;
      assert.ok(month >= founded + calmMonths);
      const last = state.dilemmaLog.at(-1);
      if (last) assert.ok(month - last.month >= quietMonths);
      assert.ok(!state.dilemmaLog.slice(-6).some((entry) => entry.kind === letter.kind));
      assert.notEqual(letter.kind, "cave-in", "there is no mine");
      state.dilemmaLog = [...state.dilemmaLog, { kind: letter.kind, choice: 1, month }];
    }
  }
  assert.ok(letters / 60 > 5 && letters / 60 < 14, `${letters / 60} letters in 20 years`);
  assert.equal(newDilemma({ ...island().getSnapshot(), weatherSeed: null }, founded + 100), null);
  const storm = { ...island().getSnapshot(), weather: { kind: "hurricane", startsAt: founded, until: founded + 2, struck: true } };
  assert.equal(newDilemma(storm, founded + 1).kind, "relief", "relief follows a hurricane");
});

test("answers pay, please and fade, and the books balance", () => {
  const game = island();
  const before = game.getSnapshot();
  ask(game, "festival");
  assert.equal(game.answerDilemma(0), null);
  const after = game.getSnapshot();
  assert.equal(after.money, before.money - 15 * 30);
  assert.equal(events(game), -15 * 30);
  assert.equal(after.modifiers.approvalModifier, before.modifiers.approvalModifier + 6);
  assert.equal(after.dilemma, null);
  assert.equal(game.answerDilemma(0), "There is nothing to answer.");
  for (let month = 0; month < 10; month++) { game.update({ dilemma: null }); game.advanceMonth(); }
  const later = game.getSnapshot();
  assert.ok(!later.gameOver);
  assert.ok(later.ledgerHistory.every((month) => !month.entries.other), "nothing unexplained");
});

test("an unanswered letter lapses, and one that cannot be paid for stays open", () => {
  const game = island(1, 100);
  ask(game, "blight");
  assert.match(game.answerDilemma(0), /costs \$900/);
  assert.ok(game.getSnapshot().dilemma);
  for (let month = 0; month < replyMonths; month++) game.advanceMonth();
  const state = game.getSnapshot();
  assert.deepEqual([state.dilemma, state.dilemmaLog.at(-1).kind, state.dilemmaLog.at(-1).choice], [null, "blight", 1]);
  game.update({ weather: null });
  game.setSimulationModifiers({ populationGrowthMultiplier: 0 });
  assert.equal(game.getSnapshot().modifiers.outputMultipliers.farm, 0.65);
});

test("letters touch ships, settlers, Swiss accounts and relations, and survive a save", () => {
  const game = island();
  const before = game.getSnapshot();
  ask(game, "refugees"); game.answerDilemma(0);
  assert.equal(game.getSnapshot().immigrationCredit, before.immigrationCredit + 6);
  ask(game, "dockers", before.placed[3].id); game.answerDilemma(1);
  assert.ok(game.getSnapshot().nextFreighterAt > before.nextFreighterAt);
  ask(game, "smugglers"); game.answerDilemma(0);
  assert.equal(game.getSnapshot().slushFund, before.slushFund + 1500);
  ask(game, "listening-post"); game.answerDilemma(0);
  assert.equal(game.getSnapshot().superpowers.ussr, before.superpowers.ussr - 12);
  ask(game, "film");
  const loaded = new GameState();
  loaded.restoreSave(JSON.parse(JSON.stringify(game.createSave())));
  assert.deepEqual(loaded.getSnapshot().dilemma, game.getSnapshot().dilemma);
  assert.deepEqual(loaded.getSnapshot().dilemmaLog, game.getSnapshot().dilemmaLog);
  assert.equal(loaded.getSnapshot().modifiers.crimeModifier, game.getSnapshot().modifiers.crimeModifier);
});
