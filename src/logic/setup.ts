import { islandShapes, mineralRichnesses, shapeForSeed, terrainStyles, type IslandShape, type MineralRichness, type TerrainStyle } from "./terrain";
import { circumstanceIds, circumstances, goalIds, type CircumstanceId, type GameRules, type GoalId } from "./rules";
import { mapIds, type MapId } from "./maps";

/**
 * New-game setup: map seed, island size, terrain style, mineral richness, economic difficulty, starting population, political
 * stability and sandbox. Choices travel in the page URL so a new island can be started
 * by reloading. Amounts are Palmarico estimates.
 */
export const difficulties = ["easy", "normal", "hard"] as const;
export type Difficulty = typeof difficulties[number];
export const stabilities = ["stable", "normal", "unstable"] as const;
export type Stability = typeof stabilities[number];
/** Founders on a new island (the original started with 30–70); bigger starts get more farms. */
export const startingPopulations = [20, 30, 40] as const;
export const defaultStartingPopulation = 30;
export const islandSizes = ["small", "medium", "large"] as const;
export type IslandSize = typeof islandSizes[number];
/** Island width in tiles for each size. */
export const islandSizeTiles: Record<IslandSize, number> = { small: 192, medium: 256, large: 320 };
export const islandSizeDetails: Record<IslandSize, string> = {
  small: "Small (192 tiles across)", medium: "Medium (256 tiles across)", large: "Large (320 tiles across)",
};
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
  flat: "Flat: gentle lowlands, little rock", rolling: "Rolling: hills and a volcanic massif", mountainous: "Mountainous: high hills and three ranges",
};
export const mineralDetails: Record<MineralRichness, string> = {
  scarce: "Scarce: half the scattered ore veins", normal: "Normal", rich: "Rich: twice the scattered ore veins",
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
export const difficultyMoney: Record<Difficulty, number> = { easy: 10000, normal: 4000, hard: 1000 };
export const sandboxMoney = 1_000_000;
export const difficultyDetails: Record<Difficulty, string> = {
  easy: "$10,000 to start",
  normal: "$4,000 to start",
  hard: "$1,000 to start",
};
export const stabilityDetails: Record<Stability, { label: string; approval: number; rebels: number }> = {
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
  return {
    map: custom ? "palmarico" : pick(mapIds, params.get("map"), "palmarico"),
    ...(custom ? { custom } : {}),
    seed: Number.isInteger(seed) && seed > 0 && seed < 2 ** 31 ? seed : defaultSeed,
    size: pick(islandSizes, params.get("size"), "medium"),
    shape: pick(shapeChoices, params.get("shape"), "varied"),
    terrain: pick(terrainStyles, params.get("terrain"), "rolling"),
    minerals: pick(mineralRichnesses, params.get("minerals"), "normal"),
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
export function setupDifficulty(setup: Pick<IslandSetup, "difficulty" | "stability" | "terrain" | "minerals" | "sandbox" | "circumstances">): number {
  if (setup.sandbox) return 10;
  return 100 + { easy: -25, normal: 0, hard: 25 }[setup.difficulty] + { stable: -15, normal: 0, unstable: 20 }[setup.stability]
    + { flat: -5, rolling: 0, mountainous: 10 }[setup.terrain] + { scarce: 10, normal: 0, rich: -10 }[setup.minerals]
    + setup.circumstances.reduce((sum, id) => sum + circumstances[id].difficulty, 0);
}

export function setupRules(setup: IslandSetup): GameRules {
  return { goal: setup.goal, circumstances: setup.circumstances, difficulty: setupDifficulty(setup), sandbox: setup.sandbox };
}

export function randomSeed(): number {
  return 1 + Math.floor(Math.random() * 999_999);
}
