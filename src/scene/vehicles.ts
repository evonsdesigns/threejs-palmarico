import * as THREE from "three";

export type VehicleKind = "truck" | "pickup" | "car";

/** Speeds in world units per simulated second: cross-country, and how much faster on a road. */
export const driveSpeed = 5.5;
export const driveRoadMultiplier = 2.4;
/** Nobody starts the engine for less than this. */
export const shortestDrive = 26;

const paints = [0x9fc4b7, 0xc9584a, 0xe6d3a3, 0x5f86a8, 0x3f4a52, 0xd9a441, 0xe9e4d6, 0x7d9a5b];
const materials = new Map<string, THREE.MeshStandardMaterial>();
function material(color: number, metalness = 0, roughness = 0.6, emissive = 0) {
  const key = `${color}|${metalness}|${roughness}|${emissive}`;
  let found = materials.get(key);
  if (!found) materials.set(key, found = new THREE.MeshStandardMaterial({ color, metalness, roughness, emissive }));
  return found;
}
const geometries = new Map<string, THREE.BufferGeometry>();
function shared(key: string, make: () => THREE.BufferGeometry) {
  let found = geometries.get(key);
  if (!found) geometries.set(key, found = make());
  return found;
}

/** A box with its edges rounded off, narrowing toward the roof by `taper`. */
function body(w: number, h: number, d: number, taper = 0) {
  return shared(`body ${w} ${h} ${d} ${taper}`, () => {
    const shape = new THREE.Shape();
    const r = Math.min(0.16, h / 3, d / 4);
    const [z, y] = [d / 2, h];
    shape.moveTo(-z, 0);
    shape.lineTo(z, 0);
    shape.lineTo(z - taper, y - r);
    shape.quadraticCurveTo(z - taper, y, z - taper - r, y);
    shape.lineTo(-z + taper + r, y);
    shape.quadraticCurveTo(-z + taper, y, -z + taper, y - r);
    shape.closePath();
    const bevel = 0.05;
    const geometry = new THREE.ExtrudeGeometry(shape, { depth: w - bevel * 2, bevelEnabled: true, bevelSize: 0.04, bevelThickness: bevel, bevelSegments: 2, curveSegments: 4 });
    geometry.translate(0, 0, -(w - bevel * 2) / 2);
    // Drawn in profile, so the length turns from x to z.
    geometry.rotateY(-Math.PI / 2);
    return geometry;
  });
}

export interface Vehicle {
  model: THREE.Group;
  wheels: THREE.Object3D[];
  /** Where a truck or pickup carries things. */
  bed: THREE.Group;
}

/** A fifties motor vehicle facing +z with its wheels on the ground. */
export function createVehicle(kind: VehicleKind, seed = 0): Vehicle {
  const model = new THREE.Group();
  const wheels: THREE.Object3D[] = [];
  const bed = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, paint: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = model) => {
    const mesh = new THREE.Mesh(geometry, paint);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number) => shared(`box ${w} ${h} ${d}`, () => new THREE.BoxGeometry(w, h, d));
  const paint = material(kind === "truck" ? 0x4f7a5a : kind === "pickup" ? 0xc78a34 : paints[Math.abs(seed) % paints.length], 0.15, 0.45);
  const chrome = material(0xc9ccca, 0.8, 0.3);
  const glass = material(0x24343c, 0.3, 0.15);
  const rubber = material(0x23211f, 0, 0.95);
  const wood = material(0x8f6a44, 0, 0.9);
  const lamp = material(0xfff2c4, 0, 0.4, 0x6b5a30);
  const rear = material(0x9c2a22, 0, 0.5, 0x3a0a08);

  const [width, length, tyre] = kind === "truck" ? [1.7, 4.4, 0.42] : kind === "pickup" ? [1.6, 3.8, 0.37] : [1.55, 3.7, 0.34];
  const floor = tyre * 0.9;
  const front = length / 2;
  const axles = [front - 0.75, -front + 0.8];
  for (const z of axles) for (const side of [-1, 1]) {
    const wheel = new THREE.Group();
    wheel.position.set(side * (width / 2 - 0.1), tyre, z);
    add(shared(`tyre ${tyre}`, () => new THREE.CylinderGeometry(tyre, tyre, 0.24, 14).rotateZ(Math.PI / 2)), rubber, 0, 0, 0, wheel);
    add(shared(`hub ${tyre}`, () => new THREE.CylinderGeometry(tyre * 0.5, tyre * 0.5, 0.27, 6).rotateZ(Math.PI / 2)), chrome, 0, 0, 0, wheel);
    model.add(wheel);
    wheels.push(wheel);
    // Rounded fenders over each wheel.
    const fender = add(shared(`fender ${tyre}`, () => new THREE.CylinderGeometry(tyre * 1.28, tyre * 1.28, 0.34, 12, 1, false, -Math.PI / 2, Math.PI).rotateZ(Math.PI / 2)), paint,
      side * (width / 2 - 0.12), tyre * 0.95, z);
    fender.rotation.x = -Math.PI / 2;
  }
  if (kind === "car") {
    add(body(width - 0.12, 0.62, length, 0.08), paint, 0, floor, 0);
    add(body(width - 0.3, 0.6, 1.9, 0.38), glass, 0, floor + 0.58, -0.2);
    add(body(width - 0.26, 0.1, 1.15, 0.05), seed % 3 ? paint : material(0xefe9da, 0.1, 0.5), 0, floor + 1.14, -0.2);
    for (const side of [-1, 1]) add(box(0.04, 0.05, length * 0.8), chrome, side * (width / 2 - 0.03), floor + 0.36, 0);
  } else {
    const cab = kind === "truck" ? 1.25 : 1.2;
    const cabZ = front - 1.05 - cab / 2;
    const high = kind === "truck" ? 0.85 : 0.72;
    add(body(width - 0.35, 0.62, 1.2, 0.06), paint, 0, floor + 0.1, front - 0.62);
    add(body(width - 0.1, high, cab, 0.04), paint, 0, floor + 0.05, cabZ);
    add(body(width - 0.22, 0.6, cab - 0.08, 0.16), glass, 0, floor + high, cabZ);
    add(body(width - 0.14, 0.12, cab - 0.2, 0.05), paint, 0, floor + high + 0.56, cabZ);
    const bedFront = cabZ - cab / 2 - 0.05;
    const bedLength = bedFront + front;
    bed.position.set(0, floor + 0.38, -front + bedLength / 2);
    model.add(bed);
    add(box(width, 0.1, bedLength), wood, 0, -0.05, 0, bed);
    for (const side of [-1, 1]) for (const y of kind === "truck" ? [0.16, 0.42] : [0.2]) {
      add(box(0.07, 0.17, bedLength), kind === "truck" ? wood : paint, side * (width / 2 - 0.04), y, 0, bed);
    }
    add(box(width, kind === "truck" ? 0.5 : 0.34, 0.07), kind === "truck" ? wood : paint, 0, 0.22, -bedLength / 2 + 0.04, bed);
  }
  // Grille, bumpers and lights.
  add(box(width * 0.55, 0.3, 0.06), chrome, 0, floor + 0.32, front + 0.02);
  for (const z of [front + 0.08, -front - 0.05]) add(box(width, 0.14, 0.12), chrome, 0, floor + 0.05, z);
  const light = shared("lamp", () => new THREE.CylinderGeometry(0.13, 0.13, 0.08, 10).rotateX(Math.PI / 2));
  for (const side of [-1, 1]) {
    add(light, lamp, side * (width / 2 - 0.24), floor + 0.42, front + 0.04);
    add(box(0.16, 0.12, 0.05), rear, side * (width / 2 - 0.2), floor + 0.3, -front - 0.03);
  }
  return { model, wheels, bed };
}

/** Rolls the wheels over the distance driven. */
export function rollWheels(vehicle: Vehicle, distance: number) {
  for (const wheel of vehicle.wheels) wheel.rotation.x = (wheel.rotation.x + distance / 0.38) % (Math.PI * 2);
}

/** Turns from one heading toward another as a vehicle does, the short way round and not all at once. */
export function steer(from: number, to: number, delta: number): number {
  const turn = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + turn * Math.min(1, delta * 7);
}
