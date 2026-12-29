import type { GameSnapshot } from "./game";
import { citizenStatus } from "./citizens";
import { isAdult } from "./households";
import { electionTally, personalPolitics } from "./politics";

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
