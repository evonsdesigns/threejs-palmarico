import * as THREE from "three";
import type { Commodity } from "../logic/inventory";

/**
 * What a handcart is carrying, modelled after the good itself: logs, planks, sacks, fruit,
 * ore, barrels, boxes and so on. Built to sit on the cart bed (about 0.8 × 1 units, top of
 * the bed at y = 0) and shared geometries/materials keep forty carts cheap.
 */

const geometries = new Map<string, THREE.BufferGeometry>();
function geometry(key: string, make: () => THREE.BufferGeometry) {
  let found = geometries.get(key);
  if (!found) geometries.set(key, found = make());
  return found;
}
const materials = new Map<number, THREE.MeshStandardMaterial>();
function material(color: number, metalness = 0, roughness = 0.85) {
  const key = color * 10 + Math.round(metalness * 9);
  let found = materials.get(key);
  if (!found) materials.set(key, found = new THREE.MeshStandardMaterial({ color, metalness, roughness }));
  return found;
}

type Builder = (add: (shape: THREE.BufferGeometry, color: number, x: number, y: number, z: number, options?: { rx?: number; ry?: number; rz?: number; scale?: [number, number, number]; metal?: number }) => void) => void;

const shapes = {
  log: () => geometry("log", () => new THREE.CylinderGeometry(0.13, 0.14, 1.05, 9)),
  plank: () => geometry("plank", () => new THREE.BoxGeometry(0.2, 0.05, 1.05)),
  sack: () => geometry("sack", () => new THREE.SphereGeometry(0.2, 10, 8)),
  ball: () => geometry("ball", () => new THREE.SphereGeometry(0.1, 8, 6)),
  cob: () => geometry("cob", () => new THREE.CapsuleGeometry(0.05, 0.22, 3, 6)),
  stalk: () => geometry("stalk", () => new THREE.CylinderGeometry(0.03, 0.035, 1.0, 5)),
  leaf: () => geometry("leaf", () => new THREE.BoxGeometry(0.3, 0.04, 0.42)),
  crown: () => geometry("crown", () => new THREE.ConeGeometry(0.06, 0.16, 5)),
  rock: () => geometry("rock", () => new THREE.DodecahedronGeometry(0.15, 0)),
  nugget: () => geometry("nugget", () => new THREE.DodecahedronGeometry(0.06, 0)),
  barrel: () => geometry("barrel", () => new THREE.CylinderGeometry(0.17, 0.17, 0.4, 12)),
  hoop: () => geometry("hoop", () => new THREE.CylinderGeometry(0.178, 0.178, 0.04, 12)),
  box: () => geometry("box", () => new THREE.BoxGeometry(0.3, 0.12, 0.22)),
  crate: () => geometry("crate", () => new THREE.BoxGeometry(0.7, 0.18, 0.85)),
  can: () => geometry("can", () => new THREE.CylinderGeometry(0.06, 0.06, 0.12, 8)),
  fish: () => geometry("fish", () => new THREE.SphereGeometry(0.06, 8, 6)),
  slab: () => geometry("slab", () => new THREE.BoxGeometry(1, 1, 1)),
};

/** Fruit and sacks heaped in rows, with a little jitter so the pile looks loose. */
function heap(add: Parameters<Builder>[0], shape: THREE.BufferGeometry, colors: number[], spacing: number, layers: number, scale: [number, number, number] = [1, 1, 1], crown?: number, lying = false) {
  let n = 0;
  for (let layer = 0; layer < layers; layer++) {
    const across = Math.max(1, Math.floor(0.7 / spacing) - layer);
    const along = Math.max(1, Math.floor(0.9 / spacing) - layer);
    for (let i = 0; i < across; i++) {
      for (let j = 0; j < along; j++) {
        const jitter = Math.sin(++n * 12.9898) * 0.02;
        const x = (i - (across - 1) / 2) * spacing + jitter;
        const z = (j - (along - 1) / 2) * spacing - jitter;
        const y = spacing * 0.45 * scale[1] + layer * spacing * 0.75 * scale[1];
        // Cobs and bananas lie on their sides, every which way.
        add(shape, colors[n % colors.length], x, y, z, lying ? { scale, rx: Math.PI / 2, rz: n * 0.9 } : { scale, ry: n });
        if (crown !== undefined) add(shapes.crown(), crown, x, y + spacing * 0.5 * scale[1], z);
      }
    }
  }
}

/** Tins in a crate, some with a colored label. */
function cans(add: Parameters<Builder>[0], label: number) {
  add(shapes.crate(), 0xb8925b, 0, 0.09, 0);
  for (let i = 0; i < 12; i++) add(shapes.can(), i % 3 ? 0xb9bcc0 : label, ((i % 4) - 1.5) * 0.15, 0.24, (Math.floor(i / 4) - 1) * 0.24, { metal: 0.5 });
}

const builders: Record<Commodity, Builder> = {
  logs: (add) => {
    for (const [x, y] of [[-0.2, 0.14], [0.08, 0.14], [0.34, 0.14], [-0.06, 0.38], [0.21, 0.38]]) add(shapes.log(), 0x6b4a2e, x - 0.07, y, 0, { rx: Math.PI / 2 });
  },
  lumber: (add) => {
    for (let layer = 0; layer < 4; layer++) for (let i = 0; i < 3; i++) add(shapes.plank(), layer % 2 ? 0xd2a86e : 0xc79a62, (i - 1) * 0.22, 0.03 + layer * 0.055, 0);
  },
  sugar: (add) => {
    // Bundled cane stalks, tied with twine.
    for (let i = 0; i < 14; i++) add(shapes.stalk(), i % 3 ? 0xb9b26a : 0x8f9c4e, ((i % 5) - 2) * 0.12, 0.05 + Math.floor(i / 5) * 0.07, 0, { rx: Math.PI / 2 });
    for (const z of [-0.25, 0.25]) add(shapes.slab(), 0x8a6a3a, 0, 0.12, z, { scale: [0.62, 0.2, 0.03] });
  },
  tobacco: (add) => {
    // Bales of cured brown leaf.
    for (let layer = 0; layer < 3; layer++) for (const z of [-0.22, 0.22]) add(shapes.leaf(), layer % 2 ? 0x7a5a32 : 0x8a6a3a, 0, 0.04 + layer * 0.1, z, { scale: [2.2, 2.2, 1], ry: layer * 0.2 });
  },
  coffee: (add) => heap(add, shapes.sack(), [0xa5875a, 0x9a7b4f], 0.34, 2, [0.92, 0.62, 0.98]),
  corn: (add) => heap(add, shapes.cob(), [0xe2c052, 0xd8b13c, 0x9bb15a], 0.14, 3, [1, 1, 1], undefined, true),
  bananas: (add) => heap(add, shapes.cob(), [0xe8d34a, 0xb9c64a, 0xe1cc3c], 0.13, 3, [1.2, 1, 1.1], undefined, true),
  pineapple: (add) => heap(add, shapes.ball(), [0xd8a33c, 0xc8922e], 0.22, 2, [1, 1.4, 1], 0x3f7a3a),
  papaya: (add) => heap(add, shapes.ball(), [0xe08a3c, 0x9eae4a, 0xe8a04a], 0.22, 2, [1, 0.85, 1.5]),
  fish: (add) => {
    add(shapes.crate(), 0x8a6a48, 0, 0.09, 0);
    for (let i = 0; i < 8; i++) add(shapes.fish(), i % 2 ? 0x9fb7c2 : 0xb7c8cf, ((i % 4) - 1.5) * 0.15, 0.2, (Math.floor(i / 4) - 0.5) * 0.3, { scale: [0.8, 0.7, 3.2], ry: (i % 3 - 1) * 0.2 });
  },
  beef: (add) => {
    add(shapes.crate(), 0x8a6a48, 0, 0.09, 0);
    for (let i = 0; i < 6; i++) add(shapes.sack(), i % 2 ? 0x9a3a34 : 0xb5544a, ((i % 3) - 1) * 0.2, 0.24, (Math.floor(i / 3) - 0.5) * 0.36, { scale: [0.55, 0.5, 0.9] });
  },
  goat: (add) => {
    add(shapes.crate(), 0x8a6a48, 0, 0.09, 0);
    for (let i = 0; i < 8; i++) add(shapes.sack(), i % 2 ? 0xc27a6a : 0xb06a5c, ((i % 4) - 1.5) * 0.16, 0.23, (Math.floor(i / 4) - 0.5) * 0.36, { scale: [0.4, 0.4, 0.8] });
  },
  gold: (add) => {
    heap(add, shapes.rock(), [0x6f6a60, 0x5d5850], 0.26, 2, [1, 0.8, 1]);
    for (let i = 0; i < 7; i++) add(shapes.nugget(), 0xd9b33a, Math.sin(i * 2.3) * 0.25, 0.3, Math.cos(i * 1.7) * 0.32, { metal: 0.8 });
  },
  iron: (add) => heap(add, shapes.rock(), [0x6f6f72, 0x5a4e46, 0x7a6a5e], 0.26, 2, [1, 0.8, 1]),
  bauxite: (add) => heap(add, shapes.rock(), [0xa05a3c, 0x8a4a30, 0xb46a48], 0.26, 2, [1, 0.8, 1]),
  rum: (add) => {
    for (const z of [-0.22, 0.22]) {
      add(shapes.barrel(), 0x7a5232, 0, 0.2, z);
      for (const y of [0.08, 0.32]) add(shapes.hoop(), 0x3e3a36, 0, y, z, { metal: 0.5 });
    }
  },
  cigars: (add) => {
    for (let layer = 0; layer < 3; layer++) for (const [x, z] of [[-0.17, -0.25], [0.17, -0.25], [-0.17, 0.0], [0.17, 0.0], [-0.17, 0.25], [0.17, 0.25]]) {
      add(shapes.box(), layer % 2 ? 0x9a5a34 : 0x7a4428, x, 0.06 + layer * 0.12, z);
    }
  },
  jewelry: (add) => {
    add(shapes.slab(), 0x5d3a24, 0, 0.14, 0, { scale: [0.5, 0.28, 0.4] });
    add(shapes.slab(), 0xd9b33a, 0, 0.29, 0, { scale: [0.52, 0.03, 0.42], metal: 0.8 });
    for (const x of [-0.18, 0.18]) add(shapes.slab(), 0xd9b33a, x, 0.14, 0, { scale: [0.04, 0.3, 0.42], metal: 0.8 });
  },
  furniture: (add) => {
    // A small table, legs up, with a chair on top.
    add(shapes.slab(), 0x8a5a36, 0, 0.03, 0, { scale: [0.62, 0.05, 0.8] });
    for (const [x, z] of [[-0.26, -0.34], [0.26, -0.34], [-0.26, 0.34], [0.26, 0.34]]) add(shapes.slab(), 0x7a4e2e, x, 0.205, z, { scale: [0.05, 0.3, 0.05] });
    add(shapes.slab(), 0xa06a40, 0, 0.075, 0.05, { scale: [0.32, 0.04, 0.32] });
    add(shapes.slab(), 0xa06a40, 0, 0.275, -0.1, { scale: [0.32, 0.36, 0.04] });
  },
  "canned-fish": (add) => cans(add, 0x4a7a9a),
  "canned-pineapple": (add) => cans(add, 0xe0b23c),
  "canned-coffee": (add) => cans(add, 0x6b4428),
  "canned-fruit": (add) => cans(add, 0xb5463a),
  "freeze-dried-coffee": (add) => {
    // Glass jars with dark lids.
    add(shapes.crate(), 0xb8925b, 0, 0.09, 0);
    for (let i = 0; i < 12; i++) {
      const x = ((i % 4) - 1.5) * 0.15;
      const z = (Math.floor(i / 4) - 1) * 0.24;
      add(shapes.can(), 0x7a4a2a, x, 0.24, z);
      add(shapes.can(), 0x2f3a34, x, 0.31, z, { scale: [1.05, 0.2, 1.05] });
    }
  },
  "fine-jewelry": (add) => {
    // Velvet cases with gold clasps and a stone on each lid.
    for (const [x, z] of [[-0.18, -0.2], [0.18, -0.2], [-0.18, 0.2], [0.18, 0.2]]) {
      add(shapes.slab(), 0x3a2350, x, 0.1, z, { scale: [0.3, 0.2, 0.32] });
      add(shapes.slab(), 0xd9b33a, x, 0.21, z, { scale: [0.31, 0.02, 0.33], metal: 0.8 });
      add(shapes.nugget(), 0xc23a5a, x, 0.25, z, { metal: 0.5 });
    }
  },
  "machine-cigars": (add) => {
    for (let layer = 0; layer < 3; layer++) for (const [x, z] of [[-0.17, -0.25], [0.17, -0.25], [-0.17, 0.0], [0.17, 0.0], [-0.17, 0.25], [0.17, 0.25]]) {
      add(shapes.box(), layer % 2 ? 0xd8c9a0 : 0xb0483a, x, 0.06 + layer * 0.12, z);
    }
  },
  "spiced-rum": (add) => {
    for (const z of [-0.22, 0.22]) {
      add(shapes.barrel(), 0x9a4a2a, 0, 0.2, z);
      for (const y of [0.08, 0.32]) add(shapes.hoop(), 0xd9b33a, 0, y, z, { metal: 0.6 });
    }
  },
};

/** The load for a handcart carrying `good`, named "load". */
export function createCartLoad(good: Commodity): THREE.Group {
  const group = new THREE.Group();
  group.name = "load";
  group.userData.good = good;
  const build = builders[good] ?? builders.coffee;
  build((shape, color, x, y, z, options = {}) => {
    const mesh = new THREE.Mesh(shape, material(color, options.metal ?? 0, options.metal ? 0.4 : 0.85));
    mesh.position.set(x, y, z);
    mesh.rotation.set(options.rx ?? 0, options.ry ?? 0, options.rz ?? 0);
    if (options.scale) mesh.scale.set(...options.scale);
    mesh.castShadow = true;
    group.add(mesh);
  });
  return group;
}
