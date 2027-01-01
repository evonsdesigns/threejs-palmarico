import { isPlant } from "../logic/landscaping";
import * as THREE from "three";
import { buildingFootprint, buildings, type BuildingType, type GameSnapshot, planCitizenAssignments, type ResidentPlan, roadMovementMultiplier, roadPreference } from "../logic/game";
import { camouflage, camouflageBlotches, citizenAppearance, citizenShirts, citizenSkins, citizenWorkShirts, outfitColors, plainTrousers, teamsterCap } from "../logic/citizen-appearance";
import type { BuildingOccupant, BuildingOccupantRole } from "../logic/building-occupants";
import { citizenOrderBlock, type CitizenOrder, type CitizenOrderEvent, type CitizenOrderStatus } from "../logic/citizens";
import { chooseCitizenService, citizenServiceCapacity, citizenServiceNeed, citizenServiceNeeds, outingNeed, pressingNeed, type CitizenServiceEvent } from "../logic/citizen-needs";
import { findWalkPathFromStarts, footprintIntersectsCircle, GRID_TILE_SIZE, type GridFootprint, type GridTile, personalSpace, residentStep, sidestepReach, tileKey, type WalkBounds, walkSegmentClear, walkSegmentClearOfBounds } from "../logic/grid";
import { breaksFree, escapeSeconds, pursuitSpeed, struggleSeconds, suspectReaction, type SuspectReaction } from "../logic/arrests";
import { patrolBeat } from "../logic/crime";
import { SpatialIndex } from "../logic/spatial-index";
import { buildingIndexRemap } from "../logic/building-identity";
import type { ResidentSave } from "../logic/world-save";
import { schoolAttendanceBlock, schoolCourse, type CitizenSchoolEvent } from "../logic/education";
import { workAttendanceBlock, type CitizenWorkEvent } from "../logic/employment";
import { citizenCraving, type Craving } from "../logic/thoughts";
import { citizenLifeStage, lifeStage } from "../logic/households";
import { currentMonthIndex } from "../logic/edicts";
import { citizenRatings, ratingColor } from "../logic/citizen-ratings";

/** Shifts worked in a row before going home for a rest; twice this without relief at a service. */
const shiftsInARow = 2;

const WALK_TILE_SIZE = 2;
const RESIDENT_CLEARANCE = 0.6;
const TREE_CLEARANCE = 0.7;
/** In a throng (this many others this near) people make do with less room, and less still once they are held up. */
const throng = { others: 4, reach: 2.5, space: 0.8 };
const heldUp = { seconds: 0.1, space: 0.45 };
/** How much ground someone looks over for a way round a crowd before stepping back instead. */
const detourTiles = 4000;
/** How much ground is looked over for routes in one frame; whoever is left waits for the next. */
const routeTilesPerFrame = 2500;
/** The longest stretch walked in one straight line. */
const straightTiles = 40;
/** People take a good way rather than spend ages on the very best one. */
const haste = 1.2;
/** Further services visited on one outing. */
const maxErrands = 3;
/** Ground this large around a doorstep is taken to be open country. */
const pocketTiles = 400;
/** The ground a tree keeps people off: every tile its trunk comes near. */
function treeBounds(tree: THREE.Vector2): WalkBounds {
  const low = (value: number) => Math.floor((value - TREE_CLEARANCE) / GRID_TILE_SIZE) * GRID_TILE_SIZE;
  const high = (value: number) => (Math.floor((value + TREE_CLEARANCE) / GRID_TILE_SIZE) + 1) * GRID_TILE_SIZE - 0.01;
  return { minX: low(tree.x), maxX: high(tree.x), minZ: low(tree.y), maxZ: high(tree.y) };
}
type CitizenVisitEvent = CitizenServiceEvent | CitizenSchoolEvent | CitizenWorkEvent;

/** An emigrant walking down to the Dock to sail away; no longer a citizen. */
interface Leaver {
  model: THREE.Group;
  limbs: THREE.Group[];
  points: { x: number; z: number }[];
  segment: number;
  stride: number;
  speed: number;
  /** An officer and prisoner walking to the cells, rather than an emigrant. */
  escort?: "officer" | "prisoner";
}

/** An officer out on a security order, and how the suspect is taking it. */
interface Dispatch {
  person: Resident;
  retry: number;
  staff: number | null;
  reaction: SuspectReaction | null;
  /** Seconds the suspect has been running, or null when they are not. */
  chase: number | null;
  /** Seconds left of a struggle, or null. */
  struggle: number | null;
  /** Seconds the officer needs to recover after the suspect breaks loose. */
  stunned: number;
  /** Where the suspect is running to, and when to think again. */
  flight: { x: number; z: number; rethink: number } | null;
}

interface Resident {
  model: THREE.Group;
  limbs: THREE.Group[];
  plan: ResidentPlan;
  step: number;
  wait: number;
  stride: number;
  path: GridTile[] | null;
  unreachable: Set<number>;
  /** Services found full on this outing; skipped until the citizen gets home. */
  full: Set<number>;
  hat: THREE.Group;
  /** Teamster's billed cap. */
  cap: THREE.Group;
  /** Legs and feet, and the skirt if this citizen has one, for changes of work clothes. */
  legs: THREE.Mesh[];
  feet: THREE.Mesh[];
  skirt: THREE.Mesh | null;
  clothing: THREE.Mesh[];
  speed: number;
  blockedTime: number;
  avoiding: boolean;
  retreating: boolean;
  inside: number | null;
  insideRole: BuildingOccupantRole | null;
  detained: boolean;
  visit: CitizenVisitEvent | null;
  tag: THREE.Mesh;
  /** Info-mode rating arrow over the head, colored red to green. */
  arrow: THREE.Mesh;
  /** Hammer carried in the right hand, shown only while working on a construction site. */
  hammer: THREE.Group;
  /** Building index of the construction site this laborer is working on right now. */
  working: number | null;
  /** Spot against the site's edge the laborer steps up to before starting to hammer. */
  approach: { x: number; z: number } | null;
  /** Marked tree this laborer is walking to, and then the one they are felling. */
  felling: THREE.Vector2 | null;
  chopping: THREE.Vector2 | null;
  /** Trees felled on this outing. */
  felled: number;
  /** Protest placard carried in the left hand, shown while marching and demonstrating. */
  placard: THREE.Group;
  /** Demonstrating outside the palace right now. */
  protesting: boolean;
  /** Homes (building indices) a policeman still has to walk past before going home. */
  beat: number[];
  /** Open ground to step onto first, when standing too close to something to plan a walk. */
  stepOut: { x: number; z: number } | null;
  /** Times in a row they were blocked by others; after a few they squeeze past. */
  jams: number;
  /** Extra services visited since last at home. */
  errands: number;
  /** Shifts worked back to back since last leaving work. */
  shifts: number;
}

/** Cloth printed with soft-edged blotches that run on unbroken where the pattern repeats. */
function camouflageCloth() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const wave = (x: number, y: number, a: number, b: number, shift: number) => Math.sin(Math.PI * 2 * (a * x + b * y) + shift);
  const shades = [camouflage, ...camouflageBlotches].map((color) => [color >> 16, color >> 8 & 255, color & 255]);
  for (let py = 0; py < size; py++) for (let px = 0; px < size; px++) {
    const x = px / size;
    const y = py / size;
    const field = (shift: number) => wave(x, y, 1, 2, shift) + wave(x, y, 3, -1, shift * 2.3) + wave(x, y, -2, 3, shift * 3.7) + 0.6 * wave(x, y, 4, 3, shift * 5.1);
    const shade = field(4.4) > 1.5 ? 3 : field(1.1) > 0.75 ? 1 : field(2.7) > 0.95 ? 2 : 0;
    data.set([...shades[shade], 255], (py * size + px) * 4);
  }
  const map = new THREE.DataTexture(data, size, size);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.magFilter = THREE.LinearFilter;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
}

type Site = GameSnapshot["placed"][number];

/** Whether a building still stands as it did, as far as walking round it goes. */
const standsAsBefore = (old: Site, now: Site) => old === now || old.id === now.id && old.type === now.type
  && old.x === now.x && old.z === now.z && old.rotation === now.rotation
  && Boolean(old.underConstruction) === Boolean(now.underConstruction) && Boolean(old.demolishing) === Boolean(now.demolishing)
  && old.upgrades?.length === now.upgrades?.length;

/** Whether the town is laid out as it was, whatever else has changed about its buildings. */
const sameLayout = (before: readonly Site[], after: readonly Site[]) => before === after
  || before.length === after.length && before.every((old, index) => standsAsBefore(old, after[index]));

export class Residents {
  private readonly scene: THREE.Scene;
  private randomSeed = 1959;
  private readonly heightAt: (x: number, z: number) => number | null;
  private readonly trees: THREE.Vector2[];
  private readonly buildingModel: (index: number) => THREE.Object3D;
  private readonly people: Resident[] = [];
  private lastPlaced: GameSnapshot["placed"] | null = null;
  private lastPopulation = -1;
  private lastCitizenIds: number[] | null = null;
  private lastPrisoners: GameSnapshot["prisoners"] | null = null;
  private lastEdicts: GameSnapshot["activeEdicts"] | null = null;
  private lastOrders: GameSnapshot["citizenOrders"] | null = null;
  private lastWorkplaces: GameSnapshot["citizenWorkplaces"] | null = null;
  private lastSchools: GameSnapshot["citizenSchools"] | null = null;
  private lastWorkExperienceMode: GameSnapshot["workExperienceMode"] | null = null;
  private lastConstructionSites: GameSnapshot["constructionSites"] | null = null;
  private lastCrewKey = "";
  private lastLifeMonth = -1;
  /** Officers out on security orders; `staff` is the station employee it is, who leaves the street crowd meanwhile. */
  private readonly officers = new Map<number, Dispatch>();
  /** Suspects running or struggling, by citizen ID; they do nothing else meanwhile. */
  private readonly suspects = new Map<number, Dispatch>();
  private lastMarchers: GameSnapshot["marchers"] | null = null;
  /** Told the building ID each time an officer on the beat stops by a home. */
  onPatrol: ((buildingId: number) => void) | null = null;
  private inspectedCitizen: number | null = null;
  private readonly tagGeometry = new THREE.OctahedronGeometry(0.23);
  // A downward-pointing arrow; colors are shared in 21 steps from red to green.
  private readonly arrowGeometry = (() => {
    const cone = new THREE.ConeGeometry(0.34, 0.75, 8);
    cone.rotateX(Math.PI);
    return cone;
  })();
  private readonly arrowMaterials = Array.from({ length: 21 }, (_, step) => new THREE.MeshBasicMaterial({ color: ratingColor(step * 5) }));
  private ratingKey = "";
  private readonly bribeTag = new THREE.MeshBasicMaterial({ color: 0xffd75a });
  private readonly hereticTag = new THREE.MeshBasicMaterial({ color: 0xc98bdb });
  private readonly orderTag = new THREE.MeshBasicMaterial({ color: 0xe59a43 });
  private readonly policeUniform = new THREE.MeshStandardMaterial({ color: 0x315e86 });
  private readonly selection = new THREE.Mesh(
    new THREE.RingGeometry(0.75, 0.95, 24),
    new THREE.MeshBasicMaterial({ color: 0xffe399, side: THREE.DoubleSide, depthWrite: false }),
  );
  private bounds: WalkBounds[] = [];
  private readonly obstacles = new SpatialIndex<WalkBounds>(32);
  /** Buildings as they stand, of which obstacles are only the part nobody can squeeze past. */
  private readonly walls = new SpatialIndex<WalkBounds>(32);
  private readonly peopleIndex = new SpatialIndex<Resident>(8);
  private readonly walkTiles = new Map<number, boolean>();
  private readonly tightTiles = new Map<number, boolean>();
  /** For each tile, which of its eight neighbours can be stepped to: known in the low byte, clear in the next. */
  private readonly steps = new Map<number, number>();
  /** Ground cut off from everything else, found when a search runs dry, so nobody searches it again. */
  private readonly regions = new Map<number, number>();
  private regionCount = 0;
  private routeTiles = 0;
  /** Doorsteps known to give on to open country. */
  private readonly openGround = new Set<number>();
  /** Tiles with a tree on or beside them, for as many trees as there were. */
  private treeTiles: { count: number; tiles: Set<number> } | null = null;
  private readonly roadTiles = new Set<number>();
  private readonly roadIndex = new SpatialIndex<WalkBounds>(16);
  private readonly terrain = new Map<number, boolean>();
  private readonly reportedUnreachable = new Set<number>();
  /** Told the id of a building nobody could reach, or null when the map changed and all should be retried. */
  onUnreachable: ((buildingId: number | null) => void) | null = null;
  private readonly head = new THREE.SphereGeometry(0.22, 12, 10);
  private readonly hair = new THREE.SphereGeometry(0.225, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55);
  private readonly neck = new THREE.CylinderGeometry(0.085, 0.1, 0.16, 10);
  private readonly torso = new THREE.CylinderGeometry(0.27, 0.2, 0.66, 12);
  private readonly arm = new THREE.CylinderGeometry(0.085, 0.065, 0.52, 8);
  private readonly sleeve = new THREE.CylinderGeometry(0.1, 0.085, 0.18, 10);
  private readonly leg = new THREE.CylinderGeometry(0.1, 0.075, 0.58, 8);
  private readonly skirt = new THREE.CylinderGeometry(0.2, 0.31, 0.58, 12);
  private readonly hand = new THREE.SphereGeometry(0.065, 8, 6);
  private readonly hammerHandle = new THREE.BoxGeometry(0.045, 0.42, 0.045);
  private readonly hammerHead = new THREE.BoxGeometry(0.1, 0.1, 0.24);
  private readonly hammerWood = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.9 });
  private readonly hammerIron = new THREE.MeshStandardMaterial({ color: 0x55585c, metalness: 0.6, roughness: 0.45 });
  private readonly placardPole = new THREE.BoxGeometry(0.05, 1.1, 0.05);
  private readonly placardBoard = new THREE.BoxGeometry(0.62, 0.42, 0.03);
  private readonly placardBoards = [0xf1ead8, 0xe8d36a, 0xd9e2e8].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  private readonly placardInk = [0xb2322b, 0x1f1f1f, 0x2c4f8a].map((color) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  private readonly placardStripe = new THREE.BoxGeometry(0.46, 0.07, 0.035);
  /** Laborers last reported to the game as working on a site. */
  private reportedCrew: string | null = null;
  /** Told the citizen IDs of laborers working on construction sites whenever that set changes. */
  /** Called for each hammer blow. */
  onHammer: ((x: number, z: number) => void) | null = null;
  /** Trees marked for felling, and what to do when one comes down. */
  readonly markedTrees = new Set<THREE.Vector2>();
  onFelled: ((tree: THREE.Vector2) => void) | null = null;
  /** Marked trees nobody found a way to, until the map changes. */
  private readonly lostTrees = new Set<THREE.Vector2>();
  onCrewOnSite: ((citizenIds: number[]) => void) | null = null;
  private readonly shoe = new THREE.SphereGeometry(0.1, 8, 6);
  private readonly faceDetail = new THREE.SphereGeometry(0.022, 8, 6);
  private readonly hatBrim = new THREE.CylinderGeometry(0.41, 0.44, 0.045, 16);
  private readonly hatCrown = new THREE.CylinderGeometry(0.15, 0.2, 0.2, 12);
  private readonly hatBand = new THREE.CylinderGeometry(0.19, 0.19, 0.045, 12);
  private readonly skin = citizenSkins.map((color) => new THREE.MeshStandardMaterial({ color }));
  private readonly clothes = new Map([...new Set([...citizenShirts, ...Object.values(citizenWorkShirts), ...outfitColors, plainTrousers])]
    .map((color) => [color, color === camouflage ? camouflageCloth() : new THREE.MeshStandardMaterial({ color })]));
  private readonly soldierUniform = this.clothes.get(camouflage)!;
  private readonly trousers = this.clothes.get(plainTrousers)!;
  private readonly capDome = new THREE.SphereGeometry(0.235, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  private readonly capPeak = new THREE.CylinderGeometry(0.2, 0.2, 0.03, 12, 1, false, -Math.PI / 2, Math.PI);
  private readonly capCloth = new THREE.MeshStandardMaterial({ color: teamsterCap, roughness: 0.85 });
  private readonly capBadge = new THREE.MeshStandardMaterial({ color: 0xeee3c5, roughness: 0.85 });
  private readonly hairMaterial = new THREE.MeshStandardMaterial({ color: 0x30251e });
  private readonly grayHairMaterial = new THREE.MeshStandardMaterial({ color: 0xbdb8ae });
  private readonly eyes = new THREE.MeshStandardMaterial({ color: 0x33231b });
  private readonly straw = new THREE.MeshStandardMaterial({ color: 0xcbb475 });
  private readonly hatBandMaterial = new THREE.MeshStandardMaterial({ color: 0x76513a });

  constructor(
    scene: THREE.Scene,
    heightAt: (x: number, z: number) => number | null,
    trees: THREE.Vector2[],
    buildingModel: (index: number) => THREE.Object3D,
  ) {
    this.scene = scene;
    this.heightAt = heightAt;
    this.trees = trees;
    this.buildingModel = buildingModel;
    this.selection.rotation.x = -Math.PI / 2;
    this.selection.visible = false;
    this.scene.add(this.selection);
  }

  private random() {
    this.randomSeed = (1664525 * this.randomSeed + 1013904223) >>> 0;
    return this.randomSeed / 0x100000000;
  }

  createSave(state: GameSnapshot): ResidentSave {
    const idAt = (index: number | null) => index === null ? null : state.placed[index].id;
    const pathOf = (person: Resident) => person.path?.map((tile) => ({ ...tile })) ?? null;
    return {
      rngSeed: this.randomSeed,
      people: this.people.map((person) => ({
        citizenId: person.model.userData.citizenId, x: person.model.position.x, z: person.model.position.z,
        step: person.step, wait: Math.max(0, person.wait), stride: person.stride, speed: person.speed,
        insideId: idAt(person.inside), insideRole: person.insideRole, serviceId: idAt(person.plan.service),
        // An outdoor site shift is interrupted by saving; only indoor visits carry over.
        visit: person.visit && person.inside !== null ? person.visit.type === "school"
          ? { buildingId: state.placed[person.visit.buildingIndex].id, course: schoolCourse(state.placed[person.visit.buildingIndex].type)! }
          : person.visit.type === "work" ? { buildingId: state.placed[person.visit.buildingIndex].id, profession: state.placed[person.visit.buildingIndex].type }
          : { buildingId: state.placed[person.visit.buildingIndex].id, need: person.visit.need } : null,
        // Beats are not saved: an officer out on one heads home after loading.
        path: person.beat.length || person.felling ? null : pathOf(person), blockedTime: person.blockedTime, avoiding: person.avoiding,
        retreating: person.beat.length ? false : person.retreating,
      })),
      officers: Array.from(this.officers, ([orderId, { person, retry }]) => ({
        orderId, x: person.model.position.x, z: person.model.position.z, stride: person.stride,
        path: pathOf(person), retry: Math.max(0, retry),
      })),
    };
  }

  restoreSave(save: ResidentSave, state: GameSnapshot) {
    for (const person of this.people) this.scene.remove(person.model);
    for (const { person } of this.officers.values()) this.scene.remove(person.model);
    this.people.length = 0;
    this.officers.clear();
    this.suspects.clear();
    for (const leaver of this.leavers) this.scene.remove(leaver.model);
    this.leavers.length = 0;
    this.lastPlaced = null;
    this.invalidateTerrain();
    const plans = planCitizenAssignments(state);
    const assignments = new Map(state.citizenIds.map((id, index) => [id, plans[index]]));
    for (const saved of save.people) {
      const plan = assignments.get(saved.citizenId);
      if (!plan) throw new Error("Saved routine references a missing citizen.");
      const person = this.createPerson(saved.citizenId - 1, plan);
      person.model.userData.citizenId = saved.citizenId;
      person.model.position.set(saved.x, this.ground(saved.x, saved.z), saved.z);
      person.model.visible = true;
      this.people.push(person);
      this.scene.add(person.model);
    }
    this.sync(state);
    const indices = new Map(state.placed.map((building, index) => [building.id, index]));
    const indexOf = (id: number | null) => {
      if (id === null) return null;
      const index = indices.get(id);
      if (index === undefined) throw new Error("Saved resident references a missing building.");
      return index;
    };
    const people = new Map(this.people.map((person) => [person.model.userData.citizenId, person]));
    for (const saved of save.people) {
      const person = people.get(saved.citizenId);
      if (!person) throw new Error("Saved routine references a missing citizen.");
      person.model.position.set(saved.x, this.ground(saved.x, saved.z), saved.z);
      person.step = saved.step;
      person.wait = saved.wait;
      person.stride = saved.stride;
      person.speed = saved.speed;
      person.inside = indexOf(saved.insideId);
      person.insideRole = saved.insideRole;
      person.plan.service = indexOf(saved.serviceId);
      person.visit = saved.visit ? "course" in saved.visit ? {
        type: "school", citizenId: saved.citizenId, buildingIndex: indexOf(saved.visit.buildingId)!,
      } : "profession" in saved.visit ? { type: "work", citizenId: saved.citizenId, buildingIndex: indexOf(saved.visit.buildingId)! }
        : { type: "service", citizenId: saved.citizenId, buildingIndex: indexOf(saved.visit.buildingId)!, need: saved.visit.need } : null;
      person.path = this.routeStillClear(saved, saved.path) ? saved.path!.map((tile) => ({ ...tile })) : null;
      person.blockedTime = saved.blockedTime;
      person.avoiding = saved.avoiding;
      person.retreating = saved.retreating;
      person.model.visible = !person.detained && person.plan.home !== null && person.inside === null;
    }
    for (const saved of save.officers) {
      const order = state.citizenOrders.find((entry) => entry.id === saved.orderId);
      const target = order && people.get(order.citizenId);
      if (!order || !target) throw new Error("Saved officer references a missing order or citizen.");
      const staff = this.officerFor(state, order);
      const person = this.createPerson(staff === null ? order.id : staff - 1, target.plan, order.action === "eliminate" ? this.soldierUniform : this.policeUniform);
      person.model.userData.citizenOrderId = order.id;
      person.model.position.set(saved.x, this.ground(saved.x, saved.z), saved.z);
      person.model.visible = true;
      person.hat.visible = true;
      person.speed = 4;
      person.stride = saved.stride;
      person.path = this.routeStillClear(saved, saved.path) ? saved.path!.map((tile) => ({ ...tile })) : null;
      this.officers.set(order.id, { person, retry: saved.retry, staff, reaction: null, chase: null, struggle: null, stunned: 0, flight: null });
      this.scene.add(person.model);
    }
    this.randomSeed = save.rngSeed;
    this.rebuildPeopleIndex();
    this.syncSelection();
  }

  /** How many legs of a route can still be walked as they stand. */
  private clearLegs(from: GridTile, path: readonly GridTile[]): number {
    let at = from;
    for (const [leg, tile] of path.entries()) {
      const next = this.center(tile);
      if (!this.clear(at, next)) return leg;
      at = next;
    }
    return path.length;
  }

  /** Whether a saved route can be walked as it stands; otherwise a new one is found. */
  private routeStillClear(from: GridTile, path: readonly GridTile[] | null): boolean {
    return path !== null && this.clearLegs(from, path) === path.length;
  }

  sync(state: GameSnapshot) {
    this.inspectedCitizen = state.inspectedCitizen;
    this.syncSelection();
    if (this.lastPlaced === state.placed && this.lastPopulation === state.population
      && this.lastCitizenIds === state.citizenIds && this.lastPrisoners === state.prisoners && this.lastEdicts === state.activeEdicts && this.lastOrders === state.citizenOrders
      && this.lastMarchers === state.marchers
      && this.lastWorkplaces === state.citizenWorkplaces && this.lastSchools === state.citizenSchools
      && this.lastWorkExperienceMode === state.workExperienceMode
      && (this.lastConstructionSites === state.constructionSites || this.crewKey(state) === this.lastCrewKey)
      && ((state.lifeMode !== "families" && state.housingMode !== "market") || this.lastLifeMonth === currentMonthIndex(state))) return;
    const changedBuildings = !this.lastPlaced || !sameLayout(this.lastPlaced, state.placed);
    const lostWay = new Set<Resident>();
    if (changedBuildings) {
      if (this.lastPlaced) {
        const remap = buildingIndexRemap(this.lastPlaced, state.placed);
        for (const person of this.people) {
          const inside = remap(person.inside);
          if (person.inside !== null && inside === null) {
            person.insideRole = null;
            person.wait = 0;
          }
          person.inside = inside;
          const service = remap(person.plan.service);
          if (service !== person.plan.service && service === null) lostWay.add(person);
          const { home, work, school = null, site = null, march = null } = person.plan;
          person.plan = { ...person.plan, home: remap(home), work: remap(work), school: remap(school), site: remap(site), march: remap(march), service };
          if (person.visit) {
            const buildingIndex = remap(person.visit.buildingIndex);
            person.visit = buildingIndex === null ? null : { ...person.visit, buildingIndex };
          }
        }
      }
      this.reportedUnreachable.clear();
      this.townRoutes.clear();
      this.onUnreachable?.(null);
      const before = new Map(this.lastPlaced?.map((building, index) => [building.id, { building, bounds: this.bounds[index] }]));
      const unchanged = new Map<number, WalkBounds>();
      for (const building of state.placed) {
        const old = before.get(building.id);
        if (!old || !standsAsBefore(old.building, building)) continue;
        unchanged.set(building.id, old.bounds);
        before.delete(building.id);
      }
      // Only the ground around what was built, cleared or altered needs looking over again.
      this.forgetWays(this.lastPlaced ? [...Array.from(before.values(), (old) => old.bounds),
        ...state.placed.filter((building) => !unchanged.has(building.id)).map((building) => {
          const lot = buildingFootprint(building);
          return { minX: lot.minX * GRID_TILE_SIZE, maxX: (lot.minX + lot.sizeX) * GRID_TILE_SIZE, minZ: lot.minZ * GRID_TILE_SIZE, maxZ: (lot.minZ + lot.sizeZ) * GRID_TILE_SIZE };
        })] : undefined);
      this.obstacles.clear();
      this.walls.clear();
      this.bounds = state.placed.map((building, index) => {
        const known = unchanged.get(building.id);
        if (known) return known;
        const model = this.buildingModel(index);
        model.updateWorldMatrix(true, true);
        const box = new THREE.Box3().setFromObject(model);
        if (box.isEmpty()) throw new Error(`Building ${index} has no bounds for resident navigation.`);
        return { minX: box.min.x, maxX: box.max.x, minZ: box.min.z, maxZ: box.max.z };
      });
      this.roadTiles.clear();
      this.roadIndex.clear();
      const occupiedLots = new Set(state.constructionSites?.filter((site) => site.shacks?.length).map((site) => site.buildingId));
      this.bounds.forEach((bounds, index) => {
        const site = state.placed[index];
        if (site.type === "road") {
          this.roadTiles.add(tileKey({ x: Math.floor(site.x / GRID_TILE_SIZE), z: Math.floor(site.z / GRID_TILE_SIZE) }));
          this.roadIndex.set(bounds, bounds);
        }
        // Gardens are open to all; only solid buildings turn walkers aside.
        else if (isPlant(site.type)) return;
        // People still come and go among the shacks on a lot that has not been cleared.
        else if (!occupiedLots.has(site.id)) {
          this.walls.set(bounds, bounds);
          const core = this.core(site, bounds);
          this.obstacles.set(core, core);
        }
      });
    }
    this.lastPlaced = state.placed;
    this.lastPopulation = state.population;
    this.lastCitizenIds = state.citizenIds;
    this.lastPrisoners = state.prisoners;
    this.lastEdicts = state.activeEdicts;
    this.lastOrders = state.citizenOrders;
    this.lastWorkplaces = state.citizenWorkplaces;
    this.lastMarchers = state.marchers;
    this.lastSchools = state.citizenSchools;
    this.lastWorkExperienceMode = state.workExperienceMode;
    this.lastConstructionSites = state.constructionSites;
    this.lastCrewKey = this.crewKey(state);
    this.lastLifeMonth = currentMonthIndex(state);
    for (const [id, officer] of this.officers) {
      if (!state.citizenOrders.some((order) => order.id === id)) {
        for (const [citizenId, dispatch] of this.suspects) if (dispatch === officer) this.suspects.delete(citizenId);
        if (!this.escortToCells(state, officer)) this.scene.remove(officer.person.model);
        this.officers.delete(id);
      } else if (changedBuildings) {
        officer.person.path = null;
        officer.retry = 0;
      }
    }
    const plans = planCitizenAssignments(state);
    const living = new Set(state.citizenIds);
    const emigrants = new Set(state.lastMigration?.emigrants ?? []);
    for (let index = this.people.length - 1; index >= 0; index--) {
      const person = this.people[index];
      if (!living.has(person.model.userData.citizenId)) {
        if (!(emigrants.has(person.model.userData.citizenId) && this.sendToDock(state, person))) this.scene.remove(person.model);
        this.people.splice(index, 1);
      }
    }
    this.rebuildPeopleIndex();
    const existing = new Map(this.people.map((person) => [person.model.userData.citizenId, person]));
    plans.forEach((plan, index) => {
      const citizenId = state.citizenIds[index];
      let person = existing.get(citizenId);
      const newcomer = !person;
      if (!person) {
        person = this.createPerson(citizenId - 1, plan);
        this.scene.add(person.model);
      }
      this.people[index] = person;
      person.model.userData.citizenId = citizenId;
      const prisoner = state.prisoners.find((entry) => entry.citizenId === citizenId);
      // Something built or cleared elsewhere on the island turns nobody back who can still get through.
      const interrupted = changedBuildings && (newcomer || lostWay.has(person) || person.beat.length > 0 || person.felling !== null || person.stepOut !== null);
      if (changedBuildings && !interrupted && person.path) {
        const legs = this.clearLegs(person.model.position, person.path);
        if (legs < person.path.length) {
          // Walk on as far as the way is clear, and look for a new one from there.
          person.path = legs ? person.path.slice(0, legs) : null;
          person.retreating = legs > 0;
        }
      }
      const routeChanged = interrupted || person.detained !== Boolean(prisoner)
        || person.plan.home !== plan.home || person.plan.work !== plan.work || person.plan.school !== plan.school
        || (person.plan.site ?? null) !== (plan.site ?? null) || (person.plan.march ?? null) !== (plan.march ?? null);
      // Called out to march: walk off the job rather than finishing the shift.
      if ((plan.march ?? null) !== null && (person.plan.march ?? null) === null && person.insideRole === "staff") { person.wait = 0; person.visit = null; }
      if (state.employmentMode === "individual" && person.insideRole === "staff" && person.inside !== plan.work) { person.wait = 0; person.visit = null; }
      if (person.insideRole === "student" && person.inside !== plan.school) { person.wait = 0; person.visit = null; }
      person.detained = Boolean(prisoner);
      if (prisoner) person.visit = null;
      if (plan.home === null || prisoner) {
        person.inside = null;
        person.insideRole = null;
      }
      if (prisoner) {
        const building = state.placed[prisoner.buildingIndex];
        person.model.position.set(building.x, this.ground(building.x, building.z), building.z);
      } else if (!person.model.visible && person.inside === null && plan.home !== null) {
        const dockId = newcomer ? state.citizenProfiles[citizenId]?.arrivalDockId : undefined;
        const dockIndex = dockId === undefined ? -1 : state.placed.findIndex((building) => building.id === dockId);
        const point = this.spawnPoint(state, dockIndex < 0 ? plan.home : dockIndex);
        person.model.position.set(point.x, this.ground(point.x, point.z), point.z);
      }
      person.model.visible = !prisoner && plan.home !== null && person.inside === null;
      const effects = state.activeEdicts.filter((entry) => entry.citizenId === citizenId);
      const heretic = effects.some((entry) => entry.id === "heretic");
      const ordered = state.citizenOrders.some((order) => order.citizenId === citizenId);
      person.tag.visible = ordered || heretic || effects.some((entry) => entry.id === "bribe");
      person.tag.material = ordered ? this.orderTag : heretic ? this.hereticTag : this.bribeTag;
      person.plan = { ...plan, service: person.plan.service };
      this.dress(person, citizenId, plan.work === null ? undefined : state.placed[plan.work].type);
      // Life stage: children are smaller and retirees gray-haired, without rebuilding the body.
      const stage = state.lifeMode === "families" ? lifeStage(state.citizenProfiles[citizenId], currentMonthIndex(state)) : "adult";
      person.model.scale.setScalar(stage === "child" ? 0.85 : 1.3);
      const hair = person.model.userData.hair as THREE.Mesh | undefined;
      if (hair) hair.material = stage === "elder" ? this.grayHairMaterial : this.hairMaterial;
      if (routeChanged) {
        person.stepOut = null;
        person.felling = null;
        person.beat = [];
        person.path = null;
        person.avoiding = false;
        person.retreating = false;
        person.blockedTime = 0;
      }
      if (changedBuildings) person.unreachable.clear();
      this.indexPerson(person);
    });
    this.syncSelection();
  }

  /** Walkable tiles just outside a building's footprint. */
  private edge(index: number): GridTile[] {
    const bounds = this.bounds[index];
    if (!bounds) return [];
    return this.doorsteps(bounds, this.core(this.lastPlaced![index], bounds)).filter((tile) => this.walkable(tile));
  }

  private readonly leavers: Leaver[] = [];

  /** Emigrants still walking to the Dock. */
  get leaving() {
    return this.leavers.filter((leaver) => !leaver.escort).length;
  }

  /**
   * An emigrant walks from where they are (or their home) to the nearest finished Dock and
   * disappears aboard. Returns false when there is no Dock or no way there.
   */
  private sendToDock(state: GameSnapshot, person: Resident): boolean {
    const docks = state.placed.flatMap((building, index) => building.type === "dock" && !building.underConstruction ? [index] : []);
    if (!docks.length) return false;
    if (!person.model.visible) {
      const from = person.inside ?? person.plan.home;
      if (from === null || !state.placed[from]) return false;
      const point = this.findSpawnPoint(state, from, 24);
      if (!point) return false;
      person.model.position.set(point.x, this.ground(point.x, point.z), point.z);
    }
    const position = person.model.position;
    const dock = docks.sort((a, b) => Math.hypot(state.placed[a].x - position.x, state.placed[a].z - position.z)
      - Math.hypot(state.placed[b].x - position.x, state.placed[b].z - position.z))[0];
    const start = this.tileAt(position.x, position.z);
    const goals = this.edge(dock);
    const path = goals.length ? findWalkPathFromStarts([start], goals, (tile) => this.walkable(tile) || (tile.x === start.x && tile.z === start.z),
      (a, b) => this.canStep(a, b), (a, b) => this.walkCost(a, b)) : null;
    if (!path?.length) return false;
    const dockAt = state.placed[dock];
    const points = [{ x: position.x, z: position.z }, ...path.map((tile) => this.center(tile)), { x: dockAt.x, z: dockAt.z }];
    person.model.visible = true;
    person.tag.visible = false;
    person.arrow.visible = false;
    this.leavers.push({ model: person.model, limbs: person.limbs, points, segment: 0, stride: person.stride, speed: person.speed });
    return true;
  }

  /** Walkable world points from a spot to a building's edge, or null. */
  private walkTo(from: { x: number; z: number }, building: number) {
    const start = this.tileAt(from.x, from.z);
    const goals = this.edge(building);
    const path = goals.length ? findWalkPathFromStarts([start], goals, (tile) => this.walkable(tile) || (tile.x === start.x && tile.z === start.z),
      (a, b) => this.canStep(a, b), (a, b) => this.walkCost(a, b)) : null;
    return path?.length ? path.map((tile) => this.center(tile)) : null;
  }

  /** After an arrest the officer marches the prisoner to the cells, a step behind them. */
  private escortToCells(state: GameSnapshot, officer: Dispatch): boolean {
    const citizenId = officer.person.model.userData.targetId as number | undefined;
    const prisoner = state.prisoners.find((entry) => entry.citizenId === citizenId);
    const target = this.people.find((person) => person.model.userData.citizenId === citizenId);
    if (state.housingMode !== "market" || !prisoner || !target || target.detained) return false;
    const from = target.model.position;
    const path = this.walkTo(from, prisoner.buildingIndex);
    if (!path) return false;
    const speed = 3;
    const captive = this.createPerson(citizenId! - 1, target.plan);
    captive.model.position.copy(from);
    captive.model.scale.copy(target.model.scale);
    captive.model.visible = true;
    this.scene.add(captive.model);
    const model = officer.person.model;
    delete model.userData.citizenOrderId;
    this.leavers.push({ model: captive.model, limbs: captive.limbs, points: [{ x: from.x, z: from.z }, ...path], segment: 0, stride: 0, speed, escort: "prisoner" });
    this.leavers.push({ model, limbs: officer.person.limbs, points: [{ x: model.position.x, z: model.position.z }, { x: from.x, z: from.z }, ...path], segment: 0, stride: 1, speed, escort: "officer" });
    if (officer.staff !== null) {
      const staff = this.people.find((person) => person.model.userData.citizenId === officer.staff);
      const points = [{ x: from.x, z: from.z }, ...path];
      const length = points.reduce((sum, point, i) => i ? sum + Math.hypot(point.x - points[i - 1].x, point.z - points[i - 1].z) : 0, 0);
      if (staff && staff.inside !== null) this.holdInside(officer.staff, staff.inside, length / speed);
    }
    return true;
  }

  private updateLeavers(delta: number) {
    for (let index = this.leavers.length - 1; index >= 0; index--) {
      const leaver = this.leavers[index];
      const position = leaver.model.position;
      let travel = leaver.speed * delta * (this.isRoad(position.x, position.z) ? roadMovementMultiplier : 1);
      while (travel > 0 && leaver.segment < leaver.points.length - 1) {
        const target = leaver.points[leaver.segment + 1];
        const dx = target.x - position.x;
        const dz = target.z - position.z;
        const length = Math.hypot(dx, dz);
        if (length > 0.001) leaver.model.rotation.y = Math.atan2(dx, dz);
        if (travel >= length) {
          position.set(target.x, this.ground(target.x, target.z), target.z);
          travel -= length;
          leaver.segment++;
        } else {
          position.set(position.x + dx * travel / length, 0, position.z + dz * travel / length);
          position.y = this.ground(position.x, position.z);
          leaver.stride += travel * 3;
          travel = 0;
        }
      }
      leaver.limbs.forEach((limb, i) => { limb.rotation.x = Math.sin(leaver.stride) * (i % 2 ? -0.5 : 0.5) * (i >= 2 ? -1 : 1); });
      // Hands behind the back.
      if (leaver.escort === "prisoner") for (const arm of [2, 3]) leaver.limbs[arm].rotation.x = 0.6;
      if (leaver.segment >= leaver.points.length - 1) {
        this.scene.remove(leaver.model);
        this.leavers.splice(index, 1);
      }
    }
  }

  /**
   * Walkable route between the edges of two buildings, using the residents' road-aware
   * navigation. Returns world points, or null when no route exists.
   */
  routeBetween(from: number, to: number): { x: number; z: number }[] | null {
    const starts = this.edge(from);
    const goals = this.edge(to);
    if (!starts.length || !goals.length) return null;
    const path = this.findWay(starts, goals);
    return path?.length ? path.map((tile) => this.center(tile)) : null;
  }

  /** Crew membership only changes with queue order, not with each progress update. */
  private crewKey(state: GameSnapshot) {
    return state.constructionSites.map((site) => `${site.buildingId}${site.priority ? "!" : ""}${site.wait ? "?" : ""}`).join(",");
  }

  /** Colors each citizen's arrow for the info-mode rating, recomputing at most once a month or on changes. */
  syncRatings(state: GameSnapshot) {
    const rating = state.citizenRating;
    const key = rating === null ? "" : `${rating}|${currentMonthIndex(state)}|${state.citizenIds.length}|${state.placed.length}|${state.activeEdicts.length}|${state.evictions.length}|${this.people.length}`;
    if (key === this.ratingKey) return;
    this.ratingKey = key;
    const values = rating === null ? null : citizenRatings(state, rating);
    for (const person of this.people) {
      const value = values?.get(person.model.userData.citizenId);
      person.arrow.visible = value !== undefined && value !== null;
      if (person.arrow.visible) person.arrow.material = this.arrowMaterials[Math.round(Math.max(0, Math.min(100, value!)) / 5)];
    }
  }

  /**
   * Keeps a citizen inside a building (out of the street crowd) for `seconds`: a teamster
   * out with a handcart is drawn by the cart instead and walks out of the office afterwards.
   */
  holdInside(citizenId: number, buildingIndex: number, seconds: number) {
    const person = this.people.find((entry) => entry.model.userData.citizenId === citizenId);
    // Nobody running from or struggling with an officer can be called away.
    if (!person || person.detained || this.suspects.has(citizenId)) return;
    if (person.inside === null) {
      this.peopleIndex.delete(person);
      person.model.visible = false;
    }
    person.inside = buildingIndex;
    person.insideRole = "staff";
    person.path = null;
    person.visit = null;
    person.wait = Math.max(person.wait, seconds);
  }

  /** Everyone's figure, for drawing them together. */
  *figures(): Iterable<THREE.Object3D> {
    for (const person of this.people) yield person.model;
  }

  /** What the people out and about near a spot are craving. */
  cravingsAround(state: GameSnapshot, x: number, z: number, reach: number): Map<THREE.Object3D, Craving> {
    const found = new Map<THREE.Object3D, Craving>();
    for (const person of this.people) {
      const { position, visible } = person.model;
      if (!visible || person.arrow.visible || person.tag.visible || Math.hypot(position.x - x, position.z - z) > reach) continue;
      const craving = citizenCraving(state, person.model.userData.citizenId)
        // Otherwise content, on the way home.
        ?? (person.working === null && !person.chopping && (person.step === 0 || person.step === 2) ? "rest" : null);
      if (craving) found.set(person.model, craving);
    }
    return found;
  }

  /** The figure of someone out in the open, and the building anyone else is in. */
  whereabouts(citizenId: number): THREE.Object3D | null {
    const person = this.people.find((entry) => entry.model.userData.citizenId === citizenId);
    if (!person || (person.plan.home === null && !person.detained)) return null;
    for (const officer of this.officers.values()) if (officer.staff === citizenId) return officer.person.model;
    return person.model.visible ? person.model : person.inside === null ? null : this.buildingModel(person.inside);
  }

  positionOf(citizenId: number): THREE.Vector3 | null {
    const person = this.people.find((entry) => entry.model.userData.citizenId === citizenId);
    if (!person || (person.plan.home === null && !person.detained)) return null;
    for (const officer of this.officers.values()) if (officer.staff === citizenId) return officer.person.model.position.clone();
    return person.inside === null ? person.model.position.clone()
      : this.buildingModel(person.inside).getWorldPosition(new THREE.Vector3());
  }

  private syncSelection() {
    const person = this.people.find((entry) => entry.model.userData.citizenId === this.inspectedCitizen);
    this.selection.visible = Boolean(person?.model.visible);
    if (person) {
      this.selection.position.copy(person.model.position);
      this.selection.position.y += 0.08;
    }
  }

  blocksFootprint(footprint: GridFootprint) {
    return [...this.people, ...Array.from(this.officers.values(), (officer) => officer.person)].some((person) => person.model.visible
      && footprintIntersectsCircle(footprint, person.model.position.x, person.model.position.z, 0.86));
  }

  pick(raycaster: THREE.Raycaster): { citizenId: number; distance: number } | null {
    const models = this.people.filter((person) => person.model.visible).map((person) => person.model);
    models.forEach((model) => model.updateWorldMatrix(true, true));
    const hit = raycaster.intersectObjects(models, true).find((intersection) => {
      let object: THREE.Object3D | null = intersection.object;
      while (object) {
        if (!object.visible) return false;
        object = object.parent;
      }
      return true;
    });
    if (!hit) return null;
    let object: THREE.Object3D | null = hit.object;
    while (object && object.userData.citizenId === undefined) object = object.parent;
    if (!object) throw new Error("Picked resident has no citizen identity.");
    return { citizenId: object.userData.citizenId, distance: hit.distance };
  }

  /** How many residents are currently inside each building, keyed by building index. */
  insideCounts() {
    const counts = new Map<number, number>();
    for (const person of this.people) {
      if (person.inside !== null) counts.set(person.inside, (counts.get(person.inside) ?? 0) + 1);
    }
    return counts;
  }

  /** Visitors currently inside a building (staff and residents do not take seats). */
  guestsInside(buildingIndex: number): number {
    return this.people.reduce((count, person) => count + (person.inside === buildingIndex && person.insideRole === "guest" ? 1 : 0), 0);
  }

  occupantsOf(buildingIndex: number): BuildingOccupant[] {
    return this.people.flatMap((person) => {
      if (person.inside !== buildingIndex) return [];
      if (person.insideRole === null) throw new Error("An indoor citizen has no visit role.");
      return [{ citizenId: person.model.userData.citizenId, role: person.insideRole }];
    });
  }

  update(delta: number, state: GameSnapshot): (CitizenOrderEvent | CitizenVisitEvent)[] {
    if (delta <= 0 || state.paused || state.gameOver) {
      this.syncSelection();
      return [];
    }
    const events: (CitizenOrderEvent | CitizenVisitEvent)[] = [];
    this.routeTiles = routeTilesPerFrame;
    this.updateLeavers(delta);
    this.refreshPeopleIndex();
    this.people.forEach((person) => {
      if (person.detained) return;
      const { home, work } = person.plan;
      const school = person.plan.school ?? null;
      if (home === null) return;
      const dispatch = this.suspects.get(person.model.userData.citizenId);
      if (dispatch) { this.updateSuspect(person, dispatch, delta); return; }
      if (person.working !== null && !this.siteActive(state, person.working)) person.wait = 0;
      if (person.wait > 0) {
        person.wait = Math.max(0, person.wait - delta);
        if (person.approach) this.stepUpToSite(person, delta);
        else if (person.working !== null || person.chopping) this.swingHammer(person, delta);
        else if (person.protesting) this.chant(person, delta);
        else for (const limb of person.limbs) if (limb.rotation.x !== 0) limb.rotation.x = 0;
        return;
      }
      if (person.working !== null) this.stopWorking(person);
      if (person.chopping) this.fell(person);
      if (person.stepOut) { this.stepIntoOpen(person, delta); return; }
      if (person.protesting) person.protesting = false;
      // The placard goes everywhere with a marcher until the unrest is over.
      person.placard.visible = (person.plan.march ?? null) !== null;
      if (person.visit) {
        const errand = person.visit.type === "service";
        const worked = person.visit.type === "work";
        events.push(person.visit);
        person.visit = null;
        // The next shift is planned once this one has counted, so it cannot count twice.
        if (worked && this.atPost(person, state)) return;
        if (errand && person.step === 0 && person.errands < maxErrands) {
          // Already out: see to anything else that is pressing, once this visit has counted.
          person.errands++;
          person.step = 3;
          person.wait = 0.1;
          return;
        }
      }
      const offShift = work !== null && person.inside === work && person.insideRole === "staff" && state.placed[work].type === "police-station";
      // Everyone else stays at their post until a need presses, then sees to it straight from
      // work. Where people come for a service, someone stays behind the counter if they can.
      if (this.atPost(person, state)) {
        const id = person.model.userData.citizenId;
        const serves = citizenServiceNeeds(state.placed[work!]).length > 0;
        person.shifts++;
        const relieved = !serves || person.shifts >= shiftsInARow * 2
          || (person.shifts >= 2 && this.people.some((other) => other !== person && other.inside === work && other.insideRole === "staff"));
        const pressing = relieved && chooseCitizenService(state, id, person.model.position, new Set([...person.unreachable, ...person.full]), pressingNeed) !== null;
        if (pressing) {
          person.step = 3;
          person.errands = 1;
        } else if (!relieved || person.shifts < shiftsInARow) {
          person.wait = this.shiftLength();
          if (workAttendanceBlock(state, id, work!) === null) person.visit = { type: "work", citizenId: id, buildingIndex: work! };
          return;
        }
      }
      if (person.inside !== null && !this.exitBuilding(person, state)) {
        person.wait = 0.3;
        return;
      }
      // After a spell at the station, policemen walk a beat past nearby homes before going home.
      if (offShift && (person.plan.march ?? null) === null) {
        person.step = 2;
        person.path = null;
        person.beat = patrolBeat(state, work, person.model.userData.citizenId, currentMonthIndex(state)).filter((index) => !person.unreachable.has(index));
      }
      if (person.path === null && this.routeTiles <= 0) return;
      if (person.path === null && person.step === 3) {
        person.plan.service = chooseCitizenService(state, person.model.userData.citizenId, person.model.position,
          new Set([...person.unreachable, ...person.full]), person.errands ? outingNeed : undefined);
        if (person.errands && person.plan.service === null) person.step = 0;
      }
      const { service } = person.plan;
      const site = person.plan.site ?? null;
      const march = person.plan.march ?? null;
      const route = [home, march ?? school ?? site ?? work ?? home, home, service ?? home];
      const stop = person.beat.length ? person.beat[0] : null;
      if (stop !== null) route[person.step] = stop;
      if (person.path === null) {
        const looking = person.step === 1 && site === null && school === null && march === null;
        person.felling = looking && this.fells(state, person, work) ? this.nearestMarked(person) : null;
        const tree = person.felling;
        const buildingIndex = route[person.step];
        const roaming = !tree && ((person.step === 1 && work === null && school === null && site === null && march === null) || (person.step === 3 && service === null));
        if (!tree && !roaming && person.unreachable.has(buildingIndex)) {
          if (stop !== null) { person.beat.shift(); return; }
          person.step = (person.step + 1) % route.length;
          person.wait = 1;
          return;
        }
        const building = state.placed[buildingIndex];
        const definition = buildings.find((item) => item.id === building.type)!;
        const bounds = tree ? treeBounds(tree) : this.bounds[buildingIndex];
        const goals = tree ? this.doorsteps(bounds) : this.doorsteps(bounds, this.core(building, bounds));
        const current = this.tileAt(person.model.position.x, person.model.position.z);
        const occupied = new Set((person.avoiding ? this.people : []).filter((other) => other !== person && other.model.visible)
          .map((other) => {
            const tile = this.tileAt(other.model.position.x, other.model.position.z);
            return tileKey(tile);
          }));
        const occupiedClear = (tile: GridTile) => {
          if (!occupied.has(tileKey(tile))) return true;
          const minX = (tile.x - 0.5) * WALK_TILE_SIZE;
          const minZ = (tile.z - 0.5) * WALK_TILE_SIZE;
          const { x, z } = person.model.position;
          return x >= minX - RESIDENT_CLEARANCE && x <= minX + WALK_TILE_SIZE + RESIDENT_CLEARANCE
            && z >= minZ - RESIDENT_CLEARANCE && z <= minZ + WALK_TILE_SIZE + RESIDENT_CLEARANCE;
        };
        const walkable = (tile: GridTile) => this.walkable(tile)
          && (!person.avoiding || occupiedClear(tile));
        const clear = (from: GridTile, to: GridTile) => this.clear(from, to)
          && (!person.avoiding || this.crosses(from, to, RESIDENT_CLEARANCE, occupiedClear));
        const canStep = (from: GridTile, to: GridTile) => this.canStep(from, to)
          && this.crosses(this.center(from), this.center(to), RESIDENT_CLEARANCE, occupiedClear);
        const starts: GridTile[] = [];
        for (let x = -2; x <= 2; x++) {
          for (let z = -2; z <= 2; z++) {
            const tile = { x: current.x + x, z: current.z + z };
            if (walkable(tile) && clear(person.model.position, this.center(tile))) starts.push(tile);
          }
        }
        starts.sort((a, b) => {
          const pa = this.center(a);
          const pb = this.center(b);
          return Math.hypot(pa.x - person.model.position.x, pa.z - person.model.position.z)
            - Math.hypot(pb.x - person.model.position.x, pb.z - person.model.position.z);
        });
        if (!starts.length && !person.avoiding) {
          // Hemmed in where they stand (hard up against a site they were building, or with a
          // new building set down beside them): that says nothing about where they are going.
          const open = this.nearestOpen(person.model.position);
          if (open) { person.stepOut = open; return; }
        }
        const reachable = goals.filter((tile) => walkable(tile));
        const elsewhere = reachable.filter((tile) => tile.x !== current.x || tile.z !== current.z);
        // Whoever has just stepped out takes a few steps before going in again.
        const available = roaming || elsewhere.length && !person.jams && !person.avoiding ? elsewhere : reachable;
        if (available.length) {
          const nearest = Math.min(...available.map((tile) => Math.hypot(tile.x - current.x, tile.z - current.z)));
          const nearby = available.filter((tile) => Math.hypot(tile.x - current.x, tile.z - current.z) <= nearest + 1.5);
          const chosen = nearby[Math.floor(this.random() * nearby.length)];
          person.path = clear(person.model.position, this.center(chosen)) && this.roomy(person.model.position, this.center(chosen))
            && !this.roadCouldHelp(person.model.position, this.center(chosen))
            ? [chosen]
            : !person.avoiding ? this.findWay(starts, available)
            : findWalkPathFromStarts(starts, available, walkable, canStep, (a, b) => this.walkCost(a, b), { limit: detourTiles, haste, onCovered: this.spend });
        }
        if (person.path === null) {
          if (person.avoiding) {
            const neighbors = starts.filter((tile) => !occupied.has(tileKey(tile)));
            const closest = this.people.filter((other) => other !== person && other.model.visible)
              .sort((a, b) => a.model.position.distanceToSquared(person.model.position) - b.model.position.distanceToSquared(person.model.position))[0];
            if (closest) neighbors.sort((a, b) => {
              const pa = this.center(a);
              const pb = this.center(b);
              return Math.hypot(pb.x - closest.model.position.x, pb.z - closest.model.position.z)
                - Math.hypot(pa.x - closest.model.position.x, pa.z - closest.model.position.z);
            });
            if (neighbors.length) {
              person.path = [neighbors[0]];
              person.retreating = true;
            } else {
              person.wait = 0.4 + this.random() * 0.4;
              return;
            }
          } else if (tree) {
            this.lostTrees.add(tree);
            person.felling = null;
            person.wait = 0.5;
            return;
          } else {
            if (!roaming && this.reachableFromTown(state, buildingIndex)) {
              // Others can get there, so it is this person who is cut off: bring them back to town.
              if (this.reachableFromTown(state, home)) {
                const point = this.spawnPoint(state, home);
                person.model.position.set(point.x, this.ground(point.x, point.z), point.z);
                person.wait = 1;
                return;
              }
            } else if (!roaming && !this.reportedUnreachable.has(buildingIndex)) {
              console.warn(`Residents cannot reach ${definition.name} at (${building.x}, ${building.z}).`);
              this.reportedUnreachable.add(buildingIndex);
              if (building.id !== undefined) this.onUnreachable?.(building.id);
            }
            if (!roaming) person.unreachable.add(buildingIndex);
            if (stop !== null) { person.beat.shift(); return; }
            person.step = (person.step + 1) % route.length;
            person.wait = 1;
            return;
          }
        }
        person.path = this.shortenPath(person.model.position, person.path, clear);
      }
      const target = this.center(person.path[0]);
      const dx = target.x - person.model.position.x;
      const dz = target.z - person.model.position.z;
      const distance = Math.hypot(dx, dz);
      const desiredTravel = this.travelDistance(person, target, delta);
      let travel = 0;
      if (distance > 0.001) {
        // In a gap between buildings there is no going round anybody: people turn sideways and slip past.
        const squeezing = this.tight(this.tileAt(person.model.position.x, person.model.position.z)) || this.tight(person.path[0]);
        const others = person.jams < 3 && !squeezing ? this.inTheWay(person, desiredTravel) : [];
        travel = this.movePerson(person, target, delta, others, this.spaceFor(person, others));
        this.indexPerson(person);
        if (travel < desiredTravel * 0.1) {
          person.blockedTime += delta;
          if (person.blockedTime >= 0.7) {
            person.path = null;
            person.jams++;
            person.avoiding = person.jams < 3;
            person.retreating = false;
            person.blockedTime = 0;
          }
        } else {
          // Eases off gradually, so nobody stands on ceremony again halfway past.
          person.blockedTime = Math.max(0, person.blockedTime - delta / 3);
        }
      }
      if (person.path && Math.hypot(target.x - person.model.position.x, target.z - person.model.position.z) <= 0.001) {
        person.path.shift();
        if (person.path.length === 0) {
          person.path = null;
          if (person.retreating) {
            person.retreating = false;
          } else {
            const arrivedAt = route[person.step];
            person.jams = 0;
            if (stop !== null) {
              // Stands watch outside for a moment, then walks on to the next stop.
              person.beat.shift();
              person.avoiding = false;
              person.wait = 2 + this.random() * 2;
              person.model.rotation.y = this.siteFacing(this.bounds[stop], person.model.position);
              this.onPatrol?.(state.placed[stop].id);
              return;
            }
            if (person.felling) {
              const tree = person.felling;
              person.felling = null;
              person.avoiding = false;
              if (!this.markedTrees.has(tree)) return;
              person.chopping = tree;
              person.hammer.visible = true;
              person.wait = 5 + this.random() * 2;
              const away = Math.hypot(person.model.position.x - tree.x, person.model.position.z - tree.y) || 1;
              person.approach = { x: tree.x + (person.model.position.x - tree.x) / away * 1.2, z: tree.y + (person.model.position.z - tree.y) / away * 1.2 };
              return;
            }
            const roaming = (person.step === 1 && work === null && school === null && site === null && march === null) || (person.step === 3 && service === null);
            const housing = buildings.find((item) => item.id === state.placed[arrivedAt].type)!.housing > 0;
            const canEnter = !roaming && (arrivedAt === home ? housing : !housing);
            const serviceVisit = person.step === 3 && !roaming;
            const marchVisit = person.step === 1 && march !== null && arrivedAt === march;
            const schoolVisit = person.step === 1 && school !== null && !marchVisit;
            const workVisit = person.step === 1 && school === null && work !== null && !marchVisit;
            // Office laborers and the palace's drafted helpers alike swing hammers on the site.
            const siteShift = !marchVisit && person.step === 1 && school === null && site !== null && arrivedAt === site && this.siteActive(state, site);
            if (arrivedAt === home) {
              person.full.clear();
              person.errands = 0;
            }
            // No queues: if every seat is taken, try the next best service, or head home.
            if (serviceVisit && canEnter && this.guestsInside(arrivedAt) >= citizenServiceCapacity(state, arrivedAt)) {
              person.full.add(arrivedAt);
              const next = chooseCitizenService(state, person.model.userData.citizenId, person.model.position, new Set([...person.unreachable, ...person.full]));
              person.plan.service = next;
              person.step = next === null ? 0 : 3;
              person.avoiding = false;
              person.wait = 0.3;
              return;
            }
            person.step = (person.step + 1) % route.length;
            person.avoiding = false;
            if (marchVisit) {
              // Demonstrating outside the palace: placards up, chanting, facing the building.
              person.wait = 14 + this.random() * 8;
              person.protesting = true;
              person.placard.visible = true;
              const bounds = this.bounds[march];
              person.model.rotation.y = this.siteFacing(bounds, person.model.position);
            } else if (siteShift) {
              // Laborers work outdoors on the site, hammering away; the site only advances while
              // they are here, and a completed dwell counts as a shift for their office.
              person.wait = 32 + this.random() * 8;
              person.working = site;
              // Sites are often far from home: see to food and other needs on the way back.
              person.step = 3;
              person.hammer.visible = true;
              // Step up against the edge of the lot rather than working from the far side of the next tile.
              const bounds = this.bounds[site];
              const { x, z } = person.model.position;
              const edge = { x: Math.max(bounds.minX - 0.4, Math.min(bounds.maxX + 0.4, x)), z: Math.max(bounds.minZ - 0.4, Math.min(bounds.maxZ + 0.4, z)) };
              person.approach = Math.hypot(edge.x - x, edge.z - z) > 0.05 ? edge : null;
              person.model.rotation.y = this.siteFacing(bounds, edge);
              if (work !== null && workAttendanceBlock(state, person.model.userData.citizenId, work) === null) {
                person.visit = { type: "work", citizenId: person.model.userData.citizenId, buildingIndex: work };
              }
            } else if (!canEnter) {
              person.wait = 0.6 + this.random() * 1.4;
            } else {
              person.inside = arrivedAt;
              person.insideRole = schoolVisit ? "student" : serviceVisit ? "guest" : arrivedAt === work ? "staff" : "resident";
              person.model.visible = false;
              this.peopleIndex.delete(person);
              const need = serviceVisit ? citizenServiceNeed(state, person.model.userData.citizenId, arrivedAt) : null;
              if (need !== null) person.visit = { type: "service", citizenId: person.model.userData.citizenId, buildingIndex: arrivedAt, need };
              if (schoolVisit && schoolAttendanceBlock(state, person.model.userData.citizenId, arrivedAt) === null) {
                person.visit = { type: "school", citizenId: person.model.userData.citizenId, buildingIndex: arrivedAt };
              }
              if (workVisit && workAttendanceBlock(state, person.model.userData.citizenId, arrivedAt) === null) {
                person.visit = { type: "work", citizenId: person.model.userData.citizenId, buildingIndex: arrivedAt };
              }
              person.shifts = 0;
              const [min, max] = schoolVisit ? [4, 6] : serviceVisit ? [2, 4] : arrivedAt === work ? [5, 9] : [3, 6];
              person.wait = this.atPost(person, state) ? this.shiftLength() : min + this.random() * (max - min);
              // Senior and elite staff see their visitors sooner.
              if (serviceVisit) person.wait /= state.buildingSeniority?.[arrivedAt] ?? 1;
            }
          }
        }
      }
    });
    events.push(...this.updateOrders(delta, state));
    this.syncSelection();
    this.reportCrew();
    return events;
  }

  /** At work with nothing calling them away. Policemen instead alternate short spells with a beat. */
  private atPost(person: Resident, state: GameSnapshot): boolean {
    const { work, school, site, march } = person.plan;
    return work !== null && person.inside === work && person.insideRole === "staff"
      && (school ?? null) === null && (site ?? null) === null && (march ?? null) === null
      && state.placed[work].type !== "police-station";
  }

  /** Seconds in one shift, long against the walk to work so that posts are seldom empty. */
  private shiftLength(): number {
    return 16 + this.random() * 8;
  }

  /** Laborers fell marked trees between jobs; on an island without an office, whoever is idle does. */
  private fells(state: GameSnapshot, person: Resident, work: number | null): boolean {
    if (!this.markedTrees.size || person.felled >= 4) return false;
    if (work !== null) return state.placed[work].type === "construction-office" && !state.placed[work].underConstruction;
    return !state.placed.some((building) => building.type === "construction-office" && !building.underConstruction)
      && citizenLifeStage(state, person.model.userData.citizenId) === "adult";
  }

  private nearestMarked(person: Resident): THREE.Vector2 | null {
    const taken = new Set(this.people.flatMap((other) => other === person ? [] : [other.felling, other.chopping]));
    let best: THREE.Vector2 | null = null;
    let nearest = Infinity;
    for (const tree of this.markedTrees) {
      const distance = Math.hypot(tree.x - person.model.position.x, tree.y - person.model.position.z);
      if (distance < nearest && !taken.has(tree) && !this.lostTrees.has(tree)) { best = tree; nearest = distance; }
    }
    return best;
  }

  /** The tree comes down; after a few of them the laborer goes home for a while. */
  private fell(person: Resident) {
    const tree = person.chopping!;
    this.stopWorking(person);
    person.felled++;
    if (person.felled >= 4) { person.step = 2; person.felled = 0; }
    if (this.markedTrees.has(tree)) this.onFelled?.(tree);
  }

  /** Whether a building still has construction or demolition work left. */
  private siteActive(state: GameSnapshot, index: number): boolean {
    const building = state.placed[index];
    return !!building && state.constructionSites.some((site) => site.buildingId === building.id);
  }

  /** Raises the hammer slowly overhead and brings it down sharply, the other arm steadying the work. */
  private swingHammer(person: Resident, delta: number) {
    if (person.stride % 1 + delta * 1.4 >= 1) this.onHammer?.(person.model.position.x, person.model.position.z);
    person.stride += delta * 1.4;
    const phase = person.stride % 1;
    const raised = -2.7;
    const struck = -0.6;
    const angle = phase < 0.7 ? struck + (raised - struck) * Math.sin(phase / 0.7 * Math.PI / 2) : raised + (struck - raised) * ((phase - 0.7) / 0.3) ** 2;
    const [leftLeg, rightLeg, leftArm, rightArm] = person.limbs;
    leftLeg.rotation.x = 0;
    rightLeg.rotation.x = 0;
    rightArm.rotation.x = angle;
    leftArm.rotation.x = -0.75;
    // A little dip of the whole body on each blow.
    person.model.position.y = this.ground(person.model.position.x, person.model.position.z) - (phase > 0.95 ? 0.04 : 0);
  }

  /** The way to face to work on a site from `point`: straight at its nearest side. */
  private siteFacing(bounds: WalkBounds, point: { x: number; z: number }) {
    const outsideX = point.x < bounds.minX ? -1 : point.x > bounds.maxX ? 1 : 0;
    const outsideZ = point.z < bounds.minZ ? -1 : point.z > bounds.maxZ ? 1 : 0;
    if (outsideX && !outsideZ) return Math.atan2(-outsideX, 0);
    if (outsideZ && !outsideX) return Math.atan2(0, -outsideZ);
    return Math.atan2((bounds.minX + bounds.maxX) / 2 - point.x, (bounds.minZ + bounds.maxZ) / 2 - point.z);
  }

  /** Walks the last short stretch to the site's edge, then turns to face the work. */
  private stepUpToSite(person: Resident, delta: number) {
    const target = person.approach!;
    const position = person.model.position;
    const dx = target.x - position.x;
    const dz = target.z - position.z;
    const distance = Math.hypot(dx, dz);
    const step = Math.min(distance, person.speed * 0.6 * delta);
    if (distance > 0.001) {
      position.set(position.x + dx / distance * step, 0, position.z + dz / distance * step);
      position.y = this.ground(position.x, position.z);
      person.model.rotation.y = Math.atan2(dx, dz);
      person.stride += step * 3;
      person.limbs.forEach((limb, i) => { limb.rotation.x = Math.sin(person.stride) * (i % 2 ? -0.5 : 0.5) * (i >= 2 ? -1 : 1); });
    }
    if (distance - step <= 0.001) {
      person.approach = null;
      person.model.rotation.y = person.chopping ? Math.atan2(person.chopping.x - position.x, person.chopping.y - position.z)
        : this.siteFacing(this.bounds[person.working!], position);
      this.indexPerson(person);
    }
  }

  /** Pumping the placard up and down and the free fist in the air, out of step with neighbours. */
  private chant(person: Resident, delta: number) {
    person.stride += delta * 2.2;
    const beat = Math.sin(person.stride * Math.PI);
    const [leftLeg, rightLeg, leftArm, rightArm] = person.limbs;
    leftLeg.rotation.x = 0;
    rightLeg.rotation.x = 0;
    leftArm.rotation.x = -2.5 - 0.35 * Math.max(0, beat);
    rightArm.rotation.x = beat > 0.2 ? -2.9 : -0.4;
    person.model.position.y = this.ground(person.model.position.x, person.model.position.z) + Math.max(0, beat) * 0.06;
  }

  private stepIntoOpen(person: Resident, delta: number) {
    const target = person.stepOut!;
    const position = person.model.position;
    const distance = Math.hypot(target.x - position.x, target.z - position.z);
    const step = Math.min(distance, person.speed * delta);
    if (distance > 0.001) {
      const [dx, dz] = [(target.x - position.x) / distance, (target.z - position.z) / distance];
      position.set(position.x + dx * step, 0, position.z + dz * step);
      position.y = this.ground(position.x, position.z);
      person.model.rotation.y = Math.atan2(dx, dz);
      person.stride += step * 3;
      person.limbs.forEach((limb, i) => { limb.rotation.x = Math.sin(person.stride) * (i % 2 ? -0.5 : 0.5) * (i >= 2 ? -1 : 1); });
      this.indexPerson(person);
    }
    if (distance - step <= 0.001) person.stepOut = null;
  }

  /** The nearest spot a walk can start from, or null with none for some way round. */
  private nearestOpen(from: { x: number; z: number }): { x: number; z: number } | null {
    const tile = this.tileAt(from.x, from.z);
    let best: { x: number; z: number; distance: number } | null = null;
    for (let ring = 0; ring <= 12 && !best; ring++) {
      for (let x = -ring; x <= ring; x++) for (let z = -ring; z <= ring; z++) {
        if (Math.max(Math.abs(x), Math.abs(z)) !== ring) continue;
        const candidate = { x: tile.x + x, z: tile.z + z };
        if (!this.walkable(candidate)) continue;
        const center = this.center(candidate);
        const distance = Math.hypot(center.x - from.x, center.z - from.z);
        if (!best || distance < best.distance) best = { ...center, distance };
      }
    }
    return best && { x: best.x, z: best.z };
  }

  private readonly townRoutes = new Map<number, boolean>();
  /** Whether a building can be walked to from the palace, remembered until the map changes. */
  private reachableFromTown(state: GameSnapshot, buildingIndex: number): boolean {
    let reachable = this.townRoutes.get(buildingIndex);
    if (reachable === undefined) {
      const palace = state.placed.findIndex((building) => building.type === "palace");
      reachable = palace >= 0 && palace !== buildingIndex && this.routeBetween(palace, buildingIndex) !== null;
      this.townRoutes.set(buildingIndex, reachable);
    }
    return reachable;
  }

  private stopWorking(person: Resident) {
    person.working = null;
    person.approach = null;
    person.chopping = null;
    person.hammer.visible = false;
    person.limbs.forEach((limb) => { limb.rotation.x = 0; });
  }

  /** Tells the game which laborers are on a site, but only when that changes. */
  private reportCrew() {
    const ids = this.people.filter((person) => person.working !== null && !person.detained).map((person) => person.model.userData.citizenId as number).sort((a, b) => a - b);
    const key = ids.join(",");
    if (key === this.reportedCrew || !this.onCrewOnSite) return;
    this.reportedCrew = key;
    this.onCrewOnSite?.(ids);
  }

  private movePerson(person: Resident, target: GridTile, delta: number, others: GridTile[], space = personalSpace) {
    const position = person.model.position;
    const desired = this.travelDistance(person, target, delta);
    const next = residentStep(position, target, desired, others, (start, end) => this.clear(start, end), space);
    const length = Math.hypot(next.x - position.x, next.z - position.z);
    const allowed = this.travelDistance(person, next, delta);
    if (length > allowed && length > 0) {
      next.x = position.x + (next.x - position.x) * allowed / length;
      next.z = position.z + (next.z - position.z) * allowed / length;
    }
    const dx = next.x - position.x;
    const dz = next.z - position.z;
    const travel = Math.hypot(dx, dz);
    position.set(next.x, this.ground(next.x, next.z), next.z);
    if (travel > 0.001) person.model.rotation.y = Math.atan2(dx, dz);
    person.stride += travel * 3;
    person.limbs.forEach((limb, i) => {
      limb.rotation.x = Math.sin(person.stride) * (i % 2 ? -0.5 : 0.5) * (i >= 2 ? -1 : 1);
    });
    // Marchers carry their placard held high.
    if (person.placard.visible) person.limbs[2].rotation.x = -2.6;
    return travel;
  }

  /** Whether a world point is on a road tile. */
  isRoad(x: number, z: number): boolean {
    return this.onRoad({ x, z });
  }

  private onRoad(point: GridTile): boolean {
    return this.roadTiles.has(tileKey({ x: Math.floor(point.x / GRID_TILE_SIZE), z: Math.floor(point.z / GRID_TILE_SIZE) }));
  }

  private roadCouldHelp(start: GridTile, end: GridTile): boolean {
    if (!this.roadTiles.size) return false;
    const budget = Math.hypot(end.x - start.x, end.z - start.z) * roadPreference;
    const margin = budget / 2;
    const roads = this.roadIndex.query({
      minX: Math.min(start.x, end.x) - margin, maxX: Math.max(start.x, end.x) + margin,
      minZ: Math.min(start.z, end.z) - margin, maxZ: Math.max(start.z, end.z) + margin,
    });
    const distance = (point: GridTile, road: WalkBounds) => Math.hypot(
      Math.max(road.minX - point.x, 0, point.x - road.maxX),
      Math.max(road.minZ - point.z, 0, point.z - road.maxZ),
    );
    for (const road of roads) if (distance(start, road) + distance(end, road) < budget) return true;
    return false;
  }

  /** The part of a building nobody can walk through: all but a rim along the edge of its lot. */
  private core(site: GameSnapshot["placed"][number], bounds: WalkBounds): WalkBounds {
    const lot = buildingFootprint(site);
    const rim = RESIDENT_CLEARANCE + 0.05;
    return {
      minX: Math.max(bounds.minX, lot.minX * GRID_TILE_SIZE + rim), maxX: Math.min(bounds.maxX, (lot.minX + lot.sizeX) * GRID_TILE_SIZE - rim),
      minZ: Math.max(bounds.minZ, lot.minZ * GRID_TILE_SIZE + rim), maxZ: Math.min(bounds.maxZ, (lot.minZ + lot.sizeZ) * GRID_TILE_SIZE - rim),
    };
  }

  /** Whether one can walk straight between two points without brushing past a wall. */
  private roomy(start: GridTile, end: GridTile) {
    return walkSegmentClearOfBounds(start, end, RESIDENT_CLEARANCE, this.walls.query({
      minX: Math.min(start.x, end.x) - RESIDENT_CLEARANCE, maxX: Math.max(start.x, end.x) + RESIDENT_CLEARANCE,
      minZ: Math.min(start.z, end.z) - RESIDENT_CLEARANCE, maxZ: Math.max(start.z, end.z) + RESIDENT_CLEARANCE,
    }));
  }

  /** Squeezing past a wall is slow going, so people do it only where it saves a good way round. */
  private tight(tile: GridTile) {
    const key = tileKey(tile);
    let tight = this.tightTiles.get(key);
    if (tight === undefined) {
      const center = this.center(tile);
      this.tightTiles.set(key, tight = !this.roomy(center, center));
    }
    return tight;
  }

  /** Spots to enter a place from: around it, and along its very edge where neighbours leave no other way in. */
  private doorsteps(bounds: WalkBounds, core = bounds): GridTile[] {
    const goals = new Map<number, GridTile>();
    const ring = (minX: number, minZ: number, maxX: number, maxZ: number) => {
      const add = (x: number, z: number) => goals.set(tileKey({ x, z }), { x, z });
      for (let x = minX; x <= maxX; x++) { add(x, minZ - 1); add(x, maxZ + 1); }
      for (let z = minZ; z <= maxZ; z++) { add(minX - 1, z); add(maxX + 1, z); }
    };
    const min = this.tileAt(bounds.minX, bounds.minZ);
    const max = this.tileAt(bounds.maxX, bounds.maxZ);
    ring(min.x, min.z, max.x, max.z);
    if (core !== bounds) ring(Math.ceil(core.minX / WALK_TILE_SIZE), Math.ceil(core.minZ / WALK_TILE_SIZE), Math.floor(core.maxX / WALK_TILE_SIZE), Math.floor(core.maxZ / WALK_TILE_SIZE));
    return [...goals.values()];
  }

  private walkCost(from: GridTile, to: GridTile): number {
    const squeeze = this.tight(from) || this.tight(to) ? 3 : 1;
    if (!this.roadTiles.size) return squeeze;
    return squeeze * ((this.onRoad(this.center(from)) ? 1 : roadPreference)
      + (this.onRoad(this.center(to)) ? 1 : roadPreference)) / 2;
  }

  private travelDistance(person: Resident, target: GridTile, delta: number): number {
    const start = person.model.position;
    const length = Math.hypot(target.x - start.x, target.z - start.z);
    if (!this.roadTiles.size || length === 0) return Math.min(length, person.speed * delta);
    const ux = (target.x - start.x) / length;
    const uz = (target.z - start.z) / length;
    let traveled = 0;
    let remaining = delta;
    while (traveled < length && remaining > 0) {
      const x = start.x + ux * traveled;
      const z = start.z + uz * traveled;
      // A direction-sized nudge also handles almost-parallel movement at exact tile edges.
      const tileX = Math.floor((x + Math.sign(ux) * 1e-7) / GRID_TILE_SIZE);
      const tileZ = Math.floor((z + Math.sign(uz) * 1e-7) / GRID_TILE_SIZE);
      const edgeX = ux === 0 ? Infinity : ((tileX + (ux > 0 ? 1 : 0)) * GRID_TILE_SIZE - x) / ux;
      const edgeZ = uz === 0 ? Infinity : ((tileZ + (uz > 0 ? 1 : 0)) * GRID_TILE_SIZE - z) / uz;
      const segment = Math.min(length - traveled, edgeX, edgeZ);
      const speed = person.speed * (this.roadTiles.has(tileKey({ x: tileX, z: tileZ })) ? roadMovementMultiplier : 1);
      const duration = segment / speed;
      if (duration >= remaining) return Math.min(length, traveled + remaining * speed);
      traveled += segment;
      remaining -= duration;
    }
    return traveled;
  }

  private employedAt(state: GameSnapshot, citizenId: number, buildingIndex: number) {
    return state.citizenWorkplaces[citizenId] === state.placed[buildingIndex]?.id
      && !state.prisoners.some((entry) => entry.citizenId === citizenId);
  }

  /** The station employee sent on an order (someone already at the station if possible), or null when staffing is pooled. */
  private officerFor(state: GameSnapshot, order: CitizenOrder): number | null {
    if (state.employmentMode !== "individual") return null;
    const taken = new Set(Array.from(this.officers.values(), (officer) => officer.staff));
    const marching = new Set(state.marchers);
    const staff = this.people.filter((person) => {
      const id = person.model.userData.citizenId as number;
      return id !== order.citizenId && !taken.has(id) && !marching.has(id) && person.plan.home !== null && this.employedAt(state, id, order.source);
    }).sort((a, b) => Number(b.inside === order.source) - Number(a.inside === order.source) || a.model.userData.citizenId - b.model.userData.citizenId);
    return staff.length ? staff[0].model.userData.citizenId : null;
  }

  /** Keeps the employee out of the street crowd while their officer figure is on the job; they reappear at the station after. */
  private keepOnDuty(state: GameSnapshot, order: CitizenOrder, officer: { staff: number | null }) {
    if (officer.staff === null) return;
    const person = this.people.find((entry) => entry.model.userData.citizenId === officer.staff);
    if (!person || !this.employedAt(state, officer.staff, order.source)) { officer.staff = null; return; }
    if (person.inside !== order.source) {
      person.beat = [];
      this.holdInside(officer.staff, order.source, 1);
    } else person.wait = Math.max(person.wait, 1);
  }

  /** Citizens in the street close enough to see it. */
  private witnessesOf(target: Resident): number[] {
    return this.nearbyPeople(target.model.position, 16).filter((person) => person !== target && person.model.visible && !person.detained
      && person.model.position.distanceTo(target.model.position) <= 16).map((person) => person.model.userData.citizenId as number);
  }

  /**
   * Plays out a suspect's reaction: running once the officer is close, or fighting on
   * contact and perhaps breaking loose. Returns true while the officer is held up.
   */
  private confront(state: GameSnapshot, order: CitizenOrder, officer: Dispatch, target: Resident, delta: number, events: CitizenOrderEvent[]): boolean {
    officer.reaction ??= suspectReaction(state, order);
    const status = (value: CitizenOrderStatus) => { if (order.status !== value) events.push({ type: "status", orderId: order.id, status: value }); };
    const run = () => {
      if (target.working !== null) this.stopWorking(target);
      target.protesting = false;
      target.beat = [];
      target.path = null;
      target.visit = null;
      target.wait = 0;
      officer.chase = 0;
      officer.flight = null;
      officer.person.speed = pursuitSpeed(state, order);
      this.suspects.set(order.citizenId, officer);
    };
    if (target.detained || !target.model.visible) return false;
    const position = officer.person.model.position;
    const distance = Math.hypot(target.model.position.x - position.x, target.model.position.z - position.z);
    if (officer.struggle !== null) {
      officer.struggle -= delta;
      const sway = Math.sin(officer.struggle * 14);
      officer.person.limbs[2].rotation.x = -1.4 + sway * 0.4;
      officer.person.limbs[3].rotation.x = -1.4 - sway * 0.4;
      status("resisting");
      if (officer.struggle > 0) return true;
      officer.struggle = null;
      if (breaksFree(state, order)) {
        officer.reaction = "flee";
        run();
        // Knocked back for a moment before giving chase.
        officer.person.path = null;
        officer.retry = 0;
        officer.stunned = 1.5;
        return true;
      }
      officer.reaction = "comply";
      this.suspects.delete(order.citizenId);
      events.push({ type: "arrived", orderId: order.id, witnesses: this.witnessesOf(target) });
      return true;
    }
    if (officer.reaction === "resist" && distance <= 1.6 && this.clear(position, target.model.position)) {
      if (target.working !== null) this.stopWorking(target);
      target.path = null;
      target.visit = null;
      officer.struggle = struggleSeconds;
      this.suspects.set(order.citizenId, officer);
      const angle = Math.atan2(target.model.position.x - position.x, target.model.position.z - position.z);
      officer.person.model.rotation.y = angle;
      target.model.rotation.y = angle + Math.PI;
      return true;
    }
    if (officer.reaction === "flee" && officer.chase === null && distance < 14) run();
    if (officer.chase !== null) {
      officer.chase += delta;
      if (officer.chase >= escapeSeconds) { events.push({ type: "escaped", orderId: order.id }); return true; }
      if (officer.stunned > 0) { officer.stunned -= delta; status("fleeing"); return true; }
    }
    return false;
  }

  /** A suspect fighting the officer or running for it: a sprint at first, then tiring. */
  private updateSuspect(person: Resident, dispatch: Dispatch, delta: number) {
    if (dispatch.struggle !== null) {
      const sway = Math.sin(dispatch.struggle * 14 + 1);
      person.limbs[0].rotation.x = 0;
      person.limbs[1].rotation.x = 0;
      person.limbs[2].rotation.x = -1.6 - sway * 0.6;
      person.limbs[3].rotation.x = -1.6 + sway * 0.6;
      return;
    }
    if (dispatch.chase === null) return;
    const position = person.model.position;
    const threat = dispatch.person.model.position;
    const flight = dispatch.flight;
    if (flight) flight.rethink -= delta;
    if (!flight || flight.rethink <= 0 || Math.hypot(flight.x - position.x, flight.z - position.z) < 0.5) {
      // Whichever open stretch of ground leaves the officer furthest behind.
      let best: { x: number; z: number; score: number } | null = null;
      for (const reach of [14, 7, 3]) {
        for (let i = 0; i < 16; i++) {
          const angle = i * Math.PI / 8;
          const spot = { x: position.x + Math.sin(angle) * reach, z: position.z + Math.cos(angle) * reach };
          if (!this.walkable(this.tileAt(spot.x, spot.z)) || !this.clear(position, spot)) continue;
          const score = Math.hypot(spot.x - threat.x, spot.z - threat.z);
          if (!best || score > best.score) best = { ...spot, score };
        }
        if (best) break;
      }
      dispatch.flight = best ? { x: best.x, z: best.z, rethink: 1.5 } : null;
    }
    // Cornered with nowhere to go: the officer walks up.
    if (!dispatch.flight) { person.limbs.forEach((limb) => { limb.rotation.x = 0; }); return; }
    const own = person.speed;
    person.speed = dispatch.chase < 8 ? 5.2 : 3.4;
    this.movePerson(person, dispatch.flight, delta, []);
    person.speed = own;
    this.indexPerson(person);
  }

  private updateOrders(delta: number, state: GameSnapshot): CitizenOrderEvent[] {
    const events: CitizenOrderEvent[] = [];
    if (delta <= 0 || state.paused || state.gameOver) return events;
    const busy = new Set<number>();
    for (const order of state.citizenOrders) {
      const status = (value: CitizenOrderStatus) => {
        if (order.status !== value) events.push({ type: "status", orderId: order.id, status: value });
      };
      if (busy.has(order.source)) { status("queued"); continue; }
      busy.add(order.source);
      const onDuty = this.officers.get(order.id);
      if (onDuty) this.keepOnDuty(state, order, onDuty);
      const blocked = citizenOrderBlock(state, order);
      if (blocked) { status(blocked); continue; }
      const target = this.people.find((person) => person.model.userData.citizenId === order.citizenId);
      if (!target) throw new Error("A security order targets a missing resident.");
      const prisoner = state.prisoners.find((entry) => entry.citizenId === order.citizenId);
      if (target.plan.home === null && !prisoner) { status("waiting-for-target"); continue; }
      let officer = this.officers.get(order.id);
      if (!officer) {
        const point = this.findSpawnPoint(state, order.source, 32);
        if (!point) { status("blocked"); continue; }
        // One of the station's own employees goes, wearing their own face.
        const staff = this.officerFor(state, order);
        const person = this.createPerson(staff === null ? order.id : staff - 1, target.plan, order.action === "eliminate" ? this.soldierUniform : this.policeUniform);
        person.model.userData.citizenOrderId = order.id;
        person.model.position.set(point.x, this.ground(point.x, point.z), point.z);
        person.model.visible = true;
        person.hat.visible = true;
        person.speed = 4;
        officer = { person, retry: 0, staff, reaction: null, chase: null, struggle: null, stunned: 0, flight: null };
        this.keepOnDuty(state, order, officer);
        this.officers.set(order.id, officer);
        this.scene.add(person.model);
      }
      const person = officer.person;
      person.model.userData.targetId = order.citizenId;
      person.limbs.forEach((limb) => { limb.rotation.x = 0; });
      if (this.confront(state, order, officer, target, delta, events)) continue;
      const goal = prisoner ? this.findSpawnPoint(state, prisoner.buildingIndex, 32) : target.model.position;
      if (!goal) { status("blocked"); continue; }
      const distance = Math.hypot(goal.x - person.model.position.x, goal.z - person.model.position.z);
      if (distance <= 1.6 && this.clear(person.model.position, goal)) {
        if (target.model.visible || prisoner) events.push({ type: "arrived", orderId: order.id, witnesses: this.witnessesOf(target) });
        else status("waiting-for-target");
        continue;
      }
      officer.retry -= delta;
      if (officer.retry <= 0) {
        officer.retry = 1;
        const tile = this.tileAt(person.model.position.x, person.model.position.z);
        const destination = this.tileAt(goal.x, goal.z);
        const starts: GridTile[] = [];
        const goals: GridTile[] = [];
        for (let x = -2; x <= 2; x++) {
          for (let z = -2; z <= 2; z++) {
            const start = { x: tile.x + x, z: tile.z + z };
            if (this.walkable(start) && this.clear(person.model.position, this.center(start))) starts.push(start);
          }
          for (let x = -1; x <= 1; x++) {
            for (let z = -1; z <= 1; z++) {
              const end = { x: destination.x + x, z: destination.z + z };
              if (this.walkable(end) && this.clear(this.center(end), goal)) goals.push(end);
            }
          }
        }
        starts.sort((a, b) => Math.hypot(a.x - tile.x, a.z - tile.z) - Math.hypot(b.x - tile.x, b.z - tile.z));
        person.path = this.clear(person.model.position, goal) && !this.roadCouldHelp(person.model.position, goal) ? []
          : this.findWay(starts, goals);
        if (person.path) person.path = this.shortenPath(person.model.position, person.path, (a, b) => this.clear(a, b));
      }
      if (person.path === null) { status(officer.chase !== null ? "fleeing" : "blocked"); continue; }
      const waypoint = person.path.length ? this.center(person.path[0]) : goal;
      const desiredTravel = this.travelDistance(person, waypoint, delta);
      const others = [...this.nearbyPeople(person.model.position, Math.max(6, desiredTravel + 1.3)).filter((entry) => entry !== target),
        ...Array.from(this.officers.values(), (entry) => entry.person).filter((entry) => entry !== person)]
        .map((entry) => entry.model.position);
      const travel = this.movePerson(person, waypoint, delta, others);
      person.blockedTime = travel < 0.001 ? person.blockedTime + delta : 0;
      if (person.path.length && Math.hypot(waypoint.x - person.model.position.x, waypoint.z - person.model.position.z) < 0.01) person.path.shift();
      status(officer.chase !== null ? "fleeing" : person.blockedTime > 2 ? "blocked" : "en-route");
    }
    return events;
  }

  private exitBuilding(person: Resident, state: GameSnapshot) {
    const position = person.model.position;
    const crowded = (x: number, z: number) => this.nearbyPeople({ x, z }, throng.space).some((other) => other !== person
      && Math.hypot(other.model.position.x - x, other.model.position.z - z) < throng.space);
    if (!this.clear(position, position) || crowded(position.x, position.z)) {
      const point = this.spawnPoint(state, person.inside!);
      if (crowded(point.x, point.z)) return false;
      position.set(point.x, this.ground(point.x, point.z), point.z);
    }
    person.inside = null;
    person.insideRole = null;
    person.model.visible = true;
    this.indexPerson(person);
    return true;
  }

  private shortenPath(position: GridTile, path: GridTile[], clear: (from: GridTile, to: GridTile) => boolean) {
    const transitions = [0];
    let paving = this.onRoad(position);
    for (const tile of path) {
      const next = this.onRoad(this.center(tile));
      transitions.push(transitions[transitions.length - 1] + Number(next !== paving));
      paving = next;
    }
    const result: GridTile[] = [];
    let point = { x: position.x, z: position.z };
    let from = 0;
    while (from < path.length) {
      const straight = (next: number) => clear(point, this.center(path[next])) && this.roomy(point, this.center(path[next]))
        && (!this.roadTiles.size || (transitions[next + 1] === transitions[from]
          && this.crosses(point, this.center(path[next]), 0, (tile) => this.onRoad(this.center(tile)) === this.onRoad(point))));
      if (!clear(point, this.center(path[from]))) {
        throw new Error("Unable to create a safe resident path.");
      }
      // Look ever further ahead until something is in the way, then home in on the last clear spot.
      let next = from;
      let step = 1;
      while (next + step < path.length && next + step <= from + straightTiles && straight(next + step)) { next += step; step *= 2; }
      for (; step >= 1; step /= 2) if (next + step < path.length && straight(next + step)) next += step;
      result.push(path[next]);
      point = this.center(path[next]);
      from = next + 1;
    }
    return result;
  }

  private ground(x: number, z: number) {
    const height = this.heightAt(x, z);
    if (height === null) throw new Error("A resident walked beyond the island terrain.");
    return height;
  }

  /** Whether the way between two points crosses only walking spots that pass the test. */
  private crosses(from: GridTile, to: GridTile, radius: number, open: (tile: GridTile) => boolean) {
    const half = WALK_TILE_SIZE / 2;
    return walkSegmentClear({ x: from.x + half, z: from.z + half }, { x: to.x + half, z: to.z + half }, radius, open, WALK_TILE_SIZE);
  }

  /** Walking spots lie on the lines between lots as well as down their middles, so people fit between neighbours. */
  private tileAt(x: number, z: number): GridTile {
    return { x: Math.round(x / WALK_TILE_SIZE), z: Math.round(z / WALK_TILE_SIZE) };
  }

  private center(tile: GridTile) {
    return { x: tile.x * WALK_TILE_SIZE, z: tile.z * WALK_TILE_SIZE };
  }

  private walkable(tile: GridTile) {
    const key = tileKey(tile);
    let open = this.walkTiles.get(key);
    if (open === undefined) {
      const center = this.center(tile);
      this.walkTiles.set(key, open = this.clear(center, center));
    }
    return open;
  }

  /** Whether one can step from a tile to the next one over. */
  private canStep(from: GridTile, to: GridTile) {
    const key = tileKey(from);
    const side = (to.x - from.x + 1) * 3 + to.z - from.z + 1;
    const known = 1 << side;
    const open = known << 9;
    let steps = this.steps.get(key) ?? 0;
    if (!(steps & known)) {
      steps |= known;
      if (this.clear(this.center(from), this.center(to))) steps |= open;
      this.steps.set(key, steps);
    }
    return (steps & open) !== 0;
  }

  /** The best way from any of these tiles to any of those, or null. */
  private findWay(starts: GridTile[], goals: GridTile[]): GridTile[] | null {
    const region = starts.length ? this.regions.get(tileKey(starts[0])) : undefined;
    if (region !== undefined && starts.every((tile) => this.regions.get(tileKey(tile)) === region)
      && !goals.some((tile) => this.regions.get(tileKey(tile)) === region)) return null;
    // A walled-in doorstep shows at once from its own side, without searching the whole island for a way there.
    if (!goals.some((tile) => this.leadsAnywhere(tile, starts))) return null;
    return findWalkPathFromStarts(starts, goals, (tile) => this.walkable(tile), (a, b) => this.canStep(a, b), (a, b) => this.walkCost(a, b), {
      haste,
      onCovered: this.spend,
      onExhausted: this.cutOff,
    });
  }

  /** Notes ground that nothing outside it can be reached from. */
  private cutOff = (tiles: Iterable<number>) => {
    this.regionCount++;
    for (const tile of tiles) this.regions.set(tile, this.regionCount);
  };

  /** Whether a doorstep gives on to open country, or at least to one of these tiles. */
  private leadsAnywhere(tile: GridTile, starts: GridTile[]): boolean {
    const key = tileKey(tile);
    if (this.openGround.has(key)) return true;
    const region = this.regions.get(key);
    if (region !== undefined) return starts.some((start) => this.regions.get(tileKey(start)) === region);
    if (!this.walkable(tile)) return false;
    const met = findWalkPathFromStarts([tile], starts, (next) => this.walkable(next), (a, b) => this.canStep(a, b), undefined,
      { limit: pocketTiles, onCovered: this.spend, onExhausted: this.cutOff });
    if (!met && this.regions.has(key)) return false;
    this.openGround.add(key);
    return true;
  }

  private spend = (tiles: number) => { this.routeTiles -= tiles; };

  /** Forgets what is known of the ways through these areas, or everywhere. */
  private forgetWays(areas?: readonly WalkBounds[]) {
    this.regions.clear();
    const everywhere = !areas || areas.length > 40;
    const forget = (maps: Map<number, unknown>[] | [Set<number>], reach: number) => {
      if (everywhere) { for (const map of maps) map.clear(); return; }
      for (const area of areas) {
        const min = this.tileAt(area.minX, area.minZ);
        const max = this.tileAt(area.maxX, area.maxZ);
        for (let x = min.x - reach; x <= max.x + reach; x++) for (let z = min.z - reach; z <= max.z + reach; z++) {
          const key = tileKey({ x, z });
          for (const map of maps) map.delete(key);
        }
      }
    };
    forget([this.walkTiles, this.tightTiles, this.steps], 3);
    // A doorstep this far off might have had its only way out closed.
    forget([this.openGround], Math.ceil(Math.sqrt(pocketTiles)));
  }

  private clear(start: GridTile, end: GridTile) {
    const candidates = this.obstacles.query({
      minX: Math.min(start.x, end.x) - RESIDENT_CLEARANCE, maxX: Math.max(start.x, end.x) + RESIDENT_CLEARANCE,
      minZ: Math.min(start.z, end.z) - RESIDENT_CLEARANCE, maxZ: Math.max(start.z, end.z) + RESIDENT_CLEARANCE,
    });
    return walkSegmentClearOfBounds(start, end, RESIDENT_CLEARANCE, candidates)
      && walkSegmentClear(start, end, RESIDENT_CLEARANCE, (tile) => this.terrainWalkable(tile));
  }

  /** Forget cached walkability after the ground under some tiles was graded. */
  invalidateTerrain(area?: WalkBounds) {
    this.townRoutes.clear();
    this.lostTrees.clear();
    if (area) {
      for (let x = Math.floor(area.minX / GRID_TILE_SIZE) - 1; x <= area.maxX / GRID_TILE_SIZE; x++) {
        for (let z = Math.floor(area.minZ / GRID_TILE_SIZE) - 1; z <= area.maxZ / GRID_TILE_SIZE; z++) this.terrain.delete(tileKey({ x, z }));
      }
    } else {
      this.terrain.clear();
      this.treeTiles = null;
    }
    this.forgetWays(area && [area]);
  }

  /** Open ground again where a tree stood. */
  treeGone(tree: THREE.Vector2) {
    this.markedTrees.delete(tree);
    this.lostTrees.delete(tree);
    this.treeTiles = null;
    this.regions.clear();
    const forget = (maps: Map<number, unknown>[], size: number, reach: number) => {
      const x = Math.floor(tree.x / size);
      const z = Math.floor(tree.y / size);
      for (let dx = -reach; dx <= reach; dx++) for (let dz = -reach; dz <= reach; dz++) {
        const key = tileKey({ x: x + dx, z: z + dz });
        for (const map of maps) map.delete(key);
      }
    };
    forget([this.terrain], GRID_TILE_SIZE, 1);
    forget([this.walkTiles, this.steps], WALK_TILE_SIZE, 5);
  }

  private indexPerson(person: Resident) {
    const { x, z } = person.model.position;
    if (person.model.visible) this.peopleIndex.set(person, { minX: x, maxX: x, minZ: z, maxZ: z });
    else this.peopleIndex.delete(person);
  }

  private rebuildPeopleIndex() {
    this.peopleIndex.clear();
    for (const person of this.people) this.indexPerson(person);
  }

  /** Catches up with everyone's whereabouts, starting over only if somebody has left the island. */
  private refreshPeopleIndex() {
    let outside = 0;
    for (const person of this.people) {
      this.indexPerson(person);
      if (person.model.visible) outside++;
    }
    if (this.peopleIndex.size !== outside) this.rebuildPeopleIndex();
  }

  /** Where others stand close enough to matter for this person's next step. */
  private inTheWay(person: Resident, travel: number): THREE.Vector3[] {
    const { x, z } = person.model.position;
    const reach = Math.max(sidestepReach, travel + 1.3) + 0.01;
    const found: THREE.Vector3[] = [];
    this.peopleIndex.visit(x, z, reach, (other) => {
      const { position, visible } = other.model;
      if (other !== person && visible && (position.x - x) ** 2 + (position.z - z) ** 2 <= reach * reach) found.push(position);
    });
    return found;
  }

  /** How much room this person keeps from those around them. */
  private spaceFor(person: Resident, others: readonly THREE.Vector3[]): number {
    if (person.blockedTime > heldUp.seconds) return heldUp.space;
    const { x, z } = person.model.position;
    const near = others.filter((other) => (other.x - x) ** 2 + (other.z - z) ** 2 < throng.reach ** 2).length;
    return near >= throng.others ? throng.space : personalSpace;
  }

  /** How many people are out of doors around a place, and how many of them are protesting. */
  crowdAround(x: number, z: number, radius: number) {
    let people = 0;
    let protesters = 0;
    for (const { model, protesting } of this.people) {
      if (!model.visible || Math.hypot(model.position.x - x, model.position.z - z) > radius) continue;
      people++;
      if (protesting) protesters++;
    }
    return { people, protesters };
  }

  private nearbyPeople(point: GridTile, radius: number): Resident[] {
    return [...this.peopleIndex.query({
      minX: point.x - radius, maxX: point.x + radius,
      minZ: point.z - radius, maxZ: point.z + radius,
    })].filter((person) => person.model.visible);
  }

  private terrainWalkable(tile: GridTile) {
    const key = tileKey(tile);
    let open = this.terrain.get(key);
    if (open === undefined) {
      const x = (tile.x + 0.5) * GRID_TILE_SIZE;
      const z = (tile.z + 0.5) * GRID_TILE_SIZE;
      open = !this.wooded(key) && [[0, 0], [-2, -2], [-2, 2], [2, -2], [2, 2]].every(([dx, dz]) => {
        const height = this.heightAt(x + dx, z + dz);
        return height !== null && height >= 1;
      });
      this.terrain.set(key, open);
    }
    return open;
  }

  private wooded(key: number) {
    if (this.treeTiles?.count !== this.trees.length) {
      const tiles = new Set<number>();
      for (const tree of this.trees) {
        const tile = { x: Math.floor(tree.x / GRID_TILE_SIZE), z: Math.floor(tree.y / GRID_TILE_SIZE) };
        for (let x = tile.x - 1; x <= tile.x + 1; x++) for (let z = tile.z - 1; z <= tile.z + 1; z++) {
          if (footprintIntersectsCircle({ minX: x, minZ: z, sizeX: 1, sizeZ: 1 }, tree.x, tree.y, TREE_CLEARANCE)) tiles.add(tileKey({ x, z }));
        }
      }
      this.treeTiles = { count: this.trees.length, tiles };
    }
    return this.treeTiles!.tiles.has(key);
  }

  private spawnPoint(state: GameSnapshot, index: number) {
    const point = this.findSpawnPoint(state, index, 512);
    if (!point) throw new Error("Unable to find open land for a resident.");
    return point;
  }

  private findSpawnPoint(state: GameSnapshot, index: number, maxRing: number) {
    const building = state.placed[index];
    const origin = this.tileAt(building.x, building.z);
    for (let ring = 1; ring <= maxRing; ring++) {
      const candidates: GridTile[] = [];
      for (let x = -ring; x <= ring; x++) {
        for (let z = -ring; z <= ring; z++) {
          if (Math.max(Math.abs(x), Math.abs(z)) !== ring) continue;
          const tile = { x: origin.x + x, z: origin.z + z };
          const center = this.center(tile);
          if (this.walkable(tile) && !this.nearbyPeople(center, 2).some((person) => {
            const position = person.model.position;
            const occupied = this.tileAt(position.x, position.z);
            return (occupied.x === tile.x && occupied.z === tile.z) || Math.hypot(position.x - center.x, position.z - center.z) < 1.3;
          })) candidates.push(tile);
        }
      }
      if (candidates.length) {
        candidates.sort((a, b) => b.x + b.z - a.x - a.z);
        return this.center(candidates[0]);
      }
    }
    return null;
  }

  /** Puts a citizen in the clothes of their trade, or their own. */
  private dress(person: Resident, citizenId: number, profession?: BuildingType) {
    const appearance = citizenAppearance(citizenId, profession);
    const clothing = this.clothes.get(appearance.shirt)!;
    if (person.clothing[0].material !== clothing) {
      for (const mesh of person.clothing) mesh.material = clothing;
    }
    person.hat.visible = appearance.hat;
    person.cap.visible = appearance.cap !== null;
    if (appearance.cap !== null) {
      const soldier = appearance.cap === camouflage;
      const [dome, peak, badge] = person.cap.children as THREE.Mesh[];
      dome.material = peak.material = soldier ? this.soldierUniform : this.capCloth;
      badge.visible = !soldier;
    }
    if (person.skirt) person.skirt.visible = appearance.wearsSkirt;
    const trousers = this.clothes.get(appearance.trousers)!;
    for (const leg of person.legs) leg.material = appearance.wearsSkirt && appearance.barefoot ? this.skin[(citizenId - 1) % this.skin.length] : trousers;
    for (const foot of person.feet) foot.material = appearance.barefoot ? this.skin[(citizenId - 1) % this.skin.length] : this.trousers;
  }

  /** Open ground near a spot, nearest first and a stride apart: where a squad can stand. */
  private standing(origin: GridTile, count: number, taken: Set<string>): GridTile[] {
    const seen = new Set([`${origin.x},${origin.z}`]);
    const queue = [origin];
    const places: GridTile[] = [];
    for (let at = 0; at < queue.length && at < 600 && places.length < count; at++) {
      const tile = queue[at];
      const key = `${tile.x},${tile.z}`;
      if (this.walkable(tile) && !taken.has(key) && (tile.x + tile.z) % 2 === 0) { taken.add(key); places.push(tile); }
      for (const [x, z] of [[1, 0], [0, 1], [-1, 0], [0, -1]]) {
        const next = { x: tile.x + x, z: tile.z + z };
        const nextKey = `${next.x},${next.z}`;
        if (seen.has(nextKey) || !this.walkable(next) || !this.clear(this.center(tile), this.center(next))) continue;
        seen.add(nextKey);
        queue.push(next);
      }
    }
    return places;
  }

  private walkBetween(starts: GridTile[], goals: GridTile[]) {
    return goals.length ? findWalkPathFromStarts(starts, goals, (tile) => this.walkable(tile), (a, b) => this.canStep(a, b)) : null;
  }

  /**
   * Walks for the two sides of a battle: the attackers come at the building from `from` (or
   * the nearest open ground to it) and stop a stone's throw short; the defenders, each starting
   * at a building or already there, line up before it. No one walks further than `reach`.
   */
  battleRoutes(target: { x: number; z: number; index: number }, from: { x: number; z: number }, attackers: number, defenders: (number | null)[], reach: number):
    { attackers: { x: number; z: number }[][]; defenders: { x: number; z: number }[][] } | null {
    const near = (point: { x: number; z: number }) => {
      const origin = this.tileAt(point.x, point.z);
      for (let ring = 0; ring < 24; ring++) for (let x = -ring; x <= ring; x++) for (let z = -ring; z <= ring; z++) {
        const tile = { x: origin.x + x, z: origin.z + z };
        if (Math.max(Math.abs(x), Math.abs(z)) === ring && this.walkable(tile)) return tile;
      }
      return null;
    };
    const start = near(from);
    const here = near(target);
    const goals = this.edge(target.index);
    const route = start && this.walkBetween([start], goals.length ? goals : here ? [here] : []);
    if (!route?.length) return null;
    const taken = new Set<string>();
    const back = (distance: number, path: GridTile[]) => path[Math.max(0, path.length - 1 - Math.round(distance / WALK_TILE_SIZE))];
    const squad = (muster: GridTile, line: GridTile[]) => {
      const starts = this.standing(muster, line.length, new Set());
      return line.map((place, index) => {
        const begin = starts[index] ?? muster;
        const path = this.walkBetween([begin], [place]);
        const points = path ? [this.center(begin), ...this.shortenPath(this.center(begin), path, (a, b) => this.clear(a, b)).map((tile) => this.center(tile))] : [this.center(place)];
        return points.filter((point, i) => !i || point.x !== points[i - 1].x || point.z !== points[i - 1].z);
      });
    };
    // The defenders' ground is claimed first, right at the building, with the attackers' line facing it.
    const guard = this.standing(route[route.length - 1], defenders.length, taken);
    const line = this.standing(back(18, route), attackers, taken);
    const muster = new Map<number | null, GridTile>();
    const defence = guard.map((place, index) => {
      const post = defenders[index];
      if (post === null) return [this.center(place)];
      if (!muster.has(post)) {
        const path = this.walkBetween(this.edge(post), [place]);
        muster.set(post, path?.length ? back(reach, path) : place);
      }
      return squad(muster.get(post)!, [place])[0];
    });
    return { attackers: squad(back(reach, route), line), defenders: defence };
  }

  /**
   * The very figure a citizen is in the street, for when they are drawn doing something else
   * (pushing a cart, fighting). A uniform replaces their own clothes.
   */
  createHauler(citizenId: number, profession?: BuildingType, uniform?: THREE.Material): { model: THREE.Group; limbs: THREE.Group[] } {
    // Building a body draws on the walkers' random sequence, which this must not disturb.
    const seed = this.randomSeed;
    const figure = this.createPerson(citizenId - 1, { home: null, work: null, service: null }, uniform);
    this.randomSeed = seed;
    if (!uniform) this.dress(figure, citizenId, profession);
    const self = this.people.find((person) => person.model.userData.citizenId === citizenId);
    if (self) {
      figure.model.scale.copy(self.model.scale);
      (figure.model.userData.hair as THREE.Mesh).material = (self.model.userData.hair as THREE.Mesh).material;
    }
    figure.model.remove(figure.tag, figure.arrow);
    figure.model.visible = true;
    figure.model.traverse((part) => { part.castShadow = true; });
    return { model: figure.model, limbs: figure.limbs };
  }

  private createPerson(index: number, plan: ResidentPlan, uniform?: THREE.Material): Resident {
    const model = new THREE.Group();
    const tag = new THREE.Mesh(this.tagGeometry, this.bribeTag);
    tag.position.y = 2.6;
    tag.visible = false;
    model.add(tag);
    const arrow = new THREE.Mesh(this.arrowGeometry, this.arrowMaterials[10]);
    arrow.position.y = 3.25;
    arrow.visible = false;
    arrow.userData.rating = true;
    model.add(arrow);
    model.visible = false;
    model.scale.setScalar(1.3);
    const clothing = uniform ?? this.clothes.get(citizenAppearance(index + 1).shirt)!;
    const clothingMeshes: THREE.Mesh[] = [];
    const torso = new THREE.Mesh(this.torso, clothing);
    torso.position.y = 1.05;
    torso.scale.z = 0.7;
    model.add(torso);
    clothingMeshes.push(torso);
    const neck = new THREE.Mesh(this.neck, this.skin[index % this.skin.length]);
    neck.position.y = 1.4;
    model.add(neck);
    const head = new THREE.Mesh(this.head, this.skin[index % this.skin.length]);
    head.position.y = 1.58;
    head.scale.set(0.9, 1.12, 0.9);
    model.add(head);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(this.faceDetail, this.eyes);
      eye.position.set(side * 0.07, 1.62, 0.187);
      model.add(eye);
    }
    const nose = new THREE.Mesh(this.hand, this.skin[index % this.skin.length]);
    nose.scale.set(0.6, 0.75, 0.7);
    nose.position.set(0, 1.55, 0.2);
    model.add(nose);
    const hair = new THREE.Mesh(this.hair, this.hairMaterial);
    hair.position.y = 1.64;
    hair.scale.set(0.94, 1.05, 0.94);
    model.add(hair);
    model.userData.hair = hair;
    const hat = new THREE.Group();
    hat.position.y = 1.78;
    const brim = new THREE.Mesh(this.hatBrim, uniform ?? this.straw);
    const crown = new THREE.Mesh(this.hatCrown, uniform ?? this.straw);
    crown.position.y = 0.12;
    const band = new THREE.Mesh(this.hatBand, this.hatBandMaterial);
    band.position.y = 0.055;
    hat.add(brim, crown, band);
    model.add(hat);
    const cap = new THREE.Group();
    cap.position.y = 1.7;
    const dome = new THREE.Mesh(this.capDome, this.capCloth);
    const peak = new THREE.Mesh(this.capPeak, this.capCloth);
    peak.position.set(0, 0.03, 0.17);
    peak.scale.set(1, 1, 1.15);
    const badge = new THREE.Mesh(this.capDome, this.capBadge);
    badge.scale.set(0.5, 0.62, 0.3);
    badge.position.set(0, 0.03, 0.172);
    cap.add(dome, peak, badge);
    cap.visible = false;
    model.add(cap);
    let skirtMesh: THREE.Mesh | null = null;
    if (citizenAppearance(index + 1).skirt) {
      const skirt = new THREE.Mesh(this.skirt, clothing);
      skirt.position.y = 0.62;
      skirt.scale.z = 0.8;
      model.add(skirt);
      clothingMeshes.push(skirt);
      skirtMesh = skirt;
    }
    const limbs: THREE.Group[] = [];
    const legs: THREE.Mesh[] = [];
    const feet: THREE.Mesh[] = [];
    for (let i = 0; i < 4; i++) {
      const arm = i >= 2;
      const pivot = new THREE.Group();
      pivot.position.set((i % 2 ? 1 : -1) * (arm ? 0.31 : 0.12), arm ? 1.28 : 0.73, 0);
      const mesh = new THREE.Mesh(arm ? this.arm : this.leg, arm ? this.skin[index % this.skin.length] : this.trousers);
      mesh.position.y = arm ? -0.26 : -0.29;
      pivot.add(mesh);
      if (arm) {
        const sleeve = new THREE.Mesh(this.sleeve, clothing);
        // Just proud of the arm, or their flat tops flicker through each other.
        sleeve.position.y = -0.075;
        pivot.add(sleeve);
        clothingMeshes.push(sleeve);
      }
      const end = new THREE.Mesh(arm ? this.hand : this.shoe, arm ? this.skin[index % this.skin.length] : this.trousers);
      end.position.set(0, arm ? -0.54 : -0.61, arm ? 0 : 0.05);
      if (!arm) { end.scale.set(1, 0.65, 1.5); legs.push(mesh); feet.push(end); }
      pivot.add(end);
      model.add(pivot);
      limbs.push(pivot);
    }
    // The hammer sits in the right hand, its handle extending the arm and its head across the end.
    const hammer = new THREE.Group();
    const handle = new THREE.Mesh(this.hammerHandle, this.hammerWood);
    handle.position.y = -0.17;
    const hammerHead = new THREE.Mesh(this.hammerHead, this.hammerIron);
    hammerHead.position.y = -0.36;
    hammer.add(handle, hammerHead);
    hammer.position.y = -0.54;
    hammer.visible = false;
    hammer.traverse((part) => { part.castShadow = true; });
    limbs[3].add(hammer);
    // A placard on a pole, held up in the left hand: a bold stripe or two of slogan on card.
    const placard = new THREE.Group();
    // The pole carries on from the hand, so with the arm raised the board stands above the head.
    const pole = new THREE.Mesh(this.placardPole, this.hammerWood);
    pole.position.y = -0.5;
    const board = new THREE.Mesh(this.placardBoard, this.placardBoards[index % this.placardBoards.length]);
    board.position.y = -1.12;
    placard.add(pole, board);
    const ink = this.placardInk[(index >> 1) % this.placardInk.length];
    for (const y of [-1.05, -1.19]) {
      for (const z of [-0.022, 0.022]) {
        const stripe = new THREE.Mesh(this.placardStripe, ink);
        stripe.position.set(0, y, z);
        stripe.scale.set(y < -1.1 ? 0.7 : 1, 1, 0.3);
        placard.add(stripe);
      }
    }
    placard.position.y = -0.54;
    placard.visible = false;
    placard.traverse((part) => { part.castShadow = true; });
    limbs[2].add(placard);
    return { model, limbs, plan, step: index % 4, wait: this.random(), stride: index, path: null, unreachable: new Set(), full: new Set(), errands: 0, shifts: 0, hat, cap, legs, feet, skirt: skirtMesh, clothing: clothingMeshes,
      speed: 2.6 + this.random() * 0.8, blockedTime: 0, avoiding: false, retreating: false, inside: null, insideRole: null, detained: false, visit: null, tag, arrow, hammer, working: null, approach: null, felling: null, chopping: null, felled: 0, placard, protesting: false, beat: [], stepOut: null, jams: 0 };
  }
}
