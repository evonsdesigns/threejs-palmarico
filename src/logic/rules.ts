/**
 * The rules a reign is played under: what it will be judged by, any special circumstances,
 * and how hard the setup was. All points and percentages are Palmarico estimates.
 */
export interface GoalWeights {
  happy: number;
  content: number;
  unhappy: number;
  /** Points per $1,000. */
  treasury: number;
  buildings: number;
  swiss: number;
}

export const goals = {
  open: { label: "Open-ended", summary: "No final reckoning." },
  legacy: { label: "A name in the history books", summary: "A bit of everything.", weights: { happy: 2, content: 1, unhappy: -2, treasury: 1, buildings: 1, swiss: 5 } },
  joy: { label: "The happiest island", summary: "Only happiness counts.", weights: { happy: 4, content: 2, unhappy: -4, treasury: 0, buildings: 0, swiss: 0 } },
  fortune: { label: "A comfortable retirement", summary: "Only the Swiss account counts.", weights: { happy: 0, content: 0, unhappy: 0, treasury: 0, buildings: 0, swiss: 20 } },
  tycoon: { label: "Caribbean powerhouse", summary: "Treasury and buildings count.", weights: { happy: 0, content: 0, unhappy: 0, treasury: 2, buildings: 2, swiss: 0 } },
} as const satisfies Record<string, { label: string; summary: string; weights?: GoalWeights }>;
export type GoalId = keyof typeof goals;
export const goalIds = Object.keys(goals) as GoalId[];
/** Years a reign with a goal may last before it is judged. */
export const reignLengths = [10, 20, 30, 40, 50, 70] as const;
export const usualReign = 20;
/** The reign is judged in January of this year. */
export function reckoningYear(rules: Pick<GameRules, "years">): number {
  return 1950 + (rules.years ?? usualReign);
}

/** How many times the usual droughts, rains and storms come, for each stop on the random-events scale. */
export const eventOdds = [0, 0.5, 1, 1.5, 2, 3] as const;
export const usualEvents = 2;
export const eventDetails = ["Clear skies all year", "Little weather", "The usual droughts and storms", "Rough weather", "Twice the usual droughts and storms", "One storm after another"] as const;

export const circumstances = {
  closedShores: { label: "Closed shores", summary: "Nobody immigrates; only recruits from overseas come.", difficulty: 35 },
  restlessHills: { label: "Restless hills", summary: "The discontented turn rebel far more readily.", difficulty: 15 },
  watchedBallots: { label: "Watched ballots", summary: "Elections cannot be rigged.", difficulty: 5 },
  farAway: { label: "Far from anywhere", summary: "Half the tourists, but no superpower will invade.", difficulty: 10 },
} as const satisfies Record<string, { label: string; summary: string; difficulty: number }>;
export type CircumstanceId = keyof typeof circumstances;
export const circumstanceIds = Object.keys(circumstances) as CircumstanceId[];

export interface GameRules {
  goal: GoalId;
  circumstances: CircumstanceId[];
  /** Percent; multiplies the score. */
  difficulty: number;
  sandbox: boolean;
  /** Stop on `eventOdds`; absent is the usual one. */
  events?: number;
  years?: number;
  /** The score when the reign was judged. */
  finalScore?: number;
}
export const defaultRules: GameRules = { goal: "open", circumstances: [], difficulty: 100, sandbox: false };

export function hasCircumstance(state: { rules?: GameRules }, id: CircumstanceId): boolean {
  return state.rules?.circumstances.includes(id) ?? false;
}

/** Cheats, in the menu under the tilde key. */
export const cheats = {
  windfall: "$20,000 for the treasury",
  siesta: "Everyone's needs are met a little",
  finish: "Finish all construction",
  scholars: "Three graduates arrive",
  farewell: "The selected citizen leaves the island",
  exodus: "Half the island leaves",
} as const;
export type CheatId = keyof typeof cheats;
