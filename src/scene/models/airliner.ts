import * as THREE from "three";

/**
 * A narrow-body twin jet with the proportions of an Airbus A320, in the colours of Palmarico's
 * own airline. Drawn in metres, nose along +z and wheels on y = 0, then brought to the island's scale.
 */
const scale = 0.28;
export const airlinerLength = 37.6 * scale;
export const airlinerSpan = 35.8 * scale;

type Point = [number, number, number];
const white = 0xf4f4f0;
const belly = 0xc3c8cb;
const teal = 0x0d7c86;
const coral = 0xee7a4b;
const sun = 0xf6c34f;
const metal = 0xb9bfc4;
const dark = 0x1d252b;

/** Gathers smooth skins and flat panels into one painted shape. */
class Skin {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly colors: number[] = [];

  /** A grid of points, smoothly shaded; `closed` joins the last column to the first. */
  sheet(rows: Point[][], color: (row: number, column: number) => number, closed = false) {
    const columns = rows[0].length;
    const normalAt = rows.map(() => Array.from({ length: columns }, () => new THREE.Vector3()));
    const corner = (row: number, column: number) => new THREE.Vector3(...rows[row][column % columns]);
    const faces: [number, number, THREE.Vector3[]][] = [];
    for (let row = 0; row < rows.length - 1; row++) for (let column = 0; column < columns - (closed ? 0 : 1); column++) {
      const quad = [corner(row, column), corner(row, column + 1), corner(row + 1, column + 1), corner(row + 1, column)];
      const normal = quad[2].clone().sub(quad[0]).cross(quad[3].clone().sub(quad[1]));
      for (const [r, c] of [[row, column], [row, column + 1], [row + 1, column + 1], [row + 1, column]]) normalAt[r][c % columns].add(normal);
      faces.push([row, column, quad]);
    }
    const paint = new THREE.Color();
    for (const [row, column, quad] of faces) {
      const normals = [normalAt[row][column], normalAt[row][(column + 1) % columns], normalAt[row + 1][(column + 1) % columns], normalAt[row + 1][column]].map((normal) => normal.clone().normalize());
      paint.setHex(color(row, column));
      for (const i of [0, 1, 2, 0, 2, 3]) {
        this.positions.push(quad[i].x, quad[i].y, quad[i].z);
        this.normals.push(normals[i].x, normals[i].y, normals[i].z);
        this.colors.push(paint.r, paint.g, paint.b);
      }
    }
  }

  /** A round body along z: each station is [z, middle height, half width, half height]. */
  body(stations: readonly (readonly [number, number, number, number])[], x: number, color: (row: number, column: number) => number, sides = 20) {
    this.sheet(stations.map(([z, y, w, h]) => Array.from({ length: sides }, (_, i) => {
      const angle = i / sides * Math.PI * 2;
      return [x + Math.sin(angle) * w, y + Math.cos(angle) * h, z] as Point;
    })), color, true);
  }

  /** A wing-like surface through [leading edge, chord, thickness] sections, flat in z and thick along `thick`. */
  foil(sections: readonly { at: Point; chord: number; thick: Point }[], color: (row: number, column: number) => number) {
    const outline: [number, number][] = [[0, 0], [0.06, 0.6], [0.3, 1], [0.65, 0.62], [1, 0.05], [0.65, -0.3], [0.3, -0.55], [0.06, -0.4]];
    const rows = sections.map(({ at, chord, thick }) => outline.map(([back, up]) => [at[0] + thick[0] * up, at[1] + thick[1] * up, at[2] - back * chord] as Point));
    this.sheet(rows, color, true);
    const tip = rows[rows.length - 1];
    this.sheet([tip.slice(0, 5), [tip[0], tip[7], tip[6], tip[5], tip[4]]], () => color(rows.length - 1, 0));
  }

  finish() {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.scale(scale, scale, scale);
    return geometry;
  }
}

/** The fuselage's outline: [z, middle height, half width, half height], tail to nose. */
const hull: [number, number, number, number][] = [
  [-18.9, 4.95, 0.12, 0.16], [-18.2, 4.85, 0.38, 0.45], [-16, 4.6, 0.85, 0.98], [-13, 4.25, 1.4, 1.5], [-10, 3.95, 1.8, 1.88], [-7.5, 3.8, 1.97, 2.06],
  [0, 3.8, 1.97, 2.06], [11.5, 3.8, 1.97, 2.06], [13.6, 3.78, 1.92, 2], [15.2, 3.66, 1.74, 1.8], [16.6, 3.46, 1.42, 1.44], [17.7, 3.24, 0.98, 0.98], [18.4, 3.1, 0.55, 0.54], [18.7, 3.04, 0.08, 0.08],
];
function hullAt(z: number) {
  const next = Math.max(1, hull.findIndex((station) => station[0] >= z));
  const [a, b] = [hull[next - 1], hull[next]];
  const t = (z - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * t) as [number, number, number];
}
/** A point just off the skin, `angle` measured from the top towards +x. */
function onHull(z: number, angle: number, off = 0.025): Point {
  const [y, w, h] = hullAt(z);
  return [Math.sin(angle) * (w + off), y + Math.cos(angle) * (h + off), z];
}

let shapes: { skin: THREE.BufferGeometry; gear: THREE.BufferGeometry } | null = null;

function shape() {
  const skin = new Skin();
  // The tail end of the body is painted in a sweep of the airline's colours, so its rings lean back there.
  const sides = 24;
  const rings = [-18.9, -18.5, -18, -17.4, -16.7, -16, -15.2, -14.4, -13.2, -12.4, -11.2, -9.8, -8.4, -7, -3, 1, 5, 9, 11.5];
  for (let z = 12.2; z < 18.7; z += 0.4) rings.push(z);
  rings.push(18.7);
  skin.sheet(rings.map((z) => {
    const lean = 2.2 * Math.max(0, Math.min(1, (z + 18.9) / 3.7, (-7 - z) / 5.4));
    return Array.from({ length: sides }, (_, i) => {
      const angle = i / sides * Math.PI * 2;
      return onHull(z + Math.cos(angle) * lean, angle, 0);
    });
  }), (row, column) => {
    const z = rings[row];
    if (z < -14.4) return teal;
    if (z < -13.2) return coral;
    if (z < -12.4) return sun;
    return Math.cos((column + 0.5) / sides * Math.PI * 2) < -0.55 ? belly : white;
  }, true);
  /** A panel laid on the hull between two stations and two angles, mirrored to both sides. */
  const panel = (z0: number, z1: number, a0: number, a1: number, color: number, skew = 0) => {
    for (const side of [1, -1]) {
      const rows = [0, 0.5, 1].map((t) => {
        const angle = a0 + (a1 - a0) * t;
        const line = [onHull(z0 + skew * t, angle * side), onHull(z1 + skew * t, angle * side)];
        return side > 0 ? line : line.reverse();
      });
      skin.sheet(rows, () => color);
    }
  };
  // Cabin windows, the flight deck's panes, doors and a fine line under the windows.
  for (let z = -10.2; z <= 12.4; z += 0.83) if (Math.abs(z - 1) > 0.3) panel(z, z + 0.36, 1.25, 1.45, dark);
  for (const z of [-11.4, 13.5]) {
    panel(z - 0.5, z - 0.42, 1.12, 1.98, 0x8f979c);
    panel(z + 0.42, z + 0.5, 1.12, 1.98, 0x8f979c);
    panel(z - 0.5, z + 0.5, 1.1, 1.14, 0x8f979c);
    panel(z - 0.18, z + 0.18, 1.28, 1.4, dark);
  }
  panel(15.95, 16.85, 0.1, 0.62, dark, -0.15);
  panel(15.65, 16.65, 0.7, 1.08, dark, -0.1);
  panel(15.05, 15.6, 0.82, 1.1, dark);
  for (let z = -11; z < 14; z += 2.5) panel(z, z + 2.5, 1.66, 1.71, teal);

  // Wing box under the body, then wings swept back and up to their sharklets.
  skin.body([[-5.6, 2.2, 0.2, 0.2], [-4.2, 2.3, 1.7, 0.7], [0, 2.25, 2.05, 0.85], [3.6, 2.3, 1.7, 0.7], [5.4, 2.4, 0.2, 0.2]], 0, () => belly, 14);
  for (const side of [1, -1]) {
    const wing = (x: number, y: number, z: number, chord: number, thick: number) => ({ at: [x * side, y, z] as Point, chord, thick: [0, thick, 0] as Point });
    skin.foil([wing(1.2, 2.2, 4.1, 7.2, 0.62), wing(6.2, 2.7, 1.5, 4, 0.38), wing(16.3, 3.55, -3.4, 1.7, 0.16), wing(17, 3.72, -3.9, 1.5, 0.12)], (_, column) => column === 0 || column === 7 ? 0xe2e6e8 : metal);
    const sharklet = (x: number, y: number, z: number, chord: number) => ({ at: [x * side, y, z] as Point, chord, thick: [-0.07 * side, 0.03, 0] as Point });
    skin.foil([sharklet(17, 3.72, -3.9, 1.5), sharklet(17.55, 4.3, -4.35, 1.2), sharklet(17.9, 6, -5.4, 0.6)], () => teal);
    // Flap-track fairings.
    for (const x of [4.6, 8.4, 11.8]) skin.body([[-5.1 - x * 0.05, 2.45 + x * 0.06, 0.03, 0.03], [-3.6 - x * 0.05, 2.25 + x * 0.06, 0.16, 0.2], [-1.4 - x * 0.1, 2.4 + x * 0.06, 0.04, 0.04]], x * side, () => 0xa9b0b5, 8);
    // Engine: nacelle, polished lip, fan and hot core, hung ahead of the wing.
    const x = 5.75 * side;
    const y = 1.5;
    skin.body([[1.2, y, 0.78, 0.78], [2.4, y, 1.02, 1.02], [4, y, 1.12, 1.12], [5.4, y, 1.08, 1.08], [5.85, y, 0.98, 0.98], [5.95, y, 0.9, 0.9], [5.6, y, 0.84, 0.84], [5, y, 0.82, 0.82]], x, (row) => row < 3 ? white : row < 6 ? 0xd9dee2 : 0x59626a, 18);
    skin.body([[5, y, 0.82, 0.82], [5.02, y, 0.28, 0.28], [5.5, y, 0.02, 0.02]], x, (row, column) => row ? 0xd8dcdf : column % 2 ? 0x2b3238 : 0x3d464d, 18);
    skin.body([[-0.3, y, 0.05, 0.05], [0.3, y, 0.34, 0.34], [1.25, y, 0.5, 0.5], [1.22, y, 0.78, 0.78]], x, (row) => row < 2 ? 0x6d6a66 : 0x30363b, 14);
    skin.foil([{ at: [x, 2.35, 4.2], chord: 5, thick: [0.16, 0, 0] }, { at: [x, 2.95, 2.3], chord: 3.6, thick: [0.14, 0, 0] }], () => white);
    // Tailplane.
    const plane = (px: number, py: number, z: number, chord: number, thick: number) => ({ at: [px * side, py, z] as Point, chord, thick: [0, thick, 0] as Point });
    skin.foil([plane(0.4, 4.9, -14, 3.6, 0.28), plane(6.2, 5.45, -17.3, 1.4, 0.12)], (_, column) => column === 0 || column === 7 ? 0xe2e6e8 : metal);
  }
  // Fin: teal, with the sun setting into a coral band across it.
  const fin = (y: number, z: number, chord: number, thick: number) => ({ at: [0, y, z] as Point, chord, thick: [thick, 0, 0] as Point });
  const finAt = (t: number) => fin(5.5 + 6.3 * t, -11.8 - 5.3 * t, 6 - 3.9 * t, 0.3 - 0.16 * t);
  skin.foil([fin(5.3, -9.6, 8, 0.1), finAt(0), finAt(0.3), finAt(0.42), finAt(0.54), finAt(1)], (row) => row === 3 ? coral : row === 2 ? sun : teal);
  for (const side of [1, -1]) {
    const center: Point = [0.34 * side, 9.6, -16.6];
    const rim = Array.from({ length: 17 }, (_, i) => [center[0], center[1] + Math.sin(i / 16 * Math.PI * 2) * 0.8, center[2] + Math.cos(i / 16 * Math.PI * 2) * 0.8 * side] as Point);
    skin.sheet([rim.map(() => center), rim], () => sun);
  }

  const gear = new Skin();
  const wheel = (x: number, z: number, radius: number, width: number) => {
    const ring = (at: number, r: number) => Array.from({ length: 14 }, (_, i) => [x + at, radius + Math.sin(i / 14 * Math.PI * 2) * r, z + Math.cos(i / 14 * Math.PI * 2) * r] as Point);
    gear.sheet([ring(-width, 0.01), ring(-width, radius * 0.5), ring(-width, radius * 0.95), ring(0, radius), ring(width, radius * 0.95), ring(width, radius * 0.5), ring(width, 0.01)], (row) => row === 0 || row === 5 ? 0xaab0b4 : 0x22262a, true);
  };
  const strut = (x: number, z: number, top: number, radius: number) => gear.sheet([0.55, top].map((y) => Array.from({ length: 8 }, (_, i) => [x + Math.cos(i / 8 * Math.PI * 2) * radius, y, z + Math.sin(i / 8 * Math.PI * 2) * radius] as Point)), () => 0xc9cdd0, true);
  for (const side of [1, -1]) {
    for (const x of [3.35, 4.25]) wheel(x * side, -1.9, 0.58, 0.2);
    strut(3.8 * side, -1.9, 2.5, 0.17);
    wheel(0.28 * side, 12.8, 0.4, 0.13);
  }
  strut(0, 12.8, 2, 0.13);
  return { skin: skin.finish(), gear: gear.finish() };
}

export interface AirlinerLights { port: THREE.MeshStandardMaterial; starboard: THREE.MeshStandardMaterial; tail: THREE.MeshStandardMaterial; beacon: THREE.MeshStandardMaterial }

/** One aircraft of its own, so what happens to its paint stays with it. */
export function createAirliner(ghost = false): THREE.Group {
  shapes ??= shape();
  const plane = new THREE.Group();
  const paint = new THREE.MeshStandardMaterial(ghost ? { color: 0x8be4b0, transparent: true, opacity: 0.6, side: THREE.DoubleSide } : { vertexColors: true, roughness: 0.38, metalness: 0.08, side: THREE.DoubleSide });
  for (const part of ["skin", "gear"] as const) {
    const mesh = new THREE.Mesh(shapes[part], paint);
    mesh.name = part;
    mesh.userData.sharedGeometry = true;
    mesh.castShadow = mesh.receiveShadow = true;
    plane.add(mesh);
  }
  if (ghost) return plane;
  const lamp = (color: number, glow: number, x: number, y: number, z: number) => {
    const material = new THREE.MeshStandardMaterial({ color, emissive: glow, emissiveIntensity: 0 });
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), material);
    mesh.position.set(x * scale, y * scale, z * scale);
    plane.add(mesh);
    return material;
  };
  // Red on the left wingtip, green on the right, white at the tail and a red beacon on top.
  const lights: AirlinerLights = {
    port: lamp(0x5a1712, 0xff2a1a, 17.3, 3.85, -3.9), starboard: lamp(0x10461f, 0x2aff5a, -17.3, 3.85, -3.9),
    tail: lamp(0xd8d4c8, 0xfff4d8, 0, 4.95, -18.9), beacon: lamp(0x6a1a12, 0xff3a20, 0, 5.95, 2),
  };
  plane.userData.lights = lights;
  return plane;
}
