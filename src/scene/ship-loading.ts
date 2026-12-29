import * as THREE from "three";
import type { GameSnapshot } from "../logic/game";
import type { Commodity } from "../logic/inventory";
import type { DispatchTeamster, HaulerFigure, Point } from "./carts";
import { createCrate, yardHeight } from "./dock-stock";

/** A ship at or on its way to a dock (see `Freighters.visit`). */
export interface ShipVisit { ship: number; due: number; left: number; berth: { x: number; z: number }; halfBeam: number; deck: number }

/** What the loaders need to know of the rest of the island. */
export interface LoadingWorld {
  ground: (x: number, z: number) => number | null;
  route: (from: number, to: number) => Point[] | null;
  dispatch: DispatchTeamster;
  figure: HaulerFigure;
  modelAt: (index: number) => THREE.Object3D | undefined;
  visit: (dockId: number) => ShipVisit | null;
  /** The good with most crates still to go aboard a ship, or null when all are. */
  cargo: (dockId: number, ship: number) => Commodity | null;
  /** Citizens already out with a handcart. */
  busy: () => number[];
}

type Stage = "out" | "wait" | "aboard" | "back" | "home";
interface Loader {
  model: THREE.Object3D;
  limbs: THREE.Object3D[];
  crate: THREE.Object3D;
  path: Point[];
  segment: number;
  progress: number;
  stage: Stage;
  /** The way from the office to the dock, to walk back along. */
  way: Point[];
  citizenId: number;
  baseId: number;
  dockId: number;
  ship: number;
  stride: number;
}

const WALK_SPEED = 5;
/** People sent to load one ship. */
export const loadingCrew = 4;
/** The pier's middle in the dock's own frame, its seaward end, and how far to each side people keep. */
const PIER_X = 3;
const PIER_END = 7.7;
const LANE = 0.6;
const GANGWAY_WIDTH = 2.4;

/**
 * Teamsters carrying crates from a Dock's yards along the pier and up the gangway of the
 * ship tied up there. They are real employees, sent from their office in time to meet the
 * ship; if none is free, the Dock's own workers do it. Visual only.
 */
export class ShipLoading {
  private readonly loaders: Loader[] = [];
  private readonly gangways = new Map<number, THREE.Mesh>();
  private readonly plank = new THREE.BoxGeometry(GANGWAY_WIDTH, 0.12, 1);
  private readonly wood = new THREE.MeshStandardMaterial({ color: 0x8f6c49, roughness: 0.9 });
  private state: GameSnapshot | null = null;
  private readonly routes = new Map<string, Point[] | null>();
  private routesFor: GameSnapshot["placed"] | null = null;

  private readonly scene: THREE.Scene;
  private readonly world: LoadingWorld;

  constructor(scene: THREE.Scene, world: LoadingWorld) {
    this.scene = scene;
    this.world = world;
  }

  /** The citizens loading ships right now. */
  get crew(): number[] {
    return this.loaders.map((loader) => loader.citizenId);
  }

  /** The way from where a cart reached a dock to the deck of the ship moored there, if there is time to get aboard and back. */
  aboard(dockId: number, from: Point): Point[] | null {
    const index = this.state?.placed.findIndex((building) => building.id === dockId) ?? -1;
    const visit = index < 0 ? null : this.world.visit(dockId);
    if (!visit || visit.due > 0) return null;
    const path = this.quay(index, visit, from, -LANE);
    return path && visit.left > pathLength(path) * 2 / WALK_SPEED + 1 ? path : null;
  }

  update(delta: number, state: GameSnapshot) {
    this.state = state;
    const present = new Set<number>();
    state.placed.forEach((building, index) => {
      if (building.type !== "dock" || building.underConstruction || building.demolishing) return;
      const visit = this.world.visit(building.id);
      if (!visit) return;
      if (visit.due <= 0) { present.add(building.id); this.layGangway(building.id, index, visit); }
      if (this.world.cargo(building.id, visit.ship)) this.send(state, building.id, index, visit);
    });
    for (const [id, gangway] of this.gangways) if (!present.has(id)) { this.scene.remove(gangway); this.gangways.delete(id); }
    for (let i = this.loaders.length - 1; i >= 0; i--) {
      const loader = this.loaders[i];
      const base = state.placed.findIndex((building) => building.id === loader.baseId);
      const dock = state.placed.findIndex((building) => building.id === loader.dockId);
      if (base < 0 || dock < 0 || !works(state, loader.citizenId, loader.baseId) || !this.step(loader, delta, dock)) {
        this.scene.remove(loader.model);
        this.loaders.splice(i, 1);
        continue;
      }
      if (delta > 0) this.world.dispatch(loader.citizenId, base, 0.5);
    }
  }

  /** Paths are found once and kept until something is built or removed. */
  private route(state: GameSnapshot, from: number, to: number): Point[] | null {
    if (this.routesFor !== state.placed) { this.routes.clear(); this.routesFor = state.placed; }
    const key = `${from}>${to}`;
    if (!this.routes.has(key)) this.routes.set(key, this.world.route(from, to));
    return this.routes.get(key)!;
  }

  /** Calls out a crew once it is time to set off to meet the ship. */
  private send(state: GameSnapshot, dockId: number, dock: number, visit: ShipVisit) {
    let crew = this.loaders.filter((loader) => loader.dockId === dockId && loader.ship === visit.ship).length;
    if (crew >= loadingCrew) return;
    const out = new Set([...this.world.busy(), ...this.crew]);
    const free = (id: number) => state.citizenIds.filter((citizen) => !out.has(citizen) && works(state, citizen, id));
    const place = state.placed[dock];
    const offices = state.placed.flatMap((building, index) => building.type === "teamsters-office" && !building.underConstruction ? [index] : [])
      .sort((a, b) => Math.hypot(state.placed[a].x - place.x, state.placed[a].z - place.z) - Math.hypot(state.placed[b].x - place.x, state.placed[b].z - place.z));
    for (const office of offices) {
      const hands = free(state.placed[office].id);
      if (!hands.length) continue;
      const way = this.route(state, office, dock);
      if (!way || way.length < 2) continue;
      const seconds = pathLength(way) / WALK_SPEED + 5;
      // Not yet time to go, or too late to carry anything.
      if (seconds < visit.due - 2 || seconds + 8 > visit.left) continue;
      for (const citizenId of hands.slice(0, loadingCrew - crew)) { this.spawn(state, citizenId, office, dock, visit, way, crew); crew++; }
      if (crew >= loadingCrew) return;
    }
    if (crew || visit.due > 0) return;
    const door = this.at(dock, -7.15, 0.1);
    if (!door || visit.left < 9) return;
    for (const citizenId of free(dockId).slice(0, 2)) { this.spawn(state, citizenId, dock, dock, visit, [door], crew); crew++; }
  }

  private spawn(state: GameSnapshot, citizenId: number, base: number, dock: number, visit: ShipVisit, way: Point[], place: number) {
    const spot = this.at(dock, 5.7 + (place % loadingCrew) * 1.4, 0.15);
    if (!spot) return;
    const { model, limbs } = this.world.figure(citizenId, state.placed[base].type);
    model.userData.citizenId = citizenId;
    // Set off a little apart rather than on top of one another.
    const start = way[0];
    model.position.set(start.x, start.y ?? this.world.ground(start.x, start.z) ?? 0, start.z);
    const crate = createCrate(this.world.cargo(state.placed[dock].id, visit.ship) ?? "corn");
    crate.scale.setScalar(0.8 / model.scale.y);
    crate.position.set(0, 1.25, 0.62);
    crate.visible = false;
    model.add(crate);
    this.scene.add(model);
    this.loaders.push({
      model, limbs, crate, path: [...way, ...this.approach(dock, way[way.length - 1]), spot], segment: 0, progress: -place * 0.7, stage: "out", way,
      citizenId, baseId: state.placed[base].id, dockId: state.placed[dock].id, ship: visit.ship, stride: place,
    });
  }

  /** Moves a loader on; false once they are back at work. */
  private step(loader: Loader, delta: number, dock: number): boolean {
    let time = delta;
    while (time > 0) {
      time = this.walk(loader, time);
      if (loader.segment < loader.path.length - 1) break;
      if (loader.stage === "home") return false;
      if (loader.stage === "aboard") {
        // Down into the hold, then back for another.
        loader.crate.visible = false;
        this.follow(loader, "back", [...loader.path].reverse());
        continue;
      }
      loader.stage = "wait";
      const visit = this.world.visit(loader.dockId);
      const here = loader.path[loader.path.length - 1];
      const good = visit?.ship === loader.ship ? this.world.cargo(loader.dockId, loader.ship) : null;
      const quay = visit && good ? this.quay(dock, visit, here, LANE) : null;
      if (visit && quay && visit.due > 0) break;
      if (visit && good && quay && visit.left > pathLength(quay) * 2 / WALK_SPEED + 0.5) {
        const scale = loader.crate.scale.x;
        const crate = createCrate(good);
        crate.scale.setScalar(scale);
        crate.position.copy(loader.crate.position);
        loader.model.remove(loader.crate);
        loader.model.add(crate);
        loader.crate = crate;
        this.follow(loader, "aboard", quay);
      } else this.follow(loader, "home", [here, ...this.approach(dock, loader.way[loader.way.length - 1]).reverse(), ...[...loader.way].reverse()]);
    }
    const carrying = loader.stage === "aboard";
    const walking = loader.stage !== "wait" && loader.progress >= 0;
    if (walking) loader.stride += delta * WALK_SPEED * 2.2;
    loader.limbs.forEach((limb, i) => { limb.rotation.x = i < 2 ? (walking ? Math.sin(loader.stride + i * Math.PI) * 0.5 : 0) : carrying ? -1.15 : walking ? Math.sin(loader.stride + (i + 1) * Math.PI) * 0.4 : 0; });
    return true;
  }

  private follow(loader: Loader, stage: Stage, path: Point[]) {
    loader.stage = stage;
    loader.path = path;
    loader.segment = 0;
    loader.progress = 0;
  }

  /** Walks along the path for up to `time` seconds and returns what is left at its end. A negative progress is a wait before setting off. */
  private walk(loader: Loader, time: number): number {
    if (loader.progress < 0) {
      const waited = Math.min(time, -loader.progress);
      loader.progress = waited === -loader.progress ? 0 : loader.progress + waited;
      time -= waited;
    }
    while (time > 0 && loader.segment < loader.path.length - 1) {
      const a = loader.path[loader.segment];
      const b = loader.path[loader.segment + 1];
      const length = Math.hypot(b.x - a.x, b.z - a.z);
      const remaining = length - loader.progress;
      if (time * WALK_SPEED >= remaining) { time -= remaining / WALK_SPEED; loader.segment++; loader.progress = 0; }
      else { loader.progress += time * WALK_SPEED; time = 0; }
    }
    const a = loader.path[Math.min(loader.segment, loader.path.length - 1)];
    const b = loader.path[Math.min(loader.segment + 1, loader.path.length - 1)];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const u = length ? Math.max(0, loader.progress) / length : 0;
    const x = a.x + (b.x - a.x) * u;
    const z = a.z + (b.z - a.z) * u;
    loader.model.position.set(x, a.y !== undefined && b.y !== undefined ? a.y + (b.y - a.y) * u : this.world.ground(x, z) ?? 0, z);
    if (length) loader.model.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
    return time;
  }

  /** A spot on the dock given in its own frame, at the height of whatever is underfoot there. */
  private at(dock: number, x: number, z: number): Point | null {
    const model = this.world.modelAt(dock);
    if (!model) return null;
    const { x: wx, z: wz } = toWorld(model, x, z);
    const planks = Math.abs(x - PIER_X) <= 2 || z > 5.3;
    return { x: wx, z: wz, y: planks ? model.position.y + yardHeight + 0.04 : Math.max(model.position.y, this.world.ground(wx, wz) ?? 0) };
  }

  /** From where a road ends beside the dock round to the open ground in front of its warehouse and yards. */
  private approach(dock: number, from: Point): Point[] {
    const model = this.world.modelAt(dock);
    if (!model) return [];
    const dx = from.x - model.position.x;
    const dz = from.z - model.position.z;
    const sin = Math.sin(model.rotation.y);
    const cos = Math.cos(model.rotation.y);
    const x = dx * cos - dz * sin;
    const z = dx * sin + dz * cos;
    // Already on the dock's own working ground.
    if (Math.abs(x) < 12) { if (z > -7.6) return []; }
    const side = x < 0 ? -12.7 : 12.7;
    const points: [number, number][] = z < -8 && Math.abs(x) < 12 ? [[side, -8.7], [side, 0.15]] : [[side, 0.15]];
    return points.flatMap(([px, pz]) => this.at(dock, px, pz) ?? []);
  }

  /** From a spot by the dock along the pier and up the gangway onto the deck. */
  private quay(dock: number, visit: ShipVisit, from: Point, lane: number): Point[] | null {
    const model = this.world.modelAt(dock);
    if (!model) return null;
    const x = PIER_X + lane;
    const ends = this.gangwayEnds(model, visit);
    const start = { ...from, y: from.y ?? Math.max(model.position.y, this.world.ground(from.x, from.z) ?? 0) };
    const on = (z: number, y: number) => ({ ...toWorld(model, x, z), y });
    return [start, ...this.approach(dock, from), this.at(dock, x, 0.15)!, this.at(dock, x, PIER_END - 0.3)!, on(ends.z, visit.deck + 0.1), on(ends.z + 1.1, visit.deck)];
  }

  /** Where the gangway meets the ship's side, in the dock's frame. */
  private gangwayEnds(model: THREE.Object3D, visit: ShipVisit) {
    const off = (visit.berth.x - model.position.x) * Math.sin(model.rotation.y) + (visit.berth.z - model.position.z) * Math.cos(model.rotation.y);
    return { z: off - visit.halfBeam + 0.35 };
  }

  private layGangway(id: number, dock: number, visit: ShipVisit) {
    if (this.gangways.has(id)) return;
    const model = this.world.modelAt(dock);
    if (!model) return;
    const { z } = this.gangwayEnds(model, visit);
    const from = PIER_END - 0.3;
    const rise = visit.deck + 0.1 - (model.position.y + yardHeight + 0.04);
    const mesh = new THREE.Mesh(this.plank, this.wood);
    const middle = toWorld(model, PIER_X, (from + z) / 2);
    mesh.position.set(middle.x, model.position.y + yardHeight + 0.04 + rise / 2 - 0.05, middle.z);
    mesh.rotation.set(-Math.atan2(rise, z - from), model.rotation.y, 0, "YXZ");
    mesh.scale.z = Math.hypot(rise, z - from);
    mesh.castShadow = mesh.receiveShadow = true;
    this.scene.add(mesh);
    this.gangways.set(id, mesh);
  }

  /** The nearest loader under the pointer. */
  pick(raycaster: THREE.Raycaster): { citizenId: number; distance: number } | null {
    let best: { citizenId: number; distance: number } | null = null;
    for (const loader of this.loaders) {
      const hit = raycaster.intersectObject(loader.model, true)[0];
      if (hit && (!best || hit.distance < best.distance)) best = { citizenId: loader.citizenId, distance: hit.distance };
    }
    return best;
  }

  /** Sends everyone back to work at once, for a newly loaded island. */
  clear() {
    for (const loader of this.loaders) this.scene.remove(loader.model);
    for (const gangway of this.gangways.values()) this.scene.remove(gangway);
    this.loaders.length = 0;
    this.gangways.clear();
  }
}

function toWorld(model: THREE.Object3D, x: number, z: number) {
  const sin = Math.sin(model.rotation.y);
  const cos = Math.cos(model.rotation.y);
  return { x: model.position.x + x * cos + z * sin, z: model.position.z - x * sin + z * cos };
}

function pathLength(path: Point[]) {
  return path.reduce((sum, point, i) => i ? sum + Math.hypot(point.x - path[i - 1].x, point.z - path[i - 1].z) : 0, 0);
}

/** Whether a citizen works there and can be called out: not jailed, nor wanted by security. */
function works(state: GameSnapshot, id: number, workplace: number) {
  return state.employmentMode === "individual" && state.citizenWorkplaces[id] === workplace
    && !state.prisoners.some((entry) => entry.citizenId === id) && !state.citizenOrders.some((order) => order.citizenId === id);
}
