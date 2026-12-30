import * as THREE from "three";

/**
 * Small visible additions for installed industry upgrades (building-upgrades.ts): a shed,
 * greenhouse, ore crusher and so on, tucked into the back corners of the lot, and glazed
 * roof lanterns for Skylights. Built in the building's local frame (centre of the
 * footprint, ground at y = 0, front towards +z) so they turn with the building.
 */

const materials = new Map<string, THREE.MeshStandardMaterial>();
function material(color: number, options: { opacity?: number; metalness?: number; roughness?: number; emissive?: number } = {}) {
  const key = `${color}|${options.opacity ?? 1}|${options.metalness ?? 0}|${options.roughness ?? 0.85}|${options.emissive ?? 0}`;
  let found = materials.get(key);
  if (!found) {
    found = new THREE.MeshStandardMaterial({
      color, roughness: options.roughness ?? 0.85, metalness: options.metalness ?? 0,
      transparent: (options.opacity ?? 1) < 1, opacity: options.opacity ?? 1,
      emissive: options.emissive ?? 0x000000,
    });
    materials.set(key, found);
  }
  return found;
}

const colors = {
  plank: 0x8f6a44, darkWood: 0x5d4330, roofTin: 0x8e8a80, rust: 0x8a5a3a, steel: 0x6c7176, darkSteel: 0x464a4e,
  glass: 0xbfe3e6, leaf: 0x4f8a3c, brick: 0x9a5a44, soot: 0x3b3633, stone: 0xb9ad94, gold: 0xd9b33a,
  white: 0xe8e6df, blueGray: 0x7d8e99, green: 0x4c6b46, chips: 0xa77a4a,
};

type Part = (group: THREE.Group, size: number) => void;

function box(group: THREE.Group, color: number, x: number, y: number, z: number, w: number, h: number, d: number, options?: Parameters<typeof material>[1]) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material(color, options));
  mesh.position.set(x, y + h / 2, z);
  group.add(mesh);
  return mesh;
}

function cylinder(group: THREE.Group, color: number, x: number, y: number, z: number, top: number, bottom: number, h: number, options?: Parameters<typeof material>[1]) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(top, bottom, h, 12), material(color, options));
  mesh.position.set(x, y + h / 2, z);
  group.add(mesh);
  return mesh;
}

/** A lean-to roof sloping down towards +z. */
function leanTo(group: THREE.Group, color: number, y: number, w: number, d: number, rise: number) {
  const roof = box(group, color, 0, y, 0, w + 0.2, 0.08, Math.hypot(d + 0.2, rise));
  roof.rotation.x = Math.atan2(rise, d + 0.2);
  roof.position.y = y + rise / 2;
}

const parts: Record<string, Part> = {
  // Ducts rising from a squat fan house, each capped with a cowl.
  "exhaust-fans": (g, s) => {
    box(g, colors.blueGray, 0, 0, 0, s * 0.9, s * 0.35, s * 0.6, { metalness: 0.3 });
    for (const x of [-0.25, 0.25]) {
      cylinder(g, colors.steel, x * s, s * 0.35, 0, s * 0.1, s * 0.1, s * 0.75, { metalness: 0.6, roughness: 0.4 });
      cylinder(g, colors.darkSteel, x * s, s * 1.1, 0, s * 0.05, s * 0.18, s * 0.12, { metalness: 0.5 });
      const fan = cylinder(g, colors.soot, x * s, s * 0.1, s * 0.31, s * 0.13, s * 0.13, 0.05);
      fan.rotation.x = Math.PI / 2;
    }
  },
  // A tin-roofed machine shop with a lathe under its open front.
  "machining-center": (g, s) => {
    box(g, colors.brick, 0, 0, -s * 0.2, s, s * 0.55, s * 0.45);
    for (const x of [-0.45, 0.45]) box(g, colors.darkWood, x * s, 0, s * 0.35, 0.1, s * 0.5, 0.1);
    leanTo(g, colors.roofTin, s * 0.52, s, s * 0.95, s * 0.14);
    box(g, colors.green, 0, 0, s * 0.2, s * 0.6, s * 0.2, s * 0.2);
    const spindle = cylinder(g, colors.steel, 0, s * 0.1, s * 0.2, s * 0.05, s * 0.05, s * 0.45, { metalness: 0.7, roughness: 0.3 });
    spindle.rotation.z = Math.PI / 2;
    spindle.position.y = s * 0.27;
  },
  // A glazed arrivals lounge under a broad white roof.
  "enhanced-terminal": (g, s) => {
    box(g, colors.stone, 0, 0, 0, s, 0.12, s * 0.8);
    box(g, colors.glass, 0, 0.12, 0, s * 0.9, s * 0.4, s * 0.68, { opacity: 0.55, roughness: 0.2 });
    for (const x of [-0.45, 0, 0.45]) box(g, colors.white, x * s, 0.12, s * 0.35, 0.1, s * 0.4, 0.1);
    box(g, colors.white, 0, s * 0.4 + 0.12, 0, s, s * 0.08, s * 0.8);
  },
  // A slim tower with a glazed cab, a mast and a red lamp.
  "control-tower": (g, s) => {
    cylinder(g, colors.white, 0, 0, 0, s * 0.18, s * 0.24, s * 1.7);
    cylinder(g, colors.blueGray, 0, s * 1.7, 0, s * 0.34, s * 0.26, s * 0.1);
    cylinder(g, colors.glass, 0, s * 1.8, 0, s * 0.38, s * 0.32, s * 0.3, { opacity: 0.6, roughness: 0.2 });
    cylinder(g, colors.white, 0, s * 2.1, 0, s * 0.3, s * 0.4, s * 0.1);
    cylinder(g, colors.darkSteel, 0, s * 2.2, 0, 0.03, 0.03, s * 0.4);
    cylinder(g, 0xc0392b, 0, s * 2.6, 0, 0.07, 0.07, 0.12, { emissive: 0x7a1a12 });
  },
  // A plank tool shed with a tin lean-to roof and a saw blade hung on the wall.
  toolshop: (g, s) => {
    box(g, colors.plank, 0, 0, 0, s, s * 0.55, s * 0.8);
    leanTo(g, colors.roofTin, s * 0.55, s, s * 0.8, s * 0.12);
    box(g, colors.darkWood, 0, 0, s * 0.401, s * 0.3, s * 0.42, 0.04);
    const blade = cylinder(g, colors.steel, s * 0.3, s * 0.2, s * 0.42, s * 0.12, s * 0.12, 0.03, { metalness: 0.6, roughness: 0.4 });
    blade.rotation.x = Math.PI / 2;
  },
  // A small glasshouse beside rows of seedlings.
  "horticulture-station": (g, s) => {
    box(g, colors.darkWood, -s * 0.15, 0, 0, s * 0.7, 0.12, s * 0.8);
    box(g, colors.glass, -s * 0.15, 0.12, 0, s * 0.66, s * 0.42, s * 0.76, { opacity: 0.45, roughness: 0.2 });
    box(g, colors.glass, -s * 0.15, s * 0.54, 0, s * 0.5, s * 0.06, s * 0.76, { opacity: 0.45, roughness: 0.2 });
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 2; i++) cylinder(g, colors.leaf, s * (0.28 + i * 0.13), 0, (row - 1) * s * 0.28, 0, s * 0.06, s * 0.16);
    }
  },
  // A rusty steel hopper on legs feeding a jaw crusher.
  crusher: (g, s) => {
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, colors.darkSteel, x * s * 0.25, 0, z * s * 0.25, 0.12, s * 0.5, 0.12);
    cylinder(g, colors.rust, 0, s * 0.5, 0, s * 0.42, s * 0.2, s * 0.4, { metalness: 0.4 });
    box(g, colors.steel, 0, s * 0.18, s * 0.38, s * 0.3, s * 0.3, s * 0.25, { metalness: 0.5, roughness: 0.5 });
  },
  // A tilted vibrating screen deck over a chute and a heap of sorted ore.
  screener: (g, s) => {
    box(g, colors.darkSteel, 0, 0, 0, s * 0.8, s * 0.3, s * 0.5, { metalness: 0.4 });
    const deck = box(g, colors.steel, 0, s * 0.42, 0, s * 0.9, 0.1, s * 0.55, { metalness: 0.5, roughness: 0.45 });
    deck.rotation.z = 0.2;
    for (let i = -2; i <= 2; i++) box(g, colors.darkSteel, i * s * 0.16, s * 0.46, 0, 0.04, 0.04, s * 0.55);
    cylinder(g, 0x7d7a72, s * 0.15, 0, s * 0.42, 0, s * 0.22, s * 0.2);
  },
  // A brick smokehouse with a sooty chimney.
  smokehouse: (g, s) => {
    box(g, colors.brick, 0, 0, 0, s * 0.7, s * 0.55, s * 0.7);
    leanTo(g, colors.soot, s * 0.55, s * 0.7, s * 0.7, s * 0.1);
    box(g, colors.soot, -s * 0.22, s * 0.55, -s * 0.2, s * 0.16, s * 0.4, s * 0.16);
    box(g, colors.darkWood, 0, 0, s * 0.351, s * 0.22, s * 0.36, 0.04);
  },
  // A stone guild hall with a gilded emblem over the door.
  "jewelers-guild": (g, s) => {
    box(g, colors.stone, 0, 0, 0, s * 0.8, s * 0.5, s * 0.6);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(s * 0.5, s * 0.28, 4), material(0x9a4a3a));
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1, 1, 0.75);
    roof.position.set(0, s * 0.5 + s * 0.14, 0);
    g.add(roof);
    cylinder(g, colors.gold, 0, s * 0.32, s * 0.31, s * 0.08, s * 0.08, 0.04, { metalness: 0.8, roughness: 0.3 }).rotation.x = Math.PI / 2;
    box(g, colors.darkWood, 0, 0, s * 0.301, s * 0.2, s * 0.28, 0.04);
  },
  // A blue-gray workshop annex with an exhaust stack.
  "finishing-shop": (g, s) => {
    box(g, colors.blueGray, 0, 0, 0, s * 0.85, s * 0.5, s * 0.7);
    leanTo(g, colors.roofTin, s * 0.5, s * 0.85, s * 0.7, s * 0.1);
    cylinder(g, colors.steel, s * 0.3, s * 0.5, -s * 0.2, 0.09, 0.09, s * 0.55, { metalness: 0.6, roughness: 0.4 });
    for (let i = -1; i <= 1; i++) box(g, colors.glass, i * s * 0.25, s * 0.22, s * 0.351, s * 0.16, s * 0.14, 0.03, { roughness: 0.2 });
  },
  // A green mulching machine with an intake hopper and a heap of chips.
  "mulching-machinery": (g, s) => {
    box(g, colors.green, -s * 0.1, 0.18, 0, s * 0.55, s * 0.35, s * 0.4, { metalness: 0.3, roughness: 0.6 });
    for (const x of [-0.3, 0.1]) cylinder(g, colors.darkSteel, x * s, 0, s * 0.22, 0.18, 0.18, 0.1).rotation.x = Math.PI / 2;
    cylinder(g, colors.green, -s * 0.25, s * 0.53, 0, s * 0.2, s * 0.1, s * 0.22, { metalness: 0.3 });
    const chute = box(g, colors.darkSteel, s * 0.25, s * 0.35, 0, s * 0.3, 0.06, s * 0.14, { metalness: 0.4 });
    chute.rotation.z = -0.5;
    cylinder(g, colors.chips, s * 0.36, 0, 0, 0, s * 0.24, s * 0.22);
  },
  // A white insulated cold store with roof fans.
  "flash-freezer": (g, s) => {
    box(g, colors.white, 0, 0, 0, s * 0.85, s * 0.55, s * 0.7, { roughness: 0.6 });
    for (const x of [-0.2, 0.2]) {
      cylinder(g, colors.darkSteel, x * s, s * 0.55, 0, s * 0.13, s * 0.13, 0.12, { metalness: 0.5 });
      cylinder(g, colors.steel, x * s, s * 0.67, 0, s * 0.1, s * 0.1, 0.03, { metalness: 0.6 });
    }
    box(g, colors.steel, 0, 0, s * 0.351, s * 0.26, s * 0.42, 0.04, { metalness: 0.5 });
  },
};

Object.assign(parts, {
  // A drum turning ore past magnets, over two bins.
  separator: (g, s) => {
    for (const x of [-0.3, 0.3]) box(g, colors.darkSteel, x * s, 0, 0, s * 0.3, s * 0.25, s * 0.5, { metalness: 0.4 });
    cylinder(g, colors.steel, 0, s * 0.2, 0, s * 0.22, s * 0.22, s * 0.7, { metalness: 0.6, roughness: 0.4 }).rotation.z = Math.PI / 2;
    box(g, 0xa03a30, 0, s * 0.76, 0, s * 0.3, s * 0.1, s * 0.2);
  },
  // An open packing shed with stacked crates.
  "packing-house": (g, s) => {
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) box(g, colors.darkWood, x * s * 0.4, 0, z * s * 0.32, 0.1, s * 0.55, 0.1);
    leanTo(g, colors.roofTin, s * 0.55, s * 0.85, s * 0.7, s * 0.12);
    for (const [x, y] of [[-0.2, 0], [0.12, 0], [-0.04, 0.22]]) box(g, colors.plank, x * s, y * s, 0, s * 0.28, s * 0.22, s * 0.28);
  },
  // A humidor annex with a cooling unit.
  "climate-control": (g, s) => {
    box(g, colors.white, 0, 0, 0, s * 0.7, s * 0.5, s * 0.6);
    box(g, colors.steel, 0, s * 0.5, 0, s * 0.4, s * 0.18, s * 0.35, { metalness: 0.5 });
    cylinder(g, colors.darkSteel, 0, s * 0.68, 0, s * 0.12, s * 0.12, 0.05, { metalness: 0.5 });
  },
  // A rolling machine under a hood, with a conveyor.
  "auto-roller": (g, s) => {
    box(g, colors.green, -s * 0.15, 0, 0, s * 0.5, s * 0.4, s * 0.45, { metalness: 0.3 });
    box(g, colors.darkSteel, s * 0.28, s * 0.22, 0, s * 0.4, 0.08, s * 0.25, { metalness: 0.4 });
    for (const x of [0.16, 0.42]) box(g, colors.darkSteel, x * s, 0, 0, 0.08, s * 0.22, s * 0.2);
    cylinder(g, colors.steel, -s * 0.15, s * 0.4, 0, s * 0.08, s * 0.08, s * 0.25, { metalness: 0.6 });
  },
  // Two copper steeping vats.
  "flavoring-facility": (g, s) => {
    for (const x of [-0.24, 0.24]) {
      cylinder(g, 0xb06a3a, x * s, 0, 0, s * 0.2, s * 0.22, s * 0.45, { metalness: 0.6, roughness: 0.4 });
      cylinder(g, 0xc27a45, x * s, s * 0.45, 0, s * 0.04, s * 0.2, s * 0.14, { metalness: 0.6, roughness: 0.4 });
    }
    box(g, colors.steel, 0, s * 0.3, 0, s * 0.3, 0.06, 0.06, { metalness: 0.6 });
  },
  // A saw table with its blade standing proud.
  "power-saw": (g, s) => {
    box(g, colors.darkSteel, 0, 0, 0, s * 0.8, s * 0.3, s * 0.45, { metalness: 0.4 });
    cylinder(g, colors.steel, 0, s * 0.12, 0, s * 0.24, s * 0.24, 0.04, { metalness: 0.7, roughness: 0.3 }).rotation.x = Math.PI / 2;
    box(g, colors.plank, -s * 0.2, s * 0.3, s * 0.12, s * 0.5, 0.08, s * 0.14);
  },
  // A bark-stripping drum fed with logs.
  "log-debarker": (g, s) => {
    cylinder(g, colors.rust, 0, s * 0.1, 0, s * 0.24, s * 0.24, s * 0.55, { metalness: 0.4 }).rotation.z = Math.PI / 2;
    for (const x of [-0.2, 0.2]) box(g, colors.darkSteel, x * s, 0, 0, 0.12, s * 0.16, s * 0.4);
    cylinder(g, colors.plank, s * 0.34, s * 0.24, 0, s * 0.07, s * 0.07, s * 0.35).rotation.z = Math.PI / 2;
  },
  // A conical burner with a mesh cap.
  "sawdust-burner": (g, s) => {
    cylinder(g, colors.rust, 0, 0, 0, s * 0.2, s * 0.4, s * 0.7, { metalness: 0.4 });
    cylinder(g, colors.darkSteel, 0, s * 0.7, 0, s * 0.1, s * 0.2, s * 0.14, { metalness: 0.5 });
  },
  // A fuel tank on stilts, clear of the office roof.
  trucks: (g, s) => {
    for (const x of [-0.3, 0.3]) for (const z of [-0.25, 0.25]) box(g, colors.darkSteel, x * s, 0, z * s, 0.12, s * 2.1, 0.12, { metalness: 0.4 });
    box(g, colors.darkSteel, 0, s * 2.05, 0, s * 0.75, 0.1, s * 0.6, { metalness: 0.4 });
    cylinder(g, colors.rust, 0, s * 2.1, 0, s * 0.28, s * 0.28, s * 0.85, { metalness: 0.3 }).rotation.z = Math.PI / 2;
  },
} satisfies Record<string, Part>);

/** Glazed roof lanterns along the top of the finished building (Skylights). */
function skylights(model: THREE.Object3D, group: THREE.Group) {
  model.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const bounds = new THREE.Box3();
  model.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    child.geometry.computeBoundingBox();
    bounds.union(child.geometry.boundingBox!.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, child.matrixWorld)));
  });
  if (bounds.isEmpty()) return;
  const width = bounds.max.x - bounds.min.x;
  const top = bounds.max.y;
  const glass = material(colors.glass, { opacity: 0.8, roughness: 0.15, metalness: 0.2, emissive: 0x1d2a2b });
  const frame = material(colors.darkSteel, { metalness: 0.4 });
  const centreZ = (bounds.min.z + bounds.max.z) / 2;
  for (const offset of [-0.25, 0.25]) {
    const x = (bounds.min.x + bounds.max.x) / 2 + offset * width;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 1.8), frame);
    base.position.set(x, top - 0.1, centreZ);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.45, 1.6), glass);
    pane.position.set(x, top + 0.2, centreZ);
    group.add(base, pane);
  }
}

/** Upgrades drawn on a building, as a string that changes when one is bought. */
export function upgradeKey(upgrades: readonly string[] | undefined) {
  return (upgrades ?? []).join(",");
}

/**
 * Replaces the model's upgrade additions with ones for `upgrades`. `width` and `depth`
 * are the footprint size in world units.
 */
export function setUpgradeAdditions(model: THREE.Object3D, upgrades: readonly string[] | undefined, width: number, depth: number) {
  const old = model.getObjectByName("upgrade-additions");
  if (old) {
    model.remove(old);
    old.traverse((child) => { if (child instanceof THREE.Mesh) child.geometry.dispose(); });
  }
  model.userData.upgrades = upgradeKey(upgrades);
  if (!upgrades?.length) return;
  const group = new THREE.Group();
  group.name = "upgrade-additions";
  const size = Math.min(3.2, Math.max(1.8, Math.min(width, depth) * 0.3));
  // Annexes fill the back corners first, then the front ones.
  const slots = [[1, -1], [-1, -1], [1, 1], [-1, 1]];
  let slot = 0;
  for (const id of upgrades) {
    if (id === "skylights") continue;
    const build = parts[id];
    if (!build || slot >= slots.length) continue;
    const annex = new THREE.Group();
    build(annex, size);
    // Keep every annex within its corner square, whatever its parts overhang.
    const extent = new THREE.Box3().setFromObject(annex);
    const centre = extent.getCenter(new THREE.Vector3());
    for (const child of annex.children) child.position.sub(new THREE.Vector3(centre.x, 0, centre.z));
    const fit = Math.min(1, size / Math.max(extent.max.x - extent.min.x, extent.max.z - extent.min.z));
    annex.scale.setScalar(fit);
    const [sx, sz] = slots[slot++];
    annex.position.set(sx * (width / 2 - size / 2 - 0.2), 0, sz * (depth / 2 - size / 2 - 0.2));
    annex.name = `upgrade-${id}`;
    group.add(annex);
  }
  // Measure the roof before the annexes join the model.
  if (upgrades.includes("skylights")) skylights(model, group);
  model.add(group);
  group.traverse((child) => {
    child.userData.upgrade = true;
    if (child instanceof THREE.Mesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
}
