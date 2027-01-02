import { reignScore } from "./score";
import { footprintAt, footprintsCrowd, footprintsOverlap, GRID_TILE_SIZE, rotatedTiles, type GridFootprint, type GridTile, type Rotation } from "./grid";
import { buildingEffects, type Good } from "./building-effects";
import { calculateIsland, defaultIslandModifiers, type FactionStateMap, type IslandModifiers, type IslandRatings } from "./island";
import { combineEdictModifiers, currentMonthIndex, citizenOrderSource, detentionSite, edictDefinitions, edictCost, edictUnavailableReason, type EdictId } from "./edicts";
import { calculatePower, type PowerSummary } from "./power";
import { citizenStatus, settleRatings, citizenOrderBlock, citizenOrderStatusLabels, type CitizenOrder, type CitizenOrderStatus, type Prisoner } from "./citizens";
import { chooseElectionOpponent, createElectionCampaign, electionDecisionRequired, electionSupport, electionVote, eligibleElectionOpponent, refusalResentment, type Election, type ElectionResponse, type ElectionResult } from "./elections";
import { citizenServiceNeeds, chooseCitizenService, createCitizenNeeds, decayCitizenNeeds, citizenServiceBlock, serviceNeglect, visitSatisfaction, type CitizenNeeds, type CitizenNeed } from "./citizen-needs";
import { buildingIndexRemap } from "./building-identity";
import { parseGameSave, savedGameStateKeys, type GameSave } from "./game-save";
import { citizenAge, createChildProfile, createCitizenProfile, type CitizenEducation, type CitizenProfile } from "./citizen-profiles";
import { chargesForVisits, maxServicePrice, servicePrice } from "./services";
import { callUp, conscripts, deriveFactions, draftDodging, draftMonths, personalPolitics, socialSecurityPayments } from "./politics";
import { recordIslandMonth, recordPolicy, recordPoliticalMonth, type IslandMonth, type PolicyEntry, type PoliticalMonth } from "./history";
import { addOutrages, canJoinRebels, type Outrage } from "./arrests";
import { advanceCrime, crimeLogEntries, patrolRadius, type CrimeIncident } from "./crime";
import { applyDeals, dealFactor, dealMonths, subsidyFactor, tradableGoods, type TradeDeal } from "./diplomacy";
import { defaultRules, hasCircumstance, reckoningYear, type CheatId, type GameRules } from "./rules";
import { applyLeader, flawFunding, leaderFunds, leaderGrants, leaderProblem, leaderRelations, type Leader } from "./leader";
import { advanceHunger, emptyFoodReport, isFamine, pantryFor, restockPantries, type FoodDelivery, type FoodReport, type FoodStocks } from "./food";
import type { OverlayId } from "./overlays";
import type { CitizenRatingId } from "./citizen-ratings";
import { advanceTourism, emptyTourismFlow, personalTourism, riotDamage, startingReputation, type Tourist, type TourismFlow } from "./tourism";
import { isPlant, plantTypes } from "./landscaping";
import { cleanName, maxPlaces, type Place } from "./names";
import { advanceGunboats, aidExperts, aidPayments, alliances, delegationGrants, demandChance, demandMet, demandPenalty, demandReward, demandText, newAidProgram, newDemand, rentLost, rivalDrift, superpowerNames, type AidProgram, type Demand, type Gunboats, type Superpower } from "./diplomacy";
import { currentWeather, newWeather, repairCost, repairMonths, stormDamage, weatherOutput, type Weather } from "./weather";
import { battleMonths, battleNotice, coupAttempt, defeatText, landing, lullMonths, rebelAttack, victoryText, type Battle } from "./battles";
import { acceptsAmnesty, advanceUnrest, amnestyGain, calmUnrest, chooseMarchers, raidLoot, rebelRecruits, rebelReturnChance, rebelsCaptured, recruitmentChance, strikeProductivity, unhappyShare, type Rebel, type Unrest } from "./unrest";
import { emigratingHouseholds, expectedArrivals, gatewayCapacity, immigrationPolicy, islandAttractiveness, skilledEducation, type Attractiveness } from "./migration";
import { founderEducation, founderGuards, suitedTo } from "./aptitude";
import { advanceResources, cropChangeMonths, siteYield, sowFields, startingLivestock, surveyFields, type SiteSurvey } from "./resources";
import { addEntries, ledgerHistoryMonths, ledgerLabels, lossMonths, treasuryDrain, type BalanceBreakdown, type ClosedLedgerMonth, type LedgerCategory, type LedgerEntries, type LedgerMonth } from "./ledger";
import { amenityCostShare, buildingRent, homeUpkeepMultiplier, housingMarket, isHome, maintenanceDetails, maintenanceModes, marketHomes, ownedHomes, settleHomes, shelterShortfall, type HousingMode, type MaintenanceMode } from "./housing";
import { advanceInventory, commodityLabels, commodityPrice, isFactory, productFor, type Commodity, type EconomyMode, type HaulRoute, type Inventories } from "./inventory";
import { advanceLife, canWork, childrenOf, foundingCouples, isAdult, lifeRoll, residentGroups, type LifeMode } from "./households";
import { advanceCareers, buildingWage, buildingWorkerSkill, countEducation, employmentStaffing, overseasRecruitmentCost, reconcileEmployment, seedCareerProfiles, noTierBonus, tierBonuses, workAttendanceBlock, type CitizenWorkplaces, type EducationProgress, type EmploymentDismissal, type RecruitmentOrder } from "./employment";
import { courseMonths, monthsStudied, reconcileSchools, schoolAttendanceBlock, schoolCourse } from "./education";
import { harvestModeDetails, harvestModes, type HarvestMode } from "./resources";
import { upgradeById, upgradeExperience, upgradeInput, upgradeOutput } from "./building-upgrades";
import { auctionIncome, cadetExperience, careCoverage, hasPolicy, policyOf, policySetOf, policyStrength, prisonLabor, trainingFactor } from "./building-policies";
import { definitionOf, developments, effectOf, type DevelopmentId } from "./building-form";
import { classroomChance, mediaIncome } from "./media";
import { hasWorkConditions, workConditionDetails, workConditionOutput, workConditions, type WorkCondition } from "./work-conditions";
import { monthSeconds } from "./calendar";
import { advanceSite, clearable, demolitionWait, shacksMakingWay, constructionCrews, constructionPoints, demolitionPoints, constructionRefund, constructionTotal, instantConstruction, isBuilt, type ConstructionMode, type ConstructionSite } from "./construction";

export type BuildingType = "palace" | "shack" | "rubble" | "house" | "farm" | "market" | "clinic"
  | "apartment" | "condominium" | "luxury-house" | "bunkhouse" | "country-house"
  | "bungalow" | "ranch" | "tenement" | "pub" | "restaurant" | "teamsters-office"
  | "jewelry-factory" | "furniture-factory" | "cigar-factory" | "rum-distillery" | "lumber-mill" | "cannery"
  | "logging-camp" | "mine" | "fishermans-wharf"
  | "electric-substation" | "construction-office" | "bank" | "electric-power-plant" | "dock" | "airport"
  | "guard-station" | "immigration-office" | "newspaper" | "radio-station" | "police-station" | "diplomatic-ministry" | "tv-station" | "armory" | "prison" | "army-base" | "colonial-fort"
  | "church" | "high-school" | "hospital" | "college" | "cathedral"
  | "gourmet-restaurant" | "cabaret" | "movie-theater" | "nightclub" | "casino" | "conservatory" | "el-prez-home" | "sports-complex" | "archaeological-site"
  | "duty-free-shop" | "souvenir-shop" | "scenic-outlook" | "beach-villa" | "pool" | "spa" | "tennis-court" | "beach-site" | "cheap-motel" | "marina" | "miniature-golf" | "nature-preserve" | "hotel" | "luxury-hotel"
  | "small-fountain" | "large-fountain" | "statue" | "road"
  | "flowers" | "hedgerow" | "shrubs" | "shade-tree" | "palm-tree";

export const roadMovementMultiplier = 1.5;
/** How many steps on a road people would sooner take than one off it: a little out of the way is worth it. */
export const roadPreference = 2.2;
/**
 * Bank operating modes (Palmarico estimates): interest on the treasury (1% per staffed
 * bank, at most $300 a month in all), Urban Development (10% off construction per
 * staffed bank, at most 20%) or Offshore Banking (tourists deposit $3 each a month).
 */
export const bankModes = ["interest", "urban-development", "offshore"] as const;
export type BankMode = typeof bankModes[number];
export const bankModeDetails: Record<BankMode, { name: string; description: string }> = {
  interest: { name: "Treasury interest", description: "Earns 1% a month on the treasury per staffed bank, up to $300 across all banks." },
  "urban-development": { name: "Urban Development", description: "Cuts construction prices 10% per staffed bank, up to 20%. No interest." },
  offshore: { name: "Offshore Banking", description: "Visiting tourists bank here: $3 per tourist a month at full staffing. No interest." },
};
/** Months after the start before the first freighter calls (estimate). */
const freighterFirstCall = 3;

export const farmCrops = ["corn", "pineapple", "coffee", "sugar", "tobacco", "papaya", "bananas"] as const;
export type FarmCrop = typeof farmCrops[number];
export const mineResources = ["gold", "iron", "bauxite"] as const;
export type MineResource = typeof mineResources[number];
export const mineResourcePrices: Record<MineResource, number> = { gold: 260, iron: 160, bauxite: 200 };
export const farmCropProduction: Record<FarmCrop, { food: number; revenue: number }> = {
  corn: { food: 16, revenue: 180 },
  pineapple: { food: 12, revenue: 220 },
  coffee: { food: 0, revenue: 300 },
  sugar: { food: 0, revenue: 260 },
  tobacco: { food: 0, revenue: 320 },
  papaya: { food: 12, revenue: 200 },
  bananas: { food: 14, revenue: 200 },
};
export const pubDressCodes = ["none", "upscale"] as const;
export type PubDressCode = typeof pubDressCodes[number];
export const pubCapacity = 8;
export const pubCharge = 15;
export const restaurantTableSettings = ["paper", "cloth", "linen"] as const;
export type RestaurantTableSetting = typeof restaurantTableSettings[number];
export const restaurantTableSettingDetails: Record<RestaurantTableSetting, { name: string; upkeep: number; quality: number }> = {
  paper: { name: "Paper Placemats", upkeep: 0.5, quality: 0.9 },
  cloth: { name: "Cloth Napkins", upkeep: 1, quality: 1 },
  linen: { name: "Linen Tablecloths", upkeep: 1.5, quality: 1.2 },
};
export const restaurantCapacity = 10;
export const restaurantCharge = 20;
export const restaurantBaseQuality = 40;
export function restaurantQuality(setting: RestaurantTableSetting = "cloth") {
  return Math.round(restaurantBaseQuality * restaurantTableSettingDetails[setting].quality);
}
export const teamsterWorkModes = ["normal", "sweatshop", "easy"] as const;
export type TeamsterWorkMode = typeof teamsterWorkModes[number];
export const teamsterWorkModeDetails: Record<TeamsterWorkMode, { name: string; hauling: number; approval: number }> = {
  normal: { name: "Normal Hours", hauling: 0.1, approval: 0 },
  sweatshop: { name: "Sweat Shop", hauling: 0.15, approval: -3 },
  easy: { name: "Easy-Does-It", hauling: 0.08, approval: 2 },
};
export const maxHaulingBonus = 0.3;
export const gameSpeeds = [1, 2, 3, 4, 5] as const;
export type GameSpeed = typeof gameSpeeds[number];
export const immigrationOptions = ["open", "skilled", "closed", "sealed", "expel"] as const;
export type ImmigrationOption = typeof immigrationOptions[number];
export const immigrationOptionDetails: Record<ImmigrationOption, { name: string; summary: string }> = {
  open: { name: "Open doors", summary: "One more immigrant a month" },
  skilled: { name: "Skilled workers first", summary: "Most arrivals are educated for your vacancies; fewer come" },
  closed: { name: "Closed", summary: "Nobody arrives" },
  sealed: { name: "Nobody leaves", summary: "Nobody arrives or emigrates; costs liberty" },
  expel: { name: "Love it or leave", summary: "The discontented are sent abroad; costs liberty" },
};
export type SimulationModifiers = IslandModifiers;
export type { FactionId, FactionStateMap, IslandRatings } from "./island";

export interface BuildingDefinition {
  id: BuildingType;
  name: string;
  icon: string;
  cost: number;
  upkeep: number;
  jobs: number;
  housing: number;
  food: number;
  revenue: number;
  /** Footprint in tiles along x and z at rotation 0 (see docs/game-info.md). */
  tiles: readonly [number, number];
  description: string;
  /** Built along the shore: back half on land, front edge over the sea. */
  coastal?: boolean;
  /** Only one may exist on the island. */
  unique?: boolean;
  /** Pre-placed landmark that cannot be built from the menu. */
  landmark?: boolean;
}

export const buildings: BuildingDefinition[] = [
  { id: "palace", name: "Palace", icon: "♜", cost: 0, upkeep: 0, jobs: 4, housing: 0, food: 0, revenue: 0, tiles: [6, 5], description: "The island's seat of government, with four high-school soldiers on guard." },
  { id: "shack", name: "Shack", icon: "⌂", cost: 0, upkeep: 0, jobs: 0, housing: 2, food: 0, revenue: 0, tiles: [1, 1], description: "Informal shelter for 2 residents." },
  { id: "rubble", name: "Shack Rubble", icon: "░", cost: 0, upkeep: 0, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [1, 1], description: "An abandoned shack that fell apart. Demolish it to clear the lot for free." },
  { id: "house", name: "House", icon: "⌂", cost: 400, upkeep: 10, jobs: 0, housing: 8, food: 0, revenue: 0, tiles: [2, 3], description: "Homes for 8 residents." },
  { id: "apartment", name: "Apartment", icon: "▦", cost: 1200, upkeep: 40, jobs: 0, housing: 24, food: 0, revenue: 0, tiles: [4, 3], description: "Homes for 24 residents." },
  { id: "tenement", name: "Tenement", icon: "▦", cost: 800, upkeep: 20, jobs: 0, housing: 32, food: 0, revenue: 0, tiles: [4, 3], description: "Inexpensive homes for 32 residents." },
  { id: "condominium", name: "Condominium", icon: "⌂", cost: 1600, upkeep: 55, jobs: 0, housing: 16, food: 0, revenue: 0, tiles: [4, 3], description: "Homes for 16 residents." },
  { id: "luxury-house", name: "Luxury House", icon: "⌂", cost: 1000, upkeep: 35, jobs: 0, housing: 4, food: 0, revenue: 0, tiles: [3, 3], description: "Homes for 4 residents." },
  { id: "bunkhouse", name: "Bunkhouse", icon: "⌂", cost: 300, upkeep: 12, jobs: 0, housing: 12, food: 0, revenue: 0, tiles: [3, 2], description: "Homes for 12 residents." },
  { id: "country-house", name: "Country House", icon: "⌂", cost: 250, upkeep: 8, jobs: 0, housing: 4, food: 0, revenue: 0, tiles: [2, 2], description: "Homes for 4 residents." },
  { id: "bungalow", name: "Bungalow", icon: "⌂", cost: 300, upkeep: 12, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [2, 3], description: "Tourist accommodation; tourism is not simulated yet." },
  { id: "ranch", name: "Ranch", icon: "✿", cost: 650, upkeep: 35, jobs: 4, housing: 0, food: 12, revenue: 140, tiles: [3, 3], description: "Feeds 12 people and creates 4 jobs." },
  { id: "farm", name: "Farm", icon: "✿", cost: 1000, upkeep: 30, jobs: 4, housing: 0, food: 16, revenue: 180, tiles: [4, 3], description: "Produces food or cash crops and creates 4 farming jobs." },
  { id: "market", name: "Market", icon: "◈", cost: 450, upkeep: 25, jobs: 4, housing: 0, food: 0, revenue: 150, tiles: [3, 3], description: "Earns income and creates 4 jobs." },
  { id: "clinic", name: "Clinic", icon: "✚", cost: 500, upkeep: 35, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [3, 2], description: "Improves approval and creates 3 jobs." },
  { id: "pub", name: "Pub", icon: "♨", cost: 800, upkeep: 25, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [2, 2], description: "A pub with 2 barmaid jobs, 8 visitor spaces and base service quality 35." },
  { id: "restaurant", name: "Restaurant", icon: "🍽", cost: 2000, upkeep: 40, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [3, 2], description: "A restaurant with 2 cook jobs, 10 visitor spaces and base service quality 40." },
  { id: "teamsters-office", name: "Teamster's Office", icon: "⛟", cost: 2000, upkeep: 40, jobs: 8, housing: 0, food: 0, revenue: 0, tiles: [3, 2], description: "Employs 8 teamsters who haul farm and ranch goods to market." },
  { id: "jewelry-factory", name: "Jewelry Factory", icon: "⚒", cost: 13000, upkeep: 260, jobs: 6, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "Six high-school factory workers refine gold from mines into jewelry, the island's most valuable export." },
  { id: "furniture-factory", name: "Furniture Factory", icon: "⚒", cost: 9000, upkeep: 180, jobs: 6, housing: 0, food: 0, revenue: 0, tiles: [4, 3], description: "Six factory workers turn lumber from the lumber mill into furniture for export." },
  { id: "cigar-factory", name: "Cigar Factory", icon: "⚒", cost: 10000, upkeep: 200, jobs: 8, housing: 0, food: 0, revenue: 0, tiles: [4, 4], description: "Eight factory workers roll tobacco from farms into cigars, a cheap product with strong profits." },
  { id: "rum-distillery", name: "Rum Distillery", icon: "⚒", cost: 22000, upkeep: 300, jobs: 12, housing: 0, food: 0, revenue: 0, tiles: [4, 4], description: "Twelve factory workers distil sugar from farms into rum for export." },
  { id: "lumber-mill", name: "Lumber Mill", icon: "⚒", cost: 5000, upkeep: 120, jobs: 5, housing: 0, food: 0, revenue: 0, tiles: [5, 4], description: "Five high-school workers saw logs from logging camps into lumber; needs a logging camp." },
  { id: "cannery", name: "Cannery", icon: "⚒", cost: 15000, upkeep: 250, jobs: 8, housing: 0, food: 0, revenue: 0, tiles: [6, 4], description: "Eight factory workers can fish, pineapples and coffee into canned goods for export." },
  { id: "logging-camp", name: "Logging Camp", icon: "⛏", cost: 1500, upkeep: 40, jobs: 8, housing: 0, food: 0, revenue: 0, tiles: [2, 2], description: "Eight lumberjacks fell nearby trees for logs; hurts island beauty." },
  { id: "mine", name: "Mine", icon: "⛏", cost: 3000, upkeep: 70, jobs: 8, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "Eight miners extract gold, iron or bauxite for export; gold can be made into jewelry." },
  { id: "fishermans-wharf", name: "Fisherman's Wharf", icon: "⛏", cost: 3000, upkeep: 60, jobs: 4, housing: 0, food: 18, revenue: 0, tiles: [4, 3], description: "Four fishermen bring in fish that feeds 18 people; surplus goes to the cannery. Must be built on the shore.", coastal: true },
  { id: "electric-substation", name: "Electric Substation", icon: "⚡", cost: 2000, upkeep: 20, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [1, 1], description: "Extends a connected power grid by 10 tiles. Chain substations to reach distant buildings. Needs no staff." },
  { id: "construction-office", name: "Construction Office", icon: "⚡", cost: 1000, upkeep: 40, jobs: 8, housing: 0, food: 0, revenue: 0, tiles: [3, 2], description: "Eight laborers build the island's projects; each staffed office cuts building costs 5% (up to 15%)." },
  { id: "bank", name: "Bank", icon: "⚡", cost: 8000, upkeep: 120, jobs: 5, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "Five college bankers earn interest on the treasury and enable the Bribe and Special Building Permit edicts." },
  { id: "electric-power-plant", name: "Electric Power Plant", icon: "⚡", cost: 17000, upkeep: 300, jobs: 6, housing: 0, food: 0, revenue: 0, tiles: [5, 4], description: "Six college engineers generate up to 100 MW within 24 tiles. Output falls with staffing. Connected plants share power. Pollutes." },
  { id: "dock", name: "Dock", icon: "⚡", cost: 2000, upkeep: 60, jobs: 4, housing: 0, food: 0, revenue: 0, tiles: [6, 4], description: "Four dockworkers load exports (+10% raw export income) and land tourists and immigrants. Must be built on the shore.", coastal: true },
  { id: "airport", name: "Airport", icon: "⚡", cost: 16000, upkeep: 250, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [12, 6], description: "Two college engineers run flights that bring many tourists and some immigrants." },
  { id: "guard-station", name: "Guard Station", icon: "★", cost: 1500, upkeep: 45, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [2, 2], description: "Three high-school soldiers guard the island against rebels." },
  { id: "immigration-office", name: "Immigration Office", icon: "★", cost: 2500, upkeep: 50, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [2, 2], description: "Two high-school bureaucrats manage immigration. Only one may be built.", unique: true },
  { id: "newspaper", name: "Newspaper", icon: "★", cost: 7500, upkeep: 90, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [3, 2], description: "Three college journalists sway public opinion and raise liberty." },
  { id: "radio-station", name: "Radio Station", icon: "★", cost: 10000, upkeep: 110, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [3, 2], description: "Two college journalists broadcast across Tropico, raising respect. Needs power." },
  { id: "police-station", name: "Police Station", icon: "★", cost: 2000, upkeep: 70, jobs: 6, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "Six high-school policemen fight crime but reduce liberty. Enables the Arrest edict." },
  { id: "diplomatic-ministry", name: "Diplomatic Ministry", icon: "★", cost: 5000, upkeep: 80, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "Three high-school bureaucrats manage U.S. and Soviet relations and enable foreign edicts. Only one may be built.", unique: true },
  { id: "tv-station", name: "TV Station", icon: "★", cost: 15000, upkeep: 160, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "Three college journalists broadcast island-wide and enable ad campaigns. Needs power." },
  { id: "armory", name: "Armory", icon: "★", cost: 3000, upkeep: 70, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [4, 3], description: "Three college generals train soldiers; each general supports three guard stations." },
  { id: "prison", name: "Prison", icon: "★", cost: 3000, upkeep: 60, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [4, 3], description: "Two high-school policemen guard 8 cells. Needs a police station." },
  { id: "army-base", name: "Army Base", icon: "★", cost: 6000, upkeep: 150, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [5, 4], description: "Houses 15 soldiers and generals, greatly increasing military strength." },
  { id: "colonial-fort", name: "Colonial Fort", icon: "★", cost: 0, upkeep: 0, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [4, 4], description: "A Spanish fort from colonial days that draws visitors.", unique: true, landmark: true },
  { id: "church", name: "Church", icon: "✚", cost: 6000, upkeep: 60, jobs: 4, housing: 0, food: 0, revenue: 0, tiles: [2, 4], description: "Four high-school priests, devout men all, serve the faithful (quality 60)." },
  { id: "high-school", name: "High School", icon: "✚", cost: 8000, upkeep: 100, jobs: 6, housing: 0, food: 0, revenue: 0, tiles: [4, 3], description: "Six high-school teachers educate 12 students to high-school level." },
  { id: "hospital", name: "Hospital", icon: "✚", cost: 12000, upkeep: 200, jobs: 4, housing: 0, food: 0, revenue: 0, tiles: [4, 4], description: "Four college doctors provide high-quality healthcare (quality 90). Needs a clinic and power." },
  { id: "college", name: "College", icon: "✚", cost: 12000, upkeep: 200, jobs: 8, housing: 0, food: 0, revenue: 0, tiles: [4, 4], description: "Eight college professors educate 16 high-school graduates to college level. Needs a high school; electricity is not required." },
  { id: "cathedral", name: "Cathedral", icon: "✚", cost: 20000, upkeep: 200, jobs: 4, housing: 0, food: 0, revenue: 0, tiles: [6, 4], description: "Four high-school bishops, devout men all, serve the faithful with the island's best religious service (quality 95). Needs a church; electricity is not required." },
  { id: "gourmet-restaurant", name: "Gourmet Restaurant", icon: "♫", cost: 3000, upkeep: 80, jobs: 4, housing: 0, food: 0, revenue: 0, tiles: [3, 2], description: "Four cooks serve 12 diners upscale meals (quality 80). Needs a restaurant and power." },
  { id: "cabaret", name: "Cabaret", icon: "♫", cost: 4000, upkeep: 80, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "Three showgirls entertain 9 visitors (quality 60)." },
  { id: "movie-theater", name: "Movie Theater", icon: "♫", cost: 3500, upkeep: 70, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "Three ushers show films to 16 visitors (quality 50). Needs power." },
  { id: "nightclub", name: "Nightclub", icon: "♫", cost: 4000, upkeep: 90, jobs: 4, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "Four barmaids entertain 15 visitors (quality 70). Needs a pub and power." },
  { id: "casino", name: "Casino", icon: "♫", cost: 10000, upkeep: 160, jobs: 4, housing: 0, food: 0, revenue: 0, tiles: [4, 3], description: "Four high-school pit bosses run gambling for 24 visitors (quality 55). Needs power." },
  { id: "conservatory", name: "Conservatory", icon: "♫", cost: 6000, upkeep: 110, jobs: 4, housing: 0, food: 0, revenue: 0, tiles: [4, 3], description: "Four college musicians perform classical music for 12 visitors (quality 85)." },
  { id: "el-prez-home", name: "El Prez' Childhood Home", icon: "♫", cost: 3000, upkeep: 40, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "El Presidente's childhood home, now a museum. It draws tourists and loyalists. Only one may be built.", unique: true },
  { id: "sports-complex", name: "Sports Complex", icon: "♫", cost: 25000, upkeep: 260, jobs: 6, housing: 0, food: 0, revenue: 0, tiles: [4, 6], description: "Six high-school athletes play before 24 spectators (quality 60). Needs power." },
  { id: "archaeological-site", name: "Archaeological Site", icon: "♫", cost: 2000, upkeep: 50, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [4, 4], description: "Two college professors guide 10 tourists around ancient ruins (quality 70)." },
  { id: "duty-free-shop", name: "Duty Free Shop", icon: "☀", cost: 1900, upkeep: 40, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [2, 2], description: "Three shopkeepers sell duty-free goods to 9 tourists (quality 58). Needs a hotel." },
  { id: "souvenir-shop", name: "Souvenir Shop", icon: "☀", cost: 1250, upkeep: 30, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [2, 2], description: "Two high-school shopkeepers sell souvenirs to 10 tourists (quality 35). Needs a hotel." },
  { id: "scenic-outlook", name: "Scenic Outlook", icon: "☀", cost: 1000, upkeep: 20, jobs: 1, housing: 0, food: 0, revenue: 0, tiles: [2, 2], description: "An attendant shows 6 tourists the view (quality 50). Needs a hotel." },
  { id: "beach-villa", name: "Beach Villa", icon: "☀", cost: 4000, upkeep: 60, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [3, 2], description: "Two maids keep a private beachfront villa for 4 high-class tourists (quality 75)." },
  { id: "pool", name: "Pool", icon: "☀", cost: 4000, upkeep: 50, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [3, 2], description: "Two attendants serve 16 swimmers (quality 60). Needs a hotel." },
  { id: "spa", name: "Spa", icon: "☀", cost: 5000, upkeep: 70, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [3, 2], description: "Three attendants pamper 9 tourists (quality 90). Needs a hotel." },
  { id: "tennis-court", name: "Tennis Court", icon: "☀", cost: 2500, upkeep: 40, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [4, 4], description: "Two attendants run courts for 8 tourists (quality 55). Needs a hotel." },
  { id: "beach-site", name: "Beach Site", icon: "☀", cost: 500, upkeep: 15, jobs: 1, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "A lifeguard watches 10 beachgoers (quality 50). Must be built on the beach; needs a hotel.", coastal: true },
  { id: "cheap-motel", name: "Cheap Motel", icon: "☀", cost: 3000, upkeep: 50, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "Two maids keep 10 budget rooms for low-class tourists (quality 30)." },
  { id: "marina", name: "Marina", icon: "☀", cost: 6000, upkeep: 90, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [4, 3], description: "Berths 10 yachts and draws wealthy tourists. Must be built on the shore.", coastal: true },
  { id: "miniature-golf", name: "Miniature Golf", icon: "☀", cost: 2850, upkeep: 45, jobs: 2, housing: 0, food: 0, revenue: 0, tiles: [4, 3], description: "Two attendants run putt-putt for 12 tourists (quality 52). Needs a hotel." },
  { id: "nature-preserve", name: "Nature Preserve", icon: "☀", cost: 2000, upkeep: 30, jobs: 1, housing: 0, food: 0, revenue: 0, tiles: [3, 3], description: "A college professor guides 8 tourists through untouched nature (quality 70). Adds beauty." },
  { id: "hotel", name: "Hotel", icon: "☀", cost: 5000, upkeep: 80, jobs: 3, housing: 0, food: 0, revenue: 0, tiles: [4, 3], description: "Three maids keep 12 rooms for middle-class tourists (quality 50)." },
  { id: "luxury-hotel", name: "Luxury Hotel", icon: "☀", cost: 10000, upkeep: 160, jobs: 6, housing: 0, food: 0, revenue: 0, tiles: [5, 4], description: "Six maids keep 15 high-class rooms (quality 80). Needs power." },
  { id: "small-fountain", name: "Small Fountain", icon: "❀", cost: 200, upkeep: 2, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [1, 1], description: "A small fountain that raises local beauty." },
  { id: "large-fountain", name: "Large Fountain", icon: "❀", cost: 600, upkeep: 5, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [2, 2], description: "A tiered fountain that raises local beauty more widely." },
  { id: "statue", name: "Statue", icon: "❀", cost: 500, upkeep: 2, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [1, 1], description: "A statue of El Presidente that raises beauty and loyalist respect." },
  { id: "flowers", name: "Flowers", icon: "❀", cost: 20, upkeep: 0, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [1, 1], description: "A bed of flowers." },
  { id: "hedgerow", name: "Hedgerow", icon: "❀", cost: 15, upkeep: 0, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [1, 1], description: "A clipped hedge; rows of them join up." },
  { id: "shrubs", name: "Bushes and Shrubs", icon: "❀", cost: 20, upkeep: 0, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [1, 1], description: "Flowering bushes." },
  { id: "shade-tree", name: "Shade Tree", icon: "❀", cost: 35, upkeep: 0, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [1, 1], description: "A spreading flamboyant tree." },
  { id: "palm-tree", name: "Palm Tree", icon: "❀", cost: 40, upkeep: 0, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [1, 1], description: "A tall royal palm." },
  { id: "road", name: "Road", icon: "=", cost: 10, upkeep: 0, jobs: 0, housing: 0, food: 0, revenue: 0, tiles: [1, 1], description: "A 1×1 dirt road tile. Pedestrians and teamsters move 50% faster on roads. Drag to lay road; Shift-drag to remove. Roads are optional. Price and speed are Palmarico estimates." },
];

/** People for each step up in upkeep, the share a small town pays and what each step adds (estimates). */
export const upkeepStep = 150;
export const townUpkeep = 0.6;
export const upkeepGrowth = 0.15;

/** A small town looks after itself cheaply; every 150 people make everything a little dearer to run. */
export function upkeepScale(state: Pick<GameSnapshot, "population" | "employmentMode">): number {
  return state.employmentMode === "individual" ? townUpkeep + upkeepGrowth * Math.floor(state.population / upkeepStep) : 1;
}

/** Monthly upkeep at full staffing, at the given `upkeepScale` for the size of the island. */
export function buildingUpkeep(building: PlacedBuilding, scale = 1): number {
  return Math.round(baseUpkeep(building) * scale);
}

function baseUpkeep(building: PlacedBuilding): number {
  const upkeep = definitionOf(building).upkeep;
  return building.type === "restaurant"
    ? Math.round(upkeep * restaurantTableSettingDetails[building.tableSetting ?? "cloth"].upkeep)
    : Math.round(upkeep * homeUpkeepMultiplier(building)) + (policyOf(building)?.upkeep ?? 0);
}

export function buildingFootprint(building: Pick<PlacedBuilding, "type" | "x" | "z" | "rotation">): GridFootprint {
  const [sizeX, sizeZ] = rotatedTiles(buildings.find((item) => item.id === building.type)!.tiles, building.rotation ?? 0);
  return footprintAt(building.x, building.z, sizeX, sizeZ);
}

/** Clear tiles kept on every side of a building, so walkers can reach doors and buildings never touch. */
export const buildingGap = 1;
/** Roads, fountains, statues and substations have no doors and may stand right against other buildings. */
const gapExempt: ReadonlySet<BuildingType> = new Set(["road", "small-fountain", "large-fountain", "statue", "electric-substation", ...plantTypes]);

/**
 * Why a building cannot go on `footprint` among the placed buildings, or null: it may not
 * overlap another building, and ordinary buildings need a one-tile gap between them.
 * Roads may overlap other roads.
 */
export function placementConflict(type: BuildingType, footprint: GridFootprint, placed: readonly Pick<PlacedBuilding, "type" | "x" | "z" | "rotation">[]): string | null {
  let crowded = false;
  for (const other of placed) {
    if (type === "road" && other.type === "road") continue;
    // Plants make way for any building, though not for each other.
    if (isPlant(other.type) && !isPlant(type) && type !== "road" && type !== "shack") continue;
    const theirs = buildingFootprint(other);
    if (footprintsOverlap(footprint, theirs)) return "There is another building in the way.";
    // Squatters' shacks huddle together; everything else keeps a one-tile gap.
    const huddle = type === "shack" && other.type === "shack";
    if (!huddle && !gapExempt.has(type) && !gapExempt.has(other.type) && footprintsCrowd(footprint, theirs, buildingGap)) crowded = true;
  }
  return crowded ? "Buildings need a one-tile gap between them." : null;
}

export const starterBuildings: readonly BuildingType[] = ["palace", "farm"];
/** Every island also starts with a Dock when its shore has room for one. */
export const starterDock: BuildingType = "dock";
/** Every new island also starts with a Construction Office and a Teamster's Office. */
export const starterOffices: readonly BuildingType[] = ["construction-office", "teamsters-office"];
/** Job slots the starting offices open with, so founders still staff the farms and dock. */
export const starterOfficeSlots = 4;
/** Like the original, bigger founding populations receive more farms: one per 20 founders. */
export const foundersPerStarterFarm = 20;
export const maxStarterFarms = 4;
export function starterFarmCount(population: number): number {
  return Math.max(1, Math.min(maxStarterFarms, Math.ceil(population / foundersPerStarterFarm)));
}

export interface PlacedBuilding {
  type: BuildingType;
  x: number;
  z: number;
  rotation?: Rotation;
  crop?: FarmCrop;
  mineResource?: MineResource;
  /** Colonial Fort: what it has been turned into, for good. */
  development?: DevelopmentId;
  dressCode?: PubDressCode;
  tableSetting?: RestaurantTableSetting;
  workMode?: TeamsterWorkMode;
  immigrationOption?: ImmigrationOption;
  wage?: number;
  workerLimit?: number;
  /** Farms: surveyed suitability 0–1 of the land for each crop. */
  soil?: Partial<Record<FarmCrop, number>>;
  /** Farms: share 0–1 of the fields still under trees. */
  fieldTrees?: number;
  /** Farms: month the newly planted crop starts producing. */
  cropReadyAt?: number;
  /** Farms: month the fields were last sown; the crop is drawn growing from bare soil after it. */
  sownAt?: number;
  /** Mines: remaining reserves in loads for each resource. */
  deposit?: Partial<Record<MineResource, number>>;
  /** Logging camps: trees standing nearby, and the original stand they regrow toward. */
  timber?: number;
  timberCapacity?: number;
  /** How far each young tree growing back there has come (0–1), oldest first. */
  saplings?: readonly number[];
  /** Fisherman's wharves: fishing ground quality 0.5–1.5. */
  fishing?: number;
  /** Ranches: how lush the grazing is (0–1), and the rain that brings it back. */
  pasture?: number;
  rain?: number;
  /** Ranches: animals in the herd. */
  livestock?: number;
  /** Homes only: monthly rent per household (market housing). */
  rent?: number;
  /** Homes only: upkeep level, trading upkeep for quality. */
  maintenance?: MaintenanceMode;
  /** Homes only: one-time modern amenities upgrade. */
  amenities?: true;
  /** A foreign base: an army base staffed by allied soldiers, not islanders. */
  ally?: Superpower;
  /** Logging camps: clear-cut (default) or selective harvest. */
  harvestMode?: HarvestMode;
  /** Paid industry upgrades installed (see building-upgrades.ts). */
  upgrades?: string[];
  /** How the building is run or what it broadcasts (see building-policies.ts); absent means the default. */
  policy?: string;
  /** Labor buildings: Sweat shop (default) or Easy-does-it. */
  workConditions?: WorkCondition;
  /** Banks only: what the bank does with its staff. */
  bankMode?: BankMode;
  /** Paid services only: price per completed visit. */
  price?: number;
  /** Factories only: order missing inputs from abroad through the Dock or Airport. */
  importInputs?: boolean;
  /** Set while construction crews are still raising the building; it provides nothing yet. */
  underConstruction?: true;
  /** Set while construction workers take the building down; it keeps working until they finish. */
  demolishing?: true;
  /** Shacks only: month the last resident left; an abandoned shack collapses into rubble after a year. */
  /** Storm damage: closed until this month, when repairs are done. */
  repairedAt?: number;
  vacantSince?: number;
}

/** One line in the notice history. */
export interface NoticeEntry {
  month: number;
  text: string;
}
/** How many past notices the history keeps. */
export const noticeLogLength = 40;
/** Short prompts about the placement tool are not worth keeping in the history. */
const fleetingNotice = /^(Place a |Placement cancelled|Click to build|Island loaded\.)/;

/** A citizen whose home was demolished while they lived there. */
export interface Eviction {
  citizenId: number;
  month: number;
}

/** Months an empty shack stands before it falls into rubble (the manual says about a year). */
export const shackCollapseMonths = 12;
/** Respect lost by a citizen whose home is bulldozed, fading over `evictionMonths`. */
export const evictionRespect = 15;
export const evictionMonths = 12;

export interface WorldBuilding extends PlacedBuilding {
  readonly id: number;
}

export interface ResidentPlan {
  home: number | null;
  work: number | null;
  service: number | null;
  school?: number | null;
  /** Construction site a Construction Office laborer is dispatched to instead of the office. */
  site?: number | null;
  /** The palace, for a citizen marching in protest instead of going to work or school. */
  march?: number | null;
}

/** Homes for residents; `groups` (resident indices per household) keeps families together where room allows. */
export function planResidents(placed: PlacedBuilding[], population: number, unavailable: ReadonlySet<number> = new Set(), groups?: readonly (readonly number[])[], budgets?: readonly number[], desirability?: readonly number[], owned?: readonly (number | undefined)[]): ResidentPlan[] {
  const defs = placed.map(definitionOf);
  const homes: number[] = [];
  const jobs: number[] = [];
  const addSlots = (slots: number[], index: number, capacity: number) => {
    for (let i = 0; i < capacity && slots.length < population; i++) slots.push(index);
  };
  placed.forEach((building, index) => {
    if (building.underConstruction) return;
    if (building.type !== "shack") addSlots(homes, index, defs[index].housing);
    addSlots(jobs, index, defs[index].jobs);
  });
  placed.forEach((building, index) => {
    if (building.type === "shack") addSlots(homes, index, defs[index].housing);
  });
  const services = placed.flatMap((building, index) =>
    !building.underConstruction && building.type !== "farm" && building.type !== "ranch" && building.type !== "fishermans-wharf"
    && citizenServiceNeeds(building).length ? [index] : []);
  const unrestrictedServices = services.filter((index) => placed[index].type !== "pub" || placed[index].dressCode !== "upscale");
  const fallback = placed.findIndex((building) => building.type === "palace");
  const homeOf: readonly (number | undefined)[] = owned ?? (groups && budgets ? marketHomes(placed, defs, population, groups, budgets, desirability)
    : groups ? householdHomes(placed, defs, population, groups) : homes);
  let worker = 0;
  return Array.from({ length: population }, (_, resident) => {
    const availableServices = resident < Math.floor(population / 2) ? services : unrestrictedServices;
    const home = homeOf[resident] ?? (fallback === -1 ? null : fallback);
    return {
      home,
      work: unavailable.has(resident) ? null : jobs[worker++] ?? null,
      service: availableServices.length ? availableServices[resident % availableServices.length] : null,
    };
  });
}

/** Places each household in the first home with room for all members, splitting only when none fits. */
function householdHomes(placed: PlacedBuilding[], defs: BuildingDefinition[], population: number, groups: readonly (readonly number[])[]) {
  const order = [
    ...placed.flatMap((building, index) => !building.underConstruction && building.type !== "shack" && defs[index].housing ? [index] : []),
    ...placed.flatMap((building, index) => building.type === "shack" ? [index] : []),
  ];
  const free = new Map(order.map((index) => [index, defs[index].housing]));
  const homes: (number | undefined)[] = Array.from({ length: population }, () => undefined);
  for (const group of groups) {
    const whole = order.find((index) => free.get(index)! >= group.length);
    if (whole !== undefined) {
      group.forEach((resident) => { homes[resident] = whole; });
      free.set(whole, free.get(whole)! - group.length);
      continue;
    }
    for (const resident of group) {
      const index = order.find((candidate) => free.get(candidate)! > 0);
      if (index === undefined) break;
      homes[resident] = index;
      free.set(index, free.get(index)! - 1);
    }
  }
  return homes;
}

export interface ActiveEdict {
  id: EdictId;
  expiresAt: number | null;
  citizenId?: number;
}

export interface GameSnapshot {
  money: number;
  slushFund: number;
  population: number;
  month: number;
  year: number;
  paused: boolean;
  speed: GameSpeed;
  selected: BuildingType | null;
  inspectedBuilding: number | null;
  inspectedCitizen: number | null;
  /** Info overlay drawn over the island (UI only). */
  overlay: OverlayId | null;
  /** Recent notices, oldest first, for the notice history (UI only; not saved). */
  noticeLog: NoticeEntry[];
  /** Happiness factor shown as a colored arrow over every citizen (info mode; UI only). */
  citizenRating: CitizenRatingId | null;
  /** Tourist shown in the bottom inspector (UI only). */
  inspectedTourist: number | null;
  targetingEdict: EdictId | null;
  citizenIds: number[];
  citizenProfiles: Record<number, CitizenProfile>;
  employmentMode: "pooled" | "individual";
  workExperienceMode: "assigned" | "attendance";
  /** "growing": newly sown farms harvest only once the crop has grown in; "instant": legacy immediate harvest. */
  cropMode: "growing" | "instant";
  citizenWorkplaces: CitizenWorkplaces;
  educationProgress: EducationProgress;
  employmentDismissals: EmploymentDismissal[];
  recruitmentOrders: RecruitmentOrder[];
  overseasHires: number;
  schoolingMode: "credits" | "attendance";
  citizenSchools: Record<number, number | null>;
  /**
   * The home each citizen lives in (building ID, or null), on market-housing islands. Homes
   * are kept until the household moves: see `settleHomes`.
   */
  citizenHomes: Record<number, number | null>;
  citizenNeeds: Record<number, CitizenNeeds>;
  citizenServiceUsage: Record<number, number>;
  lastCitizenEdict: { id: EdictId; citizenId: number } | null;
  farmCrop: FarmCrop;
  pubDressCode: PubDressCode;
  restaurantTableSetting: RestaurantTableSetting;
  placed: WorldBuilding[];
  housing: number;
  food: number;
  jobs: number;
  approval: number;
  balance: number;
  pubVisitors: number[];
  pubStaffedCapacity: number;
  restaurantVisitors: number[];
  restaurantStaffedCapacity: number;
  /** Fractional boost to farm and ranch income from staffed teamster offices. */
  haulingBonus: number;
  teamsterWorkMode: TeamsterWorkMode;
  immigrationOption: ImmigrationOption;
  educated: { highSchool: number; college: number };
  buildingStaffing: number[];
  buildingPayroll: number[];
  /** Operating fraction after staffing, edict closures and required electricity. */
  buildingOperation: number[];
  buildingSkill: number[];
  /** How much more each building's staff get done for having seniors and elites (see `jobTiers`): 1 with none. */
  buildingSeniority: number[];
  buildingProductivity: number[];
  buildingIncome: number[];
  /** Part of each building's gross income that comes from exports (aggregate estimate). */
  buildingExportIncome: number[];
  exportIncome: number;
  /** "inventory" stocks goods and sells them through dock freighters; "aggregate" credits exports monthly. */
  economyMode: EconomyMode;
  /** Stockpiles by building ID. */
  inventories: Inventories;
  /** Imported goods waiting at a Dock or Airport, by gateway building ID. */
  inbound: Inventories;
  nextFreighterAt: number;
  lastFreighter: { month: number; sold: Partial<Record<Commodity, number>>; revenue: number } | null;
  /** Last month's trade through the Dock and Airport. */
  lastTrade: { month: number; exports: number; imports: number; airCargo: boolean; freighter: boolean } | null;
  /** Last month's goods movement, for inspection. */
  goodsFlow: { harvested: number; processed: number; hauled: number; fullStorage: number[]; routes: HaulRoute[] };
  goods: Record<Good, { produced: number; processed: number }> ;
  powered: boolean[];
  power: PowerSummary;
  ratings: IslandRatings;
  factions: FactionStateMap;
  superpowers: { us: number; ussr: number };
  tourists: number;
  buildingTourists: number[];
  touristGuests: number[][];
  tourismIncome: number;
  military: number;
  police: number;
  jailCapacity: number;
  rebels: number;
  rngSeed: number;
  nextElectionYear: number;
  nextElectionAt: number;
  election: Election | null;
  lastElectionResult: ElectionResult | null;
  electionRefusals: number;
  gameOver: string | null;
  modifiers: IslandModifiers;
  activeEdicts: ActiveEdict[];
  edictCooldowns: Record<string, number>;
  issuedOnce: Partial<Record<EdictId, true>>;
  jailUsed: number;
  jailReleases: number[];
  prisoners: Prisoner[];
  citizenOrders: CitizenOrder[];
  placementRotation: Rotation;
  /** Survey of the land under the building being placed (UI only). */
  placementSurvey: string | null;
  /** Remembered placement rotation for each building type in the build menu. */
  placementRotations: Partial<Record<BuildingType, Rotation>>;
  /** "sites" raises new buildings with laborer crews; "instant" keeps the legacy behavior. */
  constructionMode: ConstructionMode;
  constructionSites: ConstructionSite[];
  /** "market" charges rent and lets households choose affordable homes; "capacity" fills homes in order. */
  housingMode: HousingMode;
  /** Rent collected last month. */
  lastRent: number;
  /** Individual tourists on the island, fractional arrivals carried over, and reputation 0–100. */
  visitors: Tourist[];
  tourismCredit: number;
  tourismReputation: number;
  /** Last month's tourist movements and receipts by building ID (not saved). */
  tourismFlow: TourismFlow;
  gunboats: Gunboats;
  demand: Demand | null;
  /** Demands refused or failed, which have cut each ally's rent. */
  rentCuts: Record<Superpower, number>;
  /** Towns and districts the player has named. */
  places: Place[];
  tourismReceipts: Record<number, number>;
  /** Running foreign aid programs and buildings a trade delegation has granted for free. */
  aidPrograms: AidProgram[];
  buildingGrants: BuildingType[];
  /** Meals stored at farms, ranches, wharves and markets, by building ID. */
  foodStocks: FoodStocks;
  /** Food taken to the markets this month, for the carts. */
  foodDeliveries: FoodDelivery[];
  /** Meals eaten so far this month, and last month's food report. */
  mealsEaten: number;
  foodReport: FoodReport;
  /** El Presidente's dossier, chosen at setup. */
  leader: Leader | null;
  /** Goal, special circumstances and difficulty, chosen at setup. */
  rules: GameRules;
  /** Prices and discounts won by trade delegations. */
  tradeDeals: TradeDeal[];
  /** Bearing the wind blows toward, in radians; null on islands without weather. */
  wind: number | null;
  /** Weather passing over or on its way, and the seed it is drawn from (null: always fair). */
  weather: Weather | null;
  weatherSeed: number | null;
  /** Recent street crimes, newest last. */
  crimeLog: CrimeIncident[];
  /** Citizens recently evicted when their home was demolished. */
  evictions: Eviction[];
  /** Relatives and bystanders angry about a security order (see `arrests.ts`). */
  outrages: Outrage[];
  /**
   * Buildings (ids) that walkers found no path to since the map last changed. Reported by
   * the scene and never saved; construction crews skip such sites instead of finishing
   * them from afar.
   */
  unreachableBuildings: number[];
  /**
   * Citizen IDs of laborers the scene sees working on a construction site right now, or null
   * when no scene is tracking them (then crews count as present). Never saved.
   */
  laborersOnSite: number[] | null;
  /**
   * How citizens feel about El Presidente: the average respect of adults (0–100), taken
   * each month, so unmet needs show in the headline figure. Null before the first count
   * (the HUD then shows `approval`). Never saved; recounted on load.
   */
  averageRespect: number | null;
  /** Approval lost this month for health care, religion and entertainment the island does not provide. */
  neglect: Record<"health" | "religion" | "entertainment", number>;
  /** Citizens marching on the palace this month during unrest (see `chooseMarchers`). Never saved; rechosen on load. */
  marchers: number[];
  /** Homes (building ID) an officer's beat has passed, and the month it last did. Never saved. */
  patrolled: Record<number, number>;
  /** Former citizens hiding in the jungle with the rebels (islands with personal politics). */
  rebelBand: Rebel[];
  /** Protest and coup pressure, and any general strike under way. */
  unrest: Unrest;
  /** Fighting under way on the island, and the month rebels may strike again. */
  battle: Battle | null;
  nextRaidAt: number;
  /** Monthly support and faction respect (24 months), every election held, and recent policy decisions. */
  politicalHistory: PoliticalMonth[];
  /** Monthly island statistics for history charts (60 months). */
  islandHistory: IslandMonth[];
  electionHistory: ElectionResult[];
  policyLog: PolicyEntry[];
  /** Faction standings from island policy alone, before blending in members' own views. */
  baseFactions: FactionStateMap;
  /** Fractional immigrants carried between months on islands with migration decisions. */
  immigrationCredit: number;
  /** Last month's migration: attractiveness, arrivals and departures. */
  lastMigration: { month: number; attractiveness: Attractiveness; capacity: number; arrivals: number; departures: number; emigrants?: number[] } | null;
  /** Parts of the estimated monthly operating balance; they sum to `balance`. */
  balanceBreakdown: BalanceBreakdown;
  /** The current month's treasury ledger and the last twelve closed months. */
  ledger: LedgerMonth;
  ledgerHistory: ClosedLedgerMonth[];
  /** Citizens pay per completed visit to entertainment and restaurants, replacing estimated receipts. */
  paidServices: boolean;
  /** Visit payments received this month, by building ID. */
  serviceReceipts: Record<number, number>;
  /** Visit payments received last month. */
  lastServiceRevenue: number;
  /** Estimated monthly visitor receipts included in `balance` (pubs, restaurants, entertainment). */
  buildingServiceEstimate: number[];
  serviceIncomeEstimate: number;
  /** "families" adds spouses, children, aging and deaths; "adults" keeps the legacy all-adult population. */
  lifeMode: LifeMode;
  notice: string;
}

const goodNames: Good[] = ["sugar", "tobacco", "pineapple", "coffee", "papaya", "bananas", "corn", "logs", "lumber", "gold", "iron", "bauxite", "fish", "beef", "goat"];
/** Export price of a load of meat. */
export const ranchPrices = { beef: 140, goat: 105 } as const;
const rawPrices: Partial<Record<Good, number>> = { logs: 160, ...mineResourcePrices, fish: 110 };
const factoryTypes: BuildingType[] = ["rum-distillery", "cigar-factory", "cannery", "lumber-mill", "furniture-factory", "jewelry-factory"];
const entertainmentTypes: BuildingType[] = ["gourmet-restaurant", "cabaret", "movie-theater", "nightclub", "casino", "conservatory", "sports-complex"];
const touristAttractions: BuildingType[] = ["beach-site", "pool", "spa", "tennis-court", "miniature-golf", "marina", "scenic-outlook", "nature-preserve", "archaeological-site", "colonial-fort", "el-prez-home", "souvenir-shop", "duty-free-shop", "casino", "nightclub", "cabaret"];
const legacyBuildings = new Set<BuildingType>(["palace", "shack", "house", "farm", "market", "clinic", "apartment", "condominium", "luxury-house", "bunkhouse", "country-house", "bungalow", "ranch", "tenement", "pub", "restaurant", "teamsters-office"]);

function clamp(value: number, min = 0, max = 100) {
  return Math.max(min, Math.min(max, value));
}

/** The meat a ranch's herd gives. */
export function ranchGood(building: Pick<PlacedBuilding, "type" | "policy">): keyof typeof ranchPrices {
  return hasPolicy(building, "goats") ? "goat" : "beef";
}

export function buildingProducedGood(building: PlacedBuilding): Good | undefined {
  if (building.type === "ranch") return ranchGood(building);
  return building.type === "mine" ? building.mineResource ?? "gold" : buildingEffects[building.type].produces;
}

function createImmigrantProfile(citizenId: number, month: number, state: Pick<GameSnapshot, "employmentMode" | "placed" | "modifiers" | "buildingOperation">, education: CitizenEducation = "none"): CitizenProfile {
  if (education === "none" && immigrationPolicy(state, "skilled")) education = skilledEducation(state, lifeRoll(month, citizenId, 812));
  const profile = createCitizenProfile(citizenId, month, "Overseas", education);
  const dock = state.employmentMode === "individual"
    ? state.placed.find((building) => building.type === "dock" && isBuilt(building) && !state.modifiers.closedBuildingTypes.includes("dock"))
    : undefined;
  return dock ? { ...profile, arrivalDockId: dock.id } : profile;
}

export function buildingHasProduction(building: PlacedBuilding): boolean {
  return building.type === "farm" || building.type === "ranch"
    || buildingProducedGood(building) !== undefined || factoryTypes.includes(building.type);
}

export function planCitizenAssignments(state: GameSnapshot): ResidentPlan[] {
  const detained = new Set(state.prisoners.map((prisoner) => prisoner.citizenId));
  const unavailable = new Set(state.citizenIds.flatMap((id, index) => detained.has(id) ? [index] : []));
  const market = housingMarket(state);
  const plans = planResidents(state.placed, state.population, unavailable, market?.groups ?? residentGroups(state), market?.budgets, market?.desirability, ownedHomes(state));
  if (state.employmentMode === "pooled") return plans;
  const indices = new Map(state.placed.map((building, index) => [building.id, index]));
  const crews = state.constructionSites.length ? constructionCrews(state).assignments : null;
  const marching = new Set(state.marchers ?? []);
  const palace = marching.size ? state.placed.findIndex((building) => building.type === "palace") : -1;
  return plans.map((plan, index) => {
    const workplace = state.citizenWorkplaces[state.citizenIds[index]];
    const work = workplace === null ? null : indices.get(workplace);
    if (work === undefined) throw new Error("Cannot plan a citizen with an invalid workplace.");
    const schoolId = state.citizenSchools[state.citizenIds[index]];
    const school = schoolId === null ? null : indices.get(schoolId);
    if (school === undefined) throw new Error("Cannot plan a student with an invalid school.");
    const siteId = crews?.get(state.citizenIds[index]);
    const site = siteId === undefined ? null : indices.get(siteId) ?? null;
    const assigned = state.schoolingMode === "attendance" ? { ...plan, work, school } : { ...plan, work };
    // Marchers head for the palace in place of work, school or a construction site.
    if (palace >= 0 && marching.has(state.citizenIds[index])) return { ...assigned, march: palace };
    return site === null ? assigned : { ...assigned, site };
  });
}

export function planCitizen(state: GameSnapshot, citizenId: number): ResidentPlan {
  const resident = state.citizenIds.indexOf(citizenId);
  if (resident < 0) throw new Error("Cannot plan a citizen who has left the island.");
  const plan = planCitizenAssignments(state)[resident];
  return { ...plan, service: plan.home === null ? null : chooseCitizenService(state, citizenId, state.placed[plan.home]) };
}

export function planCitizens(state: GameSnapshot): ResidentPlan[] {
  return planCitizenAssignments(state).map((plan, resident) => ({
    ...plan,
    service: plan.home === null ? null
      : chooseCitizenService(state, state.citizenIds[resident], state.placed[plan.home]),
  }));
}

/** Incomplete construction sites take part in nothing; their per-building results are zero. */
/** Share 0–1 of a full larder across residents (average personal food level), on growing-crop islands only. */
function foodOnHand(state: Pick<GameSnapshot, "cropMode" | "citizenIds" | "citizenNeeds">): number | undefined {
  if (state.cropMode !== "growing" || !state.citizenIds.length) return undefined;
  return state.citizenIds.reduce((sum, id) => sum + (state.citizenNeeds[id]?.levels.food ?? 0), 0) / state.citizenIds.length / 100;
}

function calculate(placed: PlacedBuilding[], population: number, educated = { highSchool: 0, college: 0 }, modifiers: IslandModifiers = defaultIslandModifiers, money = 0, superpowers = { us: 50, ussr: 50 }, powerMonth = 1950 * 12, workforce = population, assignedStaffing?: number[], buildingSkill = placed.map(() => 0), foodOnHand?: number, bonuses = placed.map(() => noTierBonus)) {
  if (!placed.some((building) => building.underConstruction)) {
    return calculateBuilt(placed, population, educated, modifiers, money, superpowers, powerMonth, workforce, assignedStaffing, buildingSkill, foodOnHand, bonuses);
  }
  const built = placed.flatMap((building, index) => building.underConstruction ? [] : [index]);
  const result = calculateBuilt(built.map((index) => placed[index]), population, educated, modifiers, money, superpowers, powerMonth, workforce,
    assignedStaffing && built.map((index) => assignedStaffing[index]), built.map((index) => buildingSkill[index] ?? 0), foodOnHand, built.map((index) => bonuses[index] ?? noTierBonus));
  const expand = <T>(values: T[], empty: T): T[] => {
    const full = placed.map(() => empty);
    built.forEach((index, position) => { full[index] = values[position]; });
    return full;
  };
  return {
    ...result,
    pubVisitors: expand(result.pubVisitors, 0), restaurantVisitors: expand(result.restaurantVisitors, 0),
    buildingStaffing: expand(result.buildingStaffing, 0), buildingPayroll: expand(result.buildingPayroll, 0),
    buildingOperation: expand(result.buildingOperation, 0), buildingSkill: expand(result.buildingSkill, 0), buildingSeniority: expand(result.buildingSeniority, 1),
    buildingProductivity: expand(result.buildingProductivity, 0), buildingIncome: expand(result.buildingIncome, 0),
    buildingExportIncome: expand(result.buildingExportIncome, 0),
    buildingServiceEstimate: expand(result.buildingServiceEstimate, 0),
    powered: expand(result.powered, false), buildingTourists: expand(result.buildingTourists, 0),
    power: { ...result.power, coverage: expand(result.power.coverage, false), buildingGrid: expand<number | null>(result.power.buildingGrid, null) },
  };
}

function calculateBuilt(placed: PlacedBuilding[], population: number, educated = { highSchool: 0, college: 0 }, modifiers: IslandModifiers = defaultIslandModifiers, money = 0, superpowers = { us: 50, ussr: 50 }, powerMonth = 1950 * 12, workforce = population, assignedStaffing?: number[], buildingSkill = placed.map(() => 0), foodOnHand?: number, bonuses = placed.map(() => noTierBonus)) {
  const defs = placed.map(definitionOf);
  const housing = defs.reduce((sum, item) => sum + item.housing, 0);
  const production = placed.map((building, index) => building.type === "farm" ? farmCropProduction[building.crop ?? "corn"] : defs[index]);
  const jobs = defs.reduce((sum, item, index) => sum + (modifiers.closedBuildingTypes.includes(placed[index].type) ? 0
    : assignedStaffing ? placed[index].workerLimit ?? item.jobs : item.jobs), 0);
  const staffing = jobs === 0 ? 0 : Math.min(1, workforce / jobs);
  // Allied bases are always fully manned by foreign troops.
  const buildingStaffing = assignedStaffing?.map((staff, index) => placed[index].repairedAt === undefined ? staff : 0) ?? placed.map((building, index) => building.ally ? 1 : building.repairedAt !== undefined ? 0 : modifiers.closedBuildingTypes.includes(building.type) ? 0 : defs[index].jobs === 0 ? 1 : staffing);
  const availableShare = population === 0 ? 0 : workforce / population;
  let collegeWorkers = educated.college * availableShare;
  let highSchoolWorkers = educated.highSchool * availableShare;
  placed.forEach((building, index) => {
    if (assignedStaffing || building.ally || building.repairedAt !== undefined || modifiers.closedBuildingTypes.includes(building.type) || effectOf(building).education !== "college" || defs[index].jobs === 0) return;
    const fraction = Math.min(staffing, collegeWorkers / defs[index].jobs);
    buildingStaffing[index] = fraction;
    collegeWorkers = Math.max(0, collegeWorkers - fraction * defs[index].jobs);
  });
  placed.forEach((building, index) => {
    if (assignedStaffing || building.ally || building.repairedAt !== undefined || modifiers.closedBuildingTypes.includes(building.type) || effectOf(building).education !== "high-school" || defs[index].jobs === 0) return;
    const available = highSchoolWorkers + collegeWorkers;
    const fraction = Math.min(staffing, available / defs[index].jobs);
    buildingStaffing[index] = fraction;
    let assigned = fraction * defs[index].jobs;
    const fromHighSchool = Math.min(highSchoolWorkers, assigned);
    highSchoolWorkers -= fromHighSchool;
    assigned -= fromHighSchool;
    collegeWorkers = Math.max(0, collegeWorkers - assigned);
  });

  const { powered, power } = calculatePower(placed, buildingStaffing, powerMonth);
  const buildingOperation = buildingStaffing.map((staff, index) =>
    effectOf(placed[index]).powerDemand && !powered[index] ? 0 : staff);
  const staffAt = (index: number) => assignedStaffing && !placed[index].ally ? Math.round(defs[index].jobs * buildingStaffing[index]) : 0;
  const buildingSeniority = placed.map((_, index) => staffAt(index) ? 1 + bonuses[index].output / staffAt(index) : 1);
  const buildingProductivity = buildingOperation.map((operation, index) => buildingHasProduction(placed[index])
    ? operation * buildingSeniority[index] * (1 + buildingSkill[index] / 100) * siteYield(placed[index], powerMonth) * (modifiers.outputMultipliers?.[placed[index].type] ?? 1) * workConditionOutput(placed[index]) * upgradeOutput(placed[index], powered[index]) : operation);

  const goods = Object.fromEntries(goodNames.map((good) => [good, { produced: 0, processed: 0 }])) as Record<Good, { produced: number; processed: number }>;
  placed.forEach((building, index) => {
    const amount = buildingProductivity[index];
    if (building.type === "farm") goods[building.crop ?? "corn"].produced += amount;
    const produced = buildingProducedGood(building);
    if (produced && (!assignedStaffing || !factoryTypes.includes(building.type))) goods[produced].produced += amount;
  });
  const stock: Record<Good, number> = Object.fromEntries(goodNames.map((good) => [good, goods[good].produced])) as Record<Good, number>;
  const factoryIncome = placed.map(() => 0);
  placed.map((_, index) => index).sort((a, b) => Number(placed[b].type === "lumber-mill") - Number(placed[a].type === "lumber-mill")).forEach((index) => {
    const building = placed[index];
    const effect = effectOf(building);
    if (!factoryTypes.includes(building.type) || !effect.consumes || !effect.valueAdded) return;
    let loads = buildingProductivity[index] * 2;
    let processed = 0;
    let extra = 0;
    const perLoad = upgradeInput(building, powered[index]);
    for (const input of effect.consumes) {
      const quantity = Math.min(stock[input] / perLoad, loads);
      stock[input] -= quantity * perLoad;
      // Upgraded and favored products are worth more than the plain one.
      const product = productFor(building, input, powered[index])!;
      const plain = productFor({ type: building.type }, input, false)!;
      extra += quantity * (commodityPrice(product) * (modifiers.goodPrices?.[product] ?? 1) - commodityPrice(plain));
      loads -= quantity;
      goods[input].processed += quantity;
      processed += quantity;
      if (loads <= 0) break;
    }
    if (building.type === "lumber-mill") {
      goods.lumber.produced += processed;
      stock.lumber += processed;
    }
    factoryIncome[index] = (processed * effect.valueAdded + extra) * (powered[index] ? 1.25 : 1) * modifiers.exportPriceMultiplier;
  });
  const dockBonus = Math.min(1, placed.reduce((sum, building, i) => sum + (building.type === "dock" ? buildingStaffing[i] * 0.1 : 0), 0));
  const teamsterOffices = placed.filter((building) => building.type === "teamsters-office");
  const haulingBonus = assignedStaffing ? Math.min(maxHaulingBonus, placed.reduce((sum, building, index) => sum
    + (building.type === "teamsters-office" ? buildingOperation[index] * teamsterWorkModeDetails[building.workMode ?? "normal"].hauling : 0), 0))
    : staffing * Math.min(maxHaulingBonus, teamsterOffices.reduce((sum, building) => sum + teamsterWorkModeDetails[building.workMode ?? "normal"].hauling, 0));
  const teamsterMorale = assignedStaffing ? placed.reduce((sum, building, index) => sum
    + (building.type === "teamsters-office" && buildingOperation[index] > 0 ? teamsterWorkModeDetails[building.workMode ?? "normal"].approval : 0), 0) : staffing > 0
    ? teamsterOffices.reduce((sum, building) => sum + teamsterWorkModeDetails[building.workMode ?? "normal"].approval, 0)
    : 0;
  const staffedFood = Math.floor(production.reduce((sum, item, i) => sum + item.food * buildingProductivity[i], 0));
  const clinic = assignedStaffing ? placed.some((building, index) => building.type === "clinic" && buildingOperation[index] > 0)
    : defs.some((item) => item.id === "clinic") && staffing > 0;
  const housingScore = population ? Math.min(1, housing / population) : 1;
  // With growing crops, food people still have on hand counts too, so a field that has not been harvested yet is not a famine.
  const foodScore = Math.max(foodOnHand ?? 0, population ? Math.min(1, staffedFood / (population * modifiers.foodConsumptionMultiplier)) * (modifiers.foodQuality > 0 ? modifiers.foodQuality / 100 : 1) : 1);

  const pubStaffedCapacity = Math.floor(pubCapacity * staffing);
  const pubCapacityAt = (index: number) => assignedStaffing ? Math.floor(pubCapacity * buildingOperation[index]) : pubStaffedCapacity;
  const pubVisitors = placed.map(() => 0);
  let upscaleResidents = Math.floor(population / 2);
  let otherResidents = population - upscaleResidents;
  placed.forEach((building, index) => {
    if (building.type !== "pub" || building.dressCode !== "upscale") return;
    const visitors = Math.min(pubCapacityAt(index), upscaleResidents);
    pubVisitors[index] = visitors;
    upscaleResidents -= visitors;
  });
  placed.forEach((building, index) => {
    if (building.type !== "pub" || building.dressCode === "upscale") return;
    const otherVisitors = Math.min(pubCapacityAt(index), otherResidents);
    const upscaleVisitors = Math.min(pubCapacityAt(index) - otherVisitors, upscaleResidents);
    pubVisitors[index] = otherVisitors + upscaleVisitors;
    otherResidents -= otherVisitors;
    upscaleResidents -= upscaleVisitors;
  });
  const restaurantStaffedCapacity = Math.floor(restaurantCapacity * staffing);
  const restaurantVisitors = placed.map(() => 0);
  let diners = population;
  placed.map((_, index) => index)
    .filter((index) => placed[index].type === "restaurant")
    .sort((a, b) => restaurantQuality(placed[b].tableSetting) - restaurantQuality(placed[a].tableSetting) || a - b)
    .forEach((index) => {
      restaurantVisitors[index] = Math.min(assignedStaffing ? Math.floor(restaurantCapacity * buildingOperation[index]) : restaurantStaffedCapacity, diners);
      diners -= restaurantVisitors[index];
    });

  const island = calculateIsland({ placed, population, jobs, buildingStaffing: buildingOperation, powered, educated, modifiers, money, superpowers, food: staffedFood });
  const hasReligiousBuilding = placed.some((building) => building.type === "church" || building.type === "cathedral");
  const hasSchool = placed.some((building) => building.type === "high-school" || building.type === "college");
  const newEntertainmentCount = placed.reduce((sum, building, index) => sum + (entertainmentTypes.includes(building.type) ? buildingOperation[index] : 0), 0);
  const mediaBonus = Math.min(4, island.media / 20 * 2);
  const neglect = serviceNeglect(placed, buildingOperation.map((operation, index) => operation * buildingSeniority[index]), population);
  const approvalModifiers = (hasReligiousBuilding ? island.ratings.religion / 100 * 8 : 0)
    + Math.min(6, newEntertainmentCount * 1.5)
    + (placed.some((building, i) => building.type === "hospital" && buildingOperation[i] > 0) ? 5 : 0)
    + (hasSchool ? island.ratings.education / 100 * 4 : 0)
    + mediaBonus
    + Math.min(4, island.beauty / 5)
    - Math.max(0, island.ratings.crime - 40) * 0.5
    - Math.max(0, 50 - island.ratings.liberty) * 0.2
    - Math.max(0, 40 - island.ratings.environment) * 0.25
    // Neglect: no clinic, church or entertainment for the people costs approval too.
    - Object.values(neglect).reduce((sum, points) => sum + points, 0)
    + modifiers.approvalModifier;
  const baseApproval = 20 + 30 * housingScore + 35 * foodScore + (clinic ? 15 : 0) + teamsterMorale;
  island.factions.loyalists.respect = clamp(island.factions.loyalists.respect + baseApproval / 10);
  const approval = Math.round(clamp(baseApproval + approvalModifiers));

  const pubRevenue = pubVisitors.reduce((sum, visitors) => sum + visitors * pubCharge, 0);
  const restaurantRevenue = restaurantVisitors.reduce((sum, visitors) => sum + visitors * restaurantCharge, 0);
  // Income from goods sold abroad; inventory economies earn it only when freighters buy stock.
  const buildingExportIncome = placed.map(() => 0);
  const buildingIncome = placed.map((building, index) => {
    let gross = (building.type === "ranch" ? ranchPrices[ranchGood(building)] : production[index].revenue) * buildingProductivity[index] * (building.type === "farm" ? modifiers.exportPriceMultiplier : 1);
    if (building.type === "farm" || building.type === "logging-camp" || building.type === "mine") gross *= 1 + dockBonus;
    if (building.type === "farm" || building.type === "ranch") gross *= 1 + haulingBonus;
    if (building.type === "pub") gross += pubVisitors[index] * pubCharge;
    if (building.type === "restaurant") gross += restaurantVisitors[index] * restaurantCharge;
    gross += factoryIncome[index];
    if (defs[index].jobs > 0) gross *= modifiers.productivityMultiplier;
    if (building.type === "farm" || building.type === "ranch" || factoryTypes.includes(building.type)) buildingExportIncome[index] = gross;
    if (building.type === "logging-camp" || building.type === "mine" || building.type === "fishermans-wharf") {
      const produced = buildingProducedGood(building);
      if (!produced) throw new Error(`Missing produced good for ${building.type}.`);
      const exported = buildingProductivity[index] * (rawPrices[produced] ?? 0) * (building.type === "logging-camp" || building.type === "mine" ? 1 + dockBonus : 1) * modifiers.exportPriceMultiplier;
      gross += exported;
      buildingExportIncome[index] = exported;
    }
    if (building.type === "fishermans-wharf") gross += buildingProductivity[index] * 18 * 8;
    if (building.type === "market") gross += production[index].revenue * (assignedStaffing ? buildingOperation[index] : staffing);
    if (entertainmentTypes.includes(building.type)) gross += Math.min(population, (effectOf(building).capacity ?? 0) * buildingOperation[index]) * 8;
    return gross;
  });
  const touristsHaveGateway = placed.some((building, i) => (building.type === "dock" || building.type === "airport") && buildingStaffing[i] > 0);
  const totalBeds = placed.reduce((sum, building, i) => sum + (effectOf(building).beds ?? 0) * buildingOperation[i], 0);
  const gateway = placed.reduce((sum, building, i) => sum + (building.type === "airport" ? 30 * buildingStaffing[i] : building.type === "dock" ? 8 * buildingStaffing[i] : 0), 0);
  const tourists = touristsHaveGateway ? Math.min(Math.floor(totalBeds), Math.round(gateway * island.ratings.tourism / 100)) : 0;
  let remainingTourists = tourists;
  let tourismIncome = 0;
  const buildingTourists = placed.map(() => 0);
  placed.forEach((building, index) => {
    const beds = effectOf(building).beds ?? 0;
    if (!beds || remainingTourists <= 0) return;
    const accommodated = Math.min(remainingTourists, Math.ceil(beds * buildingOperation[index]));
    buildingTourists[index] = accommodated;
    tourismIncome += accommodated * (effectOf(building).bedRate ?? 0) * (powered[index] && (building.type === "hotel" || building.type === "luxury-hotel") ? 1.1 : 1);
    remainingTourists -= accommodated;
  });
  const availableSpend = tourists * Math.min(20, touristAttractions.reduce((sum, type) => sum + (placed.some((item, index) => item.type === type && buildingOperation[index] > 0) ? 2 : 0), 0));
  tourismIncome = (tourismIncome + availableSpend) * modifiers.tourismIncomeMultiplier;
  buildingTourists.forEach((visitors, index) => {
    if (visitors) buildingIncome[index] += visitors * (effectOf(placed[index]).bedRate ?? 0) * (powered[index] && (placed[index].type === "hotel" || placed[index].type === "luxury-hotel") ? 1.1 : 1) * modifiers.tourismIncomeMultiplier;
  });
  // Banks earn by mode: shared treasury interest, or tourists' offshore deposits.
  const interestBanks = placed.reduce((sum, building, i) => sum + (building.type === "bank" && (building.bankMode ?? "interest") === "interest" ? buildingStaffing[i] : 0), 0);
  const interestTotal = interestBanks > 0 ? Math.round(Math.min(300, Math.max(0, money) * 0.01 * interestBanks)) : 0;
  const bankShares = placed.map((building, index) => building.type !== "bank" ? 0
    : (building.bankMode ?? "interest") === "interest" ? (interestBanks > 0 ? interestTotal * buildingStaffing[index] / interestBanks : 0)
    : building.bankMode === "offshore" ? Math.round(tourists * 3 * buildingStaffing[index]) : 0);
  const bankInterest = bankShares.reduce((sum, amount) => sum + amount, 0);
  buildingIncome.forEach((_, index) => { buildingIncome[index] += bankShares[index]; });
  const buildingServiceEstimate = placed.map((building, index) => (building.type === "pub" ? pubVisitors[index] * pubCharge : 0)
    + (building.type === "restaurant" ? restaurantVisitors[index] * restaurantCharge : 0)
    + (entertainmentTypes.includes(building.type) ? Math.min(population, (effectOf(building).capacity ?? 0) * buildingOperation[index]) * 8 : 0));
  const roomIncome = buildingTourists.map((visitors, index) => visitors * (effectOf(placed[index]).bedRate ?? 0)
    * (powered[index] && (placed[index].type === "hotel" || placed[index].type === "luxury-hotel") ? 1.1 : 1) * modifiers.tourismIncomeMultiplier);
  const securityStaff = island.military + placed.reduce((sum, building, index) => sum + (building.type === "police-station" ? defs[index].jobs * buildingStaffing[index] : 0), 0);
  const soldiers = placed.reduce((sum, building, index) => sum + (building.type === "palace" || building.type === "guard-station" || building.type === "army-base" && !building.ally || building.type === "armory" ? defs[index].jobs * buildingStaffing[index] : 0), 0);
  const monthlyEdictCosts = population * modifiers.monthlyCostPerResident + securityStaff * modifiers.monthlyCostPerSecurityStaff + soldiers * (modifiers.monthlyCostPerSoldier ?? 0);
  const buildingPayroll = placed.map((building, index) => staffAt(index) * buildingWage(building)
    + (staffAt(index) ? bonuses[index].pay : 0));
  const scale = upkeepScale({ population, employmentMode: assignedStaffing ? "individual" : "pooled" });
  const upkeepOf = (index: number) => {
    const building = placed[index];
    if (building.ally) return 0;
    const operation = modifiers.closedBuildingTypes.includes(building.type) ? 0 : legacyBuildings.has(building.type) || defs[index].jobs === 0 ? 1 : buildingStaffing[index];
    return buildingUpkeep(building, scale) * operation * (factoryTypes.includes(building.type) ? modifiers.factoryUpkeepMultiplier : 1);
  };
  const balance = Math.round(100 + pubRevenue + restaurantRevenue + tourismIncome + bankInterest + modifiers.monthlyIncome - monthlyEdictCosts - buildingPayroll.reduce((sum, amount) => sum + amount, 0)
    + placed.reduce((sum, building, index) => {
      const upkeep = upkeepOf(index);
      return sum + buildingIncome[index]
        - (building.type === "pub" ? pubVisitors[index] * pubCharge : 0)
        - (building.type === "restaurant" ? restaurantVisitors[index] * restaurantCharge : 0)
        - roomIncome[index]
        - bankShares[index]
        - upkeep;
    }, 0));
  // Whole dollars: inventory islands take these estimates back out of the balance.
  const exportTotal = Math.round(buildingExportIncome.reduce((sum, amount) => sum + amount, 0));
  const serviceTotal = Math.round(buildingServiceEstimate.reduce((sum, amount) => sum + amount, 0));
  const breakdown = {
    grant: 100, tourism: tourismIncome, interest: bankInterest, aid: modifiers.monthlyIncome, security: -monthlyEdictCosts,
    payroll: -buildingPayroll.reduce((sum, amount) => sum + amount, 0),
    upkeep: -placed.reduce((sum, _, index) => sum + upkeepOf(index), 0), exports: exportTotal, services: serviceTotal, buildings: 0,
  };
  // Markets, ranches, local fish sales and other building income, plus rounding, so the parts sum to the balance.
  breakdown.buildings = balance - Object.values(breakdown).reduce((sum, amount) => sum + amount, 0);
  return {
    balanceBreakdown: breakdown,
    housing, food: staffedFood, jobs, approval, neglect, balance, pubVisitors, pubStaffedCapacity,
    restaurantVisitors, restaurantStaffedCapacity, haulingBonus, buildingStaffing, buildingPayroll, buildingOperation, buildingSkill, buildingSeniority, buildingProductivity, buildingIncome,
    buildingExportIncome, exportIncome: exportTotal,
    buildingServiceEstimate, serviceIncomeEstimate: serviceTotal,
    goods, powered, power, ratings: island.ratings, factions: island.factions, military: island.military,
    police: placed.reduce((sum, building, i) => sum + (building.type === "police-station" ? buildingStaffing[i] * 6 * trainingFactor(building) : 0), 0),
    jailCapacity: island.jailCapacity, tourists, buildingTourists, tourismIncome, educated, modifiers,
  };
}

export function missingRequirement(type: BuildingType, state: Pick<GameSnapshot, "placed"> & Partial<Pick<GameSnapshot, "modifiers">>): string | null {
  if (type === "college" && state.modifiers?.noColleges) return "El Presidente sees no use for colleges";
  const has = (types: BuildingType[]) => state.placed.some((building) => isBuilt(building) && types.includes(building.type));
  const effect = buildingEffects[type];
  for (const required of effect.requires ?? []) {
    if (!has([required])) {
      const name = buildings.find((item) => item.id === required)!.name;
      return `Requires a ${name}`;
    }
  }
  for (const alternatives of effect.requiresAny ?? []) {
    if (has(alternatives)) continue;
    if (alternatives.some((building) => ["hotel", "luxury-hotel", "cheap-motel", "beach-villa", "bungalow"].includes(building))) {
      return "Requires a hotel, motel, villa, or bungalow";
    }
    return `Requires one of: ${alternatives.map((item) => buildings.find((definition) => definition.id === item)!.name).join(", ")}`;
  }
  return null;
}

export function buildingCost(type: BuildingType, state: Pick<GameSnapshot, "placed"> & Partial<Pick<GameSnapshot, "buildingStaffing" | "modifiers">>): number {
  const definition = buildings.find((item) => item.id === type)!;
  const staffing = state.buildingStaffing ?? calculate(state.placed, 8).buildingStaffing;
  const staffedOffices = state.placed.reduce((sum, building, index) => building.type === "construction-office" ? sum + staffing[index] : sum, 0);
  const developmentBanks = state.placed.reduce((sum, building, index) => building.type === "bank" && building.bankMode === "urban-development" ? sum + staffing[index] : sum, 0);
  const discount = Math.min(0.15, staffedOffices * 0.05) + Math.min(0.2, developmentBanks * 0.1);
  const modifiers = state.modifiers ?? defaultIslandModifiers;
  const aidDiscount = modifiers.halfPriceBuildingTypes.includes(type) ? 0.5 : 1;
  return Math.ceil(definition.cost * (1 - discount) * modifiers.costMultiplier * aidDiscount * (modifiers.buildingCosts?.[type] ?? 1));
}

/** The base modifiers with everything in force this month: edicts, strikes, lost rent, weather and trade deals. */
function modifiersFor(base: IslandModifiers, state: Pick<GameSnapshot, "activeEdicts" | "unrest" | "rentCuts" | "weather" | "tradeDeals" | "lifeMode" | "employmentMode" | "housingMode">, month: number) {
  const { activeEdicts, unrest } = state;
  const combined = combineEdictModifiers(base, activeEdicts.map((entry) => entry.id));
  combined.superpowerAdjustments = { ...base.superpowerAdjustments };
  // A general strike cuts output while it lasts.
  if (unrest.strikeUntil !== null && unrest.strikeUntil > month) combined.productivityMultiplier *= strikeProductivity;
  // Conscription staffs real posts instead of adding a flat bonus.
  if (personalPolitics(state) && activeEdicts.some((entry) => entry.id === "conscription")) {
    combined.militaryBonus -= 5;
  }
  combined.monthlyIncome -= rentLost(state.rentCuts, alliances({ activeEdicts }));
  const weather = currentWeather(state, month);
  if (weather) for (const [type, factor] of Object.entries(weatherOutput[weather.kind])) {
    combined.outputMultipliers = { ...combined.outputMultipliers, [type]: (combined.outputMultipliers?.[type as BuildingType] ?? 1) * factor };
  }
  if (combined.honest) combined.swissSkimRate = 0;
  return applyDeals(combined, state.tradeDeals, month);
}

export class GameState {
  private listeners = new Set<() => void>();
  private initialized = false;
  /** Open games (sandbox scenarios) never end in overthrow, a coup or an invasion; only the voters can end them. Not saved: the launching scenario sets it. */
  private openEnded = false;
  private elapsed = 0;
  private nextCitizenId = 9;
  private nextTouristId = 1;
  private nextCitizenOrderId = 1;
  private nextBuildingId = 1;
  /** Treasury changes noted by the current action, folded into the ledger by `update`. */
  private pendingLedger: LedgerEntries = {};
  /** True while (re)initializing, when treasury changes are an opening balance, not transactions. */
  private openingBooks = false;
  /** Fraction of the current month whose construction labor has already been applied. */
  private constructionApplied = 0;
  private waited = 0;
  private baseModifiers: IslandModifiers = { ...defaultIslandModifiers, superpowerAdjustments: { ...defaultIslandModifiers.superpowerAdjustments }, factionAdjustments: {}, factionShareMultipliers: {} };
  private state: GameSnapshot = {
    touristGuests: [],
    money: 3000, slushFund: 0, population: 8, month: 1, year: 1950, paused: false, speed: 1,
    selected: null, inspectedBuilding: null, farmCrop: "corn", pubDressCode: "none", restaurantTableSetting: "cloth", teamsterWorkMode: "normal", immigrationOption: "open", placementRotation: 0, placementRotations: {}, placementSurvey: null, placed: [],
    targetingEdict: null, inspectedCitizen: null, inspectedTourist: null, overlay: null, citizenRating: null, noticeLog: [], citizenIds: Array.from({ length: 8 }, (_, index) => index + 1), lastCitizenEdict: null, prisoners: [], citizenOrders: [],
    citizenNeeds: Object.fromEntries(Array.from({ length: 8 }, (_, index) => [index + 1, createCitizenNeeds()])), citizenServiceUsage: {},
    citizenProfiles: Object.fromEntries(Array.from({ length: 8 }, (_, index) => [index + 1, createCitizenProfile(index + 1, 1950 * 12, "Palmarico", index === 0 ? "college" : index === 1 ? "high-school" : "none")])),
    employmentMode: "pooled", workExperienceMode: "assigned", cropMode: "instant", citizenWorkplaces: Object.fromEntries(Array.from({ length: 8 }, (_, index) => [index + 1, null])),
    educationProgress: { highSchool: 0, college: 0 },
    employmentDismissals: [],
    recruitmentOrders: [], overseasHires: 0,
    schoolingMode: "credits", citizenSchools: Object.fromEntries(Array.from({ length: 8 }, (_, index) => [index + 1, null])), citizenHomes: {},
    superpowers: { us: 50, ussr: 50 }, rebels: 0, rngSeed: 5381,
    nextElectionYear: 1954, nextElectionAt: 1954 * 12, election: null, lastElectionResult: null, electionRefusals: 0,
    gameOver: null, activeEdicts: [], edictCooldowns: {}, issuedOnce: {}, jailUsed: 0, jailReleases: [],
    constructionMode: "instant", constructionSites: [], lifeMode: "adults", housingMode: "capacity", lastRent: 0,
    paidServices: false, serviceReceipts: {}, lastServiceRevenue: 0,
    ledger: { month: 1950 * 12, opening: 3000, entries: {} }, ledgerHistory: [],
    immigrationCredit: 0, lastMigration: null, politicalHistory: [], electionHistory: [], policyLog: [], islandHistory: [],
    rebelBand: [], unrest: calmUnrest, battle: null, nextRaidAt: 0, crimeLog: [], evictions: [], outrages: [], unreachableBuildings: [], laborersOnSite: null, averageRespect: null, marchers: [], patrolled: {}, aidPrograms: [], buildingGrants: [],
    foodStocks: {}, foodDeliveries: [], mealsEaten: 0, foodReport: emptyFoodReport, leader: null, wind: null, weather: null, weatherSeed: null, rules: defaultRules, tradeDeals: [],
    gunboats: { us: null, ussr: null }, demand: null, rentCuts: { us: 0, ussr: 0 }, places: [], visitors: [], tourismCredit: 0, tourismReputation: startingReputation, tourismFlow: emptyTourismFlow, tourismReceipts: {},
    baseFactions: calculate([], 8, { highSchool: 1, college: 1 }, { ...defaultIslandModifiers }, 3000).factions,
    economyMode: "aggregate", inventories: {}, inbound: {}, nextFreighterAt: 1950 * 12 + freighterFirstCall, lastFreighter: null, lastTrade: null,
    goodsFlow: { harvested: 0, processed: 0, hauled: 0, fullStorage: [], routes: [] },
    ...calculate([], 8, { highSchool: 1, college: 1 }, { ...defaultIslandModifiers }, 3000),
    notice: "Loading the island...",
  };

  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  createSave(): GameSave {
    return parseGameSave({
      state: Object.fromEntries(savedGameStateKeys.map((key) => [key, this.state[key]])),
      elapsed: this.elapsed,
      nextCitizenId: this.nextCitizenId, nextTouristId: this.nextTouristId,
      nextCitizenOrderId: this.nextCitizenOrderId, nextBuildingId: this.nextBuildingId,
      baseModifiers: this.baseModifiers,
    });
  }

  /** The scene's walkers could not find a path to this building. */
  reportUnreachable(buildingId: number) {
    if (this.state.unreachableBuildings.includes(buildingId) || !this.state.placed.some((building) => building.id === buildingId)) return;
    const site = this.state.constructionSites.find((entry) => entry.buildingId === buildingId);
    const building = this.state.placed.find((entry) => entry.id === buildingId)!;
    const name = buildings.find((item) => item.id === building.type)!.name;
    this.update({
      unreachableBuildings: [...this.state.unreachableBuildings, buildingId],
      ...(site ? { notice: `Builders cannot reach the ${name} site, so work on it has stopped. Clear the way or lay a road to it.` } : {}),
    });
  }

  /** The scene reports which laborers are standing on a site, hammer in hand. */
  setLaborersOnSite(citizenIds: readonly number[]) {
    const next = [...citizenIds].sort((a, b) => a - b);
    const current = this.state.laborersOnSite;
    if (current && current.length === next.length && current.every((id, index) => id === next[index])) return;
    this.update({ laborersOnSite: next });
  }

  /** How much of each farm's fields is still under trees, as the scene finds them. */
  setFieldTrees(shares: ReadonlyMap<number, number>) {
    let changed = false;
    const placed = this.state.placed.map((building) => {
      const share = shares.get(building.id);
      const next = share === undefined ? undefined : Math.round(share * 100) / 100 || undefined;
      if (share === undefined || next === building.fieldTrees) return building;
      changed = true;
      return { ...building, fieldTrees: next };
    });
    if (changed) this.update({ placed, ...this.simulate(placed) });
  }

  /** An officer on the beat stopped by this building: homes around it are safer for a while. */
  recordPatrol(buildingId: number) {
    const stop = this.state.placed.find((building) => building.id === buildingId);
    if (!stop || this.state.gameOver) return;
    const month = currentMonthIndex(this.state);
    const near = this.state.placed.filter((building) => isHome(building.type) && Math.hypot(building.x - stop.x, building.z - stop.z) <= patrolRadius);
    if (near.every((building) => this.state.patrolled[building.id] === month)) return;
    const recent = Object.entries(this.state.patrolled).filter(([, at]) => at >= month - 1);
    this.update({ patrolled: { ...Object.fromEntries(recent), ...Object.fromEntries(near.map((building) => [building.id, month])) } });
  }

  /** The map changed, so every building is worth trying to reach again. */
  clearUnreachable() {
    if (this.state.unreachableBuildings.length) this.update({ unreachableBuildings: [] });
  }

  restoreSave(value: unknown) {
    const save = parseGameSave(value);
    const state = save.state;
    const modifiers = modifiersFor(save.baseModifiers, state, currentMonthIndex(state));
    const calculated = calculate(state.placed, state.population, state.educated, modifiers,
      state.money, state.superpowers, currentMonthIndex(state), state.population - state.prisoners.length,
      state.employmentMode === "individual" ? employmentStaffing({ ...state, modifiers }) : undefined, buildingWorkerSkill(state), foodOnHand(state), tierBonuses(state));
    if (state.touristGuests.some((guests, index) => guests.length !== calculated.buildingTourists[index])) {
      throw new Error("Invalid save: tourist registrations do not match operating accommodations.");
    }
    this.baseModifiers = save.baseModifiers;
    this.elapsed = save.elapsed;
    this.nextCitizenId = save.nextCitizenId;
    this.nextTouristId = save.nextTouristId;
    this.nextCitizenOrderId = save.nextCitizenOrderId;
    this.nextBuildingId = save.nextBuildingId;
    this.constructionApplied = save.elapsed / monthSeconds;
    this.initialized = true;
    this.state = {
      ...this.state, ...state, ...calculated,
      nextElectionYear: Math.floor(state.nextElectionAt / 12),
      inspectedBuilding: null, inspectedCitizen: null, inspectedTourist: null, selected: null, targetingEdict: null,
      goodsFlow: { harvested: 0, processed: 0, hauled: 0, fullStorage: [], routes: [] },
      tourismFlow: emptyTourismFlow, tourismReceipts: {},
      lastCitizenEdict: null, jailUsed: state.prisoners.length, jailReleases: state.prisoners.map((entry) => entry.releaseAt),
      foodDeliveries: [], notice: "Island loaded.", noticeLog: [], unreachableBuildings: [], laborersOnSite: null, averageRespect: null, patrolled: {},
    };
    this.state.baseFactions = calculated.factions;
    if (personalPolitics(this.state)) this.state = { ...this.state, factions: deriveFactions(this.state, calculated.factions) };
    this.state = { ...this.state, averageRespect: averageRespect(this.state), marchers: [] };
    this.state = { ...this.state, marchers: chooseMarchers(this.state, currentMonthIndex(this.state)) };
    this.listeners.forEach((listener) => listener());
  }

  private effectiveModifiers(activeEdicts = this.state.activeEdicts, unrest = this.state.unrest, month = currentMonthIndex(this.state)) {
    return modifiersFor(this.baseModifiers, { ...this.state, activeEdicts, unrest }, month);
  }

  private simulate(placed: WorldBuilding[] = this.state.placed, population = this.state.population, money = this.state.money, educated = this.state.educated, modifiers = this.state.modifiers) {
    return calculate(placed, population, educated, modifiers, money, this.state.superpowers, currentMonthIndex(this.state), population - this.state.prisoners.length,
      this.state.employmentMode === "individual" ? employmentStaffing({ ...this.state, placed, modifiers }) : undefined,
      buildingWorkerSkill({ ...this.state, placed }), foodOnHand(this.state), tierBonuses({ ...this.state, placed }));
  }

  /** Records a treasury change for the ledger; call before the `update` that applies it. */
  private note(category: LedgerCategory, amount: number) {
    if (amount) this.pendingLedger = addEntries(this.pendingLedger, { [category]: amount });
  }

  /** Sets the reign's goal and circumstances, before the dossier. */
  setRules(rules: GameRules) {
    this.update({ rules });
  }

  /** Judges a reign with a goal once, when its time is up. */
  private reckon() {
    const { rules, year } = this.state;
    if (rules.goal === "open" || rules.finalScore !== undefined || year < reckoningYear(rules) || this.state.gameOver) return;
    const finalScore = reignScore(this.state)!.total;
    this.update({ rules: { ...rules, finalScore }, notice: `History has judged your reign: ${finalScore.toLocaleString()} points. You may keep ruling.` });
  }

  /** Returns why the cheat does not work now, or null. */
  cheat(id: CheatId): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    const month = currentMonthIndex(this.state);
    const settle = (citizenIds: number[], citizenProfiles = this.state.citizenProfiles, notice: string) => {
      this.update({ citizenIds, citizenProfiles, population: citizenIds.length, inspectedCitizen: null, notice,
        ...this.simulate(this.state.placed, citizenIds.length) });
      return null;
    };
    const movable = (citizenId: number) => !this.state.prisoners.some((entry) => entry.citizenId === citizenId) && !this.state.citizenOrders.some((order) => order.citizenId === citizenId);
    switch (id) {
      case "windfall": {
        const money = this.state.money + 20000;
        this.note("other", 20000);
        this.update({ money, ...this.simulate(this.state.placed, this.state.population, money), notice: "$20,000 has turned up in the treasury." });
        return null;
      }
      case "siesta":
        this.update({ notice: "The whole island takes the afternoon off.", citizenNeeds: Object.fromEntries(Object.entries(this.state.citizenNeeds).map(([key, needs]) =>
          [key, { ...needs, levels: Object.fromEntries(Object.entries(needs.levels).map(([need, level]) => [need, Math.min(100, level + 20)])) as typeof needs.levels }])) });
        return null;
      case "finish": {
        const { constructionSites } = this.state;
        if (!constructionSites.length) return "Nothing is under construction.";
        // The ground is cleared first, so that the trees on it come down.
        this.update({ constructionSites: constructionSites.map(({ wait: _, ...site }) => ({ ...site, progress: Math.max(site.progress, site.clearing + site.preparation) })) });
        this.advanceConstruction(0, true);
        return null;
      }
      case "scholars": {
        if (this.state.employmentMode !== "individual") return "Enable individual employment first.";
        const ids = [this.nextCitizenId++, this.nextCitizenId++, this.nextCitizenId++];
        return settle([...this.state.citizenIds, ...ids],
          { ...this.state.citizenProfiles, ...Object.fromEntries(ids.map((key) => [key, createImmigrantProfile(key, month, this.state, "college")])) }, "Three graduates have arrived.");
      }
      case "farewell": {
        const citizen = this.state.inspectedCitizen;
        if (citizen === null) return "Select a citizen first.";
        if (!movable(citizen)) return "The police have business with this citizen.";
        return settle(this.state.citizenIds.filter((key) => key !== citizen), undefined, `${this.state.citizenProfiles[citizen].name} has left the island.`);
      }
      case "exodus": {
        const going = new Set(this.state.citizenIds.filter(movable).filter((_, index) => index % 2));
        return settle(this.state.citizenIds.filter((key) => !going.has(key)), undefined, `${going.size} citizens have sailed away.`);
      }
    }
  }

  setOpenEnded(openEnded: boolean) {
    this.openEnded = openEnded;
  }

  /** Set while a month is worked through, and whether anything has changed in it. */
  private month: { changed: boolean } | null = null;

  /** Tells listeners the state has changed: at once, or when the month under way is done. */
  private tell() {
    if (this.month) this.month.changed = true;
    else this.listeners.forEach((listener) => listener());
  }

  private update(patch: Partial<GameSnapshot>) {
    const votedOut = patch.lastElectionResult?.won === false;
    if (this.openEnded && patch.gameOver && !this.state.gameOver && !votedOut) {
      const reason = patch.gameOver;
      patch = { ...patch, gameOver: null, paused: this.state.paused, ...(patch.notice === reason ? { notice: `${reason} In an open game your reign continues.` } : {}) };
    }
    if (patch.population !== undefined && patch.population !== this.state.population && patch.citizenIds === undefined) {
      const citizenIds = [...this.state.citizenIds];
      const detained = new Set((patch.prisoners ?? this.state.prisoners).map((prisoner) => prisoner.citizenId));
      // On family islands, emigrants are independent adults; children and parents of children stay.
      const month = currentMonthIndex(this.state);
      const independent = (id: number) => this.state.lifeMode !== "families" || !this.state.citizenProfiles[id]
        || (citizenAge(this.state.citizenProfiles[id], month) >= 18
          && !childrenOf(this.state, id).some((child) => citizenAge(this.state.citizenProfiles[child], month) < 18));
      for (const preferIndependent of [true, false]) {
        for (let index = citizenIds.length - 1; index >= 0 && citizenIds.length > patch.population; index--) {
          if (!detained.has(citizenIds[index]) && (!preferIndependent || independent(citizenIds[index]))) citizenIds.splice(index, 1);
        }
      }
      if (citizenIds.length > patch.population) throw new Error("Detained citizens cannot emigrate.");
      while (citizenIds.length < patch.population) citizenIds.push(this.nextCitizenId++);
      patch = { ...patch, citizenIds };
    }
    const next = { ...this.state, ...patch };
    if (next.notice && next.notice !== this.state.notice && !fleetingNotice.test(next.notice) && next.noticeLog.at(-1)?.text !== next.notice) {
      next.noticeLog = [...next.noticeLog, { month: currentMonthIndex(next), text: next.notice }].slice(-noticeLogLength);
    }
    if (next.citizenIds !== this.state.citizenIds) {
      next.citizenNeeds = Object.fromEntries(next.citizenIds.map((id) => [id, next.citizenNeeds[id] ?? createCitizenNeeds()]));
      next.citizenProfiles = Object.fromEntries(next.citizenIds.map((id) => [id,
        next.citizenProfiles[id] ?? createImmigrantProfile(id, currentMonthIndex(next), next)]));
      // Whoever loses a husband or wife (to the jungle, the grave or a boat) is single again,
      // and a rebel who comes home finds the marriage over.
      for (const id of next.citizenIds) {
        const { spouseId, ...single } = next.citizenProfiles[id];
        if (spouseId !== undefined && next.citizenProfiles[spouseId]?.spouseId !== id) next.citizenProfiles[id] = single;
      }
      next.citizenWorkplaces = Object.fromEntries(next.citizenIds.map((id) => [id, next.citizenWorkplaces[id] ?? null]));
      next.citizenSchools = Object.fromEntries(next.citizenIds.map((id) => [id, next.citizenSchools[id] ?? null]));
    }
    const living = new Set(next.citizenIds);
    const dismissals = next.employmentDismissals.filter((entry) => living.has(entry.citizenId) && entry.reapplyAt > currentMonthIndex(next));
    if (dismissals.length !== next.employmentDismissals.length) next.employmentDismissals = dismissals;
    const prisoners = next.prisoners.filter((entry) => living.has(entry.citizenId) && entry.releaseAt > currentMonthIndex(next));
    if (prisoners.length !== next.prisoners.length) next.prisoners = prisoners;
    next.jailUsed = next.prisoners.length;
    next.jailReleases = next.prisoners.map((entry) => entry.releaseAt);
    const activeEdicts = next.activeEdicts.filter((entry) => entry.citizenId === undefined || living.has(entry.citizenId));
    if (activeEdicts.length !== next.activeEdicts.length) next.activeEdicts = activeEdicts;
    if (next.inspectedCitizen !== null && !living.has(next.inspectedCitizen)) next.inspectedCitizen = null;
    if (next.inspectedTourist !== null && !next.visitors.some((tourist) => tourist.id === next.inspectedTourist)) next.inspectedTourist = null;
    const departedOrders = next.citizenOrders.filter((order) => !living.has(order.citizenId));
    if (departedOrders.length) {
      next.citizenOrders = next.citizenOrders.filter((order) => living.has(order.citizenId));
      next.money += departedOrders.reduce((sum, order) => sum + order.cost, 0);
      this.note("edicts", departedOrders.reduce((sum, order) => sum + order.cost, 0));
      Object.assign(next, calculate(next.placed, next.population, next.educated, next.modifiers, next.money, next.superpowers, currentMonthIndex(next), next.population - next.prisoners.length,
        undefined, undefined, foodOnHand(next)));
      next.notice = `${departedOrders.length} security order(s) cancelled because their targets left the island. Reserved funds refunded.`;
    }
    // Households keep their homes; they are only re-settled when homes or people change, and
    // look for a better place once a month.
    if (next.housingMode === "market") {
      if (next.placed !== this.state.placed || next.citizenIds !== this.state.citizenIds || next.housingMode !== this.state.housingMode
        || next.lifeMode !== this.state.lifeMode || next.month !== this.state.month || next.citizenHomes === this.state.citizenHomes && !Object.keys(next.citizenHomes).length) {
        next.citizenHomes = settleHomes(next, { upgrade: next.month !== this.state.month });
      }
    } else if (Object.keys(next.citizenHomes).length) next.citizenHomes = {};
    const qualificationsChanged = next.citizenProfiles !== this.state.citizenProfiles && next.citizenIds.some((id) =>
      next.citizenProfiles[id].education !== this.state.citizenProfiles[id]?.education
      || next.citizenProfiles[id].bornAt !== this.state.citizenProfiles[id]?.bornAt);
    if (next.employmentMode === "individual" && (next.employmentMode !== this.state.employmentMode
      || next.placed !== this.state.placed || next.citizenIds !== this.state.citizenIds
      || qualificationsChanged || next.prisoners !== this.state.prisoners
      || next.citizenWorkplaces !== this.state.citizenWorkplaces || next.employmentDismissals !== this.state.employmentDismissals
      || next.modifiers !== this.state.modifiers || next.schoolingMode !== this.state.schoolingMode
      || next.citizenSchools !== this.state.citizenSchools || next.recruitmentOrders !== this.state.recruitmentOrders
      || next.lifeMode !== this.state.lifeMode || next.housingMode !== this.state.housingMode
      || ((next.lifeMode === "families" || next.housingMode === "market") && next.month !== this.state.month)
      || patch.buildingStaffing !== undefined)) {
      const market = housingMarket(next);
      const homes = planResidents(next.placed, next.population, undefined, market?.groups ?? residentGroups(next), market?.budgets, market?.desirability, ownedHomes(next)).map((plan) => plan.home);
      next.citizenWorkplaces = reconcileEmployment(next, homes);
      next.educated = countEducation(next.citizenProfiles, next.citizenIds);
      Object.assign(next, calculate(next.placed, next.population, next.educated, next.modifiers, next.money, next.superpowers,
        currentMonthIndex(next), next.population - next.prisoners.length, employmentStaffing(next), buildingWorkerSkill(next), foodOnHand(next), tierBonuses(next)));
      const schools = reconcileSchools(next);
      if (schools !== next.citizenSchools) {
        next.citizenSchools = schools;
        next.citizenWorkplaces = reconcileEmployment(next, homes);
        Object.assign(next, calculate(next.placed, next.population, next.educated, next.modifiers, next.money, next.superpowers,
         currentMonthIndex(next), next.population - next.prisoners.length, employmentStaffing(next), buildingWorkerSkill(next), foodOnHand(next), tierBonuses(next)));
      }
    } else if (next.employmentMode === "individual" && next.citizenProfiles !== this.state.citizenProfiles
      && next.citizenIds.some((id) => next.citizenProfiles[id].experience !== this.state.citizenProfiles[id]?.experience)) {
      const skill = buildingWorkerSkill(next);
      if (skill.some((bonus, index) => bonus !== this.state.buildingSkill[index])) {
        Object.assign(next, calculate(next.placed, next.population, next.educated, next.modifiers, next.money, next.superpowers,
          currentMonthIndex(next), next.population - next.prisoners.length, employmentStaffing(next), skill, foodOnHand(next), tierBonuses(next)));
      }
    }
    // Nothing below changes what a citizen's rating rests on, so each is worked out once from here on.
    settleRatings(next, this.state);
    // Recount the headline respect when homes or citizens change (founders moving into their
    // first shacks, say), not only at the month's turn; roads and other buildings leave it be.
    if (next.housingMode === "market" && (next.citizenIds !== this.state.citizenIds
      || (next.placed !== this.state.placed && homeCount(next.placed) !== homeCount(this.state.placed)))) {
      next.averageRespect = averageRespect(next);
    }
    if (next.modifiers.cancelElections && next.election) {
      if (electionDecisionRequired(next.election) && !next.gameOver) next.paused = false;
      next.election = null;
      next.nextElectionAt = currentMonthIndex(next) + 48;
      if (!next.gameOver) next.notice = "Martial Law cancelled the upcoming election.";
    }
    if ((next.election || next.modifiers.cancelElections) && next.modifiers.electionTrigger) {
      this.baseModifiers = { ...this.baseModifiers, electionTrigger: false };
      next.modifiers = { ...next.modifiers, electionTrigger: false };
    }
    if (next.election && next.election.phase !== "petition"
      && (next.election.opponentId === null || !eligibleElectionOpponent(next, next.election.opponentId))) {
      const opponentId = chooseElectionOpponent(next);
      if (opponentId !== next.election.opponentId) {
        next.election = { ...next.election, opponentId };
        if (!next.gameOver) next.notice += opponentId === null
          ? " No eligible opposition candidate remains."
          : ` Citizen #${opponentId} is now the opposition candidate.`;
      }
    }
    if (next.election) next.nextElectionAt = next.election.votingAt;
    next.nextElectionYear = Math.floor(next.nextElectionAt / 12);
    if (next.buildingTourists !== this.state.buildingTourists) {
      const previousGuests = new Map(this.state.placed.map((building, index) => [building.id, this.state.touristGuests[index] ?? []]));
      next.touristGuests = next.buildingTourists.map((count, index) => {
        const previous = previousGuests.get(next.placed[index].id) ?? [];
        return previous.length === count ? previous
          : Array.from({ length: count }, (_, slot) => previous[slot] ?? this.nextTouristId++);
      });
    }
    // Factions made of people: blend policy standings with members' views, keeping the
    // policy-only standings so repeated updates never compound the blend.
    if (personalPolitics(next)) {
      const recalculated = next.factions !== this.state.factions;
      if (recalculated) next.baseFactions = next.factions;
      if (recalculated || next.citizenIds !== this.state.citizenIds || next.month !== this.state.month
        || next.citizenProfiles !== this.state.citizenProfiles || next.citizenWorkplaces !== this.state.citizenWorkplaces) {
        next.factions = deriveFactions(next, next.baseFactions);
      }
    }
    // Fold this action's noted treasury changes into the month's books; anything
    // unexplained is kept visible as "other" rather than silently absorbed.
    const pending = this.pendingLedger;
    this.pendingLedger = {};
    if (this.openingBooks) next.ledger = { month: currentMonthIndex(next), opening: next.money, entries: {} };
    else if (next.money !== this.state.money || Object.keys(pending).length) {
      const explained = Object.values(pending).reduce((sum, amount) => sum + (amount ?? 0), 0);
      const unexplained = next.money - this.state.money - explained;
      next.ledger = { ...next.ledger, entries: addEntries(next.ledger.entries, Math.abs(unexplained) > 1e-6 ? addEntries(pending, { other: unexplained }) : pending) };
    }
    this.state = next;
    this.tell();
  }

  /** Closes the month's books and opens the next month at the current treasury. */
  private closeLedgerMonth() {
    const closed: ClosedLedgerMonth = { ...this.state.ledger, closing: this.state.money };
    const support = electionSupport(this.state);
    this.state = {
      ...this.state,
      politicalHistory: recordPoliticalMonth(this.state.politicalHistory, this.state.ledger.month, support, this.state.factions),
      islandHistory: recordIslandMonth(this.state.islandHistory, {
        month: this.state.ledger.month, population: this.state.population, approval: this.state.approval, treasury: Math.round(this.state.money),
        net: Math.round(closed.closing - closed.opening), harvested: Math.round(this.state.goodsFlow.harvested * 10) / 10,
        tourists: personalTourism(this.state) ? this.state.visitors.length : this.state.tourists,
        educated: Math.round((this.state.educated.highSchool + this.state.educated.college) / Math.max(1, this.state.population) * 100),
        support,
      }),
      ledger: { month: currentMonthIndex(this.state), opening: this.state.money, entries: {} },
      ledgerHistory: [...this.state.ledgerHistory, closed].slice(-ledgerHistoryMonths),
    };
    this.listeners.forEach((listener) => listener());
  }

  /**
   * Normal start. New islands raise buildings with construction crews; tests of unrelated
   * systems may pass `{ construction: "instant" }` to keep placement immediate.
   */
  initializeIsland(placed: PlacedBuilding[], options: { construction?: ConstructionMode; life?: LifeMode; economy?: EconomyMode; housing?: HousingMode; services?: boolean; money?: number; population?: number; crops?: GameSnapshot["cropMode"]; landmarks?: PlacedBuilding[]; wind?: number; weatherSeed?: number } = {}) {
    if (this.initialized) throw new Error("The island has already been initialized.");
    // The palace and one or more farms, then optionally the dock, then optionally both starting offices.
    const types = placed.map((item) => item.type);
    const farms = types.slice(1).findIndex((type) => type !== "farm");
    const farmCount = farms === -1 ? types.length - 1 : farms;
    const rest = types.slice(1 + farmCount);
    const tails: BuildingType[][] = [[], [starterDock], [...starterOffices], [starterDock, ...starterOffices]];
    const valid = types[0] === "palace" && farmCount >= 1 && farmCount <= maxStarterFarms
      && tails.some((tail) => tail.length === rest.length && tail.every((type, index) => rest[index] === type));
    if (!valid) throw new Error("Invalid starting settlement.");
    // Historic buildings that come with a real-world map, listed after the settlement.
    const landmarks = options.landmarks ?? [];
    if (landmarks.some((item) => !buildings.find((definition) => definition.id === item.type)?.landmark)) throw new Error("Only historic landmarks can be pre-placed.");
    placed = placed.map((item) => starterOffices.includes(item.type) && item.workerLimit === undefined ? { ...item, workerLimit: starterOfficeSlots } : item);
    this.initialized = true;
    // The starting farm has just been sown.
    const cropMode = options.crops ?? "growing";
    const sown = cropMode === "growing" ? sowFields(currentMonthIndex(this.state)) : {};
    const worldPlaced = [...placed, ...landmarks].map((item) => ({ ...item, id: this.nextBuildingId++, ...(item.type === "farm" && item.sownAt === undefined ? sown : {}) }));
    const lifeMode = options.life ?? "families";
    // A chosen starting population replaces the default eight founders.
    const population = options.population ?? this.state.population;
    if (!Number.isInteger(population) || population < 1 || population > 64) throw new Error("Invalid starting population.");
    const citizenIds = population === this.state.population ? this.state.citizenIds : Array.from({ length: population }, (_, index) => index + 1);
    if (citizenIds !== this.state.citizenIds) this.nextCitizenId = population + 1;
    const schooling = founderEducation(citizenIds);
    const guards = new Set(options.population === undefined ? [] : founderGuards(citizenIds, schooling));
    const citizenProfiles: Record<number, CitizenProfile> = options.population === undefined ? { ...this.state.citizenProfiles }
      : Object.fromEntries(citizenIds.map((id) => [id, createCitizenProfile(id, 1950 * 12, "Palmarico", guards.has(id) ? "high-school" : schooling[id])]));
    if (lifeMode === "families") for (const [a, b] of foundingCouples(citizenIds)) {
      citizenProfiles[a] = { ...citizenProfiles[a], spouseId: b };
      citizenProfiles[b] = { ...citizenProfiles[b], spouseId: a };
    }
    const money = options.money ?? this.state.money;
    this.openingBooks = true;
    this.update({
      placed: worldPlaced, money, citizenIds, population,
      ...(citizenIds !== this.state.citizenIds ? {
        citizenNeeds: Object.fromEntries(citizenIds.map((id) => [id, createCitizenNeeds()])),
        citizenWorkplaces: Object.fromEntries(citizenIds.map((id) => [id, guards.has(id) ? worldPlaced[0].id : null])),
        citizenSchools: Object.fromEntries(citizenIds.map((id) => [id, null])),
      } : {}),
      lifeMode, citizenProfiles, economyMode: options.economy ?? "inventory", housingMode: options.housing ?? "market", paidServices: options.services ?? true,
      employmentMode: "individual",
      wind: options.wind ?? null,
      weatherSeed: options.weatherSeed ?? null,
      workExperienceMode: "attendance",
      cropMode,
      schoolingMode: "attendance",
      constructionMode: options.construction ?? "sites",
      ...this.simulate(worldPlaced, population, money),
      notice: (() => {
        const farms = worldPlaced.filter((item) => item.type === "farm").length;
        const farmText = farms === 1 ? "farm" : `${farms} farms`;
        return worldPlaced.some((item) => item.type === "teamsters-office")
          ? `Your palace, ${farmText}, dock, Construction Office and Teamster's Office are ready. Residents will build shacks if they need shelter.`
          : `Your palace and ${farmText} are ready. Residents will build shacks if they need shelter.`;
      })(),
    });
    this.update({ averageRespect: averageRespect(this.state) });
    this.openingBooks = false;
  }

  /** Developer start: one of every building, so models can be inspected side by side. */
  initializeShowcase(placed: PlacedBuilding[], options: { money?: number } = {}) {
    if (this.initialized) throw new Error("The island has already been initialized.");
    const types = placed.map((item) => item.type);
    if (types.length !== buildings.length || buildings.some((item) => !types.includes(item.id))) {
      throw new Error("The showcase must contain exactly one of every building.");
    }

    this.initialized = true;
    const worldPlaced = placed.map((item) => ({
      ...item, id: this.nextBuildingId++,
      ...(item.type === "road" ? {
        x: (Math.floor(item.x / GRID_TILE_SIZE) + 0.5) * GRID_TILE_SIZE,
        z: (Math.floor(item.z / GRID_TILE_SIZE) + 0.5) * GRID_TILE_SIZE,
      } : {}),
    }));
    this.openingBooks = true;
    this.update({
      placed: worldPlaced,
      money: options.money ?? this.state.money,
      ...this.simulate(worldPlaced, this.state.population, options.money ?? this.state.money),
      notice: "Developer showcase: one of every building. Add ?normal-start or ?scenario=<id> to the URL for a regular start.",
    });
    this.openingBooks = false;
  }

  enableIndividualEmployment(): string | null {
    if (this.state.employmentMode === "individual") return "Individual employment is already enabled.";
    if (this.state.gameOver) return this.state.gameOver;
    this.update({
      employmentMode: "individual",
      citizenProfiles: seedCareerProfiles(this.state.citizenProfiles, this.state.citizenIds, this.state.educated),
      educationProgress: { highSchool: this.state.educated.highSchool % 1, college: this.state.educated.college % 1 },
      notice: "Individual employment enabled. Real worker assignments now determine staffing and monthly payroll.",
    });
    return null;
  }

  setBuildingWage(buildingId: number, wage: number): string | null {
    const building = this.state.placed.find((building) => building.id === buildingId);
    if (!building) return "This workplace no longer exists.";
    if (this.state.employmentMode !== "individual") return "Enable individual employment in the Game menu first.";
    if (this.state.gameOver) return this.state.gameOver;
    if (!Number.isInteger(wage) || wage < 1 || wage > 50) return "Monthly wages must be whole dollars from $1 to $50.";
    const cap = this.state.modifiers.wageCap;
    if (cap !== undefined && wage > cap) return `El Presidente will not pay anyone more than $${cap}.`;
    if (!definitionOf(building).jobs) return "This building has no employees.";
    this.update({
      placed: this.state.placed.map((item) => item.id === buildingId ? { ...item, wage } : item),
      notice: `Monthly wage set to $${wage} per worker. Qualified applicants can apply for better jobs.`,
    });
    return null;
  }

  /** Pays the same wage at every building of one type, or in every job needing one level of schooling. */
  setWages(scope: { type: BuildingType } | { education: CitizenEducation }, wage: number): string | null {
    const matches = (building: WorldBuilding) => definitionOf(building).jobs > 0 && !building.ally
      && ("type" in scope ? building.type === scope.type : (effectOf(building).education ?? "none") === scope.education);
    const first = this.state.placed.find(matches);
    if (!first) return "Nobody works in such a job.";
    const reason = this.setBuildingWage(first.id, wage);
    if (reason) return reason;
    const changed = this.state.placed.filter(matches).length;
    this.update({
      placed: this.state.placed.map((building) => matches(building) ? { ...building, wage } : building),
      notice: `$${wage} a month at ${changed} building${changed === 1 ? "" : "s"}.`,
    });
    return null;
  }

  renameCitizen(citizenId: number, name: string): string | null {
    const profile = this.state.citizenProfiles[citizenId];
    if (!profile || !this.state.citizenIds.includes(citizenId)) return "That citizen is no longer on the island.";
    const cleaned = cleanName(name);
    if (!cleaned) return "Type a name.";
    if (cleaned !== profile.name) this.update({ citizenProfiles: { ...this.state.citizenProfiles, [citizenId]: { ...profile, name: cleaned } } });
    return null;
  }

  /** Names a town or district at a spot on the map. */
  addPlace(name: string, x: number, z: number): string | null {
    const cleaned = cleanName(name);
    if (!cleaned) return "Type a name.";
    if (this.state.places.length >= maxPlaces) return "The map has no room for more names.";
    this.update({ places: [...this.state.places, { id: Math.max(0, ...this.state.places.map((place) => place.id)) + 1, name: cleaned, x, z }] });
    return null;
  }

  /** Renames a place; an empty name takes it off the map. */
  renamePlace(id: number, name: string) {
    const cleaned = cleanName(name);
    this.update({ places: this.state.places.flatMap((place) => place.id !== id ? [place] : cleaned ? [{ ...place, name: cleaned }] : []) });
  }

  enableWorkAttendance(): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (this.state.employmentMode !== "individual") return "Enable individual employment first.";
    if (this.state.workExperienceMode === "attendance") return "Work attendance is already enabled.";
    this.update({
      workExperienceMode: "attendance",
      notice: "Work attendance enabled. Completed shifts now earn profession experience once per month. Existing experience and monthly wages are preserved.",
    });
    return null;
  }

  enableConstructionSites(): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (this.state.constructionMode === "sites") return "Construction sites are already enabled.";
    this.update({
      constructionMode: "sites",
      notice: "Construction sites enabled. New buildings are raised by Construction Office laborers; existing buildings are unchanged.",
    });
    return null;
  }

  enableFamilies(): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (this.state.employmentMode !== "individual") return "Enable individual employment first.";
    if (this.state.lifeMode === "families") return "Families and life stages are already enabled.";
    this.update({
      lifeMode: "families",
      notice: "Families enabled. Adults may marry and have children; retirees stop working at 65. Existing citizens keep their ages, jobs and cash.",
    });
    return null;
  }

  /** Pantries restock and spoil; hunger wears people down, and the long-starving may die. */
  private advanceFood() {
    if (this.state.housingMode !== "market" || this.state.gameOver) return;
    const month = currentMonthIndex(this.state);
    const restocked = restockPantries(this.state);
    const plans = planCitizenAssignments(this.state);
    const homes = new Map(this.state.citizenIds.flatMap((id, index) => {
      const home = plans[index].home;
      return home === null ? [] : [[id, this.state.placed[home]] as const];
    }));
    const hunger = advanceHunger(this.state, month, restocked.stocks, homes);
    const stocks = hunger.stocks;
    const produced = restocked.produced;
    const dead = new Set(hunger.starved);
    const citizenIds = dead.size ? this.state.citizenIds.filter((id) => !dead.has(id)) : this.state.citizenIds;
    const citizenProfiles = { ...hunger.citizenProfiles };
    for (const id of citizenIds) {
      const spouse = citizenProfiles[id].spouseId;
      if (spouse !== undefined && dead.has(spouse)) {
        const { spouseId: _, ...widowed } = citizenProfiles[id];
        citizenProfiles[id] = widowed;
      }
    }
    const names = hunger.starved.map((id) => this.state.citizenProfiles[id].name);
    const counts = {
      produced, eaten: this.state.mealsEaten + hunger.shopped, unfed: hunger.unfed, hungry: hunger.hungry - hunger.starved.length, starved: hunger.starved.length,
      stored: Math.round(Object.values(stocks).reduce((sum, meals) => sum + meals, 0)),
    };
    const report: FoodReport = { ...counts, famine: isFamine(counts, citizenIds.length, month, this.state.foodReport.famine) };
    this.update({
      foodStocks: stocks, foodDeliveries: restocked.deliveries, mealsEaten: 0, foodReport: report, citizenProfiles, citizenNeeds: hunger.citizenNeeds,
      ...(dead.size ? {
        citizenIds, population: citizenIds.length, ...this.simulate(this.state.placed, citizenIds.length),
        notice: `${names.join(", ")} died of hunger. Build farms, ranches or wharves and markets to feed the island.`,
        policyLog: recordPolicy(this.state.policyLog, month, `${names.length} died of hunger`),
      } : report.famine && !this.state.foodReport.famine ? {
        notice: "There is not enough food for everyone. Build farms, ranches or wharves before people starve.",
      } : {}),
    });
  }

  /** Robberies in high-crime neighborhoods; nearby police solve some and recover the money. */
  private advanceStreetCrime() {
    if (this.state.housingMode !== "market" || this.state.gameOver) return;
    const month = currentMonthIndex(this.state);
    const crime = advanceCrime(this.state, month);
    if (!crime.incidents.length) return;
    this.update({
      citizenProfiles: crime.citizenProfiles,
      crimeLog: [...this.state.crimeLog, ...crime.incidents].slice(-crimeLogEntries),
    });
  }

  /** Social Security pays retirees and students from the treasury into their own cash. */
  private paySocialSecurity() {
    if (!personalPolitics(this.state) || this.state.gameOver) return;
    const payments = socialSecurityPayments(this.state);
    const total = Object.values(payments).reduce((sum, amount) => sum + amount, 0);
    if (!total) return;
    const money = this.state.money - total;
    this.note("edicts", -total);
    this.update({
      money,
      citizenProfiles: { ...this.state.citizenProfiles, ...Object.fromEntries(Object.entries(payments).map(([id, amount]) =>
        [id, { ...this.state.citizenProfiles[Number(id)], wealth: this.state.citizenProfiles[Number(id)].wealth + amount }])) },
      ...this.simulate(this.state.placed, this.state.population, money),
    });
  }

  /** Conscripts: terms end, empty posts are filled, and some of those called up run for it. */
  private advanceDraft() {
    if (!personalPolitics(this.state) || this.state.gameOver) return;
    const month = currentMonthIndex(this.state);
    const active = this.state.activeEdicts.some((entry) => entry.id === "conscription");
    const posts = new Set(this.state.placed.map((building) => building.id));
    const discharged = conscripts(this.state).filter((id) => {
      const draft = this.state.citizenProfiles[id].draft!;
      return !active || draft.until <= month || !posts.has(draft.buildingId) || this.state.prisoners.some((entry) => entry.citizenId === id);
    });
    if (discharged.length) this.update({
      citizenProfiles: { ...this.state.citizenProfiles, ...Object.fromEntries(discharged.map((id) => {
        const { draft: _, ...profile } = this.state.citizenProfiles[id];
        return [id, profile];
      })) },
      citizenWorkplaces: { ...this.state.citizenWorkplaces, ...Object.fromEntries(discharged.map((id) => [id, null])) },
    });
    const called = callUp(this.state);
    if (!called.length) return;
    const dodgers = called.filter(({ citizenId }) => (citizenStatus(this.state, citizenId)?.respect ?? 50) < 40 && lifeRoll(month, citizenId, 501) < draftDodging).map((entry) => entry.citizenId);
    const rebels = dodgers.filter((id) => lifeRoll(month, id, 502) < 0.5);
    const gone = new Set(dodgers);
    const serving = called.filter((entry) => !gone.has(entry.citizenId));
    const citizenIds = this.state.citizenIds.filter((id) => !gone.has(id));
    const rebelBand = [...this.state.rebelBand, ...rebels.map((citizenId) => ({ citizenId, joinedAt: month, profile: this.state.citizenProfiles[citizenId], approvalAtJoin: Math.round(this.state.approval) }))];
    this.update({
      citizenIds, population: citizenIds.length, rebelBand, rebels: rebelBand.length,
      citizenProfiles: { ...this.state.citizenProfiles, ...Object.fromEntries(serving.map(({ citizenId, buildingId }) => [citizenId, { ...this.state.citizenProfiles[citizenId], draft: { buildingId, until: month + draftMonths } }])) },
      citizenWorkplaces: { ...this.state.citizenWorkplaces, ...Object.fromEntries(serving.map(({ citizenId, buildingId }) => [citizenId, buildingId])) },
      notice: [serving.length ? `${serving.length} called up for five years.` : "", rebels.length ? `${rebels.length} joined the rebels instead.` : "",
        dodgers.length > rebels.length ? `${dodgers.length - rebels.length} fled abroad.` : ""].filter(Boolean).join(" "),
    });
    this.update(this.simulate());
  }

  /** Allies with a base ask for things now and then; pleasing them helps, and failing them cuts their rent. */
  private advanceDemands() {
    if (this.state.gameOver) return;
    const month = currentMonthIndex(this.state);
    const allies = alliances(this.state);
    const { demand } = this.state;
    if (demand) {
      if (!allies.includes(demand.power)) this.update({ demand: null });
      else if (demandMet(demand, this.state)) this.settleDemand(true);
      else if (month >= demand.until) this.settleDemand(false);
      return;
    }
    const power = allies.find((ally, index) => lifeRoll(month, index + 1, 601) < demandChance && ally);
    if (!power) return;
    const asked = newDemand(power, this.state, month, lifeRoll(month, 1, 602));
    this.update({ demand: asked, notice: `${demandText(asked)} within ${asked.until - month} months.` });
  }

  private settleDemand(met: boolean) {
    const { demand } = this.state;
    if (!demand) return;
    const { power } = demand;
    const superpowers = { ...this.state.superpowers, [power]: clamp(this.state.superpowers[power] + (met ? demandReward : -demandPenalty)) };
    this.update({ demand: null, superpowers, ...(met ? {} : { rentCuts: { ...this.state.rentCuts, [power]: this.state.rentCuts[power] + 1 } }) });
    this.update({
      ...this.simulate(this.state.placed, this.state.population, this.state.money, this.state.educated, this.effectiveModifiers()),
      notice: met ? `${power === "us" ? "Washington" : "Moscow"} is pleased.` : `${power === "us" ? "Washington" : "Moscow"} is displeased and cuts its rent.`,
    });
  }

  refuseDemand(): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (!this.state.demand) return "No one is asking for anything.";
    this.settleDemand(false);
    return null;
  }

  /**
   * Rebels as people: the most disaffected leave for the jungle, soldiers and police
   * capture some, outnumbered garrisons are raided, and protests and coups build up.
   */
  private advanceRebellion() {
    if (!personalPolitics(this.state) || this.state.gameOver) return;
    const month = currentMonthIndex(this.state);
    const { military, police } = this.state;
    const rate = (hasCircumstance(this.state, "restlessHills") ? 2 : 1) * recruitmentChance + this.state.modifiers.rebelsModifier + this.state.modifiers.protestChanceModifier / 100;
    const recruits = rebelRecruits(this.state, month, Math.max(0, rate));
    // Rebels who fled before this month may give up once conditions have improved enough.
    const amnesty = this.state.activeEdicts.some((entry) => entry.id === "amnesty");
    const returning = this.state.rebelBand.filter((rebel) => rebel.joinedAt < month
      && lifeRoll(month, rebel.citizenId, 407) < rebelReturnChance(rebel, this.state.approval, amnesty));
    const returned = new Set(returning.map((rebel) => rebel.citizenId));
    let band = [...this.state.rebelBand.filter((rebel) => !returned.has(rebel.citizenId)),
      ...recruits.map((citizenId) => ({ citizenId, joinedAt: month, profile: this.state.citizenProfiles[citizenId], approvalAtJoin: Math.round(this.state.approval) }))];
    // Nobody hunts the hideout while there is fighting in town.
    const captured = this.state.battle ? 0 : rebelsCaptured(band.length, military, police);
    band = band.slice(captured);
    const leaving = new Set(recruits);
    const citizenIds = recruits.length || returning.length
      ? [...this.state.citizenIds.filter((id) => !leaving.has(id)), ...returning.map((rebel) => rebel.citizenId)] : this.state.citizenIds;
    const citizenProfiles = returning.length
      ? { ...this.state.citizenProfiles, ...Object.fromEntries(returning.map((rebel) => [rebel.citizenId, rebel.profile])) } : this.state.citizenProfiles;
    // Returning rebels come home without a job or a school place.
    const citizenWorkplaces = returning.length
      ? { ...this.state.citizenWorkplaces, ...Object.fromEntries(returning.map((rebel) => [rebel.citizenId, null])) } : this.state.citizenWorkplaces;
    const citizenSchools = returning.length
      ? { ...this.state.citizenSchools, ...Object.fromEntries(returning.map((rebel) => [rebel.citizenId, null])) } : this.state.citizenSchools;
    const developing = advanceUnrest(this.state.unrest, {
      unhappy: unhappyShare(this.state), militaristRespect: this.state.factions.militarists.respect,
      military, month, protestModifier: this.state.modifiers.protestChanceModifier / 5, refusals: this.state.electionRefusals, resentment: refusalResentment(this.state),
    });
    const events = [
      ...recruits.map((id) => `${this.state.citizenProfiles[id].name} left to join the rebels in the jungle`),
      ...returning.map((rebel) => `${rebel.profile.name} gave up the rebellion and came home`),
      ...(captured ? [`Soldiers and police captured ${captured} rebel(s)`] : []),
      ...(developing.strikeStarted ? ["A general strike has begun: output falls for two months"] : []),
      ...developing.warnings.map((warning) => warning.replace(/\.$/, "")),
    ];
    if (!events.length && !developing.coupStruck && developing.unrest.protest === this.state.unrest.protest && developing.unrest.coup === this.state.unrest.coup
      && developing.unrest.strikeUntil === this.state.unrest.strikeUntil) return;
    const { money } = this.state;
    const modifiers = this.effectiveModifiers(this.state.activeEdicts, developing.unrest, month);
    this.update({
      citizenIds, citizenProfiles, citizenWorkplaces, citizenSchools, population: citizenIds.length, rebelBand: band, rebels: band.length, unrest: developing.unrest,
      ...calculate(this.state.placed, citizenIds.length, this.state.educated, modifiers, money, this.state.superpowers, month, citizenIds.length - this.state.prisoners.length,
        this.state.employmentMode === "individual" ? employmentStaffing({ ...this.state, citizenIds, citizenWorkplaces, modifiers }) : undefined, buildingWorkerSkill({ ...this.state, citizenIds, citizenProfiles, citizenWorkplaces }),
        foodOnHand({ ...this.state, citizenIds }), tierBonuses({ ...this.state, citizenIds, citizenProfiles, citizenWorkplaces })),
      ...(events.length ? { notice: `${events.join(". ")}.` } : {}),
    });
  }

  /** Ends a battle that has run its course, or begins one if someone has cause to attack. */
  private advanceBattles(invader: Superpower | null) {
    if (!personalPolitics(this.state) || this.state.gameOver) return;
    const month = currentMonthIndex(this.state);
    if (this.state.battle && month >= this.state.battle.startedAt + battleMonths) this.settleBattle(this.state.battle);
    if (this.state.battle || this.state.gameOver) return;
    const battle = invader ? landing(this.state, month, invader)
      : this.state.unrest.coup >= 100 ? coupAttempt(this.state, month)
      : month >= this.state.nextRaidAt ? rebelAttack(this.state, month) : null;
    if (!battle) return;
    const notice = battleNotice(battle, this.state);
    this.update({ battle, notice, ...(battle.kind === "raid" ? {} : { policyLog: recordPolicy(this.state.policyLog, month, notice) }) });
  }

  private settleBattle(battle: Battle) {
    const month = currentMonthIndex(this.state);
    const rebellion = battle.kind === "raid" || battle.kind === "overthrow";
    const band = new Set(this.state.rebelBand.map((rebel) => rebel.citizenId));
    // An attack fails if an amnesty has since talked half the rebels out of it.
    const won = battle.attackersWin && (!rebellion || battle.attackers.filter((id) => band.has(id)).length * 2 >= battle.attackers.length);
    const fallen = new Set(battle.fallen);
    const residents = new Set(this.state.citizenIds);
    const rebelsLost = this.state.rebelBand.filter((rebel) => fallen.has(rebel.citizenId)).length;
    const lost = battle.fallen.filter((id) => residents.has(id));
    // Mutineers who survive a failed coup take to the jungle.
    const fled = battle.kind === "coup" && !won ? battle.attackers.filter((id) => residents.has(id) && !fallen.has(id)) : [];
    const gone = new Set([...lost, ...fled]);
    const rebelBand = [...this.state.rebelBand.filter((rebel) => !fallen.has(rebel.citizenId)),
      ...fled.map((citizenId) => ({ citizenId, joinedAt: month, profile: this.state.citizenProfiles[citizenId], approvalAtJoin: Math.round(this.state.approval) }))];
    const loot = battle.kind === "raid" && won ? raidLoot(battle.attackers.length, this.state.military, this.state.money) : 0;
    if (loot) this.note("raids", -loot);
    const citizenIds = this.state.citizenIds.filter((id) => !gone.has(id));
    const gameOver = won ? defeatText(battle) : null;
    const notice = gameOver ?? [
      won ? `The rebels got away with $${loot.toLocaleString()}` : victoryText(battle),
      rebelsLost ? `${rebelsLost} ${rebelsLost === 1 ? "rebel" : "rebels"} fell` : "",
      lost.length ? `${lost.length} ${lost.length === 1 ? "soldier" : "soldiers"} fell` : "",
      fled.length ? `${fled.length} fled to the rebels` : "",
    ].filter(Boolean).join(". ") + ".";
    this.update({
      battle: null, citizenIds, population: citizenIds.length, rebelBand, rebels: rebelBand.length, money: this.state.money - loot,
      nextRaidAt: month + (battle.kind === "overthrow" ? 12 : lullMonths),
      ...(battle.kind === "coup" ? { unrest: { ...this.state.unrest, coup: 0 } } : {}),
      // Beaten marines need another half-year before they try again.
      ...(battle.power && this.state.gunboats[battle.power] !== null ? { gunboats: { ...this.state.gunboats, [battle.power]: month } } : {}),
    });
    this.update({
      ...this.simulate(), notice, gameOver: gameOver ?? this.state.gameOver, paused: Boolean(gameOver) || this.state.paused,
      ...(battle.kind === "raid" ? {} : { policyLog: recordPolicy(this.state.policyLog, month, notice) }),
    });
  }

  /** How far the current month has run, 0–1. */
  get monthFraction() {
    return Math.min(1, this.elapsed / monthSeconds);
  }

  /** The most disgruntled march on the palace while workers talk of, or hold, a general strike. */
  private advanceMarches() {
    if (this.state.gameOver) return;
    const marchers = chooseMarchers(this.state, currentMonthIndex(this.state));
    const before = this.state.marchers;
    if (marchers.length === before.length && marchers.every((id, index) => id === before[index])) return;
    const striking = this.state.unrest.strikeUntil !== null && this.state.unrest.strikeUntil > currentMonthIndex(this.state);
    this.update({
      marchers,
      ...(marchers.length && !before.length ? { notice: `${marchers.length} disgruntled citizen(s) are ${striking ? "on strike and marching" : "demonstrating"} outside the palace.` }
        : !marchers.length && before.length ? { notice: "The protesters have gone home from the palace." } : {}),
    });
  }

  /** Unhappy households without a job or home of their own may leave (at most two a month). */
  private advanceEmigration() {
    if (this.state.housingMode !== "market" || this.state.gameOver || !this.state.lastMigration) return;
    const leaving = emigratingHouseholds(this.state, currentMonthIndex(this.state)).slice(0, 2);
    if (!leaving.length) return;
    const gone = new Set(leaving.flat());
    const citizenIds = this.state.citizenIds.filter((id) => !gone.has(id));
    const names = leaving.map((group) => this.state.citizenProfiles[group[0]].name.split(" ").slice(1).join(" "));
    this.update({
      citizenIds, population: citizenIds.length,
      // Who left, so the scene can walk them down to the Dock instead of having them vanish.
      lastMigration: { ...this.state.lastMigration, departures: gone.size, emigrants: [...gone] },
      ...this.simulate(this.state.placed, citizenIds.length),
      notice: `${gone.size} unhappy resident(s) left the island (${names.map((name) => `the ${name}s`).join(", ")}), citing no work, no proper home or needs left unmet.`,
    });
  }

  /** Monthly births, marriages and deaths on family islands. */
  private advanceLifeMonth() {
    if (this.state.lifeMode !== "families" || this.state.gameOver) return;
    const month = currentMonthIndex(this.state);
    const life = advanceLife(this.state, month, {
      freeHousing: this.state.housing - this.state.population,
      birthMultiplier: this.state.modifiers.populationGrowthMultiplier * (1 + 0.5 * careCoverage(this.state, "maternity")),
      deathMultiplier: 1 - 0.5 * careCoverage(this.state, "elder"),
      nextId: () => this.nextCitizenId++,
      createChild: (id, [mother, father]) => createChildProfile(id, month, [mother, father], this.state.citizenProfiles[father].name),
    });
    if (!life.born.length && !life.died.length && !life.married.length) return;
    const name = (id: number) => (life.citizenProfiles[id] ?? this.state.citizenProfiles[id]).name;
    const events = [
      ...life.died.map((id) => `${name(id)} died at ${citizenAge(this.state.citizenProfiles[id], month)}`),
      ...life.married.map(([a, b]) => `${name(a)} and ${name(b)} married`),
      ...life.born.map((id) => `${name(id)} was born`),
    ];
    this.update({
      citizenIds: life.citizenIds, citizenProfiles: life.citizenProfiles, population: life.citizenIds.length,
      ...this.simulate(this.state.placed, life.citizenIds.length),
      notice: this.state.paused || this.state.gameOver ? this.state.notice : `${events.join(". ")}.`,
    });
  }

  enableInventoryEconomy(): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (this.state.economyMode === "inventory") return "The inventory economy is already enabled.";
    this.update({
      economyMode: "inventory", inventories: {}, inbound: {}, nextFreighterAt: currentMonthIndex(this.state) + 3, lastFreighter: null, lastTrade: null,
      notice: "Inventory economy enabled. Goods are now stocked, hauled to the Dock and paid for only when freighters buy them.",
    });
    return null;
  }

  enableHousingMarket(): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (this.state.employmentMode !== "individual") return "Enable individual employment first.";
    if (this.state.housingMode === "market") return "Rent and housing choice are already enabled.";
    this.update({
      housingMode: "market",
      notice: "Housing market enabled. Households now pay rent and move to the best home they can afford; others build shacks.",
    });
    return null;
  }

  setHomeMaintenance(buildingId: number, maintenance: MaintenanceMode): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    if (!isHome(building.type) || building.type === "shack") return "Only rented homes have maintenance levels.";
    if (!maintenanceModes.includes(maintenance)) return "Unknown maintenance level.";
    const placed = this.state.placed.map((item) => item.id === buildingId ? { ...item, maintenance } : item);
    this.update({
      placed, ...this.simulate(placed),
      notice: `${maintenanceDetails[maintenance].name}: quality ${maintenanceDetails[maintenance].quality >= 0 ? "+" : ""}${maintenanceDetails[maintenance].quality}, upkeep ×${maintenanceDetails[maintenance].upkeep}.`,
    });
    return null;
  }

  /** One-time cost of modern amenities for a home. */
  amenityCost(buildingId: number): number | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building || !isHome(building.type) || building.type === "shack") return null;
    return Math.ceil(buildings.find((item) => item.id === building.type)!.cost * amenityCostShare * this.state.modifiers.costMultiplier);
  }

  upgradeHomeAmenities(buildingId: number, quotedCost: number): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    const cost = this.amenityCost(buildingId);
    if (cost === null) return "Only rented homes can be upgraded.";
    if (building.underConstruction) return "Upgrade after construction is complete.";
    if (building.amenities) return "This home already has modern amenities.";
    if (cost !== quotedCost) return "The upgrade price changed. Review the new quote.";
    if (this.state.money < cost) return `The upgrade costs $${cost.toLocaleString()}.`;
    const placed = this.state.placed.map((item) => item.id === buildingId ? { ...item, amenities: true as const } : item);
    const money = this.state.money - cost;
    this.note("construction", -cost);
    this.update({
      placed, money, ...this.simulate(placed, this.state.population, money),
      notice: `Modern amenities installed for $${cost.toLocaleString()}: quality +15, upkeep ×1.25.`,
    });
    return null;
  }

  /** Switches a logging camp between clear-cutting and selective harvest. */
  setHarvestMode(buildingId: number, mode: HarvestMode): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    if (building.type !== "logging-camp") return "Only logging camps have harvest modes.";
    if (!harvestModes.includes(mode)) return "Unknown harvest mode.";
    const placed = this.state.placed.map((item) => item.id === buildingId ? { ...item, harvestMode: mode } : item);
    this.update({ placed, ...this.simulate(placed), notice: `Logging camp now uses ${harvestModeDetails[mode].name.toLowerCase()}. ${harvestModeDetails[mode].description}` });
    return null;
  }

  /** Buys a paid industry upgrade for a finished building. */
  buyUpgrade(buildingId: number, upgradeId: string): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    const upgrade = upgradeById(upgradeId);
    if (!upgrade || !upgrade.building.includes(building.type)) return "This upgrade does not fit this building.";
    if (building.underConstruction) return "Upgrade after construction is complete.";
    if (building.upgrades?.includes(upgradeId)) return `The ${upgrade.name} is already installed.`;
    const cost = this.upgradeCost(upgradeId);
    if (this.state.money < cost) return `The ${upgrade.name} costs $${cost.toLocaleString()}.`;
    const placed = this.state.placed.map((item) => item.id === buildingId ? { ...item, upgrades: [...(item.upgrades ?? []), upgradeId] } : item);
    const money = this.state.money - cost;
    this.note("construction", -cost);
    this.update({
      placed, money, ...this.simulate(placed, this.state.population, money),
      notice: `${upgrade.name} installed for $${cost.toLocaleString()}. ${upgrade.description}`,
    });
    return null;
  }

  /** An upgrade's price after cost modifiers. */
  upgradeCost(upgradeId: string): number {
    const upgrade = upgradeById(upgradeId);
    if (!upgrade) throw new Error("Unknown upgrade.");
    return Math.ceil(upgrade.cost * this.state.modifiers.costMultiplier);
  }

  /** Sets a labor building to Sweat shop or Easy-does-it. */
  setWorkConditions(buildingId: number, condition: WorkCondition): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    if (!hasWorkConditions(building.type)) return "This building has no working-conditions setting.";
    if (!workConditions.includes(condition)) return "Unknown working conditions.";
    const placed = this.state.placed.map((item) => item.id === buildingId ? { ...item, workConditions: condition } : item);
    this.update({ placed, ...this.simulate(placed), notice: `${buildings.find((item) => item.id === building.type)!.name} now runs as ${workConditionDetails[condition].name}. ${workConditionDetails[condition].description}` });
    return null;
  }

  /** Changes how a building is run: a station's program, a clinic's care, a power plant's fuel and so on. */
  setBuildingPolicy(buildingId: number, policy: string): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    const options = policySetOf(building)?.options;
    if (!options) return "This building has no policy to set.";
    if (!options.some((option) => option.id === policy)) return "Unknown policy.";
    const { policy: _, ...kept } = building;
    // Letting a condominium changes who works there.
    const { workerLimit: _limit, wage: _wage, ...bare } = kept;
    const rest = building.type === "condominium" ? bare : kept;
    // A different herd starts small.
    const herd = building.type === "ranch" && building.livestock !== undefined && policyOf(building)!.id !== policy ? { livestock: startingLivestock } : {};
    const changed = policy === options[0].id ? { ...rest, ...herd } : { ...rest, ...herd, policy };
    const placed = this.state.placed.map((item) => item.id === buildingId ? changed : item);
    this.update({ placed, ...this.simulate(placed) });
    return null;
  }

  /** Turns the Colonial Fort into a museum, a dungeon or a dig: one of them, for good. */
  developFort(buildingId: number, id: DevelopmentId): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    if (building.type !== "colonial-fort") return "Only the Colonial Fort can be developed.";
    const development = developments[id];
    if (!development) return "Unknown development.";
    if (building.development) return `The fort is already a ${developments[building.development].name.toLowerCase()}.`;
    const cost = Math.ceil(development.cost * this.state.modifiers.costMultiplier);
    if (this.state.money < cost) return `Requires $${cost.toLocaleString()}`;
    const money = this.state.money - cost;
    const placed = this.state.placed.map((item) => item.id === buildingId ? { ...item, development: id } : item);
    this.note("construction", -cost);
    this.update({
      placed, money, slushFund: this.state.slushFund + Math.floor(cost * this.state.modifiers.swissSkimRate),
      ...this.simulate(placed, this.state.population, money), notice: `The Colonial Fort is now a ${development.name.toLowerCase()}.`,
    });
    return null;
  }

  /** Listeners' and readers' fees, and what inmates earn. */
  private collectPolicyIncome() {
    if (this.state.housingMode !== "market" || this.state.gameOver) return;
    const media = mediaIncome(this.state, currentMonthIndex(this.state));
    const labor = this.state.prisoners.filter((entry) => hasPolicy(this.state.placed[entry.buildingIndex], "labor")).length * prisonLabor;
    const auctions = Math.round(policyStrength(this.state, ["colonial-fort"], "auction") * auctionIncome);
    // Admissions at the childhood home can go straight abroad.
    const fund = this.state.modifiers.honest ? 0 : Math.min(Math.max(0, this.state.money), this.state.placed.reduce((sum, building) =>
      sum + (hasPolicy(building, "retirement") ? this.state.tourismReceipts[building.id] ?? 0 : 0), 0));
    if (!media && !labor && !auctions && !fund) return;
    this.note("media", media);
    this.note("buildings", labor + auctions);
    this.note("swiss", -fund);
    const money = this.state.money + media + labor + auctions - fund;
    this.update({ money, slushFund: this.state.slushFund + fund, ...this.simulate(this.state.placed, this.state.population, money) });
  }

  setBankMode(buildingId: number, bankMode: BankMode): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    if (building.type !== "bank") return "Only banks have operating modes.";
    if (!bankModes.includes(bankMode)) return "Unknown bank mode.";
    const placed = this.state.placed.map((item) => item.id === buildingId ? { ...item, bankMode } : item);
    this.update({ placed, ...this.simulate(placed), notice: `Bank now runs ${bankModeDetails[bankMode].name}. ${bankModeDetails[bankMode].description}` });
    return null;
  }

  /** Moves treasury money into El Presidente's Swiss account; needs a staffed bank. Irreversible. */
  transferToSwiss(amount: number): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (this.state.modifiers.honest) return "El Presidente is too honest for a Swiss account.";
    if (!this.state.placed.some((building, index) => building.type === "bank" && !building.underConstruction && this.state.buildingOperation[index] > 0)) return "A staffed bank is needed to wire money abroad.";
    if (!Number.isInteger(amount) || amount <= 0) return "Transfers must be whole dollars.";
    if (amount > this.state.money) return "The treasury does not hold that much.";
    const money = this.state.money - amount;
    this.note("swiss", -amount);
    this.update({
      money, slushFund: this.state.slushFund + amount,
      ...this.simulate(this.state.placed, this.state.population, money),
      notice: `$${amount.toLocaleString()} wired to your Swiss account.`,
      policyLog: recordPolicy(this.state.policyLog, currentMonthIndex(this.state), `Wired $${amount.toLocaleString()} to a Swiss account`),
    });
    return null;
  }

  setServicePrice(buildingId: number, price: number): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    if (!this.state.paidServices || !chargesForVisits(building.type)) return "This building does not charge visitors.";
    if (!Number.isInteger(price) || price < 0 || price > maxServicePrice) return `Prices must be whole dollars from $0 to $${maxServicePrice}.`;
    this.update({
      placed: this.state.placed.map((item) => item.id === buildingId ? { ...item, price } : item),
      notice: `Visits now cost $${price}. Citizens who cannot afford it will look elsewhere.`,
    });
    return null;
  }

  setBuildingRent(buildingId: number, rent: number): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    if (this.state.housingMode !== "market") return "Enable rent and housing choice in the Game menu first.";
    if (!isHome(building.type) || building.type === "shack") return "Only rented homes charge rent.";
    if (!Number.isInteger(rent) || rent < 0 || rent > 30) return "Rent must be a whole number from $0 to $30.";
    this.update({
      placed: this.state.placed.map((item) => item.id === buildingId ? { ...item, rent } : item),
      notice: `Rent set to $${rent} per household per month. Households that cannot afford it will move.`,
    });
    return null;
  }

  /** Households pay their home's rent from their members' savings; the treasury receives what is paid. */
  private collectRent() {
    if (this.state.housingMode !== "market" || this.state.gameOver) return;
    const plans = planCitizenAssignments(this.state);
    const index = new Map(this.state.citizenIds.map((id, position) => [id, position]));
    const groups = housingMarket(this.state)!.groups.map((group) => group.map((resident) => this.state.citizenIds[resident]));
    const profiles = { ...this.state.citizenProfiles };
    let collected = 0;
    for (const group of groups) {
      const home = plans[index.get(group[0])!].home;
      if (home === null || !isHome(this.state.placed[home].type)) continue;
      let due = buildingRent(this.state.placed[home]);
      for (const id of [...group].sort((a, b) => profiles[b].wealth - profiles[a].wealth)) {
        if (due <= 0) break;
        const paid = Math.min(due, profiles[id].wealth);
        if (paid <= 0) continue;
        profiles[id] = { ...profiles[id], wealth: profiles[id].wealth - paid };
        due -= paid;
        collected += paid;
      }
    }
    const money = this.state.money + collected;
    this.note("rent", collected);
    this.update({ citizenProfiles: profiles, money, lastRent: collected, ...this.simulate(this.state.placed, this.state.population, money) });
  }

  setBuildingImportInputs(buildingId: number, importInputs: boolean): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    if (!isFactory(building.type)) return "Only factories import inputs.";
    if (Boolean(building.importInputs) === importInputs) return null;
    this.update({
      placed: this.state.placed.map((item) => item.id === buildingId ? { ...item, importInputs } : item),
      notice: importInputs
        ? "Missing inputs will be bought abroad at an estimated 25% markup: gold by monthly air cargo, everything by Dock freighter."
        : "Imports stopped. The factory will use only island-grown inputs.",
    });
    return null;
  }

  setConstructionPriority(buildingId: number, priority: boolean): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    const site = this.state.constructionSites.find((entry) => entry.buildingId === buildingId);
    if (!site) return "This building is not under construction.";
    if (site.priority === priority) return null;
    const name = this.buildingName(buildingId);
    this.update({
      constructionSites: this.state.constructionSites.map((entry) => entry === site ? { ...entry, priority } : entry),
      notice: priority ? `${name} moved to the front of the construction queue.` : `${name} returned to normal construction priority.`,
    });
    return null;
  }

  cancelConstruction(buildingId: number): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    const site = this.state.constructionSites.find((entry) => entry.buildingId === buildingId);
    if (!site || site.demolition) return "This building is not under construction.";
    const refund = constructionRefund(site);
    this.removeBuildings(new Set([buildingId]), `${this.buildingName(buildingId)} construction cancelled; $${refund.toLocaleString()} of unspent funds refunded.`, refund);
    return null;
  }

  private buildingName(buildingId: number) {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) throw new Error("Cannot name a missing building.");
    return buildings.find((item) => item.id === building.type)!.name;
  }

  /** Applies `months` of crew labor to queued sites and completes any that finish; `all` of them at once by a cheat. */
  private advanceConstruction(months: number, all = false) {
    if (!(months > 0 || all) || this.state.gameOver) return;
    if (!all) this.tidyRubble();
    if (!this.state.constructionSites.length) return;
    const crews = constructionCrews(this.state);
    if (!crews.rates.size && !all) return;
    let sites = this.state.constructionSites.map((site) => {
      if (all) return { ...site, progress: constructionTotal(site) };
      const rate = crews.rates.get(site.buildingId);
      return rate === undefined ? site : advanceSite(site, rate, crews.baseRates.get(site.buildingId)!, months);
    });
    const cleared = sites.flatMap((site) => (site.shacks ?? []).filter((shack) => site.progress >= shack.until).map((shack) => shack.buildingId));
    if (cleared.length) {
      // Shacks on the lot come down one by one before the ground is leveled.
      this.update({ constructionSites: sites });
      this.removeDemolished(cleared);
      sites = this.state.constructionSites;
    }
    const done = sites.filter((site) => site.progress >= constructionTotal(site));
    const finished = new Set(done.filter((site) => !site.demolition).map((site) => site.buildingId));
    const razed = done.filter((site) => site.demolition && !site.tidying).map((site) => site.buildingId);
    const tidied = done.filter((site) => site.tidying).map((site) => site.buildingId);
    const remaining = sites.filter((site) => !finished.has(site.buildingId));
    if (!finished.size) {
      this.update({ constructionSites: remaining });
      if (razed.length) this.removeDemolished(razed);
      if (tidied.length) this.removeBuildings(new Set(tidied), this.state.notice);
      return;
    }
    const names = [...finished].map((id) => this.buildingName(id));
    const placed = this.state.placed.map((building) => {
      if (!finished.has(building.id)) return building;
      const { underConstruction: _, ...complete } = building;
      // A finished farm sows its fields, which then grow from bare soil.
      return complete.type === "farm" && this.state.cropMode === "growing" ? { ...complete, ...sowFields(currentMonthIndex(this.state)) } : complete;
    });
    this.update({
      placed, constructionSites: remaining,
      ...this.simulate(placed, this.state.population),
      notice: `${names.join(", ")} ${names.length === 1 ? "is" : "are"} complete and ready for workers.`,
    });
    if (razed.length) this.removeDemolished(razed);
    if (tidied.length) this.removeBuildings(new Set(tidied), this.state.notice);
  }

  /** Construction offices with nothing to build send their crews to clear the nearest rubble. */
  private tidyRubble() {
    const { placed, constructionSites, constructionMode, buildingOperation, unreachableBuildings } = this.state;
    if (constructionMode !== "sites") return;
    const blocked = new Set(unreachableBuildings);
    if (constructionSites.some((site) => !blocked.has(site.buildingId))) return;
    const offices = placed.filter((building, index) => building.type === "construction-office" && isBuilt(building) && buildingOperation[index] > 0);
    const heaps = offices.length ? placed.filter((building) => building.type === "rubble" && !building.demolishing && !blocked.has(building.id)) : [];
    const chosen = new Set<number>();
    for (const office of offices) {
      const nearest = heaps.filter((heap) => !chosen.has(heap.id))
        .sort((a, b) => Math.hypot(a.x - office.x, a.z - office.z) - Math.hypot(b.x - office.x, b.z - office.z) || a.id - b.id)[0];
      if (nearest) chosen.add(nearest.id);
    }
    if (!chosen.size) return;
    this.update({
      placed: placed.map((item) => chosen.has(item.id) ? { ...item, demolishing: true } : item),
      constructionSites: [...constructionSites, ...[...chosen].map((buildingId): ConstructionSite => ({
        buildingId, cost: 0, clearing: 0, preparation: 0, structure: demolitionPoints("rubble"),
        progress: 0, priority: false, placedAt: currentMonthIndex(this.state), demolition: true, tidying: true,
      }))],
    });
  }

  completeCitizenWork(citizenId: number, buildingIndex: number): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (this.state.paused) return "Resume the game to complete a work shift.";
    const reason = workAttendanceBlock(this.state, citizenId, buildingIndex);
    if (reason) return reason;
    const profile = this.state.citizenProfiles[citizenId];
    const profession = this.state.placed[buildingIndex].type;
    const months = lifeRoll(currentMonthIndex(this.state), citizenId, 811) < classroomChance(this.state, citizenId) + upgradeExperience(this.state.placed[buildingIndex]) - 1 ? 2 : 1;
    this.update({
      citizenProfiles: { ...this.state.citizenProfiles, [citizenId]: {
        ...profile, lastWorkedAt: currentMonthIndex(this.state),
        experience: { ...profile.experience, [profession]: (profile.experience[profession] ?? 0) + months },
      } },
    });
    return null;
  }

  enableSchoolAttendance(): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (this.state.employmentMode !== "individual") return "Enable individual employment first.";
    if (this.state.schoolingMode === "attendance") return "School attendance is already enabled.";
    this.update({
      schoolingMode: "attendance", educationProgress: { highSchool: 0, college: 0 },
      notice: "School attendance enabled. Unemployed adults enroll for better-paying educated vacancies; only completed visits advance learning.",
    });
    return null;
  }

  completeSchoolAttendance(citizenId: number, buildingIndex: number): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (this.state.paused) return "Resume the game to complete school attendance.";
    const reason = schoolAttendanceBlock(this.state, citizenId, buildingIndex);
    if (reason) return reason;
    const course = schoolCourse(this.state.placed[buildingIndex].type);
    if (!course) throw new Error("Validated attendance has no school course.");
    const profile = this.state.citizenProfiles[citizenId];
    const learning = { ...(profile.learning ?? { highSchool: 0, college: 0, lastAttendedAt: null }) };
    const key = course === "high-school" ? "highSchool" : "college";
    learning[key] += this.state.buildingOperation[buildingIndex] * this.state.buildingSeniority[buildingIndex] * this.state.modifiers.educationMultiplier
      * monthsStudied(profile.learning, currentMonthIndex(this.state)) / courseMonths[course];
    learning.lastAttendedAt = currentMonthIndex(this.state);
    const graduated = learning[key] >= 1 - 1e-9;
    if (graduated) learning[key] = 0;
    const needs = this.state.citizenNeeds[citizenId];
    const cadet = graduated && hasPolicy(this.state.placed[buildingIndex], "military");
    const experience = cadet ? { ...profile.experience, ...Object.fromEntries((["palace", "guard-station", "army-base", "armory"] as const)
      .map((type) => [type, Math.max(cadetExperience, profile.experience[type] ?? 0)])) } : profile.experience;
    this.update({
      ...(hasPolicy(this.state.placed[buildingIndex], "parochial") ? { citizenNeeds: { ...this.state.citizenNeeds, [citizenId]: {
        ...needs, levels: { ...needs.levels, religion: Math.min(100, needs.levels.religion + 10) } } } } : {}),
      citizenProfiles: { ...this.state.citizenProfiles, [citizenId]: { ...profile, learning, experience, education: graduated ? course : profile.education } },
      ...(graduated ? { notice: `${profile.name} graduated from ${course === "high-school" ? "high school" : "college"}.` } : {}),
    });
    return null;
  }

  recruitmentUnavailableReason(buildingId: number): string | null {
    if (this.state.employmentMode !== "individual") return "Enable individual employment in the Game menu first.";
    if (this.state.gameOver) return this.state.gameOver;
    const building = this.state.placed.find((building) => building.id === buildingId);
    if (!building) return "This workplace no longer exists.";
    if (building.underConstruction) return "Recruit after construction is complete.";
    const education = effectOf(building).education;
    if (!education) return "This workplace does not require educated workers.";
    if (this.state.modifiers.closedBuildingTypes.includes(building.type)) return "This workplace is closed by edict.";
    if (!this.state.placed.some((site) => site.type === "dock" && isBuilt(site) && !this.state.modifiers.closedBuildingTypes.includes("dock"))) return "Build an open Dock for overseas arrivals.";
    const workers = this.state.citizenIds.filter((id) => this.state.citizenWorkplaces[id] === buildingId).length;
    const incoming = this.state.recruitmentOrders.filter((order) => order.buildingId === buildingId).length;
    const limit = building.workerLimit ?? definitionOf(building).jobs;
    if (workers + incoming >= limit) return "No open vacancy remains after current staff and incoming recruits.";
    const cost = overseasRecruitmentCost(education, this.state.overseasHires);
    if (!Number.isSafeInteger(cost)) return "The recruitment fee exceeds the supported amount.";
    if (this.state.money < cost) return `Recruitment requires $${cost.toLocaleString()}.`;
    return null;
  }

  recruitEducatedWorker(buildingId: number, quotedCost: number): string | null {
    const reason = this.recruitmentUnavailableReason(buildingId);
    if (reason) return reason;
    const building = this.state.placed.find((building) => building.id === buildingId)!;
    const education = effectOf(building).education;
    if (!education) throw new Error("Validated recruitment has no required qualification.");
    const cost = overseasRecruitmentCost(education, this.state.overseasHires);
    if (quotedCost !== cost) return "The recruitment fee changed. Review the new quote before confirming.";
    const requestedAt = currentMonthIndex(this.state);
    const money = this.state.money - cost;
    this.note("recruitment", -cost);
    this.update({
      money, overseasHires: this.state.overseasHires + 1,
      recruitmentOrders: [...this.state.recruitmentOrders, {
        id: this.state.overseasHires + 1, buildingId, buildingType: building.type,
        education, cost, requestedAt, arrivesAt: requestedAt + 1,
      }],
      ...this.simulate(this.state.placed, this.state.population, money),
      notice: `Overseas ${education === "college" ? "college" : "high-school"} worker recruited for $${cost.toLocaleString()}. Arrival is queued for next month at an open Dock.`,
    });
    return null;
  }

  setBuildingWorkerLimit(buildingId: number, limit: number): string | null {
    const building = this.state.placed.find((building) => building.id === buildingId);
    if (!building) return "This workplace no longer exists.";
    if (this.state.employmentMode !== "individual") return "Enable individual employment in the Game menu first.";
    if (this.state.gameOver) return this.state.gameOver;
    const jobs = definitionOf(building).jobs;
    if (!jobs) return "This building has no employees.";
    if (!Number.isInteger(limit) || limit < 0 || limit > jobs) return `Open job slots must be a whole number from 0 to ${jobs}.`;
    const assigned = this.state.citizenIds.filter((id) => this.state.citizenWorkplaces[id] === buildingId).length;
    if (limit < assigned) return "Dismiss employees before closing their occupied slots.";
    this.update({
      placed: this.state.placed.map((item) => item.id === buildingId ? { ...item, workerLimit: limit } : item),
      notice: `${limit} of ${jobs} job slots are open. Closing vacant slots does not dismiss existing workers.`,
    });
    return null;
  }

  dismissCitizenWorker(citizenId: number, buildingId: number, closeSlot = false): string | null {
    if (this.state.employmentMode !== "individual") return "Enable individual employment in the Game menu first.";
    if (this.state.gameOver) return this.state.gameOver;
    const building = this.state.placed.find((building) => building.id === buildingId);
    if (!building) return "This workplace no longer exists.";
    if (!this.state.citizenIds.includes(citizenId) || this.state.citizenWorkplaces[citizenId] !== buildingId) return "This citizen no longer works at this building.";
    const limit = building.workerLimit ?? definitionOf(building).jobs;
    this.update({
      citizenWorkplaces: { ...this.state.citizenWorkplaces, [citizenId]: null },
      citizenProfiles: { ...this.state.citizenProfiles, [citizenId]: { ...this.state.citizenProfiles[citizenId], draft: undefined } },
      employmentDismissals: [...this.state.employmentDismissals, {
        citizenId, buildingId, buildingType: building.type, reapplyAt: currentMonthIndex(this.state) + 24,
      }],
      ...(closeSlot ? { placed: this.state.placed.map((item) => item.id === buildingId ? { ...item, workerLimit: limit - 1 } : item) } : {}),
      notice: `${this.state.citizenProfiles[citizenId].name} dismissed; cannot reapply here for two years.${closeSlot ? " The vacant slot is closed." : " Other qualified citizens can apply."}`,
    });
    return null;
  }

  /** Residents who need a shack: homeless under capacity housing, or unable to afford any home with room. */
  shelterShortfall(): number {
    return shelterShortfall(this.state, planCitizenAssignments(this.state).map((plan) => plan.home));
  }

  addShack(x: number, z: number): boolean {
    if (this.shelterShortfall() <= 0) return false;
    const placed = [...this.state.placed, { id: this.nextBuildingId++, type: "shack" as const, x, z }];
    this.update({ placed, ...this.simulate(placed, this.state.population) });
    return true;
  }

  select(type: BuildingType | null) {
    this.update({ selected: type, placementSurvey: null, placementRotation: type ? this.state.placementRotations[type] ?? 0 : this.state.placementRotation, inspectedBuilding: null, inspectedCitizen: null, inspectedTourist: null, targetingEdict: null, notice: type ? `Place a ${buildings.find((item) => item.id === type)!.name} on level land. Esc cancels.` : "Placement cancelled." });
  }

  inspectBuilding(index: number | null) {
    if (index !== null && !this.state.placed[index]) throw new Error("Cannot inspect a missing building.");
    this.update({ inspectedBuilding: index, inspectedCitizen: null, inspectedTourist: null, selected: null, targetingEdict: null });
  }

  /** Allied powers whose base has not been built yet (the scene finds a site). */
  pendingAllyBases(): Superpower[] {
    return alliances(this.state).filter((power) => !this.state.placed.some((building) => building.ally === power));
  }

  /** Stations an allied army base at a site the scene chose; free, finished and foreign-staffed. */
  placeAllyBase(ally: Superpower, x: number, z: number, rotation: Rotation = 0): string | null {
    if (!this.pendingAllyBases().includes(ally)) return "No alliance is waiting for a base.";
    const base: WorldBuilding = { id: this.nextBuildingId++, type: "army-base", x, z, rotation, ally };
    const placed = [...this.state.placed, base];
    this.update({
      placed, ...this.simulate(placed),
      notice: `A ${superpowerNames[ally]} base has opened on the island. Its soldiers count toward your military, but nationalists resent it.`,
      policyLog: recordPolicy(this.state.policyLog, currentMonthIndex(this.state), `${superpowerNames[ally]} base opened`),
    });
    return null;
  }

  demolitionUnavailableReason(buildingId: number): string | null {
    const building = this.state.placed.find((item) => item.id === buildingId);
    if (!building) return "This building no longer exists.";
    if (this.state.gameOver) return this.state.gameOver;
    if (building.ally) return `The ${superpowerNames[building.ally]} base is foreign territory under the alliance.`;
    if (building.type === "palace") return "The palace cannot be demolished.";
    const successor = shacksMakingWay(this.state.constructionSites).get(buildingId);
    if (successor !== undefined) return `Making way for the new ${this.buildingName(successor)}.`;
    const definition = buildings.find((item) => item.id === building.type)!;
    return definition.landmark ? `The ${definition.name} is a protected historic landmark.` : null;
  }

  demolishBuilding(buildingId: number): string | null {
    const error = this.demolitionUnavailableReason(buildingId);
    if (error) return error;
    const building = this.state.placed.find((item) => item.id === buildingId)!;
    if (building.underConstruction) return this.cancelConstruction(buildingId);
    if (building.demolishing) return "Construction workers are already taking this building down.";
    // With construction crews, demolition is a job in the construction queue; roads and plants are lifted at once.
    if (this.state.constructionMode === "sites" && building.type !== "road" && !isPlant(building.type)) {
      const name = buildings.find((item) => item.id === building.type)!.name;
      const site: ConstructionSite = {
        buildingId, cost: 0, clearing: 0, preparation: 0, structure: demolitionPoints(building.type, building.rotation),
        progress: 0, priority: false, placedAt: currentMonthIndex(this.state), demolition: true, wait: demolitionWait,
      };
      this.update({
        placed: this.state.placed.map((item) => item.id === buildingId ? { ...item, demolishing: true } : item),
        constructionSites: [...this.state.constructionSites, site],
        notice: `${name} marked for demolition.`,
      });
      return null;
    }
    this.removeDemolished([buildingId]);
    return null;
  }

  /** Stops a demolition the crew has not started; the building stays as it is. */
  cancelDemolition(buildingId: number): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    const site = this.state.constructionSites.find((entry) => entry.buildingId === buildingId);
    if (!site?.demolition) return "This building is not being demolished.";
    if (site.progress > 0) return "Builders have already started taking it down.";
    this.update({
      placed: this.state.placed.map((item) => {
        if (item.id !== buildingId) return item;
        const { demolishing: _, ...rest } = item;
        return rest;
      }),
      constructionSites: this.state.constructionSites.filter((entry) => entry !== site),
      notice: `Demolition of the ${this.buildingName(buildingId)} called off.`,
    });
    return null;
  }

  /** Removes demolished buildings, evicting anyone who still lived in them. */
  private removeDemolished(ids: readonly number[]) {
    const month = currentMonthIndex(this.state);
    const evicted = ids.flatMap((id) => this.residentsOf(id));
    const names = ids.map((id) => this.buildingName(id));
    if (evicted.length) this.update({
      evictions: [...this.state.evictions.filter((entry) => !evicted.includes(entry.citizenId)), ...evicted.map((citizenId) => ({ citizenId, month }))],
    });
    const what = names.every((name) => name === "Shack Rubble") ? (names.length === 1 ? "Rubble cleared; the lot is free to build on." : `${names.length} rubble heaps cleared.`)
      : `${names.join(", ")} demolished`;
    this.removeBuildings(new Set(ids), evicted.length
      ? `${what}; ${evicted.length} resident${evicted.length === 1 ? " was" : "s were"} evicted and will look for another home or build a shack.`
      : what.endsWith(".") ? what : `${what}. No construction refund.`);
  }

  /** Citizens who live in a building now (evicted if it is demolished). */
  residentsOf(buildingId: number): number[] {
    const index = this.state.placed.findIndex((item) => item.id === buildingId);
    if (index < 0 || !isHome(this.state.placed[index].type)) return [];
    return planCitizenAssignments(this.state).flatMap((plan, resident) => plan.home === index ? [this.state.citizenIds[resident]] : []);
  }

  /**
   * Empty shacks are marked vacant; one that stays empty for a year collapses into rubble,
   * which houses nobody until it is cleared. Old evictions are forgotten.
   */
  private advanceShacks() {
    if (this.state.gameOver) return;
    const month = currentMonthIndex(this.state);
    const occupied = new Set(planCitizenAssignments(this.state).flatMap((plan) => plan.home === null ? [] : [plan.home]));
    let collapsed = 0;
    let changed = false;
    const placed = this.state.placed.map((building, index): WorldBuilding => {
      // A shack the crew is already taking down is left to them.
      if (building.type !== "shack" || building.demolishing) return building;
      if (occupied.has(index)) {
        if (building.vacantSince === undefined) return building;
        changed = true;
        const { vacantSince: _, ...rest } = building;
        return rest;
      }
      if (building.vacantSince === undefined) {
        changed = true;
        return { ...building, vacantSince: month };
      }
      if (month - building.vacantSince < shackCollapseMonths) return building;
      changed = true;
      collapsed++;
      return { id: building.id, type: "rubble", x: building.x, z: building.z, ...(building.rotation === undefined ? {} : { rotation: building.rotation }) };
    });
    const present = new Set(this.state.citizenIds);
    const evictions = this.state.evictions.filter((entry) => month - entry.month < evictionMonths && present.has(entry.citizenId));
    this.update({
      ...(evictions.length !== this.state.evictions.length ? { evictions } : {}),
      ...(changed ? { placed, ...this.simulate(placed) } : {}),
      ...(collapsed ? { notice: `${collapsed} abandoned shack${collapsed === 1 ? " has" : "s have"} fallen into rubble.` } : {}),
    });
  }

  /** Finishes storm repairs, clears weather that has passed, and brings on or worsens the rest. */
  private advanceWeather() {
    if (this.state.gameOver || this.state.weatherSeed === null) return;
    const month = currentMonthIndex(this.state);
    const before = this.state.weather;
    const passed = before !== null && month >= before.until;
    let weather = before && !passed ? before : passed ? null : newWeather(this.state, month, 1950 * 12);
    let { placed } = this.state;
    if (placed.some((building) => building.repairedAt !== undefined && building.repairedAt <= month)) placed = placed.map((building) => {
      if (building.repairedAt === undefined || building.repairedAt > month) return building;
      const { repairedAt: _, ...rest } = building;
      return rest;
    });
    let notice = weather && weather !== before ? {
      rain: "", drought: "A drought has set in. Crops are withering.", storm: "A tropical storm is blowing in.", hurricane: "A hurricane will reach the island next month!",
    }[weather.kind] : passed && before.kind === "drought" ? "The drought has broken." : "";
    if (weather?.kind === "hurricane" && weather === before && month === weather.startsAt) notice = "The hurricane is here!";
    let repairs = 0;
    // The wind builds for a month before it does its worst.
    if (weather && (weather.kind === "storm" || weather.kind === "hurricane") && !weather.struck && month > weather.startsAt) {
      const { kind } = weather;
      weather = { ...weather, struck: true };
      const { shacks, farms, damaged } = stormDamage(placed, kind, this.state.weatherSeed, month);
      const builders = placed.some((building, index) => building.type === "construction-office" && (this.state.buildingOperation[index] ?? 0) > 0);
      const flattened = new Set(shacks);
      const lost = new Set(farms);
      const broken = new Set(damaged);
      placed = placed.map((building): WorldBuilding => {
        if (flattened.has(building.id)) return { id: building.id, type: "rubble", x: building.x, z: building.z, ...(building.rotation === undefined ? {} : { rotation: building.rotation }) };
        if (lost.has(building.id)) return { ...building, ...sowFields(month) };
        if (!broken.has(building.id)) return building;
        repairs += repairCost(buildings.find((item) => item.id === building.type)!.cost);
        return { ...building, repairedAt: month + (builders ? repairMonths / 2 : repairMonths) };
      });
      const count = (ids: number[], one: string, many: string) => ids.length ? [`${ids.length} ${ids.length === 1 ? one : many}`] : [];
      const toll = [...count(shacks, "shack flattened", "shacks flattened"), ...count(farms, "farm's crop lost", "farms' crops lost"), ...count(damaged, "building damaged", "buildings damaged")];
      notice = toll.length ? `The ${kind === "storm" ? "storm" : "hurricane"} hit hard: ${toll.join(", ")}.${repairs ? ` Repairs cost $${repairs.toLocaleString()}.` : ""}` : `The ${kind === "storm" ? "storm" : "hurricane"} did no damage.`;
      if (repairs) this.note("storms", -repairs);
    }
    if (weather === before && placed === this.state.placed && month !== weather?.startsAt) return;
    const rough = weather && (weather.kind === "storm" || weather.kind === "hurricane");
    this.update({
      weather, placed, money: this.state.money - repairs,
      // Ships wait out the wind in port.
      ...(rough ? { nextFreighterAt: Math.max(this.state.nextFreighterAt, weather!.until) } : {}),
    });
    this.update({ ...this.simulate(placed, this.state.population, this.state.money, this.state.educated, this.effectiveModifiers()), ...(notice ? { notice } : {}) });
  }

  private removeBuildings(ids: ReadonlySet<number>, notice: string, constructionRefund = 0) {
    const placed = this.state.placed.filter((item) => !ids.has(item.id));
    const constructionSites = this.state.constructionSites.filter((site) => !ids.has(site.buildingId)).map((site) => {
      if (!site.shacks?.some((shack) => ids.has(shack.buildingId))) return site;
      const { shacks, ...rest } = site;
      const left = shacks.filter((shack) => !ids.has(shack.buildingId));
      return left.length ? { ...rest, shacks: left } : rest;
    });
    // Goods stocked in a removed building are lost with it.
    const inventories = Object.fromEntries(Object.entries(this.state.inventories).filter(([id]) => !ids.has(Number(id))));
    const inbound = Object.fromEntries(Object.entries(this.state.inbound).filter(([id]) => !ids.has(Number(id))));
    const remap = buildingIndexRemap(this.state.placed, placed);
    const cancelled = this.state.citizenOrders.filter((order) => remap(order.source) === null
      || (order.destination !== null && remap(order.destination) === null));
    const refund = cancelled.reduce((sum, order) => sum + order.cost, 0);
    const citizenOrders = this.state.citizenOrders.flatMap((order) => {
      const source = remap(order.source);
      const destination = remap(order.destination);
      return source === null || (order.destination !== null && destination === null)
        ? [] : [{ ...order, source, destination }];
    });
    const released = this.state.prisoners.filter((entry) => remap(entry.buildingIndex) === null).length;
    const prisoners = this.state.prisoners.flatMap((entry) => {
      const buildingIndex = remap(entry.buildingIndex);
      return buildingIndex === null ? [] : [{ ...entry, buildingIndex }];
    });
    const citizenNeeds = Object.fromEntries(this.state.citizenIds.map((id) => {
      const needs = this.state.citizenNeeds[id];
      return [id, {
        ...needs,
        lastVisits: Object.fromEntries(Object.entries(needs.lastVisits).map(([need, visit]) =>
          [need, { ...visit, buildingIndex: remap(visit.buildingIndex) }])),
      }];
    }));
    const citizenServiceUsage: Record<number, number> = {};
    for (const [index, count] of Object.entries(this.state.citizenServiceUsage)) {
      const nextIndex = remap(Number(index));
      if (nextIndex !== null) citizenServiceUsage[nextIndex] = count;
    }
    const money = this.state.money + refund + constructionRefund;
    this.note("edicts", refund);
    this.note("construction", constructionRefund);
    this.update({
      placed, prisoners, citizenOrders, citizenNeeds, citizenServiceUsage, money, constructionSites, inventories, inbound,
      inspectedBuilding: remap(this.state.inspectedBuilding),
      ...calculate(placed, this.state.population, this.state.educated, this.state.modifiers, money,
        this.state.superpowers, currentMonthIndex(this.state), this.state.population - prisoners.length),
      notice: `${notice}${released ? ` ${released} detainee(s) released.` : ""}${cancelled.length ? ` ${cancelled.length} security order(s) cancelled; $${refund} refunded.` : ""}`,
    });
  }

  inspectCitizen(citizenId: number | null) {
    if (citizenId !== null && !this.state.citizenIds.includes(citizenId)) throw new Error("Cannot inspect a missing citizen.");
    this.update({ inspectedCitizen: citizenId, inspectedBuilding: null, inspectedTourist: null, selected: null, targetingEdict: null });
  }

  setOverlay(overlay: OverlayId | null) {
    if (overlay !== this.state.overlay) this.update({ overlay });
  }

  /** Shows (or hides, with null) a colored rating arrow over every citizen for one factor. */
  setCitizenRating(rating: CitizenRatingId | null) {
    if (rating !== this.state.citizenRating) this.update({ citizenRating: rating });
  }

  inspectTourist(touristId: number | null) {
    if (touristId !== null && !this.state.visitors.some((tourist) => tourist.id === touristId)) throw new Error("Cannot inspect a tourist who has left.");
    this.update({ inspectedTourist: touristId, inspectedCitizen: null, inspectedBuilding: null, selected: null, targetingEdict: null });
  }

  setBuildingCrop(index: number, crop: FarmCrop) {
    const building = this.state.placed[index];
    if (!building || building.type !== "farm") throw new Error("Cannot set a crop on a non-farm building.");
    // Surveyed farms must replant: the new crop produces nothing for a few months. One still being built has nothing sown.
    const replant = !building.underConstruction && building.soil !== undefined && building.crop !== crop;
    const readyAt = currentMonthIndex(this.state) + cropChangeMonths;
    const sown = !building.underConstruction && building.crop !== crop ? { sownAt: currentMonthIndex(this.state) } : {};
    const placed = this.state.placed.map((item, i) => i === index ? { ...item, crop, ...sown, ...(replant ? { cropReadyAt: readyAt } : {}) } : item);
    this.update({
      placed, ...this.simulate(placed, this.state.population),
      notice: replant ? `Farm replanted with ${crop}; the first harvest comes in ${cropChangeMonths} months. Soil suits it ${Math.round((building.soil?.[crop] ?? 0) * 100)}%.` : `Farm crop changed to ${crop}.`,
    });
  }

  setBuildingMineResource(index: number, resource: MineResource) {
    const building = this.state.placed[index];
    if (!building || building.type !== "mine") throw new Error("Cannot set a resource on a non-mine building.");
    if (!mineResources.includes(resource)) throw new Error("Invalid mine resource.");
    const placed = this.state.placed.map((item, i) => i === index ? { ...item, mineResource: resource } : item);
    this.update({ placed, ...this.simulate(placed, this.state.population), notice: `Mine now extracts ${resource}.` });
  }

  setBuildingDressCode(index: number, dressCode: PubDressCode) {
    const building = this.state.placed[index];
    if (!building || building.type !== "pub") throw new Error("Cannot set a dress code on a non-pub building.");
    const placed = this.state.placed.map((item, i) => i === index ? { ...item, dressCode } : item);
    this.update({ placed, ...this.simulate(placed, this.state.population), notice: `Pub dress code changed to ${dressCode === "none" ? "none" : "upscale"}.` });
  }

  setBuildingTableSetting(index: number, tableSetting: RestaurantTableSetting) {
    const building = this.state.placed[index];
    if (!building || building.type !== "restaurant") throw new Error("Cannot set table settings on a non-restaurant building.");
    const placed = this.state.placed.map((item, i) => i === index ? { ...item, tableSetting } : item);
    this.update({ placed, ...this.simulate(placed, this.state.population), notice: `Restaurant now uses ${restaurantTableSettingDetails[tableSetting].name.toLowerCase()}.` });
  }

  setBuildingWorkMode(index: number, workMode: TeamsterWorkMode) {
    const building = this.state.placed[index];
    if (!building || building.type !== "teamsters-office") throw new Error("Cannot set work hours on a non-teamster building.");
    const placed = this.state.placed.map((item, i) => i === index ? { ...item, workMode } : item);
    this.update({ placed, ...this.simulate(placed, this.state.population), notice: `Teamster's Office now works ${teamsterWorkModeDetails[workMode].name.toLowerCase()}.` });
  }

  selectTeamsterWorkMode(workMode: TeamsterWorkMode) {
    this.update({ teamsterWorkMode: workMode });
  }

  rotatePlacement(direction: 1 | -1) {
    const placementRotation = ((this.state.placementRotation + direction + 4) % 4) as Rotation;
    const type = this.state.selected;
    this.update({
      placementRotation,
      ...(type ? { placementRotations: { ...this.state.placementRotations, [type]: placementRotation } } : {}),
    });
  }

  selectRestaurantTableSetting(tableSetting: RestaurantTableSetting) {
    this.update({ restaurantTableSetting: tableSetting });
  }

  selectFarmCrop(crop: FarmCrop) {
    this.update({ farmCrop: crop });
  }

  selectPubDressCode(dressCode: PubDressCode) {
    this.update({ pubDressCode: dressCode });
  }

  selectImmigrationOption(option: ImmigrationOption) {
    this.update({ immigrationOption: option });
  }

  setBuildingImmigrationOption(index: number, option: ImmigrationOption) {
    const building = this.state.placed[index];
    if (!building || building.type !== "immigration-office") throw new Error("Cannot set an immigration policy on a non-immigration office.");
    const placed = this.state.placed.map((item, i) => i === index ? { ...item, immigrationOption: option } : item);
    this.update({ placed, ...this.simulate(placed, this.state.population) });
  }

  private adjustElectionPolitics({ liberty = 0, intellectuals = 0, approval = 0, protest = 0 }: {
    liberty?: number; intellectuals?: number; approval?: number; protest?: number;
  }) {
    this.baseModifiers = {
      ...this.baseModifiers,
      libertyModifier: this.baseModifiers.libertyModifier + liberty,
      approvalModifier: this.baseModifiers.approvalModifier + approval,
      protestChanceModifier: this.baseModifiers.protestChanceModifier + protest,
      factionAdjustments: {
        ...this.baseModifiers.factionAdjustments,
        intellectuals: (this.baseModifiers.factionAdjustments.intellectuals ?? 0) + intellectuals,
      },
    };
  }

  private intimidateElectionOpponent(citizenId: number): Election | null {
    const election = this.state.election;
    if (!election || election.phase === "petition" || election.opponentId !== citizenId) return election;
    this.adjustElectionPolitics({ liberty: -5, intellectuals: -10, approval: -5 });
    return { ...election, intimidated: true };
  }

  respondElection(response: ElectionResponse): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    const election = this.state.election;
    if (!electionDecisionRequired(election) || election === null) return "No election is awaiting a decision.";
    const monthIndex = currentMonthIndex(this.state);
    if (election.phase === "petition") {
      if (response === "hold") {
        this.update({ election: createElectionCampaign(this.state, monthIndex), paused: false, notice: "Election proclaimed. The campaign lasts twelve months." });
        return null;
      }
      if (response !== "refuse") return "Accept or refuse the election petition first.";
      const electionRefusals = this.state.electionRefusals + 1;
      // People who never expected a vote mind less when it is refused.
      const expected = (this.state.modifiers.democracy ?? 50) / 50;
      const mind = (loss: number) => Math.round(loss * expected);
      this.adjustElectionPolitics({ liberty: mind(-10), intellectuals: mind(-10 * electionRefusals), protest: mind(10 * electionRefusals) });
      const superpowers = { ...this.state.superpowers, us: clamp(this.state.superpowers.us - 10 * electionRefusals) };
      const modifiers = this.effectiveModifiers();
      this.update({
        election: null, electionRefusals, nextElectionAt: monthIndex + 24, paused: false, superpowers,
        rebels: personalPolitics(this.state) ? this.state.rebels : this.state.rebels + Math.min(3, electionRefusals - 1),
        ...(personalPolitics(this.state) ? { unrest: { ...this.state.unrest, protest: Math.min(100, this.state.unrest.protest + mind(20 * electionRefusals)) } } : {}),
        ...calculate(this.state.placed, this.state.population, this.state.educated, modifiers, this.state.money, superpowers, monthIndex, this.state.population - this.state.prisoners.length),
        notice: electionRefusals > 1 ? "Election refused again. Until they get a vote, strikes and rebellion will grow." : "Election refused. Liberty, respect and U.S. relations fell until people get their vote.",
        policyLog: recordPolicy(this.state.policyLog, monthIndex, "Refused the election petition"),
      });
      return null;
    }
    if (response !== "fair" && response !== "rig") return "Choose fair or rigged voting for the upcoming ballot.";
    if (response === "rig" && hasCircumstance(this.state, "watchedBallots")) return "Foreign observers are watching the ballot.";
    this.update({
      election: { ...election, conduct: response === "fair" ? "fair" : "rigged" }, paused: false,
      notice: response === "fair" ? "A fair ballot will be held next month." : "The ballot will be rigged. Fraud cannot guarantee victory and will cause resentment.",
      policyLog: recordPolicy(this.state.policyLog, currentMonthIndex(this.state), response === "fair" ? "Promised a fair ballot" : "Ordered the ballot rigged"),
    });
    return null;
  }

  private advanceElectionMonth() {
    if (this.state.gameOver || this.state.modifiers.cancelElections) return;
    const monthIndex = currentMonthIndex(this.state);
    const election = this.state.election;
    if (!election) {
      if (this.state.modifiers.electionTrigger) {
        this.update({ election: createElectionCampaign(this.state, monthIndex), notice: "Election proclaimed. The campaign lasts twelve months." });
      } else if (monthIndex >= this.state.nextElectionAt - 12) {
        this.update({
          election: { phase: "petition", votingAt: monthIndex + 12, opponentId: null, conduct: null, intimidated: false },
          paused: true, notice: "Citizens have petitioned for an election. Accept or refuse their request.",
        });
      }
      return;
    }
    if (election.phase === "petition") return;
    if (election.conduct === null && monthIndex >= election.votingAt - 1) {
      this.update({ election: { ...election, phase: "ballot" }, paused: true, notice: "Election day is one month away. Choose a fair or rigged ballot." });
      return;
    }
    if (monthIndex < election.votingAt || election.conduct === null) return;
    const support = electionSupport(this.state);
    const vote = electionVote(this.state, election.conduct);
    const won = vote >= 50;
    const rigged = election.conduct === "rigged";
    const superpowers = { ...this.state.superpowers, us: clamp(this.state.superpowers.us + (rigged ? -10 : 5)) };
    this.adjustElectionPolitics(rigged ? this.state.modifiers.fraud ? { liberty: -5, intellectuals: -8 } : { liberty: -10, intellectuals: -15 } : { liberty: 5, intellectuals: 5 });
    const modifiers = this.effectiveModifiers();
    const gameOver = won ? null : `El Presidente lost the election with ${vote}% of the vote.`;
    this.update({
      election: null, nextElectionAt: monthIndex + electionGap(this.state.modifiers.democracy), electionRefusals: 0,
      lastElectionResult: { heldAt: monthIndex, support, vote, rigged, won, opponentId: election.opponentId, intimidated: election.intimidated },
      electionHistory: [...this.state.electionHistory, { heldAt: monthIndex, support, vote, rigged, won, opponentId: election.opponentId, intimidated: election.intimidated }].slice(-20),
      superpowers, gameOver, paused: !won,
      ...calculate(this.state.placed, this.state.population, this.state.educated, modifiers, this.state.money, superpowers, monthIndex, this.state.population - this.state.prisoners.length),
      notice: gameOver ?? `Election won with ${vote}% of the vote.${rigged ? " Fraud damaged liberty, intellectual respect and U.S. relations." : " A fair election strengthened democracy."}`,
    });
  }

  /** Applies El Presidente's dossier once, at the start of a reign. */
  setLeader(leader: Leader): string | null {
    const problem = leaderProblem(leader);
    if (problem) return problem;
    if (this.state.leader) return "El Presidente's dossier is already set.";
    if (this.state.rules.goal === "fortune" && leader.traits.includes("incorruptible")) return "An incorruptible leader keeps no Swiss account to retire on.";
    this.baseModifiers = applyLeader(this.baseModifiers, leader);
    const modifiers = this.effectiveModifiers();
    const funds = leader.flaws.length * flawFunding + leaderFunds(leader);
    const money = this.state.money + funds;
    this.note("other", funds);
    const shift = leaderRelations(leader);
    const superpowers = { us: Math.max(0, Math.min(100, this.state.superpowers.us + shift.us)), ussr: Math.max(0, Math.min(100, this.state.superpowers.ussr + shift.ussr)) };
    this.update({ superpowers });
    // Friends in high places: a promised building, and someone to staff it.
    const grants = leaderGrants(leader);
    const month = currentMonthIndex(this.state);
    const gap = electionGap(modifiers.democracy) - 48;
    const staff = grants.length && this.state.employmentMode === "individual" ? [this.nextCitizenId++] : [];
    if (staff.length) this.update({
      citizenIds: [...this.state.citizenIds, ...staff], population: this.state.population + staff.length,
      citizenProfiles: { ...this.state.citizenProfiles, ...Object.fromEntries(staff.map((id) => [id, createImmigrantProfile(id, month, this.state, "high-school")])) },
    });
    this.update({ leader, money, superpowers, buildingGrants: [...this.state.buildingGrants, ...grants], nextElectionAt: this.state.nextElectionAt + gap, nextElectionYear: Math.floor((this.state.nextElectionAt + gap) / 12), ...this.simulate(this.state.placed, this.state.population, money, this.state.educated, modifiers) });
    return null;
  }

  setSimulationModifiers(patch: Partial<IslandModifiers>) {
    this.baseModifiers = {
      ...this.baseModifiers,
      ...patch,
      superpowerAdjustments: { ...this.baseModifiers.superpowerAdjustments, ...patch.superpowerAdjustments },
      factionAdjustments: { ...this.baseModifiers.factionAdjustments, ...patch.factionAdjustments },
      factionShareMultipliers: { ...this.baseModifiers.factionShareMultipliers, ...patch.factionShareMultipliers },
    };
    const modifiers = this.effectiveModifiers();
    this.update(this.simulate(this.state.placed, this.state.population, this.state.money, this.state.educated, modifiers));
  }

  selectEdictTarget(id: EdictId | null): string | null {
    if (id === null) {
      this.update({ targetingEdict: null, notice: "Citizen targeting cancelled. No payment made." });
      return null;
    }
    const edict = edictDefinitions.find((entry) => entry.id === id);
    if (!edict || edict.category !== "people") return "Select a people edict to target a citizen.";
    if (this.state.gameOver) return this.state.gameOver;
    const reason = edictUnavailableReason(id, this.state, missingRequirement);
    if (reason) return reason;
    this.update({
      targetingEdict: id, selected: null, inspectedBuilding: null, inspectedCitizen: null,
      notice: `${edict.name}: click a visible citizen to pay $${edictCost(id, this.state).toLocaleString()} and activate. Esc or right-click cancels.`,
    });
    return null;
  }

  /** Told each edict as it is issued. */
  readonly edictListeners = new Set<(id: EdictId) => void>();

  issueEdict(id: string, citizenId?: number): string | null {
    const problem = this.enactEdict(id, citizenId);
    if (problem === null) for (const listener of this.edictListeners) listener(id as EdictId);
    return problem;
  }

  private enactEdict(id: string, citizenId?: number): string | null {
    const edict = edictDefinitions.find((entry) => entry.id === id);
    if (!edict) return `Unknown edict: ${id}`;
    const edictId = edict.id;
    if (edict.category === "people") {
      if (this.state.gameOver) return this.state.gameOver;
      if (citizenId === undefined) return "Choose a citizen before paying for this edict.";
      if (!Number.isInteger(citizenId) || !this.state.citizenIds.includes(citizenId)) return "That citizen is no longer on the island.";
    } else if (citizenId !== undefined) return "This edict does not target individual citizens.";
    const reason = edictUnavailableReason(edictId, this.state, missingRequirement, citizenId);
    if (reason) return reason;

    const cost = edictCost(edictId, this.state);
    if (edictId === "arrest" || edictId === "capture" || edictId === "eliminate") {
      const source = citizenOrderSource(this.state, edictId);
      const destination = edictId === "eliminate" ? null : detentionSite(this.state, edictId);
      if (citizenId === undefined || source === null || (edictId !== "eliminate" && destination === null)) throw new Error("Validated security order has no officer, target or cell.");
      const order: CitizenOrder = {
        id: this.nextCitizenOrderId++, action: edictId, citizenId, source, destination,
        cost, skim: Math.floor(cost * this.state.modifiers.swissSkimRate), status: "queued",
      };
      const money = this.state.money - cost;
      this.note("edicts", -cost);
      this.update({
        money, citizenOrders: [...this.state.citizenOrders, order], targetingEdict: null, inspectedCitizen: citizenId,
        lastCitizenEdict: { id: edictId, citizenId },
        ...this.simulate(this.state.placed, this.state.population, money),
        notice: `${edict.name} ordered for Citizen #${citizenId}. $${cost} reserved; awaiting ${edictId === "eliminate" ? "a guard-tower soldier" : "police"}.`,
        policyLog: recordPolicy(this.state.policyLog, currentMonthIndex(this.state), `Ordered ${edict.name} against ${this.state.citizenProfiles[citizenId]?.name ?? `Citizen #${citizenId}`}`),
      });
      return null;
    }
    const monthIndex = currentMonthIndex(this.state);
    const activeEdicts = [...this.state.activeEdicts];
    if (edict.toggle || edict.durationMonths || (edict.once && edict.modifiers)) activeEdicts.push({
      id: edictId, expiresAt: edict.durationMonths ? monthIndex + edict.durationMonths : null,
      ...(citizenId === undefined ? {} : { citizenId }),
    });
    const issuedOnce = edict.once ? { ...this.state.issuedOnce, [edictId]: true as const } : this.state.issuedOnce;
    const edictCooldowns = edict.cooldownMonths ? { ...this.state.edictCooldowns, [edict.cooldownKey ?? edictId]: monthIndex + edict.cooldownMonths } : this.state.edictCooldowns;
    let money = this.state.money - cost;
    this.note("edicts", -cost);
    let slushFund = this.state.slushFund;
    let rebels = this.state.rebels;
    let prisoners = this.state.prisoners;
    let citizenIds = this.state.citizenIds;
    let citizenProfiles = this.state.citizenProfiles;
    let educated = this.state.educated;
    let superpowers = { ...this.state.superpowers };
    let rngSeed = this.state.rngSeed;
    let election = this.state.election;
    let rewardNotice = "";
    let amnestyBand: Rebel[] = this.state.rebelBand;
    let aidPrograms = this.state.aidPrograms;
    let buildingGrants = this.state.buildingGrants;
    let tradeDeals = this.state.tradeDeals;

    switch (edict.event) {
      case "bribe": {
        if (citizenId === undefined) throw new Error("Validated bribe has no citizen target.");
        const profile = citizenProfiles[citizenId];
        citizenProfiles = { ...citizenProfiles, [citizenId]: { ...profile, wealth: profile.wealth + cost } };
        break;
      }
      case "tax-cut":
        citizenProfiles = Object.fromEntries(citizenIds.map((id) => [id, { ...citizenProfiles[id], wealth: citizenProfiles[id].wealth + 100 }]));
        break;
      case "heretic": {
        if (citizenId === undefined) throw new Error("Validated heresy has no citizen target.");
        election = this.intimidateElectionOpponent(citizenId);
        activeEdicts.push({ id: edictId, citizenId, expiresAt: null });
        break;
      }
      case "praise-us": superpowers = { us: Math.min(100, superpowers.us + 10), ussr: Math.max(0, superpowers.ussr - 4) }; break;
      case "praise-ussr": superpowers = { us: Math.max(0, superpowers.us - 4), ussr: Math.min(100, superpowers.ussr + 10) }; break;
      case "trade-us":
      case "trade-ussr": {
        rngSeed = (1664525 * rngSeed + 1013904223) >>> 0;
        const partner = edict.event === "trade-us" ? "us" : "ussr";
        switch (rngSeed % 4) {
          case 0: {
            const goods = tradableGoods(this.state);
            const good = goods[Math.floor(rngSeed / 4) % goods.length];
            const factor = dealFactor(superpowers[partner]);
            tradeDeals = [...tradeDeals.filter((deal) => deal.good !== good), { power: partner, good, factor, until: monthIndex + dealMonths }];
            rewardNotice = ` ${commodityLabels[good]} will sell for ${Math.round((factor - 1) * 100)}% more for three years.`;
            break;
          }
          case 1:
            if (this.state.employmentMode === "individual") {
              const arrivals = [this.nextCitizenId++, this.nextCitizenId++];
              citizenIds = [...citizenIds, ...arrivals];
              citizenProfiles = { ...citizenProfiles, ...Object.fromEntries(arrivals.map((id) =>
                [id, createImmigrantProfile(id, monthIndex, this.state, superpowers[partner] >= 70 ? "college" : "high-school")])) };
              rewardNotice = ` Two ${superpowers[partner] >= 70 ? "college" : "high-school"}-educated immigrants arrived.`;
            } else {
              educated = { ...educated, highSchool: Math.min(this.state.population - educated.college, educated.highSchool + 2) };
              rewardNotice = " Education assistance received for the legacy workforce.";
            }
            break;
          case 2:
            tradeDeals = [...tradeDeals.filter((deal) => deal.good !== null), { power: partner, good: null, factor: subsidyFactor, until: monthIndex + dealMonths }];
            rewardNotice = " Construction costs 15% less for three years.";
            break;
          default: {
            const donor = edict.event === "trade-us" ? "us" : "ussr";
            superpowers[donor] = Math.min(100, superpowers[donor] + 5);
            buildingGrants = [...buildingGrants, delegationGrants[donor]];
            rewardNotice = ` The ${superpowerNames[donor]} delegation will pay for your next ${buildings.find((item) => item.id === delegationGrants[donor])!.name}.`;
          }
        }
        break;
      }
      case "us-aid":
      case "ussr-aid": {
        const donor = edict.event === "us-aid" ? "us" : "ussr";
        aidPrograms = [...aidPrograms, newAidProgram(donor, monthIndex)];
        if (this.state.employmentMode === "individual") {
          const experts = aidExperts[donor];
          const arrivals = Array.from({ length: experts.count }, () => this.nextCitizenId++);
          citizenIds = [...citizenIds, ...arrivals];
          citizenProfiles = { ...citizenProfiles, ...Object.fromEntries(arrivals.map((id) => [id, createImmigrantProfile(id, monthIndex, this.state, experts.education)])) };
          rewardNotice = ` ${experts.label[0].toUpperCase() + experts.label.slice(1)} arrived; aid payments begin next month.`;
        }
        break;
      }
      case "amnesty": {
        // Rebels lay down their arms and come home with their old lives, but only those who
        // can see that things have got better since they fled; the rest may follow later.
        const accepting = this.state.rebelBand.filter((rebel) => acceptsAmnesty(rebel, this.state.approval, lifeRoll(monthIndex, rebel.citizenId, 409)));
        const accepted = new Set(accepting.map((rebel) => rebel.citizenId));
        amnestyBand = this.state.rebelBand.filter((rebel) => !accepted.has(rebel.citizenId));
        rebels = personalPolitics(this.state) ? amnestyBand.length : 0;
        if (accepting.length) {
          citizenIds = [...citizenIds, ...accepting.map((rebel) => rebel.citizenId)];
          citizenProfiles = { ...citizenProfiles, ...Object.fromEntries(accepting.map((rebel) => [rebel.citizenId, rebel.profile])) };
        }
        if (this.state.rebelBand.length) {
          rewardNotice = ` ${accepting.length} rebel(s) came home.${amnestyBand.length ? ` ${amnestyBand.length} still doubt things have improved enough since they fled (they need about ${amnestyGain}% more approval); while Amnesty lasts they are far more likely to return as conditions improve.` : ""}`;
        }
        break;
      }
      case "early-election": election = createElectionCampaign(this.state, monthIndex); break;
      case "open-jails": {
        const exiles = new Set(prisoners.map((entry) => entry.citizenId));
        citizenIds = citizenIds.filter((id) => !exiles.has(id));
        prisoners = [];
        superpowers.us = Math.max(0, superpowers.us - 10);
        break;
      }
      case "papal-visit": {
        const factionAdjustments = { ...this.baseModifiers.factionAdjustments };
        for (const faction of ["communists", "capitalists", "intellectuals", "militarists", "environmentalists", "nationalists", "loyalists"] as const) factionAdjustments[faction] = (factionAdjustments[faction] ?? 0) + 15;
        factionAdjustments.religious = (factionAdjustments.religious ?? 0) + 50;
        this.baseModifiers = { ...this.baseModifiers, approvalModifier: this.baseModifiers.approvalModifier + 25, factionAdjustments };
        break;
      }
    }
    if (edict.id === "headliner") superpowers.us = Math.min(100, superpowers.us + 10);
    const skimRate = this.state.modifiers.swissSkimRate;
    if (edict.event !== "bribe" && edict.event !== "tax-cut") slushFund += Math.floor(cost * skimRate);
    const modifiers = applyDeals(this.effectiveModifiers(activeEdicts), tradeDeals.filter((deal) => !this.state.tradeDeals.includes(deal)), monthIndex);
    const population = citizenIds.length;
    educated = { highSchool: Math.min(educated.highSchool, population), college: Math.min(educated.college, Math.max(0, population - educated.highSchool)) };
    this.update({
      money, slushFund, rebels, prisoners, citizenIds, citizenProfiles, population, superpowers, rngSeed, activeEdicts, issuedOnce, edictCooldowns, election,
      ...(edict.event === "amnesty" ? { rebelBand: amnestyBand } : {}),
      aidPrograms, buildingGrants, tradeDeals,
      targetingEdict: null,
      inspectedCitizen: citizenId !== undefined && citizenIds.includes(citizenId) ? citizenId : this.state.inspectedCitizen,
      lastCitizenEdict: citizenId === undefined ? this.state.lastCitizenEdict : { id: edictId, citizenId },
      ...calculate(this.state.placed, population, educated, modifiers, money, superpowers, monthIndex, population - prisoners.length),
      notice: `${edict.name}${citizenId === undefined ? "" : ` on Citizen #${citizenId}`} issued for $${cost.toLocaleString()}.${rewardNotice}`,
      policyLog: recordPolicy(this.state.policyLog, monthIndex, `Issued ${edict.name}${citizenId === undefined ? "" : ` on ${this.state.citizenProfiles[citizenId]?.name ?? `Citizen #${citizenId}`}`}`),
    });
    if (this.state.demand?.kind === "praise" && edictId === `praise-${this.state.demand.power}`) this.settleDemand(true);
    if (edictId === "conscription") this.advanceDraft();
    return null;
  }

  setCitizenOrderStatus(id: number, status: CitizenOrderStatus): string | null {
    const order = this.state.citizenOrders.find((entry) => entry.id === id);
    if (!order) return "This security order no longer exists.";
    if (order.status === status) return null;
    const citizenOrders = this.state.citizenOrders.map((entry) => entry.id === id ? { ...entry, status } : entry);
    this.update({
      citizenOrders,
      ...(status === "blocked" || status === "waiting-for-staff" || status === "waiting-for-cell"
        ? { notice: `Citizen #${order.citizenId}: ${citizenOrderStatusLabels[status]}.` } : {}),
    });
    return null;
  }

  cancelCitizenOrder(id: number): string | null {
    const order = this.state.citizenOrders.find((entry) => entry.id === id);
    if (!order) return "This security order no longer exists.";
    const money = this.state.money + order.cost;
    this.note("edicts", order.cost);
    this.update({
      money, citizenOrders: this.state.citizenOrders.filter((entry) => entry.id !== id),
      ...this.simulate(this.state.placed, this.state.population, money),
      notice: `Security order for Citizen #${order.citizenId} cancelled. $${order.cost} refunded.`,
    });
    return null;
  }

  /** The suspect shook off the officer: the money is spent, and they flee to the rebels unless a child keeps them home. */
  escapeCitizenOrder(id: number): string | null {
    const order = this.state.citizenOrders.find((entry) => entry.id === id);
    if (!order) return "This security order no longer exists.";
    if (this.state.gameOver || this.state.paused) return "Suspects cannot escape while the simulation is stopped.";
    const { citizenId } = order;
    const profile = this.state.citizenProfiles[citizenId];
    const citizenOrders = this.state.citizenOrders.filter((entry) => entry.id !== id);
    const slushFund = this.state.slushFund + order.skim;
    if (!canJoinRebels(this.state, citizenId)) {
      this.update({ citizenOrders, slushFund, notice: `${profile.name} gave the ${order.action === "eliminate" ? "soldier" : "police"} the slip and is lying low.` });
      return null;
    }
    const citizenIds = this.state.citizenIds.filter((entry) => entry !== citizenId);
    const rebelBand = [...this.state.rebelBand, { citizenId, joinedAt: currentMonthIndex(this.state), profile, approvalAtJoin: Math.round(this.state.approval) }];
    this.update({
      citizenOrders, slushFund, citizenIds, population: citizenIds.length, rebelBand, rebels: rebelBand.length,
      ...this.simulate(this.state.placed, citizenIds.length),
      notice: `${profile.name} escaped the ${order.action === "eliminate" ? "soldier" : "police"} and fled to the rebels in the jungle.`,
    });
    return null;
  }

  /** `witnesses` are the citizens who saw it happen in the street. */
  completeCitizenOrder(id: number, witnesses: readonly number[] = []): string | null {
    const order = this.state.citizenOrders.find((entry) => entry.id === id);
    if (!order) return "This security order no longer exists.";
    if (this.state.gameOver || this.state.paused) return "Security orders cannot complete while the simulation is stopped.";
    const blocked = citizenOrderBlock(this.state, order);
    if (blocked) {
      this.setCitizenOrderStatus(id, blocked);
      return citizenOrderStatusLabels[blocked];
    }
    const citizenIds = order.action === "eliminate" ? this.state.citizenIds.filter((citizenId) => citizenId !== order.citizenId) : this.state.citizenIds;
    const prisoners = order.action === "eliminate"
      ? this.state.prisoners.filter((entry) => entry.citizenId !== order.citizenId)
      : [...this.state.prisoners, {
        citizenId: order.citizenId, buildingIndex: order.destination!,
        releaseAt: currentMonthIndex(this.state) + (order.action === "arrest" ? 84 : 36) / (hasPolicy(this.state.placed[order.destination!], "rehabilitation") ? 2 : 1),
      }];
    const outrages = addOutrages(this.state, order, witnesses);
    const population = citizenIds.length;
    const highSchool = Math.min(this.state.educated.highSchool, population);
    const educated = { highSchool, college: Math.min(this.state.educated.college, population - highSchool) };
    const election = this.intimidateElectionOpponent(order.citizenId);
    const modifiers = this.effectiveModifiers();
    this.update({
      citizenOrders: this.state.citizenOrders.filter((entry) => entry.id !== id), citizenIds, population, prisoners, election, outrages,
      slushFund: this.state.slushFund + order.skim,
      lastCitizenEdict: { id: order.action, citizenId: order.citizenId },
      ...calculate(this.state.placed, population, educated, modifiers, this.state.money, this.state.superpowers, currentMonthIndex(this.state), population - prisoners.length),
      notice: `${order.action === "eliminate" ? "Elimination" : order.action === "arrest" ? "Arrest" : "Capture"} of Citizen #${order.citizenId} completed by the dispatched ${order.action === "eliminate" ? "soldier" : "police officer"}.`,
    });
    return null;
  }

  cancelEdict(id: string): string | null {
    const edict = edictDefinitions.find((entry) => entry.id === id);
    if (!edict) return `Unknown edict: ${id}`;
    if (!edict.toggle) return `${edict.name} cannot be cancelled.`;
    if (!this.state.activeEdicts.some((entry) => entry.id === edict.id)) return `${edict.name} is not active.`;
    const activeEdicts = this.state.activeEdicts.filter((entry) => entry.id !== edict.id);
    const modifiers = this.effectiveModifiers(activeEdicts);
    this.update({
      activeEdicts, ...this.simulate(this.state.placed, this.state.population, this.state.money, this.state.educated, modifiers), notice: `${edict.name} cancelled.`,
      policyLog: recordPolicy(this.state.policyLog, currentMonthIndex(this.state), `Cancelled ${edict.name}`),
    });
    if (edict.id === "conscription") this.advanceDraft();
    return null;
  }

  togglePause() {
    if (this.state.gameOver || electionDecisionRequired(this.state.election)) {
      this.notify(this.state.gameOver ?? "Respond to the election petition or ballot decision before resuming.");
      return;
    }
    this.update({ paused: !this.state.paused });
  }

  setSpeed(speed: GameSpeed) {
    if (!gameSpeeds.some((option) => option === speed)) throw new Error("Invalid game speed.");
    this.update({ speed });
  }

  /** Counts down (in real seconds, about once a second) to crews setting out on demolition jobs. */
  private waitForDemolitions(seconds: number) {
    if (!this.state.constructionSites.some((site) => site.wait)) { this.waited = 0; return; }
    this.waited += seconds;
    if (this.waited < 1) return;
    const waited = this.waited;
    this.waited = 0;
    this.update({ constructionSites: this.state.constructionSites.map((site) => {
      if (!site.wait) return site;
      const { wait, ...rest } = site;
      return wait > waited ? { ...rest, wait: wait - waited } : rest;
    }) });
  }

  advanceTime(seconds: number): number {
    if (!Number.isFinite(seconds) || seconds < 0) throw new Error("Invalid elapsed time.");
    if (this.state.paused || this.state.gameOver || electionDecisionRequired(this.state.election)) return 0;
    const elapsed = seconds * this.state.speed;
    this.waitForDemolitions(seconds);
    this.elapsed += elapsed;
    while (this.elapsed >= monthSeconds) {
      this.elapsed -= monthSeconds;
      this.advanceMonth();
      if (this.state.paused || this.state.gameOver) {
        this.elapsed = 0;
        break;
      }
    }
    // Crews work through the month; apply labor in fifth-of-a-month steps to limit updates.
    const monthFraction = this.elapsed / monthSeconds;
    if (monthFraction - this.constructionApplied >= 0.2 && !this.state.paused && !this.state.gameOver) {
      this.advanceConstruction(monthFraction - this.constructionApplied);
      this.constructionApplied = monthFraction;
    }
    return elapsed;
  }

  notify(notice: string) {
    this.update({ notice });
  }

  placeRoadTiles(tiles: readonly GridTile[]): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (!tiles.length || tiles.length > 4097 || tiles.some((tile) =>
      !Number.isInteger(tile.x) || !Number.isInteger(tile.z) || tile.x < -25000 || tile.x >= 25000
      || tile.z < -25000 || tile.z >= 25000)) return "Choose a valid road tile stroke.";
    const requested = new Map(tiles.map((tile) => [`${tile.x},${tile.z}`, tile]));
    const covered = new Set(this.state.placed.filter((site) => site.type === "road")
      .map((site) => `${Math.floor(site.x / GRID_TILE_SIZE)},${Math.floor(site.z / GRID_TILE_SIZE)}`));
    const fresh = [...requested].filter(([key]) => !covered.has(key)).map(([, tile]) => tile);
    if (!fresh.length) return null;
    const footprints = this.state.placed.filter((site) => site.type !== "road").map(buildingFootprint);
    if (fresh.some((tile) => footprints.some((footprint) =>
      footprintsOverlap(footprintAt(tile.x * GRID_TILE_SIZE, tile.z * GRID_TILE_SIZE, 1, 1), footprint)))) return "Roads cannot overlap buildings.";
    const tileCost = buildingCost("road", this.state);
    const cost = fresh.length * tileCost;
    if (this.state.money < cost) return "Not enough treasury funds for this road stroke.";
    this.note("construction", -cost);
    const roads: WorldBuilding[] = fresh.map((tile) => ({
      id: this.nextBuildingId++, type: "road", x: (tile.x + 0.5) * GRID_TILE_SIZE, z: (tile.z + 0.5) * GRID_TILE_SIZE, rotation: 0,
    }));
    const placed = [...this.state.placed, ...roads];
    this.update({
      placed, money: this.state.money - cost,
      slushFund: this.state.slushFund + fresh.length * Math.floor(tileCost * this.state.modifiers.swissSkimRate),
      ...this.simulate(placed, this.state.population, this.state.money - cost),
      notice: `Road laid for $${cost}.`,
    });
    return null;
  }

  removeRoadTiles(tiles: readonly GridTile[]): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (!tiles.length || tiles.length > 4097 || tiles.some((tile) => !Number.isSafeInteger(tile.x) || !Number.isSafeInteger(tile.z))) return "Choose a valid road removal stroke.";
    const requested = new Set(tiles.map((tile) => `${tile.x},${tile.z}`));
    const ids = new Set(this.state.placed.filter((site) => site.type === "road"
      && requested.has(`${Math.floor(site.x / GRID_TILE_SIZE)},${Math.floor(site.z / GRID_TILE_SIZE)}`)).map((site) => site.id));
    if (ids.size) this.removeBuildings(ids, "Road removed.");
    return null;
  }

  /** Resource survey text for the building being placed, shown in the status bar. */
  setPlacementSurvey(text: string | null) {
    if (text !== this.state.placementSurvey) this.update({ placementSurvey: text });
  }

  /**
   * Buys a building. `trees` is how many trees stand on the footprint; crews must fell them
   * first, after taking down any shacks there.
   */
  place(type: BuildingType, x: number, z: number, trees = 0, survey?: SiteSurvey): boolean {
    if (type === "road") {
      const error = this.placeRoadTiles([{ x: Math.floor(x / GRID_TILE_SIZE), z: Math.floor(z / GRID_TILE_SIZE) }]);
      if (error) this.notify(error);
      return error === null;
    }
    const definition = buildings.find((item) => item.id === type)!;
    if (type === "palace" || type === "shack" || type === "rubble") {
      this.notify(type === "palace" ? "The island already has a palace." : "Residents build shacks themselves when they need shelter.");
      return false;
    }
    if (definition.landmark) {
      this.notify(`The ${definition.name} is a historic landmark and cannot be built.`);
      return false;
    }
    const requirement = missingRequirement(type, this.state);
    if (requirement) {
      this.notify(`${definition.name}: ${requirement}.`);
      return false;
    }
    if (definition.unique && this.state.placed.some((item) => item.type === type)) {
      this.notify(`The island can only have one ${definition.name}.`);
      return false;
    }
    const granted = this.state.buildingGrants.includes(type);
    const cost = granted ? 0 : buildingCost(type, this.state);
    const skim = Math.floor(cost * this.state.modifiers.swissSkimRate);
    if (this.state.money < cost) {
      this.notify(`Not enough treasury funds for a ${definition.name}.`);
      return false;
    }
    const building: WorldBuilding = { id: this.nextBuildingId++, type, x, z, rotation: this.state.placementRotation };
    Object.assign(building, surveyFields(type, survey));
    const site = this.state.constructionMode === "sites" && !instantConstruction(type);
    if (site) building.underConstruction = true;
    if (type === "farm") {
      building.crop = this.state.farmCrop;
      if (!site && this.state.cropMode === "growing") Object.assign(building, sowFields(currentMonthIndex(this.state)));
    }
    if (type === "pub") building.dressCode = this.state.pubDressCode;
    if (type === "restaurant") building.tableSetting = this.state.restaurantTableSetting;
    if (type === "teamsters-office") building.workMode = this.state.teamsterWorkMode;
    if (type === "immigration-office") building.immigrationOption = this.state.immigrationOption;
    const footprint = buildingFootprint(building);
    const doomed = this.state.placed.filter((item) => clearable(item.type) && footprintsOverlap(footprint, buildingFootprint(item)));
    if (!site && doomed.length) this.removeDemolished(doomed.map((item) => item.id));
    const uprooted = this.state.placed.filter((item) => isPlant(item.type) && footprintsOverlap(footprint, buildingFootprint(item)));
    if (uprooted.length) this.removeDemolished(uprooted.map((item) => item.id));
    const placed = [...this.state.placed.map((item) => {
      if (!site || !item.demolishing || !doomed.includes(item)) return item;
      const { demolishing: _, ...rest } = item;
      return rest;
    }), building];
    this.note("construction", -cost);
    const points = constructionPoints(type, building.rotation, trees);
    const shacks = doomed.map((item) => ({ buildingId: item.id, until: 0 }));
    let work = 0;
    doomed.forEach((item, i) => { shacks[i].until = work += demolitionPoints(item.type); });
    // A shack already being torn down, or promised to another site, is now this site's job.
    const taken = new Set(site ? doomed.map((item) => item.id) : []);
    const constructionSites = site ? [...this.state.constructionSites.filter((entry) => !taken.has(entry.buildingId)), {
      buildingId: building.id, cost, ...points, clearing: points.clearing + work,
      progress: 0, priority: false, placedAt: currentMonthIndex(this.state),
      ...(shacks.length ? { shacks, wait: demolitionWait } : {}),
    }] : this.state.constructionSites;
    const buildingGrants = granted ? this.state.buildingGrants.filter((_, index) => index !== this.state.buildingGrants.indexOf(type)) : this.state.buildingGrants;
    this.update({
      placed, constructionSites, buildingGrants,
      money: this.state.money - cost,
      slushFund: this.state.slushFund + skim,
      ...this.simulate(placed, this.state.population, this.state.money - cost),
      notice: site
        ? `${definition.name} construction site marked for $${cost}.`
        : `${definition.name} built for $${cost}. Click to build another, or press Esc.`,
    });
    return true;
  }

  completeCitizenService(citizenId: number, buildingIndex: number, need: CitizenNeed): string | null {
    if (this.state.gameOver) return this.state.gameOver;
    if (this.state.paused) return "Resume the game to complete a service visit.";
    const error = citizenServiceBlock(this.state, citizenId, buildingIndex, need);
    if (error) return error;
    const needs = this.state.citizenNeeds[citizenId];
    const provider = this.state.placed[buildingIndex];
    const price = servicePrice(this.state, provider);
    if (price > 0) this.note("services", price);
    const pantry = need === "food" && this.state.housingMode === "market" ? pantryFor(this.state, provider) : null;
    const meals = pantry !== null ? { foodStocks: { ...this.state.foodStocks, [pantry]: this.state.foodStocks[pantry] - 1 }, mealsEaten: this.state.mealsEaten + 1 } : {};
    const payment = price > 0 ? {
      money: this.state.money + price,
      citizenProfiles: { ...this.state.citizenProfiles, [citizenId]: { ...this.state.citizenProfiles[citizenId], wealth: this.state.citizenProfiles[citizenId].wealth - price } },
      serviceReceipts: { ...this.state.serviceReceipts, [provider.id]: (this.state.serviceReceipts[provider.id] ?? 0) + price },
    } : {};
    this.update({
      ...payment,
      ...meals,
      citizenNeeds: {
        ...this.state.citizenNeeds,
        [citizenId]: {
          levels: { ...needs.levels, [need]: visitSatisfaction(this.state, buildingIndex, need) },
          lastVisits: { ...needs.lastVisits, [need]: {
            month: currentMonthIndex(this.state), buildingIndex,
            buildingId: this.state.placed[buildingIndex].id, buildingType: this.state.placed[buildingIndex].type,
          } },
        },
      },
      citizenServiceUsage: { ...this.state.citizenServiceUsage, [buildingIndex]: (this.state.citizenServiceUsage[buildingIndex] ?? 0) + 1 },
    });
    return null;
  }

  advanceMonth() {
    if (this.state.paused || this.state.gameOver || electionDecisionRequired(this.state.election)) return;
    // A month changes the island a dozen times over; the scene and the screens need only see how it ends.
    const month = this.month = { changed: false };
    try {
      this.workThroughMonth();
    } finally {
      this.month = null;
      if (month.changed) this.tell();
    }
  }

  private workThroughMonth() {
    this.advanceConstruction(1 - this.constructionApplied);
    this.constructionApplied = 0;
    const { placed, population, month, year } = this.state;
    const current = this.simulate();
    const staffed = (type: BuildingType) => placed.reduce((sum, building, i) => sum + (building.type === type ? current.buildingOperation[i] : 0), 0);
    const highSchoolGraduates = Math.min(Math.max(0, population - this.state.educated.highSchool - this.state.educated.college), staffed("high-school") * 2 * this.state.modifiers.educationMultiplier);
    const collegeGraduates = Math.min(this.state.educated.highSchool + highSchoolGraduates, staffed("college") * this.state.modifiers.educationMultiplier);
    const nextEducated = {
      highSchool: Math.min(population, this.state.educated.highSchool + highSchoolGraduates - collegeGraduates),
      college: Math.min(population, this.state.educated.college + collegeGraduates),
    };
    const careers = this.state.employmentMode === "individual"
      ? advanceCareers(this.state, staffed("high-school") * 2 * this.state.modifiers.educationMultiplier,
        staffed("college") * this.state.modifiers.educationMultiplier) : null;
    let nextPopulation = population;
    const workingAge = this.state.citizenIds.filter((id) => canWork(this.state, id)).length;
    // New islands: prospective immigrants weigh jobs, pay, housing, wellbeing and approval.
    const migration = this.state.housingMode === "market" ? (() => {
      const attractiveness = islandAttractiveness({ ...this.state, ...current });
      const capacity = hasCircumstance(this.state, "closedShores") ? 0 : gatewayCapacity({ placed, buildingOperation: current.buildingOperation });
      const credit = this.state.immigrationCredit + expectedArrivals(attractiveness.score, capacity, this.state.modifiers.populationGrowthMultiplier);
      const arrivals = Math.floor(credit);
      return { attractiveness, capacity, arrivals, credit: credit - arrivals };
    })() : null;
    const canGrow = !migration && current.approval >= 60 && current.housing > population
      && current.jobs > (this.state.lifeMode === "families" ? workingAge : population);
    if (migration) {
      nextPopulation += migration.arrivals;
    } else if (canGrow) {
      const immigrationOffices = placed.filter((building) => building.type === "immigration-office" && isBuilt(building));
      const officeClosed = immigrationOffices.some((building) => (building.immigrationOption ?? "open") === "closed");
      const hasImmigrationMechanic = placed.some((building) => isBuilt(building) && (building.type === "dock" || building.type === "airport" || building.type === "immigration-office"));
      const incoming = (!hasImmigrationMechanic ? 1 : officeClosed ? 0
        : 1 + (staffed("dock") > 0 ? 1 : 0) + (staffed("airport") > 0 ? 2 : 0) + (staffed("immigration-office") > 0 ? 1 : 0)) * this.state.modifiers.populationGrowthMultiplier;
      nextPopulation += Math.min(Math.round(incoming), current.housing - population,
        current.jobs - (this.state.lifeMode === "families" ? workingAge : population));
    } else if (!migration && current.approval < 35 && population > this.state.prisoners.length) {
      nextPopulation--;
    }
    nextEducated.highSchool = Math.min(nextEducated.highSchool, nextPopulation);
    nextEducated.college = Math.min(nextEducated.college, nextPopulation - nextEducated.highSchool);

    let seed = this.state.rngSeed >>> 0;
    const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 0x100000000; };
    const politicalParticipants = this.state.citizenIds.filter((id) => {
      const status = citizenStatus(this.state, id)!;
      return !status.heretic && !status.prisoner;
    }).length;
    const disaffected = Object.values(current.factions).reduce((sum, faction) => sum + (faction.respect < 25 ? faction.share * politicalParticipants : 0), 0);
    // Islands with personal politics track rebels as people and build up coups in `advanceRebellion`.
    const personal = personalPolitics(this.state);
    let rebels = this.state.rebels;
    if (!personal) {
      for (let citizen = 0; citizen < Math.floor(disaffected); citizen++) if (random() < Math.max(0, 0.025 + this.state.modifiers.rebelsModifier + this.state.modifiers.protestChanceModifier / 100)) rebels++;
      rebels = Math.max(0, rebels - Math.floor(Math.min(rebels, current.jailCapacity)));
    }
    const military = current.military;
    const police = current.police;
    const raided = !personal && rebels > military ? Math.min(this.state.money, Math.ceil((rebels - military) * 10)) : 0;
    let gameOver: string | null = null;
    if (!personal && rebels >= 10 && rebels > 2 * (military + police)) gameOver = "El Presidente has been overthrown by the rebels.";
    if (!personal && current.factions.militarists.respect < 15 && military >= 8) gameOver = "The military has staged a coup.";

    const superpowers = { ...this.state.superpowers };
    for (const power of ["us", "ussr"] as const) {
      const factionRespect = current.factions[power === "us" ? "capitalists" : "communists"].respect;
      const target = 50 + (factionRespect - 50) * 0.4;
      const pace = staffed("diplomatic-ministry") > 0 ? 2 : 1;
      const delta = Math.sign(target - superpowers[power]) * Math.min(pace, Math.abs(target - superpowers[power]));
      superpowers[power] = clamp(superpowers[power] + delta + this.state.modifiers.superpowerAdjustments[power] + (power === "us" && current.tourists > 0 ? 0.1 : 0));
    }
    for (const [pro, power, rival] of [["pro-us", "us", "ussr"], ["pro-ussr", "ussr", "us"]] as const) {
      const leaning = Math.min(1, policyStrength({ placed, buildingOperation: current.buildingOperation }, ["diplomatic-ministry"], pro));
      superpowers[power] = clamp(superpowers[power] + leaning);
      superpowers[rival] = clamp(superpowers[rival] - leaning / 2);
    }
    let notice = "";
    // Alliances cool relations with the rival superpower every month.
    for (const ally of alliances(this.state)) {
      const rival = ally === "us" ? "ussr" : "us";
      superpowers[rival] = clamp(superpowers[rival] - rivalDrift);
    }
    const aid = aidPayments(this.state.aidPrograms, this.state.superpowers, currentMonthIndex(this.state));
    // Islands with individual tourists earn tourism only from what visitors actually pay.
    const tourism = personalTourism(this.state) ? advanceTourism({ ...this.state, ...current }, currentMonthIndex(this.state), () => this.nextTouristId++) : null;
    if (aid.paid) this.note("aid", aid.paid);
    // Inventory economies stock goods and earn export income only from freighter sales.
    const inventory = this.state.economyMode === "inventory" ? advanceInventory({ ...this.state, ...current }, currentMonthIndex(this.state)) : null;
    const dockingFees = (inventory?.dockingFees ?? 0) + (tourism?.dockingFees ?? 0);
    if (tourism?.flow.rioters) this.note("raids", -tourism.flow.rioters * riotDamage);
    const monthlyBalance = -(tourism?.flow.rioters ?? 0) * riotDamage + aid.paid + (tourism ? tourism.flow.revenue - current.tourismIncome : 0) + current.balance - (inventory ? current.exportIncome : 0) + (inventory ? inventory.revenue - inventory.importCost : 0) + dockingFees
      - (this.state.paidServices ? current.serviceIncomeEstimate : 0);
    const loads = (goods: Partial<Record<Commodity, number>>) => Object.entries(goods).map(([good, amount]) => `${(amount ?? 0).toFixed(1)} ${good}`).join(", ");
    if (inventory && (inventory.revenue > 0 || inventory.importCost > 0)) notice = [
      inventory.revenue > 0 ? `${inventory.freighterArrived ? "Freighter" : "Air cargo"} exports: ${loads(inventory.sold)} for $${inventory.revenue.toLocaleString()}` : "",
      inventory.importCost > 0 ? `Imports: ${loads(inventory.imported)} for $${inventory.importCost.toLocaleString()}` : "",
    ].filter(Boolean).join(". ") + ".";
    const naval = hasCircumstance(this.state, "farAway") ? { gunboats: { us: null, ussr: null }, arrived: [], left: [], invader: null }
      : advanceGunboats(this.state.gunboats, superpowers, alliances(this.state), this.state.modifiers.protectedSuperpowers, currentMonthIndex(this.state));
    if (naval.arrived.length) notice = `${naval.arrived.map((power) => superpowerNames[power]).join(" and ")} gunboats are patrolling offshore. Mend relations before they land.`;
    else if (naval.left.length) notice = `The ${naval.left.map((power) => superpowerNames[power]).join(" and ")} gunboats have sailed home.`;
    if (tourism?.flow.rioters) notice = `${tourism.flow.rioters} spring breakers rioted: $${(tourism.flow.rioters * riotDamage).toLocaleString()} of damage.`;
    if (naval.invader && !personal) gameOver = `${naval.invader === "us" ? "American" : "Soviet"} marines have landed and removed El Presidente.`;

    const nextMonth = month === 12 ? 1 : month + 1;
    const nextYear = month === 12 ? year + 1 : year;
    if (gameOver) notice = gameOver;
    const nextMonthIndex = nextYear * 12 + nextMonth - 1;
    const activeEdicts = this.state.activeEdicts.filter((entry) => entry.expiresAt === null || entry.expiresAt > nextMonthIndex);
    const modifiers = this.effectiveModifiers(activeEdicts);
    const prisoners = this.state.prisoners.filter((entry) => entry.releaseAt > nextMonthIndex);
    const released = this.state.prisoners.filter((entry) => entry.releaseAt <= nextMonthIndex);
    if (!notice && released.length) notice = released.length === 1
      ? `Citizen #${released[0].citizenId} completed their sentence and returned to civilian life.`
      : `${released.length} citizens completed their sentences and returned to civilian life.`;
    const healthDecay = 1 - 0.5 * careCoverage(this.state, "preventive");
    const dueRecruits = this.state.recruitmentOrders.filter((order) => order.arrivesAt <= nextMonthIndex);
    const dock = placed.find((building) => building.type === "dock" && isBuilt(building) && !modifiers.closedBuildingTypes.includes("dock"));
    const immigration: Partial<GameSnapshot> = {};
    if (dueRecruits.length && dock) {
      const citizenIds = [...this.state.citizenIds];
      const detained = new Set(prisoners.map((entry) => entry.citizenId));
      for (let index = citizenIds.length - 1; index >= 0 && citizenIds.length > nextPopulation; index--) {
        if (!detained.has(citizenIds[index])) citizenIds.splice(index, 1);
      }
      if (citizenIds.length > nextPopulation) throw new Error("Detained citizens cannot emigrate.");
      const citizenProfiles = { ...(careers?.citizenProfiles ?? this.state.citizenProfiles) };
      while (citizenIds.length < nextPopulation) {
        const id = this.nextCitizenId++;
        citizenIds.push(id);
        citizenProfiles[id] = createImmigrantProfile(id, nextMonthIndex, { employmentMode: this.state.employmentMode, placed, modifiers, buildingOperation: current.buildingOperation });
      }
      for (const order of dueRecruits) {
        // Only someone who can do the job answers the advertisement.
        while (!suitedTo(this.nextCitizenId, order.buildingType)) this.nextCitizenId++;
        const id = this.nextCitizenId++;
        citizenIds.push(id);
        citizenProfiles[id] = { ...createCitizenProfile(id, nextMonthIndex, "Overseas", order.education), arrivalDockId: dock.id };
      }
      nextPopulation = citizenIds.length;
      immigration.citizenIds = citizenIds;
      immigration.citizenProfiles = citizenProfiles;
      immigration.recruitmentOrders = this.state.recruitmentOrders.filter((order) => order.arrivesAt > nextMonthIndex);
      if (!notice) notice = `${dueRecruits.length} recruited worker(s) arrived through the Dock. They apply for available qualified jobs; the original workplace is not guaranteed.`;
    } else if (dueRecruits.length && !notice) notice = `${dueRecruits.length} recruited worker(s) are waiting for an open Dock.`;
    const breakdown = current.balanceBreakdown;
    for (const category of ["grant", "tourism", "interest", "aid", "security", "payroll", "upkeep", "buildings"] as const) {
      if (!(tourism && category === "tourism")) this.note(category, breakdown[category]);
    }
    if (tourism) this.note("tourism", tourism.flow.revenue);
    this.note("exports", inventory ? inventory.revenue : breakdown.exports);
    this.note("docking", dockingFees);
    this.note("imports", inventory ? -inventory.importCost : 0);
    this.note("services", this.state.paidServices ? 0 : breakdown.services);
    this.note("raids", -raided);
    this.update({
      money: this.state.money + monthlyBalance - raided,
      population: nextPopulation,
      aidPrograms: aid.remaining,
      tradeDeals: this.state.tradeDeals.filter((deal) => deal.until > nextMonthIndex),
      ...(tourism ? {
        visitors: tourism.visitors, tourismCredit: tourism.credit, tourismReputation: tourism.reputation,
        tourismFlow: tourism.flow, tourismReceipts: tourism.receipts,
      } : {}),
      ...(migration ? {
        immigrationCredit: migration.credit,
        lastMigration: { month: currentMonthIndex(this.state), attractiveness: migration.attractiveness, capacity: migration.capacity, arrivals: migration.arrivals, departures: 0 },
      } : {}),
      ...(inventory ? {
        inventories: inventory.inventories, inbound: inventory.inbound, nextFreighterAt: inventory.nextFreighterAt,
        lastTrade: { month: currentMonthIndex(this.state), exports: inventory.revenue, imports: inventory.importCost, airCargo: inventory.airCargoFlew, freighter: inventory.freighterArrived },
        lastFreighter: inventory.freighterArrived ? { month: currentMonthIndex(this.state), sold: inventory.sold, revenue: inventory.revenue } : this.state.lastFreighter,
        goodsFlow: {
          harvested: Object.values(inventory.harvested).reduce((sum, amount) => sum + (amount ?? 0), 0),
          processed: Object.values(inventory.processed).reduce((sum, amount) => sum + (amount ?? 0), 0),
          hauled: inventory.hauled, fullStorage: inventory.fullStorage, routes: inventory.routes,
        },
      } : {}),
      gunboats: naval.gunboats,
      rebels,
      rngSeed: seed,
      superpowers,
      month: nextMonth,
      year: nextYear,
      gameOver,
      paused: Boolean(gameOver),
      activeEdicts,
      prisoners,
      citizenNeeds: Object.fromEntries(this.state.citizenIds.map((id) => [id,
        this.state.prisoners.some((entry) => entry.citizenId === id) ? this.state.citizenNeeds[id]
          : decayCitizenNeeds(this.state.citizenNeeds[id], modifiers.foodConsumptionMultiplier * (this.state.housingMode === "market" ? 1.75 : 1), healthDecay, modifiers.churchNeed)])),
      citizenServiceUsage: {},
      serviceReceipts: {}, lastServiceRevenue: Object.values(this.state.serviceReceipts).reduce((sum, amount) => sum + amount, 0),
      ...(careers ?? {}),
      ...immigration,
      notice: notice || this.state.notice,
      ...calculate(placed, nextPopulation, nextEducated, modifiers, this.state.money + monthlyBalance - raided, superpowers, nextMonthIndex, nextPopulation - prisoners.length),
    });
    const resources = advanceResources(this.state.placed, current.buildingProductivity, current.buildingOperation);
    if (resources.placed !== this.state.placed && !this.state.gameOver) {
      this.update({
        placed: resources.placed, ...this.simulate(resources.placed),
        ...(resources.notices.length ? { notice: resources.notices.join(" ") } : {}),
      });
    }
    this.collectRent();
    this.collectPolicyIncome();
    this.advanceFood();
    this.paySocialSecurity();
    this.advanceStreetCrime();
    // The most disaffected may take up arms before others give up and emigrate.
    this.advanceDraft();
    this.advanceRebellion();
    this.advanceBattles(naval.invader);
    this.advanceMarches();
    this.advanceDemands();
    this.advanceEmigration();
    this.advanceLifeMonth();
    this.advanceShacks();
    this.advanceWeather();
    this.advanceElectionMonth();
    this.reckon();
    this.update({ averageRespect: averageRespect(this.state) });
    this.closeLedgerMonth();
    this.warnOfLosses();
  }

  /** Twice a year, says so if the island is running out of money. */
  private warnOfLosses() {
    if (this.state.gameOver || this.state.employmentMode !== "individual" || currentMonthIndex(this.state) % lossMonths !== 0) return;
    const drain = treasuryDrain(this.state.ledgerHistory, this.state.money);
    if (drain) this.update({ notice: `The treasury is losing about $${drain.loss.toLocaleString()} a month. Biggest cost: ${ledgerLabels[drain.cost].toLowerCase()}.` });
  }
}

/** Months between elections: sooner where people expect a say. */
export function electionGap(democracy = 50): number {
  return democracy >= 75 ? 36 : democracy <= 25 ? 60 : 48;
}

const homeCount = (placed: readonly PlacedBuilding[]) => placed.reduce((sum, building) => sum + (isHome(building.type) && !building.underConstruction ? 1 : 0), 0);

/** The average respect of adult citizens, or null on an island with none (or no personal ratings). */
export function averageRespect(state: GameSnapshot): number | null {
  if (state.housingMode !== "market") return null;
  const adults = state.citizenIds.filter((id) => isAdult(state, id));
  if (!adults.length) return null;
  return Math.round(adults.reduce((sum, id) => sum + (citizenStatus(state, id)?.respect ?? 50), 0) / adults.length);
}

export const game = new GameState();
