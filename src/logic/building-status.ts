import { definitionOf, effectOf } from "./building-form";
import { constructionCrews } from "./construction";
import { currentMonthIndex } from "./edicts";
import { missingRequirement, planCitizenAssignments, type GameSnapshot } from "./game";
import { buildingRent, isHome } from "./housing";
import { commodityLabels, finishedStock, isFactory, type Commodity } from "./inventory";
import { treesPerLoad } from "./resources";

/**
 * One consistent answer to "why isn't this building working?". Each issue has a short
 * label for the inspector header, a sentence explaining it and, where the player can do
 * something about it, a suggested fix. Issues come in the order the simulation applies
 * them, so the first stopping issue is the real reason.
 */
export type StatusTone = "ok" | "warning" | "stopped";

export interface BuildingIssue {
  label: string;
  detail: string;
  fix?: string;
  tone: Exclude<StatusTone, "ok">;
}

export interface BuildingStatus {
  label: string;
  tone: StatusTone;
  issues: BuildingIssue[];
}

export function buildingStatus(state: GameSnapshot, index: number): BuildingStatus {
  const building = state.placed[index];
  if (!building) throw new Error("Cannot describe a missing building.");
  const definition = definitionOf(building);
  const effect = effectOf(building);
  const month = currentMonthIndex(state);
  const issues: BuildingIssue[] = [];
  const finish = (fallback: string): BuildingStatus => {
    const first = issues.find((issue) => issue.tone === "stopped") ?? issues[0];
    return first ? { label: first.label, tone: first.tone, issues } : { label: fallback, tone: "ok", issues };
  };

  if (building.type === "rubble") {
    issues.push({ label: "Rubble", tone: "stopped", detail: "This abandoned shack has fallen apart; nobody can live here.", fix: "Demolish it to clear the lot for free." });
    return finish("Rubble");
  }
  const unreachable = state.unreachableBuildings?.includes(building.id) ?? false;
  if (building.underConstruction) {
    const crews = constructionCrews(state);
    const crew = crews.laborers.get(building.id) ?? 0;
    const working = crews.onSite.get(building.id) ?? 0;
    issues.push(unreachable
      ? { label: "Builders can't reach it", tone: "stopped", detail: "Laborers found no walking path to this site, so work has stopped.", fix: "Clear buildings or trees around it, or lay a road to it." }
      : crew > 0
      ? { label: "Under construction", tone: "stopped", detail: working > 0
        ? `${working} of ${crew} laborer${crew === 1 ? " is" : "s are"} on site building it.`
        : `${crew} laborer${crew === 1 ? " is" : "s are"} assigned, but none is on site yet; work only advances while they are there.` }
      : { label: "Waiting for builders", tone: "stopped", detail: "No construction crew is working here yet.", fix: "Build or staff a Construction Office, or give this site high priority." });
    return finish("Under construction");
  }
  if (unreachable) {
    issues.push({ label: "Unreachable", tone: building.demolishing ? "stopped" : "warning",
      detail: building.demolishing ? "Construction workers can't reach it, so demolition has stopped." : "Citizens found no walking path here, so workers and visitors may not arrive.",
      fix: "Clear buildings or trees around it, or lay a road to it." });
  }
  if (building.demolishing) {
    issues.push({ label: "Being demolished", tone: "warning", detail: "" });
  }
  if (building.ally) return finish("Allied base");

  if (building.repairedAt !== undefined) {
    const left = Math.max(1, building.repairedAt - month);
    issues.push({ label: "Storm damage", tone: "stopped", detail: `Closed for repairs for ${left} more month${left === 1 ? "" : "s"}.` });
    return finish("Storm damage");
  }

  if (state.modifiers.closedBuildingTypes.includes(building.type)) {
    issues.push({ label: "Closed by edict", tone: "stopped", detail: `An active edict has closed every ${definition.name}.`, fix: "It reopens when the edict ends." });
    return finish("Closed");
  }

  const requirement = missingRequirement(building.type, state);
  if (requirement) issues.push({ label: "Missing prerequisite", tone: "stopped", detail: `${requirement}.`, fix: "Build what it needs nearby or anywhere on the island." });

  if (effect.powerDemand && !state.powered[index]) {
    issues.push(state.power.coverage[index]
      ? { label: "Blackout", tone: "stopped", detail: "It is within reach of the grid, but the power plants supply less than the grid needs.", fix: "Staff the power plant or build another one." }
      : { label: "No power", tone: "stopped", detail: "It needs electricity and is outside the reach of a staffed power plant or substation.", fix: "Build a power plant or an electric substation within range." });
  }

  const jobs = building.workerLimit ?? definition.jobs;
  if (definition.jobs > 0) {
    const staff = state.employmentMode === "individual"
      ? state.citizenIds.filter((id) => state.citizenWorkplaces[id] === building.id).length
      : Math.round((state.buildingStaffing[index] ?? 0) * definition.jobs);
    const schooling = effect.education === "college" ? "college-educated " : effect.education === "high-school" ? "high-school-educated " : "";
    if (jobs === 0) {
      issues.push({ label: "All jobs closed", tone: "stopped", detail: "Every job slot here has been closed.", fix: "Reopen job slots in this panel." });
    } else if (staff === 0) {
      issues.push({ label: "No workers", tone: "stopped", detail: `It needs ${jobs} ${schooling}worker${jobs === 1 ? "" : "s"} and has none.`,
        fix: schooling ? `Educate citizens (${effect.education === "college" ? "a college" : "a high school"}), recruit from abroad, or raise wages.` : "Raise wages, or wait for unemployed citizens and immigrants." });
    } else if (staff < jobs) {
      issues.push({ label: "Short-staffed", tone: "warning", detail: `${staff} of ${jobs} ${schooling}workers; it runs at part strength.`, fix: schooling ? "More educated citizens or overseas recruits would fill it." : "Higher wages attract workers from other jobs." });
    }
  }

  if (building.type === "farm" && building.cropReadyAt !== undefined && building.cropReadyAt > month) {
    const months = building.cropReadyAt - month;
    issues.push({ label: "Crop growing", tone: "warning", detail: `The fields were freshly sown; the first harvest comes in ${months} month${months === 1 ? "" : "s"}.` });
  }
  if (building.type === "mine" && building.deposit && (building.deposit[building.mineResource ?? "gold"] ?? 0) <= 0) {
    issues.push({ label: "Deposit exhausted", tone: "stopped", detail: `There is no ${building.mineResource ?? "gold"} left under this mine.`, fix: "Switch to another resource or demolish the mine." });
  }
  if (building.type === "logging-camp" && building.timber !== undefined && building.timber < treesPerLoad) {
    issues.push({ label: building.timber <= 0 ? "No trees left" : "Few trees left", tone: building.timber <= 0 ? "stopped" : "warning",
      detail: "The forest around the camp has been cut back; young ones are growing back.", fix: "Wait for regrowth or build a camp near untouched forest." });
  }

  if (state.economyMode === "inventory") {
    if (state.goodsFlow.fullStorage.includes(building.id)) {
      issues.push({ label: "Storage full", tone: "warning", detail: "Its stockpile is full, so new output is wasted until goods are hauled away.", fix: "Build a Teamster's Office, or a Dock for freighters to buy exports." });
    }
    if (isFactory(building.type) && !building.importInputs && (state.buildingOperation[index] ?? 0) > 0) {
      const stock = state.inventories[building.id] ?? {};
      const inputs = (effect.consumes ?? []) as Commodity[];
      if (inputs.length && inputs.every((input) => !(stock[input] ?? 0)) && !(finishedStock(building, stock) > 0)) {
        issues.push({ label: "No raw materials", tone: "warning", detail: `It has no ${inputs.map((input) => (commodityLabels[input] ?? input).toLowerCase()).join(" or ")} to process.`,
          fix: "Build producers nearby and a Teamster's Office, or turn on imports in this panel." });
      }
    }
  }

  if (isHome(building.type) && building.type !== "shack") {
    const residents = planCitizenAssignments(state).filter((plan) => plan.home === index).length;
    if (residents === 0) {
      const rent = state.housingMode === "market" ? buildingRent(building) : 0;
      issues.push({ label: "Empty", tone: "warning", detail: "Nobody lives here yet.",
        fix: rent > 0 ? `Lower the $${rent} rent, or wait for more citizens and immigrants.` : "Wait for more citizens and immigrants." });
    }
  }

  return finish(definition.jobs > 0 || effect.powerDemand ? "Operating" : isHome(building.type) ? "Lived in" : "Standing");
}

