import * as THREE from "three";
import { buildingEffects } from "../logic/building-effects";
import type { GameSnapshot } from "../logic/game";
import { factoryPollution } from "../logic/neighborhood";
import { siteYield } from "../logic/resources";
import { currentMonthIndex } from "../logic/edicts";

/** Seconds a puff lives, puffs per second at full operation, and the pool size. */
const LIFE = 6;
const RATE = 1.6;
const POOL = 260;

interface Puff {
  sprite: THREE.Sprite;
  age: number;
  velocity: THREE.Vector3;
  size: number;
}

/** A soft round puff, shared by every sprite. */
function puffTexture(): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const context = canvas.getContext("2d")!;
  const gradient = context.createRadialGradient(32, 32, 2, 32, 32, 31);
  gradient.addColorStop(0, "rgba(255,255,255,0.9)");
  gradient.addColorStop(0.5, "rgba(255,255,255,0.45)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

/** Whether a building type puts smoke in the air while it works. */
export function smokes(type: GameSnapshot["placed"][number]["type"]): boolean {
  return Boolean(factoryPollution[type] || buildingEffects[type].pollution);
}

/**
 * Grey smoke drifting from working factories, power plants, mines and logging camps,
 * thicker the more fully staffed they are. Idle or unfinished buildings stay clear, as
 * do mines without ore and camps without timber.
 */
export class Smoke {
  private readonly puffs: Puff[] = [];
  private readonly free: Puff[] = [];
  private readonly credit = new Map<number, number>();
  private readonly tops = new WeakMap<THREE.Object3D, THREE.Vector3>();
  private readonly texture = puffTexture();
  private readonly wind = new THREE.Vector3(0.9, 0, 0.5);
  /** Blows smoke toward this bearing (radians). */
  setWind(bearing: number) { this.wind.set(Math.cos(bearing), 0, Math.sin(bearing)); }
  /** Off in the performance preset: no new puffs, and existing ones fade out. */
  enabled = true;

  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    for (let i = 0; i < POOL; i++) {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, color: 0x9a9a96, transparent: true, opacity: 0, depthWrite: false }));
      sprite.visible = false;
      scene.add(sprite);
      this.free.push({ sprite, age: 0, velocity: new THREE.Vector3(), size: 1 });
    }
  }

  /** Emits from each working polluter and moves existing puffs; `daylight` dims smoke at night. */
  update(delta: number, state: GameSnapshot, models: readonly (THREE.Object3D | undefined)[], daylight = 1) {
    if (this.enabled) state.placed.forEach((building, index) => {
      const model = models[index];
      const operation = state.buildingOperation[index] ?? 0;
      if (!model || building.underConstruction || !(operation > 0) || !smokes(building.type)
        || siteYield(building, currentMonthIndex(state)) === 0) return;
      const credit = (this.credit.get(building.id) ?? Math.random()) + delta * RATE * Math.min(1, operation);
      let count = Math.floor(credit);
      this.credit.set(building.id, credit - count);
      while (count-- > 0) this.emit(this.top(model), building.type === "electric-power-plant" ? 1.4 : 1);
    });
    const shade = 0.45 + daylight * 0.55;
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const puff = this.puffs[i];
      puff.age += delta;
      const t = puff.age / LIFE;
      if (t >= 1) {
        puff.sprite.visible = false;
        this.free.push(puff);
        this.puffs.splice(i, 1);
        continue;
      }
      puff.sprite.position.addScaledVector(puff.velocity, delta).addScaledVector(this.wind, delta * t * 1.5);
      puff.velocity.y *= 1 - delta * 0.25;
      const scale = puff.size * (1 + t * 3.5);
      puff.sprite.scale.set(scale, scale, scale);
      const material = puff.sprite.material;
      material.opacity = (t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88) * 0.55;
      material.color.setScalar(0.6 * shade);
    }
  }

  get count() {
    return this.puffs.length;
  }

  private emit(origin: THREE.Vector3, size: number) {
    const puff = this.free.pop();
    if (!puff) return;
    puff.age = 0;
    puff.size = size * (0.9 + Math.random() * 0.5);
    puff.velocity.set((Math.random() - 0.5) * 0.4, 1.4 + Math.random() * 0.6, (Math.random() - 0.5) * 0.4);
    puff.sprite.position.copy(origin).add(new THREE.Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6));
    puff.sprite.visible = true;
    this.puffs.push(puff);
  }

  /** The top of a building's model, where smoke leaves it (measured once per model). */
  private top(model: THREE.Object3D) {
    let top = this.tops.get(model);
    if (!top) {
      const box = new THREE.Box3().setFromObject(model);
      const center = box.getCenter(new THREE.Vector3());
      top = new THREE.Vector3(center.x, box.max.y + 0.2, center.z);
      this.tops.set(model, top);
    }
    return top;
  }

  dispose() {
    for (const puff of [...this.puffs, ...this.free]) {
      this.scene.remove(puff.sprite);
      puff.sprite.material.dispose();
    }
    this.texture?.dispose();
  }
}
