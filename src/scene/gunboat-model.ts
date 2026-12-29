import * as THREE from "three";
import type { Superpower } from "../logic/diplomacy";
import { wakeMaterial } from "./freighter-model";

/** A small grey warship, 16 units long, bow towards +z, waterline at y = 0. */
const paint = {
  hull: new THREE.MeshStandardMaterial({ color: 0x7d868c, roughness: 0.6, metalness: 0.2 }),
  boot: new THREE.MeshStandardMaterial({ color: 0x33302f, roughness: 0.8 }),
  deck: new THREE.MeshStandardMaterial({ color: 0x5c6468, roughness: 0.9 }),
  house: new THREE.MeshStandardMaterial({ color: 0x949da2, roughness: 0.6 }),
  dark: new THREE.MeshStandardMaterial({ color: 0x24282b, roughness: 0.5, metalness: 0.4 }),
};
const flags = new Map<Superpower, THREE.Material>();

/** Flag colours only: stripes and a blue canton, or plain red with a gold corner. */
function flagMaterial(power: Superpower): THREE.Material {
  let material = flags.get(power);
  if (material) return material;
  let map: THREE.Texture | null = null;
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 60;
    canvas.height = 36;
    const context = canvas.getContext("2d")!;
    context.fillStyle = power === "us" ? "#f3efe6" : "#b8231f";
    context.fillRect(0, 0, 60, 36);
    if (power === "us") {
      context.fillStyle = "#b3262e";
      for (let y = 0; y < 36; y += 8) context.fillRect(0, y, 60, 4);
      context.fillStyle = "#2b3a72";
      context.fillRect(0, 0, 26, 20);
    } else {
      context.fillStyle = "#e6b93c";
      context.fillRect(6, 5, 9, 9);
    }
    map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
  }
  material = new THREE.MeshStandardMaterial({ color: map ? 0xffffff : power === "us" ? 0x2b3a72 : 0xb8231f, map, side: THREE.DoubleSide });
  flags.set(power, material);
  return material;
}

function hull(width: number, length: number, height: number): THREE.BufferGeometry {
  const half = width / 2;
  const shape = new THREE.Shape();
  shape.moveTo(-half * 0.85, length / 2);
  shape.lineTo(half * 0.85, length / 2);
  shape.lineTo(half, 0);
  shape.quadraticCurveTo(half * 0.95, -length * 0.3, 0, -length / 2);
  shape.quadraticCurveTo(-half * 0.95, -length * 0.3, -half, 0);
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, { depth: height, bevelEnabled: false, curveSegments: 12 });
  geometry.rotateX(-Math.PI / 2);
  return geometry;
}

export function createGunboat(power: Superpower): THREE.Group {
  const ship = new THREE.Group();
  ship.name = `gunboat-${power}`;
  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, x: number, y: number, z: number) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.castShadow = true;
    ship.add(mesh);
    return mesh;
  };
  const box = (material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) => add(new THREE.BoxGeometry(w, h, d), material, x, y, z);
  const gun = (z: number, y: number, facing: 1 | -1) => {
    add(new THREE.CylinderGeometry(0.55, 0.65, 0.5, 10), paint.house, 0, y + 0.25, z);
    for (const x of [-0.18, 0.18]) {
      const barrel = add(new THREE.CylinderGeometry(0.06, 0.08, 1.8, 8), paint.dark, x, y + 0.45, z + facing * 1.1);
      barrel.rotation.x = Math.PI / 2 - facing * 0.12;
    }
  };
  add(hull(3.2, 16, 0.5), paint.boot, 0, -0.35, 0);
  add(hull(3.3, 16.2, 1.1), paint.hull, 0, 0.15, 0);
  add(hull(3, 15.6, 0.05), paint.deck, 0, 1.25, 0);
  gun(4.4, 1.3, 1);
  gun(-5.4, 1.3, -1);
  // Bridge, funnel and mast.
  box(paint.house, 0, 1.9, 0.6, 2, 1.2, 4.6);
  box(paint.house, 0, 2.95, 1.5, 1.7, 0.9, 1.9);
  box(paint.dark, 0, 3.1, 2.47, 1.5, 0.35, 0.06);
  const funnel = add(new THREE.CylinderGeometry(0.42, 0.5, 1.7, 12), paint.house, 0, 3.2, -0.9);
  funnel.rotation.x = -0.12;
  add(new THREE.CylinderGeometry(0.45, 0.45, 0.3, 12), paint.dark, 0, 4.05, -1);
  add(new THREE.CylinderGeometry(0.05, 0.08, 3.4, 6), paint.dark, 0, 5, 0.6);
  box(paint.dark, 0, 5.6, 0.6, 1.5, 0.06, 0.06);
  add(new THREE.CylinderGeometry(0.03, 0.03, 2, 6), paint.dark, 0, 2.2, -7.4);
  const flag = add(new THREE.PlaneGeometry(1.5, 0.9), flagMaterial(power), 0, 2.75, -8.2);
  flag.rotation.y = Math.PI / 2;
  const wake = new THREE.Mesh(new THREE.PlaneGeometry(8, 16), wakeMaterial());
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.06, -15.6);
  wake.renderOrder = 1;
  ship.add(wake);
  wake.name = "gunboat-wake";
  return ship;
}
