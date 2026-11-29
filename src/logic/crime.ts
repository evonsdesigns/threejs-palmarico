import type { GameSnapshot } from "./game";
import type { CitizenProfile } from "./citizen-profiles";
import { citizenStatus } from "./citizens";
import { canWork, lifeRoll } from "./households";
import { citizenHome, isHome } from "./housing";
import { neighborhoodOf, policingRadius } from "./neighborhood";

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
    const weight = building.type === "police-station" ? 0.6 : building.type === "guard-station" ? 0.15 : 0;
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
    if (lifeRoll(month, victim, 21) >= robberyChance(crime)) continue;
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
