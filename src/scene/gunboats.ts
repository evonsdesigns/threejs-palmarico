import * as THREE from "three";
import type { GameSnapshot } from "../logic/game";
import type { Superpower } from "../logic/diplomacy";
import { createGunboat } from "./gunboat-model";

/** Patrol speed (world units per simulated second), and how fast a gunboat stands further out to sea. */
const PATROL_SPEED = 8;
const DRIFT_SPEED = 6;
const FURTHEST_OUT = 90;
/** Open water between the shallows and a patrol, and the closest its middle comes to another ship's. */
const SHORE_MARGIN = 26;
const SHIP_SEPARATION = 36;
/** How far ahead (seconds) a gunboat checks for other ships. */
const LOOKOUT = 10;
const DEEP_WATER = -1.5;
const RAYS = 90;

export interface SeaPosition { x: number; z: number }

/**
 * The ring gunboats follow: all the way round the island at a constant margin outside its
 * outermost land and shoals, so no part of it can cross the shore whatever the coast's shape.
 */
export function patrolRing(groundAt: (x: number, z: number) => number, extent: number): THREE.CatmullRomCurve3 {
  const coast = Array.from({ length: RAYS }, (_, ray) => {
    const angle = ray / RAYS * Math.PI * 2;
    for (let radius = extent * Math.SQRT2; radius > 20; radius -= 3) {
      if (groundAt(Math.sin(angle) * radius, Math.cos(angle) * radius) >= DEEP_WATER) return radius;
    }
    return 20;
  });
  // Headlands push the ring out for several rays either side of them, then the steps are smoothed away.
  const spread = 7;
  const reach = coast.map((_, ray) => Math.max(...Array.from({ length: spread * 2 + 1 }, (_, i) => coast[(ray + i - spread + RAYS) % RAYS])));
  const smooth = reach.map((_, ray) => {
    let sum = 0;
    for (let i = -4; i <= 4; i++) sum += reach[(ray + i + RAYS) % RAYS];
    return sum / 9 + SHORE_MARGIN;
  });
  const curve = new THREE.CatmullRomCurve3(smooth.map((radius, ray) => {
    const angle = ray / RAYS * Math.PI * 2;
    return new THREE.Vector3(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
  }), true, "centripetal");
  curve.arcLengthDivisions = 720;
  return curve;
}

interface Patrol { power: Superpower; model: THREE.Group; along: number; out: number; way: number; drift: number; age: number }

/** Warships of an angry superpower circling the island. They give way to every other ship. */
export class Gunboats {
  private readonly patrols: Patrol[] = [];
  private ring: THREE.CatmullRomCurve3 | null = null;
  private length = 0;
  private lookAgain = 0;
  private readonly scene: THREE.Scene;
  private readonly groundAt: (x: number, z: number) => number;
  private readonly extent: number;
  private readonly shipsAt: (ahead: number) => SeaPosition[];

  /** `shipsAt` gives where the other ships will be so many seconds from now. */
  constructor(scene: THREE.Scene, groundAt: (x: number, z: number) => number, extent: number, shipsAt: (ahead: number) => SeaPosition[]) {
    this.scene = scene;
    this.groundAt = groundAt;
    this.extent = extent;
    this.shipsAt = shipsAt;
  }

  sync(state: Pick<GameSnapshot, "gunboats">) {
    for (const power of ["us", "ussr"] as const) {
      const index = this.patrols.findIndex((patrol) => patrol.power === power);
      if (state.gunboats[power] === null) {
        if (index >= 0) this.scene.remove(this.patrols.splice(index, 1)[0].model);
      } else if (index < 0) {
        if (!this.patrols.length || !this.ring) {
          this.ring = patrolRing(this.groundAt, this.extent);
          this.length = this.ring.getLength();
        }
        const model = createGunboat(power);
        // The two powers start on opposite sides; each comes in from further out.
        const other = this.patrols[0]?.along ?? 0.1;
        this.patrols.push({ power, model, along: (other + 0.5) % 1, out: FURTHEST_OUT, way: 1, drift: -1, age: 0 });
        this.scene.add(model);
        this.lookAgain = 0;
      }
    }
  }

  update(delta: number) {
    if (!this.patrols.length || !this.ring || delta <= 0) return;
    // Long steps are split up so a gunboat never sails past a warning.
    for (let left = delta; left > 0; left -= 0.5) this.advance(Math.min(0.5, left));
    for (const patrol of this.patrols) {
      const { x, z } = this.position(patrol.along, patrol.out);
      const tangent = this.ring.getTangentAt(patrol.along);
      patrol.model.position.set(x, Math.sin(patrol.age * 1.4) * 0.08, z);
      patrol.model.rotation.set(0, Math.atan2(tangent.x, tangent.z), Math.sin(patrol.age) * 0.03);
      const wake = patrol.model.getObjectByName("gunboat-wake") as THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
      wake.visible = patrol.way > 0;
      wake.material.uniforms.uOpacity.value = 0.6;
      wake.material.uniforms.uSpeed.value = 0.5;
      wake.material.uniforms.uTime.value = patrol.age;
    }
  }

  /** Where every gunboat is, for checks. */
  positions(): SeaPosition[] {
    return this.patrols.map((patrol) => this.position(patrol.along, patrol.out));
  }

  private advance(delta: number) {
    this.lookAgain -= delta;
    if (this.lookAgain <= 0) {
      this.lookAgain = 0.5;
      const ahead = Array.from({ length: LOOKOUT * 2 + 1 }, (_, step) => this.shipsAt(step / 2));
      for (const patrol of this.patrols) this.steer(patrol, ahead);
    }
    for (const patrol of this.patrols) {
      patrol.along = (patrol.along + patrol.way * PATROL_SPEED * delta / this.length + 1) % 1;
      patrol.out = Math.max(0, Math.min(FURTHEST_OUT, patrol.out + patrol.drift * DRIFT_SPEED * delta));
      patrol.age += delta;
    }
  }

  /** Carries on if the way is clear; otherwise stops, backs or stands out to sea, whichever keeps furthest off. */
  private steer(patrol: Patrol, ahead: SeaPosition[][]) {
    const others = this.patrols.filter((other) => other !== patrol).map((other) => this.position(other.along, other.out));
    let best = -Infinity;
    for (const [way, drift] of [[1, -1], [1, 1], [0, 0], [-1, 0], [0, 1], [-1, 1]]) {
      let closest = Infinity;
      ahead.forEach((ships, step) => {
        const time = step / 2;
        const mine = this.position((patrol.along + way * PATROL_SPEED * time / this.length + 1) % 1,
          Math.max(0, Math.min(FURTHEST_OUT, patrol.out + drift * DRIFT_SPEED * time)));
        for (const ship of [...ships, ...others]) closest = Math.min(closest, Math.hypot(ship.x - mine.x, ship.z - mine.z));
      });
      const score = Math.min(closest, SHIP_SEPARATION);
      if (score > best) { best = score; patrol.way = way; patrol.drift = drift; }
    }
  }

  private position(along: number, out: number): SeaPosition {
    const point = this.ring!.getPointAt(along);
    const radius = Math.hypot(point.x, point.z) || 1;
    return { x: point.x * (1 + out / radius), z: point.z * (1 + out / radius) };
  }
}
