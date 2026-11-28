import * as THREE from "three";
import type { Kit } from "./kit";
import { beam, face, type Face } from "./services-parts";
import { arch, cross } from "./human-services-parts";
import { buildingTexture } from "../building-textures";
import { markNightMaterial } from "../building-lights";

const WALL = 0xaaa17b;
const TRIM = 0xe3ddce;
const STONE = 0xb9b8a2;
const ROOF = 0x303632;
const DARK = 0x343b32;

export function buildChurch(kit: Kit) {
  const { box, solid } = kit;
  const opening = (F: Face, lat: number, bottom: number, width: number, height: number, color: number, lit = false) => {
    const radius = width / 2;
    const [x, z] = F.at(lat, 0.06);
    if (lit) kit.litBox(color, x, bottom + height / 2, z, width, height, 0.08, 0, F.f);
    else F.put(color, lat, bottom + height / 2, 0.06, width, height, 0.08);
    const cap = solid(new THREE.CircleGeometry(radius, 12, 0, Math.PI), color, x, bottom + height, z);
    cap.rotation.y = F.f;
    if (lit && !kit.ghost) markNightMaterial(cap.material);
    for (const side of [-1, 1]) F.put(TRIM, lat + side * (radius + 0.09), bottom + height / 2, 0.13, 0.18, height + 0.12, 0.2);
    arch(F, lat, bottom + height, radius + 0.09, 0.13, TRIM, 0.18);
    F.put(STONE, lat, bottom - 0.05, 0.15, width + 0.42, 0.15, 0.3);
  };
  const finial = (x: number, z: number, y: number) => {
    box(TRIM, x, y + 0.12, z, 0.52, 0.24, 0.52);
    box(STONE, x, y + 0.48, z, 0.3, 0.5, 0.3);
    solid(new THREE.ConeGeometry(0.23, 0.3, 4), TRIM, x, y + 0.83, z);
    solid(new THREE.SphereGeometry(0.13, 8, 6), TRIM, x, y + 1.08, z);
  };

  box(STONE, 0, 0.08, 0, 7.8, 0.16, 15.8);
  box(0xc9c5af, 0, 0.2, 6.6, 7.3, 0.12, 2.45);
  for (let ix = 0; ix < 12; ix++) for (let iz = 0; iz < 4; iz++) {
    box((ix + iz) % 2 ? 0x737d68 : 0xe3ddce, -3.3 + ix * 0.6, 0.27, 5.7 + iz * 0.6, 0.58, 0.02, 0.58);
  }
  for (const side of [-1, 1]) {
    box(STONE, side * 3.65, 0.43, 6.55, 0.25, 0.45, 2.4);
    box(TRIM, side * 3.65, 0.97, 6.55, 0.32, 0.15, 2.4);
    box(STONE, side * 2.42, 0.43, 7.65, 2.5, 0.45, 0.25);
    box(TRIM, side * 2.42, 0.97, 7.65, 2.5, 0.15, 0.32);
    for (let i = 0; i < 7; i++) {
      box(TRIM, side * (1.3 + i * 0.36), 0.75, 7.65, 0.12, 0.4, 0.12);
      box(TRIM, side * 3.65, 0.75, 5.55 + i * 0.32, 0.12, 0.4, 0.12);
    }
    for (const z of [5.45, 7.65]) {
      box(TRIM, side * 3.65, 0.76, z, 0.42, 1.12, 0.42);
      solid(new THREE.SphereGeometry(0.14, 8, 6), TRIM, side * 3.65, 1.42, z);
    }
    box(TRIM, side * 1.14, 0.7, 7.65, 0.38, 0.95, 0.38);
  }
  box(STONE, 0, 0.07, 7.75, 2.0, 0.14, 0.35);
  box(TRIM, 0, 0.15, 7.5, 2.0, 0.16, 0.3);

  box(STONE, 0, 0.4, -0.65, 6.3, 0.55, 12.15);
  box(WALL, 0, 2.95, -0.65, 5.9, 4.8, 11.9);
  for (const y of [0.76, 5.18, 5.5]) box(TRIM, 0, y, -0.65, 6.25, 0.22, 12.15);
  const roof = new THREE.Shape();
  roof.moveTo(-2.95, 5.57);
  roof.lineTo(0, 7.15);
  roof.lineTo(2.95, 5.57);
  roof.closePath();
  solid(new THREE.ExtrudeGeometry(roof, { depth: 11.95, bevelEnabled: false, steps: 1 }), ROOF, 0, 0, -6.62, buildingTexture("tile"));
  for (let x = -2.7; x <= 2.7; x += 0.45) {
    const y = 7.15 - Math.abs(x) / 2.95 * 1.58 + 0.025;
    box(0x454b42, x, y, -0.65, 0.025, 0.025, 11.85);
  }
  box(TRIM, 0, 7.2, -0.65, 0.18, 0.18, 12.15);
  for (const z of [-6.65, 5.35]) for (const side of [-1, 1]) {
    beam(kit, TRIM, [0, 7.23, z], [side * 3.15, 5.55, z], 0.2, 0.24);
  }
  for (const side of [-1, 1]) {
    const F = face(kit, side * 2.97, 0, side * Math.PI / 2);
    for (const z of [-5.4, -3.1, -0.8, 1.5, 3.8]) {
      const lat = -side * z;
      opening(F, lat, 1.05, 0.95, 2.85, 0x526e6b, true);
      for (const y of [1.95, 3.05]) F.put(0x897d53, lat, y, 0.13, 0.92, 0.06, 0.04);
    }
    for (const z of [-6.5, -4.25, -1.95, 0.35, 2.65, 5.15]) {
      F.put(TRIM, -side * z, 2.98, 0.09, 0.35, 4.7, 0.32);
      F.put(STONE, -side * z, 0.8, 0.16, 0.58, 0.38, 0.48);
      F.put(TRIM, -side * z, 4.98, 0.16, 0.55, 0.28, 0.48);
    }
    for (const z of [-6.45, -0.7, 5.15]) finial(side * 3.05, z, 5.58);
    for (const z of [-5.5, -3.25, -1.0, 1.25, 3.5]) {
      box(0x3f5833, side * 3.42, 0.37, z, 0.44, 0.38, 0.54);
      box(0x5b7042, side * 3.42, 0.59, z, 0.34, 0.22, 0.4);
    }
  }
  const front = face(kit, 0, 5.34, 0);
  for (const lat of [-2.15, 2.15]) opening(front, lat, 1.0, 0.58, 2.7, 0x716447);
  const back = face(kit, 0, -6.62, Math.PI);
  opening(back, 0, 2.0, 1.1, 1.9, 0x526e6b, true);

  const tz = 4.3;
  box(STONE, 0, 0.52, tz, 2.95, 0.8, 2.95);
  box(WALL, 0, 4.4, tz, 2.5, 7.4, 2.5);
  for (const y of [0.96, 5.6, 8.15, 11.35]) {
    box(STONE, 0, y, tz, 2.9, 0.18, 2.9);
    box(TRIM, 0, y + 0.17, tz, 3.08, 0.16, 3.08);
  }
  for (const x of [-1.12, 1.12]) for (const z of [tz - 1.12, tz + 1.12]) {
    box(TRIM, x, 4.4, z, 0.22, 7.3, 0.22);
    box(TRIM, x, 9.84, z, 0.3, 2.75, 0.3);
    box(STONE, x, 8.57, z, 0.43, 0.22, 0.43);
    box(TRIM, x, 11.06, z, 0.43, 0.22, 0.43);
  }
  const entrance = face(kit, 0, tz + 1.26, 0);
  opening(entrance, 0, 0.55, 1.48, 2.3, 0x493f2a);
  entrance.put(0x7d673d, 0, 1.7, 0.13, 0.07, 2.25, 0.05);
  for (const side of [-1, 1]) entrance.put(0xc3ac6f, side * 0.13, 1.65, 0.16, 0.05, 0.2, 0.06);
  for (let i = 0; i < 4; i++) {
    const angle = i * Math.PI / 2;
    const F = face(kit, Math.sin(angle) * 1.27, tz + Math.cos(angle) * 1.27, angle);
    const [x, z] = F.at(0, 0.04);
    solid(new THREE.CircleGeometry(0.29, 16), DARK, x, 7.06, z).rotation.y = angle;
    solid(new THREE.RingGeometry(0.29, 0.4, 16), TRIM, x, 7.06, z).rotation.y = angle;
    arch(F, 0, 10.37, 0.78, 0, TRIM, 0.22);
    F.put(WALL, 0, 11.16, -0.04, 2.24, 0.25, 0.3);
    for (const side of [-1, 1]) F.put(STONE, side * 0.83, 9.45, 0, 0.15, 1.85, 0.25);
  }
  box(0x4c4434, 0, 10.6, tz, 0.13, 1.3, 0.13);
  solid(new THREE.CylinderGeometry(0.25, 0.43, 0.6, 12), 0x8c784b, 0, 9.74, tz);
  solid(new THREE.CylinderGeometry(0.44, 0.44, 0.1, 12), 0xa18b57, 0, 9.41, tz);

  solid(new THREE.CylinderGeometry(1.06, 1.16, 0.27, 8), TRIM, 0, 11.72, tz);
  solid(new THREE.CylinderGeometry(0.95, 0.95, 1.2, 8), WALL, 0, 12.4, tz);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    box(TRIM, Math.sin(a) * 0.94, 12.4, tz + Math.cos(a) * 0.94, 0.12, 1.2, 0.12);
  }
  solid(new THREE.CylinderGeometry(1.1, 1.08, 0.2, 8), TRIM, 0, 13.08, tz);
  solid(new THREE.ConeGeometry(1.03, 2.3, 8), ROOF, 0, 14.28, tz);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    beam(kit, STONE, [Math.sin(a), 13.17, tz + Math.cos(a)], [0, 15.45, tz], 0.065);
  }
  solid(new THREE.SphereGeometry(0.14, 8, 6), TRIM, 0, 15.48, tz);
  cross(kit, 0, 16.03, tz, 1.05, TRIM, 0.07);
}
