import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { advice, adviserVoice } from "../src/sound/advisor.ts";

const calm = new GameState().getSnapshot();
const famine = { ...calm, foodReport: { ...calm.foodReport, famine: true } };

test("the adviser speaks up when trouble starts, and reminds El Presidente twice a year while it lasts", () => {
  assert.equal(advice(calm, calm), null);
  assert.equal(advice(calm, { ...calm }), null);
  assert.equal(advice(calm, famine), "El Presidente, the people, they starve!");
  const at = (month) => ({ ...famine, year: 1952, month });
  const heard = Array.from({ length: 11 }, (_, index) => advice(at(index + 1), at(index + 2)));
  assert.equal(heard.filter(Boolean).length, 1);
  assert.match(advice({ ...calm, money: 5 }, { ...calm, money: -5 }), /treasury/);
});

test("the gravest news comes first, and refusals are not taken lightly", () => {
  const petition = { ...calm, election: { phase: "petition", votingAt: 99, opponentId: null, conduct: null, intimidated: false } };
  assert.match(advice(calm, petition), /want an election/);
  assert.match(advice({ ...calm, electionRefusals: 1 }, { ...petition, electionRefusals: 1 }), /would not refuse/);
  assert.match(advice(petition, { ...calm, electionRefusals: 1 }), /angry/);
  assert.match(advice(calm, { ...famine, battle: { kind: "overthrow" } }), /palace/);
  assert.match(advice(calm, { ...famine, gameOver: "Overthrown." }), /boat/);
});

test("he has a Latin American man's voice where there is one, and never an English one by mistake", () => {
  const voice = (name, lang) => ({ name, lang });
  assert.equal(adviserVoice([voice("Samantha", "en-US"), voice("Paulina", "es-MX"), voice("Juan", "es_MX"), voice("Jorge", "es-ES")]).name, "Juan");
  assert.equal(adviserVoice([voice("Samantha", "en-US"), voice("M\u00f3nica", "es-ES"), voice("Paulina", "es-MX")]).name, "Paulina");
  assert.equal(adviserVoice([voice("Samantha", "en-US")]), null);
});
