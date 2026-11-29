import * as THREE from "three";
import { buildings, type GameSnapshot } from "../logic/game";
import { GRID_TILE_SIZE } from "../logic/grid";

type Phase = "arriving" | "moored" | "leaving";

interface Ship {
  model: THREE.Group;
  sea: THREE.Vector3;
  berth: THREE.Vector3;
  phase: Phase;
  time: number;
}

/** Simulated seconds for each leg of a freighter visit. */
const SAIL_TIME = 6;
const MOOR_TIME = 4;
const SEA_DISTANCE = 140;

/**
 * Freighters that sail to each operating Dock when one calls, wait at the berth while
 * cargo is loaded and sail away. Visual only: the sale is settled in the monthly step.
 */
export class Freighters {
  private readonly ships: Ship[] = [];
  private lastTrade: GameSnapshot["lastTrade"] = null;
  private readonly hull = new THREE.MeshStandardMaterial({ color: 0x3a2b2b, roughness: 0.7 });
  private readonly deck = new THREE.MeshStandardMaterial({ color: 0x8c7a5c, roughness: 0.9 });
  private readonly cabin = new THREE.MeshStandardMaterial({ color: 0xe6e0d0, roughness: 0.6 });
  private readonly stack = new THREE.MeshStandardMaterial({ color: 0xa8352b });
  private readonly containers = [0x3f6e8c, 0xb7602f, 0x5f7f45, 0x9a8a3a].map((color) => new THREE.MeshStandardMaterial({ color }));

  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /** Sends a ship to every operating Dock when a freighter called this month. */
  sync(state: GameSnapshot) {
    if (state.lastTrade === this.lastTrade) return;
    this.lastTrade = state.lastTrade;
    if (!state.lastTrade?.freighter) return;
    state.placed.forEach((building, index) => {
      if (building.type !== "dock" || building.underConstruction || !(state.buildingOperation[index] > 0)) return;
      const rotation = building.rotation ?? 0;
      const front = new THREE.Vector3(Math.sin(rotation * Math.PI / 2), 0, Math.cos(rotation * Math.PI / 2));
      const side = new THREE.Vector3(front.z, 0, -front.x);
      const depth = buildings.find((item) => item.id === "dock")!.tiles[1] * GRID_TILE_SIZE;
      const berth = new THREE.Vector3(building.x, 0, building.z).addScaledVector(front, depth / 2 + 5);
      const sea = berth.clone().addScaledVector(front, SEA_DISTANCE).addScaledVector(side, 30);
      const model = this.createShip();
      model.position.copy(sea);
      model.lookAt(berth);
      this.scene.add(model);
      this.ships.push({ model, sea, berth, phase: "arriving", time: 0 });
    });
  }

  update(delta: number) {
    for (let index = this.ships.length - 1; index >= 0; index--) {
      const ship = this.ships[index];
      ship.time += delta;
      const ease = (t: number) => t * t * (3 - 2 * t);
      if (ship.phase === "arriving") {
        const t = Math.min(1, ship.time / SAIL_TIME);
        ship.model.position.lerpVectors(ship.sea, ship.berth, ease(t));
        if (t >= 1) { ship.phase = "moored"; ship.time = 0; }
      } else if (ship.phase === "moored") {
        ship.model.position.y = Math.sin(ship.time * 1.5) * 0.05;
        if (ship.time >= MOOR_TIME) {
          ship.phase = "leaving";
          ship.time = 0;
          ship.model.lookAt(ship.sea);
        }
      } else {
        const t = Math.min(1, ship.time / SAIL_TIME);
        ship.model.position.lerpVectors(ship.berth, ship.sea, ease(t));
        if (t >= 1) {
          this.scene.remove(ship.model);
          this.ships.splice(index, 1);
        }
      }
    }
  }

  /** Removes every ship after loading a save; the loaded month's visit is not replayed. */
  clear(state: GameSnapshot) {
    for (const ship of this.ships) this.scene.remove(ship.model);
    this.ships.length = 0;
    this.lastTrade = state.lastTrade;
  }

  get count() {
    return this.ships.length;
  }

  /** A small coastal freighter, bow along +z so lookAt points it forward. */
  private createShip() {
    const ship = new THREE.Group();
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      ship.add(mesh);
      return mesh;
    };
    add(new THREE.BoxGeometry(5, 1.6, 16), this.hull, 0, 0.3, 0);
    const bow = add(new THREE.CylinderGeometry(0, 2.5, 4, 4, 1), this.hull, 0, 0.3, 9.6);
    bow.rotation.set(Math.PI / 2, Math.PI / 4, 0);
    bow.scale.set(1.4, 1, 0.45);
    add(new THREE.BoxGeometry(4.6, 0.15, 15.6), this.deck, 0, 1.15, 0);
    add(new THREE.BoxGeometry(3.6, 2.4, 3), this.cabin, 0, 2.4, -5.6);
    add(new THREE.CylinderGeometry(0.45, 0.5, 1.8, 10), this.stack, 0, 4.4, -6.2);
    for (let row = 0; row < 3; row++) {
      for (const x of [-1.1, 1.1]) add(new THREE.BoxGeometry(2, 1.3, 2.6), this.containers[(row * 2 + (x > 0 ? 1 : 0)) % 4], x, 1.9, -1.4 + row * 3);
    }
    return ship;
  }
}
