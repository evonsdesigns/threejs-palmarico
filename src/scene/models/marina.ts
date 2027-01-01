import * as THREE from "three";
import type { Kit } from "./kit";
import { palm } from "./mid-housing-parts";

/** A hull with a pointed bow toward +z; heights are above the waterline. */
function hull({ solid }: Kit, color: number, x: number, z: number, length: number, beam: number, height: number) {
  const half = beam / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half * 0.85, length / 2);
  shape.lineTo(-half, 0);
  shape.quadraticCurveTo(-half * 0.8, -length * 0.36, 0, -length / 2);
  shape.quadraticCurveTo(half * 0.8, -length * 0.36, half, 0);
  shape.lineTo(half * 0.85, length / 2);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height + 0.3, bevelEnabled: false });
  geometry.rotateX(-Math.PI / 2);
  solid(geometry, color, x, -0.3, z);
}

function sailboat(kit: Kit, x: number, z: number, color: number) {
  const { box, solid } = kit;
  hull(kit, color, x, z, 3.5, 1.05, 0.5);
  box(0xa98258, x, 0.52, z - 0.35, 0.72, 0.05, 1.9);
  box(0xf1eddf, x, 0.68, z + 0.15, 0.56, 0.3, 1.05);
  box(0x3c5663, x, 0.7, z + 0.15, 0.58, 0.11, 0.8);
  solid(new THREE.CylinderGeometry(0.03, 0.045, 4.2, 8), 0xd9d2c0, x, 2.6, z + 0.35);
  // The mainsail is furled along the boom.
  const sail = solid(new THREE.CylinderGeometry(0.1, 0.07, 1.6, 8), 0xf5eee0, x, 1.25, z - 0.5);
  sail.rotation.x = Math.PI / 2;
}

function motorYacht(kit: Kit, x: number, z: number) {
  const { box } = kit;
  hull(kit, 0xf3f1ea, x, z, 3.7, 1.35, 0.62);
  hull(kit, 0x2f4a63, x, z, 3.72, 1.37, 0.16);
  box(0xa98258, x, 0.64, z - 1.2, 0.95, 0.04, 1.0);
  box(0xf3f1ea, x, 0.9, z + 0.05, 0.98, 0.52, 1.5);
  box(0x26343f, x, 0.96, z + 0.05, 1.0, 0.2, 1.52);
  box(0xf3f1ea, x, 1.2, z - 0.1, 1.06, 0.08, 1.75);
  box(0xf3f1ea, x, 1.42, z + 0.05, 0.7, 0.36, 0.65);
  box(0xd9d2c0, x, 1.85, z - 0.1, 0.05, 0.6, 0.05);
}

export function buildMarina(kit: Kit) {
  const { box } = kit;
  // Only the back of the lot is sure to be land; from there on everything stands on piles.
  box(0x9e9b8d, 0, 0.04, -3.95, 15.6, 0.08, 3.9);
  const deck = (x: number, z: number, width: number, depth: number) => {
    box(0x6b5742, x, 0.14, z, width, 0.24, depth);
    const across = width > depth;
    const length = across ? width : depth;
    for (let at = -length / 2 + 0.24; at < length / 2 - 0.1; at += 0.46) {
      box(0xa08664, across ? x + at : x, 0.29, across ? z : z + at, across ? 0.41 : width, 0.08, across ? depth : 0.41);
    }
  };
  deck(0, -0.5, 15.4, 3.1);
  for (let x = -7.4; x <= 7.5; x += 2.1) for (const z of [-1.8, 0.85]) box(0x6b5742, x, -1.43, z, 0.2, 3.2, 0.2);
  for (const x of [-6.6, 0, 6.6]) {
    deck(x, 3.45, 1.3, 4.8);
    for (const z of [1.9, 3.7, 5.6]) for (const side of [-0.55, 0.55]) box(0x6b5742, x + side, -1.2, z, 0.18, 3.6, 0.18);
    // A lamp at the end of each pier.
    box(0xe6dfc9, x, 1.1, 5.55, 0.09, 1.6, 0.09);
    kit.litBox(0xf1ead6, x, 1.98, 5.55, 0.24, 0.24, 0.24);
  }

  // Clubhouse with a glazed front and a veranda over the water.
  box(0xe6dfc9, -3.1, 0.2, -3.7, 8.0, 0.32, 4.2);
  box(0xe9e2cf, -3.1, 1.85, -3.7, 7.6, 3.0, 3.9);
  box(0x5f91a3, -3.1, 0.72, -3.7, 7.7, 0.42, 4.0);
  box(0xf1ead6, -3.1, 3.42, -3.4, 8.1, 0.18, 4.9);
  box(0xb46943, -3.1, 3.62, -3.4, 8.4, 0.22, 5.1);
  for (const x of [-6.0, -4.75, -1.45, -0.2]) kit.frontWindow(x, 2.05, -1.72, 0.85, 1.35);
  box(0x6d4e36, -3.1, 1.5, -1.7, 1.3, 2.3, 0.12);
  box(0xc9b16f, -2.7, 1.45, -1.61, 0.07, 0.08, 0.06);
  for (const x of [-6.9, -5.0, -1.2, 0.7]) box(0xf1ead6, x, 1.85, -1.1, 0.18, 3.0, 0.18);
  for (const z of [-4.5, -2.9]) kit.window(0.74, 2.05, z, 0.8, 1.2, Math.PI / 2);
  // Dinghies laid up ashore, and mooring posts along the quay.
  for (const [x, color] of [[3.1, 0x4f7e91], [4.9, 0xb2553c]] as const) {
    box(0x6d4e36, x, 0.2, -3.9, 1.1, 0.24, 0.2);
    box(0x6d4e36, x, 0.2, -2.9, 1.1, 0.24, 0.2);
    hull(kit, color, x, -3.4, 2.3, 0.95, 0.5);
  }
  for (const x of [-5.3, -3.3, -1.3, 1.3, 3.3, 5.3]) box(0x4f412f, x, 0.55, 0.85, 0.18, 0.5, 0.18);
  palm(kit, 1.9, -4.5, 3.6, 0.48, -0.15);
  palm(kit, 6.1, -4.6, 3.2, 0.42, 0.2);

  const boats = kit.afloat();
  sailboat(boats, -4.7, 4.45, 0xf1eddf);
  motorYacht(boats, -1.85, 4.3);
  sailboat(boats, 1.75, 4.45, 0x35586e);
  motorYacht(boats, 4.6, 4.3);
}
