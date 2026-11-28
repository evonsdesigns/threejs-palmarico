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

export function citizenAge(profile: CitizenProfile, month: number): number {
  return Math.floor((month - profile.bornAt) / 12);
}
