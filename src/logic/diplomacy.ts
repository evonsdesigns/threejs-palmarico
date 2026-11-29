import type { BuildingType, GameSnapshot } from "./game";

/**
 * Foreign aid and alliances. Aid arrives as twelve monthly payments that stop while
 * relations with the donor are poor, plus experts who settle on the island; trade
 * delegations may grant a free building; alliances station a foreign base. Amounts are
 * Palmarico estimates.
 */
export type Superpower = "us" | "ussr";

export interface AidProgram {
  donor: Superpower;
  until: number;
  monthly: number;
}

export const aidMonths = 12;
export const aidMonthly = 250;
/** Donor relations below this suspend payments for the month. */
export const aidRelationFloor = 35;
export const aidExperts: Record<Superpower, { count: number; education: "college" | "none"; label: string }> = {
  us: { count: 2, education: "college", label: "two American-trained engineers" },
  ussr: { count: 4, education: "none", label: "four Soviet laborers" },
};
/** Buildings a trade delegation may grant for free. */
export const delegationGrants: Record<Superpower, BuildingType> = { us: "clinic", ussr: "high-school" };
/** Relations lost each month with the superpower you are not allied with. */
export const rivalDrift = 1;
export const superpowerNames: Record<Superpower, string> = { us: "U.S.", ussr: "Soviet" };

export function newAidProgram(donor: Superpower, month: number): AidProgram {
  return { donor, until: month + aidMonths, monthly: aidMonthly };
}

/** This month's aid payments and the programs still running afterward. */
export function aidPayments(programs: readonly AidProgram[], superpowers: GameSnapshot["superpowers"], month: number) {
  let paid = 0;
  const suspended: Superpower[] = [];
  for (const program of programs) {
    if (program.until <= month) continue;
    if (superpowers[program.donor] < aidRelationFloor) suspended.push(program.donor);
    else paid += program.monthly;
  }
  return { paid, suspended, remaining: programs.filter((program) => program.until > month + 1) };
}

/** The power an active alliance edict ties the island to, if any. */
export function alliances(state: Pick<GameSnapshot, "activeEdicts">): Superpower[] {
  return (["us", "ussr"] as const).filter((power) => state.activeEdicts.some((entry) => entry.id === `${power}-alliance`));
}
