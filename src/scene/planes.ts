import * as THREE from "three";
import type { GameSnapshot } from "../logic/game";
import { createAirliner, type AirlinerLights } from "./models/airliner";

/**
 * Jets for air freight: when an air-cargo flight leaves an operating Airport, an airliner glides
 * down onto its runway, turns off to the terminal, is unloaded, is pushed back and takes off.
 * There is one aircraft at an airport and one in the air over the island at a time: the next waits
 * out of sight until the last has gone. Visual only: the sale is settled in the monthly step.
 */
type Phase = "approach" | "rolling" | "taxi" | "parked" | "pushback" | "takeoff";

/** Runway in the airport model's own coordinates: along x at z = -7.25. */
const RUNWAY_Z = -7.25;
const RUNWAY_Y = 0.35;
const TOUCHDOWN_X = -20;
/** The turn off the runway to the stand, where the aircraft faces the terminal. */
const TURN_RADIUS = 4;
export const STAND = { x: 2, z: -1.7 };
const TURN_X = STAND.x - TURN_RADIUS;
const LINE_UP_X = -14;
const LIFTOFF_X = 14;
const APPROACH_DISTANCE = 150;
const CRUISE_HEIGHT = 34;

/** Seconds for each phase. */
export const PLANE_TIMES: Record<Phase, number> = { approach: 7, rolling: 4, taxi: 3, parked: 5, pushback: 5, takeoff: 7 };
const following: Record<Phase, Phase | null> = { approach: "rolling", rolling: "taxi", taxi: "parked", parked: "pushback", pushback: "takeoff", takeoff: null };

interface Plane {
  model: THREE.Group;
  airport: THREE.Object3D;
  phase: Phase;
  time: number;
  age: number;
}

/** Lights up as night falls; the beacon blinks. */
export function setPlaneLights(plane: THREE.Object3D, night: number, time: number) {
  const lights = plane.userData.lights as AirlinerLights;
  lights.port.emissiveIntensity = lights.starboard.emissiveIntensity = lights.tail.emissiveIntensity = night * 2.2;
  lights.beacon.emissiveIntensity = (Math.sin(time * 6) > 0.6 ? 1 : 0) * (0.4 + night * 2);
}

const ease = (t: number) => t * t * (3 - 2 * t);

/** Where an aircraft is along the way between the runway and the stand, `along` units from the turn-off. */
function taxiway(along: number): { x: number; z: number; heading: number } {
  if (along <= 0) return { x: TURN_X + along, z: RUNWAY_Z, heading: Math.PI / 2 };
  const turn = Math.min(1, along / (TURN_RADIUS * Math.PI / 2)) * Math.PI / 2;
  const on = Math.max(0, along - TURN_RADIUS * Math.PI / 2);
  return { x: TURN_X + Math.sin(turn) * TURN_RADIUS, z: RUNWAY_Z + (1 - Math.cos(turn)) * TURN_RADIUS + on, heading: Math.PI / 2 - turn };
}
const TAXI_LENGTH = TURN_RADIUS * Math.PI / 2 + STAND.z - (RUNWAY_Z + TURN_RADIUS);

export class CargoPlanes {
  private readonly planes: Plane[] = [];
  /** Airports with a flight due, which comes in once it has the runway and the sky to itself. */
  private readonly due = new Set<THREE.Object3D>();
  private lastTrade: GameSnapshot["lastTrade"] = null;
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /** Calls a plane to every operating Airport when air cargo flew this month. */
  sync(state: GameSnapshot, models: readonly (THREE.Object3D | undefined)[]) {
    if (state.lastTrade === this.lastTrade) return;
    this.lastTrade = state.lastTrade;
    if (!state.lastTrade?.airCargo) return;
    state.placed.forEach((building, index) => {
      const airport = models[index];
      if (building.type !== "airport" || building.underConstruction || !(state.buildingOperation[index] > 0) || !airport) return;
      this.due.add(airport);
    });
    this.dispatch();
  }

  /** Whether nothing is landing or taking off anywhere over the island. */
  private skyClear() {
    return this.planes.every((plane) => plane.phase === "taxi" || plane.phase === "parked");
  }

  private dispatch() {
    for (const airport of this.due) {
      // An airport pulled down meanwhile takes no more flights.
      if (!airport.parent) { this.due.delete(airport); continue; }
      if (!this.skyClear() || this.planes.some((plane) => plane.airport === airport)) continue;
      this.due.delete(airport);
      const model = createAirliner();
      this.scene.add(model);
      const plane: Plane = { model, airport, phase: "approach", time: 0, age: 0 };
      this.pose(plane);
      this.planes.push(plane);
    }
  }

  update(delta: number, daylight = 1) {
    for (let index = this.planes.length - 1; index >= 0; index--) {
      const plane = this.planes[index];
      plane.time += delta;
      plane.age += delta;
      if (plane.time >= PLANE_TIMES[plane.phase]) {
        const phase = following[plane.phase];
        if (!phase) {
          this.remove(plane);
          this.planes.splice(index, 1);
          continue;
        }
        // It stays at the stand while another is landing or leaving.
        if (phase !== "pushback" || this.skyClear()) {
          plane.phase = phase;
          plane.time = 0;
        }
      }
      this.pose(plane);
      setPlaneLights(plane.model, 1 - daylight, plane.age);
    }
    if (this.due.size) this.dispatch();
  }

  /** The planes with engines turning, and how hard (0–1). */
  engines(): { x: number; z: number; power: number }[] {
    const power: Record<Phase, number> = { approach: 0.7, rolling: 0.7, taxi: 0.35, parked: 0.1, pushback: 0.2, takeoff: 1 };
    return this.planes.map(({ model, phase }) => ({ x: model.position.x, z: model.position.z, power: power[phase] }));
  }

  /** Places the plane along its flight in the airport's own frame, then into the world. */
  private pose(plane: Plane) {
    const t = Math.min(1, plane.time / PLANE_TIMES[plane.phase]);
    let way = { x: 0, z: RUNWAY_Z, heading: Math.PI / 2 }; // facing +x along the runway
    let height = 0;
    let pitch = 0;
    if (plane.phase === "approach") {
      // A straight glide down the extended centreline onto the touchdown point.
      way.x = TOUCHDOWN_X - APPROACH_DISTANCE * (1 - t);
      height = CRUISE_HEIGHT * (1 - t) ** 1.3;
      pitch = -0.05 * t;
    } else if (plane.phase === "rolling") {
      way.x = TOUCHDOWN_X + (TURN_X - TOUCHDOWN_X) * (1 - (1 - t) ** 2 * (1 - t * 0.3));
      pitch = -0.05 * Math.max(0, 1 - t * 4);
    } else if (plane.phase === "taxi") {
      way = taxiway(TAXI_LENGTH * ease(t));
    } else if (plane.phase === "parked") {
      way = taxiway(TAXI_LENGTH);
    } else if (plane.phase === "pushback") {
      way = taxiway(TAXI_LENGTH - (TAXI_LENGTH + TURN_X - LINE_UP_X) * ease(t));
    } else {
      way.x = LINE_UP_X + (LIFTOFF_X - LINE_UP_X + APPROACH_DISTANCE) * t * t;
      const airborne = Math.max(0, way.x - LIFTOFF_X);
      height = airborne ** 2 / (airborne + 25) * 0.3;
      pitch = -0.2 * Math.min(1, Math.max(0, way.x - LIFTOFF_X + 5) / 14);
    }
    plane.model.getObjectByName("gear")!.visible = plane.phase !== "takeoff" || height < 2;
    plane.airport.updateWorldMatrix(true, false);
    plane.model.position.copy(plane.airport.localToWorld(new THREE.Vector3(way.x, RUNWAY_Y + height, way.z)));
    const airportYaw = new THREE.Euler().setFromQuaternion(plane.airport.getWorldQuaternion(new THREE.Quaternion()), "YXZ").y;
    plane.model.rotation.set(pitch, airportYaw + way.heading, 0, "YXZ");
  }

  private remove(plane: Plane) {
    this.scene.remove(plane.model);
    plane.model.traverse((child) => {
      if (!(child instanceof THREE.Mesh)) return;
      if (!child.userData.sharedGeometry) child.geometry.dispose();
      (child.material as THREE.Material).dispose();
    });
  }

  /** Removes every plane after loading a save; the loaded month's flight is not replayed. */
  clear(state: GameSnapshot) {
    for (const plane of this.planes) this.remove(plane);
    this.planes.length = 0;
    this.due.clear();
    this.lastTrade = state.lastTrade;
  }

  get count() {
    return this.planes.length;
  }

  get phases(): Phase[] {
    return this.planes.map((plane) => plane.phase);
  }
}
