import { buildingEffects, type Good } from "./building-effects";
import { buildingProducedGood, farmCropProduction, mineResourcePrices, ranchPrices, teamsterWorkModeDetails, type BuildingType, type GameSnapshot, type PlacedBuilding } from "./game";
import { isBuilt } from "./construction";
import { hasPolicy } from "./building-policies";
import { upgradeInput, upgradeValue, upgradeWorks } from "./building-upgrades";
import type { IslandModifiers } from "./island";

/**
 * Persistent goods: producers stock their own output, factories process stocked
 * inputs, haulers carry loads, and freighters buy what the dock has loaded.
 *
 * Load sizes, storage limits, hauling rates, freighter timing and product prices are
 * Palmarico estimates. Prices reuse the aggregate economy's per-load values so the
 * two modes stay comparable.
 */
export const economyModes = ["aggregate", "inventory"] as const;
export type EconomyMode = typeof economyModes[number];
export type Product = "rum" | "cigars" | "jewelry" | "furniture" | "canned-fish" | "canned-pineapple" | "canned-coffee" | "canned-fruit"
  | "freeze-dried-coffee" | "fine-jewelry" | "machine-cigars" | "spiced-rum";
export type Commodity = Good | Product;
export type Stock = Partial<Record<Commodity, number>>;
export type Inventories = Record<number, Stock>;

export const producerStorage = 8;
export const factoryInputStorage = 8;
export const factoryOutputStorage = 8;
export const dockStorage = 120;
/** Loads a producer's own worker carries in a month, only once its storage is full and teamsters have not come. */
export const selfHaulLoads = 1;
/** Loads one teamster carries per month over a short trip, before work-mode scaling. */
export const teamsterLoads = 3;
export const teamsterJobs = 8;
/** Distance (world units) that doubles the effort of a trip. */
export const haulDistanceScale = 150;
export const freighterInterval = 3;
/** What each ship that calls at a dock pays. */
export const dockingFee = 20;
/** Loads one full dock crew can load onto a freighter per visit. */
export const freighterLoading = 60;
export const airportStorage = 12;
/** Loads one full airport crew flies out (and in) each month. */
export const airCargoLoads = 6;
/** Share of air-cargo sale value spent on freight. */
export const airFreightFee = 0.1;
/** Light, valuable goods worth flying. */
export const airCargoGoods: ReadonlySet<Commodity> = new Set<Commodity>(["jewelry", "fine-jewelry", "cigars", "machine-cigars", "gold"]);
/** Imported inputs cost this much more than the export price. */
export const importMarkup = 1.25;

/** What each factory makes as built; `productFor` accounts for its input and upgrades. */
export const factoryProducts: Partial<Record<BuildingType, Commodity>> = {
  "rum-distillery": "rum", "cigar-factory": "cigars", "jewelry-factory": "jewelry",
  "furniture-factory": "furniture", cannery: "canned-fruit", "lumber-mill": "lumber",
};
const cannedFrom: Partial<Record<Commodity, Commodity>> = { fish: "canned-fish", pineapple: "canned-pineapple", coffee: "canned-coffee" };

/** What a factory turns a load of `input` into. */
export function productFor(building: Pick<PlacedBuilding, "type" | "upgrades">, input: Commodity, powered: boolean): Commodity | undefined {
  const works = (id: string) => upgradeWorks(building, id, powered);
  switch (building.type) {
    case "cannery": return input === "coffee" && works("flash-freezer") ? "freeze-dried-coffee" : cannedFrom[input] ?? "canned-fruit";
    case "jewelry-factory": return works("finishing-shop") ? "fine-jewelry" : "jewelry";
    case "cigar-factory": return works("auto-roller") ? "machine-cigars" : "cigars";
    case "rum-distillery": return works("flavoring-facility") ? "spiced-rum" : "rum";
    default: return factoryProducts[building.type];
  }
}

/** Loads of finished goods in a factory's own stock. */
export function finishedStock(building: Pick<PlacedBuilding, "type">, stock: Stock | undefined): number {
  const inputs = new Set<string>(buildingEffects[building.type].consumes ?? []);
  return Object.entries(stock ?? {}).reduce((sum, [good, amount]) => inputs.has(good) ? sum : sum + (amount ?? 0), 0);
}
// Built on first use: game.ts and this module import each other.
let rawPriceTable: Partial<Record<Commodity, number>> | null = null;
const rawPrices = () => rawPriceTable ??= {
  ...Object.fromEntries(Object.entries(farmCropProduction).map(([crop, value]) => [crop, value.revenue])),
  logs: 160, fish: 110, ...ranchPrices, ...mineResourcePrices,
};
const typicalInput: Record<string, number> = {
  rum: 260, cigars: 320, jewelry: 260, furniture: 280, "canned-fruit": 200, lumber: 160,
};
/** Products made from a particular input or with an upgrade: what they are worth against the plain ones. */
const variantPrices: Partial<Record<Commodity, () => number>> = {
  "canned-fish": () => rawPrices().fish! + (buildingEffects.cannery.valueAdded ?? 0),
  "canned-pineapple": () => rawPrices().pineapple! + (buildingEffects.cannery.valueAdded ?? 0),
  "canned-coffee": () => rawPrices().coffee! + (buildingEffects.cannery.valueAdded ?? 0),
  "freeze-dried-coffee": () => commodityPrice("canned-coffee") * upgradeValue("flash-freezer"),
  "fine-jewelry": () => commodityPrice("jewelry") * upgradeValue("finishing-shop"),
  "machine-cigars": () => commodityPrice("cigars") * upgradeValue("auto-roller"),
  "spiced-rum": () => commodityPrice("rum") * upgradeValue("flavoring-facility"),
};

export const commodityLabels: Record<Commodity, string> = {
  sugar: "Sugar", tobacco: "Tobacco", pineapple: "Pineapple", coffee: "Coffee", papaya: "Papaya",
  bananas: "Bananas", corn: "Corn", logs: "Logs", lumber: "Lumber", gold: "Gold", iron: "Iron",
  bauxite: "Bauxite", fish: "Fish", beef: "Beef", goat: "Goat meat", rum: "Rum", cigars: "Cigars", jewelry: "Jewelry",
  furniture: "Furniture", "canned-fish": "Canned fish", "canned-pineapple": "Canned pineapple", "canned-coffee": "Canned coffee",
  "canned-fruit": "Canned fruit", "freeze-dried-coffee": "Freeze-dried coffee", "fine-jewelry": "Fine jewelry",
  "machine-cigars": "Machine-rolled cigars", "spiced-rum": "Spiced rum",
};

/** Export price per load before the island's export-price multiplier. */
export function commodityPrice(good: Commodity): number {
  const variant = variantPrices[good];
  if (variant) return Math.round(variant());
  const raw = rawPrices()[good];
  if (raw !== undefined && !(good in typicalInput)) return raw;
  const factory = (Object.keys(factoryProducts) as BuildingType[]).find((type) => factoryProducts[type] === good);
  const valueAdded = factory ? buildingEffects[factory].valueAdded ?? 0 : 0;
  return (typicalInput[good] ?? raw ?? 0) + valueAdded;
}

/** What a load sells for abroad today, with the island's export terms and trade deals. */
export function exportPrice(good: Commodity, modifiers: Pick<IslandModifiers, "exportPriceMultiplier" | "goodPrices">): number {
  return commodityPrice(good) * modifiers.exportPriceMultiplier * (modifiers.goodPrices?.[good] ?? 1);
}

export function isFactory(type: BuildingType): boolean {
  return factoryProducts[type] !== undefined;
}

/** The raw good a building harvests into its own stockpile, if any. */
export function harvestedGood(building: PlacedBuilding): Good | undefined {
  if (building.type === "farm") return building.crop ?? "corn";
  if (isFactory(building.type)) return undefined;
  return buildingProducedGood(building);
}

export const total = (stock: Stock | undefined) => Object.values(stock ?? {}).reduce((sum, amount) => sum + (amount ?? 0), 0);
const add = (stock: Stock, good: Commodity, amount: number) => { stock[good] = (stock[good] ?? 0) + amount; };
const clean = (stock: Stock): Stock => Object.fromEntries(Object.entries(stock).filter(([, amount]) => (amount ?? 0) > 1e-9)) as Stock;

/** One month's deliveries along a route, by building ID, for cart animation and inspection. */
export interface HaulRoute { from: number; to: number; good: Commodity; loads: number; /** Carried by the source's own worker rather than teamsters. */ self?: true }

export interface InventoryMonth {
  inventories: Inventories;
  routes: HaulRoute[];
  /** Imported goods waiting at a Dock or Airport to be hauled to factories. */
  inbound: Inventories;
  imported: Partial<Record<Commodity, number>>;
  importCost: number;
  airCargoFlew: boolean;
  harvested: Partial<Record<Commodity, number>>;
  processed: Partial<Record<Commodity, number>>;
  hauled: number;
  sold: Partial<Record<Commodity, number>>;
  revenue: number;
  dockingFees: number;
  /** Buildings whose production paused because their storage was full. */
  fullStorage: number[];
  freighterArrived: boolean;
  nextFreighterAt: number;
}

type InventoryState = Pick<GameSnapshot, "placed" | "inventories" | "inbound" | "buildingOperation" | "buildingProductivity"
  | "powered" | "food" | "population" | "modifiers" | "nextFreighterAt" | "money">
  & Partial<Pick<GameSnapshot, "buildingSeniority">>;

/** Share of a food crop's harvest that islanders eat before any surplus is stocked. */
function exportShare(state: InventoryState): number {
  const demand = state.population * state.modifiers.foodConsumptionMultiplier;
  return state.food <= 0 ? 1 : Math.max(0, 1 - demand / state.food);
}

export function advanceInventory(state: InventoryState, month: number): InventoryMonth {
  const inventories: Inventories = Object.fromEntries(Object.entries(state.inventories).map(([id, stock]) => [id, { ...stock }]));
  const stockOf = (id: number) => (inventories[id] ??= {});
  const harvested: Partial<Record<Commodity, number>> = {};
  const processed: Partial<Record<Commodity, number>> = {};
  const fullStorage: number[] = [];
  const built = state.placed.map((building) => isBuilt(building));
  const surplus = exportShare(state);

  // 1. Harvest into each producer's own stockpile, pausing when it is full.
  state.placed.forEach((building, index) => {
    const good = harvestedGood(building);
    if (!good || !built[index] || !(state.buildingProductivity[index] > 0)) return;
    const food = building.type === "farm" ? farmCropProduction[good as keyof typeof farmCropProduction]?.food ?? 0
      : building.type === "fishermans-wharf" || building.type === "ranch" ? 1 : 0;
    const amount = state.buildingProductivity[index] * (food > 0 ? surplus : 1);
    const stock = stockOf(building.id);
    const room = Math.max(0, producerStorage - total(stock));
    if (amount > room + 1e-9) fullStorage.push(building.id);
    const stored = Math.min(room, amount);
    if (stored > 0) { add(stock, good, stored); harvested[good] = (harvested[good] ?? 0) + stored; }
  });

  // 2. Factories turn stocked inputs into products, one load in for one load out.
  state.placed.forEach((building, index) => {
    if (!isFactory(building.type) || !built[index] || !(state.buildingProductivity[index] > 0)) return;
    const stock = stockOf(building.id);
    const inputs = buildingEffects[building.type].consumes ?? [];
    const outputRoom = Math.max(0, factoryOutputStorage - finishedStock(building, stock));
    const perLoad = upgradeInput(building, Boolean(state.powered[index]));
    let capacity = Math.min(outputRoom, state.buildingProductivity[index] * 2 * (state.powered[index] ? 1.25 : 1));
    if (outputRoom <= 1e-9) fullStorage.push(building.id);
    for (const input of inputs) {
      const made = Math.min((stock[input] ?? 0) / perLoad, capacity);
      if (made <= 0) continue;
      const used = made * perLoad;
      stock[input] = (stock[input] ?? 0) - used;
      add(stock, productFor(building, input, Boolean(state.powered[index]))!, made);
      processed[input] = (processed[input] ?? 0) + used;
      capacity -= made;
    }
  });

  // 3. Haul loads. Imported inputs leave the gateways' inbound yards for factories;
  // stocked goods go to factories that use them, then light valuables to the Airport,
  // then everything else to the Dock.
  const operating = (type: BuildingType) => state.placed.flatMap((building, index) => building.type === type && built[index]
    && !state.modifiers.closedBuildingTypes.includes(type) ? [index] : []);
  const docks = operating("dock").filter((index) => !hasPolicy(state.placed[index], "passengers"));
  const airports = operating("airport");
  const inbound: Inventories = Object.fromEntries(Object.entries(state.inbound).map(([id, stock]) => [id, { ...stock }]));
  const inboundOf = (id: number) => (inbound[id] ??= {});
  let teamsterBudget = state.placed.reduce((sum, building, index) => building.type === "teamsters-office" && built[index]
    ? sum + state.buildingOperation[index] * (state.buildingSeniority?.[index] ?? 1) * teamsterJobs * teamsterLoads * teamsterWorkModeDetails[building.workMode ?? "normal"].hauling / 0.1 : sum, 0);
  let hauled = 0;
  const routes: HaulRoute[] = [];
  const distance = (a: number, b: number) => Math.hypot(state.placed[a].x - state.placed[b].x, state.placed[a].z - state.placed[b].z);
  const factoriesUsing = (good: Commodity, except: number) => state.placed.flatMap((target, index) => index !== except && built[index]
    && isFactory(target.type) && (buildingEffects[target.type].consumes ?? []).includes(good as Good) ? [index] : []);
  const inputRoom = (index: number) => factoryInputStorage - (buildingEffects[state.placed[index].type].consumes ?? [])
    .reduce((sum, input) => sum + (stockOf(state.placed[index].id)[input] ?? 0), 0);
  const roomAt = (index: number) => state.placed[index].type === "dock" ? dockStorage - total(stockOf(state.placed[index].id))
    : state.placed[index].type === "airport" ? airportStorage - total(stockOf(state.placed[index].id)) : inputRoom(index);
  /** Moves up to `available` loads from source to target, by teamsters or, given `own` effort, by the source's own worker. */
  const carry = (source: number, target: number, good: Commodity, available: number, own?: { loads: number }) => {
    const room = roomAt(target);
    if (room <= 1e-9 || available <= 1e-9) return 0;
    const effort = 1 + distance(source, target) / haulDistanceScale;
    const loads = Math.min(available, room, (own ? own.loads : teamsterBudget) / effort);
    if (loads <= 1e-9) return 0;
    if (own) own.loads -= loads * effort;
    else teamsterBudget -= loads * effort;
    add(stockOf(state.placed[target].id), good, loads);
    hauled += loads;
    const from = state.placed[source].id;
    const to = state.placed[target].id;
    const route = routes.find((entry) => entry.from === from && entry.to === to && entry.good === good && Boolean(entry.self) === Boolean(own));
    if (route) route.loads += loads;
    else routes.push({ from, to, good, loads, ...(own ? { self: true as const } : {}) });
    return loads;
  };
  // Teamsters clear the gateways' yards first; a gateway's own crew carries one more load.
  for (const gateway of [...docks, ...airports]) {
    const yard = inboundOf(state.placed[gateway].id);
    const crew = { loads: state.buildingOperation[gateway] > 0 ? selfHaulLoads : 0 };
    for (const good of Object.keys(yard) as Commodity[]) {
      for (const target of factoriesUsing(good, gateway).sort((a, b) => distance(gateway, a) - distance(gateway, b))) {
        yard[good] = (yard[good] ?? 0) - carry(gateway, target, good, yard[good] ?? 0);
        yard[good] = (yard[good] ?? 0) - carry(gateway, target, good, yard[good] ?? 0, crew);
      }
    }
  }
  const sources = state.placed.flatMap((building, index) => built[index] && (harvestedGood(building) || isFactory(building.type)) ? [index] : []);
  const sendOut = (source: number, own?: { loads: number }) => {
    const building = state.placed[source];
    const stock = stockOf(building.id);
    const inputs = new Set<Commodity>(buildingEffects[building.type].consumes ?? []);
    for (const good of Object.keys(stock) as Commodity[]) {
      if (inputs.has(good)) continue;
      const byDistance = (a: number, b: number) => distance(source, a) - distance(source, b);
      const destinations = [
        ...factoriesUsing(good, source).sort(byDistance),
        ...(airCargoGoods.has(good) ? [...airports].sort(byDistance) : []),
        ...[...docks].sort(byDistance),
      ];
      for (const target of destinations) {
        if ((stock[good] ?? 0) <= 1e-9) break;
        stock[good] = (stock[good] ?? 0) - carry(source, target, good, stock[good] ?? 0, own);
      }
    }
  };
  for (const source of sources) sendOut(source);
  // As a last resort, somewhere still full sends one of its own workers off with a load.
  for (const source of sources) {
    const building = state.placed[source];
    const stock = stockOf(building.id);
    const full = isFactory(building.type) ? finishedStock(building, stock) >= factoryOutputStorage - 1e-6 : total(stock) >= producerStorage - 1e-6;
    if (full && state.buildingOperation[source] > 0) sendOut(source, { loads: selfHaulLoads });
  }

  // 4. Trade. The Airport flies light valuables every month; Dock freighters call
  // every few months for everything else. Both deliver ordered imports to their yards.
  const sold: Partial<Record<Commodity, number>> = {};
  const imported: Partial<Record<Commodity, number>> = {};
  let revenue = 0;
  let importCost = 0;
  let funds = Math.max(0, state.money);
  let dockingFees = 0;
  let freighterArrived = false;
  let airCargoFlew = false;
  const sell = (gateway: number, capacity: number, priceFactor: number) => {
    const stock = stockOf(state.placed[gateway].id);
    // The most valuable goods sail first.
    for (const good of (Object.keys(stock) as Commodity[]).sort((a, b) => exportPrice(b, state.modifiers) - exportPrice(a, state.modifiers))) {
      const loads = Math.min(stock[good] ?? 0, capacity);
      if (loads <= 0) continue;
      stock[good] = (stock[good] ?? 0) - loads;
      capacity -= loads;
      sold[good] = (sold[good] ?? 0) + loads;
      revenue += loads * exportPrice(good, state.modifiers) * priceFactor;
    }
    return capacity;
  };
  /** Orders inputs for factories set to import, limited by capacity, funds and storage. */
  const order = (gateway: number, capacity: number, goods: (good: Good) => boolean) => {
    const yard = inboundOf(state.placed[gateway].id);
    const pending = (good: Commodity) => Object.values(inbound).reduce((sum, stock) => sum + (stock[good] ?? 0), 0);
    for (const [index, building] of state.placed.entries()) {
      if (!building.importInputs || !built[index] || !isFactory(building.type)) continue;
      const input = (buildingEffects[building.type].consumes ?? []).find(goods);
      if (!input) continue;
      const price = commodityPrice(input) * importMarkup;
      const loads = Math.min(capacity, inputRoom(index) - pending(input), Math.floor(funds / price * 10) / 10);
      if (loads <= 1e-9) continue;
      add(yard, input, loads);
      imported[input] = (imported[input] ?? 0) + loads;
      capacity -= loads;
      funds -= loads * price;
      importCost += loads * price;
    }
  };
  for (const airport of airports) {
    const capacity = airCargoLoads * state.buildingOperation[airport];
    if (capacity <= 0) continue;
    airCargoFlew = true;
    sell(airport, capacity, 1 - airFreightFee);
    order(airport, capacity, (good) => airCargoGoods.has(good));
  }
  let nextFreighterAt = state.nextFreighterAt;
  if (month >= state.nextFreighterAt) {
    nextFreighterAt = month + freighterInterval;
    for (const dock of docks) {
      const capacity = freighterLoading * state.buildingOperation[dock] * (state.buildingSeniority?.[dock] ?? 1) * (hasPolicy(state.placed[dock], "freight") ? 1.25 : 1);
      if (capacity <= 0) continue;
      freighterArrived = true;
      dockingFees += dockingFee;
      sell(dock, capacity, 1);
      order(dock, capacity, () => true);
    }
  }

  const cleanAll = (stocks: Inventories) => {
    const living = new Set(state.placed.map((building) => building.id));
    const result: Inventories = {};
    for (const [id, stock] of Object.entries(stocks)) {
      const cleaned = clean(stock);
      if (living.has(Number(id)) && Object.keys(cleaned).length) result[Number(id)] = cleaned;
    }
    return result;
  };
  return {
    inventories: cleanAll(inventories), inbound: cleanAll(inbound), routes, harvested, processed, hauled, sold, imported,
    revenue: Math.round(revenue), dockingFees, importCost: Math.round(importCost), fullStorage, freighterArrived, airCargoFlew, nextFreighterAt,
  };
}
/** Storage limit shown for a building's stockpile. */
export function storageLimit(type: BuildingType): number {
  return type === "dock" ? dockStorage : type === "airport" ? airportStorage : isFactory(type) ? factoryInputStorage + factoryOutputStorage : producerStorage;
}
