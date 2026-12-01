import * as THREE from "three";
import { buildings, type GameSnapshot } from "../logic/game";
import { GRID_TILE_SIZE } from "../logic/grid";
import { createFreighter, setShipLights, setWake } from "./freighter-model";

type Phase = "arriving" | "moored" | "leaving";

interface Ship {
  model: THREE.Group;
  /** Curved approach into the berth and departure out of it; both end parallel to the dock. */
  arrival: THREE.CubicBezierCurve3;
  departure: THREE.CubicBezierCurve3;
  phase: Phase;
  time: number;
  /** Seconds since the ship appeared, driving its gentle rocking. */
  age: number;
  /** Per-ship offset so several ships do not rock in step. */
  sway: number;
}

/** Simulated seconds for each leg of a freighter visit. */
export const SAIL_TIME = 9;
export const MOOR_TIME = 4;
const SEA_DISTANCE = 140;
/** Arrival eases out (fast at sea, slowing to a stop at the berth); departure eases in. */
const arriveEase = (t: number) => 1 - (1 - t) ** 3;
const arriveSpeed = (t: number) => (1 - t) ** 2;
const departEase = (t: number) => t * t;
const departSpeed = (t: number) => t;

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
      const berth = new THREE.Vector3(building.x, 0, building.z).addScaledVector(front, depth / 2 + 6);
      const sea = berth.clone().addScaledVector(side, -SEA_DISTANCE).addScaledVector(front, 25);
      const exit = berth.clone().addScaledVector(side, SEA_DISTANCE).addScaledVector(front, 25);
      // The approach swings in from the open sea and straightens out alongside the dock;
      // the departure carries straight on before bearing away from the coast.
      const arrival = new THREE.CubicBezierCurve3(sea, sea.clone().addScaledVector(side, 55),
        berth.clone().addScaledVector(side, -45).addScaledVector(front, 2), berth.clone());
      const departure = new THREE.CubicBezierCurve3(berth.clone(), berth.clone().addScaledVector(side, 45),
        exit.clone().addScaledVector(side, -55), exit);
      const model = this.createShip();
      const ship: Ship = { model, arrival, departure, phase: "arriving", time: 0, age: 0, sway: this.shipCount * 1.7 };
      this.place(ship, arrival, 0, 1);
      setShipLights(model, this.night);
      this.scene.add(model);
      this.ships.push(ship);
    });
  }

  /** `daylight` 1 at noon to 0 at night switches the ships' lights on after dusk. */
  update(delta: number, daylight = 1) {
    this.night = 1 - daylight;
    for (const ship of this.ships) setShipLights(ship.model, this.night);
    for (let index = this.ships.length - 1; index >= 0; index--) {
      const ship = this.ships[index];
      ship.time += delta;
      ship.age += delta;
      if (ship.phase === "arriving") {
        const t = Math.min(1, ship.time / SAIL_TIME);
        this.place(ship, ship.arrival, arriveEase(t), arriveSpeed(t));
        if (t >= 1) {
          ship.phase = "moored";
          ship.time = 0;
        }
      } else if (ship.phase === "moored") {
        this.place(ship, ship.departure, 0, 0);
        if (ship.time >= MOOR_TIME) {
          ship.phase = "leaving";
          ship.time = 0;
        }
      } else {
        const t = Math.min(1, ship.time / SAIL_TIME);
        this.place(ship, ship.departure, departEase(t), departSpeed(t));
        if (t >= 1) {
          this.scene.remove(ship.model);
          this.ships.splice(index, 1);
        }
      }
    }
  }

  /**
   * Puts a ship at `progress` along a path, heading along it, with a slow roll, pitch and
   * bob on the swell; `speed` 0–1 sets the wake and leans the ship a touch more under way.
   */
  private place(ship: Ship, path: THREE.CubicBezierCurve3, progress: number, speed: number) {
    const position = path.getPoint(progress);
    const tangent = path.getTangent(Math.min(progress, 0.999)).setY(0).normalize();
    const time = ship.age + ship.sway;
    ship.model.position.set(position.x, Math.sin(time * 1.3) * 0.07 - 0.02, position.z);
    ship.model.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0);
    ship.model.rotateZ(Math.sin(time * 0.9) * (0.018 + speed * 0.01));
    ship.model.rotateX(Math.sin(time * 0.7 + 1.1) * 0.01);
    // Near the dock the wake stays small; it reaches full size only out at sea.
    const berth = ship.arrival.v3;
    setWake(ship.model, Math.min(speed, Math.hypot(position.x - berth.x, position.z - berth.z) / 60), ship.age);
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
