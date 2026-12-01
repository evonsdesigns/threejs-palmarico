import * as THREE from "three";
import { roadMovementMultiplier, type GameSnapshot } from "../logic/game";
import type { Commodity } from "../logic/inventory";
import { citizenAppearance } from "../logic/citizen-appearance";

type Point = { x: number; z: number };

interface Cart {
  model: THREE.Group;
  /** Legs of the round trip; the cart is loaded only on `loadedLeg`. */
  legs: Point[][];
  leg: number;
  segment: number;
  progress: number;
  delay: number;
  loadedLeg: number;
  load: THREE.Object3D;
  legsPivot: THREE.Object3D[];
  stride: number;
  /** Teamster's Office the hauler belongs to, or null when a producer's worker hauls. */
  office: number | null;
  /** The office's own teamster pushing this cart, when employment is individual. */
  citizenId: number | null;
}

/** Tells the residents that a teamster is out on a trip for `seconds` and should wait in their office. */
export type DispatchTeamster = (citizenId: number, officeIndex: number, seconds: number) => void;

/** Walking speed of a teamster pushing a handcart, in world units per simulated second. */
const WALK_SPEED = 5;

/** Whether a world point lies on a road; carts roll faster there, as people walk. */
export type OnRoad = (x: number, z: number) => boolean;
/** Trips shown per route each month, and on the island at once. */
const MAX_TRIPS_PER_ROUTE = 3;
const MAX_CARTS = 40;

const loadColors: Partial<Record<Commodity, number>> = {
  sugar: 0xe9e2c8, tobacco: 0x8a6a3a, pineapple: 0xd8b13c, coffee: 0x5b3a26, papaya: 0xe08a3c,
  bananas: 0xe8d34a, corn: 0xe2c052, logs: 0x7a5232, lumber: 0xc79a62, gold: 0xd9b33a,
  iron: 0x6f6f72, bauxite: 0xa05a3c, fish: 0x9fb7c2,
};

/**
 * Teamsters hauling last month's goods: as in the original, workers from a Teamster's
 * Office walk out pushing handcarts, load up at the producer, deliver to the factory or
 * Dock and walk back to their office. Each office sends out no more carts at once than it
 * has teamsters. Without an office, a producer's own worker hauls the load and returns.
 * Visual only: goods already moved in the monthly inventory step.
 */
export class Carts {
  private readonly carts: Cart[] = [];
  private lastFlow: GameSnapshot["goodsFlow"] | null = null;
  private readonly routes = new Map<string, Point[]>();
  private routesFor: GameSnapshot["placed"] | null = null;
  private readonly geometry = {
    bed: new THREE.BoxGeometry(0.9, 0.12, 1.1),
    side: new THREE.BoxGeometry(0.06, 0.22, 1.1),
    wheel: new THREE.CylinderGeometry(0.34, 0.34, 0.08, 12),
    handle: new THREE.BoxGeometry(0.05, 0.05, 0.9),
    load: new THREE.BoxGeometry(0.75, 0.38, 0.9),
    torso: new THREE.BoxGeometry(0.42, 0.55, 0.26),
    head: new THREE.BoxGeometry(0.26, 0.28, 0.26),
    hat: new THREE.CylinderGeometry(0.26, 0.28, 0.06, 10),
    crown: new THREE.CylinderGeometry(0.13, 0.15, 0.14, 10),
    leg: new THREE.BoxGeometry(0.13, 0.5, 0.14),
    arm: new THREE.BoxGeometry(0.1, 0.1, 0.48),
  };
  private readonly materials = {
    wood: new THREE.MeshStandardMaterial({ color: 0x8a6440, roughness: 0.9 }),
    wheel: new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.9 }),
    shirt: new THREE.MeshStandardMaterial({ color: 0x9c7a4c, roughness: 0.85 }),
    trousers: new THREE.MeshStandardMaterial({ color: 0x4d463a, roughness: 0.9 }),
    skin: new THREE.MeshStandardMaterial({ color: 0xa8774f, roughness: 0.8 }),
    straw: new THREE.MeshStandardMaterial({ color: 0xcbb475, roughness: 0.9 }),
    crate: new THREE.MeshStandardMaterial({ color: 0xb8925b, roughness: 0.85 }),
  };
  private readonly loadMaterials = new Map<number, THREE.MeshStandardMaterial>();

  private readonly scene: THREE.Scene;
  private readonly ground: (x: number, z: number) => number | null;
  private readonly route: (from: number, to: number) => Point[] | null;
  private readonly dispatch: DispatchTeamster | null;
  private readonly onRoad: OnRoad;

  constructor(scene: THREE.Scene, ground: (x: number, z: number) => number | null, route: (from: number, to: number) => Point[] | null,
    dispatch: DispatchTeamster | null = null, onRoad: OnRoad = () => false) {
    this.scene = scene;
    this.ground = ground;
    this.route = route;
    this.dispatch = dispatch;
    this.onRoad = onRoad;
  }

  /** Cart speed along a path segment: road segments (judged at their midpoint) are faster. */
  private speedBetween(a: Point, b: Point) {
    return WALK_SPEED * (this.onRoad((a.x + b.x) / 2, (a.z + b.z) / 2) ? roadMovementMultiplier : 1);
  }

  /** Seconds a cart needs to walk the given legs, including the faster road stretches. */
  tripSeconds(legs: Point[][]) {
    return legs.reduce((sum, path) => sum + path.reduce((total, point, i) => i
      ? total + Math.hypot(point.x - path[i - 1].x, point.z - path[i - 1].z) / this.speedBetween(path[i - 1], point) : 0, 0), 0);
  }

  /** Sends teamsters out for a new month's deliveries. */
  sync(state: GameSnapshot) {
    if (state.goodsFlow === this.lastFlow) return;
    this.lastFlow = state.goodsFlow;
    if (this.routesFor !== state.placed) {
      this.routes.clear();
      this.routesFor = state.placed;
    }
    const indices = new Map(state.placed.map((building, index) => [building.id, index]));
    const offices = state.placed.flatMap((building, index) => building.type === "teamsters-office" && !building.underConstruction
      && (state.buildingOperation[index] ?? 0) > 0 ? [index] : []);
    // Teamsters on hand at each office: its own employees (individual employment) who are
    // not already out with a cart, or else the staffing share of its eight jobs.
    const busy = new Set(this.carts.flatMap((cart) => cart.citizenId === null ? [] : [cart.citizenId]));
    const crews = new Map(offices.map((index) => [index, state.employmentMode === "individual"
      ? state.citizenIds.filter((id) => state.citizenWorkplaces[id] === state.placed[index].id && !busy.has(id)
        && !state.prisoners?.some((entry) => entry.citizenId === id))
      : null]));
    const free = new Map(offices.map((index) => [index, crews.get(index)?.length ?? Math.max(0, Math.round((state.buildingOperation[index] ?? 0) * 8))
      - this.carts.filter((cart) => cart.office === index).length]));
    let stagger = 0;
    for (const haul of state.goodsFlow.routes) {
      const from = indices.get(haul.from);
      const to = indices.get(haul.to);
      if (from === undefined || to === undefined) continue;
      const near = (index: number) => Math.hypot(state.placed[index].x - state.placed[from].x, state.placed[index].z - state.placed[from].z);
      const trips = Math.min(MAX_TRIPS_PER_ROUTE, Math.max(1, Math.round(haul.loads)));
      for (let trip = 0; trip < trips && this.carts.length < MAX_CARTS; trip++) {
        const office = offices.filter((index) => (free.get(index) ?? 0) > 0).sort((a, b) => near(a) - near(b))[0] ?? null;
        if (office !== null) free.set(office, free.get(office)! - 1);
        const citizenId = office === null ? null : crews.get(office)?.shift() ?? null;
        const legs = office === null
          ? [this.pathFor(from, to, state), this.pathFor(to, from, state)]
          : [this.pathFor(office, from, state), this.pathFor(from, to, state), this.pathFor(to, office, state)];
        this.spawn(legs, office === null ? 0 : 1, office, haul.good, stagger, citizenId);
        // The teamster leaves the street crowd for the whole trip and reappears at the office.
        if (citizenId !== null && office !== null && this.dispatch) {
          this.dispatch(citizenId, office, stagger + this.tripSeconds(legs));
        }
        stagger += 1.1 + Math.random() * 0.6;
      }
    }
  }

  update(delta: number) {
    for (let index = this.carts.length - 1; index >= 0; index--) {
      const cart = this.carts[index];
      if (cart.delay > 0) {
        cart.delay -= delta;
        if (cart.delay > 0) continue;
        cart.model.visible = true;
      }
      let time = delta;
      while (time > 0 && cart.leg < cart.legs.length) {
        const path = cart.legs[cart.leg];
        if (cart.segment >= path.length - 1) {
          cart.leg++;
          cart.segment = 0;
          cart.progress = 0;
          continue;
        }
        const a = path[cart.segment];
        const b = path[cart.segment + 1];
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        const speed = this.speedBetween(a, b);
        const remaining = length * (1 - cart.progress);
        if (time * speed >= remaining || length === 0) {
          time -= remaining / speed;
          cart.segment++;
          cart.progress = 0;
        } else {
          cart.progress += time * speed / length;
          time = 0;
        }
      }
      if (cart.leg >= cart.legs.length) {
        this.scene.remove(cart.model);
        this.carts.splice(index, 1);
        continue;
      }
      const path = cart.legs[cart.leg];
      const a = path[Math.min(cart.segment, path.length - 1)];
      const b = path[Math.min(cart.segment + 1, path.length - 1)];
      const x = a.x + (b.x - a.x) * cart.progress;
      const z = a.z + (b.z - a.z) * cart.progress;
      cart.model.position.set(x, this.ground(x, z) ?? 0, z);
      if (b.x !== a.x || b.z !== a.z) cart.model.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      cart.load.visible = cart.leg === cart.loadedLeg;
      // Legs swing as the teamster walks.
      cart.stride += delta * WALK_SPEED * 2.2;
      cart.legsPivot.forEach((leg, side) => { leg.rotation.x = Math.sin(cart.stride + side * Math.PI) * 0.5; });
    }
  }

  /** Removes every cart after loading a save; the loaded month's routes are not replayed. */
  clear(state: GameSnapshot) {
    for (const cart of this.carts) this.scene.remove(cart.model);
    this.carts.length = 0;
    this.routes.clear();
    this.routesFor = null;
    this.lastFlow = state.goodsFlow;
  }

  get count() {
    return this.carts.length;
  }

  /** Carts belonging to Teamster's Offices (the rest are producers hauling their own goods). */
  get teamsterCount() {
    return this.carts.filter((cart) => cart.office !== null).length;
  }

  /** The citizens out hauling right now. */
  get haulers(): number[] {
    return this.carts.flatMap((cart) => cart.citizenId === null ? [] : [cart.citizenId]);
  }

  /** The nearest cart under the pointer whose teamster can be inspected. */
  pick(raycaster: THREE.Raycaster): { citizenId: number; distance: number } | null {
    const models = this.carts.filter((cart) => cart.citizenId !== null && cart.model.visible).map((cart) => cart.model);
    const hit = raycaster.intersectObjects(models, true)[0];
    if (!hit) return null;
    let object: THREE.Object3D | null = hit.object;
    while (object && object.userData.citizenId === undefined) object = object.parent;
    return object ? { citizenId: object.userData.citizenId, distance: hit.distance } : null;
  }

  /** Where each cart's trip starts, for tests. */
  get origins(): Point[] {
    return this.carts.map((cart) => cart.legs[0][0]);
  }

  private pathFor(from: number, to: number, state: GameSnapshot): Point[] {
    const key = `${state.placed[from].id}>${state.placed[to].id}`;
    if (!this.routes.has(key)) {
      const walked = this.route(from, to);
      const a = state.placed[from];
      const b = state.placed[to];
      // Fall back to a straight walk when no walkable route is known (e.g. in tests).
      this.routes.set(key, walked && walked.length > 1 ? walked : [{ x: a.x, z: a.z }, { x: b.x, z: b.z }]);
    }
    return this.routes.get(key)!;
  }

  /** A teamster in work clothes and a straw hat pushing a two-wheeled handcart (cart ahead, along +z). */
  private spawn(legs: Point[][], loadedLeg: number, office: number | null, good: Commodity, delay: number, citizenId: number | null = null) {
    const { geometry: g, materials: m } = this;
    const model = new THREE.Group();
    if (citizenId !== null) model.userData.citizenId = citizenId;
    // A named teamster keeps their own face; everyone wears the teamsters' work shirt.
    const skin = citizenId === null ? m.skin : this.skinMaterial(citizenAppearance(citizenId).skin);
    const mesh = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = model) => {
      const part = new THREE.Mesh(geometry, material);
      part.position.set(x, y, z);
      part.castShadow = true;
      parent.add(part);
      return part;
    };
    // Handcart in front of the teamster.
    mesh(g.bed, m.wood, 0, 0.5, 0.95);
    for (const side of [-1, 1]) {
      mesh(g.side, m.wood, side * 0.42, 0.66, 0.95);
      const wheel = mesh(g.wheel, m.wheel, side * 0.5, 0.34, 1.05);
      wheel.rotation.z = Math.PI / 2;
      const handle = mesh(g.handle, m.wood, side * 0.3, 0.72, 0.15);
      handle.rotation.x = 0.25;
    }
    const color = loadColors[good];
    let material = m.crate;
    if (color !== undefined) {
      material = this.loadMaterials.get(color) ?? new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
      this.loadMaterials.set(color, material);
    }
    const load = mesh(g.load, material, 0, 0.75, 0.95);
    load.visible = loadedLeg === 0;
    // The teamster, leaning into the handles.
    const legsPivot: THREE.Object3D[] = [];
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.position.set(side * 0.1, 0.62, -0.3);
      model.add(hip);
      mesh(g.leg, m.trousers, 0, -0.25, 0, hip);
      legsPivot.push(hip);
      const arm = mesh(g.arm, m.shirt, side * 0.24, 0.98, -0.08);
      arm.rotation.x = 0.35;
    }
    const torso = mesh(g.torso, m.shirt, 0, 0.98, -0.3);
    torso.rotation.x = 0.18;
    mesh(g.head, skin, 0, 1.42, -0.24);
    mesh(g.hat, m.straw, 0, 1.58, -0.24);
    mesh(g.crown, m.straw, 0, 1.66, -0.24);
    model.scale.setScalar(1.3);
    model.visible = delay <= 0;
    const start = legs[0][0];
    model.position.set(start.x, this.ground(start.x, start.z) ?? 0, start.z);
    this.scene.add(model);
    this.carts.push({ model, legs, leg: 0, segment: 0, progress: 0, delay, loadedLeg, load, legsPivot, stride: Math.random() * 6, office, citizenId });
  }

  private readonly skins = new Map<number, THREE.MeshStandardMaterial>();
  private skinMaterial(color: number) {
    let material = this.skins.get(color);
    if (!material) this.skins.set(color, material = new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
    return material;
  }
}
