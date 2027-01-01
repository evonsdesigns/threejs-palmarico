import { isPlant } from "../logic/landscaping";
import * as THREE from "three";
import type { BuildingType, FarmCrop } from "../logic/game";
import { createKit, type Kit } from "./models/kit";
import { buildHouse } from "./models/house";
import { buildCountryHouse } from "./models/country-house";
import { buildBungalow } from "./models/bungalow";
import { buildBunkhouse } from "./models/bunkhouse";
import { buildApartment } from "./models/apartment";
import { buildTenement } from "./models/tenement";
import { buildCondominium } from "./models/condominium";
import { buildLuxuryHouse } from "./models/luxury-house";
import { buildRanch } from "./models/ranch";
import { buildShack } from "./models/shack";
import { buildPorchShack, buildThatchShack, buildTinShack } from "./models/shack-kinds";
import { buildRubble } from "./models/rubble";
import { buildPub } from "./models/pub";
import { buildRestaurant } from "./models/restaurant";
import { buildFarm } from "./models/farm";
import { buildMarket } from "./models/market";
import { buildClinic } from "./models/clinic";
import { buildTeamstersOffice } from "./models/teamsters-office";
import { buildJewelryFactory } from "./models/jewelry-factory";
import { buildFurnitureFactory } from "./models/furniture-factory";
import { buildCigarFactory } from "./models/cigar-factory";
import { buildRumDistillery } from "./models/rum-distillery";
import { buildLumberMill } from "./models/lumber-mill";
import { buildCannery } from "./models/cannery";
import { buildLoggingCamp } from "./models/logging-camp";
import { buildMine } from "./models/mine";
import { buildFishermansWharf } from "./models/fishermans-wharf";
import { buildElectricSubstation } from "./models/electric-substation";
import { buildConstructionOffice } from "./models/construction-office";
import { buildBank } from "./models/bank";
import { buildElectricPowerPlant } from "./models/electric-power-plant";
import { buildDock } from "./models/dock";
import { buildAirport } from "./models/airport";
import { buildGuardStation } from "./models/guard-station";
import { buildImmigrationOffice } from "./models/immigration-office";
import { buildNewspaper } from "./models/newspaper";
import { buildRadioStation } from "./models/radio-station";
import { buildPoliceStation } from "./models/police-station";
import { buildDiplomaticMinistry } from "./models/diplomatic-ministry";
import { buildTvStation } from "./models/tv-station";
import { buildArmory } from "./models/armory";
import { buildPrison } from "./models/prison";
import { buildArmyBase } from "./models/army-base";
import { buildColonialFort } from "./models/colonial-fort";
import { buildChurch } from "./models/church";
import { buildHighSchool } from "./models/high-school";
import { buildHospital } from "./models/hospital";
import { buildCollege } from "./models/college";
import { buildCathedral } from "./models/cathedral";
import { buildGourmetRestaurant } from "./models/gourmet-restaurant";
import { buildCabaret } from "./models/cabaret";
import { buildMovieTheater } from "./models/movie-theater";
import { buildNightclub } from "./models/nightclub";
import { buildCasino } from "./models/casino";
import { buildConservatory } from "./models/conservatory";
import { buildElPrezHome } from "./models/el-prez-home";
import { buildSportsComplex } from "./models/sports-complex";
import { buildArchaeologicalSite } from "./models/archaeological-site";
import { buildDutyFreeShop } from "./models/duty-free-shop";
import { buildSouvenirShop } from "./models/souvenir-shop";
import { buildScenicOutlook } from "./models/scenic-outlook";
import { buildBeachVilla } from "./models/beach-villa";
import { buildPool } from "./models/pool";
import { buildSpa } from "./models/spa";
import { buildTennisCourt } from "./models/tennis-court";
import { buildBeachSite } from "./models/beach-site";
import { buildCheapMotel } from "./models/cheap-motel";
import { buildMarina } from "./models/marina";
import { buildMiniatureGolf } from "./models/miniature-golf";
import { buildNaturePreserve } from "./models/nature-preserve";
import { buildHotel } from "./models/hotel";
import { buildLuxuryHotel } from "./models/luxury-hotel";
import { buildFlowers, buildHedgerow, buildPalmTree, buildShadeTree, buildShrubs, plantKinds } from "./models/landscaping";
import { buildSmallFountain } from "./models/small-fountain";
import { buildLargeFountain } from "./models/large-fountain";
import { buildStatue } from "./models/statue";
import { buildRoad } from "./models/road";

export type SettlementBuildingType = Exclude<BuildingType, "palace">;

const builders: Record<SettlementBuildingType, (kit: Kit, crop: FarmCrop, kind: number) => void> = {
  road: buildRoad,
  "house": buildHouse,
  "country-house": buildCountryHouse,
  "bungalow": buildBungalow,
  "bunkhouse": buildBunkhouse,
  "apartment": buildApartment,
  "tenement": buildTenement,
  "condominium": buildCondominium,
  "luxury-house": buildLuxuryHouse,
  "ranch": buildRanch,
  "shack": buildShack,
  "rubble": buildRubble,
  "pub": buildPub,
  "restaurant": buildRestaurant,
  farm: (kit, crop) => buildFarm(kit, crop),
  "market": buildMarket,
  "clinic": buildClinic,
  "teamsters-office": buildTeamstersOffice,
  "jewelry-factory": buildJewelryFactory,
  "furniture-factory": buildFurnitureFactory,
  "cigar-factory": buildCigarFactory,
  "rum-distillery": buildRumDistillery,
  "lumber-mill": buildLumberMill,
  "cannery": buildCannery,
  "logging-camp": buildLoggingCamp,
  "mine": buildMine,
  "fishermans-wharf": buildFishermansWharf,
  "electric-substation": buildElectricSubstation,
  "construction-office": buildConstructionOffice,
  "bank": buildBank,
  "electric-power-plant": buildElectricPowerPlant,
  "dock": buildDock,
  "airport": buildAirport,
  "guard-station": buildGuardStation,
  "immigration-office": buildImmigrationOffice,
  "newspaper": buildNewspaper,
  "radio-station": buildRadioStation,
  "police-station": buildPoliceStation,
  "diplomatic-ministry": buildDiplomaticMinistry,
  "tv-station": buildTvStation,
  "armory": buildArmory,
  "prison": buildPrison,
  "army-base": buildArmyBase,
  "colonial-fort": buildColonialFort,
  "church": buildChurch,
  "high-school": buildHighSchool,
  "hospital": buildHospital,
  "college": buildCollege,
  "cathedral": buildCathedral,
  "gourmet-restaurant": buildGourmetRestaurant,
  "cabaret": buildCabaret,
  "movie-theater": buildMovieTheater,
  "nightclub": buildNightclub,
  "casino": buildCasino,
  "conservatory": buildConservatory,
  "el-prez-home": buildElPrezHome,
  "sports-complex": buildSportsComplex,
  "archaeological-site": buildArchaeologicalSite,
  "duty-free-shop": buildDutyFreeShop,
  "souvenir-shop": buildSouvenirShop,
  "scenic-outlook": buildScenicOutlook,
  "beach-villa": buildBeachVilla,
  "pool": buildPool,
  "spa": buildSpa,
  "tennis-court": buildTennisCourt,
  "beach-site": buildBeachSite,
  "cheap-motel": buildCheapMotel,
  "marina": buildMarina,
  "miniature-golf": buildMiniatureGolf,
  "nature-preserve": buildNaturePreserve,
  "hotel": buildHotel,
  "luxury-hotel": buildLuxuryHotel,
  "small-fountain": buildSmallFountain,
  "large-fountain": buildLargeFountain,
  "statue": buildStatue,
  "flowers": (kit, _, kind) => buildFlowers(kit, kind),
  "hedgerow": (kit, _, kind) => buildHedgerow(kit, kind),
  "shrubs": (kit, _, kind) => buildShrubs(kit, kind),
  "shade-tree": (kit, _, kind) => buildShadeTree(kit, kind),
  "palm-tree": (kit, _, kind) => buildPalmTree(kit, kind),
};

/** Shacks come in four designs so a cluster of them never looks stamped out. */
export const shackKinds = [buildShack, buildThatchShack, buildTinShack, buildPorchShack];

/** How many designs there are of a building; `kind` picks among them. */
export function designsOf(type: BuildingType): number {
  return type === "shack" ? shackKinds.length : isPlant(type) ? plantKinds : 1;
}

export function createSettlementBuilding(type: SettlementBuildingType, ghost = false, crop: FarmCrop = "corn", kind = 0): THREE.Group {
  const kit = createKit(ghost);
  if (type === "shack") shackKinds[kind % shackKinds.length](kit);
  else builders[type](kit, crop, kind % designsOf(type));
  return kit.finish();
}
