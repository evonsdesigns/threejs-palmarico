import { isPlant } from "./landscaping";
import { buildings, type BuildingType, type GameSnapshot, type PlacedBuilding } from "./game";
import { monthSeconds } from "./calendar";
import { rotatedTiles } from "./grid";
import { canWork } from "./households";
import { workConditionOutput } from "./work-conditions";

/**
 * Construction sites and laborer crews.
 *
 * All point values and rates here are Palmarico estimates. The strategy guide only says
 * that buildings list "construction points", that experienced builders work several
 * times faster than novices and that leveling ground runs at the same rate for everyone.
 */
export interface ConstructionSite {
  buildingId: number;
  /** Treasury price actually paid, used for cancellation refunds. */
  cost: number;
  /** Points needed to fell trees standing on the footprint. */
  clearing: number;
  /** Points needed to level the pad. */
  preparation: number;
  /** Points needed for the structure itself. */
  structure: number;
  /** Completed points across all phases. */
  progress: number;
  priority: boolean;
  placedAt: number;
  /** Set when the crew is taking an existing building down; `structure` is the work to dismantle it. */
  demolition?: true;
  /** Set when an idle construction office is clearing rubble unasked: any other job comes first. */
  tidying?: true;
  /**
   * Shacks and rubble standing on the lot, which the crew takes down first: each is gone
   * once `progress` reaches its `until`. Their work is part of `clearing`.
   */
  shacks?: { buildingId: number; until: number }[];
  /** Real seconds left before builders set out to tear anything down, so a slip can be undone. */
  wait?: number;
}

/** Seconds between marking something for demolition and the crew setting out. */
export const demolitionWait = 10;

/** What informal housing a new building may be plotted over. */
export function clearable(type: BuildingType): boolean {
  return type === "shack" || type === "rubble";
}

/** Shacks and rubble due to make way for a new building: their ID to the new building's. */
export function shacksMakingWay(sites: readonly ConstructionSite[]): Map<number, number> {
  return new Map(sites.flatMap((site) => (site.shacks ?? []).map((shack) => [shack.buildingId, site.buildingId] as const)));
}

export type ConstructionPhase = "clearing" | "preparing" | "building";
export const constructionPhaseLabels: Record<ConstructionPhase, string> = {
  clearing: "Clearing the lot", preparing: "Preparing ground", building: "Building",
};
export const constructionModes = ["instant", "sites"] as const;
export type ConstructionMode = typeof constructionModes[number];

/** Laborers allowed on one site; more offices let several sites rise at once. */
export const constructionCrewLimit = 8;
/** Construction points one novice laborer completes per month. */
export const laborerPointsPerMonth = 40;
/**
 * How much more a laborer gets done while standing on the site, making up for the part of
 * the month spent walking, eating and sleeping. It grows with the length of the month, so a
 * spell on the site is worth the same however fast the calendar runs.
 */
export const onSitePace = 0.8 * monthSeconds;
/** Laborer-equivalents the palace staff provide when no construction office is working. */
export const palaceCrewLaborers = 2;
export const treeClearingPoints = 40;
export const preparationPointsPerTile = 15;

/** Buildings that are placed directly rather than raised by construction crews. */
export function instantConstruction(type: BuildingType): boolean {
  return type === "road" || isPlant(type) || type === "shack" || type === "rubble" || type === "palace" || !!buildings.find((item) => item.id === type)!.landmark;
}

export function isBuilt(building: Pick<PlacedBuilding, "underConstruction">): boolean {
  return !building.underConstruction;
}

export function constructionPoints(type: BuildingType, rotation: PlacedBuilding["rotation"] = 0, trees = 0) {
  const definition = buildings.find((item) => item.id === type)!;
  const [sizeX, sizeZ] = rotatedTiles(definition.tiles, rotation ?? 0);
  const tiles = sizeX * sizeZ;
  return {
    clearing: Math.max(0, Math.floor(trees)) * treeClearingPoints,
    preparation: tiles * preparationPointsPerTile,
    structure: Math.round(150 + tiles * 25 + Math.sqrt(definition.cost) * 12),
  };
}

/** Share of the building work needed to take a building apart (estimate). */
export const demolitionShare = 0.4;

/** Points a crew needs to dismantle a finished building. */
export function demolitionPoints(type: BuildingType, rotation: PlacedBuilding["rotation"] = 0): number {
  return Math.max(laborerPointsPerMonth, Math.round(constructionPoints(type, rotation).structure * demolitionShare));
}

export function constructionTotal(site: Pick<ConstructionSite, "clearing" | "preparation" | "structure">): number {
  return site.clearing + site.preparation + site.structure;
}

export function constructionFraction(site: ConstructionSite): number {
  const total = constructionTotal(site);
  return total <= 0 ? 1 : Math.max(0, Math.min(1, site.progress / total));
}

/** Fraction of the structure phase itself, used for the rising model. */
export function structureFraction(site: ConstructionSite): number {
  return site.structure <= 0 ? 1 : Math.max(0, Math.min(1, (site.progress - site.clearing - site.preparation) / site.structure));
}

export function constructionPhase(site: ConstructionSite): ConstructionPhase {
  if (site.progress < site.clearing) return "clearing";
  if (site.progress < site.clearing + site.preparation) return "preparing";
  return "building";
}

/** Unspent share of the price; work already done is not recovered (estimate). */
export function constructionRefund(site: ConstructionSite): number {
  return Math.floor(site.cost * (1 - constructionFraction(site)));
}

/** Priority sites first, then placement order; rubble cleared in spare time waits for everything else. */
export function constructionQueue(sites: readonly ConstructionSite[]): ConstructionSite[] {
  return sites.map((site, order) => ({ site, order }))
    .sort((a, b) => Number(b.site.priority) - Number(a.site.priority) || Number(a.site.tidying ?? false) - Number(b.site.tidying ?? false) || a.order - b.order)
    .map((entry) => entry.site);
}

export interface ConstructionCrews {
  /** Laborers (or laborer-equivalents) working on each site, by building ID. */
  laborers: Map<number, number>;
  /** Construction points each site completes per month while building. */
  rates: Map<number, number>;
  /** Base points per month for clearing and grading, which skill does not speed up. */
  baseRates: Map<number, number>;
  /** Individual laborers dispatched to a site: citizen ID to building ID. */
  assignments: Map<number, number>;
  /** Laborers physically working on each site right now, by building ID. */
  onSite: Map<number, number>;
  /** Site the palace crew is working on, if no office crew is available. */
  palaceCrewSite: number | null;
}

type CrewState = Pick<GameSnapshot, "placed" | "constructionSites" | "employmentMode" | "citizenIds"
  | "citizenWorkplaces" | "buildingOperation" | "buildingSkill" | "prisoners">
  & Partial<Pick<GameSnapshot, "buildingSeniority" | "unreachableBuildings" | "laborersOnSite" | "citizenSchools" | "lifeMode" | "citizenProfiles" | "month" | "year">>;

/** Estimated building-phase speed from the office's retained laborer experience (max 2.5x). */
export function laborerSkillMultiplier(skill: number): number {
  return 1 + Math.max(0, skill) / 10;
}

export function constructionCrews(state: CrewState): ConstructionCrews {
  const crews: ConstructionCrews = {
    laborers: new Map(), rates: new Map(), baseRates: new Map(), assignments: new Map(), onSite: new Map(), palaceCrewSite: null,
  };
  // Sites nobody can walk to are left alone rather than built from afar.
  const blocked = new Set(state.unreachableBuildings ?? []);
  let queue = constructionQueue(state.constructionSites).filter((site) => !blocked.has(site.buildingId) && !site.wait);
  if (!queue.length) return crews;
  const offices = state.placed.flatMap((building, index) => building.type === "construction-office"
    && !building.underConstruction && state.buildingOperation[index] > 0 ? [index] : []);
  // `pace` is 0.8 under Easy-does-it working conditions at the laborer's office, and higher with seniors or elites there.
  const workforce: { citizenId: number | null; multiplier: number; pace: number }[] = [];
  if (state.employmentMode === "individual") {
    const officeIndices = new Map(offices.map((index) => [state.placed[index].id, index]));
    const detained = new Set(state.prisoners.map((entry) => entry.citizenId));
    for (const id of [...state.citizenIds].sort((a, b) => a - b)) {
      const office = officeIndices.get(state.citizenWorkplaces[id] ?? -1);
      if (office === undefined || detained.has(id)) continue;
      workforce.push({ citizenId: id, multiplier: laborerSkillMultiplier(state.buildingSkill[office] ?? 0), pace: workConditionOutput(state.placed[office]) * (state.buildingSeniority?.[office] ?? 1) });
    }
  } else {
    for (const index of offices) {
      const count = Math.round(state.buildingOperation[index] * constructionCrewLimit);
      for (let i = 0; i < count; i++) workforce.push({ citizenId: null, multiplier: 1, pace: workConditionOutput(state.placed[index]) });
    }
  }
  const palace = state.placed.some((building) => building.type === "palace");
  // Clearing rubble is spare-time work for an office's crew, never for the palace's.
  if (!workforce.length) queue = queue.filter((site) => !site.tidying);
  if (!queue.length) return crews;
  // Without an office crew, the palace drafts idle adults to walk out and build the first site.
  let palaceCrew = false;
  if (!workforce.length && palace && state.employmentMode === "individual") {
    const detained = new Set(state.prisoners.map((entry) => entry.citizenId));
    for (const id of [...state.citizenIds].sort((a, b) => a - b)) {
      if (workforce.length >= palaceCrewLaborers) break;
      if (state.citizenWorkplaces[id] !== null || (state.citizenSchools?.[id] ?? null) !== null || detained.has(id)) continue;
      if (state.lifeMode && state.citizenProfiles && state.month !== undefined && state.year !== undefined
        && !canWork({ lifeMode: state.lifeMode, citizenProfiles: state.citizenProfiles, month: state.month, year: state.year }, id)) continue;
      workforce.push({ citizenId: id, multiplier: 1, pace: 1 });
    }
    palaceCrew = workforce.length > 0;
  }
  // Once the scene reports who is standing on the sites, only those laborers make progress.
  const present = state.laborersOnSite ? new Set(state.laborersOnSite) : null;
  if (!workforce.length) {
    // An abstract palace crew only stands in when nobody's footsteps are being tracked.
    if (!palace || present) return crews;
    const site = queue[0];
    crews.palaceCrewSite = site.buildingId;
    crews.laborers.set(site.buildingId, palaceCrewLaborers);
    crews.rates.set(site.buildingId, palaceCrewLaborers * laborerPointsPerMonth);
    crews.baseRates.set(site.buildingId, palaceCrewLaborers * laborerPointsPerMonth);
    crews.onSite.set(site.buildingId, palaceCrewLaborers);
    return crews;
  }
  if (palaceCrew) crews.palaceCrewSite = queue[0].buildingId;
  let next = 0;
  for (const site of queue) {
    let count = 0;
    while (count < constructionCrewLimit && next < workforce.length) {
      const laborer = workforce[next++];
      count++;
      if (laborer.citizenId !== null) crews.assignments.set(laborer.citizenId, site.buildingId);
      // A laborer still walking over, resting at home or at a service builds nothing.
      if (present && laborer.citizenId !== null && !present.has(laborer.citizenId)) continue;
      crews.onSite.set(site.buildingId, (crews.onSite.get(site.buildingId) ?? 0) + 1);
      const points = laborer.pace * laborerPointsPerMonth * (present && laborer.citizenId !== null ? onSitePace : 1);
      crews.rates.set(site.buildingId, (crews.rates.get(site.buildingId) ?? 0) + laborer.multiplier * points);
      crews.baseRates.set(site.buildingId, (crews.baseRates.get(site.buildingId) ?? 0) + points);
    }
    if (count) crews.laborers.set(site.buildingId, count);
    if (next >= workforce.length || palaceCrew) break;
  }
  return crews;
}

/** Advances one site by `months` of crew time, applying base speed before the structure phase. */
export function advanceSite(site: ConstructionSite, rate: number, baseRate: number, months: number): ConstructionSite {
  let remaining = months;
  let progress = site.progress;
  const groundwork = site.clearing + site.preparation;
  if (progress < groundwork && baseRate > 0) {
    const needed = (groundwork - progress) / baseRate;
    const used = Math.min(remaining, needed);
    progress += used * baseRate;
    remaining -= used;
  }
  if (remaining > 0 && progress >= groundwork && rate > 0) progress += remaining * rate;
  return { ...site, progress: Math.min(constructionTotal(site), progress) };
}

/** Estimated months until completion at the current crew rate, or null if nobody is working. */
export function constructionEta(site: ConstructionSite, rate: number, baseRate: number): number | null {
  if (rate <= 0 || baseRate <= 0) return null;
  const groundwork = Math.max(0, site.clearing + site.preparation - site.progress);
  const structure = Math.max(0, constructionTotal(site) - Math.max(site.progress, site.clearing + site.preparation));
  return groundwork / baseRate + structure / rate;
}
