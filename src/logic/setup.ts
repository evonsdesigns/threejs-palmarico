import { islandShapes, mineralRichnesses, shapeForSeed, terrainStyles, usualCover, type IslandShape, type MineralRichness, type TerrainStyle } from "./terrain";
import { circumstanceIds, circumstances, eventOdds, goalIds, reignLengths, usualEvents, usualReign, type CircumstanceId, type GameRules, type GoalId } from "./rules";
import { mapIds, type MapId } from "./maps";

/**
 * New-game setup: map seed, island size, terrain style, mineral richness, economic difficulty, starting population, political
 * stability and sandbox. Choices travel in the page URL so a new island can be started
 * by reloading. Amounts are Palmarico estimates.
 */
export const difficulties = ["broke", "hard", "normal", "easy", "rich"] as const;
export type Difficulty = typeof difficulties[number];
export const stabilities = ["volatile", "unstable", "normal", "stable", "secure"] as const;
export type Stability = typeof stabilities[number];
/** Founders on a new island (the original started with 30–70); bigger starts get more farms. */
export const startingPopulations = [20, 30, 40, 50, 60] as const;
export const defaultStartingPopulation = 30;
export const islandSizes = ["tiny", "small", "modest", "medium", "broad", "large"] as const;
export type IslandSize = typeof islandSizes[number];
/** Island width in tiles for each size. */
export const islandSizeTiles: Record<IslandSize, number> = { tiny: 160, small: 192, modest: 224, medium: 256, broad: 288, large: 320 };
export const islandSizeDetails: Record<IslandSize, string> = {
  tiny: "Tiny (160 tiles across)", small: "Small (192 tiles across)", modest: "Modest (224 tiles across)",
  medium: "Medium (256 tiles across)", broad: "Broad (288 tiles across)", large: "Large (320 tiles across)",
};
/** Stops on the vegetation and water scales; the middle one is the usual island. */
export const coverLevels = [1, 2, 3, 4, 5] as const;
export const vegetationDetails = ["Nearly bare", "Sparse jungle", "Patches of jungle", "Thick jungle", "Overgrown"] as const;
export const waterDetails = ["A broad, solid island", "Few inlets", "Some inlets", "Many inlets", "Less land, cut up by the sea"] as const;
/** "varied" lets the seed choose the outline. */
export const shapeChoices = ["varied", ...islandShapes] as const;
export type ShapeChoice = typeof shapeChoices[number];
export const shapeDetails: Record<ShapeChoice, string> = {
  varied: "Varied: the seed picks the outline", round: "Round", long: "Long and narrow",
  crescent: "Crescent around a bay", twin: "Twin lobes joined by a neck", jagged: "Jagged coast, bays and peninsulas",
};
/** The island outline a setup produces. */
export function resolvedShape(setup: Pick<IslandSetup, "seed" | "shape">): IslandShape {
  return setup.shape === "varied" ? shapeForSeed(setup.seed) : setup.shape;
}
export const terrainStyleDetails: Record<TerrainStyle, string> = {
  flat: "Flat: lowlands, little rock", gentle: "Gentle: low hills", rolling: "Rolling: hills and a volcanic massif",
  hilly: "Hilly: steep hills and a high massif", mountainous: "Mountainous: high hills and three ranges",
};
export const mineralDetails: Record<MineralRichness, string> = {
  barren: "Barren: hardly any ore veins", scarce: "Scarce: half the usual ore veins", normal: "The usual ore veins",
  rich: "Rich: twice the usual ore veins", abundant: "Abundant: three times the usual ore veins",
};

/** The size name for a terrain width, if it is one of the standard sizes. */
export function islandSizeOf(tiles: number): IslandSize | null {
  return islandSizes.find((size) => islandSizeTiles[size] === tiles) ?? null;
}

export interface IslandSetup {
  /** "palmarico" is a generated island; the others are real places with fixed land. */
  map: MapId;
  /** An island drawn in the editor, by id, used instead of `map`. */
  custom?: string;
  seed: number;
  size: IslandSize;
  shape: ShapeChoice;
  terrain: TerrainStyle;
  minerals: MineralRichness;
  vegetation: number;
  water: number;
  /** Random events: a stop on `eventOdds`. */
  events: number;
  /** Years until a reign with a goal is judged. */
  years: number;
  difficulty: Difficulty;
  population: number;
  stability: Stability;
  sandbox: boolean;
  goal: GoalId;
  circumstances: CircumstanceId[];
  /** Whether the URL chose a difficulty (development builds otherwise start rich for testing). */
  explicitDifficulty: boolean;
}

export const defaultSeed = 1959;
export const difficultyMoney: Record<Difficulty, number> = { broke: 0, hard: 1000, normal: 4000, easy: 10000, rich: 20000 };
export const sandboxMoney = 1_000_000;
export const difficultyDetails: Record<Difficulty, string> = {
  broke: "An empty treasury to start",
  hard: "$1,000 to start",
  normal: "$4,000 to start",
  easy: "$10,000 to start",
  rich: "$20,000 to start",
};
export const stabilityDetails: Record<Stability, { label: string; approval: number; rebels: number }> = {
  volatile: { label: "Volatile: −20 approval, many more rebels", approval: -20, rebels: 0.04 },
  secure: { label: "Secure: +20 approval, hardly any rebels", approval: 20, rebels: -0.04 },
  stable: { label: "Stable: +10 approval, fewer rebels", approval: 10, rebels: -0.02 },
  normal: { label: "Normal", approval: 0, rebels: 0 },
  unstable: { label: "Unstable: −10 approval, more rebels", approval: -10, rebels: 0.02 },
};

const pick = <T extends string>(values: readonly T[], value: string | null, fallback: T): T =>
  values.find((item) => item === value) ?? fallback;

export function parseSetup(params: URLSearchParams): IslandSetup {
  const seed = Number(params.get("seed"));
  const population = Number(params.get("population"));
  const custom = params.get("custom");
  const level = (key: string, stops: readonly number[], usual: number) => {
    const value = Number(params.get(key) ?? NaN);
    return stops.includes(value) ? value : usual;
  };
  return {
    map: custom ? "palmarico" : pick(mapIds, params.get("map"), "palmarico"),
    ...(custom ? { custom } : {}),
    seed: Number.isInteger(seed) && seed > 0 && seed < 2 ** 31 ? seed : defaultSeed,
    size: pick(islandSizes, params.get("size"), "medium"),
    shape: pick(shapeChoices, params.get("shape"), "varied"),
    terrain: pick(terrainStyles, params.get("terrain"), "rolling"),
    minerals: pick(mineralRichnesses, params.get("minerals"), "normal"),
    vegetation: level("vegetation", coverLevels, usualCover),
    water: level("water", coverLevels, usualCover),
    events: level("events", eventOdds.map((_, index) => index), usualEvents),
    years: level("years", reignLengths, usualReign),
    difficulty: pick(difficulties, params.get("difficulty"), "normal"),
    population: startingPopulations.some((value) => value === population) ? population : defaultStartingPopulation,
    stability: pick(stabilities, params.get("stability"), "normal"),
    sandbox: params.has("sandbox"),
    goal: pick(goalIds, params.get("goal"), "open"),
    circumstances: circumstanceIds.filter((id) => (params.get("circumstances") ?? "").split(",").includes(id)),
    explicitDifficulty: params.has("difficulty"),
  };
}

/** URL parameters for a normal island with these choices. */
export function setupParams(setup: Omit<IslandSetup, "explicitDifficulty">): URLSearchParams {
  const params = new URLSearchParams();
  params.set("normal-start", "");
  if (setup.custom) params.set("custom", setup.custom);
  else if (setup.map !== "palmarico") params.set("map", setup.map);
  params.set("seed", String(setup.seed));
  params.set("size", setup.size);
  params.set("shape", setup.shape);
  params.set("terrain", setup.terrain);
  params.set("minerals", setup.minerals);
  if (setup.vegetation !== usualCover) params.set("vegetation", String(setup.vegetation));
  if (setup.water !== usualCover) params.set("water", String(setup.water));
  if (setup.events !== usualEvents) params.set("events", String(setup.events));
  if (setup.years !== usualReign) params.set("years", String(setup.years));
  params.set("difficulty", setup.difficulty);
  params.set("population", String(setup.population));
  params.set("stability", setup.stability);
  if (setup.goal !== "open") params.set("goal", setup.goal);
  if (setup.circumstances.length) params.set("circumstances", setup.circumstances.join(","));
  if (setup.sandbox) params.set("sandbox", "");
  return params;
}

export function startingMoney(setup: IslandSetup, development: boolean, developmentMoney: number): number {
  if (setup.sandbox) return sandboxMoney;
  if (development && !setup.explicitDifficulty) return developmentMoney;
  return difficultyMoney[setup.difficulty];
}

/** How hard a setup is, in percent; it multiplies the final score. */
export function setupDifficulty(setup: Pick<IslandSetup, "difficulty" | "stability" | "terrain" | "minerals" | "sandbox" | "circumstances" | "vegetation" | "water" | "events">): number {
  if (setup.sandbox) return 10;
  return 100 + { broke: 35, hard: 25, normal: 0, easy: -25, rich: -40 }[setup.difficulty] + { volatile: 35, unstable: 20, normal: 0, stable: -15, secure: -25 }[setup.stability]
    + { flat: -5, gentle: -3, rolling: 0, hilly: 5, mountainous: 10 }[setup.terrain] + { barren: 15, scarce: 10, normal: 0, rich: -10, abundant: -15 }[setup.minerals]
    + (usualCover - setup.vegetation) * 2 + (setup.water - usualCover) * 3 + (setup.events - usualEvents) * 4
    + setup.circumstances.reduce((sum, id) => sum + circumstances[id].difficulty, 0);
}

export function setupRules(setup: IslandSetup): GameRules {
  return { goal: setup.goal, circumstances: setup.circumstances, difficulty: setupDifficulty(setup), sandbox: setup.sandbox, events: setup.events, years: setup.years };
}

export function randomSeed(): number {
  return 1 + Math.floor(Math.random() * 999_999);
}
