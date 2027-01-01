import type { BuildingType } from "./game";
import type { CitizenEducation } from "./citizen-profiles";
import type { SchoolCourse } from "./education";
import { isFemale, lifeRoll } from "./households";

/**
 * Who can do what. Showgirls are women and priests are devout men, and a school only
 * takes those bright enough for it. Both follow from who someone is, so nothing is saved.
 */
export const intelligenceLevels = ["Very low", "Below average", "Average", "Above average", "Brilliant"] as const;
export type Intelligence = 0 | 1 | 2 | 3 | 4;
/** Share of islanders at or under each level. */
const intelligenceShares = [0.1, 0.3, 0.7, 0.9];
const courseLevel: Record<SchoolCourse, Intelligence> = { "high-school": 1, college: 2 };
/** How religious a man must be by nature (0–1) to take the cloth. */
export const devoutness = 0.25;

/** Anyone who has been through a school was bright enough for it. */
export function citizenIntelligence(citizenId: number, education: CitizenEducation = "none"): Intelligence {
  const roll = lifeRoll(0, citizenId, 120);
  const level = intelligenceShares.filter((share) => roll >= share).length as Intelligence;
  return education === "none" ? level : Math.max(level, courseLevel[education]) as Intelligence;
}

export function canStudy(citizenId: number, education: CitizenEducation, course: SchoolCourse): boolean {
  return citizenIntelligence(citizenId, education) >= courseLevel[course];
}

/** Lifelong religious leaning 0–1; `citizenBeliefs` starts from the same roll. */
export function religiousNature(citizenId: number): number {
  return lifeRoll(0, citizenId, 103);
}

const priestly = new Set<BuildingType>(["church", "cathedral"]);
/**
 * Schooling of the people who found the island: a couple of college graduates and a few from
 * high school, two of them fit to be priests, so the first church, school or hospital has
 * someone to open it. Everyone else has to be taught or hired from abroad.
 */
export function founderEducation(ids: readonly number[]): Record<number, CitizenEducation> {
  const priests = ids.filter((id) => suitedTo(id, "church"));
  const others = ids.filter((id) => !suitedTo(id, "church"));
  const highSchool = Math.max(2, Math.round(ids.length * 0.1));
  const college = Math.max(1, Math.round(ids.length * 0.06));
  // The clergy come from the high-school graduates, and doctors and bankers from the rest.
  const devout = priests.slice(0, 2);
  const taught = [...devout, ...others.slice(0, Math.max(0, highSchool - devout.length))];
  const scholars = [...others, ...priests].filter((id) => !taught.includes(id)).slice(0, college);
  return Object.fromEntries(ids.map((id) => [id, scholars.includes(id) ? "college" : taught.includes(id) ? "high-school" : "none"]));
}

/** The soldiers already guarding the palace when the island is founded; schooled for it, and never would-be priests. */
export function founderGuards(ids: readonly number[], schooling: Record<number, CitizenEducation>): number[] {
  return ids.filter((id) => schooling[id] === "none" && !suitedTo(id, "church")).slice(0, Math.min(4, Math.floor(ids.length / 5)));
}

export function suitedTo(citizenId: number, type: BuildingType): boolean {
  if (type === "cabaret") return isFemale(citizenId);
  if (priestly.has(type)) return !isFemale(citizenId) && religiousNature(citizenId) >= devoutness;
  return true;
}
