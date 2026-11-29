import * as THREE from "three";
import type { GameSnapshot } from "../logic/game";
import type { Commodity, HaulRoute } from "../logic/inventory";

type Point = { x: number; z: number };

interface Cart {
  model: THREE.Group;
  path: Point[];
  segment: number;
  progress: number;
  delay: number;
}

/** Visual speed of a cart in world units per simulated second. */
const CART_SPEED = 9;
/** Carts shown per route each month, and on the island at once. */
const MAX_CARTS_PER_ROUTE = 3;
const MAX_CARTS = 48;

const loadColors: Partial<Record<Commodity, number>> = {
  sugar: 0xe9e2c8, tobacco: 0x8a6a3a, pineapple: 0xd8b13c, coffee: 0x5b3a26, papaya: 0xe08a3c,
  bananas: 0xe8d34a, corn: 0xe2c052, logs: 0x7a5232, lumber: 0xc79a62, gold: 0xd9b33a,
  iron: 0x6f6f72, bauxite: 0xa05a3c, fish: 0x9fb7c2,
};

/**
 * Teamster carts drawn along last month's haul routes. They are visual only: goods
 * already moved in the monthly inventory step, so carts never change the economy.
 */
export class Carts {
  private readonly carts: Cart[] = [];
  private lastFlow: GameSnapshot["goodsFlow"] | null = null;
  private readonly routes = new Map<string, Point[] | null>();
  private routesFor: GameSnapshot["placed"] | null = null;
  private readonly bed = new THREE.BoxGeometry(1.1, 0.35, 0.75);
  private readonly wheel = new THREE.CylinderGeometry(0.32, 0.32, 0.1, 12);
  private readonly load = new THREE.BoxGeometry(0.9, 0.4, 0.6);
  private readonly body = new THREE.BoxGeometry(0.42, 0.42, 1);
  private readonly head = new THREE.BoxGeometry(0.28, 0.32, 0.42);
  private readonly leg = new THREE.BoxGeometry(0.1, 0.42, 0.1);
  private readonly wood = new THREE.MeshStandardMaterial({ color: 0x7b5634, roughness: 0.9 });
  private readonly wheelMaterial = new THREE.MeshStandardMaterial({ color: 0x4a3524 });
  private readonly donkey = new THREE.MeshStandardMaterial({ color: 0x8c8378 });
  private readonly crate = new THREE.MeshStandardMaterial({ color: 0xb8925b });
  private readonly loadMaterials = new Map<number, THREE.MeshStandardMaterial>();

  private readonly scene: THREE.Scene;
  private readonly ground: (x: number, z: number) => number | null;
  private readonly route: (from: number, to: number) => Point[] | null;

  constructor(scene: THREE.Scene, ground: (x: number, z: number) => number | null, route: (from: number, to: number) => Point[] | null) {
    this.scene = scene;
    this.ground = ground;
    this.route = route;
  }

  /** Starts carts for a new month's deliveries. */
  sync(state: GameSnapshot) {
    if (state.goodsFlow === this.lastFlow) return;
    this.lastFlow = state.goodsFlow;
    if (this.routesFor !== state.placed) {
      this.routes.clear();
      this.routesFor = state.placed;
    }
    const indices = new Map(state.placed.map((building, index) => [building.id, index]));
    for (const haul of state.goodsFlow.routes) {
      const from = indices.get(haul.from);
      const to = indices.get(haul.to);
      if (from === undefined || to === undefined) continue;
      const path = this.pathFor(haul, from, to, state);
      if (!path) continue;
      const count = Math.min(MAX_CARTS_PER_ROUTE, Math.max(1, Math.round(haul.loads)));
      for (let cart = 0; cart < count && this.carts.length < MAX_CARTS; cart++) {
        this.spawn(path, haul.good, cart * 1.4 + Math.random() * 0.8);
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
      let travel = CART_SPEED * delta;
      while (travel > 0 && cart.segment < cart.path.length - 1) {
        const a = cart.path[cart.segment];
        const b = cart.path[cart.segment + 1];
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        const remaining = length * (1 - cart.progress);
        if (travel >= remaining || length === 0) {
          travel -= remaining;
          cart.segment++;
          cart.progress = 0;
        } else {
          cart.progress += travel / length;
          travel = 0;
        }
      }
      if (cart.segment >= cart.path.length - 1) {
        this.scene.remove(cart.model);
        this.carts.splice(index, 1);
        continue;
      }
      const a = cart.path[cart.segment];
      const b = cart.path[cart.segment + 1];
      const x = a.x + (b.x - a.x) * cart.progress;
      const z = a.z + (b.z - a.z) * cart.progress;
      cart.model.position.set(x, this.ground(x, z) ?? 0, z);
      cart.model.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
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

  private pathFor(haul: HaulRoute, from: number, to: number, state: GameSnapshot): Point[] | null {
    const key = `${haul.from}>${haul.to}`;
    if (!this.routes.has(key)) {
      const walked = this.route(from, to);
      const a = state.placed[from];
      const b = state.placed[to];
      // Fall back to a straight trip when no walkable route is known (e.g. in tests).
      this.routes.set(key, walked && walked.length > 1 ? walked : [{ x: a.x, z: a.z }, { x: b.x, z: b.z }]);
    }
    return this.routes.get(key)!;
  }

  private spawn(path: Point[], good: Commodity, delay: number) {
    const model = new THREE.Group();
    const bed = new THREE.Mesh(this.bed, this.wood);
    bed.position.y = 0.55;
    model.add(bed);
    for (const side of [-1, 1]) {
      const wheel = new THREE.Mesh(this.wheel, this.wheelMaterial);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side * 0.6, 0.32, -0.05);
      model.add(wheel);
    }
    const color = loadColors[good];
    let material = this.crate;
    if (color !== undefined) {
      material = this.loadMaterials.get(color) ?? new THREE.MeshStandardMaterial({ color, roughness: 0.85 });
      this.loadMaterials.set(color, material);
    }
    const load = new THREE.Mesh(this.load, material);
    load.position.y = 0.92;
    model.add(load);
    const body = new THREE.Mesh(this.body, this.donkey);
    body.position.set(0, 0.72, 1.05);
    model.add(body);
    const head = new THREE.Mesh(this.head, this.donkey);
    head.position.set(0, 0.98, 1.62);
    model.add(head);
    for (const [x, z] of [[-0.14, 0.7], [0.14, 0.7], [-0.14, 1.4], [0.14, 1.4]]) {
      const leg = new THREE.Mesh(this.leg, this.donkey);
      leg.position.set(x, 0.3, z);
      model.add(leg);
    }
    model.traverse((child) => { if (child instanceof THREE.Mesh) child.castShadow = true; });
    model.scale.setScalar(1.3);
    model.visible = delay <= 0;
    model.position.set(path[0].x, this.ground(path[0].x, path[0].z) ?? 0, path[0].z);
    this.scene.add(model);
    this.carts.push({ model, path, segment: 0, progress: 0, delay });
  }
}
