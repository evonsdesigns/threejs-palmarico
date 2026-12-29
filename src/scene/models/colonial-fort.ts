import * as THREE from "three";
import type { Kit } from "./kit";
import { beam } from "./services-parts";

/**
 * A Spanish colonial fort after the real ones of the Caribbean coast: one mass of battered
 * (inward-sloping) walls with an arrowhead bastion at each corner, a domed sentry box on
 * every point, worn parapets with gun embrasures, and an arcaded courtyard round a cistern.
 */
const wall = 0xd6c194;
const trim = 0xe6d8b4;
const shade = 0x3b3226;
const paving = 0xb5a47c;
/** Rampart height, courtyard half-width and how much wider the walls are at their foot. */
const rampart = 3.4;
const court = 3.6;
const batter = 1.065;

/** Corner bastion going round one quarter of the plan; the rest are its rotations. */
const quarter: [number, number][] = [[2.6, 5.35], [4.0, 5.35], [4.35, 6.5], [7.25, 7.25], [6.5, 4.35], [5.35, 4.0], [5.35, 2.6]];
const plan: [number, number][] = [0, 1, 2, 3].flatMap((turn) => quarter.map(([x, z]): [number, number] =>
  turn === 0 ? [x, z] : turn === 1 ? [z, -x] : turn === 2 ? [-x, -z] : [-z, x]));

let weathering: THREE.CanvasTexture | null = null;
/** Sun-bleached stucco: broad stains, patches fallen away to the stone, and damp streaks. */
function weatheredStucco(): THREE.CanvasTexture | null {
  if (weathering || typeof document === "undefined") return weathering;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) return null;
  let seed = 1539;
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  context.fillStyle = "#f3ecdc";
  context.fillRect(0, 0, 512, 512);
  // Every mark is drawn on both sides of the seam so the texture repeats cleanly.
  const blot = (x: number, y: number, rx: number, ry: number, fill: string) => {
    context.fillStyle = fill;
    for (const ox of [-512, 0, 512]) for (const oy of [-512, 0, 512]) {
      context.beginPath();
      context.ellipse(x + ox, y + oy, rx, ry, 0, 0, Math.PI * 2);
      context.fill();
    }
  };
  for (let i = 0; i < 90; i++) blot(random() * 512, random() * 512, 25 + random() * 70, 15 + random() * 45, random() < 0.5 ? "rgba(255,248,228,.13)" : "rgba(150,120,80,.07)");
  // Fallen render: a few broad, soft-edged patches of bare stone, no two alike.
  for (let i = 0; i < 9; i++) {
    const [x, y, size] = [random() * 512, random() * 512, 18 + random() * 42];
    for (let j = 0; j < 16; j++) blot(x + (random() - 0.5) * size * 2.6, y + (random() - 0.5) * size * 1.2, size * (0.2 + random() * 0.55), size * (0.12 + random() * 0.3), "rgba(150,128,96,.1)");
  }
  for (let i = 0; i < 40; i++) blot(random() * 512, random() * 512, 1.5 + random() * 3, 30 + random() * 70, "rgba(70,62,48,.09)");
  for (let i = 0; i < 2600; i++) blot(random() * 512, random() * 512, 0.6 + random() * 1.4, 0.6 + random(), random() < 0.6 ? "rgba(90,75,50,.16)" : "rgba(255,255,255,.2)");
  weathering = new THREE.CanvasTexture(canvas);
  weathering.colorSpace = THREE.SRGBColorSpace;
  weathering.wrapS = weathering.wrapT = THREE.RepeatWrapping;
  weathering.repeat.set(0.09, 0.09);
  weathering.anisotropy = 4;
  return weathering;
}

function cannon(kit: Kit, x: number, y: number, z: number, heading: number) {
  const { box, solid } = kit;
  const [dx, dz] = [Math.sin(heading), Math.cos(heading)];
  box(0x5f4a33, x, y + 0.2, z, 0.34, 0.22, 0.85, 0, heading);
  for (const side of [-1, 1]) for (const along of [-0.26, 0.26]) box(0x3a3128, x + dz * side * 0.22 + dx * along, y + 0.11, z - dx * side * 0.22 + dz * along, 0.08, 0.22, 0.22, 0, heading);
  const barrel = new THREE.CylinderGeometry(0.1, 0.15, 1.35, 9);
  barrel.rotateX(Math.PI / 2);
  barrel.rotateY(heading);
  solid(barrel, 0x34383a, x + dx * 0.25, y + 0.42, z + dz * 0.25);
}

/** A domed sentry box corbelled out over the point of a bastion. */
function garita(kit: Kit, x: number, z: number, map: THREE.Texture | null) {
  const { box, solid } = kit;
  solid(new THREE.CylinderGeometry(0.66, 0.16, 0.95, 12), wall, x, rampart - 0.45, z, map);
  solid(new THREE.CylinderGeometry(0.72, 0.72, 0.13, 12), trim, x, rampart + 0.06, z);
  solid(new THREE.CylinderGeometry(0.56, 0.6, 1.25, 12), wall, x, rampart + 0.72, z, map);
  solid(new THREE.CylinderGeometry(0.7, 0.62, 0.14, 12), trim, x, rampart + 1.4, z);
  solid(new THREE.SphereGeometry(0.6, 14, 7, 0, Math.PI * 2, 0, Math.PI / 2), trim, x, rampart + 1.46, z, map);
  solid(new THREE.SphereGeometry(0.1, 8, 6), trim, x, rampart + 2.14, z);
  for (let i = 0; i < 6; i++) {
    const angle = i * Math.PI / 3 + Math.PI / 12;
    box(shade, x + Math.sin(angle) * 0.57, rampart + 0.85, z + Math.cos(angle) * 0.57, 0.11, 0.42, 0.06, 0, angle);
  }
}

/** A round-headed opening `w` wide, its foot at `y`, on a wall facing `heading`. */
function archway(kit: Kit, x: number, y: number, z: number, w: number, h: number, heading: number, color: number, out = 0.03) {
  const [dx, dz] = [Math.sin(heading), Math.cos(heading)];
  kit.box(color, x + dx * out, y + h / 2, z + dz * out, w, h, 0.05, 0, heading);
  const head = new THREE.CircleGeometry(w / 2, 14, 0, Math.PI);
  head.rotateY(heading);
  kit.solid(head, color, x + dx * (out + 0.025), y + h, z + dz * (out + 0.025));
}

export function buildColonialFort(kit: Kit) {
  const { box, litBox, solid } = kit;
  const stucco = kit.ghost ? null : weatheredStucco();

  // Trodden ground round the walls, and the courtyard's paving.
  box(0x8f8763, 0, 0.03, 0, 15.6, 0.06, 15.6);
  box(paving, 0, 0.1, 0, court * 2, 0.12, court * 2);
  for (let i = -3; i <= 3; i++) {
    box(0x9c8b66, i * 0.95, 0.165, 0, 0.03, 0.02, court * 2);
    box(0x9c8b66, 0, 0.165, i * 0.95, court * 2, 0.02, 0.03);
  }

  // The walls: one star-shaped mass with the courtyard cut out, spreading toward the foot.
  const outline = new THREE.Shape(plan.map(([x, z]) => new THREE.Vector2(x, -z)));
  outline.holes.push(new THREE.Path([[-court, -court], [-court, court], [court, court], [court, -court]].map(([x, y]) => new THREE.Vector2(x, y))));
  const mass = new THREE.ExtrudeGeometry(outline, { depth: rampart, bevelEnabled: false });
  mass.rotateX(-Math.PI / 2);
  const points = mass.getAttribute("position");
  for (let i = 0; i < points.count; i++) {
    if (points.getY(i) > 0.01 || Math.max(Math.abs(points.getX(i)), Math.abs(points.getZ(i))) < court + 0.01) continue;
    points.setX(i, points.getX(i) * batter);
    points.setZ(i, points.getZ(i) * batter);
  }
  mass.computeVertexNormals();
  solid(mass, wall, 0, 0, 0, stucco);
  // The walkway on top is darker, worn paving.
  const walk = new THREE.ShapeGeometry(outline);
  walk.rotateX(-Math.PI / 2);
  walk.scale(0.97, 1, 0.97);
  solid(walk, paving, 0, rampart + 0.02, 0, stucco);

  // A rounded string course and worn parapets follow the walls; gaps are gun embrasures.
  let n = 0;
  plan.forEach(([ax, az], i) => {
    const [bx, bz] = plan[(i + 1) % plan.length];
    beam(kit, trim, [ax * 1.012, rampart - 0.42, az * 1.012], [bx * 1.012, rampart - 0.42, bz * 1.012], 0.17);
    const length = Math.hypot(bx - ax, bz - az);
    const heading = Math.atan2(-(bz - az), bx - ax);
    const pieces = Math.max(1, Math.round(length / 0.85));
    for (let piece = 0; piece < pieces; piece++) {
      const t = (piece + 0.5) / pieces;
      const [x, z] = [(ax + (bx - ax) * t) * 0.965, (az + (bz - az) * t) * 0.965];
      const wear = Math.abs(Math.sin(++n * 12.9898) * 43758.5453) % 1;
      const embrasure = pieces >= 3 && piece % 2 === 1;
      const height = embrasure ? 0.22 : 0.62 + wear * 0.14 - (wear > 0.88 ? 0.3 : 0);
      box(embrasure ? 0xc4b084 : wear > 0.5 ? wall : 0xdccaa0, x, rampart + height / 2, z, length / pieces + 0.02, height, 0.42, 0, heading);
    }
  });

  // Low inner kerb and the arcade under the ramparts, four arches a side.
  for (let side = 0; side < 4; side++) {
    const heading = side * Math.PI / 2;
    const [dx, dz] = [Math.sin(heading), Math.cos(heading)];
    // `along` runs across the wall, `out` from it toward the middle of the courtyard.
    const at = (along: number, out: number): [number, number] => [-dx * (court - out) + dz * along, -dz * (court - out) - dx * along];
    const [kx, kz] = at(0, -0.12);
    box(trim, kx, rampart + 0.14, kz, court * 2 + 0.4, 0.28, 0.24, 0, heading);
    for (let i = 0; i < 4; i++) {
      const [x, z] = at(-2.55 + i * 1.7, 0);
      archway(kit, x, 0.16, z, 1.16, 1.45, heading, shade);
      if (i % 2 === side % 2) {
        const [lx, lz] = at(-2.55 + i * 1.7, 0.12);
        litBox(0xf2d88c, lx, 1.95, lz, 0.16, 0.24, 0.12, 0, heading);
      }
    }
    for (let i = 0; i <= 4; i++) {
      const [x, z] = at(-3.4 + i * 1.7, 0.1);
      box(trim, x, 0.85, z, 0.36, 1.4, 0.2, 0, heading);
      box(trim, x, 1.6, z, 0.5, 0.13, 0.28, 0, heading);
    }
  }

  // Stairs from the courtyard to the rampart.
  for (let i = 0; i < 11; i++) {
    const height = (i + 1) * rampart / 11;
    box(i % 2 ? 0xc9b78c : 0xc1ae82, -court + 0.45, height / 2, 2.9 - i * 0.42, 0.9, height, 0.44);
  }

  // The cistern in the middle, with its winch.
  solid(new THREE.CylinderGeometry(0.72, 0.8, 0.62, 14), trim, 0.5, 0.45, 0, stucco);
  solid(new THREE.CylinderGeometry(0.54, 0.54, 0.05, 14), 0x24343a, 0.5, 0.76, 0);
  for (const side of [-1, 1]) box(0x6a4e34, 0.5 + side * 0.68, 1.15, 0, 0.12, 1.3, 0.12);
  box(0x6a4e34, 0.5, 1.8, 0, 1.6, 0.12, 0.12);
  box(0x55402b, 0.5, 1.2, 0, 0.22, 0.26, 0.22);
  // Stores and shot by the east arcade.
  for (const [x, z, size] of [[2.7, 2.2, 0.6], [2.75, 1.5, 0.5], [2.1, 2.45, 0.45]] as const) box(0x8a6540, x, 0.16 + size / 2, z, size, size, size, 0, z);
  for (let layer = 0; layer < 3; layer++) for (let i = 0; i < 3 - layer; i++) for (let j = 0; j < 3 - layer; j++) {
    solid(new THREE.SphereGeometry(0.12, 7, 5), 0x33373a, 2.4 + (i + layer / 2) * 0.24, 0.28 + layer * 0.19, -2.4 + (j + layer / 2) * 0.24);
  }

  // The gatehouse: a plain classical front, a studded door and a timber bridge to it.
  box(wall, 0, 1.95, 5.65, 2.9, 3.9, 0.9);
  for (const side of [-1, 1]) {
    box(trim, side * 1.2, 1.85, 6.14, 0.34, 3.5, 0.14);
    box(trim, side * 1.2, 3.42, 6.16, 0.5, 0.16, 0.2);
  }
  box(trim, 0, 3.62, 6.1, 3.1, 0.2, 0.34);
  box(wall, 0, 4.05, 5.75, 1.9, 0.7, 0.6);
  box(trim, 0, 4.45, 5.75, 2.1, 0.14, 0.72);
  solid(new THREE.SphereGeometry(0.17, 10, 7), trim, 0, 4.68, 5.75);
  archway(kit, 0, 0.1, 6.1, 1.62, 1.75, 0, trim);
  archway(kit, 0, 0.1, 6.1, 1.3, 1.7, 0, 0x5b4029, 0.08);
  box(shade, 0, 1.2, 6.22, 0.05, 2.1, 0.03);
  for (const y of [0.55, 1.1, 1.65]) for (const x of [-0.5, -0.25, 0.25, 0.5]) box(0x2e2a26, x, y, 6.23, 0.07, 0.07, 0.04);
  box(0xefe4c6, 0, 3.05, 6.14, 0.62, 0.62, 0.08);
  box(0x8c3b30, 0, 3.05, 6.19, 0.36, 0.42, 0.04);
  for (const side of [-1, 1]) litBox(0xf2d88c, side * 0.98, 2.35, 6.3, 0.16, 0.26, 0.16);
  for (let i = 0; i < 7; i++) box(i % 2 ? 0x7a5c3d : 0x6c5035, 0, 0.13, 6.4 + i * 0.22, 1.7, 0.1, 0.2);
  for (const side of [-1, 1]) box(0x5a4430, side * 0.86, 0.42, 7.05, 0.09, 0.09, 1.5);

  // Guns look out over the bastions, two to each seaward point.
  for (const [x, z] of [[1, 1], [1, -1], [-1, -1], [-1, 1]] as const) {
    garita(kit, x * 7.0, z * 7.0, stucco);
    cannon(kit, x * 5.75, rampart, z * 4.95, x * Math.PI / 2);
    cannon(kit, x * 4.95, rampart, z * 5.75, z > 0 ? 0 : Math.PI);
  }
  cannon(kit, 0, rampart, -4.45, Math.PI);

  // The flag on the north-west bastion.
  solid(new THREE.CylinderGeometry(0.05, 0.07, 3.6, 7), 0x8a8473, -5.2, rampart + 1.8, -5.2);
  box(0x9c3530, -4.6, rampart + 3.2, -5.2, 1.15, 0.7, 0.03);
  box(0xf0e3bd, -4.6, rampart + 3.2, -5.2, 1.16, 0.2, 0.04);

  // Weeds along the foot of the walls.
  for (const [x, z, s] of [[-3.1, 5.95, 0.5], [2.9, 5.95, 0.4], [5.95, 1.2, 0.45], [-5.95, -1.6, 0.55], [1.4, -5.95, 0.5], [-6.9, 5.1, 0.4], [5.0, -6.95, 0.45]] as const) {
    solid(new THREE.IcosahedronGeometry(s, 0), 0x5f7a3c, x, s * 0.35, z).scale.y = 0.7;
  }
}
