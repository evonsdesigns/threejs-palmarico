import * as THREE from "three";
import type { Kit } from "./kit";

/** Garden plants, one tile (4 units) each: beds, hedge, shrubs and single trees. */
const soil = 0x5b4632;
const leaf = 0x4d7a36;
const darkLeaf = 0x3b632d;
const blossoms = [0xd9476a, 0xf0b63c, 0xf4efe4, 0xb35bc0];

/** Repeatable scatter, so every bed of a kind is drawn the same way. */
function scatter(seed: number) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

/** A leafy clump: a faceted ball squashed towards the ground. */
function clump(kit: Kit, color: number, x: number, y: number, z: number, radius: number, squash = 0.8) {
  const mesh = kit.solid(new THREE.IcosahedronGeometry(radius, 1), color, x, y, z);
  mesh.scale.set(1, squash, 1);
  mesh.rotation.y = x * 3 + z * 5;
  return mesh;
}

export function buildFlowers(kit: Kit) {
  const next = scatter(17);
  const bed = kit.solid(new THREE.CylinderGeometry(1.6, 1.75, 0.18, 14), soil, 0, 0.09, 0);
  bed.receiveShadow = true;
  for (let i = 0; i < 46; i++) {
    const angle = next() * Math.PI * 2;
    const radius = Math.sqrt(next()) * 1.45;
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const height = 0.3 + next() * 0.3;
    kit.box(leaf, x, 0.18 + height / 2, z, 0.05, height, 0.05);
    kit.box(darkLeaf, x, 0.28, z, 0.26, 0.05, 0.12, 0.3, angle);
    const color = blossoms[Math.min(blossoms.length - 1, Math.floor(radius / 1.45 * blossoms.length))];
    kit.box(color, x, 0.2 + height, z, 0.2, 0.09, 0.2, 0.25, angle);
    kit.box(color, x, 0.21 + height, z, 0.2, 0.08, 0.2, 0.25, angle + Math.PI / 4);
  }
}

export function buildHedgerow(kit: Kit) {
  const next = scatter(29);
  // Runs the full width of the tile, so neighbours join into one hedge.
  kit.box(darkLeaf, 0, 0.62, 0, 4, 1.24, 0.95);
  kit.box(leaf, 0, 1.2, 0, 4, 0.16, 0.85);
  for (let i = 0; i < 54; i++) {
    const front = next() < 0.5 ? -1 : 1;
    const top = next() < 0.3;
    kit.box(next() < 0.5 ? leaf : 0x5c8a40, (next() - 0.5) * 3.8, top ? 1.27 : 0.15 + next() * 1.05,
      top ? (next() - 0.5) * 0.8 : front * 0.48, 0.3, 0.16, 0.12, next() - 0.5, next() * 3);
  }
}

export function buildShrubs(kit: Kit) {
  clump(kit, darkLeaf, -0.85, 0.55, -0.45, 0.85);
  clump(kit, leaf, 0.75, 0.65, -0.6, 0.95);
  clump(kit, 0x6a8f3f, 0.1, 0.42, 0.8, 0.68);
  clump(kit, darkLeaf, 1.15, 0.32, 0.75, 0.5);
  clump(kit, leaf, -1.2, 0.3, 0.7, 0.48);
  const next = scatter(43);
  // Hibiscus on the two larger bushes.
  for (const [x, y, z, radius] of [[-0.85, 0.55, -0.45, 0.85], [0.75, 0.65, -0.6, 0.95]]) for (let i = 0; i < 7; i++) {
    const angle = next() * Math.PI * 2;
    const rise = 0.15 + next() * 0.7;
    const out = Math.sqrt(1 - rise * rise) * radius;
    kit.box(0xd8405e, x + Math.cos(angle) * out, y + rise * radius * 0.8, z + Math.sin(angle) * out, 0.2, 0.14, 0.2, 0.4, angle);
  }
}

/** A broad flamboyant tree in flower. */
export function buildShadeTree(kit: Kit) {
  const bark = 0x7a6248;
  kit.solid(new THREE.CylinderGeometry(0.2, 0.34, 2.6, 8), bark, 0, 1.3, 0);
  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2 + 0.4;
    const limb = kit.solid(new THREE.CylinderGeometry(0.08, 0.15, 1.7, 6), bark, Math.cos(angle) * 0.6, 2.95, Math.sin(angle) * 0.6);
    limb.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(angle), 1.1, Math.sin(angle)).normalize());
    clump(kit, i % 2 ? leaf : darkLeaf, Math.cos(angle) * 0.97, 3.75, Math.sin(angle) * 0.97, 1.08, 0.55);
  }
  clump(kit, leaf, 0, 4.15, 0, 1.4, 0.6);
  const next = scatter(71);
  for (let i = 0; i < 40; i++) {
    const angle = next() * Math.PI * 2;
    const radius = next() * 1.7;
    kit.box(0xd9532f, Math.cos(angle) * radius, 4.95 - radius * radius * 0.28, Math.sin(angle) * radius, 0.32, 0.12, 0.28, next() - 0.5, angle);
  }
}

/** A royal palm: a smooth pale trunk, a green crownshaft and arching fronds. */
export function buildPalmTree(kit: Kit) {
  kit.solid(new THREE.CylinderGeometry(0.17, 0.3, 5.2, 10), 0xb3a78f, 0, 2.6, 0);
  kit.solid(new THREE.CylinderGeometry(0.12, 0.2, 0.9, 10), 0x6f9a48, 0, 5.6, 0);
  for (let frond = 0; frond < 11; frond++) {
    const angle = frond * Math.PI * 2 / 11;
    const lift = frond % 2 ? 0.75 : 0.35;
    const point = (t: number) => ({ out: 1.98 * t, y: 6 + lift * Math.sin(Math.PI * t * 0.8) - 1.5 * t * t });
    for (let part = 0; part < 6; part++) {
      const from = point(part / 6);
      const to = point((part + 1) / 6);
      const out = (from.out + to.out) / 2;
      const length = Math.hypot(to.out - from.out, to.y - from.y);
      const width = 0.2 + 0.5 * Math.sin(Math.PI * (part + 0.8) / 6.6);
      kit.box(frond % 3 ? leaf : darkLeaf, Math.sin(angle) * out, (from.y + to.y) / 2, Math.cos(angle) * out,
        width, 0.05, length + 0.05, Math.atan2(from.y - to.y, to.out - from.out), angle);
    }
  }
}
