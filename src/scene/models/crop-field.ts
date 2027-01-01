import * as THREE from "three";
import type { FarmCrop } from "../../logic/game";
import { cropPlant, plantKinds } from "./crop-plants";
import type { Kit } from "./kit";

export interface CropTile {
  x: number;
  z: number;
}

const SOIL = 0x72583b;
const RIDGE = 0x815b36;
const FURROW = 0x5a432d;

const hash = (x: number, z: number, k: number) => {
  const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453;
  return s - Math.floor(s);
};

/** How each crop is set out on a tile: its rows, the plants along them and the width of the ridges. */
const planting: Record<FarmCrop, { rows: readonly number[]; along: readonly number[]; ridge: number }> = {
  bananas: { rows: [-1, 1], along: [-1, 1], ridge: 0.9 },
  papaya: { rows: [-1, 1], along: [-1, 1], ridge: 0.9 },
  coffee: { rows: [-1.3, 0, 1.3], along: [-1.33, 0, 1.33], ridge: 0.7 },
  tobacco: { rows: [-1.3, 0, 1.3], along: [-1.5, -0.5, 0.5, 1.5], ridge: 0.62 },
  corn: { rows: [-1.5, -0.5, 0.5, 1.5], along: [-1.5, -0.5, 0.5, 1.5], ridge: 0.5 },
  pineapple: { rows: [-1.5, -0.5, 0.5, 1.5], along: [-1.6, -0.8, 0, 0.8, 1.6], ridge: 0.62 },
  sugar: { rows: [-1.5, -0.5, 0.5, 1.5], along: [-1.6, -0.8, 0, 0.8, 1.6], ridge: 0.5 },
};

/**
 * Plants one crop on each tile; tile coordinates are tile centers in the group's local space.
 * `growth` 0-1 shrinks each plant toward its base: 0 is bare tilled soil, 1 the full crop in fruit.
 */
export function buildCropField(kit: Kit, crop: FarmCrop, tiles: readonly CropTile[], groundHeight: (x: number, z: number) => number, growth = 1) {
  const { rows, along, ridge } = planting[crop];
  const ground = (color: number, x: number, y: number, z: number, w: number, h: number, d: number) => kit.box(color, x, y + groundHeight(x, z), z, w, h, d);
  const stands: { matrix: THREE.Matrix4; tint: THREE.Color }[][] = Array.from({ length: plantKinds }, () => []);
  const place = new THREE.Object3D();
  for (const { x: cx, z: cz } of tiles) {
    // Tilled soil: base quadrants plus ridged rows along x with dark furrows between them.
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) ground(SOIL, cx + sx * 0.99, -0.08, cz + sz * 0.99, 1.96, 0.3, 1.96);
    rows.forEach((row, i) => {
      for (const sx of [-1, 1]) ground(RIDGE, cx + sx * 0.96, 0.1, cz + row, 1.86, 0.16, ridge);
      if (i) for (const sx of [-1, 1]) ground(FURROW, cx + sx * 0.96, 0.075, cz + (row + rows[i - 1]) / 2, 1.86, 0.02, 0.18);
    });
    if (growth <= 0) continue;
    for (const row of rows) for (const spot of along) {
      const px = cx + spot;
      const pz = cz + row;
      const random = (k: number) => hash(px, pz, k);
      const x = px + (random(1) - 0.5) * 0.16;
      const z = pz + (random(2) - 0.5) * 0.12;
      place.position.set(x, 0.16 + groundHeight(x, z), z);
      place.rotation.y = random(3) * Math.PI * 2;
      place.scale.setScalar(growth * (0.9 + random(4) * 0.2));
      place.updateMatrix();
      const shade = 0.88 + random(5) * 0.2;
      stands[Math.floor(random(6) * plantKinds)].push({ matrix: place.matrix.clone(), tint: new THREE.Color(shade * (0.97 + random(7) * 0.06), shade, shade * 0.97) });
    }
  }
  stands.forEach((stand, kind) => {
    if (!stand.length) return;
    const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 });
    const mesh = new THREE.InstancedMesh(cropPlant(crop, kind, growth >= 1), material, stand.length);
    stand.forEach(({ matrix, tint }, i) => { mesh.setMatrixAt(i, matrix); mesh.setColorAt(i, tint); });
    mesh.name = "crop";
    mesh.userData.sharedGeometry = true;
    mesh.castShadow = mesh.receiveShadow = true;
    kit.group.add(mesh);
  });
}
