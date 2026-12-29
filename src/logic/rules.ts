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
/** Reigns with a goal are judged in January of this year. */
export const reckoningYear = 1970;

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
  /** The score when the reign was judged. */
  finalScore?: number;
}
export const defaultRules: GameRules = { goal: "open", circumstances: [], difficulty: 100, sandbox: false };

export function hasCircumstance(state: { rules?: GameRules }, id: CircumstanceId): boolean {
  return state.rules?.circumstances.includes(id) ?? false;
}

/** Sandbox decrees, typed in the Options menu. */
export const decrees = {
  windfall: "$20,000 for the treasury",
  siesta: "Everyone's needs are met a little",
  scholars: "Three graduates arrive",
  farewell: "The selected citizen leaves the island",
  exodus: "Half the island leaves",
} as const;
export type DecreeId = keyof typeof decrees;
