import { hasPolicy } from "../logic/building-policies";
import * as THREE from "three";
import { buildings, type GameSnapshot } from "../logic/game";
import { GRID_TILE_SIZE } from "../logic/grid";
import { BEAM, createFreighter, DECK, LENGTH, setShipLights, setWake } from "./freighter-model";
import { chartSea, corridor, routeToOpenSea, type SeaChart, type SeaPoint } from "./sea-routes";

interface Ship {
  model: THREE.Group;
  /** The visit, step by step: sailing in, any turning or easing alongside, moored, and away again. */
  segments: Segment[];
  /** Seconds from setting off until the ship has sailed off the map. */
  length: number;
  berth: THREE.Vector3;
  /** The dock it is calling at. */
  dockId: number;
  /** Seconds into the visit; negative while the ship is held back out at sea so it never meets another ship. */
  clock: number;
  /** Seconds since the ship appeared, driving its gentle rocking. */
  age: number;
  /** Per-ship offset so several ships do not rock in step. */
  sway: number;
  hull: Hull;
}

/** The size of a ship: its scale, and half its beam and length with a little water to spare. */
interface Hull { scale: number; halfWidth: number; halfLength: number }
const hullOf = (scale: number): Hull => ({ scale, halfWidth: BEAM / 2 * scale + 1, halfLength: LENGTH / 2 * scale + 1 });
/** Docks get the biggest ship that can reach them; tight inlets get a smaller one. */
const hulls = [1.75, 1.35, 1].map(hullOf);

/** One timed step of a visit and where the ship is `t` seconds into it. */
interface Segment { time: number; at: (t: number) => Pose; moored?: true }

/** Simulated seconds a freighter stays at the berth. */
export const MOOR_TIME = 16;
/** Cruising speed at sea (world units per simulated second) and the distance over which ships slow to moor or get under way. */
export const CRUISE_SPEED = 45;
const HARBOUR_DISTANCE = 80;
/** Straight run alongside the dock before mooring and after casting off. */
const LEAD_IN = 45;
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

/** Backing out and easing sideways (tugs) are slow, and ships pivot at this rate (radians per second). */
const ASTERN_SPEED = 7;
const SLIDE_SPEED = 4;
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
/** Circles along the keel (offset, radius) that together cover a hull of scale 1. */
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
  /** Called when a ship sounds its horn, tying up and casting off. */
  onHorn: ((x: number, z: number) => void) | null = null;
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

  /** Sends a ship to every operating Dock when a freighter called this month, unless one is already due there. */
  sync(state: GameSnapshot) {
    if (state.lastTrade === this.lastTrade) return;
    this.lastTrade = state.lastTrade;
    if (!state.lastTrade?.freighter) return;
    // Chart the sea afresh for each call (the coast changes as the island is built on); the
    // fine chart for narrow inlets is only drawn if some dock needs it.
    const charted = new Map<string, SeaChart>();
    const chartFor = (hull: Hull) => (fine: boolean) => {
      const deep = (x: number, z: number) => this.groundAt(x, z) < DEEP_WATER;
      const key = `${fine}:${hull.scale}`;
      if (!charted.has(key)) charted.set(key, fine ? chartSea(deep, this.extent + 96, 4, hull.halfWidth - 0.5) : chartSea(deep, this.extent + 96, 8, hull.halfWidth * 2));
      return charted.get(key)!;
    };
    state.placed.forEach((building, index) => {
      if (building.type !== "dock" || hasPolicy(building, "passengers") || building.underConstruction || !(state.buildingOperation[index] > 0)) return;
      // A ship already on its way collects this month's sale too, so ships never queue up.
      if (this.callersAt(building.id).some((caller) => caller.loaded === 0)) return;
      const rotation = building.rotation ?? 0;
      const front = new THREE.Vector3(Math.sin(rotation * Math.PI / 2), 0, Math.cos(rotation * Math.PI / 2));
      const side = new THREE.Vector3(front.z, 0, -front.x);
      const depth = buildings.find((item) => item.id === "dock")!.tiles[1] * GRID_TILE_SIZE;
      // Ships come alongside: they sail parallel to the shore, tie up beside the dock's sea
      // edge and carry on the same way, so the hull never runs into the pier.
      // Moor right off the dock's sea edge, or a little further out where the shore is
      // too close for the whole hull to lie alongside in deep water.
      let hull = hulls[0];
      let routes: ReturnType<Freighters["routes"]> = null;
      let berth = new THREE.Vector3();
      const width = buildings.find((item) => item.id === "dock")!.tiles[0] * GRID_TILE_SIZE;
      // The dock (warehouse and pier) is an obstacle the hull must keep clear of, with a little water to spare.
      const dock: Obstacle = { x: building.x, z: building.z, front, side, halfDepth: depth / 2 + 0.8, halfWidth: width / 2 + 0.8 };
      for (const size of hulls) {
        hull = size;
        for (let gap = Math.max(6, size.halfWidth + 1.4); gap <= 19 && !routes; gap += 2.5) {
          berth = new THREE.Vector3(building.x, 0, building.z).addScaledVector(front, depth / 2 + gap);
          routes = this.routes(chartFor(size), berth, front, side, dock, size);
        }
        if (routes) break;
      }
      if (!routes) return;
      const plan = { segments: routes, length: routes.reduce((sum, segment) => sum + segment.time, 0), hull };
      // Hold the ship out at sea until its whole visit, in and out, keeps clear of every other ship.
      const delay = this.clearDelay(plan);
      if (delay === null) return;
      const model = this.createShip(hull);
      const ship: Ship = { model, ...plan, berth, dockId: building.id, clock: -delay, age: 0, sway: this.shipCount * 1.7 };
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
      const before = ship.clock;
      ship.clock += delta;
      const berthed = ship.segments.findIndex((segment) => segment.moored);
      const due = ship.segments.slice(0, berthed).reduce((sum, segment) => sum + segment.time, 0);
      for (const time of [due, due + ship.segments[berthed].time]) if (before < time && ship.clock >= time) this.onHorn?.(ship.berth.x, ship.berth.z);
      if (ship.clock >= 0) ship.age += delta;
      if (ship.clock > ship.length) {
        this.scene.remove(ship.model);
        this.ships.splice(index, 1);
        continue;
      }
      this.show(ship);
    }
  }

  /** Where the ships at sea or in port will be `ahead` seconds from now. */
  positionsAt(ahead: number): SeaPoint[] {
    return this.ships.flatMap((ship) => {
      const pose = poseAt(ship, ship.clock + ahead);
      return pose ? [{ x: pose.position.x, z: pose.position.z }] : [];
    });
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
    const length = plan.length;
    const others = this.ships.map((ship) => ({ ship, end: ship.length }));
    for (let delay = 0; delay <= 240; delay += 3) {
      let clear = true;
      for (let time = 0; time <= length && clear; time += 0.25) {
        const mine = poseAt(plan, time);
        if (!mine) continue;
        for (const { ship, end } of others) {
          const theirs = ship.clock + delay + time;
          if (theirs < 0 || theirs > end) continue;
          const pose = poseAt(ship, theirs);
          if (pose && hullsMeet(mine, plan.hull, pose, ship.hull)) { clear = false; break; }
        }
      }
      if (clear) return delay;
    }
    return null;
  }

  /**
   * The way in and out of a berth, as timed steps. Ships always lie alongside, parallel to
   * the dock, and never spin at the quay. In order of preference:
   * - sail in along the dock and carry straight on out the other way;
   * - where only one side is open, sail in along it, then back out, pivot in open water
   *   and sail off;
   * - where the dock sits in a notch with no room to run alongside, come straight in from
   *   offshore, stop, turn to line up with the dock and ease sideways onto the berth (as tugs
   *   would push it), then reverse all that to leave.
   * Out at sea ships follow the shortest open-water lane to the edge of the map. Every step
   * is tried in advance with the whole hull outline and thrown out if any of it would cross
   * land or the dock. A dock no course reaches gets no ship rather than one that runs into
   * something.
   */
  private routes(chartAt: (fine: boolean) => SeaChart, berth: THREE.Vector3, front: THREE.Vector3, side: THREE.Vector3, dock: Obstacle, hull: Hull): Segment[] | null {
    const point = (vector: THREE.Vector3): SeaPoint => ({ x: vector.x, z: vector.z });
    const toVector = (p: SeaPoint) => new THREE.Vector3(p.x, 0, p.z);
    const afloat = (x: number, z: number) => this.groundAt(x, z) < AFLOAT;
    const fits = (position: THREE.Vector3, heading: THREE.Vector3) => this.hullFits(position, heading, afloat, dock, hull);
    const clear = (course: THREE.Curve<THREE.Vector3>) => this.hullClear(course, fits);
    // Ships approach along the dock from either side (arriving heading +side or -side).
    const approaches = [side.clone().negate(), side.clone()];
    type Leg = { approach: number; run: number; offset: number; lane: SeaPoint[] };
    const legs: Leg[] = [];
    let chart = chartAt(false);
    for (const fine of [false, true]) {
      chart = chartAt(fine);
      // Runs may angle in from offshore (`offset`) so the ship straightens out gradually; longer ships need longer ones.
      for (const [length, offset] of [[LEAD_IN, 2], [LEAD_IN, 14], [60, 26], [30, 2], [30, 12], [18, 2]]) {
        const run = length * hull.scale;
        approaches.forEach((direction, approach) => {
          const end = berth.clone().addScaledVector(direction, run).addScaledVector(front, offset);
          if (!corridor(afloat, point(berth), point(berth.clone().addScaledVector(direction, run)), hull.halfWidth, hull.halfLength)) return;
          const lane = routeToOpenSea(chart, point(end));
          if (!lane) return;
          // Where the lane joins right beside the run's end, skip that point so the course has no jog.
          legs.push({ approach, run, offset, lane: lane.length > 2 && Math.hypot(lane[1].x - lane[0].x, lane[1].z - lane[0].z) < 12 ? lane.slice(1) : lane });
        });
      }
      if (legs.length) break;
    }
    // The run straightens out onto the berth line by its middle and stays on it to the berth.
    const run = (leg: Leg) => [
      berth.clone().addScaledVector(approaches[leg.approach], leg.run * 0.7).addScaledVector(front, leg.offset * 0.35),
      berth.clone().addScaledVector(approaches[leg.approach], leg.run * 0.4),
      berth.clone().addScaledVector(approaches[leg.approach], leg.run * 0.15),
    ];
    const curve = (points: THREE.Vector3[]) => new THREE.CatmullRomCurve3(points, false, "centripetal");
    const arrivalOf = (leg: Leg) => curve([...[...leg.lane].reverse().map(toVector), ...run(leg), berth.clone()]);
    const departureOf = (leg: Leg) => curve([berth.clone(), ...run(leg).reverse(), ...leg.lane.map(toVector)]);
    const arrivals = legs.map((leg) => ({ leg, arrival: arrivalOf(leg) })).filter(({ arrival }) => clear(arrival));
    // 1. In along one side, out along the other, keeping the same heading at the quay.
    for (const { leg: inbound, arrival } of arrivals) {
      for (const outbound of legs.filter((leg) => leg.approach !== inbound.approach)) {
        const departure = departureOf(outbound);
        if (clear(departure)) return [sailIn(arrival), moor(endPose(arrival)), sailOut(departure)];
      }
    }
    // 2. Only one side open: back out along the run, turn round where there is room, sail off.
    for (const { leg: inbound, arrival } of arrivals) {
      for (const outbound of legs.filter((leg) => leg.approach === inbound.approach)) {
        const pivotAt = berth.clone().addScaledVector(approaches[outbound.approach], outbound.run).addScaledVector(front, outbound.offset);
        if (!this.turningRoom(pivotAt, afloat, dock, hull)) continue;
        const backing = curve([berth.clone(), ...run(outbound).reverse(), pivotAt.clone()]);
        if (!clear(backing)) continue;
        const departure = curve([pivotAt.clone(), ...outbound.lane.map(toVector).filter((p, i) => i > 0 || p.distanceTo(pivotAt) > 1)]);
        if (!clear(departure)) continue;
        return [sailIn(arrival), moor(endPose(arrival)), astern(backing),
          pivot(pivotAt, backing.getTangentAt(0.999).negate(), departure.getTangentAt(0)), sailOut(departure)];
      }
    }
    // 3. A dock in a notch: straight in from offshore, turn, ease sideways onto the berth.
    for (const fine of [false, true]) {
      chart = chartAt(fine);
      for (const out of [20, 26, 32, 40, 50, 62]) {
        const stop = berth.clone().addScaledVector(front, out);
        if (!this.turningRoom(stop, afloat, dock, hull)) continue;
        const lane = routeToOpenSea(chart, point(stop));
        if (!lane || lane.length < 2) continue;
        const inbound = curve([...[...lane].reverse().map(toVector).slice(0, -1), stop.clone()]);
        const outbound = curve([stop.clone(), ...lane.slice(1).map(toVector)]);
        if (!clear(inbound) || !clear(outbound)) continue;
        const arriving = inbound.getTangentAt(0.999).setY(0).normalize();
        // Line up whichever way along the dock is the shorter turn.
        const along = arriving.dot(side) >= 0 ? side.clone() : side.clone().negate();
        if (!this.slideClear(stop, berth, along, fits)) continue;
        const leaving = outbound.getTangentAt(0).setY(0).normalize();
        return [sailIn(inbound), pivot(stop, arriving, along), slide(stop, berth, along),
          moor({ position: berth.clone(), heading: along.clone(), speed: 0 }), slide(berth, stop, along), pivot(stop, along, leaving), sailOut(outbound)];
      }
    }
    return null;
  }

  /** Whether the hull, kept parallel to the dock, can ease sideways from `from` to `to`. */
  private slideClear(from: THREE.Vector3, to: THREE.Vector3, heading: THREE.Vector3, fits: (position: THREE.Vector3, heading: THREE.Vector3) => boolean) {
    const steps = Math.max(2, Math.ceil(from.distanceTo(to)));
    for (let i = 0; i <= steps; i++) if (!fits(from.clone().lerp(to, i / steps), heading)) return false;
    return true;
  }

  /** Whether every part of the hull at this pose is afloat and off the dock. */
  private hullFits(position: THREE.Vector3, heading: THREE.Vector3, afloat: (x: number, z: number) => boolean, dock: Obstacle, hull: Hull) {
    const steps = Math.ceil(hull.halfLength * 2 / 2.6);
    for (let i = 0; i <= steps; i++) {
      const along = (i / steps * 2 - 1) * hull.halfLength;
      for (const across of [-hull.halfWidth, -hull.halfWidth / 2, 0, hull.halfWidth / 2, hull.halfWidth]) {
        const x = position.x + heading.x * along + heading.z * across;
        const z = position.z + heading.z * along - heading.x * across;
        if (!afloat(x, z) || insideObstacle(dock, x, z)) return false;
      }
    }
    return true;
  }

  /** Whether a hull can swing right round at `pivot`: water all within its length, clear of the dock. */
  private turningRoom(pivot: THREE.Vector3, afloat: (x: number, z: number) => boolean, dock: Obstacle, hull: Hull) {
    const reach = hull.halfLength + 1;
    const rings = Math.ceil(reach / 3.5);
    for (let ring = 0; ring <= rings; ring++) {
      const r = reach * ring / rings;
      for (let i = 0; i < 24; i++) {
        const x = pivot.x + Math.cos(i * Math.PI / 12) * r;
        const z = pivot.z + Math.sin(i * Math.PI / 12) * r;
        if (!afloat(x, z) || insideObstacle(dock, x, z)) return false;
      }
    }
    return true;
  }

  /** Whether the whole hull fits at every pose along a course, sampled every unit or so. */
  private hullClear(course: THREE.Curve<THREE.Vector3>, fits: (position: THREE.Vector3, heading: THREE.Vector3) => boolean) {
    const steps = Math.max(2, Math.ceil(course.getLength() / 1.5));
    for (let i = 0; i <= steps; i++) {
      const at = Math.min(i / steps, 1);
      if (!fits(course.getPointAt(at), course.getTangentAt(Math.min(at, 0.999)).setY(0).normalize())) return false;
    }
    return true;
  }

  /** Removes every ship after loading a save; the loaded month's visit is not replayed. */
  clear(state: GameSnapshot) {
    for (const ship of this.ships) this.scene.remove(ship.model);
    this.ships.length = 0;
    this.lastTrade = state.lastTrade;
  }

  /** Ships at or on their way to a dock that have not finished loading, latest last, and how far each has got (0 until it ties up). */
  callersAt(dockId: number): { ship: number; loaded: number }[] {
    return this.ships.flatMap((ship) => {
      if (ship.dockId !== dockId) return [];
      const berthed = ship.segments.findIndex((segment) => segment.moored);
      const start = ship.segments.slice(0, berthed).reduce((sum, segment) => sum + segment.time, 0);
      const loaded = Math.max(0, (ship.clock - start) / ship.segments[berthed].time);
      return loaded < 1 ? [{ ship: ship.model.id, loaded }] : [];
    });
  }

  /** The next ship to load at a dock: seconds until it ties up (0 once it has) and until it casts off, and its near side. */
  visit(dockId: number): { ship: number; due: number; left: number; berth: THREE.Vector3; halfBeam: number; deck: number } | null {
    for (const ship of this.ships) {
      if (ship.dockId !== dockId) continue;
      const berthed = ship.segments.findIndex((segment) => segment.moored);
      const due = ship.segments.slice(0, berthed).reduce((sum, segment) => sum + segment.time, 0) - ship.clock;
      const left = due + ship.segments[berthed].time;
      if (left <= 0) continue;
      return { ship: ship.model.id, due: Math.max(0, due), left, berth: ship.berth, halfBeam: BEAM / 2 * ship.hull.scale, deck: (DECK + 0.05) * ship.hull.scale };
    }
    return null;
  }

  get count() {
    return this.ships.length;
  }

  /** An original container feeder (see freighter-model.ts); each ship's cargo differs. */
  private createShip(hull: Hull) {
    return createFreighter(++this.shipCount, hull.scale);
  }
}

type Visit = Pick<Ship, "segments" | "length" | "hull">;

/** Where a ship is `clock` seconds into its visit, or null before it sets off or after it has gone. */
function poseAt(ship: Visit, clock: number): Pose | null {
  if (clock < 0 || clock > ship.length) return null;
  let t = clock;
  for (const segment of ship.segments) {
    if (t <= segment.time) return segment.at(t);
    t -= segment.time;
  }
  const last = ship.segments[ship.segments.length - 1];
  return last.at(last.time);
}

const ease = (u: number) => u * u * (3 - 2 * u);
const along = (path: THREE.Curve<THREE.Vector3>, progress: number, speed: number): Pose => {
  const at = Math.max(0, Math.min(1, progress));
  return { position: path.getPointAt(at), heading: path.getTangentAt(Math.min(at, 0.999)).setY(0).normalize(), speed };
};
const endPose = (path: THREE.Curve<THREE.Vector3>): Pose => ({ ...along(path, 1, 0), speed: 0 });

/** Sailing in from the open sea at cruising speed, slowing to a stop at the end. */
function sailIn(path: THREE.Curve<THREE.Vector3>): Segment {
  const length = path.getLength();
  return { time: sailTime(length), at: (t) => { const { distance, speed } = arrivalAt(length, t); return along(path, distance / length, speed); } };
}

/** Getting under way from a standstill and sailing off the map. */
function sailOut(path: THREE.Curve<THREE.Vector3>): Segment {
  const length = path.getLength();
  return { time: departureTime(length), at: (t) => { const { distance, speed } = departureAt(length, t); return along(path, distance / length, speed); } };
}

/** Tied up at the berth while cargo is loaded. */
function moor(pose: Pose): Segment {
  return { time: MOOR_TIME, moored: true, at: () => ({ position: pose.position.clone(), heading: pose.heading.clone(), speed: 0 }) };
}

/** Backing slowly along a path while still facing the way it came. */
function astern(path: THREE.Curve<THREE.Vector3>): Segment {
  const time = path.getLength() / ASTERN_SPEED + 2;
  return { time, at: (t) => { const pose = along(path, ease(t / time), 0.15); return { ...pose, heading: pose.heading.negate() }; } };
}

/** Turning on the spot from one heading to another, the short way round. */
function pivot(at: THREE.Vector3, fromHeading: THREE.Vector3, toHeading: THREE.Vector3): Segment {
  const from = Math.atan2(fromHeading.x, fromHeading.z);
  let to = Math.atan2(toHeading.x, toHeading.z);
  while (to - from > Math.PI) to -= Math.PI * 2;
  while (to - from < -Math.PI) to += Math.PI * 2;
  const time = Math.abs(to - from) / PIVOT_RATE + 1;
  return { time, at: (t) => {
    const angle = from + (to - from) * ease(Math.min(1, t / time));
    return { position: at.clone(), heading: new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle)), speed: 0.1 };
  } };
}

/** Easing sideways (tugs alongside), keeping the same heading. */
function slide(from: THREE.Vector3, to: THREE.Vector3, heading: THREE.Vector3): Segment {
  const time = from.distanceTo(to) / SLIDE_SPEED + 2;
  return { time, at: (t) => ({ position: from.clone().lerp(to, ease(Math.min(1, t / time))), heading: heading.clone(), speed: 0.05 }) };
}

/** Whether two hulls (each covered by circles along its keel) come closer than SHIP_SEPARATION. */
function hullsMeet(a: Pose, aHull: Hull, b: Pose, bHull: Hull) {
  if (a.position.distanceToSquared(b.position) > (aHull.halfLength + bHull.halfLength + SHIP_SEPARATION) ** 2) return false;
  const apart = HULL_CIRCLE_RADIUS * (aHull.scale + bHull.scale) + SHIP_SEPARATION;
  for (const i of hullCircles) {
    const ax = a.position.x + a.heading.x * i * aHull.scale;
    const az = a.position.z + a.heading.z * i * aHull.scale;
    for (const j of hullCircles) {
      const bx = b.position.x + b.heading.x * j * bHull.scale;
      const bz = b.position.z + b.heading.z * j * bHull.scale;
      if (Math.hypot(ax - bx, az - bz) < apart) return true;
    }
  }
  return false;
}
