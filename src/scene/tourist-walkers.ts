import * as THREE from "three";
import type { GameSnapshot } from "../logic/game";

type Point = { x: number; z: number };

interface Walker {
  model: THREE.Group;
  path: Point[];
  segment: number;
  progress: number;
  delay: number;
  stride: number;
  legs: THREE.Mesh[];
}

const SPEED = 3.2;
const MAX_WALKERS = 40;
const shirts = [0xf28b30, 0x3fb6c9, 0xf2d03b, 0xe8607a, 0x7ccf6b, 0xffffff];

/**
 * Tourists walking from the Dock or Airport to their lodging when they arrive, and out to
 * the attractions they visited. Visual only: stays and spending were settled monthly.
 */
export class TouristWalkers {
  private readonly walkers: Walker[] = [];
  private lastFlow: GameSnapshot["tourismFlow"] | null = null;
  private readonly scene: THREE.Scene;
  private readonly ground: (x: number, z: number) => number | null;
  private readonly route: (from: number, to: number) => Point[] | null;
  /** Seconds until the ship bringing guests to this dock ties up. */
  private readonly landing: (gatewayId: number) => number;
  private readonly body = new THREE.CylinderGeometry(0.2, 0.17, 0.6, 8);
  private readonly head = new THREE.SphereGeometry(0.17, 10, 8);
  private readonly brim = new THREE.CylinderGeometry(0.34, 0.34, 0.03, 12);
  private readonly crown = new THREE.CylinderGeometry(0.13, 0.17, 0.14, 10);
  private readonly leg = new THREE.CylinderGeometry(0.06, 0.05, 0.5, 6);
  private readonly skin = new THREE.MeshStandardMaterial({ color: 0xe8b894 });
  private readonly shorts = new THREE.MeshStandardMaterial({ color: 0xe9dfc6 });
  private readonly straw = new THREE.MeshStandardMaterial({ color: 0xf0e3b2 });
  private readonly shirtMaterials = shirts.map((color) => new THREE.MeshStandardMaterial({ color }));

  constructor(scene: THREE.Scene, ground: (x: number, z: number) => number | null, route: (from: number, to: number) => Point[] | null, landing: (gatewayId: number) => number = () => 0) {
    this.scene = scene;
    this.ground = ground;
    this.route = route;
    this.landing = landing;
  }

  sync(state: GameSnapshot) {
    if (state.tourismFlow === this.lastFlow) return;
    this.lastFlow = state.tourismFlow;
    const indices = new Map(state.placed.map((building, index) => [building.id, index]));
    const trips = [...state.tourismFlow.arrivals, ...state.tourismFlow.visits, ...state.tourismFlow.departures];
    // Nobody comes ashore, or sees any sights, before their ship is in.
    const ashore = new Map(state.tourismFlow.arrivals.map((trip) => [trip.touristId, this.landing(trip.from)]));
    trips.forEach((trip, order) => {
      if (this.walkers.length >= MAX_WALKERS) return;
      const from = indices.get(trip.from);
      const to = indices.get(trip.to);
      if (from === undefined || to === undefined) return;
      const walked = this.route(from, to);
      const a = state.placed[from];
      const b = state.placed[to];
      const path = walked && walked.length > 1 ? walked : [{ x: a.x, z: a.z }, { x: b.x, z: b.z }];
      this.spawn(path, trip.touristId, (ashore.get(trip.touristId) ?? 0) + (order % 12) * 0.35);
    });
  }

  update(delta: number) {
    for (let index = this.walkers.length - 1; index >= 0; index--) {
      const walker = this.walkers[index];
      if (walker.delay > 0) {
        walker.delay -= delta;
        if (walker.delay > 0) continue;
        walker.model.visible = true;
      }
      let travel = SPEED * delta;
      while (travel > 0 && walker.segment < walker.path.length - 1) {
        const a = walker.path[walker.segment];
        const b = walker.path[walker.segment + 1];
        const length = Math.hypot(b.x - a.x, b.z - a.z);
        const remaining = length * (1 - walker.progress);
        if (travel >= remaining || length === 0) { travel -= remaining; walker.segment++; walker.progress = 0; }
        else { walker.progress += travel / length; travel = 0; }
      }
      if (walker.segment >= walker.path.length - 1) {
        this.scene.remove(walker.model);
        this.walkers.splice(index, 1);
        continue;
      }
      const a = walker.path[walker.segment];
      const b = walker.path[walker.segment + 1];
      const x = a.x + (b.x - a.x) * walker.progress;
      const z = a.z + (b.z - a.z) * walker.progress;
      walker.model.position.set(x, this.ground(x, z) ?? 0, z);
      walker.model.rotation.y = Math.atan2(b.x - a.x, b.z - a.z);
      walker.stride += SPEED * delta * 3;
      walker.legs.forEach((leg, side) => { leg.rotation.x = Math.sin(walker.stride) * (side ? -0.5 : 0.5); });
    }
  }

  /** Removes everyone, e.g. after loading; the loaded month is not replayed. */
  clear(state: GameSnapshot) {
    for (const walker of this.walkers) this.scene.remove(walker.model);
    this.walkers.length = 0;
    this.lastFlow = state.tourismFlow;
  }

  get count() {
    return this.walkers.length;
  }

  /** Their figure, while they are out walking. */
  figureOf(touristId: number): THREE.Object3D | null {
    return this.walkers.find((walker) => walker.model.visible && walker.model.userData.touristId === touristId)?.model ?? null;
  }

  /** The nearest visible tourist under the pointer. */
  pick(raycaster: THREE.Raycaster): { touristId: number; distance: number } | null {
    const models = this.walkers.filter((walker) => walker.model.visible).map((walker) => walker.model);
    const hit = raycaster.intersectObjects(models, true)[0];
    if (!hit) return null;
    let object: THREE.Object3D | null = hit.object;
    while (object && object.userData.touristId === undefined) object = object.parent;
    return object ? { touristId: object.userData.touristId, distance: hit.distance } : null;
  }

  private spawn(path: Point[], touristId: number, delay: number) {
    const model = new THREE.Group();
    const shirt = this.shirtMaterials[touristId % this.shirtMaterials.length];
    const body = new THREE.Mesh(this.body, shirt);
    body.position.y = 0.95;
    const head = new THREE.Mesh(this.head, this.skin);
    head.position.y = 1.42;
    const brim = new THREE.Mesh(this.brim, this.straw);
    brim.position.y = 1.55;
    const crown = new THREE.Mesh(this.crown, this.straw);
    crown.position.y = 1.62;
    model.add(body, head, brim, crown);
    const legs = [-0.09, 0.09].map((x) => {
      const pivot = new THREE.Mesh(this.leg, this.shorts);
      pivot.position.set(x, 0.42, 0);
      model.add(pivot);
      return pivot;
    });
    model.traverse((child) => { if (child instanceof THREE.Mesh) child.castShadow = true; });
    model.userData.touristId = touristId;
    model.scale.setScalar(1.3);
    model.visible = delay <= 0;
    model.position.set(path[0].x, this.ground(path[0].x, path[0].z) ?? 0, path[0].z);
    this.scene.add(model);
    this.walkers.push({ model, path, segment: 0, progress: 0, delay, stride: 0, legs });
  }
}
