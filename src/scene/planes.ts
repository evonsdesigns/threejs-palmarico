import * as THREE from "three";
import type { GameSnapshot } from "../logic/game";

/**
 * Cargo planes for air freight: when an air-cargo flight leaves an operating Airport, an
 * original twin-prop freighter glides down onto its runway, slows to a stop, turns
 * round, takes off the other way and climbs out to sea. Visual only: the sale is
 * settled in the monthly step.
 */
type Phase = "approach" | "rolling" | "parked" | "turning" | "takeoff";

/** Runway in the airport model's own coordinates: along x at z = −7.25. */
const RUNWAY_Z = -7.25;
const RUNWAY_Y = 0.35;
const TOUCHDOWN_X = -19;
const STOP_X = 6;
const LIFTOFF_X = -12;
const APPROACH_DISTANCE = 150;
const CRUISE_HEIGHT = 34;

/** Seconds for each phase. */
export const PLANE_TIMES: Record<Phase, number> = { approach: 7, rolling: 3, parked: 3, turning: 1.6, takeoff: 7 };

interface Plane {
  model: THREE.Group;
  airport: THREE.Object3D;
  phase: Phase;
  time: number;
  age: number;
}

const materials = {
  body: new THREE.MeshStandardMaterial({ color: 0xe9e6dc, roughness: 0.5 }),
  stripe: new THREE.MeshStandardMaterial({ color: 0x2f6f9c, roughness: 0.5 }),
  wing: new THREE.MeshStandardMaterial({ color: 0xc9c7bf, roughness: 0.55 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x2a2c2e, roughness: 0.6 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x24323c, roughness: 0.25, metalness: 0.3 }),
  port: new THREE.MeshStandardMaterial({ color: 0x5a1712, emissive: 0xff2a1a, emissiveIntensity: 0 }),
  starboard: new THREE.MeshStandardMaterial({ color: 0x10461f, emissive: 0x2aff5a, emissiveIntensity: 0 }),
  white: new THREE.MeshStandardMaterial({ color: 0xd8d4c8, emissive: 0xfff4d8, emissiveIntensity: 0 }),
  beacon: new THREE.MeshStandardMaterial({ color: 0x6a1a12, emissive: 0xff3a20, emissiveIntensity: 0 }),
};

/** An original high-wing twin-prop freighter; the nose points along +z. */
export function createCargoPlane(): THREE.Group {
  const plane = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    plane.add(mesh);
    return mesh;
  };
  const along = (geometry: THREE.BufferGeometry) => geometry.rotateX(Math.PI / 2);
  // Fuselage with a rounded nose, an upswept tail and a blue cheatline.
  add(along(new THREE.CylinderGeometry(0.75, 0.75, 6.4, 14)), materials.body, 0, 1.6, 0.2);
  add(new THREE.SphereGeometry(0.75, 14, 10), materials.body, 0, 1.6, 3.4).scale.set(1, 1, 1.25);
  add(along(new THREE.CylinderGeometry(0.75, 0.25, 3.2, 14)), materials.body, 0, 1.85, -4.4).rotation.x = Math.PI / 2 - 0.12;
  add(along(new THREE.CylinderGeometry(0.77, 0.77, 6.2, 14, 1, true)), materials.stripe, 0, 1.6, 0.2).scale.set(1, 0.18, 1);
  add(new THREE.BoxGeometry(1.0, 0.32, 0.5), materials.glass, 0, 2.0, 3.75);
  // High wing with two engines and propellers.
  add(new THREE.BoxGeometry(11, 0.18, 1.5), materials.wing, 0, 2.45, 0.8);
  const props: THREE.Object3D[] = [];
  for (const x of [-2.3, 2.3]) {
    add(along(new THREE.CylinderGeometry(0.32, 0.36, 2.1, 10)), materials.wing, x, 2.2, 1.3);
    const prop = new THREE.Group();
    prop.position.set(x, 2.2, 2.42);
    for (const angle of [0, Math.PI / 2]) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.04), materials.dark);
      blade.rotation.z = angle;
      prop.add(blade);
    }
    prop.name = "prop";
    plane.add(prop);
    props.push(prop);
  }
  // Tail fin and tailplane.
  add(new THREE.BoxGeometry(0.14, 2.0, 1.5), materials.stripe, 0, 3.0, -5.4).rotation.x = -0.25;
  add(new THREE.BoxGeometry(4.2, 0.12, 1.1), materials.wing, 0, 2.25, -5.6);
  // Landing gear.
  for (const x of [-0.9, 0.9]) add(new THREE.CylinderGeometry(0.28, 0.28, 0.24, 10).rotateZ(Math.PI / 2), materials.dark, x, 0.3, 0.4);
  add(new THREE.CylinderGeometry(0.22, 0.22, 0.2, 10).rotateZ(Math.PI / 2), materials.dark, 0, 0.25, 3.2);
  add(new THREE.BoxGeometry(0.12, 0.9, 0.12), materials.dark, 0, 0.7, 3.2);
  // Lights: red on the port (left, +x) wingtip, green on starboard, white tail, red beacon.
  const lamp = (material: THREE.Material, x: number, y: number, z: number) => add(new THREE.SphereGeometry(0.14, 8, 6), material, x, y, z);
  lamp(materials.port, 5.55, 2.45, 0.8);
  lamp(materials.starboard, -5.55, 2.45, 0.8);
  lamp(materials.white, 0, 2.0, -6.0);
  lamp(materials.beacon, 0, 2.4, 0.6).name = "beacon";
  return plane;
}

/** Lights up as night falls; the beacon blinks. */
export function setPlaneLights(plane: THREE.Object3D, night: number, time: number) {
  materials.port.emissiveIntensity = night * 2.2;
  materials.starboard.emissiveIntensity = night * 2.2;
  materials.white.emissiveIntensity = night * 2.2;
  materials.beacon.emissiveIntensity = (Math.sin(time * 6) > 0.6 ? 1 : 0) * (0.4 + night * 2);
  void plane;
}

export class CargoPlanes {
  private readonly planes: Plane[] = [];
  private lastTrade: GameSnapshot["lastTrade"] = null;
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /** Sends a plane to every operating Airport when air cargo flew this month. */
  sync(state: GameSnapshot, models: readonly (THREE.Object3D | undefined)[]) {
    if (state.lastTrade === this.lastTrade) return;
    this.lastTrade = state.lastTrade;
    if (!state.lastTrade?.airCargo) return;
    state.placed.forEach((building, index) => {
      const airport = models[index];
      if (building.type !== "airport" || building.underConstruction || !(state.buildingOperation[index] > 0) || !airport) return;
      const model = createCargoPlane();
      this.scene.add(model);
      const plane: Plane = { model, airport, phase: "approach", time: 0, age: 0 };
      this.pose(plane);
      this.planes.push(plane);
    });
  }

  update(delta: number, daylight = 1) {
    for (let index = this.planes.length - 1; index >= 0; index--) {
      const plane = this.planes[index];
      plane.time += delta;
      plane.age += delta;
      if (plane.time >= PLANE_TIMES[plane.phase]) {
        const next: Record<Phase, Phase | null> = { approach: "rolling", rolling: "parked", parked: "turning", turning: "takeoff", takeoff: null };
        const phase = next[plane.phase];
        if (!phase) {
          this.scene.remove(plane.model);
          this.planes.splice(index, 1);
          continue;
        }
        plane.phase = phase;
        plane.time = 0;
      }
      this.pose(plane);
      setPlaneLights(plane.model, 1 - daylight, plane.age);
      const spin = plane.phase === "parked" ? 2 : plane.phase === "turning" ? 10 : 40;
      plane.model.traverse((child) => { if (child.name === "prop") child.rotation.z += spin * delta; });
    }
  }

  /** The planes with engines turning, and how hard (0–1). */
  engines(): { x: number; z: number; power: number }[] {
    return this.planes.map(({ model, phase }) => ({ x: model.position.x, z: model.position.z, power: phase === "parked" ? 0.15 : phase === "turning" ? 0.35 : phase === "takeoff" ? 1 : 0.7 }));
  }

  /** Places the plane along its flight in the airport's own frame, then into the world. */
  private pose(plane: Plane) {
    const t = Math.min(1, plane.time / PLANE_TIMES[plane.phase]);
    let x = 0;
    let y = RUNWAY_Y;
    let heading = Math.PI / 2; // facing +x along the runway
    let pitch = 0;
    if (plane.phase === "approach") {
      // A straight glide down the extended centreline onto the touchdown point.
      x = TOUCHDOWN_X - APPROACH_DISTANCE * (1 - t);
      y = RUNWAY_Y + CRUISE_HEIGHT * (1 - t) ** 1.3;
      pitch = -0.06 * (1 - t) + 0.05 * t;
    } else if (plane.phase === "rolling") {
      x = TOUCHDOWN_X + (STOP_X - TOUCHDOWN_X) * (1 - (1 - t) ** 2);
    } else if (plane.phase === "parked") {
      x = STOP_X;
    } else if (plane.phase === "turning") {
      x = STOP_X;
      heading = Math.PI / 2 + Math.PI * (t * t * (3 - 2 * t));
    } else {
      heading = -Math.PI / 2;
      const distance = (STOP_X - LIFTOFF_X) * 1.0 + APPROACH_DISTANCE;
      const travelled = distance * t * t;
      x = STOP_X - travelled;
      const airborne = Math.max(0, LIFTOFF_X - x);
      y = RUNWAY_Y + airborne * 0.28;
      pitch = airborne > 0 ? -0.12 : 0;
    }
    const local = new THREE.Vector3(x, y, RUNWAY_Z);
    plane.airport.updateWorldMatrix(true, false);
    const world = plane.airport.localToWorld(local);
    plane.model.position.copy(world);
    const airportYaw = new THREE.Euler().setFromQuaternion(plane.airport.getWorldQuaternion(new THREE.Quaternion()), "YXZ").y;
    plane.model.rotation.set(0, 0, 0);
    plane.model.rotation.order = "YXZ";
    plane.model.rotation.y = airportYaw + heading;
    plane.model.rotation.x = pitch;
  }

  /** Removes every plane after loading a save; the loaded month's flight is not replayed. */
  clear(state: GameSnapshot) {
    for (const plane of this.planes) this.scene.remove(plane.model);
    this.planes.length = 0;
    this.lastTrade = state.lastTrade;
  }

  get count() {
    return this.planes.length;
  }

  get phases(): Phase[] {
    return this.planes.map((plane) => plane.phase);
  }
}
