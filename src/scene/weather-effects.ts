import * as THREE from "three";
import type { GameSnapshot } from "../logic/game";
import { currentMonthIndex } from "../logic/edicts";
import { currentWeather, type WeatherKind } from "../logic/weather";
import { treeWind } from "./palms";
import { crowdLayer } from "./crowd";

/** How hard it rains, how dark the clouds are, how strong the wind is and how parched the land, each 0–1. */
export interface WeatherLevels { rain: number; cloud: number; wind: number; drought: number }
const fair: WeatherLevels = { rain: 0, cloud: 0, wind: 0, drought: 0 };
const levels: Record<WeatherKind, WeatherLevels> = {
  rain: { rain: 0.45, cloud: 0.4, wind: 0.12, drought: 0 },
  storm: { rain: 0.8, cloud: 0.7, wind: 0.55, drought: 0 },
  hurricane: { rain: 1, cloud: 0.95, wind: 1, drought: 0 },
  drought: { rain: 0, cloud: 0, wind: 0, drought: 1 },
};

const DROPS = 2600;
/** Seconds for the sky to change. */
const CHANGE = 2.5;
const LIGHTNING_EVERY = 7;

/** What the sky should be like, with a coming hurricane already clouding over. */
export function weatherLevels(state: Pick<GameSnapshot, "weather" | "year" | "month">): WeatherLevels {
  const month = currentMonthIndex(state);
  const weather = currentWeather(state, month);
  if (!weather) return state.weather && month < state.weather.startsAt ? { ...fair, cloud: 0.3, wind: 0.2 } : fair;
  // Storms build in their first month and do their worst in the second.
  const building = (weather.kind === "storm" || weather.kind === "hurricane") && !weather.struck;
  const full = levels[weather.kind];
  return building ? { rain: full.rain * 0.7, cloud: full.cloud * 0.85, wind: full.wind * 0.7, drought: 0 } : full;
}

/** Rain over the view, lightning, and the wind in the trees. Light, sea and ground follow `now`. */
export class WeatherEffects {
  readonly now: WeatherLevels = { ...fair };
  /** 0–1 while lightning lights the sky. */
  flash = 0;
  private readonly rain: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly seeds: Float32Array;
  private fallen = 0;
  private nextFlash = LIGHTNING_EVERY;
  private flashAge = Infinity;
  private readonly calm = typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;

  constructor(scene: THREE.Scene) {
    this.seeds = Float32Array.from({ length: DROPS * 3 }, () => Math.random());
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(new Float32Array(DROPS * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.rain = new THREE.LineSegments(geometry, new THREE.LineBasicMaterial({ color: 0xc9dbe6, transparent: true, opacity: 0, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.rain.renderOrder = 3;
    this.rain.visible = false;
    scene.add(this.rain);
  }

  /** `delta` is zero while the game is paused, which stops the rain in the air; `reach` is how far the view extends. */
  update(state: GameSnapshot, elapsed: number, delta: number, target: { x: number; y: number; z: number }, reach: number, bearing: number) {
    const aim = weatherLevels(state);
    const step = elapsed / CHANGE;
    for (const key of Object.keys(aim) as (keyof WeatherLevels)[]) {
      this.now[key] += Math.max(-step, Math.min(step, aim[key] - this.now[key]));
    }
    treeWind.time.value += delta;
    treeWind.strength.value = this.now.wind;
    treeWind.direction.value.set(Math.cos(bearing), Math.sin(bearing));
    this.lightning(delta);
    this.rain.visible = this.now.rain > 0.02;
    if (this.rain.visible) this.fall(delta, target, reach, bearing);
  }

  private lightning(delta: number) {
    this.flashAge += delta;
    if (this.now.cloud > 0.6 && !this.calm) {
      this.nextFlash -= delta;
      if (this.nextFlash <= 0) { this.nextFlash = LIGHTNING_EVERY * (0.6 + Math.random()); this.flashAge = 0; }
    }
    // One soft flash that fades over a third of a second.
    this.flash = Math.max(0, 1 - this.flashAge / 0.35) ** 2;
  }

  private fall(delta: number, target: { x: number; y: number; z: number }, reach: number, bearing: number) {
    const size = reach * 2.4;
    const height = reach * 1.6;
    // Drops are drawn larger from further out, so rain looks the same at any zoom.
    const scale = reach / 60;
    this.fallen += delta * 75 * scale;
    const slant = 0.12 + this.now.wind * 0.75;
    const lean = { x: Math.cos(bearing) * slant, z: Math.sin(bearing) * slant };
    const length = (1.6 + this.now.wind) * scale;
    const count = Math.round(DROPS * Math.min(1, 0.25 + this.now.rain * 0.75));
    const position = this.rain.geometry.getAttribute("position") as THREE.BufferAttribute;
    const array = position.array as Float32Array;
    const wrap = (value: number, span: number) => ((value % span) + span) % span;
    for (let drop = 0; drop < count; drop++) {
      const down = wrap(this.seeds[drop * 3 + 1] * height + this.fallen, height);
      const y = target.y + height * 0.8 - down;
      const x = target.x - size / 2 + wrap(this.seeds[drop * 3] * size + lean.x * down - target.x, size);
      const z = target.z - size / 2 + wrap(this.seeds[drop * 3 + 2] * size + lean.z * down - target.z, size);
      array.set([x, y, z, x - lean.x * length, y + length, z - lean.z * length], drop * 6);
    }
    position.needsUpdate = true;
    this.rain.geometry.setDrawRange(0, count * 2);
    this.rain.material.opacity = 0.15 + this.now.rain * 0.3;
  }
}

const tarpCloth = new THREE.MeshStandardMaterial({ color: 0x3f6f9e, roughness: 0.8, side: THREE.DoubleSide });
const plank = new THREE.MeshStandardMaterial({ color: 0x7b5b3c, roughness: 0.95 });
const down = new THREE.Vector3(0, -1, 0);

/** Lays tarpaulins over a storm-damaged roof and strews the ground with boards, or clears them away. */
export function setStormDamage(model: THREE.Object3D, damaged: boolean, width: number, depth: number) {
  const old = model.getObjectByName("storm-damage");
  if (old) {
    model.remove(old);
    old.traverse((child) => { if (child instanceof THREE.Mesh) child.geometry.dispose(); });
  }
  model.userData.stormDamage = damaged;
  if (!damaged) return;
  model.updateMatrixWorld(true);
  const group = new THREE.Group();
  group.name = "storm-damage";
  const inverse = model.matrixWorld.clone().invert();
  const ray = new THREE.Raycaster();
  // Buildings drawn in batches keep their own parts on this layer.
  ray.layers.enable(crowdLayer);
  const span = Math.min(width, depth);
  /** The topmost part of the building at this spot. */
  const surface = (x: number, z: number) => {
    ray.set(new THREE.Vector3(x, 200, z).applyMatrix4(model.matrixWorld), down);
    return ray.intersectObject(model, true).find((entry) => entry.object instanceof THREE.Mesh && entry.object.visible);
  };
  // Try spots all over the lot, since a building need not stand in the middle of it.
  const tarps: THREE.Vector3[] = [];
  for (let spot = 0; spot < 25 && tarps.length < 3; spot++) {
    const cell = spot * 7 % 25;
    const hit = surface(((cell % 5) - 2) * 0.17 * width, (Math.floor(cell / 5) - 2) * 0.17 * depth);
    if (!hit?.face) continue;
    const point = hit.point.clone().applyMatrix4(inverse);
    if (point.y < 1.2 || tarps.some((other) => other.distanceTo(point) < span * 0.26)) continue;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).transformDirection(inverse);
    // Railings, walls and masts hold no tarpaulin.
    if (Math.abs(normal.y) < 0.5) continue;
    if (normal.y < 0) normal.negate();
    const tarp = new THREE.Mesh(new THREE.BoxGeometry(Math.min(2, span * 0.24), 0.06, Math.min(1.6, span * 0.19)), tarpCloth);
    tarp.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.3 + tarps.length * 1.1));
    tarp.position.copy(point).addScaledVector(normal, 0.12);
    tarps.push(point);
    group.add(tarp);
  }
  for (let index = 0; index < 7; index++) {
    const board = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 0.22), plank);
    const side = index % 2 ? 1 : -1;
    const along = ((index * 0.37) % 1 - 0.5) * 0.85;
    const x = index < 4 ? along * width : side * (width / 2 - 0.7);
    const z = index < 4 ? side * (depth / 2 - 0.7) : along * depth;
    const paving = surface(x, z)?.point.clone().applyMatrix4(inverse).y ?? 0;
    if (paving > 1) continue;
    board.position.set(x, Math.max(0, paving) + 0.08, z);
    board.rotation.set(0, index * 1.9, 0.05);
    group.add(board);
  }
  model.add(group);
  group.traverse((child) => { if (child instanceof THREE.Mesh) child.castShadow = child.receiveShadow = true; });
}
