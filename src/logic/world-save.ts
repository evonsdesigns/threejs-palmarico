import { buildingFootprint, buildings, type BuildingType } from "./game";
import { shacksMakingWay } from "./construction";
import { citizenNeedIds, citizenServiceNeeds, type CitizenNeed } from "./citizen-needs";
import { parseGameSave, trueValue, type GameSave } from "./game-save";
import { parseTerrainSave, type TerrainSave } from "./terrain";
import { createCitizenProfile } from "./citizen-profiles";
import { seedCareerProfiles } from "./employment";
import { schoolCourse, type SchoolCourse } from "./education";
import { arrayValue, booleanValue, dictionaryValue, enumValue, idValue, invalidSave, nullable, optional, numberValue, numericKey, objectValue, recordValue, stringValue, uniqueIds, type Parser, withDefault } from "./save-validation";

interface SavedRoute {
  path: { x: number; z: number }[] | null;
  stride: number;
}

export interface SavedResident extends SavedRoute {
  citizenId: number;
  x: number;
  z: number;
  step: number;
  wait: number;
  speed: number;
  insideId: number | null;
  insideRole: "staff" | "guest" | "resident" | "student" | null;
  serviceId: number | null;
  visit: { buildingId: number; need: CitizenNeed } | { buildingId: number; course: SchoolCourse } | { buildingId: number; profession: BuildingType } | null;
  blockedTime: number;
  /** No longer used. */
  avoiding: boolean;
  /** Where the stretch they are walking began. */
  from: { x: number; z: number } | null;
  retreating: boolean;
}

export interface ResidentSave {
  rngSeed: number;
  people: SavedResident[];
  officers: (SavedRoute & { orderId: number; x: number; z: number; retry: number })[];
}

export interface SavedTree {
  x: number;
  y: number;
  z: number;
  seed: number;
  kind: "palm" | "fan-palm" | "broadleaf" | "tall-broadleaf";
  /** Waiting for a laborer to fell it. */
  marked?: true;
  grown?: number;
}

export interface SavedSapling {
  /** The logging camp it grows back for. */
  camp: number;
  x: number;
  y: number;
  z: number;
  seed: number;
  kind: SavedTree["kind"];
  grown: number;
}

export interface WorldSave {
  version: 25;
  savedAt: string;
  game: GameSave;
  terrain: TerrainSave;
  trees: SavedTree[];
  /** Young trees growing back around logging camps. */
  saplings: SavedSapling[];
  residents: ResidentSave;
  view: {
    dayElapsed: number;
    camera: { x: number; y: number; z: number };
    target: { x: number; y: number; z: number };
    zoom: number;
    grid: 0 | 1 | 2;
  };
}

export function parseWorldSave(value: unknown): WorldSave {
  const source = recordValue(value, "save");
  const legacyWork = [1, 2, 3, 4, 5, 6].some((version) => source.version === version);
  if (legacyWork) {
    const state = recordValue(recordValue(source.game, "save.game").state, "save.game.state");
    if (state.workExperienceMode !== undefined) invalidSave("save.game.state.workExperienceMode", "work attendance is not part of this legacy format");
    if (state.citizenProfiles !== undefined) Object.entries(recordValue(state.citizenProfiles, "save.game.state.citizenProfiles")).forEach(([id, value]) => {
      if (recordValue(value, `save.game.state.citizenProfiles.${id}`).lastWorkedAt !== undefined) invalidSave(`save.game.state.citizenProfiles.${id}`, "work attendance dates are not part of this legacy format");
    });
    const residents = recordValue(source.residents, "save.residents");
    if (Array.isArray(residents.people)) residents.people.forEach((value) => {
      const person = recordValue(value, "save.residents.people");
      if (person.visit && recordValue(person.visit, "save.residents.people.visit").profession !== undefined) invalidSave("save.residents.people", "pending work shifts are not part of this legacy format");
    });
  }
  const legacyHousing = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].some((version) => source.version === version);
  if (legacyHousing) {
    const state = recordValue(recordValue(source.game, "save.game").state, "save.game.state");
    for (const key of ["housingMode", "lastRent"]) {
      if (state[key] !== undefined) invalidSave(`save.game.state.${key}`, "rent is not part of this legacy format");
    }
    if (Array.isArray(state.placed)) state.placed.forEach((item, index) => {
      if (recordValue(item, `save.game.state.placed[${index}]`).rent !== undefined) invalidSave(`save.game.state.placed[${index}].rent`, "rent is not part of this legacy format");
    });
  }
  const legacyEconomy = [1, 2, 3, 4, 5, 6, 7, 8, 9].some((version) => source.version === version);
  if (legacyEconomy) {
    const state = recordValue(recordValue(source.game, "save.game").state, "save.game.state");
    for (const key of ["economyMode", "inventories", "inbound", "nextFreighterAt", "lastFreighter", "lastTrade"]) {
      if (state[key] !== undefined) invalidSave(`save.game.state.${key}`, "inventories are not part of this legacy format");
    }
  }
  const legacyLife = [1, 2, 3, 4, 5, 6, 7, 8].some((version) => source.version === version);
  if (legacyLife) {
    const state = recordValue(recordValue(source.game, "save.game").state, "save.game.state");
    if (state.lifeMode !== undefined) invalidSave("save.game.state.lifeMode", "families are not part of this legacy format");
    if (state.citizenProfiles !== undefined) Object.entries(recordValue(state.citizenProfiles, "save.game.state.citizenProfiles")).forEach(([id, value]) => {
      const profile = recordValue(value, `save.game.state.citizenProfiles.${id}`);
      if (profile.spouseId !== undefined || profile.parentIds !== undefined) invalidSave(`save.game.state.citizenProfiles.${id}`, "family links are not part of this legacy format");
    });
  }
  const legacyConstruction = [1, 2, 3, 4, 5, 6, 7].some((version) => source.version === version);
  if (legacyConstruction) {
    const state = recordValue(recordValue(source.game, "save.game").state, "save.game.state");
    for (const key of ["constructionMode", "constructionSites"]) {
      if (state[key] !== undefined) invalidSave(`save.game.state.${key}`, "construction sites are not part of this legacy format");
    }
    if (Array.isArray(state.placed)) state.placed.forEach((item, index) => {
      if (recordValue(item, `save.game.state.placed[${index}]`).underConstruction !== undefined) invalidSave(`save.game.state.placed[${index}].underConstruction`, "construction sites are not part of this legacy format");
    });
  }
  const legacySchooling = [1, 2, 3, 4, 5].some((version) => source.version === version);
  if (legacySchooling) {
    const state = recordValue(recordValue(source.game, "save.game").state, "save.game.state");
    for (const key of ["schoolingMode", "citizenSchools"]) {
      if (state[key] !== undefined) invalidSave(`save.game.state.${key}`, "school attendance is not part of this legacy format");
    }
    if (state.citizenProfiles !== undefined) Object.entries(recordValue(state.citizenProfiles, "save.game.state.citizenProfiles")).forEach(([id, value]) => {
      if (recordValue(value, `save.game.state.citizenProfiles.${id}`).learning !== undefined) invalidSave(`save.game.state.citizenProfiles.${id}`, "learning progress is not part of this legacy format");
    });
    const residents = recordValue(source.residents, "save.residents");
    if (Array.isArray(residents.people)) residents.people.forEach((value) => {
      const person = recordValue(value, "save.residents.people");
      if (person.insideRole === "student" || person.visit && recordValue(person.visit, "save.residents.people.visit").course !== undefined) invalidSave("save.residents.people", "student routines are not part of this legacy format");
    });
  }
  if (source.version === 1 || source.version === 2 || source.version === 3 || source.version === 4) {
    const state = recordValue(recordValue(source.game, "save.game").state, "save.game.state");
    for (const key of ["recruitmentOrders", "overseasHires"]) {
      if (state[key] !== undefined) invalidSave(`save.game.state.${key}`, "recruitment is not part of this legacy format");
    }
    if (state.citizenProfiles !== undefined) {
      Object.entries(recordValue(state.citizenProfiles, "save.game.state.citizenProfiles")).forEach(([id, value]) => {
        if (recordValue(value, `save.game.state.citizenProfiles.${id}`).arrivalDockId !== undefined) invalidSave(`save.game.state.citizenProfiles.${id}`, "arrival docks are not part of this legacy format");
      });
    }
  }
  if (source.version === 1 || source.version === 2 || source.version === 3) {
    const game = recordValue(source.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    if (state.employmentDismissals !== undefined) invalidSave("save.game.state.employmentDismissals", "dismissals are not part of this legacy format");
    if (Array.isArray(state.placed)) state.placed.forEach((item, index) => {
      const building = recordValue(item, `save.game.state.placed[${index}]`);
      if (building.workerLimit !== undefined) invalidSave(`save.game.state.placed[${index}].workerLimit`, "vacancy limits are not part of this legacy format");
    });
    if (source.version === 3) value = { ...source, version: 4, game: { ...game, state: { ...state, employmentDismissals: [] } } };
  }
  if (source.version === 1 || source.version === 2) {
    const game = recordValue(source.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    if (source.version === 1 && state.citizenProfiles !== undefined) invalidSave("save.game.state.citizenProfiles", "profiles are not part of version 1");
    for (const key of ["employmentMode", "citizenWorkplaces", "educationProgress"]) {
      if (state[key] !== undefined) invalidSave(`save.game.state.${key}`, "employment is not part of this legacy format");
    }
    const year = numberValue(1950, 50000, true)(state.year, "save.game.state.year");
    const month = numberValue(1, 12, true)(state.month, "save.game.state.month");
    const citizenIds = arrayValue(idValue)(state.citizenIds, "save.game.state.citizenIds");
    const legacyProfiles = source.version === 1 ? Object.fromEntries(citizenIds.map((id) => [id,
      createCitizenProfile(id, year * 12 + month - 1, id <= 8 ? "Palmarico" : "Overseas")]))
      : Object.fromEntries(Object.entries(dictionaryValue(objectValue({
        name: stringValue, bornAt: numberValue(0, Number.MAX_SAFE_INTEGER, true),
        arrivedAt: numberValue(0, Number.MAX_SAFE_INTEGER, true), birthplace: enumValue(["Palmarico", "Overseas"] as const),
        wealth: numberValue(0),
      }), numericKey)(state.citizenProfiles, "save.game.state.citizenProfiles")).map(([id, profile]) =>
        [id, { ...profile, education: "none" as const, experience: {} }]));
    if (citizenIds.some((id) => !legacyProfiles[id]) || Object.keys(legacyProfiles).length !== citizenIds.length) invalidSave("save.game.state.citizenProfiles", "legacy profile population disagrees");
    const educated = objectValue({ highSchool: numberValue(0, 100000), college: numberValue(0, 100000) })(state.educated, "save.game.state.educated");
    if (educated.highSchool + educated.college > citizenIds.length) invalidSave("save.game.state.educated", "education exceeds population");
    const citizenProfiles = seedCareerProfiles(legacyProfiles, citizenIds, educated);
    value = { ...source, version: 4, game: { ...game, state: {
      ...state, citizenProfiles, employmentMode: "pooled",
      citizenWorkplaces: Object.fromEntries(citizenIds.map((id) => [id, null])),
      educationProgress: { highSchool: educated.highSchool % 1, college: educated.college % 1 },
      employmentDismissals: [],
    } } };
  }
  if (source.version === 1 || source.version === 2 || source.version === 3 || source.version === 4) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    value = { ...migrated, version: 5, game: { ...game, state: { ...state, recruitmentOrders: [], overseasHires: 0 } } };
  }
  if (legacySchooling) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    const ids = arrayValue(idValue)(state.citizenIds, "save.game.state.citizenIds");
    value = { ...migrated, version: 6, game: { ...game, state: {
      ...state, schoolingMode: "credits", citizenSchools: Object.fromEntries(ids.map((id) => [id, null])),
    } } };
  }
  if (legacyWork) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    value = { ...migrated, version: 7, game: { ...game, state: { ...state, workExperienceMode: "assigned" } } };
  }
  if (legacyConstruction) {
    // Existing islands keep instant placement until the player converts them in the game menu.
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    value = { ...migrated, version: 8, game: { ...game, state: { ...state, constructionMode: "instant", constructionSites: [] } } };
  }
  if (legacyLife) {
    // Existing islands keep an all-adult population until the player enables families.
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    value = { ...migrated, version: 9, game: { ...game, state: { ...state, lifeMode: "adults" } } };
  }
  if (legacyEconomy) {
    // Existing islands keep monthly aggregate export income until the player converts them.
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    // The freighter date is unused by aggregate economies; conversion schedules a real call.
    value = { ...migrated, version: 10, game: { ...game, state: {
      ...state, economyMode: "aggregate", inventories: {}, inbound: {}, nextFreighterAt: 1950 * 12 + 3, lastFreighter: null, lastTrade: null,
    } } };
  }
  if (legacyHousing) {
    // Existing islands keep capacity-based housing until the player enables the market.
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    value = { ...migrated, version: 11, game: { ...game, state: { ...state, housingMode: "capacity", lastRent: 0 } } };
  }
  if ([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].some((version) => source.version === version)) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    value = { ...migrated, version: 12, game: { ...game, state: { ...state, paidServices: false, serviceReceipts: {}, lastServiceRevenue: 0 } } };
  }
  if ([13, 14, 15, 16, 17, 18, 19, 20, 21, 22].some((version) => source.version === version)) value = { ...recordValue(value, "save"), version: 23 };
  if (typeof source.version === "number" && source.version < 23) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    if (state.leader === undefined) value = { ...migrated, game: { ...game, state: { ...state, leader: null } } };
  }
  if (typeof source.version === "number" && source.version < 22) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    if (state.foodStocks === undefined) value = { ...migrated, game: { ...game, state: { ...state, foodStocks: {}, mealsEaten: 0, foodReport: { produced: 0, eaten: 0, stored: 0, unfed: 0, hungry: 0, starved: 0, famine: false } } } };
  }
  if (typeof source.version === "number" && source.version < 21) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    if (state.islandHistory === undefined) value = { ...migrated, game: { ...game, state: { ...state, islandHistory: [] } } };
  }
  if (typeof source.version === "number" && source.version < 20) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    if (state.visitors === undefined) value = { ...migrated, game: { ...game, state: { ...state, visitors: [], tourismCredit: 0, tourismReputation: 60 } } };
  }
  if (typeof source.version === "number" && source.version < 19) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    if (state.aidPrograms === undefined) value = { ...migrated, game: { ...game, state: { ...state, aidPrograms: [], buildingGrants: [] } } };
  }
  if (typeof source.version === "number" && source.version < 18) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    if (state.crimeLog === undefined) value = { ...migrated, game: { ...game, state: { ...state, crimeLog: [] } } };
  }
  if (typeof source.version === "number" && source.version < 17) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    if (state.rebelBand === undefined) value = { ...migrated, game: { ...game, state: { ...state, rebelBand: [], unrest: { protest: 0, coup: 0, strikeUntil: null } } } };
  }
  if (typeof source.version === "number" && source.version < 16) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    if (state.politicalHistory === undefined) value = { ...migrated, game: { ...game, state: { ...state, politicalHistory: [], electionHistory: state.lastElectionResult ? [state.lastElectionResult] : [], policyLog: [] } } };
  }
  if (typeof source.version === "number" && source.version < 15) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    if (state.immigrationCredit === undefined) value = { ...migrated, game: { ...game, state: { ...state, immigrationCredit: 0, lastMigration: null } } };
  }
  if ([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].some((version) => source.version === version)) {
    // Older islands open fresh books at their current treasury.
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    const year = numberValue(1950, 50000, true)(state.year, "save.game.state.year");
    const month = numberValue(1, 12, true)(state.month, "save.game.state.month");
    const money = numberValue()(state.money, "save.game.state.money");
    value = { ...migrated, version: 23, game: { ...game, state: {
      ...state, ledger: state.ledger ?? { month: year * 12 + month - 1, opening: money, entries: {} }, ledgerHistory: state.ledgerHistory ?? [],
    } } };
  }
  if (recordValue(value, "save").version === 23) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    value = { ...migrated, version: 24, game: { ...game, state: { ...state, cropMode: state.cropMode ?? "instant" } } };
  }
  if (recordValue(value, "save").version === 24) {
    const migrated = recordValue(value, "save");
    const game = recordValue(migrated.game, "save.game");
    const state = recordValue(game.state, "save.game.state");
    value = { ...migrated, version: 25, game: { ...game, state: { ...state, evictions: state.evictions ?? [] } } };
  }
  const coordinate = numberValue(-100000, 100000);
  const profession = enumValue(buildings.map((building) => building.id));
  const nonnegative = numberValue(0);
  const tile = numberValue(-1024, 1024, true);
  const path = nullable(arrayValue(objectValue({ x: tile, z: tile }), 10000));
  const position = objectValue({ x: coordinate, y: coordinate, z: coordinate });
  const parser: Parser<WorldSave> = objectValue({
    version: enumValue([25] as const), savedAt: stringValue,
    game: (value) => parseGameSave(value), terrain: (value) => parseTerrainSave(value),
    trees: arrayValue(objectValue({
      x: coordinate, y: coordinate, z: coordinate, seed: numberValue(0, 1),
      kind: enumValue(["palm", "fan-palm", "broadleaf", "tall-broadleaf"] as const), marked: optional(trueValue), grown: optional(numberValue(0, 1)),
    })),
    saplings: withDefault(arrayValue(objectValue({
      camp: idValue, x: coordinate, y: coordinate, z: coordinate, seed: numberValue(0, 1),
      kind: enumValue(["palm", "fan-palm", "broadleaf", "tall-broadleaf"] as const), grown: numberValue(0, 1),
    })), () => []),
    residents: objectValue({
      rngSeed: numberValue(0, 0xffffffff, true),
      people: arrayValue(objectValue({
        citizenId: idValue, x: coordinate, z: coordinate, step: numberValue(0, 3, true),
        wait: nonnegative, stride: nonnegative, speed: numberValue(0.1, 20),
        insideId: nullable(idValue), insideRole: nullable(enumValue(["staff", "guest", "resident", "student"] as const)),
        serviceId: nullable(idValue), visit: nullable((value, path) => {
          const source = recordValue(value, path);
          return source.course !== undefined
            ? objectValue({ buildingId: idValue, course: enumValue(["high-school", "college"] as const) })(value, path)
            : source.profession !== undefined ? objectValue({ buildingId: idValue, profession })(value, path)
            : objectValue({ buildingId: idValue, need: enumValue(citizenNeedIds) })(value, path);
        }),
        path, blockedTime: nonnegative, avoiding: booleanValue, retreating: booleanValue,
        from: withDefault(nullable(objectValue({ x: coordinate, z: coordinate })), () => null),
      })),
      officers: arrayValue(objectValue({
        orderId: idValue, x: coordinate, z: coordinate, stride: nonnegative, path, retry: nonnegative,
      })),
    }),
    view: objectValue({
      dayElapsed: nonnegative, camera: position, target: position, zoom: numberValue(0.01, 1000),
      grid: enumValue([0, 1, 2] as const),
    }),
  });
  const save = parser(value, "save");
  if (!Number.isFinite(Date.parse(save.savedAt))) invalidSave("save.savedAt", "invalid timestamp");
  const state = save.game.state;
  const living = new Set(state.citizenIds);
  const buildingIds = new Map(state.placed.map((building) => [building.id, building]));
  uniqueIds(save.residents.people.map((person) => person.citizenId), "save.residents");
  uniqueIds(save.residents.officers.map((person) => person.orderId), "save.residents.officers");
  if (save.residents.people.length !== state.population) invalidSave("save.residents", "population does not match routines");
  const halfWorld = save.terrain.size * 2;
  const onIsland = (x: number, z: number) => x >= -halfWorld && x < halfWorld && z >= -halfWorld && z < halfWorld;
  const footprints = state.placed.map(buildingFootprint);
  // Shacks waiting to be cleared stand on the lot of the building replacing them, and nowhere else.
  const makingWay = shacksMakingWay(state.constructionSites);
  const lots = new Map<string, number>();
  const shackTiles = new Set<string>();
  footprints.forEach((footprint, index) => {
    const id = state.placed[index].id;
    const half = save.terrain.size / 2;
    if (footprint.minX < -half || footprint.minZ < -half || footprint.minX + footprint.sizeX > half
      || footprint.minZ + footprint.sizeZ > half) {
      invalidSave("save.game.state.placed", "buildings overlap or lie outside the island");
    }
    for (let x = footprint.minX; x < footprint.minX + footprint.sizeX; x++) {
      for (let z = footprint.minZ; z < footprint.minZ + footprint.sizeZ; z++) {
        const key = `${x},${z}`;
        if (makingWay.has(id) ? shackTiles.has(key) : lots.has(key)) invalidSave("save.game.state.placed", "buildings overlap or lie outside the island");
        if (makingWay.has(id)) shackTiles.add(key);
        else lots.set(key, id);
      }
    }
  });
  state.placed.forEach((building, index) => {
    const successor = makingWay.get(building.id);
    if (successor === undefined) return;
    const { minX, minZ, sizeX, sizeZ } = footprints[index];
    for (let x = minX; x < minX + sizeX; x++) for (let z = minZ; z < minZ + sizeZ; z++) {
      const lot = lots.get(`${x},${z}`);
      if (lot !== undefined && lot !== successor) invalidSave("save.game.state.placed", "buildings overlap or lie outside the island");
    }
  });
  for (const person of save.residents.people) {
    if (!living.has(person.citizenId) || !onIsland(person.x, person.z)) invalidSave("save.residents", "invalid citizen or position");
    if ((person.insideId === null) !== (person.insideRole === null)) invalidSave("save.residents", "indoor role and location disagree");
    if (person.insideId !== null && !buildingIds.has(person.insideId)) invalidSave("save.residents", "missing indoor building");
    if (person.serviceId !== null && !buildingIds.has(person.serviceId)) invalidSave("save.residents", "missing service destination");
    if (person.visit) {
      const building = buildingIds.get(person.visit.buildingId);
      if (!building || person.visit.buildingId !== person.insideId) invalidSave("save.residents", "invalid pending visit");
      if ("course" in person.visit) {
        if (person.insideRole !== "student" || schoolCourse(building.type) !== person.visit.course
          || state.schoolingMode !== "attendance" || state.citizenSchools[person.citizenId] !== building.id
          || state.citizenProfiles[person.citizenId].learning?.lastAttendedAt === state.year * 12 + state.month - 1) invalidSave("save.residents", "invalid pending school attendance");
      } else if ("profession" in person.visit) {
        if (person.insideRole !== "staff" || building.type !== person.visit.profession
          || state.workExperienceMode !== "attendance" || state.citizenWorkplaces[person.citizenId] !== building.id
          || state.citizenProfiles[person.citizenId].lastWorkedAt === state.year * 12 + state.month - 1) invalidSave("save.residents", "invalid pending work experience");
      } else if (person.insideRole !== "guest" || !citizenServiceNeeds(building).includes(person.visit.need)) invalidSave("save.residents", "invalid pending service reward");
    }
    const indoor = person.insideId === null ? undefined : buildingIds.get(person.insideId);
    if (indoor?.underConstruction) invalidSave("save.residents", "unfinished buildings cannot be entered");
    if (indoor?.type === "road" || (person.serviceId !== null && buildingIds.get(person.serviceId)?.type === "road")) invalidSave("save.residents", "roads are outdoor travel surfaces, not indoor destinations");
    if (person.insideRole === "student" && (!indoor || !schoolCourse(indoor.type))) invalidSave("save.residents", "student is inside a non-school building");
    if (person.path?.some((tile) => !onIsland((tile.x + 0.5) * 2, (tile.z + 0.5) * 2))) invalidSave("save.residents", "route leaves the island");
  }
  for (const officer of save.residents.officers) {
    if (!state.citizenOrders.some((order) => order.id === officer.orderId) || !onIsland(officer.x, officer.z)
      || officer.path?.some((tile) => !onIsland((tile.x + 0.5) * 2, (tile.z + 0.5) * 2))) invalidSave("save.residents.officers", "invalid dispatched unit");
  }
  for (const tree of [...save.trees, ...save.saplings]) {
    if (!onIsland(tree.x, tree.z)) invalidSave("save.trees", "tree lies outside the island");
  }
  return save;
}

export function decodeWorldSave(text: string): WorldSave {
  if (text.length > 16000000) throw new Error("Save file exceeds the 16 MB limit.");
  return parseWorldSave(JSON.parse(text));
}
