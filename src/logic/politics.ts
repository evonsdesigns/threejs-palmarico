import { religiousNature } from "./aptitude";
import { definitionOf, siteOf } from "./building-form";
import type { GameSnapshot } from "./game";
import { citizenStatus } from "./citizens";
import { factionIds, type FactionId, type FactionStateMap } from "./island";
import { citizenAge } from "./citizen-profiles";
import { canWork, isAdult, lifeRoll } from "./households";
import { buildingWage, citizenWage } from "./employment";
import { citizenHome, isHome } from "./housing";
import { neighborhoodOf } from "./neighborhood";
import { paperBelief, paperPull, paperRespect, partyPapers, programsFor } from "./media";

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

const securityJobs = new Set(["palace", "guard-station", "army-base", "armory", "police-station"]);
const clamp01 = (value: number) => Math.max(0, Math.min(1, value));

/** Beliefs that come from who someone is and the work they do, whatever their home is like. */
function settledBeliefs(state: Pick<GameSnapshot, "citizenProfiles" | "citizenWorkplaces" | "placed" | "year" | "month">, citizenId: number) {
  const profile = state.citizenProfiles[citizenId];
  const workplace = state.citizenWorkplaces[citizenId];
  const job = workplace === null || workplace === undefined ? undefined : siteOf(state.placed, workplace);
  return {
    religious: clamp01(religiousNature(citizenId) * 0.8 + (citizenAge(profile, state.year * 12 + state.month - 1) >= 50 ? 0.15 : 0)),
    intellectuals: clamp01((profile.education === "college" ? 0.5 : profile.education === "high-school" ? 0.25 : 0) + lifeRoll(0, citizenId, 104) * 0.35),
    militarists: clamp01((job && securityJobs.has(job.type) ? 0.55 : 0) + lifeRoll(0, citizenId, 105) * 0.45),
    environmentalists: lifeRoll(0, citizenId, 106) * 0.6,
  };
}

export type HomeAffiliation = keyof ReturnType<typeof settledBeliefs>;

/** The strongest conviction that bears on where someone would like to live, or null. */
export function homeAffiliation(state: Parameters<typeof settledBeliefs>[0], citizenId: number): HomeAffiliation | null {
  const [faction, strength] = (Object.entries(settledBeliefs(state, citizenId)) as [HomeAffiliation, number][])
    .reduce((best, entry) => entry[1] > best[1] ? entry : best);
  return strength >= membershipThreshold ? faction : null;
}

/** Strength of belief 0–1 in each faction. */
export function citizenBeliefs(state: GameSnapshot, citizenId: number, respect = citizenStatus(state, citizenId)?.respect ?? 50): Record<FactionId, number> {
  const profile = state.citizenProfiles[citizenId];
  const disposition = (salt: number) => lifeRoll(0, citizenId, 100 + salt);
  const workplace = state.citizenWorkplaces[citizenId];
  const job = workplace === null || workplace === undefined ? undefined : siteOf(state.placed, workplace);
  const wage = job ? citizenWage(profile, job) : 0;
  const home = state.housingMode === "market" ? citizenHome(state, citizenId) : null;
  const housed = home !== null && isHome(state.placed[home].type);
  const shack = housed && state.placed[home!].type === "shack";
  const pollution = housed ? neighborhoodOf(state, home!).pollution : 0;
  // Policies reach people's beliefs: book burnings and inquisitions, prohibition, the draft.
  const active = (id: string) => state.activeEdicts.some((entry) => entry.id === id);
  const drafted = Boolean(profile.draft);
  const settled = settledBeliefs(state, citizenId);
  const beliefs = {
    communists: clamp01(0.15 + (job ? 0 : 0.3) + (job && wage <= 6 ? 0.15 : 0) + (shack || !housed ? 0.2 : 0) - Math.min(0.3, profile.wealth / 400) + disposition(1) * 0.3),
    capitalists: clamp01(0.1 + (wage >= 12 ? 0.3 : wage >= 9 ? 0.15 : 0) + Math.min(0.35, profile.wealth / 300) + disposition(2) * 0.3),
    religious: settled.religious,
    intellectuals: settled.intellectuals,
    militarists: settled.militarists,
    environmentalists: clamp01(Math.min(0.35, pollution / 20) + settled.environmentalists),
    nationalists: clamp01((profile.birthplace === "Palmarico" ? 0.3 : 0) + disposition(7) * 0.4),
    loyalists: clamp01((respect >= 70 ? 0.35 : respect < 35 ? -0.2 : 0.1) + disposition(8) * 0.35),
  };
  const programs = programsFor(state, citizenId);
  for (const faction of Object.values(partyPapers)) beliefs[faction] = clamp01(beliefs[faction] + paperBelief * paperPull(programs, faction));
  if (active("book-bbq")) beliefs.intellectuals *= 0.5;
  if (active("inquisition")) {
    beliefs.religious = clamp01(beliefs.religious + 0.15);
    beliefs.intellectuals = clamp01(beliefs.intellectuals - 0.15);
  }
  if (active("prohibition")) beliefs.religious = clamp01(beliefs.religious + 0.1);
  if (drafted) beliefs.militarists = clamp01(beliefs.militarists + 0.25);
  return beliefs;
}

export const draftMonths = 60;
/** Conscripts give up on El Presidente half as readily again as anyone else. */
export const conscriptFlight = 1.5;
/** Chance a disaffected draftee (respect below 40) flees rather than serve. */
export const draftDodging = 0.4;

/** Citizens serving a conscript's term. */
export function conscripts(state: Pick<GameSnapshot, "citizenIds" | "citizenProfiles">): number[] {
  return state.citizenIds.filter((id) => state.citizenProfiles[id].draft);
}

/** Who is called up this month: the jobless first, then the worst paid, one for each empty military post. */
export function callUp(state: GameSnapshot): { citizenId: number; buildingId: number }[] {
  if (!state.activeEdicts.some((entry) => entry.id === "conscription")) return [];
  const filled = new Map<number, number>();
  for (const id of state.citizenIds) {
    const workplace = state.citizenWorkplaces[id];
    if (workplace !== null) filled.set(workplace, (filled.get(workplace) ?? 0) + 1);
  }
  const posts = state.placed.flatMap((building) => (building.type === "palace" || building.type === "guard-station" || building.type === "army-base") && !building.ally && !building.underConstruction
    ? Array.from({ length: Math.max(0, (building.workerLimit ?? definitionOf(building).jobs) - (filled.get(building.id) ?? 0)) }, () => building.id) : []);
  if (!posts.length) return [];
  const jobs = new Map(state.placed.map((building) => [building.id, building]));
  const wage = (id: number) => state.citizenWorkplaces[id] === null ? 0 : buildingWage(jobs.get(state.citizenWorkplaces[id]!)!);
  const eligible = state.citizenIds.filter((id) => canWork(state, id) && state.citizenSchools[id] === null && !state.citizenProfiles[id].draft
    && !state.prisoners.some((entry) => entry.citizenId === id)
    && (state.citizenWorkplaces[id] === null || definitionOf(jobs.get(state.citizenWorkplaces[id]!)!).jobs > 0 && !securityJobs.has(jobs.get(state.citizenWorkplaces[id]!)!.type) && state.citizenProfiles[id].education === "none"))
    .sort((a, b) => wage(a) - wage(b) || a - b);
  return posts.slice(0, eligible.length).map((buildingId, index) => ({ citizenId: eligible[index], buildingId }));
}

/** Social Security pays retirees and students this share of the average wage. */
export const pensionShare = 2 / 3;
export function socialSecurityPayments(state: GameSnapshot): Record<number, number> {
  if (!state.activeEdicts.some((entry) => entry.id === "social-security")) return {};
  const jobs = new Map(state.placed.map((building) => [building.id, building]));
  const wages = state.citizenIds.flatMap((id) => {
    const job = state.citizenWorkplaces[id] === null ? undefined : jobs.get(state.citizenWorkplaces[id]!);
    return job ? [buildingWage(job)] : [];
  });
  const amount = Math.round((wages.length ? wages.reduce((sum, wage) => sum + wage, 0) / wages.length : 6) * pensionShare);
  const payments: Record<number, number> = {};
  for (const id of state.citizenIds) {
    if (state.prisoners.some((entry) => entry.citizenId === id) || !isAdult(state, id)) continue;
    if (!canWork(state, id) || state.citizenSchools[id] !== null) payments[id] = amount;
  }
  return payments;
}

export interface FactionMember { citizenId: number; strength: number }

/** Adults whose belief in each faction passes the membership threshold, strongest first. */
export function factionMembers(state: GameSnapshot, respectOf = (citizenId: number) => citizenStatus(state, citizenId)?.respect): Record<FactionId, FactionMember[]> {
  const members = Object.fromEntries(factionIds.map((id) => [id, [] as FactionMember[]])) as Record<FactionId, FactionMember[]>;
  for (const citizenId of state.citizenIds) {
    if (!isAdult(state, citizenId)) continue;
    const beliefs = citizenBeliefs(state, citizenId, respectOf(citizenId));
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
/** How much of a faction's own opinion is its leader's. */
export const leaderSway = 0.15;
export function deriveFactions(state: GameSnapshot, base: FactionStateMap): FactionStateMap {
  // Everyone is asked once, however many factions they belong to.
  const views = new Map<number, number | undefined>();
  const respectOf = (citizenId: number) => {
    if (!views.has(citizenId)) views.set(citizenId, citizenStatus(state, citizenId)?.respect);
    return views.get(citizenId);
  };
  const members = factionMembers(state, respectOf);
  const memberships = factionIds.reduce((sum, id) => sum + members[id].length, 0);
  if (!memberships) return base;
  return Object.fromEntries(factionIds.map((id) => {
    const list = members[id];
    const weight = list.reduce((sum, member) => sum + member.strength, 0);
    const personal = weight ? list.reduce((sum, member) => sum + Math.min(100, (respectOf(member.citizenId) ?? 50) + paperRespect * paperPull(programsFor(state, member.citizenId), id)) * member.strength, 0) / weight : base[id].respect;
    const leader = list[0];
    // Followers listen to the person who speaks for them.
    const voice = leader ? respectOf(leader.citizenId) ?? personal : personal;
    const swayed = personal * (1 - leaderSway) + voice * leaderSway;
    return [id, {
      respect: Math.round((base[id].respect * 0.5 + swayed * 0.5) * 10) / 10,
      share: list.length / memberships,
      leader: leader ? state.citizenProfiles[leader.citizenId].name : base[id].leader,
      ...(leader ? { leaderId: leader.citizenId, members: list.length } : { members: 0 }),
    }];
  })) as FactionStateMap;
}

/** How a voter leans: personal respect plus the respect of the factions they belong to. */
export function voterLean(state: GameSnapshot, citizenId: number): number {
  const personal = citizenStatus(state, citizenId)?.respect ?? 50;
  const beliefs = citizenBeliefs(state, citizenId, personal);
  const joined = factionIds.filter((id) => beliefs[id] >= membershipThreshold);
  if (!joined.length) return personal;
  const weight = joined.reduce((sum, id) => sum + beliefs[id], 0);
  const factionRespect = joined.reduce((sum, id) => sum + state.factions[id].respect * beliefs[id], 0) / weight;
  return personal * 0.6 + factionRespect * 0.4;
}

/** Every adult who is not in jail. */
export function electionVoters(state: GameSnapshot): number[] {
  return state.citizenIds.filter((id) => isAdult(state, id) && !state.prisoners.some((entry) => entry.citizenId === id));
}

/** Each adult votes for El Presidente when their lean reaches 50. */
export function electionTally(state: GameSnapshot): { voters: number; supporters: number; support: number } {
  const voters = electionVoters(state);
  const supporters = voters.filter((id) => voterLean(state, id) >= 50).length;
  return { voters: voters.length, supporters, support: voters.length ? Math.round(supporters / voters.length * 100) : 0 };
}

export function factionName(id: FactionId) {
  return id[0].toUpperCase() + id.slice(1);
}

export function strengthLabel(strength: number) {
  return strength >= 0.8 ? "devoted" : strength >= 0.65 ? "committed" : "sympathetic";
}

