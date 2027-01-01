import { test } from "node:test";
import assert from "node:assert/strict";
import { buildings, GameState } from "../src/logic/game.ts";
import { currentMonthIndex } from "../src/logic/edicts.ts";
import { defeatReport, electionSupport, electionVote, eligibleElectionOpponent } from "../src/logic/elections.ts";
import { factionIds } from "../src/logic/island.ts";
import { citizenStatus } from "../src/logic/citizens.ts";
import { isAdult } from "../src/logic/households.ts";

function island() {
  const game = new GameState();
  game.initializeShowcase(buildings.map((building, index) => ({ type: building.id, x: index * 40, z: 0, ...(building.id === "colonial-fort" ? { development: "dungeon" } : {}) })));
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, monthlyIncome: 5000 });
  return game;
}

function advance(game, months) {
  for (let month = 0; month < months; month++) game.advanceMonth();
}

function finish(game, conduct) {
  advance(game, 11);
  assert.equal(game.getSnapshot().election.phase, "ballot");
  assert.equal(game.respondElection(conduct), null);
  game.advanceMonth();
  assert.ok(game.getSnapshot().lastElectionResult);
}

test("a natural petition starts a twelve-month campaign, with a mandatory ballot decision exactly one month before polling", () => {
  const game = island();
  advance(game, 35);
  assert.equal(game.getSnapshot().election, null);
  game.advanceMonth();
  assert.equal(currentMonthIndex(game.getSnapshot()), 1953 * 12);
  assert.equal(game.getSnapshot().election.phase, "petition");
  assert.equal(game.getSnapshot().paused, true);
  assert.equal(game.respondElection("hold"), null);
  const campaign = game.getSnapshot().election;
  assert.equal(campaign.votingAt, 1954 * 12);
  assert.equal(game.getSnapshot().paused, false);
  assert.ok(eligibleElectionOpponent(game.getSnapshot(), campaign.opponentId));
  advance(game, 10);
  assert.equal(game.getSnapshot().election.phase, "campaign");
  assert.equal(game.getSnapshot().lastElectionResult, null);
  game.advanceMonth();
  const ballotMonth = currentMonthIndex(game.getSnapshot());
  assert.equal(ballotMonth, campaign.votingAt - 1);
  assert.equal(game.getSnapshot().election.phase, "ballot");
  assert.equal(game.getSnapshot().paused, true);
  game.togglePause();
  assert.equal(game.getSnapshot().paused, true);
  assert.equal(game.advanceTime(1000), 0);
  game.advanceMonth();
  assert.equal(currentMonthIndex(game.getSnapshot()), ballotMonth);
  assert.equal(game.respondElection("fair"), null);
  game.advanceMonth();
  const result = game.getSnapshot().lastElectionResult;
  assert.equal(result.heldAt, campaign.votingAt);
  assert.equal(result.won, true);
  assert.equal(result.rigged, false);
  assert.equal(game.getSnapshot().election, null);
  assert.equal(game.getSnapshot().gameOver, null);
  assert.equal(game.getSnapshot().nextElectionAt, result.heldAt + 48);
  assert.equal(game.getSnapshot().nextElectionYear, 1958);
});

test("large elapsed-time updates stop at a petition and do not bank hidden months while a response is required", () => {
  const game = island();
  game.advanceTime(1000);
  assert.equal(currentMonthIndex(game.getSnapshot()), 1953 * 12);
  assert.equal(game.getSnapshot().election.phase, "petition");
  assert.equal(game.getSnapshot().lastElectionResult, null);
  assert.equal(game.respondElection("hold"), null);
  game.advanceTime(0.1);
  assert.equal(currentMonthIndex(game.getSnapshot()), 1953 * 12);
  assert.equal(game.getSnapshot().election.votingAt, 1954 * 12);
});

test("invalid responses do not change state, and consecutive refusals increase unrest and damage democracy", () => {
  const game = island();
  assert.match(game.respondElection("fair"), /no election/i);
  advance(game, 36);
  const petition = game.getSnapshot();
  assert.match(game.respondElection("rig"), /accept or refuse/i);
  assert.equal(game.getSnapshot(), petition);
  assert.equal(game.respondElection("refuse"), null);
  const first = game.getSnapshot();
  assert.equal(first.electionRefusals, 1);
  assert.equal(first.paused, false);
  assert.equal(first.election, null);
  assert.ok(first.ratings.liberty < petition.ratings.liberty);
  assert.ok(first.superpowers.us < petition.superpowers.us);
  advance(game, 12);
  assert.equal(game.getSnapshot().election.phase, "petition");
  const rebels = game.getSnapshot().rebels;
  assert.equal(game.respondElection("refuse"), null);
  const second = game.getSnapshot();
  assert.equal(second.electionRefusals, 2);
  assert.ok(second.modifiers.protestChanceModifier > first.modifiers.protestChanceModifier);
  assert.ok(second.modifiers.factionAdjustments.intellectuals < first.modifiers.factionAdjustments.intellectuals);
  assert.ok(second.rebels > rebels);
});

test("Early Elections starts immediately, charges only once, and enforces a three-year cooldown", () => {
  const game = island();
  const before = game.getSnapshot();
  assert.equal(game.issueEdict("early-elections"), null);
  assert.equal(game.getSnapshot().election.votingAt, currentMonthIndex(before) + 12);
  assert.equal(game.getSnapshot().money, before.money - 2000);
  const issued = game.getSnapshot();
  assert.match(game.issueEdict("early-elections"), /available in|already pending/i);
  assert.equal(game.getSnapshot(), issued);
  finish(game, "fair");
  assert.match(game.issueEdict("early-elections"), /available in 2 years/i);
  advance(game, 24);
  assert.equal(game.issueEdict("early-elections"), null);
  assert.equal(game.getSnapshot().election.votingAt, currentMonthIndex(before) + 48);
});

test("rigging can turn a narrow defeat into victory, but incurs penalties only when the ballot is counted", () => {
  const fair = island();
  const rigged = island();
  const factionAdjustments = Object.fromEntries(factionIds.map((id) => [id, -70]));
  for (const game of [fair, rigged]) {
    game.setSimulationModifiers({ factionAdjustments });
    assert.equal(game.issueEdict("early-elections"), null);
    advance(game, 11);
  }
  const before = rigged.getSnapshot();
  assert.ok(electionVote(before, "fair") < 50);
  assert.ok(electionVote(before, "rigged") >= 50);
  assert.equal(fair.respondElection("fair"), null);
  assert.equal(rigged.respondElection("rig"), null);
  assert.equal(rigged.getSnapshot().modifiers.libertyModifier, before.modifiers.libertyModifier);
  fair.advanceMonth();
  rigged.advanceMonth();
  const fairResult = fair.getSnapshot().lastElectionResult;
  const state = rigged.getSnapshot();
  assert.equal(fairResult.won, false);
  assert.equal(state.lastElectionResult.won, true);
  assert.equal(state.lastElectionResult.support, fairResult.support);
  assert.ok(state.lastElectionResult.vote - fairResult.vote <= 15);
  assert.ok(state.modifiers.libertyModifier < before.modifiers.libertyModifier);
  assert.ok(state.modifiers.factionAdjustments.intellectuals < before.modifiers.factionAdjustments.intellectuals);
  assert.ok(state.superpowers.us < before.superpowers.us);
});

test("overwhelming opposition can defeat a rigged election, ending the game without processing more calendar time", () => {
  const game = island();
  game.setSimulationModifiers({ approvalModifier: -200 });
  assert.equal(game.issueEdict("early-elections"), null);
  finish(game, "rig");
  const state = game.getSnapshot();
  assert.equal(state.lastElectionResult.won, false);
  assert.equal(state.lastElectionResult.rigged, true);
  assert.ok(state.lastElectionResult.vote < 50);
  assert.ok(state.lastElectionResult.vote <= state.lastElectionResult.support + 15);
  assert.match(state.gameOver, /lost the election/i);
  assert.equal(state.paused, true);
  game.togglePause();
  assert.equal(game.getSnapshot().paused, true);
  assert.equal(game.advanceTime(100), 0);
  assert.equal(currentMonthIndex(game.getSnapshot()), state.lastElectionResult.heldAt);
});

test("Martial Law cancels a paused petition, blocks Early Elections, and consumes forced triggers rather than deferring them", () => {
  const game = island();
  game.setSimulationModifiers({ factionAdjustments: { militarists: 100 } });
  advance(game, 36);
  assert.equal(game.getSnapshot().election.phase, "petition");
  assert.equal(game.issueEdict("martial-law"), null);
  assert.equal(game.getSnapshot().election, null);
  assert.equal(game.getSnapshot().paused, false);
  const before = game.getSnapshot();
  assert.match(game.issueEdict("early-elections"), /martial law/i);
  assert.equal(game.getSnapshot(), before);
  game.setSimulationModifiers({ electionTrigger: true });
  assert.equal(game.getSnapshot().modifiers.electionTrigger, false);
  advance(game, 12);
  assert.equal(game.getSnapshot().election, null);
  assert.equal(game.cancelEdict("martial-law"), null);
  game.advanceMonth();
  assert.equal(game.getSnapshot().election, null);

  const ballot = island();
  assert.equal(ballot.issueEdict("early-elections"), null);
  advance(ballot, 11);
  ballot.setSimulationModifiers({ cancelElections: true });
  assert.equal(ballot.getSnapshot().election, null);
  assert.equal(ballot.getSnapshot().paused, false);
  assert.equal(ballot.getSnapshot().lastElectionResult, null);
});

test("targeting the opponent intimidates voters only when police arrive; heresy is immediate and replacement candidates keep stable identities", () => {
  const game = island();
  game.advanceMonth();
  assert.equal(game.issueEdict("early-elections"), null);
  const opponent = game.getSnapshot().election.opponentId;
  assert.equal(game.issueEdict("capture", opponent), null);
  assert.equal(game.getSnapshot().election.intimidated, false);
  assert.equal(game.getSnapshot().election.opponentId, opponent);
  const before = game.getSnapshot();
  assert.equal(game.completeCitizenOrder(before.citizenOrders[0].id), null);
  const captured = game.getSnapshot();
  assert.equal(captured.election.intimidated, true);
  assert.notEqual(captured.election.opponentId, opponent);
  assert.ok(eligibleElectionOpponent(captured, captured.election.opponentId));
  assert.ok(captured.modifiers.libertyModifier < before.modifiers.libertyModifier);
  assert.equal(electionVote(captured, "fair") - electionSupport(captured), 5);
  const next = captured.election.opponentId;
  assert.equal(game.issueEdict("heretic", next), null);
  assert.notEqual(game.getSnapshot().election.opponentId, next);
  assert.equal(electionVote(game.getSnapshot(), "fair") - electionSupport(game.getSnapshot()), 5);
});

test("an opponent who emigrates before a queued elimination is replaced without granting intimidation", () => {
  const game = island();
  game.advanceMonth();
  const ids = game.getSnapshot().citizenIds;
  for (const id of ids.slice(0, -1)) assert.equal(game.issueEdict("heretic", id), null);
  assert.equal(game.issueEdict("early-elections"), null);
  const opponent = game.getSnapshot().election.opponentId;
  assert.equal(opponent, ids.at(-1));
  assert.equal(game.issueEdict("eliminate", opponent), null);
  game.setSimulationModifiers({ approvalModifier: -200 });
  game.advanceMonth();
  assert.equal(game.getSnapshot().citizenIds.includes(opponent), false);
  assert.equal(game.getSnapshot().election.intimidated, false);
  assert.equal(game.getSnapshot().election.opponentId, null);
  assert.equal(game.getSnapshot().citizenOrders.length, 0);
});

test("another defeat on election day cannot be overwritten by an election victory", () => {
  const game = island();
  assert.equal(game.issueEdict("early-elections"), null);
  advance(game, 5);
  // American gunboats patrol for six months before the landing, which falls on election day.
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, superpowerAdjustments: { us: -100 } });
  advance(game, 6);
  assert.notEqual(game.getSnapshot().gunboats.us, null);
  assert.equal(game.getSnapshot().gameOver, null);
  assert.equal(game.respondElection("fair"), null);
  game.advanceMonth();
  assert.match(game.getSnapshot().gameOver, /marines have landed/i);
  assert.equal(game.getSnapshot().lastElectionResult, null);
  assert.equal(game.getSnapshot().notice, game.getSnapshot().gameOver);

  const defeated = island();
  defeated.setSimulationModifiers({ superpowerAdjustments: { us: -100 } });
  advance(defeated, 7);
  const before = defeated.getSnapshot();
  assert.match(defeated.issueEdict("early-elections"), /marines have landed/i);
  assert.equal(defeated.getSnapshot(), before);
});

test("a lost election is explained by what those who voted against were upset about", () => {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", population: 30 });
  game.setSimulationModifiers({ approvalModifier: -60, populationGrowthMultiplier: 0 });
  assert.equal(game.issueEdict("early-elections"), null);
  finish(game, "fair");
  const state = game.getSnapshot();
  assert.equal(state.lastElectionResult.won, false);
  const report = defeatReport(state);
  assert.ok(report.opponents > report.voters / 2);
  assert.ok(report.reasons.length > 0 && report.reasons.length <= 5);
  // Hardly anyone found food or a decent home here.
  assert.ok(report.reasons.some((reason) => /hungry|homes/.test(reason.text)), JSON.stringify(report));
  for (const [index, reason] of report.reasons.entries()) {
    assert.ok(reason.voters <= report.opponents);
    if (index) assert.ok(reason.voters <= report.reasons[index - 1].voters, "most shared first");
  }
});

test("islanders hold a refused election against El Presidente until they get a vote, more so where they expect one", async () => {
  const { advanceUnrest, calmUnrest } = await import("../src/logic/unrest.ts");
  const game = island();
  const state = { ...game.getSnapshot(), electionRefusals: 0 };
  const adults = state.citizenIds.filter((id) => isAdult(state, id));
  const mean = (snapshot) => adults.reduce((sum, id) => sum + citizenStatus(snapshot, id).respect, 0) / adults.length;
  const once = { ...state, electionRefusals: 1 };
  const twice = { ...state, electionRefusals: 2 };
  assert.ok(mean(once) < mean(state) - 4, "respect falls");
  assert.ok(mean(twice) < mean(once) - 4, "and again");
  const meek = { ...once, modifiers: { ...once.modifiers, democracy: 20 } };
  assert.ok(mean(meek) > mean(once) && mean(meek) < mean(state));
  assert.ok(citizenStatus(once, adults[0]).temporaryEffects.some((effect) => effect.label === "Refused a vote"));
  const month = { unhappy: 0.25, militaristRespect: 60, military: 4, month: 1953 * 12, protestModifier: 0 };
  assert.equal(advanceUnrest(calmUnrest, month).unrest.protest, 0);
  const after = (refusals) => advanceUnrest(calmUnrest, { ...month, refusals }).unrest.protest;
  const content = (refusals) => advanceUnrest({ ...calmUnrest, protest: 20 }, { ...month, unhappy: 0, refusals }).unrest.protest;
  assert.equal(content(0), 5, "calm returns where there was a vote");
  assert.equal(content(1), 20, "but not while one is denied");
  assert.ok(content(3) > content(2) && content(2) > 20, "and every further refusal stirs more protest, however well people live");
  assert.ok(after(1) > 0 && after(2) > after(1) * 2, "a second refusal in a row is far worse");
});
