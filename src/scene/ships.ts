import * as THREE from "three";
import { buildings, type GameSnapshot } from "../logic/game";
import { GRID_TILE_SIZE } from "../logic/grid";
import { createFreighter, setShipLights, setUnderWay } from "./freighter-model";

type Phase = "arriving" | "moored" | "leaving";

interface Ship {
  model: THREE.Group;
  sea: THREE.Vector3;
  berth: THREE.Vector3;
  /** Where the ship heads after loading: onward along the coast, never back through the dock. */
  exit: THREE.Vector3;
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
  private night = 0;
  private shipCount = 0;
  private lastTrade: GameSnapshot["lastTrade"] = null;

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
      // Ships come alongside: they sail parallel to the shore, tie up beside the dock's sea
      // edge and carry on the same way, so the hull never runs into the pier.
      const berth = new THREE.Vector3(building.x, 0, building.z).addScaledVector(front, depth / 2 + 3.8);
      const sea = berth.clone().addScaledVector(side, -SEA_DISTANCE).addScaledVector(front, 25);
      const exit = berth.clone().addScaledVector(side, SEA_DISTANCE).addScaledVector(front, 25);
      const model = this.createShip();
      model.position.copy(sea);
      model.lookAt(berth);
      setUnderWay(model, true);
      setShipLights(model, this.night);
      this.scene.add(model);
      this.ships.push({ model, sea, berth, exit, phase: "arriving", time: 0 });
    });
  }

  /** `daylight` 1 at noon to 0 at night switches the ships' lights on after dusk. */
  update(delta: number, daylight = 1) {
    this.night = 1 - daylight;
    for (const ship of this.ships) setShipLights(ship.model, this.night);
    for (let index = this.ships.length - 1; index >= 0; index--) {
      const ship = this.ships[index];
      ship.time += delta;
      const ease = (t: number) => t * t * (3 - 2 * t);
      if (ship.phase === "arriving") {
        const t = Math.min(1, ship.time / SAIL_TIME);
        ship.model.position.lerpVectors(ship.sea, ship.berth, ease(t));
        if (t >= 1) {
          ship.phase = "moored";
          ship.time = 0;
          setUnderWay(ship.model, false);
          // Swing parallel to the dock while loading.
          ship.model.lookAt(ship.exit.clone().setY(ship.model.position.y));
        }
      } else if (ship.phase === "moored") {
        ship.model.position.y = Math.sin(ship.time * 1.5) * 0.05;
        if (ship.time >= MOOR_TIME) {
          ship.phase = "leaving";
          ship.time = 0;
          setUnderWay(ship.model, true);
          ship.model.lookAt(ship.exit);
        }
      } else {
        const t = Math.min(1, ship.time / SAIL_TIME);
        ship.model.position.lerpVectors(ship.berth, ship.exit, ease(t));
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

  /** An original container feeder (see freighter-model.ts); each ship's cargo differs. */
  private createShip() {
    return createFreighter(++this.shipCount);
  }
}
