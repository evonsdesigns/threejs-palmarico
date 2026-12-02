import * as THREE from "three";
import { buildings, type GameSnapshot } from "../logic/game";
import { GRID_TILE_SIZE } from "../logic/grid";
import { createFreighter, setShipLights, setWake } from "./freighter-model";
import { chartSea, corridor, routeToOpenSea, type SeaChart, type SeaPoint } from "./sea-routes";

interface Ship {
  model: THREE.Group;
  /** Route in from the open sea to the berth and back out; both run parallel to the dock at the berth. */
  arrival: THREE.Curve<THREE.Vector3>;
  departure: THREE.Curve<THREE.Vector3>;
  arrivalLength: number;
  departureLength: number;
  berth: THREE.Vector3;
  /** Where only one side of the dock is open: backing out, then turning round before sailing off. */
  turn?: Turn;
  /**
   * Seconds into the visit: negative while the ship is held back out at sea so it never
   * meets another ship, then arriving, moored for MOOR_TIME and leaving.
   */
  clock: number;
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
/** Half the freighter's beam plus a little water, and half its length. */
const HULL_HALF_WIDTH = 3.5;
const HULL_HALF_LENGTH = 13;
/** Sea bed depth for open-sea lanes, and the most the hull may draw alongside the dock. */
const DEEP_WATER = -1.5;
const AFLOAT = -0.4;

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

/**
 * Leaving the way it came: the ship backs out along its run-in (astern, still facing the
 * dock's closed side), pivots slowly in open water, then sails off bow first.
 */
interface Turn {
  astern: THREE.Curve<THREE.Vector3>;
  asternTime: number;
  pivot: THREE.Vector3;
  /** Headings (radians, atan2(x, z)) before and after the pivot, and how long it takes. */
  from: number;
  to: number;
  pivotTime: number;
}
/** Backing out is slow, and ships pivot at this rate (radians per second). */
const ASTERN_SPEED = 7;
const PIVOT_RATE = 0.45;

/** A rectangle the hull must not enter: centred at (x, z), extending along `front` and `side`. */
interface Obstacle { x: number; z: number; front: THREE.Vector3; side: THREE.Vector3; halfDepth: number; halfWidth: number }

function insideObstacle(box: Obstacle, x: number, z: number) {
  const dx = x - box.x;
  const dz = z - box.z;
  return Math.abs(dx * box.front.x + dz * box.front.z) < box.halfDepth && Math.abs(dx * box.side.x + dz * box.side.z) < box.halfWidth;
}

/** A ship's place on its visit: where it is, which way it faces and how fast (0–1) it goes. */
interface Pose { position: THREE.Vector3; heading: THREE.Vector3; speed: number }

/** Two hulls are kept at least this far apart, measured between the circles that cover them. */
const SHIP_SEPARATION = 3;
/** Circles along the keel (offset, radius) that together cover a hull. */
const hullCircles = [-8.5, 0, 8.5];
const HULL_CIRCLE_RADIUS = 4.6;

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
  private readonly groundAt: (x: number, z: number) => number;
  private readonly extent: number;

  /**
   * `groundAt` is the sea bed or land height at a world point (0 is the waterline); `extent`
   * is half the map's width, beyond which everything is open sea. Lanes at sea keep to deep
   * water; alongside the dock the hull only needs to stay afloat, clear of any land.
   */
  constructor(scene: THREE.Scene, groundAt: (x: number, z: number) => number, extent: number) {
    this.scene = scene;
    this.groundAt = groundAt;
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
      const deep = (x: number, z: number) => this.groundAt(x, z) < DEEP_WATER;
      if (!charted.has(fine)) charted.set(fine, fine ? chartSea(deep, this.extent + 96, 4, 3) : chartSea(deep, this.extent + 96));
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
      // Moor 6 units off the dock's sea edge, or a little further out where the shore is
      // too close for the whole hull to lie alongside in deep water.
      let routes: ReturnType<Freighters["routes"]> = null;
      let berth = new THREE.Vector3();
      const width = buildings.find((item) => item.id === "dock")!.tiles[0] * GRID_TILE_SIZE;
      // The dock (warehouse and pier) is an obstacle the hull must keep clear of, with a little water to spare.
      const dock: Obstacle = { x: building.x, z: building.z, front, side, halfDepth: depth / 2 + 0.8, halfWidth: width / 2 + 0.8 };
      for (let gap = 6; gap <= 18 && !routes; gap += 3) {
        berth = new THREE.Vector3(building.x, 0, building.z).addScaledVector(front, depth / 2 + gap);
        routes = this.routes(chartAt, berth, front, side, dock);
      }
      if (!routes) return;
      const { arrival, departure, turn } = routes;
      const plan = { arrival, departure, turn, arrivalLength: arrival.getLength(), departureLength: departure.getLength() };
      // Hold the ship out at sea until its whole visit, in and out, keeps clear of every other ship.
      const delay = this.clearDelay(plan);
      if (delay === null) return;
      const model = this.createShip();
      const ship: Ship = { model, ...plan, berth, clock: -delay, age: 0, sway: this.shipCount * 1.7 };
      this.show(ship);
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
      ship.clock += delta;
      if (ship.clock >= 0) ship.age += delta;
      if (ship.clock > visitLength(ship)) {
        this.scene.remove(ship.model);
        this.ships.splice(index, 1);
        continue;
      }
      this.show(ship);
    }
  }

  /** Moves the model to where the ship is on its visit; hidden while it waits out at sea. */
  private show(ship: Ship) {
    const pose = poseAt(ship, ship.clock);
    ship.model.visible = pose !== null;
    if (!pose) return;
    const { position, heading, speed } = pose;
    const time = ship.age + ship.sway;
    ship.model.position.set(position.x, Math.sin(time * 1.3) * 0.07 - 0.02, position.z);
    ship.model.rotation.set(0, Math.atan2(heading.x, heading.z), 0);
    ship.model.rotateZ(Math.sin(time * 0.9) * (0.018 + speed * 0.01));
    ship.model.rotateX(Math.sin(time * 0.7 + 1.1) * 0.01);
    // Near the dock the wake stays small; it reaches full size only out at sea.
    setWake(ship.model, Math.min(speed, Math.hypot(position.x - ship.berth.x, position.z - ship.berth.z) / 60), ship.age);
  }

  /**
   * The shortest wait (seconds, in steps) before a ship can start a visit without its hull
   * ever coming near another ship's, moored or under way; null if it would wait too long.
   */
  private clearDelay(plan: Visit): number | null {
    const length = visitLength(plan);
    const others = this.ships.map((ship) => ({ ship, end: visitLength(ship) }));
    for (let delay = 0; delay <= 240; delay += 3) {
      let clear = true;
      for (let time = 0; time <= length && clear; time += 0.25) {
        const mine = poseAt(plan, time);
        if (!mine) continue;
        for (const { ship, end } of others) {
          const theirs = ship.clock + delay + time;
          if (theirs < 0 || theirs > end) continue;
          const pose = poseAt(ship, theirs);
          if (pose && hullsMeet(mine, pose)) { clear = false; break; }
        }
      }
      if (clear) return delay;
    }
    return null;
  }

  /**
   * The way in and out of a berth. Ships always come alongside: the last stretch runs
   * exactly along the berth line so the hull lies parallel to the dock, and they leave
   * carrying on the same way, so a ship never spins round at the quay. Out at sea they
   * follow the shortest open-water lane to the edge of the map. Every candidate course is
   * sailed in advance with the whole hull outline and thrown out if any of it would cross
   * land or the dock itself. Narrow inlets get shorter run-ins and a finer chart; a dock no
   * course reaches gets no ship rather than one that runs into something.
   */
  private routes(chartAt: (fine: boolean) => SeaChart, berth: THREE.Vector3, front: THREE.Vector3, side: THREE.Vector3, dock: Obstacle): { arrival: THREE.Curve<THREE.Vector3>; departure: THREE.Curve<THREE.Vector3>; turn?: Turn } | null {
    const point = (vector: THREE.Vector3): SeaPoint => ({ x: vector.x, z: vector.z });
    const toVector = (p: SeaPoint) => new THREE.Vector3(p.x, 0, p.z);
    const afloat = (x: number, z: number) => this.groundAt(x, z) < AFLOAT;
    // Ships approach along the dock from either side (arriving heading +side or -side).
    const approaches = [side.clone().negate(), side.clone()];
    type Leg = { approach: number; run: number; offset: number; lane: SeaPoint[] };
    const legs: Leg[] = [];
    for (const fine of [false, true]) {
      // Runs may angle in from offshore (`offset`) so the ship straightens out gradually.
      for (const [run, offset] of [[LEAD_IN, 2], [LEAD_IN, 14], [60, 26], [30, 2], [30, 12], [18, 2]]) {
        approaches.forEach((direction, approach) => {
          const end = berth.clone().addScaledVector(direction, run).addScaledVector(front, offset);
          if (!corridor(afloat, point(berth), point(berth.clone().addScaledVector(direction, run)), HULL_HALF_WIDTH, HULL_HALF_LENGTH)) return;
          const lane = routeToOpenSea(chartAt(fine), point(end));
          if (!lane) return;
          // Where the lane joins right beside the run's end, skip that point so the course has no jog.
          legs.push({ approach, run, offset, lane: lane.length > 2 && Math.hypot(lane[1].x - lane[0].x, lane[1].z - lane[0].z) < 12 ? lane.slice(1) : lane });
        });
      }
      // The fine chart is only drawn when the coarse one gives no way in.
      if (legs.length) break;
    }
    // The run straightens out onto the berth line by its middle and stays on it to the berth.
    const run = (leg: Leg) => [
      berth.clone().addScaledVector(approaches[leg.approach], leg.run * 0.7).addScaledVector(front, leg.offset * 0.35),
      berth.clone().addScaledVector(approaches[leg.approach], leg.run * 0.4),
      berth.clone().addScaledVector(approaches[leg.approach], leg.run * 0.15),
    ];
    const arrivalOf = (leg: Leg) => new THREE.CatmullRomCurve3([...[...leg.lane].reverse().map(toVector), ...run(leg), berth.clone()], false, "centripetal");
    const departureOf = (leg: Leg) => new THREE.CatmullRomCurve3([berth.clone(), ...run(leg).reverse(), ...leg.lane.map(toVector)], false, "centripetal");
    // Arrive from one side, leave out the other, so the ship keeps its heading at the quay.
    const arrivals = legs.map((leg) => ({ leg, arrival: arrivalOf(leg) })).filter(({ arrival }) => this.hullClear(arrival, afloat, dock));
    for (const { leg: inbound, arrival } of arrivals) {
      for (const outbound of legs.filter((leg) => leg.approach !== inbound.approach)) {
        const departure = departureOf(outbound);
        if (this.hullClear(departure, afloat, dock)) return { arrival, departure };
      }
    }
    // Only one side open: back out along the run, turn round where there is room, sail off.
    for (const { leg: inbound, arrival } of arrivals) {
      for (const outbound of legs.filter((leg) => leg.approach === inbound.approach)) {
        const pivot = berth.clone().addScaledVector(approaches[outbound.approach], outbound.run).addScaledVector(front, outbound.offset);
        if (!this.turningRoom(pivot, afloat, dock)) continue;
        const astern = new THREE.CatmullRomCurve3([berth.clone(), ...run(outbound).reverse(), pivot.clone()], false, "centripetal");
        if (!this.hullClear(astern, afloat, dock)) continue;
        const lane = outbound.lane.map(toVector).filter((p, i) => i > 0 || p.distanceTo(pivot) > 1);
        const departure = new THREE.CatmullRomCurve3([pivot.clone(), ...lane], false, "centripetal");
        if (!this.hullClear(departure, afloat, dock)) continue;
        const angle = (v: THREE.Vector3) => Math.atan2(v.x, v.z);
        const from = angle(astern.getTangentAt(0.999).negate());
        let to = angle(departure.getTangentAt(0));
        // Turn the short way round.
        while (to - from > Math.PI) to -= Math.PI * 2;
        while (to - from < -Math.PI) to += Math.PI * 2;
        const asternLength = astern.getLength();
        const turn: Turn = { astern, asternTime: asternLength / ASTERN_SPEED + 2, pivot, from, to, pivotTime: Math.abs(to - from) / PIVOT_RATE + 1 };
        return { arrival, departure, turn };
      }
    }
    return null;
  }

  /** Whether a hull can swing right round at `pivot`: water all within its length, clear of the dock. */
  private turningRoom(pivot: THREE.Vector3, afloat: (x: number, z: number) => boolean, dock: Obstacle) {
    const reach = HULL_HALF_LENGTH + 1;
    for (let r = 0; r <= reach; r += reach / 4) {
      for (let i = 0; i < 24; i++) {
        const x = pivot.x + Math.cos(i * Math.PI / 12) * r;
        const z = pivot.z + Math.sin(i * Math.PI / 12) * r;
        if (!afloat(x, z) || insideObstacle(dock, x, z)) return false;
      }
    }
    return true;
  }

  /**
   * Whether the whole hull stays afloat and off the dock at every pose along a course,
   * sampled every unit or so.
   */
  private hullClear(course: THREE.Curve<THREE.Vector3>, afloat: (x: number, z: number) => boolean, dock: Obstacle) {
    const length = course.getLength();
    const steps = Math.max(2, Math.ceil(length / 1.5));
    const outline: [number, number][] = [];
    for (let along = -HULL_HALF_LENGTH; along <= HULL_HALF_LENGTH; along += 2.6) {
      for (const across of [-HULL_HALF_WIDTH, 0, HULL_HALF_WIDTH]) outline.push([across, along]);
    }
    for (let i = 0; i <= steps; i++) {
      const at = Math.min(i / steps, 1);
      const position = course.getPointAt(at);
      const tangent = course.getTangentAt(Math.min(at, 0.999)).setY(0).normalize();
      for (const [across, along] of outline) {
        const x = position.x + tangent.x * along + tangent.z * across;
        const z = position.z + tangent.z * along - tangent.x * across;
        if (!afloat(x, z) || insideObstacle(dock, x, z)) return false;
      }
    }
    return true;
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

type Visit = Pick<Ship, "arrival" | "departure" | "arrivalLength" | "departureLength" | "turn">;

/** Seconds from the start of a visit until the ship has sailed off the map. */
function visitLength(ship: Visit) {
  return sailTime(ship.arrivalLength) + MOOR_TIME + (ship.turn ? ship.turn.asternTime + ship.turn.pivotTime : 0) + departureTime(ship.departureLength);
}

/** Where a ship is `clock` seconds into its visit, or null before it sets off or after it has gone. */
function poseAt(ship: Visit, clock: number): Pose | null {
  if (clock < 0) return null;
  const inbound = sailTime(ship.arrivalLength);
  const along = (path: THREE.Curve<THREE.Vector3>, progress: number, speed: number): Pose => {
    const at = Math.max(0, Math.min(1, progress));
    return { position: path.getPointAt(at), heading: path.getTangentAt(Math.min(at, 0.999)).setY(0).normalize(), speed };
  };
  if (clock < inbound) {
    const { distance, speed } = arrivalAt(ship.arrivalLength, clock);
    return along(ship.arrival, distance / ship.arrivalLength, speed);
  }
  // Moored, lying along the berth the way it came in.
  if (clock < inbound + MOOR_TIME) return along(ship.arrival, 1, 0);
  let leaving = clock - inbound - MOOR_TIME;
  if (ship.turn) {
    const { astern, asternTime, pivot, from, to, pivotTime } = ship.turn;
    const ease = (u: number) => u * u * (3 - 2 * u);
    if (leaving < asternTime) {
      // Backing out: moving along the run while still facing the dock's closed side.
      const pose = along(astern, ease(leaving / asternTime), 0.15);
      return { ...pose, heading: pose.heading.negate() };
    }
    leaving -= asternTime;
    if (leaving < pivotTime) {
      const angle = from + (to - from) * ease(leaving / pivotTime);
      return { position: pivot.clone(), heading: new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)), speed: 0.1 };
    }
    leaving -= pivotTime;
  }
  if (leaving > departureTime(ship.departureLength)) return null;
  const { distance, speed } = departureAt(ship.departureLength, leaving);
  return along(ship.departure, distance / ship.departureLength, speed);
}

/** Whether two hulls (each covered by circles along its keel) come closer than SHIP_SEPARATION. */
function hullsMeet(a: Pose, b: Pose) {
  if (a.position.distanceToSquared(b.position) > (HULL_HALF_LENGTH * 2 + SHIP_SEPARATION) ** 2) return false;
  for (const i of hullCircles) {
    const ax = a.position.x + a.heading.x * i;
    const az = a.position.z + a.heading.z * i;
    for (const j of hullCircles) {
      const bx = b.position.x + b.heading.x * j;
      const bz = b.position.z + b.heading.z * j;
      if (Math.hypot(ax - bx, az - bz) < HULL_CIRCLE_RADIUS * 2 + SHIP_SEPARATION) return true;
    }
  }
  return false;
}
