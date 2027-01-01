import * as THREE from "three";
import { GRID_TILE_SIZE, type GridTile } from "../logic/grid";
import type { Terrain } from "../logic/terrain";

/** How far the road stands clear of the ground. */
const lift = 0.07;
/** Each tile is cut this many times each way, finely enough for the verges to curve. */
const cuts = 6;

/** How far a point of a road tile (0–1 each way) lies from the verge, in tiles; half at the crown. */
function fromVerge(u: number, v: number, paved: (dx: number, dz: number) => boolean): number {
  const half = 0.5;
  const across = Math.min(half, paved(-1, 0) ? half : u, paved(1, 0) ? half : 1 - u);
  const along = Math.min(half, paved(0, -1) ? half : v, paved(0, 1) ? half : 1 - v);
  // Bends and dead ends are rounded off.
  let distance = half - Math.hypot(half - across, half - along);
  for (const dx of [-1, 1]) for (const dz of [-1, 1]) {
    if (paved(dx, 0) && paved(0, dz) && !paved(dx, dz)) distance = Math.min(distance, Math.hypot(dx < 0 ? u : 1 - u, dz < 0 ? v : 1 - v));
  }
  return distance;
}

/** Road laid over the given tiles, lying on the ground whichever way it slopes. */
export function roadSurfaceGeometry(tiles: readonly GridTile[], terrain: Pick<Terrain, "cornerHeight">): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const verge: number[] = [];
  const index: number[] = [];
  const points = new Map<string, number>();
  const road = new Set(tiles.map(({ x, z }) => `${x},${z}`));
  for (const { x, z } of tiles) {
    const paved = (dx: number, dz: number) => road.has(`${x + dx},${z + dz}`);
    const [near, right, below, far] = [terrain.cornerHeight(x, z), terrain.cornerHeight(x + 1, z), terrain.cornerHeight(x, z + 1), terrain.cornerHeight(x + 1, z + 1)];
    const point = (i: number, j: number) => {
      const key = `${x * cuts + i},${z * cuts + j}`;
      let at = points.get(key);
      if (at === undefined) {
        points.set(key, at = positions.length / 3);
        const [u, v] = [i / cuts, j / cuts];
        // Split along the same diagonal as the ground (see `Terrain.heightAt`), so neither pokes through the other.
        const height = u >= v ? near + (right - near) * u + (far - right) * v : near + (far - below) * u + (below - near) * v;
        positions.push((x + u) * GRID_TILE_SIZE, height + lift, (z + v) * GRID_TILE_SIZE);
        uvs.push((x + u) / 2, (z + v) / 2);
        verge.push(fromVerge(u, v, paved));
      }
      return at;
    };
    for (let i = 0; i < cuts; i++) for (let j = 0; j < cuts; j++) {
      const [a, b, c, d] = [point(i, j), point(i + 1, j), point(i, j + 1), point(i + 1, j + 1)];
      index.push(a, d, b, a, c, d);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("verge", new THREE.Float32BufferAttribute(verge, 1));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}

/** Brown dirt strewn with gravel, two tiles to a side; the alpha channel holds soft, cloudy noise. */
let gravel: THREE.DataTexture | null = null;
function gravelTexture() {
  if (gravel) return gravel;
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  let seed = 7;
  const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 0x100000000; };
  const waves = Array.from({ length: 26 }, () => {
    const [a, b] = [Math.round(random() * 14 - 7), Math.round(random() * 14 - 7)];
    return { a, b, shift: random() * Math.PI * 2, size: 1 / (1 + Math.hypot(a, b) * 0.35) };
  });
  const whole = waves.reduce((sum, wave) => sum + wave.size, 0);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const cloud = waves.reduce((sum, wave) => sum + wave.size * Math.sin(Math.PI * 2 * (wave.a * x + wave.b * y) / size + wave.shift), 0) / whole;
    const noise = THREE.MathUtils.clamp(0.5 + cloud * 1.6, 0, 1);
    const shade = 0.86 + noise * 0.2 + (random() - 0.5) * 0.16;
    data.set([140 * shade, 111 * shade, 80 * shade, noise * 255], (y * size + x) * 4);
  }
  // Stones, each lit from above and shaded beneath.
  const stones = [[150, 128, 100], [112, 94, 76], [168, 146, 116], [92, 74, 56], [136, 110, 82]];
  for (let n = 0; n < 1500; n++) {
    const [cx, cy, radius, squash] = [random() * size, random() * size, 1 + random() ** 3 * 3.2, 0.65 + random() * 0.35];
    const color = stones[Math.floor(random() * stones.length)];
    const reach = Math.ceil(radius) + 1;
    for (let dy = -reach; dy <= reach; dy++) for (let dx = -reach; dx <= reach; dx++) {
      const at = (((Math.floor(cy) + dy + size) % size) * size + (Math.floor(cx) + dx + size) % size) * 4;
      if (Math.hypot(dx, dy / squash) <= radius) {
        const light = 1 - dy / radius * 0.16;
        for (let c = 0; c < 3; c++) data[at + c] = Math.min(255, color[c] * light);
      } else if (Math.hypot(dx - 0.6, (dy - 1) / squash) <= radius) for (let c = 0; c < 3; c++) data[at + c] *= 0.72;
    }
  }
  const texture = new THREE.DataTexture(data, size, size);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return gravel = texture;
}

/** A gravel road: ragged verges that thin out into the ground, and two wheel ruts worn along it. */
export function createRoadMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({
    map: gravelTexture(), roughness: 1, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float verge;\nvarying float vVerge;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvVerge = verge;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vVerge;")
      .replace("#include <map_fragment>", `#include <map_fragment>
        float broad = texture2D(map, vMapUv * 0.23).a;
        float ragged = texture2D(map, vMapUv * 1.3).a;
        float inward = vVerge + (ragged - 0.5) * 0.16 + (broad - 0.5) * 0.08;
        float rut = exp(-pow((inward - 0.27) / 0.055, 2.0));
        diffuseColor.rgb *= mix(0.84, 1.14, broad) * (1.0 - 0.38 * rut) * mix(0.78, 1.0, smoothstep(0.04, 0.2, inward));
        diffuseColor.a = smoothstep(0.03, 0.12, inward);`);
  };
  return material;
}

/** A short, winding stretch of road on level ground, for pictures. */
export function createRoadSample(): THREE.Group {
  const sample = new THREE.Group();
  const tiles = [[-2, 1], [-1, 1], [0, 1], [0, 0], [0, -1], [1, -1], [2, -1]].map(([x, z]) => ({ x, z }));
  sample.add(new THREE.Mesh(roadSurfaceGeometry(tiles, { cornerHeight: () => 0 }), createRoadMaterial()));
  return sample;
}
