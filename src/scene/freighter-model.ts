import * as THREE from "three";

/**
 * An original small coastal freighter: a smooth tapered hull with a pointed bow and
 * rounded stern, terracotta topsides over a dark waterline, a pale deck with cargo
 * hatches and a mast forward, and a white superstructure with a funnel aft.
 * The bow points along +z so `lookAt` aims it at its destination.
 */
const LENGTH = 18;
const BEAM = 4.6;

/** Top-view hull outline, bow at +z, scaled toward the centre by `inset`. */
function hullShape(inset = 0) {
  const half = BEAM / 2 - inset;
  const stern = -LENGTH / 2 + inset;
  const bow = LENGTH / 2 - inset;
  const shape = new THREE.Shape();
  // Shape space (x, y) becomes world (x, -z) after rotating the extrusion upright, so
  // the outline is drawn with the bow at negative y.
  shape.moveTo(-half, -(bow - 4.5));
  shape.quadraticCurveTo(-half * 0.9, -(bow - 1.2), 0, -bow);
  shape.quadraticCurveTo(half * 0.9, -(bow - 1.2), half, -(bow - 4.5));
  shape.lineTo(half, -(stern + 1.4));
  shape.quadraticCurveTo(half, -stern, 0, -stern);
  shape.quadraticCurveTo(-half, -stern, -half, -(stern + 1.4));
  shape.closePath();
  return shape;
}

function upright(geometry: THREE.ExtrudeGeometry, y: number) {
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, y, 0);
  return geometry;
}

const materials = {
  topsides: new THREE.MeshStandardMaterial({ color: 0xa9472f, roughness: 0.75 }),
  waterline: new THREE.MeshStandardMaterial({ color: 0x2b2522, roughness: 0.8 }),
  deck: new THREE.MeshStandardMaterial({ color: 0xd9ccaa, roughness: 0.9 }),
  rail: new THREE.MeshStandardMaterial({ color: 0xf1ede2, roughness: 0.6 }),
  hatch: new THREE.MeshStandardMaterial({ color: 0x55616a, roughness: 0.8 }),
  cabin: new THREE.MeshStandardMaterial({ color: 0xf3f0e6, roughness: 0.55 }),
  window: new THREE.MeshStandardMaterial({ color: 0x23323d, roughness: 0.3, metalness: 0.2 }),
  funnel: new THREE.MeshStandardMaterial({ color: 0xc8a14a, roughness: 0.6 }),
  funnelTop: new THREE.MeshStandardMaterial({ color: 0x1d1d1d, roughness: 0.7 }),
  mast: new THREE.MeshStandardMaterial({ color: 0xe6e1d3, roughness: 0.6 }),
  wake: new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }),
};

export function createFreighter(): THREE.Group {
  const ship = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    ship.add(mesh);
    return mesh;
  };
  const bevel = { bevelEnabled: true, bevelThickness: 0.25, bevelSize: 0.25, bevelSegments: 3, curveSegments: 16 };
  // Dark band at and below the waterline, then the topsides, then the deck.
  add(upright(new THREE.ExtrudeGeometry(hullShape(0.15), { depth: 0.55, ...bevel }), -0.45), materials.waterline);
  add(upright(new THREE.ExtrudeGeometry(hullShape(0), { depth: 1.1, ...bevel }), 0.15), materials.topsides);
  add(upright(new THREE.ExtrudeGeometry(hullShape(0.3), { depth: 0.06, bevelEnabled: false, curveSegments: 16 }), 1.42), materials.deck);
  // A low white rail around the deck edge.
  const rail = new THREE.Shape();
  rail.add(hullShape(0.08));
  rail.holes.push(new THREE.Path(hullShape(0.22).getPoints(48).reverse()));
  add(upright(new THREE.ExtrudeGeometry(rail, { depth: 0.35, bevelEnabled: false, curveSegments: 16 }), 1.45), materials.rail);

  // Cargo hatches on the foredeck, with a raised coaming each.
  for (const z of [4.6, 1.6, -1.4]) {
    add(new THREE.BoxGeometry(2.8, 0.35, 2.2), materials.hatch, 0, 1.65, z);
    add(new THREE.BoxGeometry(3.0, 0.12, 2.4), materials.rail, 0, 1.5, z);
  }
  // Foremast with a crossbar and a derrick boom.
  add(new THREE.CylinderGeometry(0.09, 0.12, 5.2, 8), materials.mast, 0, 4, 6.4);
  add(new THREE.CylinderGeometry(0.05, 0.05, 2.2, 6), materials.mast, 0, 5.6, 6.4).rotation.z = Math.PI / 2;
  const boom = add(new THREE.CylinderGeometry(0.05, 0.06, 3.6, 6), materials.mast, 0, 3, 4.9);
  boom.rotation.x = -Math.PI / 3;

  // Superstructure aft: deckhouse, bridge with windows, funnel.
  add(new THREE.BoxGeometry(3.6, 1.5, 3.4), materials.cabin, 0, 2.2, -5.6);
  add(new THREE.BoxGeometry(3.2, 1.1, 2.2), materials.cabin, 0, 3.5, -5.3);
  add(new THREE.BoxGeometry(3.24, 0.32, 0.05), materials.window, 0, 3.65, -4.18);
  for (const x of [-1.62, 1.62]) add(new THREE.BoxGeometry(0.05, 0.32, 1.6), materials.window, x, 3.65, -5.3);
  add(new THREE.BoxGeometry(4.2, 0.08, 1.2), materials.cabin, 0, 4.08, -4.7);
  add(new THREE.CylinderGeometry(0.42, 0.48, 1.7, 14), materials.funnel, 0, 4.7, -6.3);
  add(new THREE.CylinderGeometry(0.43, 0.43, 0.25, 14), materials.funnelTop, 0, 5.62, -6.3);

  // A foam wake behind the stern, shown only while under way.
  const wakeShape = new THREE.Shape();
  wakeShape.moveTo(-1.4, 0);
  wakeShape.lineTo(1.4, 0);
  wakeShape.lineTo(4.2, -9);
  wakeShape.lineTo(-4.2, -9);
  wakeShape.closePath();
  const wake = new THREE.Mesh(new THREE.ShapeGeometry(wakeShape), materials.wake);
  wake.rotation.x = -Math.PI / 2;
  wake.rotation.z = Math.PI;
  wake.position.set(0, 0.05, -LENGTH / 2);
  wake.name = "wake";
  ship.add(wake);
  return ship;
}

/** Shows or hides the foam wake. */
export function setUnderWay(ship: THREE.Object3D, underWay: boolean) {
  const wake = ship.getObjectByName("wake");
  if (wake) wake.visible = underWay;
}
