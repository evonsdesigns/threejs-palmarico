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
export function suitedTo(citizenId: number, type: BuildingType): boolean {
  if (type === "cabaret") return isFemale(citizenId);
  if (priestly.has(type)) return !isFemale(citizenId) && religiousNature(citizenId) >= devoutness;
  return true;
}
