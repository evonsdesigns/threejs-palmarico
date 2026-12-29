import type { BuildingType, GameSnapshot } from "./game";
import { dungeonCells } from "./building-form";
import { atLeast, type FactionId, type RelationLabel, type IslandModifiers as SimulationModifiers } from "./island";

export type EdictCategory = "people" | "foreign" | "economic" | "political-religious" | "social";
export type EdictEvent = "bribe" | "arrest" | "capture" | "heretic" | "eliminate" | "praise-us" | "praise-ussr" | "trade-us" | "trade-ussr" | "amnesty" | "early-election" | "open-jails" | "papal-visit" | "tax-cut" | "us-aid" | "ussr-aid";
export type EdictId = "bribe" | "arrest" | "capture" | "heretic" | "eliminate" | "praise-us" | "praise-ussr" | "trade-us" | "trade-ussr" | "us-aid" | "ussr-aid" | "us-alliance" | "ussr-alliance" | "industry-ad-campaign" | "air-pollution-standards" | "tourism-ad-campaign" | "headliner" | "spring-break-package" | "tax-cut" | "special-building-permit" | "pan-caribbean-games" | "mardi-gras" | "world-geographic-package" | "amnesty" | "early-elections" | "inquisition" | "book-bbq" | "military-modernization" | "martial-law" | "open-jails" | "papal-visit" | "conscription" | "prohibition" | "literacy-program" | "contraception-ban" | "social-security" | "anti-litter-ordinance" | "sensitivity-training" | "food-for-the-people";
export type EdictSnapshot = Pick<GameSnapshot,
  "placed" | "population" | "money" | "buildingStaffing" | "factions" | "superpowers" | "month" | "year" |
  "activeEdicts" | "edictCooldowns" | "issuedOnce" | "jailCapacity" | "jailUsed" | "gameOver" | "rebels" | "prisoners" | "citizenOrders" | "election" | "modifiers"
>;
export type MissingRequirement = (type: BuildingType, state: Pick<GameSnapshot, "placed">) => string | null;

export interface EdictDefinition {
  id: EdictId;
  name: string;
  category: EdictCategory;
  description: string;
  cost: (state: Pick<EdictSnapshot, "population"> & Partial<Pick<EdictSnapshot, "placed">>) => number;
  requiredBuildings?: BuildingType[];
  requiredAnyBuildings?: BuildingType[][];
  requiredFaction?: { id: FactionId; label: RelationLabel };
  requiredRelation?: { id: "us" | "ussr"; label: RelationLabel };
  requirement?: (state: EdictSnapshot) => string | null;
  cooldownMonths?: number;
  cooldownKey?: string;
  once?: boolean;
  toggle?: boolean;
  durationMonths?: number;
  event?: EdictEvent;
  modifiers?: Partial<SimulationModifiers>;
}

const requiredAnyHotel: BuildingType[] = ["hotel", "luxury-hotel", "cheap-motel", "beach-villa", "bungalow"];
const factories: BuildingType[] = ["jewelry-factory", "furniture-factory", "cigar-factory", "rum-distillery", "lumber-mill", "cannery"];
export function detentionSite(state: EdictSnapshot, action: "arrest" | "capture"): number | null {
  const index = state.placed.findIndex((building, buildingIndex) => {
    if (action === "arrest" ? building.type !== "prison" : building.development !== "dungeon") return false;
    const capacity = action === "arrest" ? Math.floor(8 * state.buildingStaffing[buildingIndex]) : Math.ceil(dungeonCells * state.buildingStaffing[buildingIndex]);
    const used = state.prisoners.filter((prisoner) => prisoner.buildingIndex === buildingIndex).length
      + state.citizenOrders.filter((order) => order.destination === buildingIndex).length;
    return capacity > used;
  });
  return index < 0 ? null : index;
}
export function citizenOrderSource(state: EdictSnapshot, action: "arrest" | "capture" | "eliminate"): number | null {
  const type = action === "eliminate" ? "guard-station" : "police-station";
  let source: number | null = null;
  let queued = Infinity;
  state.placed.forEach((building, index) => {
    if (building.type !== type || !(state.buildingStaffing[index] > 0)) return;
    const count = state.citizenOrders.filter((order) => order.source === index).length;
    if (count < queued) {
      source = index;
      queued = count;
    }
  });
  return source;
}
const prisonCellRequirement = (state: EdictSnapshot) => detentionSite(state, "arrest") === null ? "Requires a prison with a free cell" : null;
const staffedRequirement = (types: BuildingType[], reason: string) => (state: EdictSnapshot) => state.placed.some((building, index) => types.includes(building.type) && state.buildingStaffing[index] > 0) ? null : reason;
const powerRequirement = (id: "us" | "ussr", label: RelationLabel) => (state: EdictSnapshot) => atLeast(state.superpowers[id], label) ? null : `Requires ${label} or better ${id === "us" ? "U.S." : "U.S.S.R."} relations`;

export const edictDefinitions: EdictDefinition[] = [
  { id: "bribe", name: "Bribe", category: "people", cost: () => 1000, description: "Pays the target $1,000 once. The personal respect benefit declines over three years.", requiredBuildings: ["bank"], requirement: staffedRequirement(["bank"], "Requires a staffed Bank and banker."), durationMonths: 36, event: "bribe" },
  { id: "arrest", name: "Arrest", category: "people", cost: () => 500, description: "Dispatches police to arrest the target. A seven-year prison term starts when the officer reaches them.", requiredBuildings: ["police-station"], requirement: (state: EdictSnapshot) => staffedRequirement(["police-station"], "Requires a staffed Police Station.")(state) ?? prisonCellRequirement(state), event: "arrest" },
  { id: "capture", name: "Capture", category: "people", cost: () => 500, description: "Dispatches police to capture the target for a three-year term in the fort's dungeon.", requiredBuildings: ["colonial-fort", "police-station"], requirement: (state: EdictSnapshot) => staffedRequirement(["police-station"], "Requires a staffed Police Station.")(state) ?? (detentionSite(state, "capture") === null ? "Requires a staffed dungeon at the Colonial Fort with a free cell" : null), event: "capture" },
  { id: "heretic", name: "Heretic", category: "people", cost: () => 500, description: "Permanently marks the selected citizen as a heretic, reducing personal respect and excluding rebel recruitment.", requiredBuildings: ["cathedral"], requirement: staffedRequirement(["cathedral"], "Requires a staffed Cathedral and bishop."), event: "heretic" },
  { id: "eliminate", name: "Eliminate", category: "people", cost: () => 500, description: "Dispatches a soldier from a staffed guard tower. The target is removed only when the soldier reaches them.", requiredBuildings: ["guard-station"], requirement: staffedRequirement(["guard-station"], "Requires a staffed Guard Station (guard tower)."), event: "eliminate" },

  { id: "praise-us", name: "Praise U.S.", category: "foreign", cost: () => 500, description: "Raises U.S. relations and lowers U.S.S.R. relations by a smaller amount.", requirement: staffedRequirement(["diplomatic-ministry"], "Requires a staffed Diplomatic Ministry."), cooldownMonths: 36, cooldownKey: "praise", event: "praise-us" },
  { id: "praise-ussr", name: "Praise Russia", category: "foreign", cost: () => 500, description: "Raises U.S.S.R. relations and lowers U.S. relations by a smaller amount.", requirement: staffedRequirement(["diplomatic-ministry"], "Requires a staffed Diplomatic Ministry."), cooldownMonths: 36, cooldownKey: "praise", event: "praise-ussr" },
  { id: "trade-us", name: "Trade Delegation to U.S.", category: "foreign", cost: () => 1000, description: "Returns with one of: a better price for one of your exports for three years, 15% off construction for three years, educated workers, or a free building. Good relations help.", requiredBuildings: ["diplomatic-ministry", "airport"], requirement: (state: EdictSnapshot) => staffedRequirement(["diplomatic-ministry"], "Requires a staffed Diplomatic Ministry.")(state) ?? staffedRequirement(["airport"], "Requires a staffed Airport.")(state) ?? powerRequirement("us", "Cold")(state), event: "trade-us" },
  { id: "trade-ussr", name: "Trade Delegation to Russia", category: "foreign", cost: () => 1000, description: "Returns with one of: a better price for one of your exports for three years, 15% off construction for three years, educated workers, or a free building. Good relations help.", requiredBuildings: ["diplomatic-ministry", "airport"], requirement: (state: EdictSnapshot) => staffedRequirement(["diplomatic-ministry"], "Requires a staffed Diplomatic Ministry.")(state) ?? staffedRequirement(["airport"], "Requires a staffed Airport.")(state) ?? powerRequirement("ussr", "Cold")(state), event: "trade-ussr" },
  { id: "us-aid", name: "U.S. Development Aid", category: "foreign", cost: () => 2000, description: "Airport and Electric Power Plant blueprints cost half price; $250 a month for a year while relations stay Cool or better; two American-trained engineers settle on the island.", requiredBuildings: ["diplomatic-ministry"], requirement: (state: EdictSnapshot) => staffedRequirement(["diplomatic-ministry"], "Requires a staffed Diplomatic Ministry.")(state) ?? powerRequirement("us", "Cool")(state), once: true, event: "us-aid", modifiers: { halfPriceBuildingTypes: ["airport", "electric-power-plant"] } },
  { id: "ussr-aid", name: "Russian Development Aid", category: "foreign", cost: () => 2000, description: "Tenement and Apartment blueprints cost half price; $250 a month for a year while relations stay Cool or better; four Soviet laborers settle on the island.", requiredBuildings: ["diplomatic-ministry"], requirement: (state: EdictSnapshot) => staffedRequirement(["diplomatic-ministry"], "Requires a staffed Diplomatic Ministry.")(state) ?? powerRequirement("ussr", "Cool")(state), once: true, event: "ussr-aid", modifiers: { halfPriceBuildingTypes: ["tenement", "apartment"] } },
  { id: "us-alliance", name: "Alliance with U.S.", category: "foreign", cost: () => 6000, description: "A U.S. base is built on the island: $1,000 rent a year, 15 American soldiers, protection against Soviet invasion. Nationalists −10; Soviet relations −1 a month.", requiredBuildings: ["diplomatic-ministry"], requirement: (state: EdictSnapshot) => staffedRequirement(["diplomatic-ministry"], "Requires a staffed Diplomatic Ministry.")(state) ?? powerRequirement("us", "Close")(state), once: true, modifiers: { monthlyIncome: 1000 / 12, protectedSuperpowers: ["ussr"], factionAdjustments: { nationalists: -10 } } },
  { id: "ussr-alliance", name: "Alliance with Russia", category: "foreign", cost: () => 6000, description: "A Soviet base is built on the island: $1,000 rent a year, 15 Soviet soldiers, protection against U.S. invasion. Nationalists −10; U.S. relations −1 a month.", requiredBuildings: ["diplomatic-ministry"], requirement: (state: EdictSnapshot) => staffedRequirement(["diplomatic-ministry"], "Requires a staffed Diplomatic Ministry.")(state) ?? powerRequirement("ussr", "Close")(state), once: true, modifiers: { monthlyIncome: 1000 / 12, protectedSuperpowers: ["us"], factionAdjustments: { nationalists: -10 } } },

  { id: "industry-ad-campaign", name: "Industry Ad Campaign", category: "economic", cost: () => 8000, description: "Raises export prices by 20% for three years.", requirement: (state: EdictSnapshot) => state.placed.filter((building) => !building.underConstruction && factories.includes(building.type)).length >= 2 && state.placed.some((building) => !building.underConstruction && building.type === "tv-station") ? null : "Requires two factories and a TV Station", durationMonths: 36, modifiers: { exportPriceMultiplier: 1.2 } },
  { id: "air-pollution-standards", name: "Air Pollution Standards", category: "economic", cost: () => 500, description: "Halves pollution and raises factory upkeep by 20%.", requirement: (state: EdictSnapshot) => state.placed.some((building) => !building.underConstruction && factories.includes(building.type)) ? null : "Requires a factory", toggle: true, modifiers: { airPollutionStandards: true, factoryUpkeepMultiplier: 1.2 } },
  { id: "tourism-ad-campaign", name: "Tourism Ad Campaign", category: "economic", cost: () => 5000, description: "For three years: on islands with individual tourists, 50% more arrivals, wealthier guests and bigger budgets; on older islands, tourists pay twice the accommodation rate.", requiredBuildings: ["tv-station"], requirement: (state: EdictSnapshot) => state.placed.some((building) => !building.underConstruction && building.type === "tv-station") && state.placed.some((building) => !building.underConstruction && requiredAnyHotel.includes(building.type)) ? null : "Requires a TV Station and hotel, motel, villa, or bungalow", durationMonths: 36, modifiers: { tourismIncomeMultiplier: 2 } },
  { id: "headliner", name: "The Headliner!", category: "economic", cost: () => 5000, description: "Tourism +20, entertainment +10 and U.S. relations +10 for three years.", requiredBuildings: ["nightclub"], durationMonths: 36, modifiers: { tourismModifier: 20, entertainmentModifier: 10, superpowerAdjustments: { us: 10, ussr: 0 } } },
  { id: "spring-break-package", name: "Spring Break Package", category: "economic", cost: () => 4000, description: "Tourism +40 for three years. Spring breakers pour in: they drink, spend little and may riot.", requiredBuildings: ["pub", "airport"], requiredAnyBuildings: [requiredAnyHotel], durationMonths: 36, modifiers: { tourismModifier: 40 } },
  { id: "tax-cut", name: "Tax Cut", category: "economic", cost: (state) => state.population * 100, description: "Pays $100 to each resident once; raises approval and faction respect for one year. Three-year cooldown.", cooldownMonths: 36, modifiers: { approvalModifier: 8, factionAdjustments: { communists: 5, capitalists: 5, religious: 5, intellectuals: 5, militarists: 5, environmentalists: 5, nationalists: 5, loyalists: 5 } }, durationMonths: 12, event: "tax-cut" },
  { id: "special-building-permit", name: "'Special' Building Permit", category: "economic", cost: () => 500, description: "Construction prices rise 20%; 10% of paid costs goes to the Swiss account. Toggleable.", requiredBuildings: ["bank"], toggle: true, modifiers: { costMultiplier: 1.2, swissSkimRate: 0.1, factionAdjustments: { intellectuals: -10 } } },
  { id: "pan-caribbean-games", name: "Pan-Caribbean Games", category: "economic", cost: () => 7500, description: "Tourism +50 and entertainment +20 for three years. Island may host once.", requiredBuildings: ["sports-complex"], once: true, durationMonths: 36, modifiers: { tourismModifier: 50, entertainmentModifier: 20 } },
  { id: "mardi-gras", name: "Mardi Gras", category: "economic", cost: () => 3000, description: "Entertainment +30, tourism +20 and crime +20 for one month.", requiredBuildings: ["pub"], durationMonths: 1, modifiers: { entertainmentModifier: 30, tourismModifier: 20, crimeModifier: 20 } },
  { id: "world-geographic-package", name: "World Geographic Package", category: "economic", cost: () => 7000, description: "Tourism +30 for three years and many more eco-tourists; intellectual and environmentalist respect +30, all other factions +10. Once only.", requiredAnyBuildings: [requiredAnyHotel, ["scenic-outlook", "nature-preserve", "archaeological-site"]], once: true, durationMonths: 36, modifiers: { tourismModifier: 30, factionAdjustments: { intellectuals: 30, environmentalists: 30, communists: 10, capitalists: 10, religious: 10, militarists: 10, nationalists: 10, loyalists: 10 } } },

  { id: "amnesty", name: "Amnesty", category: "political-religious", cost: () => 500, description: "Returns rebels to society and raises militarist respect for three years.", requiredBuildings: ["armory"], requiredFaction: { id: "militarists", label: "Cordial" }, durationMonths: 36, event: "amnesty", modifiers: { factionAdjustments: { militarists: 5 } } },
  { id: "early-elections", name: "Early Elections", category: "political-religious", cost: () => 2000, description: "Starts a twelve-month election campaign. Can be issued once every three years.", cooldownMonths: 36, requirement: (state) => state.gameOver ?? (state.modifiers.cancelElections ? "Elections are suspended by Martial Law" : state.election || state.modifiers.electionTrigger ? "An election is already pending" : null), event: "early-election" },
  { id: "inquisition", name: "Inquisition", category: "political-religious", cost: () => 500, description: "Protest chance and tourism/liberty each fall 25; rebel activity rises. People go to church twice as often.", requiredBuildings: ["cathedral"], requiredFaction: { id: "religious", label: "Cordial" }, toggle: true, modifiers: { churchNeed: 2, tourismModifier: -25, libertyModifier: -25, protestChanceModifier: -50, rebelsModifier: 0.01 } },
  { id: "book-bbq", name: "Book BBQ", category: "political-religious", cost: () => 500, description: "Intellectual beliefs, faction share and education progress fall 50%. Toggleable.", requiredBuildings: ["church"], toggle: true, modifiers: { educationMultiplier: 0.5, factionShareMultipliers: { intellectuals: 0.5 } } },
  { id: "military-modernization", name: "Military Modernization", category: "political-religious", cost: (state) => 500 * Math.max(1, (state.placed ?? []).filter((building) => building.type === "army-base" && !building.underConstruction).length), description: "Costs $500 for each army base, then $50 a year for each soldier and general. Military strength +20% and happier soldiers for ten years. Can be cancelled.", requiredBuildings: ["army-base"], toggle: true, durationMonths: 120, modifiers: { militaryMultiplier: 1.2, monthlyCostPerSoldier: 50 / 12 } },
  { id: "martial-law", name: "Martial Law", category: "political-religious", cost: () => 6500, description: "Crime −40, productivity ×0.8, liberty/tourism −50; cancels elections. Toggleable.", requiredFaction: { id: "militarists", label: "Cordial" }, toggle: true, modifiers: { crimeModifier: -40, productivityMultiplier: 0.8, libertyModifier: -50, tourismModifier: -50, cancelElections: true, protestChanceModifier: -50 } },
  { id: "open-jails", name: "Open the Jails", category: "political-religious", cost: () => 3000, description: "Releases and exiles imprisoned residents; U.S. relations −10. Once only.", requiredBuildings: ["prison"], once: true, event: "open-jails" },
  { id: "papal-visit", name: "Papal Visit", category: "political-religious", cost: () => 10000, description: "Religious respect +50, all other factions +15, approval +25. Once only.", requiredBuildings: ["cathedral"], requiredFaction: { id: "religious", label: "Cordial" }, once: true, event: "papal-visit" },
  { id: "conscription", name: "Conscription", category: "political-religious", cost: () => 2500, description: "Fills empty posts at guard stations and army bases with draftees, schooled or not, for five-year terms; liberty −10. Some flee abroad or to the rebels. Toggleable.", requiredBuildings: ["army-base"], toggle: true, modifiers: { militaryBonus: 5, libertyModifier: -10, factionAdjustments: { militarists: 5 } } },

  { id: "prohibition", name: "Prohibition", category: "social", cost: () => 500, description: "Crime doubles; pubs, nightclubs and rum distilleries close. Religious respect +10 and productivity +10%. Toggleable.", toggle: true, modifiers: { crimeMultiplier: 2, closedBuildingTypes: ["pub", "nightclub", "rum-distillery"], factionAdjustments: { religious: 10 }, productivityMultiplier: 1.1 } },
  { id: "literacy-program", name: "Literacy Program", category: "social", cost: () => 500, description: "Education progress +30%; costs $2 per resident per year. Toggleable.", requiredBuildings: ["high-school"], toggle: true, modifiers: { educationMultiplier: 1.3, monthlyCostPerResident: 2 / 12 } },
  { id: "contraception-ban", name: "Contraception Ban", category: "social", cost: () => 500, description: "Religious respect +10, population growth +30%, intellectual respect −30. Toggleable.", requiredBuildings: ["church"], requiredFaction: { id: "religious", label: "Cool" }, toggle: true, modifiers: { factionAdjustments: { religious: 10, intellectuals: -30 }, populationGrowthMultiplier: 1.3 } },
  { id: "social-security", name: "Social Security", category: "social", cost: () => 500, description: "Pays retirees and students two-thirds of the average wage; respect +5 from everyone. Toggleable.", toggle: true, modifiers: { approvalModifier: 5, factionAdjustments: { communists: 5, capitalists: 5, religious: 5, intellectuals: 5, militarists: 5, environmentalists: 5, nationalists: 5, loyalists: 5 } } },
  { id: "anti-litter-ordinance", name: "Anti-Litter Ordinance", category: "social", cost: () => 500, description: "Halves the litter residents leave; liberty −10. Toggleable.", toggle: true, modifiers: { libertyModifier: -10, litterMultiplier: 0.5 } },
  { id: "sensitivity-training", name: "Sensitivity Training", category: "social", cost: () => 500, description: "Police and soldiers cost half as much liberty; military respect +10; costs $50 per soldier and police officer yearly. Toggleable.", requiredBuildings: ["college"], toggle: true, modifiers: { policeLiberty: 0.5, factionAdjustments: { militarists: 10 }, monthlyCostPerSecurityStaff: 50 / 12 } },
  { id: "food-for-the-people", name: "Food for the People", category: "social", cost: () => 500, description: "Food quality becomes 100%; consumption doubles. Toggleable.", toggle: true, modifiers: { foodQuality: 100, foodConsumptionMultiplier: 2 } },
];

export function currentMonthIndex(state: Pick<EdictSnapshot, "year" | "month">) {
  return state.year * 12 + state.month - 1;
}

export function edictCost(id: EdictId, state: Pick<EdictSnapshot, "population"> & Partial<Pick<EdictSnapshot, "modifiers" | "placed">>): number {
  return Math.max(0, Math.round(edictDefinitions.find((edict) => edict.id === id)!.cost(state) * (state.modifiers?.edictCostMultiplier ?? 1)));
}

export function edictRequirement(id: EdictId, state: EdictSnapshot, missingRequirement: MissingRequirement): string | null {
  const edict = edictDefinitions.find((entry) => entry.id === id)!;
  for (const type of edict.requiredBuildings ?? []) {
    if (state.placed.some((building) => !building.underConstruction && building.type === type)) continue;
    const name = type.replaceAll("-", " ");
    const prerequisite = missingRequirement(type, state);
    return prerequisite ? `Requires ${name}; ${prerequisite.toLowerCase()}` : `Requires ${name}`;
  }
  for (const alternatives of edict.requiredAnyBuildings ?? []) {
    if (state.placed.some((building) => !building.underConstruction && alternatives.includes(building.type))) continue;
    return `Requires one of: ${alternatives.map((type) => type.replaceAll("-", " ")).join(", ")}`;
  }
  if (edict.requiredFaction && !atLeast(state.factions[edict.requiredFaction.id].respect, edict.requiredFaction.label)) {
    return `Requires ${edict.requiredFaction.label} or better ${edict.requiredFaction.id} respect`;
  }
  if (edict.requiredRelation && !atLeast(state.superpowers[edict.requiredRelation.id], edict.requiredRelation.label)) {
    return `Requires ${edict.requiredRelation.label} or better ${edict.requiredRelation.id === "us" ? "U.S." : "U.S.S.R."} relations`;
  }
  return edict.requirement?.(state) ?? null;
}

export function edictUnavailableReason(id: EdictId, state: EdictSnapshot, missingRequirement: MissingRequirement, citizenId?: number): string | null {
  const edict = edictDefinitions.find((entry) => entry.id === id)!;
  if ((id === "arrest" || id === "capture" || id === "eliminate") && citizenId !== undefined && state.citizenOrders.some((order) => order.citizenId === citizenId)) return "A security order is already pending for this citizen";
  if ((id === "arrest" || id === "capture") && citizenId !== undefined && state.prisoners.some((entry) => entry.citizenId === citizenId)) return "This citizen is already detained";
  if (edict.once && state.issuedOnce[id]) return "This edict can only be issued once";
  const isActive = state.activeEdicts.some((active) => active.id === id
    && (edict.category !== "people" || (citizenId !== undefined && active.citizenId === citizenId)));
  if (isActive && !edict.toggle) return "This edict is already active";
  if (edict.cooldownMonths) {
    const cooldown = state.edictCooldowns[edict.cooldownKey ?? id] ?? 0;
    const remaining = cooldown - currentMonthIndex(state);
    if (remaining > 0) return remaining < 12 ? `Available in ${remaining} month${remaining === 1 ? "" : "s"}` : `Available in ${Math.ceil(remaining / 12)} year${remaining >= 24 ? "s" : ""}`;
  }
  const requirement = edictRequirement(id, state, missingRequirement);
  if (requirement) return requirement;
  const cost = edictCost(id, state);
  if (state.money < cost) return `Requires $${cost.toLocaleString()}`;
  return null;
}

export function combineEdictModifiers(base: SimulationModifiers, activeIds: EdictId[]): SimulationModifiers {
  const result: SimulationModifiers = {
    ...base,
    superpowerAdjustments: { ...base.superpowerAdjustments },
    factionAdjustments: { ...base.factionAdjustments },
    factionShareMultipliers: { ...base.factionShareMultipliers },
    outputMultipliers: { ...base.outputMultipliers },
    closedBuildingTypes: [...base.closedBuildingTypes],
    halfPriceBuildingTypes: [...base.halfPriceBuildingTypes],
    protectedSuperpowers: [...base.protectedSuperpowers],
  };
  const additive: (keyof SimulationModifiers)[] = ["approvalModifier", "crimeModifier", "libertyModifier", "tourismModifier", "entertainmentModifier", "environmentModifier", "monthlyIncome", "monthlyCostPerResident", "monthlyCostPerSecurityStaff", "swissSkimRate", "militaryBonus", "protestChanceModifier", "rebelsModifier", "jailCapacity"];
  const multiplicative: (keyof SimulationModifiers)[] = ["tourismIncomeMultiplier", "exportPriceMultiplier", "costMultiplier", "productivityMultiplier", "educationMultiplier", "populationGrowthMultiplier", "foodConsumptionMultiplier", "factoryUpkeepMultiplier", "crimeMultiplier", "militaryMultiplier"];
  const optionalRates = ["policeLiberty", "churchNeed", "litterMultiplier"] as const;
  for (const id of activeIds) {
    const modifiers = edictDefinitions.find((entry) => entry.id === id)!.modifiers;
    if (!modifiers) continue;
    for (const key of additive) (result[key] as number) += (modifiers[key] as number | undefined) ?? 0;
    for (const key of multiplicative) (result[key] as number) *= (modifiers[key] as number | undefined) ?? 1;
    for (const key of optionalRates) if (modifiers[key] !== undefined) result[key] = (result[key] ?? 1) * modifiers[key]!;
    if (modifiers.monthlyCostPerSoldier) result.monthlyCostPerSoldier = (result.monthlyCostPerSoldier ?? 0) + modifiers.monthlyCostPerSoldier;
    if (modifiers.airPollutionStandards) result.airPollutionStandards = true;
    if (modifiers.cancelElections) result.cancelElections = true;
    if (modifiers.foodQuality !== undefined) result.foodQuality = Math.max(result.foodQuality, modifiers.foodQuality);
    if (modifiers.superpowerAdjustments) {
      result.superpowerAdjustments.us += modifiers.superpowerAdjustments.us;
      result.superpowerAdjustments.ussr += modifiers.superpowerAdjustments.ussr;
    }
    if (modifiers.factionAdjustments) for (const [id, value] of Object.entries(modifiers.factionAdjustments)) result.factionAdjustments[id as FactionId] = (result.factionAdjustments[id as FactionId] ?? 0) + (value ?? 0);
    if (modifiers.factionShareMultipliers) for (const [id, value] of Object.entries(modifiers.factionShareMultipliers)) result.factionShareMultipliers[id as FactionId] = (result.factionShareMultipliers[id as FactionId] ?? 1) * (value ?? 1);
    result.closedBuildingTypes = [...new Set([...result.closedBuildingTypes, ...(modifiers.closedBuildingTypes ?? [])])];
    result.halfPriceBuildingTypes = [...new Set([...result.halfPriceBuildingTypes, ...(modifiers.halfPriceBuildingTypes ?? [])])];
    result.protectedSuperpowers = [...new Set([...result.protectedSuperpowers, ...(modifiers.protectedSuperpowers ?? [])])];
  }
  return result;
}
