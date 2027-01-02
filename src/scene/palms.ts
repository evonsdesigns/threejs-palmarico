import * as THREE from "three";
import { gritTexture } from "./grit";
import { GRID_TILE_SIZE } from "../logic/grid";
import { createNoise, type Terrain } from "../logic/terrain";

export type TreeKind = "palm" | "fan-palm" | "broadleaf" | "tall-broadleaf";
export type TreePosition = { x: number; y: number; z: number; seed: number; kind: TreeKind; /** 0–1 while the tree is young. */ grown?: number };

/** `sparse` shapes, here and below, have a few large faces in place of many small ones, for trees seen from far off. */
function trunkGeometry(sparse = false) {
  const positions: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();
  const sides = sparse ? 4 : 8;
  const segments = sparse ? 3 : 9;
  const vertex = (x: number, y: number, z: number, shade: number) => {
    positions.push(x, y, z);
    color.setHex(shade);
    colors.push(color.r, color.g, color.b);
  };
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 1) / segments;
    for (let j = 0; j < sides; j++) {
      const a = j * Math.PI * 2 / sides;
      const b = (j + 1) * Math.PI * 2 / sides;
      const point = (t: number, angle: number, shade: number) => {
        const radius = 0.4 - 0.2 * t;
        vertex(0.65 * t * t + Math.cos(angle) * radius, 7.2 * t, Math.sin(angle) * radius, shade);
      };
      const shade = (i + j) % 3 === 0 ? 0x7d694d : 0x998365;
      point(t0, a, shade); point(t1, b, shade); point(t1, a, shade);
      point(t0, a, shade); point(t0, b, shade); point(t1, b, shade);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function canopyGeometry(sparse = false) {
  const positions: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();
  const triangle = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, shade: number) => {
    color.setHex(shade);
    for (const point of [a, b, c]) {
      positions.push(point.x, point.y, point.z);
      colors.push(color.r, color.g, color.b);
    }
  };
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI * 2 / 12;
    const direction = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const side = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));
    const length = i % 2 === 0 ? 3.5 : 2.9;
    const spine = (t: number) => new THREE.Vector3(0.65, 7.2, 0)
      .addScaledVector(direction, length * t)
      .add(new THREE.Vector3(0, 0.65 * Math.sin(Math.PI * t) - 1.5 * t * t + (i % 2) * 0.18 * t, 0));
    const shade = i % 3 === 0 ? 0x496a2c : i % 3 === 1 ? 0x627d35 : 0x526f2c;
    for (let j = 0; j < 11; j += sparse ? 2.5 : 1) {
      const t = 0.08 + j * 0.08;
      const next = Math.min(t + (sparse ? 0.24 : 0.1), 1);
      const root = spine(t);
      const nextRoot = spine(next);
      const width = 0.75 * Math.pow(Math.sin(Math.PI * t), 0.7);
      for (const sign of [-1, 1]) {
        const tip = spine(Math.min(t + (sparse ? 0.26 : 0.14), 1))
          .addScaledVector(side, width * sign)
          .add(new THREE.Vector3(0, -0.18 - width * 0.4, 0));
        triangle(root, nextRoot, tip, Math.floor(i + j) % 4 === 0 ? 0x3f6028 : shade);
      }
    }
    const base = spine(0);
    const tip = spine(1);
    const middle = spine(0.5);
    triangle(base, middle.clone().addScaledVector(side, 0.055), middle.clone().addScaledVector(side, -0.055), shade);
    triangle(middle.clone().addScaledVector(side, 0.055), tip, middle.clone().addScaledVector(side, -0.055), shade);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

function fanCanopyGeometry() {
  const positions: number[] = [];
  const colors: number[] = [];
  const color = new THREE.Color();
  for (let leaf = 0; leaf < 9; leaf++) {
    const angle = leaf * Math.PI * 2 / 9;
    const direction = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
    const side = new THREE.Vector3(Math.cos(angle), 0, -Math.sin(angle));
    const base = new THREE.Vector3(0.65, 7.2, 0);
    const fanBase = base.clone().addScaledVector(direction, 0.85)
      .add(new THREE.Vector3(0, 0.45 + (leaf % 3) * 0.16, 0));
    color.setHex(leaf % 3 === 0 ? 0x3f632d : leaf % 3 === 1 ? 0x627d38 : 0x4f702e);
    for (const point of [base, fanBase.clone().addScaledVector(side, -0.035), fanBase.clone().addScaledVector(side, 0.035)]) {
      positions.push(point.x, point.y, point.z);
      colors.push(color.r, color.g, color.b);
    }
    for (let blade = -3; blade <= 3; blade++) {
      const spread = blade * 0.22;
      const axis = direction.clone().addScaledVector(side, spread).normalize();
      const middle = fanBase.clone().addScaledVector(axis, 0.8).add(new THREE.Vector3(0, -0.1, 0));
      const tip = fanBase.clone().addScaledVector(axis, 1.75 - Math.abs(blade) * 0.12)
        .add(new THREE.Vector3(0, -1.25 - Math.abs(blade) * 0.09, 0));
      const width = 0.08 + (3 - Math.abs(blade)) * 0.015;
      const left = middle.clone().addScaledVector(side, -width);
      const right = middle.clone().addScaledVector(side, width);
      for (const point of [fanBase, left, right, left, tip, right]) {
        positions.push(point.x, point.y, point.z);
        colors.push(color.r, color.g, color.b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** `sparse` has a third of the leaves, each larger: from far off it looks the same. */
function broadleafGeometry(tall: boolean, sparse = false) {
  const positions: number[] = [];
  const colors: number[] = [];
  let seed = tall ? 6187 : 1579;
  const random = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };
  const vertex = (point: THREE.Vector3, color: THREE.Color) => {
    positions.push(point.x, point.y, point.z);
    colors.push(color.r, color.g, color.b);
  };
  const add = (geometry: THREE.BufferGeometry, color: number) => {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const vertices = flat.getAttribute("position");
    const shade = new THREE.Color(color);
    for (let i = 0; i < vertices.count; i++) {
      positions.push(vertices.getX(i), vertices.getY(i), vertices.getZ(i));
      colors.push(shade.r, shade.g, shade.b);
    }
    if (flat !== geometry) flat.dispose();
    geometry.dispose();
  };
  const height = tall ? 7.4 : 4.7;
  const trunk = new THREE.CylinderGeometry(0.16, 0.34, height, sparse ? 4 : 10, sparse ? 1 : 4, sparse);
  trunk.translate(0, height / 2, 0);
  add(trunk, tall ? 0x85745a : 0x75634d);
  const crown: THREE.Vector3[] = [new THREE.Vector3(0, height + 1, 0)];
  for (let i = 0; i < 7; i++) {
    const angle = i * Math.PI * 2 / 7 + 0.2;
    const start = new THREE.Vector3(0, height - 1.45 + random() * 0.45, 0);
    const end = new THREE.Vector3(Math.cos(angle) * (1.55 + random() * 0.5), height + 0.1 + random() * 0.9, Math.sin(angle) * (1.55 + random() * 0.5));
    const branch = new THREE.CylinderGeometry(0.055, 0.16, start.distanceTo(end), sparse ? 3 : 7, 1, sparse);
    branch.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), end.clone().sub(start).normalize()));
    branch.translate((start.x + end.x) / 2, (start.y + end.y) / 2, (start.z + end.z) / 2);
    add(branch, 0x776a51);
    crown.push(end);
  }
  const shades = tall ? [0x34592f, 0x416b36, 0x507b3b, 0x5d8343] : [0x3f632f, 0x4d7134, 0x628444, 0x6a8b48];
  for (const cluster of crown) {
    for (let i = 0; i < (sparse ? 14 : 42); i++) {
      const azimuth = random() * Math.PI * 2;
      const distance = Math.sqrt(random()) * 1.15;
      const center = cluster.clone().add(new THREE.Vector3(Math.cos(azimuth) * distance, (random() - 0.5) * 2.1, Math.sin(azimuth) * distance));
      const angle = random() * Math.PI * 2;
      const length = (tall ? 0.72 : 0.62) * (0.8 + random() * 0.6) * (sparse ? 1.6 : 1);
      const width = length * (0.32 + random() * 0.12);
      const along = new THREE.Vector3(Math.cos(angle), (random() - 0.5) * 0.7, Math.sin(angle)).normalize();
      const across = new THREE.Vector3(-Math.sin(angle), 0, Math.cos(angle));
      const stem = center.clone().addScaledVector(along, -length * 0.5);
      const tip = center.clone().addScaledVector(along, length * 0.5).add(new THREE.Vector3(0, -0.1, 0));
      const left = center.clone().addScaledVector(across, -width);
      const right = center.clone().addScaledVector(across, width);
      const ridge = center.clone().add(new THREE.Vector3(0, 0.12, 0));
      const shade = new THREE.Color(shades[Math.floor(random() * shades.length)]);
      for (const point of sparse ? [stem, left, ridge, tip, right, ridge] : [stem, left, ridge, left, tip, ridge, tip, right, ridge, right, stem, ridge]) vertex(point, shade);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function treeKindForTerrain(terrain: string, value: number): TreeKind {
  if (terrain === "sand") return value < 0.8 ? "palm" : "fan-palm";
  if (terrain === "jungle") return value < 0.35 ? "palm" : value < 0.55 ? "fan-palm" : value < 0.85 ? "broadleaf" : "tall-broadleaf";
  return value < 0.3 ? "palm" : value < 0.45 ? "fan-palm" : value < 0.85 ? "broadleaf" : "tall-broadleaf";
}

/**
 * Where trees grow: dense in jungle, scattered on grass and along the beach. `groves` adds
 * clumps of trees this thick on open ground, with clearings between them.
 */
export function scatterTrees(terrain: Terrain, blocked: (x: number, z: number) => boolean = () => false, groves = 0) {
  const noise = createNoise(727);
  const open = { grass: 1, dirt: 0.5 } as Partial<Record<string, number>>;
  const trees: { tileX: number; tileZ: number; description: TreePosition }[] = [];
  const density = { jungle: 0.34, grass: 0.03, sand: 0.05 } as Partial<Record<string, number>>;
  for (let tz = -terrain.half; tz < terrain.half; tz++) {
    for (let tx = -terrain.half; tx < terrain.half; tx++) {
      const type = terrain.tileType(tx, tz)!;
      const thicket = groves && open[type] ? THREE.MathUtils.smoothstep(noise(tx * 0.11, tz * 0.11), -0.05, 0.35) : 0;
      const chance = (density[type] ?? 0) + groves * (open[type] ?? 0) * (0.12 + 0.88 * thicket);
      const seed = Math.abs(Math.sin(tx * 12.9898 + tz * 78.233) * 43758.5453) % 1;
      if (seed >= chance) continue;
      const jitter = seed / chance;
      const x = (tx + 0.2 + jitter * 0.6) * GRID_TILE_SIZE;
      const z = (tz + 0.8 - jitter * 0.6) * GRID_TILE_SIZE;
      // Ore veins sit in small clearings so their boulders can be seen.
      if (terrain.veins.some((vein) => Math.hypot(tx + 0.5 - vein.x, tz + 0.5 - vein.z) < vein.radius + 1.5)) continue;
      const y = terrain.heightAt(x, z);
      if (y === null || y < 1.2 || blocked(x, z)) continue;
      const variety = Math.abs(Math.sin(tx * 47.317 + tz * 13.771 + 4.3) * 31718.927) % 1;
      trees.push({ tileX: tx, tileZ: tz, description: { x, y, z, seed: jitter, kind: treeKindForTerrain(type, variety) } });
    }
  }
  return trees;
}

/** The wind in every tree: shared by all groves, set by the weather. */
export const treeWind = { time: { value: 0 }, strength: { value: 0 }, direction: { value: new THREE.Vector2(1, 0) } };

/** Bends trees downwind, more the higher up, with gusts that pass across the island. */
function swayInWind(material: THREE.Material) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.grit = { value: gritTexture() };
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform sampler2D grit;\nvarying vec3 vLeaf;")
      .replace("#include <color_fragment>", `#include <color_fragment>
        vec4 mottle = texture2D(grit, vec2(vLeaf.x + vLeaf.z * 0.6, vLeaf.y + vLeaf.z * 0.7) * 0.21);
        // Green parts are leaves: broken up by gaps, darker towards the heart of the tree.
        if (vColor.g > vColor.r * 1.12) {
          if (mottle.r < 0.34) discard;
          diffuseColor.rgb *= vec3(0.8, 0.74, 0.7) * (0.45 + 0.95 * mottle.g) * mix(0.6, 1.1, smoothstep(0.3, 2.2, length(vLeaf.xz)));
        } else diffuseColor.rgb *= 0.55 + 0.7 * mottle.r;`);
    shader.uniforms.treeTime = treeWind.time;
    shader.uniforms.treeStrength = treeWind.strength;
    shader.uniforms.treeDirection = treeWind.direction;
    shader.vertexShader = shader.vertexShader
      .replace("void main() {", "varying vec3 vLeaf;\nuniform float treeTime;\nuniform float treeStrength;\nuniform vec2 treeDirection;\nvoid main() {")
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        vLeaf = position;
        #ifdef USE_INSTANCING
          vec3 downwind = vec3(treeDirection.x, 0.0, treeDirection.y);
          vec3 leaning = vec3(dot(downwind, instanceMatrix[0].xyz), 0.0, dot(downwind, instanceMatrix[2].xyz));
          float reach = pow(max(transformed.y, 0.0) / 7.0, 2.0);
          float gust = 0.9 + 0.5 * sin(treeTime * 3.1 + dot(instanceMatrix[3].xz, vec2(0.05, 0.03)))
            + 0.25 * sin(treeTime * 8.3 + instanceMatrix[3].x + transformed.y);
          transformed += leaning * (treeStrength * reach * gust * 1.7);
          transformed.y -= treeStrength * reach * 0.35;
        #endif`);
  };
}

/** A palm's trunk and leaves as one shape. */
function joined(...parts: THREE.BufferGeometry[]) {
  const geometry = new THREE.BufferGeometry();
  for (const name of ["position", "normal", "color"]) {
    const arrays = parts.map((part) => part.attributes[name].array as Float32Array);
    const all = new Float32Array(arrays.reduce((sum, array) => sum + array.length, 0));
    let offset = 0;
    for (const array of arrays) { all.set(array, offset); offset += array.length; }
    geometry.setAttribute(name, new THREE.BufferAttribute(all, 3));
  }
  return geometry;
}

const shades = new Map<TreeKind, THREE.BufferGeometry>();
const unseen = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });

/** The rough outline of a tree: a few broad planes, which throw nearly the shadow its thousand leaves would. */
function shadeGeometry(kind: TreeKind): THREE.BufferGeometry {
  let geometry = shades.get(kind);
  if (geometry) return geometry;
  const points: number[] = [];
  const palm = kind === "palm" || kind === "fan-palm";
  const top = palm ? 7.2 : kind === "tall-broadleaf" ? 8 : 5.3;
  const lean = palm ? 0.65 : 0;
  // The trunk: two crossed planes.
  for (const [x, z] of [[0.28, 0], [0, 0.28]]) points.push(-x, 0, -z, x, 0, z, lean, top, 0);
  if (palm) {
    const fronds = kind === "palm" ? 12 : 9;
    const length = kind === "palm" ? 3.2 : 2.5;
    for (let i = 0; i < fronds; i++) {
      const at = (turn: number, out: number, y: number) => points.push(lean + Math.sin(turn) * out, top + y, Math.cos(turn) * out);
      const angle = i * Math.PI * 2 / fronds;
      const width = kind === "palm" ? 0.2 : 0.34;
      at(angle, 0, 0); at(angle - width, length * 0.6, 0.15); at(angle + width, length * 0.6, 0.15);
      at(angle - width, length * 0.6, 0.15); at(angle, length, -0.9); at(angle + width, length * 0.6, 0.15);
    }
  } else {
    // A ragged crown in two layers.
    for (const [y, size, turn] of [[-0.4, 2.7, 0], [0.9, 2.1, 0.4]]) for (let i = 0; i < 9; i++) {
      const edge = (k: number) => {
        const angle = turn + k * Math.PI * 2 / 9;
        const out = size * (0.8 + 0.22 * Math.sin((k % 9) * 2.3 + y));
        return [Math.sin(angle) * out, top + y, Math.cos(angle) * out];
      };
      points.push(0, top + y + 0.4, 0, ...edge(i), ...edge(i + 1));
    }
  }
  geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  shades.set(kind, geometry);
  return geometry;
}

/** Casts the shadows for a patch of trees, and is never seen itself. */
function shadeOf(trees: THREE.InstancedMesh, kind: TreeKind): THREE.InstancedMesh {
  const shade = new THREE.InstancedMesh(shadeGeometry(kind), unseen, 0);
  shade.instanceMatrix = trees.instanceMatrix;
  shade.boundingSphere = trees.boundingSphere;
  shade.castShadow = true;
  shade.userData.shared = true;
  shade.raycast = () => {};
  shade.onBeforeShadow = () => { shade.count = trees.count; };
  shade.onAfterShadow = () => { shade.count = 0; };
  return shade;
}

/** Trees are drawn a patch at a time, so those out of view cost nothing. World units. */
const patchSize = 80;
/** With this much of the island from top to bottom of the screen, a leaf is smaller than a pixel. */
const farView = 170;

export function createTreeGrove(positions: TreePosition[]) {
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  swayInWind(material);
  const slots: { mesh: THREE.InstancedMesh; index: number }[] = [];
  const transform = new THREE.Object3D();
  const near = new Map<TreeKind, THREE.BufferGeometry>();
  const far = new Map<TreeKind, THREE.BufferGeometry>();
  const shape = (kind: TreeKind) => {
    if (!near.has(kind)) {
      const palm = kind === "palm" || kind === "fan-palm";
      near.set(kind, palm ? joined(trunkGeometry(), kind === "palm" ? canopyGeometry() : fanCanopyGeometry()) : broadleafGeometry(kind === "tall-broadleaf"));
      far.set(kind, palm ? joined(trunkGeometry(true), kind === "palm" ? canopyGeometry(true) : fanCanopyGeometry()) : broadleafGeometry(kind === "tall-broadleaf", true));
    }
    return near.get(kind)!;
  };
  const patches = new Map<string, { kind: TreeKind; entries: { position: TreePosition; index: number }[] }>();
  positions.forEach((position, index) => {
    const key = `${position.kind}:${Math.floor(position.x / patchSize)}:${Math.floor(position.z / patchSize)}`;
    let patch = patches.get(key);
    if (!patch) patches.set(key, patch = { kind: position.kind, entries: [] });
    patch.entries.push({ position, index });
  });
  const meshes: { kind: TreeKind; mesh: THREE.InstancedMesh }[] = [];
  const stand = (mesh: THREE.InstancedMesh, instance: number, position: TreePosition) => {
    transform.position.set(position.x, position.y, position.z);
    transform.rotation.y = position.seed * Math.PI * 2;
    transform.scale.setScalar((0.85 + position.seed * 0.3) * (0.22 + 0.78 * (position.grown ?? 1)));
    transform.updateMatrix();
    mesh.setMatrixAt(instance, transform.matrix);
  };
  for (const { kind, entries } of patches.values()) {
    const mesh = new THREE.InstancedMesh(shape(kind), material, entries.length);
    entries.forEach(({ position, index }, instance) => {
      stand(mesh, instance, position);
      slots[index] = { mesh, index: instance };
    });
    mesh.computeBoundingSphere();
    // Room to lean in a gale, and for young trees to grow.
    mesh.boundingSphere!.radius += entries.some(({ position }) => position.grown !== undefined) ? 12 : 4;
    group.add(mesh, shadeOf(mesh, kind));
    meshes.push({ kind, mesh });
  }
  // The shapes not in use are kept on the graphics card, so that zooming past the change does not wait for them.
  const spares = [...near.keys()].map((kind) => {
    const mesh = new THREE.InstancedMesh(far.get(kind)!, material, 1);
    mesh.count = 0;
    mesh.frustumCulled = false;
    return { kind, mesh };
  });
  group.add(...spares.map(({ mesh }) => mesh));
  const hidden = new THREE.Matrix4().makeScale(0, 0, 0);
  let distant = false;
  return {
    group,
    /** Draws simpler trees while `view` world units fit between top and bottom of the screen and that is a lot. */
    detail(view: number) {
      if (view > farView === distant) return;
      distant = !distant;
      for (const { kind, mesh } of meshes) mesh.geometry = (distant ? far : near).get(kind)!;
      for (const { kind, mesh } of spares) mesh.geometry = (distant ? near : far).get(kind)!;
    },
    /** Draws a tree anew at the size it has reached, or stands one where another was removed. */
    grow(index: number, position: TreePosition) {
      const slot = slots[index];
      if (!slot) throw new Error("Cannot grow a missing tree.");
      stand(slot.mesh, slot.index, position);
      slot.mesh.instanceMatrix.needsUpdate = true;
    },
    remove(index: number) {
      const slot = slots[index];
      if (!slot) throw new Error("Cannot remove a missing tree.");
      slot.mesh.setMatrixAt(slot.index, hidden);
      slot.mesh.instanceMatrix.needsUpdate = true;
    },
  };
}
