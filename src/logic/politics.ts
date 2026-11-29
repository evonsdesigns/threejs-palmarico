import type { GameSnapshot } from "./game";
import { citizenStatus } from "./citizens";
import { factionIds, type FactionId, type FactionStateMap } from "./island";
import { citizenAge } from "./citizen-profiles";
import { isAdult, lifeRoll } from "./households";
import { buildingWage } from "./employment";
import { citizenHome, isHome } from "./housing";
import { neighborhoodOf } from "./neighborhood";

/**
 * Factions made of people. Each adult's beliefs follow their situation: poverty and
 * joblessness push toward the communists, wealth and good pay toward the capitalists,
 * schooling toward the intellectuals, security jobs toward the militarists, island
 * birth toward the nationalists, and pollution at home toward the environmentalists;
 * a stable personal disposition adds the rest. Strengths and thresholds are Palmarico
 * estimates.
 */
export const membershipThreshold = 0.5;

export function personalPolitics(state: Pick<GameSnapshot, "housingMode">): boolean {
  return state.housingMode === "market";
}

const securityJobs = new Set(["guard-station", "army-base", "armory", "police-station"]);
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** Strength of belief 0–1 in each faction. */
export function citizenBeliefs(state: GameSnapshot, citizenId: number): Record<FactionId, number> {
  const profile = state.citizenProfiles[citizenId];
  const month = state.year * 12 + state.month - 1;
  const disposition = (salt: number) => lifeRoll(0, citizenId, 100 + salt);
  const workplace = state.citizenWorkplaces[citizenId];
  const job = workplace === null || workplace === undefined ? undefined : state.placed.find((building) => building.id === workplace);
  const wage = job ? buildingWage(job) : 0;
  const home = state.housingMode === "market" ? citizenHome(state, citizenId) : null;
  const housed = home !== null && isHome(state.placed[home].type);
  const shack = housed && state.placed[home!].type === "shack";
  const pollution = housed ? neighborhoodOf(state, home!).pollution : 0;
  const respect = citizenStatus(state, citizenId)?.respect ?? 50;
  return {
    communists: clamp01(0.15 + (job ? 0 : 0.3) + (job && wage <= 6 ? 0.15 : 0) + (shack || !housed ? 0.2 : 0) - Math.min(0.3, profile.wealth / 400) + disposition(1) * 0.3),
    capitalists: clamp01(0.1 + (wage >= 12 ? 0.3 : wage >= 9 ? 0.15 : 0) + Math.min(0.35, profile.wealth / 300) + disposition(2) * 0.3),
    religious: clamp01(disposition(3) * 0.8 + (citizenAge(profile, month) >= 50 ? 0.15 : 0)),
    intellectuals: clamp01((profile.education === "college" ? 0.5 : profile.education === "high-school" ? 0.25 : 0) + disposition(4) * 0.35),
    militarists: clamp01((job && securityJobs.has(job.type) ? 0.55 : 0) + disposition(5) * 0.45),
    environmentalists: clamp01(Math.min(0.35, pollution / 20) + disposition(6) * 0.6),
    nationalists: clamp01((profile.birthplace === "Palmarico" ? 0.3 : 0) + disposition(7) * 0.4),
    loyalists: clamp01((respect >= 70 ? 0.35 : respect < 35 ? -0.2 : 0.1) + disposition(8) * 0.35),
  };
}

export interface FactionMember { citizenId: number; strength: number }

/** Adults whose belief in each faction passes the membership threshold, strongest first. */
export function factionMembers(state: GameSnapshot): Record<FactionId, FactionMember[]> {
  const members = Object.fromEntries(factionIds.map((id) => [id, [] as FactionMember[]])) as Record<FactionId, FactionMember[]>;
  for (const citizenId of state.citizenIds) {
    if (!isAdult(state, citizenId)) continue;
    const beliefs = citizenBeliefs(state, citizenId);
    for (const faction of factionIds) {
      if (beliefs[faction] >= membershipThreshold) members[faction].push({ citizenId, strength: beliefs[faction] });
    }
  }
  for (const faction of factionIds) members[faction].sort((a, b) => b.strength - a.strength || a.citizenId - b.citizenId);
  return members;
}

/**
 * Faction shares from actual membership, respect blending the island's policy record
 * with members' own respect for El Presidente, and the strongest believer as leader.
 */
export function deriveFactions(state: GameSnapshot, base: FactionStateMap): FactionStateMap {
  const members = factionMembers(state);
  const memberships = factionIds.reduce((sum, id) => sum + members[id].length, 0);
  if (!memberships) return base;
  return Object.fromEntries(factionIds.map((id) => {
    const list = members[id];
    const weight = list.reduce((sum, member) => sum + member.strength, 0);
    const personal = weight ? list.reduce((sum, member) => sum + (citizenStatus(state, member.citizenId)?.respect ?? 50) * member.strength, 0) / weight : base[id].respect;
    const leader = list[0];
    return [id, {
      respect: Math.round((base[id].respect * 0.5 + personal * 0.5) * 10) / 10,
      share: list.length / memberships,
      leader: leader ? state.citizenProfiles[leader.citizenId].name : base[id].leader,
      ...(leader ? { leaderId: leader.citizenId, members: list.length } : { members: 0 }),
    }];
  })) as FactionStateMap;
}

/** How a voter leans: personal respect plus the respect of the factions they belong to. */
export function voterLean(state: GameSnapshot, citizenId: number): number {
  const personal = citizenStatus(state, citizenId)?.respect ?? 50;
  const beliefs = citizenBeliefs(state, citizenId);
  const joined = factionIds.filter((id) => beliefs[id] >= membershipThreshold);
  if (!joined.length) return personal;
  const weight = joined.reduce((sum, id) => sum + beliefs[id], 0);
  const factionRespect = joined.reduce((sum, id) => sum + state.factions[id].respect * beliefs[id], 0) / weight;
  return personal * 0.6 + factionRespect * 0.4;
}

/** Each adult votes for El Presidente when their lean reaches 50. */
export function electionTally(state: GameSnapshot): { voters: number; supporters: number; support: number } {
  const voters = state.citizenIds.filter((id) => isAdult(state, id) && !state.prisoners.some((entry) => entry.citizenId === id));
  const supporters = voters.filter((id) => voterLean(state, id) >= 50).length;
  return { voters: voters.length, supporters, support: voters.length ? Math.round(supporters / voters.length * 100) : 0 };
}

export function factionName(id: FactionId) {
  return id[0].toUpperCase() + id.slice(1);
}

export function strengthLabel(strength: number) {
  return strength >= 0.8 ? "devoted" : strength >= 0.65 ? "committed" : "sympathetic";
}

