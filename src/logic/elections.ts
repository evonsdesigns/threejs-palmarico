import type { GameSnapshot } from "./game";
import { citizenStatus } from "./citizens";
import { isAdult } from "./households";
import { citizenBeliefs, electionTally, electionVoters, factionName, membershipThreshold, personalPolitics, voterLean } from "./politics";
import { factionIds } from "./island";
import { type HappinessCategory } from "./happiness";
import { unhappyBelow } from "./citizen-ratings";

export type ElectionConduct = "fair" | "rigged";
export type ElectionResponse = "hold" | "refuse" | "fair" | "rig";

export interface Election {
  phase: "petition" | "campaign" | "ballot";
  votingAt: number;
  opponentId: number | null;
  conduct: ElectionConduct | null;
  intimidated: boolean;
}

export interface ElectionResult {
  heldAt: number;
  support: number;
  vote: number;
  rigged: boolean;
  won: boolean;
  opponentId: number | null;
  intimidated: boolean;
}

/** Respect each refused election costs someone who cares about liberty an average amount, until a vote is held. */
export const refusalRespect = 10;
export const maxRefusals = 3;
/** How sorely islanders feel the elections refused since the last vote, 0 up: less where few ever expected one. */
export function refusalResentment(state: Pick<GameSnapshot, "electionRefusals" | "modifiers">): number {
  return Math.min(maxRefusals, state.electionRefusals) * (state.modifiers.democracy ?? 50) / 50;
}

export function electionDecisionRequired(election: Election | null): boolean {
  return election !== null && (election.phase === "petition" || (election.phase === "ballot" && election.conduct === null));
}

export function eligibleElectionOpponent(state: GameSnapshot, citizenId: number): boolean {
  const status = citizenStatus(state, citizenId);
  return status !== null && !status.prisoner && !status.heretic && isAdult(state, citizenId);
}

export function chooseElectionOpponent(state: GameSnapshot): number | null {
  return state.citizenIds.filter((id) => eligibleElectionOpponent(state, id))
    .sort((a, b) => citizenStatus(state, a)!.respect - citizenStatus(state, b)!.respect || a - b)[0] ?? null;
}

export function createElectionCampaign(state: GameSnapshot, monthIndex: number): Election {
  return { phase: "campaign", votingAt: monthIndex + 12, opponentId: chooseElectionOpponent(state), conduct: null, intimidated: false };
}

export function electionSupport(state: GameSnapshot): number {
  // With personal politics, each adult decides; support is the share who back El Presidente.
  if (personalPolitics(state)) return electionTally(state).support;
  const respect = Object.values(state.factions).reduce((sum, faction) => sum + faction.respect * faction.share, 0);
  // Only adults vote; children do not sway the personal component of support.
  const voters = state.citizenIds.filter((id) => isAdult(state, id));
  const personal = voters.reduce((sum, id) => {
    const status = citizenStatus(state, id)!;
    return sum + status.respectAdjustment + status.wellbeingAdjustment + status.jobAdjustment + status.housingAdjustment + status.neighborhoodAdjustment + status.crimeAdjustment;
  }, 0) / Math.max(1, voters.length);
  return Math.round(Math.max(0, Math.min(100, (respect + state.approval) / 2 + personal)));
}

/** Percentage points a rigged ballot adds. */
export function riggedVotes(state: Pick<GameSnapshot, "modifiers">): number {
  return 15 + (state.modifiers.fraud ?? 0);
}

export function electionVote(state: GameSnapshot, conduct: ElectionConduct): number {
  return Math.min(100, electionSupport(state) + (state.election?.intimidated ? 5 : 0) + (conduct === "rigged" ? riggedVotes(state) : 0));
}

export function electionDate(monthIndex: number): string {
  return new Date(Math.floor(monthIndex / 12), monthIndex % 12, 1).toLocaleDateString("en", { month: "short", year: "numeric" });
}

const complaints: Record<HappinessCategory, string> = {
  food: "went hungry", health: "could not see a doctor", religion: "had no church to go to", entertainment: "had nothing to do",
  housing: "lived in poor homes", job: "were unhappy at work or had none", environment: "lived among filth and ugliness",
  safety: "feared crime", liberty: "did not feel free",
};

export interface DefeatReport {
  voters: number;
  opponents: number;
  /** What those who voted against El Presidente were upset about, the most shared first. */
  reasons: { text: string; voters: number }[];
  factions: { name: string; respect: number }[];
}

/** Why people voted against El Presidente, from everyone who did. */
export function defeatReport(state: GameSnapshot): DefeatReport {
  const voters = electionVoters(state);
  const opponents = personalPolitics(state) ? voters.filter((id) => voterLean(state, id) < 50)
    : voters.filter((id) => citizenStatus(state, id)!.respect < 50);
  const counts = new Map<string, number>();
  const angry = new Map<string, number>();
  const count = (text: string) => counts.set(text, (counts.get(text) ?? 0) + 1);
  for (const id of opponents) {
    const status = citizenStatus(state, id)!;
    // Only what really cost respect: a modest clinic is no complaint, having none is.
    for (const grievance of status.grievances) count(complaints[grievance.category]);
    if ((status.satisfaction.job ?? 100) < unhappyBelow) count(complaints.job);
    if (status.crimeAdjustment < 0) count("were robbed and saw nobody caught");
    if (status.evictionAdjustment < 0) count("were put out of their homes");
    if (state.outrages.some((entry) => entry.citizenId === id)) count("saw security take someone");
    if (!personalPolitics(state)) continue;
    const beliefs = citizenBeliefs(state, id);
    for (const faction of factionIds) if (beliefs[faction] >= membershipThreshold && state.factions[faction].respect < unhappyBelow) angry.set(faction, (angry.get(faction) ?? 0) + 1);
  }
  return {
    voters: voters.length, opponents: opponents.length,
    // A complaint only a handful share did not decide anything.
    reasons: [...counts].filter(([, voters]) => voters >= opponents.length * 0.1).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([text, voters]) => ({ text, voters })),
    factions: factionIds.filter((id) => (angry.get(id) ?? 0) >= opponents.length * 0.1).sort((a, b) => angry.get(b)! - angry.get(a)!).slice(0, 3)
      .map((id) => ({ name: factionName(id), respect: Math.round(state.factions[id].respect) })),
  };
}
