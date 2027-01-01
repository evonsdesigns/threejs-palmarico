import * as THREE from "three";
import { addFoam, BEAM, DECK, hullShape, LENGTH, shipMaterials, upright } from "./freighter-model";

/**
 * Original passenger ships on the freighter's hull outline, bow along +z: a 1950s ocean
 * liner (navy hull, white decks lined with windows, lifeboats and two raked funnels) and a
 * white motor yacht. Windows and lamps share the freighter's materials, so they light up
 * with `setShipLights`.
 */
const materials = {
  navy: new THREE.MeshStandardMaterial({ color: 0x1f2f4a, roughness: 0.5 }),
  red: new THREE.MeshStandardMaterial({ color: 0xb23a2c, roughness: 0.55 }),
  teak: new THREE.MeshStandardMaterial({ color: 0xb98a58, roughness: 0.85 }),
  pool: new THREE.MeshStandardMaterial({ color: 0x3fb4cf, roughness: 0.2 }),
  glass: new THREE.MeshStandardMaterial({ color: 0x1d2b36, roughness: 0.15, metalness: 0.3 }),
};

function builder() {
  const ship = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0, shadow = true) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    ship.add(mesh);
    return mesh;
  };
  /** A slab of the hull's own outline, drawn in by `inset` and cut off fore and aft. */
  const deck = (material: THREE.Material, y: number, height: number, inset: number, aft = -LENGTH / 2, fore = LENGTH / 2) => {
    const outline = hullShape(inset).getPoints(24).map((point) => new THREE.Vector2(point.x, -Math.max(aft, Math.min(fore, -point.y))));
    return add(upright(new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: height, bevelEnabled: false }), y), material);
  };
  const instances = (geometry: THREE.BufferGeometry, material: THREE.Material, places: THREE.Matrix4[], shadow = false) => {
    const mesh = new THREE.InstancedMesh(geometry, material, places.length);
    places.forEach((place, index) => mesh.setMatrixAt(index, place));
    mesh.castShadow = shadow;
    ship.add(mesh);
  };
  const lamp = (material: THREE.Material, x: number, y: number, z: number) => add(new THREE.SphereGeometry(0.13, 8, 6), material, x, y, z, false);
  return { ship, add, deck, instances, lamp };
}

const at = (x: number, y: number, z: number) => new THREE.Matrix4().makeTranslation(x, y, z);

/** `scale` sizes the whole ship: 1 is a 24 × 5 hull. */
export function createLiner(scale = 1): THREE.Group {
  const { ship, add, deck, instances, lamp } = builder();
  const half = BEAM / 2;
  deck(shipMaterials.bootTop, -0.55, 0.65, 0.15);
  deck(shipMaterials.bootLine, 0.1, 0.1, 0.02);
  deck(materials.navy, 0.2, DECK - 0.1, 0);
  deck(shipMaterials.white, DECK + 0.1, 0.55, 0.01);
  deck(materials.teak, DECK + 0.65, 0.05, 0.12);
  // Three decks of cabins, each stepped in and set back from the one below.
  const tiers = [
    { aft: -9.6, fore: 7.4, inset: 0.35 }, { aft: -8.2, fore: 6.0, inset: 0.6 }, { aft: -6.4, fore: 4.6, inset: 0.85 },
  ];
  const height = 0.95;
  const windows: THREE.Matrix4[] = [];
  const portholes: THREE.Matrix4[] = [];
  tiers.forEach(({ aft, fore, inset }, tier) => {
    const y = DECK + 0.7 + tier * height;
    deck(shipMaterials.white, y, height - 0.08, inset, aft, fore);
    deck(materials.teak, y + height - 0.08, 0.08, inset - 0.14, aft - 0.3, fore + 0.25);
    for (let z = aft + 0.6; z < Math.min(fore, 5.6) - 0.3; z += 0.7) {
      for (const side of [-1, 1]) windows.push(at(side * (half - inset + 0.01), y + 0.5, z));
    }
  });
  for (let z = -9.8; z < 5.6; z += 0.9) for (const side of [-1, 1]) portholes.push(at(side * (half + 0.01), DECK - 0.35, z));
  instances(new THREE.BoxGeometry(0.05, 0.38, 0.42), shipMaterials.window, windows);
  instances(new THREE.SphereGeometry(0.1, 6, 5), shipMaterials.window, portholes);
  // Lifeboats slung along the top deck.
  const top = DECK + 0.7 + tiers.length * height;
  const boats: THREE.Matrix4[] = [];
  for (let z = -4.6; z <= 3; z += 1.9) for (const side of [-1, 1]) boats.push(at(side * (half - 0.6), top + 0.32, z).multiply(new THREE.Matrix4().makeRotationX(Math.PI / 2)));
  instances(new THREE.CapsuleGeometry(0.24, 0.85, 3, 8), shipMaterials.lifeboat, boats, true);
  // The bridge, glazed right across, with a wing over each side.
  add(new THREE.BoxGeometry(2.9, 0.8, 1.5), shipMaterials.white, 0, top + 0.4, 3.5);
  add(new THREE.BoxGeometry(2.8, 0.32, 0.05), shipMaterials.window, 0, top + 0.5, 4.27, false);
  add(new THREE.BoxGeometry(BEAM, 0.14, 0.7), shipMaterials.white, 0, top + 0.3, 3.8);
  // Two raked funnels, red with black tops.
  for (const z of [0.9, -3.1]) {
    const funnel = new THREE.Group();
    const stack = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.7, 2, 20), materials.red);
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.64, 0.64, 0.14, 20), shipMaterials.white);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.63, 0.5, 20), shipMaterials.black);
    stack.position.y = 1;
    band.position.y = 1.68;
    cap.position.y = 2.2;
    for (const part of [stack, band, cap]) { part.castShadow = true; part.scale.z = 1.35; funnel.add(part); }
    funnel.position.set(0, top - 0.05, z);
    funnel.rotation.x = -0.16;
    ship.add(funnel);
  }
  // The pool on the after deck, and a mast at each end.
  add(new THREE.BoxGeometry(2.2, 0.16, 1.5), shipMaterials.white, 0, DECK + 0.76, -10.65);
  add(new THREE.BoxGeometry(1.9, 0.02, 1.2), materials.pool, 0, DECK + 0.85, -10.65, false);
  const mast = (y: number, z: number, length: number) => add(new THREE.CylinderGeometry(0.05, 0.08, length, 8), shipMaterials.mast, 0, y + length / 2, z);
  mast(DECK + 0.7, 9, 3.4);
  mast(top, -5.6, 2.4);
  lamp(shipMaterials.white_light, 0, DECK + 4.15, 9);
  lamp(shipMaterials.white_light, 0, top + 2.45, -5.6);
  lamp(shipMaterials.port, half, top + 0.45, 3.8);
  lamp(shipMaterials.starboard, -half, top + 0.45, 3.8);
  addFoam(ship);
  ship.scale.setScalar(scale);
  return ship;
}

export function createYacht(scale = 1): THREE.Group {
  const { ship, add, deck, lamp } = builder();
  const half = BEAM / 2;
  deck(shipMaterials.bootTop, -0.55, 0.65, 0.2);
  deck(materials.navy, 0.1, 0.25, 0.04);
  deck(shipMaterials.white, 0.35, DECK + 0.35, 0);
  deck(materials.teak, DECK + 0.7, 0.06, 0.2);
  // Two long cabins with wraparound dark glass and overhanging roofs.
  for (const [y, aft, fore, inset] of [[DECK + 0.76, -6.5, 5.2, 0.55], [DECK + 2.66, -4, 2.6, 0.9]]) {
    deck(shipMaterials.white, y, 0.5, inset, aft, fore);
    deck(materials.glass, y + 0.5, 0.75, inset + 0.06, aft + 0.1, fore - 0.15);
    deck(shipMaterials.window, y + 0.82, 0.12, inset + 0.04, aft + 0.12, fore - 0.13);
    deck(shipMaterials.white, y + 1.25, 0.65, inset - 0.05, aft - 1, fore + 0.2);
  }
  const top = DECK + 4.56;
  // Radar arch, tender on the after deck and a bow rail post.
  for (const side of [-1, 1]) add(new THREE.BoxGeometry(0.2, 1.3, 0.6), shipMaterials.white, side * 1.2, top + 0.6, -2);
  add(new THREE.BoxGeometry(2.6, 0.2, 0.8), shipMaterials.white, 0, top + 1.3, -2);
  add(new THREE.CylinderGeometry(0.05, 0.07, 1.6, 8), shipMaterials.mast, 0, top + 2.1, -2);
  const tender = add(new THREE.CapsuleGeometry(0.5, 1.8, 4, 10), materials.red, 0, DECK + 1.2, -9);
  tender.rotation.x = Math.PI / 2;
  lamp(shipMaterials.white_light, 0, top + 2.95, -2);
  lamp(shipMaterials.port, half - 0.5, top - 0.4, 2.4);
  lamp(shipMaterials.starboard, -half + 0.5, top - 0.4, 2.4);
  addFoam(ship);
  ship.scale.setScalar(scale);
  return ship;
}
