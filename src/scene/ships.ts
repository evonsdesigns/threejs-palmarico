import * as THREE from "three";
import { buildings, type GameSnapshot } from "../logic/game";
import { GRID_TILE_SIZE } from "../logic/grid";
import { createFreighter, setShipLights, setWake } from "./freighter-model";
import { chartSea, wetLine, routeToOpenSea, type SeaChart, type SeaPoint } from "./sea-routes";

type Phase = "arriving" | "moored" | "leaving";

interface Ship {
  model: THREE.Group;
  /** Route in from the open sea to the berth and back out; both run parallel to the dock at the berth. */
  arrival: THREE.Curve<THREE.Vector3>;
  departure: THREE.Curve<THREE.Vector3>;
  arrivalLength: number;
  departureLength: number;
  berth: THREE.Vector3;
  phase: Phase;
  time: number;
  /** Seconds since the ship appeared, driving its gentle rocking. */
  age: number;
  /** Per-ship offset so several ships do not rock in step. */
  sway: number;
}

/** Simulated seconds a freighter stays at the berth. */
export const MOOR_TIME = 4;
/** Cruising speed at sea (world units per simulated second) and the distance over which ships slow to moor or get under way. */
export const CRUISE_SPEED = 45;
const HARBOUR_DISTANCE = 80;
/** Straight run alongside the dock before mooring and after casting off. */
const LEAD_IN = 45;

/** Seconds to sail a route of `length`: cruising, then slowing (cubic ease) over the last stretch. */
export function sailTime(length: number) {
  const slow = Math.min(HARBOUR_DISTANCE, length / 2);
  return (length - slow) / CRUISE_SPEED + 3 * slow / CRUISE_SPEED;
}

/** Distance covered and speed (0–1 of cruise) `time` seconds into an arrival of `length`. */
function arrivalAt(length: number, time: number) {
  const slow = Math.min(HARBOUR_DISTANCE, length / 2);
  const cruise = (length - slow) / CRUISE_SPEED;
  if (time <= cruise) return { distance: time * CRUISE_SPEED, speed: 1 };
  const u = Math.min(1, (time - cruise) / (3 * slow / CRUISE_SPEED));
  return { distance: length - slow + slow * (1 - (1 - u) ** 3), speed: (1 - u) ** 2 };
}

/** Departures mirror arrivals: gathering speed over the first stretch, then cruising. */
function departureAt(length: number, time: number) {
  const slow = Math.min(HARBOUR_DISTANCE, length / 2);
  const gather = 2 * slow / CRUISE_SPEED;
  if (time <= gather) {
    const u = time / gather;
    return { distance: slow * u * u, speed: u };
  }
  return { distance: Math.min(length, slow + (time - gather) * CRUISE_SPEED), speed: 1 };
}

const departureTime = (length: number) => {
  const slow = Math.min(HARBOUR_DISTANCE, length / 2);
  return 2 * slow / CRUISE_SPEED + (length - slow) / CRUISE_SPEED;
};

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
  private readonly isWater: (x: number, z: number) => boolean;
  private readonly extent: number;

  /**
   * `isWater` says whether a world point is water deep enough to sail; `extent` is half the
   * map's width, beyond which everything is open sea.
   */
  constructor(scene: THREE.Scene, isWater: (x: number, z: number) => boolean = () => true, extent = 300) {
    this.scene = scene;
    this.isWater = isWater;
    this.extent = extent;
  }

  /** Sends a ship to every operating Dock when a freighter called this month. */
  sync(state: GameSnapshot) {
    if (state.lastTrade === this.lastTrade) return;
    this.lastTrade = state.lastTrade;
    if (!state.lastTrade?.freighter) return;
    // Chart the sea afresh for each call (the coast changes as the island is built on); the
    // fine chart for narrow inlets is only drawn if some dock needs it.
    const charted = new Map<boolean, SeaChart>();
    const chartAt = (fine: boolean) => {
      if (!charted.has(fine)) charted.set(fine, fine ? chartSea(this.isWater, this.extent + 96, 4, 3) : chartSea(this.isWater, this.extent + 96));
      return charted.get(fine)!;
    };
    state.placed.forEach((building, index) => {
      if (building.type !== "dock" || building.underConstruction || !(state.buildingOperation[index] > 0)) return;
      const rotation = building.rotation ?? 0;
      const front = new THREE.Vector3(Math.sin(rotation * Math.PI / 2), 0, Math.cos(rotation * Math.PI / 2));
      const side = new THREE.Vector3(front.z, 0, -front.x);
      const depth = buildings.find((item) => item.id === "dock")!.tiles[1] * GRID_TILE_SIZE;
      // Ships come alongside: they sail parallel to the shore, tie up beside the dock's sea
      // edge and carry on the same way, so the hull never runs into the pier.
      const berth = new THREE.Vector3(building.x, 0, building.z).addScaledVector(front, depth / 2 + 6);
      const routes = this.routes(chartAt, berth, front, side);
      if (!routes) return;
      const { arrival, departure } = routes;
      const model = this.createShip();
      const ship: Ship = {
        model, arrival, departure, arrivalLength: arrival.getLength(), departureLength: departure.getLength(), berth,
        phase: "arriving", time: 0, age: 0, sway: this.shipCount * 1.7,
      };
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
        const { distance, speed } = arrivalAt(ship.arrivalLength, ship.time);
        this.place(ship, ship.arrival, distance / ship.arrivalLength, speed);
        if (ship.time >= sailTime(ship.arrivalLength)) {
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
        const { distance, speed } = departureAt(ship.departureLength, ship.time);
        this.place(ship, ship.departure, distance / ship.departureLength, speed);
        if (ship.time >= departureTime(ship.departureLength)) {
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
  private place(ship: Ship, path: THREE.Curve<THREE.Vector3>, progress: number, speed: number) {
    const along = Math.max(0, Math.min(1, progress));
    const position = path.getPointAt(along);
    const tangent = path.getTangentAt(Math.min(along, 0.999)).setY(0).normalize();
    const time = ship.age + ship.sway;
    ship.model.position.set(position.x, Math.sin(time * 1.3) * 0.07 - 0.02, position.z);
    ship.model.rotation.set(0, Math.atan2(tangent.x, tangent.z), 0);
    ship.model.rotateZ(Math.sin(time * 0.9) * (0.018 + speed * 0.01));
    ship.model.rotateX(Math.sin(time * 0.7 + 1.1) * 0.01);
    // Near the dock the wake stays small; it reaches full size only out at sea.
    const berth = ship.berth;
    setWake(ship.model, Math.min(speed, Math.hypot(position.x - berth.x, position.z - berth.z) / 60), ship.age);
  }

  /**
   * The way in and out of a berth. Ships come alongside, running parallel to the dock for
   * the last stretch, and carry on the same way when they leave (or turn back the way they
   * came if the coast ahead is closed). Out at sea they follow the shortest open-water lane
   * to the edge of the map. Narrow inlets get a shorter run-in and a finer chart; a dock no
   * lane reaches (a land-locked lagoon) gets no ship rather than one sailing over land.
   */
  private routes(chartAt: (fine: boolean) => SeaChart, berth: THREE.Vector3, front: THREE.Vector3, side: THREE.Vector3) {
    const point = (vector: THREE.Vector3): SeaPoint => ({ x: vector.x, z: vector.z });
    const toVector = (p: SeaPoint) => new THREE.Vector3(p.x, 0, p.z);
    for (const fine of [false, true]) {
      const chart = chartAt(fine);
      for (const run of [LEAD_IN, 30, 18]) {
        // Lead-in directions in order of preference: alongside either way, then straight in from offshore.
        const approaches = [side.clone().negate(), side.clone(), front.clone()];
        const legs = approaches.map((direction) => {
          const end = berth.clone().addScaledVector(direction, run).addScaledVector(front, direction === approaches[2] ? 0 : 2);
          if (!wetLine(chart, point(berth), point(end))) return null;
          const lane = routeToOpenSea(chart, point(end));
          if (!lane) return null;
          // Where the lane joins right beside the lead-in point, skip it so the course has no jog.
          const tidy = lane.length > 2 && Math.hypot(lane[1].x - lane[0].x, lane[1].z - lane[0].z) < 12 ? lane.slice(1) : lane;
          return { direction, run, lane: tidy };
        });
        const inbound = legs.find((leg) => leg !== null);
        if (!inbound) continue;
        // Leave the same way the ship was heading if that side is open, else back the way it came.
        const ahead = inbound.direction === approaches[0] ? legs[1] : inbound.direction === approaches[1] ? legs[0] : null;
        const outbound = ahead ?? inbound;
        const halfway = (leg: NonNullable<typeof inbound>) => berth.clone().addScaledVector(leg.direction, leg.run / 2).addScaledVector(front, leg.direction === approaches[2] ? 0 : 1);
        return {
          arrival: new THREE.CatmullRomCurve3([...[...inbound.lane].reverse().map(toVector), halfway(inbound), berth.clone()], false, "centripetal"),
          departure: new THREE.CatmullRomCurve3([berth.clone(), halfway(outbound), ...outbound.lane.map(toVector)], false, "centripetal"),
        };
      }
    }
    return null;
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
