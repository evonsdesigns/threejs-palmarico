import type { GameSnapshot } from "./game";
import type { CitizenProfile } from "./citizen-profiles";
import { citizenStatus } from "./citizens";
import { canWork, lifeRoll } from "./households";
import { citizenHome, isHome } from "./housing";
import { neighborhoodOf, policingRadius } from "./neighborhood";
import { trainingFactor } from "./building-policies";

/**
 * Street crime. Residents of high-crime neighborhoods may be robbed, usually by a
 * desperate jobless neighbor; staffed police stations nearby solve some cases and
 * recover the money. Chances and amounts are Palmarico estimates.
 */
export interface CrimeIncident {
  month: number;
  victimId: number;
  thiefId: number | null;
  amount: number;
  solved: boolean;
}

export const maxIncidentsPerMonth = 8;
export const crimeLogEntries = 40;
/** Respect lost the month an unsolved robbery happens. */
export const robberyRespect = 6;

/** Chance 0–0.9 that police solve a crime at this spot: staffed stations close by, guards a little. */
export function policeCoverage(state: Pick<GameSnapshot, "placed" | "buildingOperation">, x: number, z: number): number {
  let coverage = 0;
  state.placed.forEach((building, index) => {
    if (building.underConstruction) return;
    const weight = (building.type === "police-station" ? 0.6 : building.type === "palace" ? 0.3 : building.type === "guard-station" ? 0.15 : 0) * trainingFactor(building);
    if (!weight) return;
    const near = Math.max(0, 1 - Math.hypot(building.x - x, building.z - z) / policingRadius);
    coverage += weight * near * (state.buildingOperation[index] ?? 0);
  });
  return Math.min(0.9, coverage);
}

/** Monthly robbery chance for a resident given their neighborhood crime (at most 25%). */
export function robberyChance(crime: number): number {
  return Math.min(0.25, crime / 150);
}

/** Homes this close to a stop on an officer's beat count as patrolled. */
export const patrolRadius = 16;
/** Robberies are this much rarer where an officer walked by this month or last. */
export const patrolDeterrence = 0.5;
/** Homes an officer calls past on one beat. */
export const beatStops = 3;

/** Whether an officer's beat passed this building this month or last. */
export function recentlyPatrolled(state: Pick<GameSnapshot, "patrolled">, buildingId: number, month: number): boolean {
  return (state.patrolled[buildingId] ?? -Infinity) >= month - 1;
}

/**
 * The homes an officer walks past after a spell at the station: within policing range,
 * rough neighborhoods and streets nobody has patrolled lately first, with some variety
 * between officers. Building indices, ordered so each stop is the nearest to the last.
 */
export function patrolBeat(state: Pick<GameSnapshot, "placed" | "buildingOperation" | "patrolled">, station: number, citizenId: number, month: number): number[] {
  const post = state.placed[station];
  const picked = state.placed.flatMap((building, index) => {
    if (!isHome(building.type) || building.underConstruction || Math.hypot(building.x - post.x, building.z - post.z) > policingRadius) return [];
    const score = neighborhoodOf(state, index).crime + (recentlyPatrolled(state, building.id, month) ? 0 : 10) + lifeRoll(month, citizenId, 500 + building.id) * 8;
    return [{ index, score }];
  }).sort((a, b) => b.score - a.score || a.index - b.index).slice(0, beatStops).map((entry) => entry.index);
  const beat: number[] = [];
  let at: { x: number; z: number } = post;
  while (picked.length) {
    const distance = (index: number) => Math.hypot(state.placed[index].x - at.x, state.placed[index].z - at.z);
    const next = picked.reduce((best, index) => distance(index) < distance(best) ? index : best);
    picked.splice(picked.indexOf(next), 1);
    beat.push(next);
    at = state.placed[next];
  }
  return beat;
}

export interface CrimeMonth {
  incidents: CrimeIncident[];
  citizenProfiles: Record<number, CitizenProfile>;
}

export function advanceCrime(state: GameSnapshot, month: number): CrimeMonth {
  const profiles = { ...state.citizenProfiles };
  const incidents: CrimeIncident[] = [];
  const detained = new Set(state.prisoners.map((entry) => entry.citizenId));
  const suspects = state.citizenIds.filter((id) => canWork(state, id) && !detained.has(id)
    && state.citizenWorkplaces[id] === null && (citizenStatus(state, id)?.respect ?? 50) < 30);
  for (const victim of state.citizenIds) {
    if (incidents.length >= maxIncidentsPerMonth) break;
    const home = citizenHome(state, victim);
    if (home === null || !isHome(state.placed[home].type) || detained.has(victim) || profiles[victim].wealth < 1) continue;
    const crime = neighborhoodOf(state, home).crime;
    const deterrence = recentlyPatrolled(state, state.placed[home].id, month) ? patrolDeterrence : 1;
    if (lifeRoll(month, victim, 21) >= robberyChance(crime) * deterrence) continue;
    const place = state.placed[home];
    const thief = suspects.filter((id) => id !== victim).sort((a, b) => {
      const da = citizenHome(state, a);
      const db = citizenHome(state, b);
      const distance = (index: number | null) => index === null ? Infinity : Math.hypot(state.placed[index].x - place.x, state.placed[index].z - place.z);
      return distance(da) - distance(db) || a - b;
    })[0] ?? null;
    const amount = Math.min(profiles[victim].wealth, 2 + Math.floor(lifeRoll(month, victim, 23) * 9));
    const solved = lifeRoll(month, victim, 22) < policeCoverage(state, place.x, place.z);
    if (solved) {
      if (thief !== null) profiles[thief] = { ...profiles[thief], crimes: (profiles[thief].crimes ?? 0) + 1 };
    } else {
      profiles[victim] = { ...profiles[victim], wealth: profiles[victim].wealth - amount };
      if (thief !== null) profiles[thief] = { ...profiles[thief], wealth: profiles[thief].wealth + amount };
    }
    incidents.push({ month, victimId: victim, thiefId: thief, amount, solved });
  }
  return { incidents, citizenProfiles: profiles };
}

/** The citizen's robbery this month, if any. */
export function robberyOf(state: Pick<GameSnapshot, "crimeLog" | "month" | "year">, citizenId: number): CrimeIncident | undefined {
  const month = state.year * 12 + state.month - 1;
  return state.crimeLog.find((incident) => incident.victimId === citizenId && incident.month >= month - 1);
}
