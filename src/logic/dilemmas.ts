import type { BuildingType, GameSnapshot } from "./game";
import { calmMonths } from "./weather";
import { lifeRoll } from "./households";
import { hasCircumstance } from "./rules";

/**
 * Letters that reach El Presidente's desk now and then, each with two answers. The first
 * answer may cost money; the second never does, and is what happens if nobody replies. They are
 * drawn from the island's weather seed, so islands without one get none. All sums, odds and
 * effects are Palmarico estimates.
 */
export const dilemmaKinds = ["relief", "fever", "cave-in", "film", "expose", "festival", "refugees", "blight", "dockers", "listening-post", "smugglers", "galleon"] as const;
export type DilemmaKind = typeof dilemmaKinds[number];

/** What an answer brings: some of it at once, the rest for as long as `months` says. */
export interface Outcome {
  label: string;
  money?: number;
  /** Paid into the Swiss account. */
  swiss?: number;
  us?: number;
  ussr?: number;
  /** The island's name among tourists. */
  reputation?: number;
  settlers?: number;
  /** Months the building in question stays shut. */
  shut?: number;
  /** Months the next freighter is kept waiting. */
  delay?: number;
  months?: number;
  approval?: number;
  crime?: number;
  tourism?: number;
  /** Multipliers for all work, and for some buildings' work. */
  work?: number;
  output?: Partial<Record<BuildingType, number>>;
}

export interface Dilemma { kind: DilemmaKind; until: number; buildingId: number | null }
export interface DilemmaAnswer { kind: DilemmaKind; choice: 0 | 1; month: number }

type DilemmaState = Pick<GameSnapshot, "placed" | "population" | "buildingOperation" | "weather" | "weatherSeed" | "battle" | "modifiers" | "rules"
  | "dilemma" | "dilemmaLog" | "month" | "year">;

interface Definition {
  text: string;
  /** Whether it could happen here. A building it happens to is found by type. */
  fits(state: DilemmaState): boolean;
  at?: BuildingType;
  outcomes(population: number): readonly [Outcome, Outcome];
}

const working = (state: DilemmaState, type: BuildingType) => state.placed.find((building, index) =>
  building.type === type && !building.underConstruction && !building.demolishing && building.repairedAt === undefined && (state.buildingOperation[index] ?? 0) > 0);
const count = (state: DilemmaState, type: BuildingType) => state.placed.filter((building) => building.type === type && !building.underConstruction).length;

export const dilemmas: Record<DilemmaKind, Definition> = {
  relief: {
    text: "An American ship stands offshore with hurricane relief. The captain would like a photograph with you.",
    // Comes only after a hurricane: see `newDilemma`.
    fits: () => false,
    outcomes: () => [{ label: "Accept", money: 3000, us: 8, ussr: -8 }, { label: "We need no charity", ussr: 3, months: 6, approval: 3 }],
  },
  fever: {
    text: "Fever is spreading from house to house.",
    fits: (state) => state.population >= 25,
    outcomes: (population) => [{ label: "Buy medicine", money: -20 * population, months: 6, approval: 3 }, { label: "Let it pass", months: 5, approval: -5, work: 0.8 }],
  },
  "cave-in": {
    text: "A gallery has collapsed in the mine. Everyone got out, this time.",
    at: "mine", fits: (state) => !!working(state, "mine"),
    outcomes: () => [{ label: "Shore it up", money: -1200, shut: 2 }, { label: "Keep digging", months: 8, approval: -6 }],
  },
  film: {
    text: "A Hollywood studio wants the beach for a picture about a comic dictator.",
    fits: (state) => state.population >= 30,
    outcomes: () => [{ label: "Roll cameras", money: 2000, us: 4, months: 12, approval: -3, tourism: 12 }, { label: "Not on my beach", ussr: 3, months: 4, approval: 2 }],
  },
  "expose": {
    text: "A foreign newspaper is about to print what your cousin has been charging at the customs house.",
    fits: (state) => state.population >= 25,
    outcomes: () => [{ label: "Buy the story", money: -1000 }, { label: "Let them print it", us: -6, ussr: -3, months: 6, approval: -4 }],
  },
  festival: {
    text: "The town is asking for a harvest festival, with a band.",
    fits: (state) => state.population >= 20,
    outcomes: (population) => [{ label: "Strike up the band", money: -15 * population, months: 8, approval: 6, work: 0.97 }, { label: "Back to work", months: 4, approval: -3 }],
  },
  refugees: {
    text: "A fishing boat with six people aboard is asking to land.",
    fits: (state) => count(state, "dock") > 0 && !hasCircumstance(state, "closedShores"),
    outcomes: () => [{ label: "Let them land", settlers: 6, us: 2 }, { label: "Turn them away", us: -4, months: 4, approval: -2 }],
  },
  blight: {
    text: "Blight has been found in the fields.",
    fits: (state) => count(state, "farm") >= 2,
    outcomes: () => [{ label: "Spray every field", money: -900 }, { label: "Hope for the best", months: 6, output: { farm: 0.65 } }],
  },
  dockers: {
    text: "The dockworkers will not touch another crate until they are paid a bonus.",
    at: "dock", fits: (state) => !!working(state, "dock") && state.population >= 25,
    outcomes: () => [{ label: "Pay them", money: -500, months: 6, approval: 1 }, { label: "Let them sulk", delay: 2 }],
  },
  "listening-post": {
    text: "Washington would pay well to put an aerial on your highest hill. Moscow would notice.",
    fits: (state) => state.population >= 30,
    outcomes: () => [{ label: "Rent them the hill", money: 2500, us: 6, ussr: -12 }, { label: "No aerials", us: -2, ussr: 5 }],
  },
  smugglers: {
    text: "Some gentlemen with a fast boat would like the use of a quiet cove. They are generous.",
    fits: (state) => !state.modifiers.honest && state.population >= 25,
    outcomes: () => [{ label: "What cove?", swiss: 1500, months: 10, crime: 12 }, { label: "Send the police", us: 2, months: 4, approval: 2 }],
  },
  galleon: {
    text: "A diver has come up with a handful of Spanish silver.",
    fits: (state) => count(state, "dock") > 0,
    outcomes: () => [{ label: "Sell it abroad", money: 3000, months: 6, approval: -3 }, { label: "Put it on show", reputation: 8, months: 12, tourism: 8 }],
  },
};

/** Months to reply, and between one letter and the next. */
export const replyMonths = 6;
export const quietMonths = 12;
export const dilemmaChance = 0.09;
/** No letter repeats until this many others have come. */
const memory = 6;
/** Answers are forgotten once nothing they did can still be felt. */
export const dilemmaLogLimit = 12;

/** The letter that arrives this month, if any. */
export function newDilemma(state: DilemmaState, month: number): Dilemma | null {
  const { weatherSeed, weather, dilemmaLog } = state;
  if (weatherSeed === null || state.battle) return null;
  const last = dilemmaLog.at(-1);
  if (weather?.kind === "hurricane" && weather.struck && !dilemmaLog.some((entry) => entry.kind === "relief" && entry.month > month - quietMonths)) {
    return { kind: "relief", until: month + replyMonths, buildingId: null };
  }
  if (month - 1950 * 12 < calmMonths || last && month - last.month < quietMonths || lifeRoll(month, weatherSeed, 821) >= dilemmaChance) return null;
  const recent = new Set(dilemmaLog.slice(-memory).map((entry) => entry.kind));
  const possible = dilemmaKinds.filter((kind) => !recent.has(kind) && dilemmas[kind].fits(state));
  if (!possible.length) return null;
  const kind = possible[Math.floor(lifeRoll(month, weatherSeed, 822) * possible.length)];
  const { at } = dilemmas[kind];
  return { kind, until: month + replyMonths, buildingId: at ? working(state, at)!.id : null };
}

/** The effects of past answers that are still felt. */
export function lastingOutcomes(state: Pick<GameSnapshot, "dilemmaLog">, month: number): Outcome[] {
  return state.dilemmaLog.flatMap((entry) => {
    const outcome = dilemmas[entry.kind].outcomes(0)[entry.choice];
    return month < entry.month + (outcome.months ?? 0) ? [outcome] : [];
  });
}

const signed = (value: number) => `${value > 0 ? "+" : "−"}${Math.abs(value)}`;
const percent = (factor: number) => `${signed(Math.round((factor - 1) * 100))}%`;

/** An answer's effects in a few words. */
export function outcomeText(outcome: Outcome): string {
  const { money, swiss, us, ussr, reputation, settlers, shut, delay, months, approval, crime, tourism, work, output } = outcome;
  const lasting = [
    approval && `approval ${signed(approval)}`, crime && `crime ${signed(crime)}`, tourism && `tourism ${signed(tourism)}`,
    work && `work ${percent(work)}`, ...Object.entries(output ?? {}).map(([type, factor]) => `${type}s ${percent(factor)}`),
  ].filter(Boolean).join(", ");
  const text = [
    money && `${money > 0 ? "+" : "−"}$${Math.abs(money).toLocaleString()}`, swiss && `$${swiss.toLocaleString()} for your Swiss account`,
    us && `U.S. ${signed(us)}`, ussr && `U.S.S.R. ${signed(ussr)}`, reputation && `reputation ${signed(reputation)}`,
    settlers && `${settlers} settlers`, shut && `mine shut ${shut} months`, delay && `freighter ${delay} months late`,
    lasting && `${lasting} for ${months} months`,
  ].filter(Boolean).join(" · ");
  return text ? text[0].toUpperCase() + text.slice(1) : "";
}
