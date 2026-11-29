import { test } from "node:test";
import assert from "node:assert/strict";
import { GameState } from "../src/logic/game.ts";
import { electionSupport } from "../src/logic/elections.ts";
import { factionIds } from "../src/logic/island.ts";
import { citizenBeliefs, electionTally, factionMembers, membershipThreshold, voterLean } from "../src/logic/politics.ts";

function island(life = "adults") {
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }, { type: "dock", x: 120, z: 0, rotation: 1 }],
    { construction: "instant", life });
  game.setSimulationModifiers({ approvalModifier: 20, populationGrowthMultiplier: 0 });
  return game;
}

function edited(game, edit) {
  const save = game.createSave();
  edit(save.state, save);
  const loaded = new GameState();
  loaded.restoreSave(save);
  return loaded;
}

test("beliefs follow a citizen's situation: poverty leans communist, wealth capitalist, schooling intellectual", () => {
  const game = island();
  const ids = game.getSnapshot().citizenIds;
  const rich = ids.find((id) => game.getSnapshot().citizenProfiles[id].education === "college");
  const poor = ids.find((id) => game.getSnapshot().citizenProfiles[id].education === "none");
  const loaded = edited(game, (state) => {
    state.citizenProfiles[poor].wealth = 0;
    state.citizenWorkplaces[poor] = null;
    state.citizenProfiles[rich].wealth = 300;
  });
  const state = loaded.getSnapshot();
  const a = citizenBeliefs(state, poor);
  const b = citizenBeliefs(state, rich);
  assert.ok(a.communists > b.communists);
  assert.ok(b.capitalists > a.capitalists);
  assert.ok(b.intellectuals >= 0.5, "a college graduate is at least sympathetic to the intellectuals");
  for (const value of Object.values(a)) assert.ok(value >= 0 && value <= 1);
});

test("factions are made of members with the strongest believer as leader; shares sum to one", () => {
  const state = island().getSnapshot();
  const members = factionMembers(state);
  const total = factionIds.reduce((sum, id) => sum + members[id].length, 0);
  assert.ok(total > 0);
  assert.ok(Math.abs(factionIds.reduce((sum, id) => sum + state.factions[id].share, 0) - 1) < 1e-9);
  for (const id of factionIds) {
    assert.equal(state.factions[id].members, members[id].length);
    if (members[id].length) {
      assert.equal(state.factions[id].leaderId, members[id][0].citizenId);
      assert.equal(state.factions[id].leader, state.citizenProfiles[members[id][0].citizenId].name);
      assert.ok(members[id].every((member) => member.strength >= membershipThreshold));
    }
  }
});

test("blending members' views never compounds across updates and survives loading", () => {
  const game = island();
  const before = game.getSnapshot().factions;
  game.notify("nothing changed");
  game.notify("still nothing");
  assert.deepEqual(game.getSnapshot().factions, before);
  for (const id of factionIds) {
    const base = game.getSnapshot().baseFactions[id].respect;
    assert.ok(Math.abs(before[id].respect - base) <= 50, "respect stays a blend of policy and members");
  }
  const loaded = new GameState();
  loaded.restoreSave(game.createSave());
  assert.deepEqual(loaded.getSnapshot().factions, before);
});

test("elections count individual adult votes; children do not vote", () => {
  const game = island("families");
  const state = game.getSnapshot();
  const tally = electionTally(state);
  assert.equal(tally.voters, state.citizenIds.length, "all founders are adults");
  assert.equal(tally.supporters, state.citizenIds.filter((id) => voterLean(state, id) >= 50).length);
  assert.equal(electionSupport(state), tally.support);
  const [father, mother] = state.citizenIds;
  const withChild = edited(game, (saved, save) => {
    const id = 999;
    save.nextCitizenId = 1000;
    saved.citizenIds.push(id);
    saved.population++;
    saved.citizenProfiles[id] = { name: "Pia Test", bornAt: saved.year * 12 - 60, arrivedAt: saved.year * 12 - 60, birthplace: "Palmarico", wealth: 0, education: "none", experience: {}, parentIds: [mother, father] };
    saved.citizenNeeds[id] = structuredClone(saved.citizenNeeds[father]);
    saved.citizenWorkplaces[id] = null;
    saved.citizenSchools[id] = null;
  });
  assert.equal(electionTally(withChild.getSnapshot()).voters, tally.voters, "the child is not a voter");
});

test("political history records monthly support, policy decisions and why support moved", async () => {
  const { supportShift, politicalHistoryMonths } = await import("../src/logic/history.ts");
  const { parseGameSave } = await import("../src/logic/game-save.ts");
  const game = island();
  game.advanceMonth();
  assert.equal(game.issueEdict("tax-cut"), null);
  game.advanceMonth();
  const state = game.getSnapshot();
  assert.equal(state.politicalHistory.length, 2);
  assert.ok(state.politicalHistory.every((month) => month.support >= 0 && month.support <= 100));
  assert.ok(state.policyLog.some((entry) => entry.text === "Issued Tax Cut"));
  const shift = supportShift(state.politicalHistory, state.policyLog);
  assert.equal(shift.change, state.politicalHistory[1].support - state.politicalHistory[0].support);
  assert.ok(shift.decisions.some((entry) => entry.text === "Issued Tax Cut"), "the decision is linked to the shift");
  for (let month = 0; month < politicalHistoryMonths + 2; month++) game.advanceMonth();
  assert.equal(game.getSnapshot().politicalHistory.length, politicalHistoryMonths);
  const save = game.createSave();
  assert.deepEqual(parseGameSave(structuredClone(save)).state.policyLog, save.state.policyLog);
});

test("edicts reach people: Social Security pays real benefits, Conscription drafts the jobless, Book BBQ chills intellectuals", async () => {
  const { conscripts, socialSecurityPayments, unemploymentBenefit } = await import("../src/logic/politics.ts");
  const game = new GameState();
  game.initializeIsland([{ type: "palace", x: -60, z: 0 }, { type: "farm", x: 30, z: 0 }], { construction: "instant", life: "adults", money: 50000 });
  game.setSimulationModifiers({ approvalModifier: 100, populationGrowthMultiplier: 0, factionAdjustments: { militarists: 100, religious: 100 } });
  let state = game.getSnapshot();
  const jobless = state.citizenIds.filter((id) => state.citizenWorkplaces[id] === null && state.citizenSchools[id] === null);
  assert.ok(jobless.length > 0, "the farm cannot employ all eight founders");
  assert.equal(game.issueEdict("social-security"), null);
  state = game.getSnapshot();
  const payments = socialSecurityPayments(state);
  assert.equal(payments[jobless[0]], unemploymentBenefit);
  const cash = state.citizenProfiles[jobless[0]].wealth;
  game.advanceMonth();
  const after = game.getSnapshot();
  if (after.citizenWorkplaces[jobless[0]] === null && after.citizenSchools[jobless[0]] === null) {
    assert.ok(after.citizenProfiles[jobless[0]].wealth >= cash + unemploymentBenefit - 1e-9, "benefits land in the citizen's own cash");
  }
  assert.ok(after.ledgerHistory.at(-1).entries.edicts < 0, "benefits are booked as edict spending");
  const before = citizenBeliefs(after, jobless[0]).militarists;
  assert.equal(game.issueEdict("conscription"), null);
  const drafted = game.getSnapshot();
  assert.equal(conscripts(drafted), drafted.citizenIds.filter((id) => drafted.citizenWorkplaces[id] === null && drafted.citizenSchools[id] === null).length);
  if (drafted.citizenWorkplaces[jobless[0]] === null) assert.ok(citizenBeliefs(drafted, jobless[0]).militarists > before - 1e-9);
  assert.equal(drafted.modifiers.militaryBonus, conscripts(drafted), "the flat bonus is replaced by actual draftees");
  const scholar = drafted.citizenIds.find((id) => drafted.citizenProfiles[id].education === "college");
  const intellect = citizenBeliefs(drafted, scholar).intellectuals;
  assert.equal(game.place("church", 0, 60), true);
  assert.equal(game.issueEdict("book-bbq"), null);
  assert.ok(Math.abs(citizenBeliefs(game.getSnapshot(), scholar).intellectuals - intellect * 0.5) < 1e-9);
});
