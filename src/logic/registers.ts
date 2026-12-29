import { definitionOf } from "./building-form";
import { buildings, planCitizenAssignments, type GameSnapshot } from "./game";
import { citizenStatus } from "./citizens";
import { citizenAge } from "./citizen-profiles";
import { citizenWellbeing } from "./citizen-needs";
import { currentMonthIndex } from "./edicts";
import { buildingUpkeep, upkeepScale } from "./game";
import { touristClassLabel } from "./tourism";

/**
 * Almanac registers: one row per citizen, building or tourist, with sortable columns and
 * a text filter. Rows keep the ID the HUD needs to open the matching inspector.
 */
export type RegisterKind = "citizens" | "buildings" | "tourists";
export type Cell = string | number;

export interface RegisterColumn {
  key: string;
  label: string;
  numeric?: boolean;
  format?: (value: number) => string;
}

export interface RegisterRow {
  /** Citizen ID, building index or tourist ID. */
  id: number;
  cells: Record<string, Cell>;
}

const cash = (value: number) => `${value < 0 ? "−" : ""}$${Math.abs(Math.round(value)).toLocaleString()}`;
const percent = (value: number) => `${Math.round(value)}%`;
const nameOf = (type: string) => buildings.find((item) => item.id === type)?.name ?? type;

export const registerColumns: Record<RegisterKind, RegisterColumn[]> = {
  citizens: [
    { key: "name", label: "Name" },
    { key: "age", label: "Age", numeric: true },
    { key: "job", label: "Job" },
    { key: "home", label: "Home" },
    { key: "cash", label: "Cash", numeric: true, format: cash },
    { key: "wellbeing", label: "Wellbeing", numeric: true, format: percent },
    { key: "happiness", label: "Happiness", numeric: true, format: percent },
    { key: "respect", label: "Respect", numeric: true, format: percent },
  ],
  buildings: [
    { key: "name", label: "Building" },
    { key: "workers", label: "Workers", numeric: true },
    { key: "operation", label: "Operating", numeric: true, format: percent },
    { key: "income", label: "Income", numeric: true, format: cash },
    { key: "costs", label: "Costs", numeric: true, format: cash },
    { key: "profit", label: "Profit", numeric: true, format: cash },
  ],
  tourists: [
    { key: "name", label: "Tourist" },
    { key: "class", label: "Class" },
    { key: "lodging", label: "Lodging" },
    { key: "money", label: "Money left", numeric: true, format: cash },
    { key: "satisfaction", label: "Satisfaction", numeric: true, format: percent },
    { key: "months", label: "Months left", numeric: true },
  ],
};

export function citizenRows(state: GameSnapshot): RegisterRow[] {
  const plans = planCitizenAssignments(state);
  const indices = new Map(state.placed.map((building, index) => [building.id, index]));
  const month = currentMonthIndex(state);
  const detained = new Set(state.prisoners.map((entry) => entry.citizenId));
  return state.citizenIds.map((id, resident) => {
    const profile = state.citizenProfiles[id];
    const workplace = state.citizenWorkplaces[id];
    const school = state.citizenSchools[id];
    const work = workplace === null || workplace === undefined ? plans[resident]?.work ?? null : indices.get(workplace) ?? null;
    const home = plans[resident]?.home ?? null;
    const job = detained.has(id) ? "Detained"
      : school !== null && school !== undefined && indices.has(school) ? `Student (${nameOf(state.placed[indices.get(school)!].type)})`
        : work !== null ? nameOf(state.placed[work].type) : "Unemployed";
    const status = citizenStatus(state, id);
    return {
      id,
      cells: {
        name: profile.name, age: citizenAge(profile, month), job,
        home: home === null ? "Homeless" : nameOf(state.placed[home].type),
        cash: profile.wealth, wellbeing: Math.round(citizenWellbeing(state.citizenNeeds[id])),
        happiness: status?.happiness ?? 0,
        respect: status?.respect ?? 0,
      },
    };
  });
}

export function buildingRows(state: GameSnapshot): RegisterRow[] {
  // Individual employment counts assigned citizens; pooled islands estimate from staffing.
  const assigned = new Map<number, number>();
  if (state.employmentMode === "individual") {
    for (const id of state.citizenIds) {
      const workplace = state.citizenWorkplaces[id];
      if (workplace !== null && workplace !== undefined) assigned.set(workplace, (assigned.get(workplace) ?? 0) + 1);
    }
  }
  return state.placed.map((building, index) => {
    const definition = definitionOf(building);
    const income = state.buildingIncome[index] ?? 0;
    const costs = (building.underConstruction ? 0 : buildingUpkeep(building, upkeepScale(state))) + (state.buildingPayroll[index] ?? 0);
    const workers = state.employmentMode === "individual" ? assigned.get(building.id) ?? 0 : Math.round((state.buildingStaffing[index] ?? 0) * definition.jobs);
    return {
      id: index,
      cells: {
        name: building.underConstruction ? `${definition.name} (building)` : definition.name,
        workers, operation: definition.jobs ? (state.buildingOperation[index] ?? 0) * 100 : 100,
        income, costs, profit: income - costs,
      },
    };
  });
}

export function touristRows(state: GameSnapshot): RegisterRow[] {
  const month = currentMonthIndex(state);
  const indices = new Map(state.placed.map((building, index) => [building.id, index]));
  return state.visitors.map((tourist) => {
    const lodging = indices.get(tourist.lodgingId);
    return {
      id: tourist.id,
      cells: {
        name: `Visitor ${tourist.id} from ${tourist.origin}`,
        class: touristClassLabel(tourist.touristClass, tourist.kind),
        lodging: lodging === undefined ? "None" : nameOf(state.placed[lodging].type),
        money: tourist.budget - tourist.spent, satisfaction: tourist.satisfaction,
        months: Math.max(0, tourist.leavesAt - month),
      },
    };
  });
}

export function registerRows(state: GameSnapshot, kind: RegisterKind): RegisterRow[] {
  return kind === "citizens" ? citizenRows(state) : kind === "buildings" ? buildingRows(state) : touristRows(state);
}

/** Rows whose text cells contain every word of the filter, sorted by one column. */
export function sortRegister(rows: readonly RegisterRow[], key: string, descending: boolean, filter = ""): RegisterRow[] {
  const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = words.length ? rows.filter((row) => {
    const text = Object.values(row.cells).filter((value) => typeof value === "string").join(" ").toLowerCase();
    return words.every((word) => text.includes(word));
  }) : [...rows];
  return matches.sort((a, b) => {
    const left = a.cells[key];
    const right = b.cells[key];
    const order = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right));
    return (descending ? -order : order) || a.id - b.id;
  });
}

/** Mean of a numeric column, for the register footer. */
export function columnAverage(rows: readonly RegisterRow[], key: string): number | null {
  const values = rows.map((row) => row.cells[key]).filter((value): value is number => typeof value === "number");
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}
