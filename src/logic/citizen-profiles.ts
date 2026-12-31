import { citizenAppearance } from "./citizen-appearance";
import type { BuildingType } from "./game";
import type { LearningProgress } from "./education";

export type CitizenEducation = "none" | "high-school" | "college";
export interface CitizenProfile {
  name: string;
  bornAt: number;
  arrivedAt: number;
  birthplace: "Palmarico" | "Overseas";
  wealth: number;
  education: CitizenEducation;
  experience: Partial<Record<BuildingType, number>>;
  arrivalDockId?: number;
  learning?: LearningProgress;
  lastWorkedAt?: number;
  /** Their present line of work and the months in a row they have held it. */
  job?: { type: BuildingType; months: number };
  /** Living spouse; cleared when widowed. */
  spouseId?: number;
  /** Historic parent identities, which may refer to citizens who have died or left. */
  parentIds?: number[];
  /** Robberies this citizen was caught committing. */
  crimes?: number;
  /** The post a conscript must hold, and the month their term ends. */
  draft?: { buildingId: number; until: number };
  /** Consecutive months with very low food satisfaction. */
  hunger?: number;
}

const maleNames = ["Mateo", "Rafael", "Javier", "Tomas", "Luis", "Diego", "Andres", "Carlos"];
const femaleNames = ["Ana", "Rosa", "Lucia", "Elena", "Marina", "Isabel", "Sofia", "Carmen"];
const surnames = ["Moreno", "Vega", "Castillo", "Navarro", "Santos", "Fuentes", "Rivera", "Mendez", "Alvarez", "Torres", "Ortega", "Marquez"];

export function createCitizenProfile(citizenId: number, arrivedAt: number, birthplace: CitizenProfile["birthplace"], education: CitizenEducation = "none"): CitizenProfile {
  const firstNames = citizenAppearance(citizenId).skirt ? femaleNames : maleNames;
  const name = `${firstNames[(citizenId - 1) % firstNames.length]} ${surnames[Math.floor((citizenId - 1) / firstNames.length) % surnames.length]}`;
  return {
    name, arrivedAt, birthplace,
    bornAt: arrivedAt - (18 + citizenId * 7 % 38) * 12 - citizenId % 12,
    wealth: 0, education, experience: {},
  };
}

/** A newborn takes the father's surname and is born on the island this month. */
export function createChildProfile(citizenId: number, month: number, parents: [number, number], fatherName: string): CitizenProfile {
  const firstNames = citizenAppearance(citizenId).skirt ? femaleNames : maleNames;
  const surname = fatherName.split(" ").slice(1).join(" ") || surnames[0];
  return {
    name: `${firstNames[(citizenId * 5 + 3) % firstNames.length]} ${surname}`,
    bornAt: month, arrivedAt: month, birthplace: "Palmarico",
    wealth: 0, education: "none", experience: {}, parentIds: [...parents],
  };
}

export function citizenAge(profile: CitizenProfile, month: number): number {
  return Math.floor((month - profile.bornAt) / 12);
}
