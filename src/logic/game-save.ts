import { isPlant } from "./landscaping";
import { cleanName, maxPlaces } from "./names";
import { demandKinds } from "./diplomacy";
import { touristKinds } from "./tourism";
import { definitionOf, developmentIds } from "./building-form";
import { workConditions } from "./work-conditions";
import { upgradeIds, upgradesFor } from "./building-upgrades";
import { policyIds, policySetOf } from "./building-policies";
import { harvestModes } from "./resources";
import { monthSeconds } from "./calendar";
import { bankModes, buildings, farmCrops, gameSpeeds, immigrationOptions, mineResources, pubDressCodes, restaurantTableSettings, teamsterWorkModes, type GameSnapshot } from "./game";
import { citizenOrderStatusLabels } from "./citizens";
import { citizenNeedIds } from "./citizen-needs";
import { combineEdictModifiers, edictDefinitions } from "./edicts";
import { factionIds, type IslandModifiers } from "./island";
import { countEducation, employmentStaffing, overseasRecruitmentCost, qualifiedForBuilding } from "./employment";
import { buildingEffects } from "./building-effects";
import { schoolCourse, schoolCapacity } from "./education";
import { citizenAge } from "./citizen-profiles";
import { GRID_TILE_SIZE } from "./grid";
import { weatherKinds } from "./weather";
import { battleKinds } from "./battles";
import { clearable, demolitionWait, constructionModes, constructionTotal, instantConstruction } from "./construction";
import { adultAge, lifeModes } from "./households";
import { housingModes, isHome, maintenanceModes } from "./housing";
import { chargesForVisits, maxServicePrice } from "./services";
import { ledgerCategories, ledgerHistoryMonths } from "./ledger";
import { commodityLabels, economyModes, harvestedGood, isFactory, storageLimit, total, type Commodity } from "./inventory";
import { circumstanceIds, defaultRules, eventOdds, goalIds } from "./rules";
import { backgroundIds, flawIds, maxFlaws, maxTraits, riseIds, traitIds } from "./leader";
import { arrayValue, booleanValue, dictionaryValue, enumValue, idValue, indexValue, invalidSave, nullable, numberValue, numericKey, objectValue, optional, stringValue, uniqueIds, withDefault, type Parser } from "./save-validation";

export type SavedGameState = Pick<GameSnapshot,
  "money" | "slushFund" | "population" | "month" | "year" | "paused" | "speed" | "placed" |
  "citizenIds" | "citizenProfiles" | "citizenNeeds" | "citizenServiceUsage" | "touristGuests" | "educated" | "superpowers" |
  "employmentMode" | "workExperienceMode" | "cropMode" | "citizenWorkplaces" | "educationProgress" | "employmentDismissals" | "recruitmentOrders" | "overseasHires" | "schoolingMode" | "citizenSchools" | "citizenHomes" |
  "rebels" | "rngSeed" | "nextElectionAt" | "election" | "lastElectionResult" | "electionRefusals" |
  "gameOver" | "activeEdicts" | "edictCooldowns" | "issuedOnce" | "prisoners" | "citizenOrders" |
  "constructionMode" | "constructionSites" | "lifeMode" |
  "economyMode" | "inventories" | "inbound" | "nextFreighterAt" | "lastFreighter" | "lastTrade" |
  "housingMode" | "lastRent" | "paidServices" | "serviceReceipts" | "lastServiceRevenue" | "ledger" | "ledgerHistory" |
  "immigrationCredit" | "lastMigration" | "politicalHistory" | "electionHistory" | "policyLog" | "rebelBand" | "unrest" | "crimeLog" | "evictions" | "outrages" |
  "aidPrograms" | "buildingGrants" | "visitors" | "tourismCredit" | "tourismReputation" | "islandHistory" |
  "foodStocks" | "mealsEaten" | "foodReport" | "leader" | "wind" | "rules" | "tradeDeals" |
  "gunboats" | "demand" | "rentCuts" | "places" | "battle" | "nextRaidAt" | "weather" | "weatherSeed"
>;

export interface GameSave {
  state: SavedGameState;
  elapsed: number;
  nextCitizenId: number;
  nextTouristId: number;
  nextCitizenOrderId: number;
  nextBuildingId: number;
  baseModifiers: IslandModifiers;
}

function modifiersParser(buildingType: Parser<GameSnapshot["placed"][number]["type"]>): Parser<IslandModifiers> {
  const number = numberValue();
  const nonnegative = numberValue(0);
  const factionMap = dictionaryValue(number, (key) => factionIds.some((id) => id === key));
  return objectValue({
    approvalModifier: number, crimeModifier: number, libertyModifier: number, tourismModifier: number,
    tourismIncomeMultiplier: nonnegative, entertainmentModifier: number,
    superpowerAdjustments: objectValue({ us: number, ussr: number }),
    factionAdjustments: factionMap, exportPriceMultiplier: nonnegative, costMultiplier: nonnegative,
    airPollutionStandards: booleanValue, electionTrigger: booleanValue, jailCapacity: nonnegative,
    rebelsModifier: number, environmentModifier: number, monthlyIncome: number,
    monthlyCostPerResident: nonnegative, monthlyCostPerSecurityStaff: nonnegative,
    swissSkimRate: numberValue(0, 1), militaryBonus: number, protestChanceModifier: number,
    foodQuality: numberValue(0, 100), foodConsumptionMultiplier: nonnegative,
    productivityMultiplier: nonnegative, educationMultiplier: nonnegative, populationGrowthMultiplier: nonnegative,
    factoryUpkeepMultiplier: nonnegative, crimeMultiplier: nonnegative, militaryMultiplier: nonnegative,
    cancelElections: booleanValue, closedBuildingTypes: arrayValue(buildingType),
    halfPriceBuildingTypes: arrayValue(buildingType), protectedSuperpowers: arrayValue(enumValue(["us", "ussr"] as const)),
    factionShareMultipliers: dictionaryValue(nonnegative, (key) => factionIds.some((id) => id === key)),
    goodPrices: optional(dictionaryValue(nonnegative, (key) => key in commodityLabels)),
    buildingCosts: optional(dictionaryValue(nonnegative, (key) => buildings.some((building) => building.id === key))),
    wageCap: optional(nonnegative), noColleges: optional(booleanValue), edictCostMultiplier: optional(nonnegative), policeLiberty: optional(nonnegative),
    churchNeed: optional(nonnegative), litterMultiplier: optional(nonnegative), monthlyCostPerSoldier: optional(nonnegative),
    sportsQuality: optional(nonnegative), wealthyTourists: optional(numberValue(0, 1)), springBreakers: optional(numberValue(0, 1)), pollutionMultiplier: optional(nonnegative), womensRespect: optional(number), unschooledRespect: optional(number),
    honest: optional(booleanValue), fraud: optional(nonnegative), democracy: optional(numberValue(0, 100)), cowardly: optional(booleanValue),
    outputMultipliers: optional(dictionaryValue(nonnegative, (key) => buildings.some((building) => building.id === key))),
  });
}

export function parseGameSave(value: unknown): GameSave {
  const number = numberValue();
  const count = indexValue;
  const monthIndex = numberValue(0, Number.MAX_SAFE_INTEGER, true);
  /** Citizens by ID, or marines by negative number. */
  const fighter = numberValue(-Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER, true);
  const buildingType = enumValue(buildings.map((building) => building.id));
  const edictId = enumValue(edictDefinitions.map((edict) => edict.id));
  const building = objectValue({
    id: idValue, type: buildingType, x: number, z: number,
    rotation: optional(enumValue([0, 1, 2, 3] as const)), crop: optional(enumValue(farmCrops)),
    mineResource: optional(enumValue(mineResources)), dressCode: optional(enumValue(pubDressCodes)),
    tableSetting: optional(enumValue(restaurantTableSettings)), workMode: optional(enumValue(teamsterWorkModes)),
    policy: optional(enumValue(policyIds)),
    development: optional(enumValue(developmentIds)),
    workConditions: optional(enumValue(workConditions)),
    upgrades: optional(arrayValue(enumValue(upgradeIds), upgradeIds.length)),
    harvestMode: optional(enumValue(harvestModes)),
    immigrationOption: optional(enumValue(immigrationOptions)),
    wage: optional(numberValue(1, 50, true)),
    workerLimit: optional(numberValue(0, 1000, true)),
    underConstruction: optional(trueValue),
    demolishing: optional(trueValue),
    importInputs: optional(booleanValue),
    rent: optional(numberValue(0, 30, true)),
    bankMode: optional(enumValue(bankModes)),
    ally: optional(enumValue(["us", "ussr"] as const)),
    maintenance: optional(enumValue(maintenanceModes)),
    amenities: optional(trueValue),
    price: optional(numberValue(0, maxServicePrice, true)),
    soil: optional(dictionaryValue(numberValue(0, 1), (key) => farmCrops.some((crop) => crop === key))),
    cropReadyAt: optional(monthIndex),
    sownAt: optional(monthIndex),
    vacantSince: optional(monthIndex),
    repairedAt: optional(monthIndex),
    deposit: optional(dictionaryValue(numberValue(0, 100000), (key) => mineResources.some((resource) => resource === key))),
    fieldTrees: optional(numberValue(0, 1)),
    timber: optional(numberValue(0, 100000)),
    timberCapacity: optional(numberValue(0, 100000)),
    saplings: optional(arrayValue(numberValue(0, 1), 10000)),
    fishing: optional(numberValue(0, 2)),
    pasture: optional(numberValue(0, 1)),
    rain: optional(numberValue(0, 1)),
    livestock: optional(numberValue(0, 1000, true)),
  });
  const score = numberValue(0, 100);
  const needs = objectValue({
    levels: objectValue({ food: score, health: score, religion: score, entertainment: score }),
    lastVisits: dictionaryValue(objectValue({
      month: monthIndex, buildingIndex: nullable(count), buildingId: idValue, buildingType,
    }), (key) => citizenNeedIds.some((id) => id === key)),
  });
  const election = objectValue({
    phase: enumValue(["petition", "campaign", "ballot"] as const), votingAt: monthIndex,
    opponentId: nullable(idValue), conduct: nullable(enumValue(["fair", "rigged"] as const)), intimidated: booleanValue,
  });
  const profile = objectValue({
        name: stringValue, bornAt: numberValue(0, Number.MAX_SAFE_INTEGER, true),
        arrivedAt: monthIndex, birthplace: enumValue(["Palmarico", "Overseas"] as const), wealth: numberValue(0),
        education: enumValue(["none", "high-school", "college"] as const),
        experience: dictionaryValue(monthIndex, (key) => buildings.some((building) => building.id === key)),
        arrivalDockId: optional(idValue),
        lastWorkedAt: optional(monthIndex),
        job: optional(objectValue({ type: enumValue(buildings.map((building) => building.id)), months: count })),
        learning: optional(objectValue({ highSchool: numberValue(0, 1), college: numberValue(0, 1), lastAttendedAt: nullable(monthIndex) })),
        spouseId: optional(idValue),
        crimes: optional(count),
        draft: optional(objectValue({ buildingId: idValue, until: monthIndex })),
        hunger: optional(count),
        parentIds: optional(arrayValue(idValue, 2)),
      });
  const parser: Parser<GameSave> = objectValue({
    state: objectValue({
      money: number, slushFund: numberValue(0), population: count, month: numberValue(1, 12, true),
      year: numberValue(1950, 50000, true), paused: booleanValue, speed: enumValue(gameSpeeds),
      placed: arrayValue(building, 10000), citizenIds: arrayValue(idValue), citizenNeeds: dictionaryValue(needs, numericKey),
      citizenProfiles: dictionaryValue(profile, numericKey),
      lifeMode: enumValue(lifeModes),
      economyMode: enumValue(economyModes),
      housingMode: enumValue(housingModes),
      lastRent: numberValue(0, Number.MAX_SAFE_INTEGER),
      paidServices: booleanValue,
      serviceReceipts: dictionaryValue(numberValue(0, Number.MAX_SAFE_INTEGER), numericKey),
      lastServiceRevenue: numberValue(0, Number.MAX_SAFE_INTEGER),
      ledger: objectValue({ month: monthIndex, opening: number, entries: dictionaryValue(number, (key) => ledgerCategories.some((category) => category === key)) }),
      immigrationCredit: numberValue(0, 1000),
      politicalHistory: arrayValue(objectValue({
        month: monthIndex, support: score,
        factions: objectValue(Object.fromEntries(factionIds.map((id) => [id, score])) as Record<(typeof factionIds)[number], typeof score>),
      }), 24),
      electionHistory: arrayValue(objectValue({
        heldAt: monthIndex, support: score, vote: score, rigged: booleanValue, won: booleanValue,
        opponentId: nullable(idValue), intimidated: booleanValue,
      }), 20),
      policyLog: arrayValue(objectValue({ month: monthIndex, text: stringValue }), 30),
      rebelBand: arrayValue(objectValue({ citizenId: idValue, joinedAt: monthIndex, profile, approvalAtJoin: optional(numberValue(0, 100)) }), 10000),
      unrest: objectValue({ protest: score, coup: score, strikeUntil: nullable(monthIndex) }),
      aidPrograms: arrayValue(objectValue({ donor: enumValue(["us", "ussr"] as const), until: monthIndex, monthly: numberValue(0, 100000) }), 10),
      buildingGrants: arrayValue(buildingType, 20),
      visitors: arrayValue(objectValue({
        id: idValue, origin: stringValue, touristClass: enumValue(["budget", "middle", "luxury"] as const), kind: optional(enumValue(touristKinds)), budget: numberValue(0, 1e9),
        arrivedAt: monthIndex, leavesAt: monthIndex, lodgingId: idValue, gateway: enumValue(["dock", "airport"] as const),
        spent: numberValue(0, 1e9), satisfaction: score, visits: optional(arrayValue(idValue, 10)),
      }), 10000),
      tourismCredit: numberValue(0, 1000),
      foodStocks: dictionaryValue(numberValue(-1, 1000), numericKey),
      mealsEaten: count,
      rules: withDefault(objectValue({
        goal: enumValue(goalIds), circumstances: arrayValue(enumValue(circumstanceIds), circumstanceIds.length),
        difficulty: numberValue(0, 1000), sandbox: booleanValue, finalScore: optional(number),
        events: optional(numberValue(0, eventOdds.length - 1, true)), years: optional(numberValue(1, 100, true)),
      }), () => defaultRules),
      tradeDeals: withDefault(arrayValue(objectValue({
        power: enumValue(["us", "ussr"] as const), good: nullable(enumValue(Object.keys(commodityLabels) as Commodity[])), factor: numberValue(0, 10), until: monthIndex,
      }), 100), () => []),
      gunboats: withDefault(objectValue({ us: nullable(monthIndex), ussr: nullable(monthIndex) }), () => ({ us: null, ussr: null })),
      demand: withDefault(nullable(objectValue({ power: enumValue(["us", "ussr"] as const), kind: enumValue(demandKinds), until: monthIndex, target: numberValue(0, 100000) })), () => null),
      rentCuts: withDefault(objectValue({ us: count, ussr: count }), () => ({ us: 0, ussr: 0 })),
      places: withDefault(arrayValue(objectValue({ id: idValue, name: nameValue, x: number, z: number }), maxPlaces), () => []),
      battle: withDefault(nullable(objectValue({
        kind: enumValue(battleKinds), power: nullable(enumValue(["us", "ussr"] as const)), startedAt: monthIndex, buildingId: idValue, x: number, z: number,
        attackers: arrayValue(fighter, 10000), defenders: arrayValue(fighter, 10000), fallen: arrayValue(fighter, 10000), attackersWin: booleanValue,
      })), () => null),
      nextRaidAt: withDefault(count, () => 0),
      weather: withDefault(nullable(objectValue({ kind: enumValue(weatherKinds), startsAt: monthIndex, until: monthIndex, struck: booleanValue })), () => null),
      weatherSeed: withDefault(nullable(monthIndex), () => null),
      wind: withDefault(nullable(numberValue()), () => null),
      leader: nullable(objectValue({
        background: enumValue(backgroundIds), rise: enumValue(riseIds),
        traits: arrayValue(enumValue(traitIds), maxTraits), flaws: arrayValue(enumValue(flawIds), maxFlaws),
      })),
      foodReport: objectValue({ produced: numberValue(0, 1e9), eaten: count, stored: numberValue(0, 1e9), unfed: withDefault(count, () => 0), hungry: count, starved: count, famine: withDefault(booleanValue, () => false) }),
      islandHistory: arrayValue(objectValue({
        month: monthIndex, population: count, approval: score, treasury: number, net: number,
        harvested: numberValue(0, 1e9), tourists: count, educated: score, support: score,
      }), 60),
      tourismReputation: score,
      crimeLog: arrayValue(objectValue({ month: monthIndex, victimId: idValue, thiefId: nullable(idValue), amount: numberValue(0, 1000000), solved: booleanValue }), 40),
      evictions: arrayValue(objectValue({ citizenId: idValue, month: monthIndex }), 100000),
      outrages: withDefault(arrayValue(objectValue({
        citizenId: idValue, month: monthIndex, respect: numberValue(0, 100), cause: enumValue(["relative", "witness"] as const),
      }), 100000), () => []),
      lastMigration: nullable(objectValue({
        month: monthIndex, capacity: numberValue(0, 1000), arrivals: count, departures: count,
        emigrants: optional(arrayValue(idValue, 1000)),
        attractiveness: objectValue({ score: score, jobs: score, wages: score, housing: score, wellbeing: score, approval: score }),
      })),
      ledgerHistory: arrayValue(objectValue({
        month: monthIndex, opening: number, closing: number,
        entries: dictionaryValue(number, (key) => ledgerCategories.some((category) => category === key)),
      }), ledgerHistoryMonths),
      inventories: dictionaryValue(dictionaryValue(numberValue(0, 1000), (key) => key in commodityLabels), numericKey),
      inbound: dictionaryValue(dictionaryValue(numberValue(0, 1000), (key) => key in commodityLabels), numericKey),
      lastTrade: nullable(objectValue({
        month: monthIndex, exports: numberValue(0, Number.MAX_SAFE_INTEGER, true), imports: numberValue(0, Number.MAX_SAFE_INTEGER, true),
        airCargo: booleanValue, freighter: booleanValue,
      })),
      nextFreighterAt: monthIndex,
      lastFreighter: nullable(objectValue({
        month: monthIndex, revenue: numberValue(0, Number.MAX_SAFE_INTEGER, true),
        sold: dictionaryValue(numberValue(0, 1000), (key) => key in commodityLabels),
      })),
      employmentMode: enumValue(["pooled", "individual"] as const),
      workExperienceMode: enumValue(["assigned", "attendance"] as const),
      cropMode: enumValue(["growing", "instant"] as const),
      citizenWorkplaces: dictionaryValue(nullable(idValue), numericKey),
      educationProgress: objectValue({ highSchool: numberValue(0, 1), college: numberValue(0, 1) }),
      employmentDismissals: arrayValue(objectValue({
        citizenId: idValue, buildingId: idValue, buildingType, reapplyAt: monthIndex,
      })),
      overseasHires: count,
      schoolingMode: enumValue(["credits", "attendance"] as const),
      citizenSchools: dictionaryValue(nullable(idValue), numericKey),
      citizenHomes: dictionaryValue(nullable(idValue), numericKey),
      recruitmentOrders: arrayValue(objectValue({
        id: idValue, buildingId: idValue, buildingType,
        education: enumValue(["high-school", "college"] as const), cost: numberValue(0),
        requestedAt: monthIndex, arrivesAt: monthIndex,
      })),
      citizenServiceUsage: dictionaryValue(count, numericKey), touristGuests: arrayValue(arrayValue(idValue)),
      educated: objectValue({ highSchool: numberValue(0, 100000), college: numberValue(0, 100000) }), superpowers: objectValue({ us: score, ussr: score }),
      rebels: count, rngSeed: numberValue(0, 0xffffffff, true), nextElectionAt: monthIndex, election: nullable(election),
      lastElectionResult: nullable(objectValue({
        heldAt: monthIndex, support: score, vote: score, rigged: booleanValue, won: booleanValue,
        opponentId: nullable(idValue), intimidated: booleanValue,
      })),
      electionRefusals: count, gameOver: nullable(stringValue),
      activeEdicts: arrayValue(objectValue({ id: edictId, expiresAt: nullable(monthIndex), citizenId: optional(idValue) })),
      edictCooldowns: dictionaryValue(monthIndex, (key) => /^[a-z][a-z0-9-]*(?::[1-9]\d*)?$/.test(key)),
      issuedOnce: dictionaryValue(trueValue, (key) => edictDefinitions.some((edict) => edict.id === key)),
      prisoners: arrayValue(objectValue({ citizenId: idValue, buildingIndex: count, releaseAt: monthIndex })),
      citizenOrders: arrayValue(objectValue({
        id: idValue, action: enumValue(["arrest", "capture", "eliminate"] as const), citizenId: idValue,
        source: count, destination: nullable(count), cost: numberValue(0), skim: numberValue(0),
        status: enumValue(Object.keys(citizenOrderStatusLabels) as (keyof typeof citizenOrderStatusLabels)[]),
      })),
      constructionMode: enumValue(constructionModes),
      constructionSites: arrayValue(objectValue({
        buildingId: idValue, cost: numberValue(0, Number.MAX_SAFE_INTEGER, true),
        clearing: numberValue(0, 1e9), preparation: numberValue(0, 1e9), structure: numberValue(1, 1e9),
        progress: numberValue(0, 3e9), priority: booleanValue, placedAt: monthIndex, demolition: optional(trueValue), tidying: optional(trueValue),
        shacks: optional(arrayValue(objectValue({ buildingId: idValue, until: numberValue(0, 1e9) }), 1000)),
        wait: optional(numberValue(0, demolitionWait)),
      }), 10000),
    }),
    elapsed: numberValue(0, monthSeconds), warnedRelations: optional(booleanValue), nextCitizenId: idValue,
    nextTouristId: idValue, nextCitizenOrderId: idValue, nextBuildingId: idValue, baseModifiers: modifiersParser(buildingType),
  });
  const save = parser(value, "game");
  const state = save.state;
  if (save.elapsed >= monthSeconds) invalidSave("game.elapsed", `a partial month must be less than ${monthSeconds} seconds`);
  const living = new Set(state.citizenIds);
  const buildingAt = (index: number) => state.placed[index] ?? invalidSave("game.state", "missing building reference");
  uniqueIds(state.citizenIds, "game.state.citizenIds");
  uniqueIds([...state.citizenIds, ...state.rebelBand.map((rebel) => rebel.citizenId)], "game.state.rebelBand");
  uniqueIds(state.placed.map((entry) => entry.id), "game.state.placed");
  uniqueIds(state.touristGuests.flat(), "game.state.touristGuests");
  uniqueIds(state.visitors.map((tourist) => tourist.id), "game.state.visitors");
  uniqueIds(state.places.map((place) => place.id), "game.state.places");
  if (state.visitors.some((tourist) => tourist.id >= save.nextTouristId)) invalidSave("game.state.visitors", "tourist identity allocator would reuse an ID");
  uniqueIds(state.citizenOrders.map((entry) => entry.id), "game.state.citizenOrders");
  uniqueIds(state.citizenOrders.map((entry) => entry.citizenId), "game.state.citizenOrders");
  uniqueIds(state.prisoners.map((entry) => entry.citizenId), "game.state.prisoners");
  if (living.size !== state.population || Object.keys(state.citizenNeeds).length !== state.population
    || state.citizenIds.some((id) => !state.citizenNeeds[id])) invalidSave("game.state", "citizen population and needs disagree");
  if (Object.keys(state.citizenProfiles).length !== state.population || state.citizenIds.some((id) => !state.citizenProfiles[id])) invalidSave("game.state", "citizen population and profiles disagree");
  if (Object.keys(state.citizenWorkplaces).length !== state.population || state.citizenIds.some((id) => state.citizenWorkplaces[id] === undefined)) invalidSave("game.state", "citizen population and employment disagree");
  if (Object.keys(state.citizenSchools).length !== state.population || state.citizenIds.some((id) => state.citizenSchools[id] === undefined)) invalidSave("game.state", "citizen population and enrollment disagree");
  if (state.employmentMode === "pooled" && state.schoolingMode !== "credits") invalidSave("game.state.schoolingMode", "school attendance requires individual employment");
  if (state.employmentMode === "pooled" && state.workExperienceMode !== "assigned") invalidSave("game.state.workExperienceMode", "work attendance requires individual employment");
  if (state.educationProgress.highSchool >= 1 || state.educationProgress.college >= 1) invalidSave("game.state.educationProgress", "unsettled graduation credits");
  if (state.schoolingMode === "attendance" && (state.educationProgress.highSchool || state.educationProgress.college)) invalidSave("game.state.educationProgress", "attendance cannot use legacy graduation credits");
  const workplaces = new Map(state.placed.map((building) => [building.id, building]));
  const currentMonth = state.year * 12 + state.month - 1;
  const students = new Map<number, number>();
  for (const id of state.citizenIds) {
    const schoolId = state.citizenSchools[id];
    if (schoolId === null) continue;
    const school = workplaces.get(schoolId);
    const course = school && schoolCourse(school.type);
    if (state.schoolingMode !== "attendance" || !school || !course || state.citizenWorkplaces[id] !== null
      || state.prisoners.some((entry) => entry.citizenId === id)
      || citizenAge(state.citizenProfiles[id], currentMonth) < 18
      || state.citizenProfiles[id].education !== (course === "high-school" ? "none" : "high-school")) invalidSave("game.state.citizenSchools", "invalid or ineligible student");
    const count = (students.get(schoolId) ?? 0) + 1;
    if (count > (buildingEffects[school.type].capacity ?? 0)) invalidSave("game.state.citizenSchools", "school capacity exceeded");
    students.set(schoolId, count);
  }
  uniqueIds(state.recruitmentOrders.map((order) => order.id), "game.state.recruitmentOrders");
  if (state.employmentMode === "pooled" && (state.overseasHires || state.recruitmentOrders.length)) invalidSave("game.state.recruitmentOrders", "individual employment is required for recruitment");
  for (const order of state.recruitmentOrders) {
    const building = workplaces.get(order.buildingId);
    if (order.id > state.overseasHires || order.buildingId >= save.nextBuildingId
      || building && building.type !== order.buildingType || buildingEffects[order.buildingType].education !== order.education
      || order.requestedAt > currentMonth || order.arrivesAt !== order.requestedAt + 1
      || order.cost !== overseasRecruitmentCost(order.education, order.id - 1)) invalidSave("game.state.recruitmentOrders", "invalid recruitment order or fee");
  }
  const dismissalKeys = new Set<string>();
  for (const dismissal of state.employmentDismissals) {
    const key = `${dismissal.citizenId}:${dismissal.buildingId}`;
    const building = workplaces.get(dismissal.buildingId);
    if (state.employmentMode !== "individual" || !living.has(dismissal.citizenId) || dismissal.reapplyAt <= currentMonth
      || dismissal.buildingId >= save.nextBuildingId || building && building.type !== dismissal.buildingType
      || dismissalKeys.has(key)) invalidSave("game.state.employmentDismissals", "invalid dismissal history");
    dismissalKeys.add(key);
  }
  for (const building of state.placed) {
    if (building.type === "road" && ((building.x - GRID_TILE_SIZE / 2) % GRID_TILE_SIZE !== 0
      || (building.z - GRID_TILE_SIZE / 2) % GRID_TILE_SIZE !== 0)) invalidSave("game.state.placed", "road tiles must be centered on the grid");
    if (building.workerLimit !== undefined && building.workerLimit > definitionOf(building).jobs) invalidSave("game.state.placed", "vacancy limit exceeds job capacity");
  }
  uniqueIds(state.constructionSites.map((site) => site.buildingId), "game.state.constructionSites");
  if (state.constructionMode === "instant" && state.constructionSites.length) invalidSave("game.state.constructionSites", "instant construction cannot have pending sites");
  const sites = new Map(state.constructionSites.map((site) => [site.buildingId, site]));
  for (const building of state.placed) {
    const site = sites.get(building.id);
    if (Boolean(building.underConstruction) !== Boolean(site && !site.demolition)) invalidSave("game.state.constructionSites", "construction sites and unfinished buildings disagree");
    if (Boolean(building.demolishing) !== Boolean(site?.demolition)) invalidSave("game.state.constructionSites", "demolition jobs and buildings being demolished disagree");
    if (building.demolishing && (building.type === "road" || isPlant(building.type))) invalidSave("game.state.constructionSites", "roads and plants are lifted at once");
    if (building.underConstruction && instantConstruction(building.type)) invalidSave("game.state.constructionSites", "this building type is never a construction site");
  }
  for (const site of state.constructionSites) {
    if (!workplaces.has(site.buildingId) || site.progress >= constructionTotal(site) || site.placedAt > currentMonth) invalidSave("game.state.constructionSites", "invalid construction site or progress");
    if (site.shacks?.some((shack) => !clearable(workplaces.get(shack.buildingId)?.type ?? "palace") || shack.until > site.clearing)) invalidSave("game.state.constructionSites", "invalid shack to clear");
  }
  uniqueIds(state.constructionSites.flatMap((site) => (site.shacks ?? []).map((shack) => shack.buildingId)), "game.state.constructionSites");
  const unfinished = (index: number) => Boolean(buildingAt(index).underConstruction);
  if (state.prisoners.some((entry) => unfinished(entry.buildingIndex))
    || state.citizenOrders.some((order) => unfinished(order.source) || (order.destination !== null && unfinished(order.destination)))
    || state.recruitmentOrders.some((order) => workplaces.get(order.buildingId)?.underConstruction)) invalidSave("game.state.constructionSites", "an unfinished building cannot hold prisoners or orders");
  const employees = new Map<number, number>();
  for (const id of state.citizenIds) {
    const workplace = state.citizenWorkplaces[id];
    if (workplace === null) continue;
    const building = workplaces.get(workplace);
    if (state.employmentMode !== "individual" || !building || building.underConstruction || state.prisoners.some((prisoner) => prisoner.citizenId === id)
      || !qualifiedForBuilding(state.citizenProfiles[id], building)
      || state.employmentDismissals.some((entry) => entry.citizenId === id && entry.buildingId === workplace)
      || save.baseModifiers.closedBuildingTypes.includes(building.type)
      || state.activeEdicts.some((entry) => edictDefinitions.find((edict) => edict.id === entry.id)!.modifiers?.closedBuildingTypes?.includes(building.type))) invalidSave("game.state.citizenWorkplaces", "invalid or unqualified employee");
    const count = (employees.get(workplace) ?? 0) + 1;
    if (count > (building.workerLimit ?? definitionOf(building).jobs)) invalidSave("game.state.citizenWorkplaces", "workplace capacity exceeded");
    employees.set(workplace, count);
  }
  if (students.size) {
    const modifiers = combineEdictModifiers(save.baseModifiers, state.activeEdicts.map((entry) => entry.id));
    const schoolState = { placed: state.placed, buildingOperation: employmentStaffing({ ...state, modifiers }) };
    state.placed.forEach((building, index) => {
      if ((students.get(building.id) ?? 0) > schoolCapacity(schoolState, index)) invalidSave("game.state.citizenSchools", "staffed school capacity exceeded");
    });
  }
  if (state.employmentMode === "individual") {
    const educated = countEducation(state.citizenProfiles, state.citizenIds);
    if (educated.highSchool !== state.educated.highSchool || educated.college !== state.educated.college) invalidSave("game.state.educated", "degrees disagree with citizen qualifications");
  }
  if (state.touristGuests.length !== state.placed.length) invalidSave("game.state.touristGuests", "lodging array does not match buildings");
  for (const id of Object.keys(state.citizenServiceUsage)) buildingAt(Number(id));
  for (const profile of Object.values(state.citizenProfiles)) {
    if (!profile.name.trim() || profile.bornAt > profile.arrivedAt || profile.arrivedAt > currentMonth) invalidSave("game.state.citizenProfiles", "invalid name or life dates");
    if (profile.arrivalDockId !== undefined) {
      const dock = workplaces.get(profile.arrivalDockId);
      if (profile.birthplace !== "Overseas" || profile.arrivalDockId >= save.nextBuildingId
        || dock && dock.type !== "dock") invalidSave("game.state.citizenProfiles", "invalid historic arrival dock");
    }
    if (profile.lastWorkedAt !== undefined && (profile.lastWorkedAt < profile.arrivedAt
      || profile.lastWorkedAt > currentMonth || !Object.values(profile.experience).some((months) => months > 0))) invalidSave("game.state.citizenProfiles", "invalid work attendance date or missing profession experience");
    if (profile.learning && (profile.learning.highSchool >= 1 || profile.learning.college >= 1
      || profile.learning.highSchool > 0 && profile.education !== "none"
      || profile.learning.college > 0 && profile.education !== "high-school"
      || profile.learning.lastAttendedAt !== null && (profile.learning.lastAttendedAt > currentMonth || profile.learning.lastAttendedAt < profile.arrivedAt)
      || profile.learning.lastAttendedAt === null && (profile.learning.highSchool > 0 || profile.learning.college > 0))) invalidSave("game.state.citizenProfiles", "invalid learning progress or attendance date");
  }
  if (state.lifeMode === "families" && state.employmentMode !== "individual") invalidSave("game.state.lifeMode", "families require individual employment");
  for (const id of state.citizenIds) {
    const profile = state.citizenProfiles[id];
    if (profile.spouseId !== undefined) {
      const spouse = state.citizenProfiles[profile.spouseId];
      if (state.lifeMode !== "families" || profile.spouseId === id || !living.has(profile.spouseId) || spouse.spouseId !== id
        || citizenAge(profile, currentMonth) < adultAge) invalidSave("game.state.citizenProfiles", "invalid or one-sided marriage");
    }
    if (profile.parentIds !== undefined && (state.lifeMode !== "families" || profile.parentIds.includes(id)
      || new Set(profile.parentIds).size !== profile.parentIds.length || profile.parentIds.some((parent) => parent >= save.nextCitizenId
        || (state.citizenProfiles[parent] && state.citizenProfiles[parent].bornAt >= profile.bornAt)))) invalidSave("game.state.citizenProfiles", "invalid parents");
    if (state.lifeMode !== "families" && citizenAge(profile, currentMonth) < adultAge) invalidSave("game.state.citizenProfiles", "children require family life mode");
  }
  if (state.economyMode === "aggregate" && (Object.keys(state.inventories).length || Object.keys(state.inbound).length)) invalidSave("game.state.inventories", "aggregate economies keep no stockpiles");
  for (const [id, stock] of Object.entries(state.inbound)) {
    const building = workplaces.get(Number(id));
    if (!building || building.underConstruction || (building.type !== "dock" && building.type !== "airport")) invalidSave("game.state.inbound", "imports must wait at a finished Dock or Airport");
    if (Object.keys(stock).some((good) => !Object.keys(commodityLabels).includes(good))) invalidSave("game.state.inbound", "unknown imported good");
  }
  for (const building of state.placed) {
    if (building.importInputs !== undefined && !isFactory(building.type)) invalidSave("game.state.placed", "only factories import inputs");
    if (building.policy !== undefined && !policySetOf(building)?.options.some((option) => option.id === building.policy)) invalidSave("game.state.placed", "policies must fit their building");
    if (building.development && building.type !== "colonial-fort") invalidSave("game.state.placed", "only the fort has developments");
    if (building.upgrades && (new Set(building.upgrades).size !== building.upgrades.length
      || building.upgrades.some((id) => !upgradesFor(building.type).some((upgrade) => upgrade.id === id)))) invalidSave("game.state.placed", "upgrades must fit their building, once each");
    if ((building.rent !== undefined || building.maintenance !== undefined || building.amenities !== undefined)
      && (!isHome(building.type) || building.type === "shack")) invalidSave("game.state.placed", "only rented homes have rent, maintenance or amenities");
    if (building.price !== undefined && !chargesForVisits(building.type)) invalidSave("game.state.placed", "only paid services set visit prices");
  }
  if (state.housingMode === "market" && state.employmentMode !== "individual") invalidSave("game.state.housingMode", "the housing market requires individual employment");
  for (const [id, stock] of Object.entries(state.inventories)) {
    const building = workplaces.get(Number(id));
    if (!building || building.underConstruction || !(building.type === "dock" || building.type === "airport" || isFactory(building.type) || harvestedGood(building))
      || total(stock) > storageLimit(building.type) + 1e-6) invalidSave("game.state.inventories", "stock in a missing, unfinished or non-storing building, or over its limit");
  }
  if (state.lastFreighter && state.lastFreighter.month > currentMonth) invalidSave("game.state.lastFreighter", "freighter visit is in the future");
  for (const needs of Object.values(state.citizenNeeds)) {
    for (const visit of Object.values(needs.lastVisits)) {
      if (visit.month > currentMonth) invalidSave("game.state.citizenNeeds", "service visit is in the future");
      if (visit.buildingIndex !== null) {
        const provider = buildingAt(visit.buildingIndex);
        if (provider.id !== visit.buildingId || provider.type !== visit.buildingType) invalidSave("game.state.citizenNeeds", "service provider identity disagrees");
      }
    }
  }
  for (const prisoner of state.prisoners) {
    if (!living.has(prisoner.citizenId) || prisoner.releaseAt <= currentMonth
      || !["prison", "colonial-fort"].includes(buildingAt(prisoner.buildingIndex).type)) invalidSave("game.state.prisoners", "invalid detention");
  }
  for (const order of state.citizenOrders) {
    const source = buildingAt(order.source);
    if (!living.has(order.citizenId) || source.type !== (order.action === "eliminate" ? "guard-station" : "police-station")
      || order.skim > order.cost) invalidSave("game.state.citizenOrders", "invalid target, source or payment");
    if (order.action === "eliminate" ? order.destination !== null
      : order.destination === null || buildingAt(order.destination).type !== (order.action === "arrest" ? "prison" : "colonial-fort")) invalidSave("game.state.citizenOrders", "invalid detention destination");
  }
  for (const entry of state.activeEdicts) {
    const personal = edictDefinitions.find((edict) => edict.id === entry.id)!.category === "people";
    if (personal ? entry.citizenId === undefined || !living.has(entry.citizenId) : entry.citizenId !== undefined) invalidSave("game.state.activeEdicts", "invalid edict target");
  }
  if (state.election?.opponentId !== null && state.election?.opponentId !== undefined && !living.has(state.election.opponentId)) invalidSave("game.state.election", "missing opponent");
  for (const [next, used] of [
    [save.nextCitizenId, state.citizenIds], [save.nextBuildingId, state.placed.map((entry) => entry.id)],
    [save.nextTouristId, state.touristGuests.flat()], [save.nextCitizenOrderId, state.citizenOrders.map((entry) => entry.id)],
  ] as const) {
    if (used.some((id) => id >= next)) invalidSave("game", "identity allocator would reuse an existing ID");
  }
  return save;
}

const nameValue: Parser<string> = (value, path) => typeof value === "string" && cleanName(value) === value && value ? value : invalidSave(path, "expected a name");
export const trueValue: Parser<true> = (value, path) => value === true ? true : invalidSave(path, "expected true");

export const savedGameStateKeys: readonly (keyof SavedGameState)[] = [
  "money", "slushFund", "population", "month", "year", "paused", "speed", "placed",
  "citizenIds", "citizenProfiles", "citizenNeeds", "citizenServiceUsage", "touristGuests", "educated", "superpowers",
  "employmentMode", "workExperienceMode", "cropMode", "citizenWorkplaces", "educationProgress", "employmentDismissals", "recruitmentOrders", "overseasHires", "schoolingMode", "citizenSchools", "citizenHomes",
  "rebels", "rngSeed", "nextElectionAt", "election", "lastElectionResult", "electionRefusals",
  "gameOver", "activeEdicts", "edictCooldowns", "issuedOnce", "prisoners", "citizenOrders",
  "constructionMode", "constructionSites", "lifeMode",
  "economyMode", "inventories", "inbound", "nextFreighterAt", "lastFreighter", "lastTrade",
  "housingMode", "lastRent", "paidServices", "serviceReceipts", "lastServiceRevenue", "ledger", "ledgerHistory",
  "immigrationCredit", "lastMigration", "politicalHistory", "electionHistory", "policyLog", "rebelBand", "unrest", "crimeLog", "evictions", "outrages",
  "aidPrograms", "buildingGrants", "visitors", "tourismCredit", "tourismReputation", "islandHistory",
  "foodStocks", "mealsEaten", "foodReport", "leader", "wind", "rules", "tradeDeals",
  "gunboats", "demand", "rentCuts", "places", "battle", "nextRaidAt", "weather", "weatherSeed",
];
