import * as THREE from "three";
import { markNightMaterial } from "../building-lights";
import { createAirliner } from "./airliner";
import { at, Foliage, scatter } from "./foliage";
import type { Kit } from "./kit";

const ASPHALT = 0x3f4446;
const CONCRETE = 0xa9a99f;
const PAINT = 0xf0eee4;
const TAXI_LINE = 0xe3b93c;
const WALL = 0xf1ece0;
const SHELL = 0xf7f4ec;
const TEAL = 0x2f8c90;
const STEEL = 0x8c9599;
const GLASS = 0x4d7480;

/** A half-ellipse shell, `thick` all round, drawn across x and run along z. */
function vault(width: number, rise: number, thick: number, length: number) {
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, width / 2, rise, 0, Math.PI, false, 0);
  shape.lineTo(-width / 2 + thick, 0);
  shape.absellipse(0, 0, width / 2 - thick, rise - thick, Math.PI, 0, true, 0);
  return new THREE.ExtrudeGeometry(shape, { depth: length, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -length / 2);
}
/** The flat end of a vault. */
function lunette(width: number, rise: number) {
  const shape = new THREE.Shape();
  shape.absellipse(0, 0, width / 2, rise, 0, Math.PI, false, 0);
  return new THREE.ShapeGeometry(shape, 20);
}

function signTexture(): THREE.Texture | null {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 96;
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#2f8c90";
  context.fillRect(0, 0, 1024, 96);
  context.fillStyle = "#fffaf0";
  context.font = "bold 66px 'Gill Sans', 'Century Gothic', sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText("AEROPUERTO  DE  PALMARICO", 512, 50, 980);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
let sign: THREE.Texture | null | undefined;

/** A runway along the back, an apron with stands either side, and a vaulted terminal, tower and hangar facing the road. */
export function buildAirport(kit: Kit) {
  const { box, litBox, solid, ghost } = kit;
  const lit = (geometry: THREE.BufferGeometry, color: number, x: number, y: number, z: number) => {
    const mesh = solid(geometry, color, x, y, z);
    if (!ghost) markNightMaterial(mesh.material as THREE.MeshStandardMaterial);
    return mesh;
  };
  const pipe = (color: number, x: number, y: number, z: number, height: number, radius: number, top = radius, sides = 12) => solid(new THREE.CylinderGeometry(top, radius, height, sides), color, x, y + height / 2, z);

  // ---- Ground: lawn, runway and apron ----
  box(0x566f38, 0, 0.05, 0, 47.8, 0.1, 23.6);
  box(0x5b6058, 0, 0.1, -7.25, 46.6, 0.12, 6.4);
  box(ASPHALT, 0, 0.2, -7.25, 46, 0.2, 5.6);
  for (const z of [-9.85, -4.65]) box(PAINT, 0, 0.305, z, 45, 0.02, 0.1);
  for (let x = -15; x <= 15; x += 2.5) box(PAINT, x, 0.305, -7.25, 1.4, 0.02, 0.14);
  for (const end of [-1, 1]) {
    // Threshold bars, the runway number and touchdown marks at both ends.
    for (let i = 0; i < 8; i++) box(PAINT, end * 21.4, 0.305, -9.2 + i * 0.56, 1.7, 0.02, 0.26);
    for (const z of [-7.75, -6.75]) box(PAINT, end * 19.3, 0.305, z, 0.9, 0.02, 0.16);
    box(PAINT, end * 18.9, 0.305, -7.25, 0.14, 0.02, 1.1);
    for (const z of [-8.6, -5.9]) box(PAINT, end * 16.6, 0.305, z, 1.6, 0.02, 0.4);
  }
  // Tyre marks where they all touch down.
  for (const [x, z, length] of [[-17, -8, 5], [-16, -6.5, 6], [-14, -7.9, 4], [-12.5, -6.6, 5]] as const) box(0x34383a, x, 0.303, z, length, 0.01, 0.16);
  for (let x = -22; x <= 22; x += 2.2) for (const z of [-10.15, -4.35]) litBox(0xf6e2a8, x, 0.24, z, 0.12, 0.16, 0.12);

  box(CONCRETE, -5.6, 0.16, -0.35, 34, 0.16, 8.2);
  box(CONCRETE, -16.9, 0.161, 6.2, 11.4, 0.16, 6.4);
  for (let x = -22; x <= 11; x += 3) box(0x969689, x, 0.243, -0.35, 0.04, 0.008, 8.2);
  for (let z = -3; z <= 3; z += 3) box(0x969689, -5.6, 0.243, z, 34, 0.008, 0.04);
  for (const [x, z, w, d] of [[2, 0.4, 2.2, 3], [-16.5, 5.4, 2.6, 4], [-4, -3.4, 5, 0.8]] as const) box(0x9a9a90, x, 0.246, z, w, 0.006, d);
  // Yellow lines from the runway round to the gate and the far stand.
  const line = (points: [number, number][]) => points.slice(1).forEach(([x, z], i) => {
    const [fromX, fromZ] = points[i];
    box(TAXI_LINE, (x + fromX) / 2, 0.312, (z + fromZ) / 2, 0.12, 0.012, Math.hypot(x - fromX, z - fromZ) + 0.05, 0, Math.atan2(x - fromX, z - fromZ));
  });
  const turnOff = (x: number, end: number): [number, number][] => [...Array.from({ length: 9 }, (_, i) => [x - 4 + Math.sin(i / 8 * Math.PI / 2) * 4, -7.25 + (1 - Math.cos(i / 8 * Math.PI / 2)) * 4] as [number, number]), [x, end]];
  line(turnOff(2, 1.9));
  line(turnOff(-16.9, 8.6));
  for (const [x, z] of [[2, 1.9], [-16.9, 8.6]]) box(TAXI_LINE, x, 0.312, z, 1.2, 0.012, 0.12);

  // ---- Terminal: three white vaults over walls of glass ----
  const middle = -1.2;
  const span = 4.9;
  const front = 10.1;
  const back = 4.9;
  const deep = front - back;
  const center = (front + back) / 2;
  const wall = 2.7;
  box(0xcfc8b6, middle, 0.22, center, 15.6, 0.24, deep + 1);
  box(WALL, middle, 0.34 + wall / 2, center, span * 3 - 0.3, wall, deep - 0.3);
  box(0xd7d0be, middle, 0.55, center, span * 3 - 0.24, 0.44, deep - 0.24);
  for (let bay = -1; bay <= 1; bay++) {
    const x = middle + bay * span;
    solid(vault(span, 1.75, 0.2, deep + 1.5), SHELL, x, 0.34 + wall, center);
    for (const side of [-1, 1]) {
      const z = side > 0 ? front - 0.1 : back + 0.1;
      const glass = lit(lunette(span - 0.4, 1.55), GLASS, x, 0.34 + wall, z);
      if (side < 0) glass.rotation.y = Math.PI;
      // Glazing between white mullions, up into the arch.
      litBox(GLASS, x, 1.95, z + side * 0.04, span - 0.9, 2.1, 0.06);
      for (let i = -3; i <= 3; i++) {
        const across = i * (span - 0.9) / 6;
        const arch = 1.5 * Math.sqrt(Math.max(0, 1 - (across / (span / 2 - 0.2)) ** 2));
        box(WALL, x + across, 0.9 + (wall - 0.56 + arch) / 2, z + side * 0.08, 0.07, wall - 0.56 + arch, 0.07);
      }
      box(WALL, x, 2.05, z + side * 0.08, span - 0.9, 0.06, 0.07);
      box(WALL, x, 0.34 + wall, z + side * 0.08, span - 0.2, 0.14, 0.12);
    }
  }
  for (const edge of [-1.5, -0.5, 0.5, 1.5]) for (const z of [back - 0.55, front + 0.55]) pipe(SHELL, middle + edge * span + (edge === -1.5 ? 0.16 : edge === 1.5 ? -0.16 : 0), 0.3, z, wall + 0.1, 0.13, 0.2);
  // The way in from the road, under a thin canopy with the airport's name.
  box(0x6f5138, middle, 1.35, front + 0.02, 2.2, 2.1, 0.06);
  litBox(0x8fb8bd, middle - 0.5, 1.35, front + 0.06, 0.92, 1.95, 0.04);
  litBox(0x8fb8bd, middle + 0.5, 1.35, front + 0.06, 0.92, 1.95, 0.04);
  box(SHELL, middle, 2.72, front + 0.65, 7.4, 0.13, 1.5);
  if (sign === undefined) sign = signTexture();
  box(TEAL, middle, 2.98, front + 1.3, 7.2, 0.46, 0.08);
  solid(new THREE.PlaneGeometry(7.1, 0.42), sign ? 0xffffff : TEAL, middle, 2.98, front + 1.35, sign);
  // Airside: doors for passengers and a covered walk.
  for (const x of [middle - span, middle + span]) box(0x54707a, x, 1.3, back - 0.02, 1.2, 1.9, 0.06);
  for (const x of [-5.4, 4.6]) {
    litBox(0xf3dfae, x, 2.5, back - 0.2, 0.3, 0.14, 0.2);
  }
  // Forecourt, kerb and a car waiting.
  box(0x55585a, middle, 0.13, 11.35, 27, 0.08, 0.9);
  box(0xc9c4b5, middle, 0.16, 10.85, 20, 0.14, 0.14);
  const car = (x: number, z: number, color: number) => {
    solid(new THREE.CapsuleGeometry(0.23, 0.95, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.75, 1), color, x, 0.42, z);
    lit(new THREE.CapsuleGeometry(0.19, 0.38, 4, 10).rotateZ(Math.PI / 2).scale(1, 0.9, 1), 0x35505a, x - 0.05, 0.6, z);
    for (const dx of [-0.38, 0.38]) solid(new THREE.CylinderGeometry(0.12, 0.12, 0.5, 12).rotateX(Math.PI / 2), 0x23282b, x + dx, 0.28, z);
  };
  car(3.4, 11.4, 0xc8503c);
  car(-5.8, 11.4, 0xe9c65a);

  // ---- Control tower ----
  const tx = -9.9;
  const tz = 7.3;
  box(WALL, tx, 1, tz, 2, 1.9, 2.8);
  litBox(GLASS, tx, 1.25, tz + 1.41, 1.2, 0.7, 0.06);
  pipe(WALL, tx, 0, tz, 8.2, 0.95, 0.62, 20);
  for (let y = 2.6; y < 7.6; y += 1.1) lit(new THREE.BoxGeometry(0.22, 0.6, 0.1), GLASS, tx, y, tz + 0.93 - y * 0.042);
  pipe(TEAL, tx, 7.9, tz, 0.35, 0.7, 1.5, 24);
  pipe(SHELL, tx, 8.25, tz, 0.16, 1.75, 1.75, 24);
  lit(new THREE.CylinderGeometry(1.72, 1.32, 1.25, 10), 0x5f8f9b, tx, 9.03, tz);
  for (let i = 0; i < 10; i++) {
    const angle = i / 10 * Math.PI * 2;
    const post = solid(new THREE.BoxGeometry(0.07, 1.32, 0.07), SHELL, tx + Math.sin(angle) * 1.53, 9.03, tz + Math.cos(angle) * 1.53);
    post.rotation.set(0.31, angle, 0, "YXZ");
  }
  pipe(SHELL, tx, 9.65, tz, 0.2, 1.95, 1.8, 24);
  pipe(STEEL, tx, 9.85, tz, 0.35, 0.5, 0.35);
  pipe(STEEL, tx, 10.2, tz, 1.9, 0.045, 0.025, 6);
  pipe(STEEL, tx + 0.8, 9.85, tz - 0.5, 1.2, 0.03, 0.02, 6);
  const dish = solid(new THREE.CylinderGeometry(0.5, 0.5, 0.06, 20, 1, false, 0, Math.PI), 0xd5d9da, tx, 10.75, tz);
  dish.rotation.set(Math.PI / 2, 0, 0);
  lit(new THREE.SphereGeometry(0.09, 8, 6), 0xd24a34, tx, 12.15, tz);

  // ---- Hangar: a ribbed arch open to the apron ----
  const hx = 14.6;
  const hz = 6.8;
  box(CONCRETE, hx, 0.18, 3, 9.6, 0.18, 14.4 - 3.6);
  solid(vault(8.8, 4.3, 0.16, 7), 0xaab4b5, hx, 0.26, hz);
  for (let z = -3.3; z <= 3.31; z += 1.1) solid(vault(9, 4.4, 0.16, 0.16), 0x8b979a, hx, 0.26, hz + z);
  solid(lunette(8.5, 4.15), WALL, hx, 0.26, hz + 3.35);
  box(TEAL, hx, 2.55, hz + 3.42, 7, 0.34, 0.04);
  for (let i = -2; i <= 2; i++) litBox(GLASS, hx + i * 1.15, 3.2, hz + 3.42, 0.85, 0.55, 0.05);
  box(0x6c787c, hx, 1.2, hz + 3.42, 2.4, 1.9, 0.06);
  for (let y = 0.45; y < 2.1; y += 0.24) box(0x596468, hx, y, hz + 3.46, 2.3, 0.03, 0.02);
  // Its great doors stand slid open to either side.
  for (const side of [-1, 1]) for (let i = 0; i < 2; i++) {
    box(i ? 0xb9c2c3 : 0xa2adaf, hx + side * (3.05 - i * 0.75), 1.45, hz - 3.5 - i * 0.12, 1.1, 2.4, 0.08);
  }
  solid(lunette(8.5, 4.15), 0x2b3335, hx, 0.26, hz + 3.1).rotation.y = Math.PI;
  for (const [x, y] of [[-3, 0.5], [-2.3, 0.5], [-2.65, 1.1], [2.7, 0.5]]) box(0xa88352, hx + x, y, hz + 2, 0.6, 0.55, 0.6);

  // ---- Out on the apron ----
  const parked = createAirliner(ghost);
  parked.position.set(-16.9, 0.25, 4.9);
  kit.group.add(parked);
  const wheels = (x: number, z: number, along: readonly number[], width: number, radius = 0.15) => {
    for (const dz of along) solid(new THREE.CylinderGeometry(radius, radius, width, 12).rotateZ(Math.PI / 2), 0x23282b, x, 0.24 + radius, z + dz);
  };
  // Fuel bowser.
  box(TEAL, 9.4, 0.85, 3.05, 0.8, 0.8, 0.6);
  litBox(0x35505a, 9.4, 1.02, 3.37, 0.7, 0.35, 0.04);
  solid(new THREE.CapsuleGeometry(0.4, 1.3, 6, 14).rotateX(Math.PI / 2), 0xe9ecec, 9.4, 1.0, 1.75);
  box(0x4a5356, 9.4, 0.5, 2, 0.7, 0.14, 2.5);
  wheels(9.4, 2, [-0.8, -0.4, 0.95], 0.84);
  // Baggage tug and its train of carts.
  box(0xe7b83a, -7.6, 0.55, 0.9, 0.6, 0.35, 0.9);
  box(0x2c3336, -7.6, 0.85, 0.65, 0.5, 0.35, 0.12);
  wheels(-7.6, 0.9, [-0.28, 0.28], 0.64, 0.12);
  for (let i = 0; i < 3; i++) {
    const z = 2.15 + i * 1.05;
    box(0x6a7477, -7.6, 0.46, z, 0.62, 0.08, 0.85);
    wheels(-7.6, z, [-0.25, 0.25], 0.64, 0.1);
    for (let bag = 0; bag < 4; bag++) box([0x7a4a32, 0x35506b, 0xa23f36, 0x4d6a4a, 0xc2a36a][(i * 2 + bag) % 5], -7.75 + bag % 2 * 0.29, 0.62 + Math.floor(bag / 3) * 0.2, z - 0.2 + Math.floor(bag / 2) * 0.35, 0.25, 0.22, 0.3);
  }
  // Steps on wheels, waiting for the next flight.
  for (let i = 0; i < 7; i++) box(0xd7dcdd, 7.6, 0.4 + i * 0.14, 3.8 - i * 0.2, 0.55, 0.05, 0.22);
  for (const dx of [-0.29, 0.29]) {
    const rail = solid(new THREE.BoxGeometry(0.04, 0.3, 1.75), TEAL, 7.6 + dx, 1.05, 3.2);
    rail.rotation.x = 0.61;
  }
  wheels(7.6, 3.1, [-0.5, 0.5], 0.6, 0.12);
  // Floodlight masts and a windsock.
  for (const x of [-11.2, 8.2]) {
    pipe(STEEL, x, 0.1, 4, 4.8, 0.08, 0.05, 8);
    for (const dx of [-0.35, 0.35]) litBox(0xf6ecc8, x + dx, 4.85, 3.9, 0.5, 0.22, 0.14);
    box(STEEL, x, 4.85, 4, 1.3, 0.08, 0.08);
  }
  pipe(0xd8dcdc, 21.6, 0.1, -2.6, 3.2, 0.06, 0.04, 8);
  for (let i = 0; i < 5; i++) {
    const cone = solid(new THREE.CylinderGeometry(0.27 - i * 0.035, 0.27 - (i + 1) * 0.035, 0.36, 12, 1, true), i % 2 ? WALL : 0xe2632f, 21.4 - i * 0.34, 3.15 - i * 0.05, -2.6);
    cone.rotation.z = -Math.PI / 2 + 0.15;
  }

  // ---- Planting along the road ----
  const green = new Foliage();
  const random = scatter(23);
  for (const [x, z, height] of [[-12.3, 10.3, 3.4], [-9.6, 10.3, 3], [7.6, 10.2, 3.2], [9.1, 9.4, 2.7], [20.6, 9.9, 3.6], [22.2, 7.6, 3], [21.4, 3.2, 3.3]] as const) {
    const bow = at((random() - 0.5) * 0.5, 0, (random() - 0.5) * 0.5);
    const top = at(x, height, z).add(bow);
    green.stem(0x8d7a5e, [at(x, 0.1, z), at(x, height * 0.5, z).addScaledVector(bow, 0.3), top], 0.16, 0.09, 7);
    for (let i = 0; i < 13; i++) {
      const angle = i * 2.4;
      green.leaf(i % 2 ? 0x4c8a3d : 0x5f9d48, top, at(Math.cos(angle), 0.75 - i * 0.07, Math.sin(angle)), { length: 1.45, width: 0.36, bend: 0.62, cup: -0.5, widest: 0.42, segments: 5 }, 0x6fab52);
    }
  }
  for (let x = -14.5; x <= 20; x += 0.95) {
    if (Math.abs(x - middle) < 9.2 || x > 10 && x < 19.2) continue;
    green.mass(random, { center: at(x, 0.35, 11.2 - (x > 0 ? 0.4 : 0)), radius: 0.48, height: 0.38, count: 22, leaf: { length: 0.24, width: 0.13 }, shades: [0x3f7436, 0x4f8a40, 0x68a24f], heart: 0x2f5a2a, low: -0.1 });
    if (random() > 0.4) green.flower(0xe5486d, 0xf6d24d, at(x, 0.72, 11.35 - (x > 0 ? 0.4 : 0)), at(0, 1, 0.5), 0.13);
  }
  green.finish(kit);
}
