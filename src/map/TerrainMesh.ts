import * as THREE from "three";
import { GRID_TILE_SIZE } from "../logic/grid";
import { Terrain, terrainTypes, type CornerBounds } from "../logic/terrain";

// Per-tile blend weights (R sand, G jungle, B dirt, A rock); grass shows wherever all are zero.
const weights: Record<typeof terrainTypes[number], [number, number, number, number]> = {
  water: [255, 0, 0, 0],
  sand: [255, 0, 0, 0],
  grass: [0, 0, 0, 0],
  jungle: [0, 255, 0, 0],
  dirt: [0, 0, 255, 0],
  rock: [0, 0, 0, 255],
};

const SKIRT_DEPTH = -12;

/** Renders a {@link Terrain} with one vertex per tile corner, so the mesh follows the tile grid exactly. */
export class TerrainMesh {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly typeTexture: THREE.DataTexture;
  private readonly gridMode = { value: 0 };
  private readonly terrain: Terrain;
  private readonly skirtTops: { vertex: number; corner: number }[];

  constructor(terrain: Terrain, groundTexture: THREE.Texture) {
    this.terrain = terrain;
    const corners = terrain.size + 1;
    const positions = new Float32Array(corners * corners * 3);
    const indices: number[] = [];
    for (let cz = -terrain.half; cz <= terrain.half; cz++) {
      for (let cx = -terrain.half; cx <= terrain.half; cx++) {
        const index = terrain.cornerIndex(cx, cz);
        positions[index * 3] = cx * GRID_TILE_SIZE;
        positions[index * 3 + 1] = terrain.cornerHeight(cx, cz);
        positions[index * 3 + 2] = cz * GRID_TILE_SIZE;
      }
    }
    // Two triangles per tile, split along the (0,0)–(1,1) diagonal to match Terrain.heightAt.
    for (let tz = -terrain.half; tz < terrain.half; tz++) {
      for (let tx = -terrain.half; tx < terrain.half; tx++) {
        const a = terrain.cornerIndex(tx, tz);
        const b = terrain.cornerIndex(tx + 1, tz);
        const c = terrain.cornerIndex(tx, tz + 1);
        const d = terrain.cornerIndex(tx + 1, tz + 1);
        indices.push(a, d, b, a, c, d);
      }
    }
    // Land that runs off the map edge gets a skirt so its cut side is solid, not open to the sky.
    const skirtPositions: number[] = [];
    const skirtIndices: number[] = [];
    const base = corners * corners;
    // Each skirt top vertex follows its terrain corner when the ground changes.
    const skirtTops: { vertex: number; corner: number }[] = [];
    const addSkirt = (ax: number, az: number, bx: number, bz: number, outX: number, outZ: number) => {
      const ha = terrain.cornerHeight(ax, az);
      const hb = terrain.cornerHeight(bx, bz);
      const first = base + skirtPositions.length / 3;
      skirtTops.push({ vertex: first, corner: terrain.cornerIndex(ax, az) }, { vertex: first + 1, corner: terrain.cornerIndex(bx, bz) });
      skirtPositions.push(ax * GRID_TILE_SIZE, ha, az * GRID_TILE_SIZE, bx * GRID_TILE_SIZE, hb, bz * GRID_TILE_SIZE,
        ax * GRID_TILE_SIZE, SKIRT_DEPTH, az * GRID_TILE_SIZE, bx * GRID_TILE_SIZE, SKIRT_DEPTH, bz * GRID_TILE_SIZE);
      // Wind the two triangles so they face away from the map.
      const alongX = bx - ax;
      const alongZ = bz - az;
      const facesOut = (alongX * outZ - alongZ * outX) < 0;
      if (facesOut) skirtIndices.push(first, first + 1, first + 3, first, first + 3, first + 2);
      else skirtIndices.push(first, first + 3, first + 1, first, first + 2, first + 3);
    };
    for (let i = -terrain.half; i < terrain.half; i++) {
      addSkirt(i, -terrain.half, i + 1, -terrain.half, 0, -1);
      addSkirt(i, terrain.half, i + 1, terrain.half, 0, 1);
      addSkirt(-terrain.half, i, -terrain.half, i + 1, -1, 0);
      addSkirt(terrain.half, i, terrain.half, i + 1, 1, 0);
    }
    const allPositions = new Float32Array(positions.length + skirtPositions.length);
    allPositions.set(positions);
    allPositions.set(skirtPositions, positions.length);
    indices.push(...skirtIndices);
    this.skirtTops = skirtTops;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(allPositions, 3));
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    // Leave room for ground raised later.
    geometry.boundingSphere!.radius += 60;

    this.typeTexture = new THREE.DataTexture(new Uint8Array(terrain.size * terrain.size * 4), terrain.size, terrain.size, THREE.RGBAFormat);
    this.typeTexture.magFilter = this.typeTexture.minFilter = THREE.LinearFilter;
    this.writeTypes({ minX: -terrain.half, maxX: terrain.half, minZ: -terrain.half, maxZ: terrain.half });

    groundTexture.wrapS = groundTexture.wrapT = THREE.RepeatWrapping;
    groundTexture.colorSpace = THREE.SRGBColorSpace;
    groundTexture.anisotropy = 4;
    groundTexture.repeat.set(terrain.size / 4, terrain.size / 4);
    const material = new THREE.MeshStandardMaterial({ map: groundTexture, roughness: 0.95 });
    material.onBeforeCompile = (shader) => {
      shader.uniforms.terrainTypes = { value: this.typeTexture };
      shader.uniforms.terrainWorldSize = { value: terrain.worldSize };
      shader.uniforms.gridMode = this.gridMode;
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "varying vec3 vTerrainPosition;\nvarying vec3 vTerrainNormal;\nvoid main() {")
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvTerrainPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvTerrainNormal = normal;");
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", `
          varying vec3 vTerrainPosition;
          varying vec3 vTerrainNormal;
          uniform sampler2D terrainTypes;
          uniform float terrainWorldSize;
          uniform float gridMode;
          float terrainHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float terrainNoise(vec2 p) {
            vec2 cell = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(terrainHash(cell), terrainHash(cell + vec2(1.0, 0.0)), f.x),
              mix(terrainHash(cell + vec2(0.0, 1.0)), terrainHash(cell + vec2(1.0, 1.0)), f.x), f.y
            );
          }
          // Noise wrapped round slopes: each face is textured from the side it looks to, so
          // detail keeps its size on cliffs instead of smearing down them.
          float wrappedNoise(vec3 p, vec3 w) {
            return terrainNoise(p.zy) * w.x + terrainNoise(p.xz) * w.y + terrainNoise(p.xy) * w.z;
          }
          // Irregular cells: x = distance to the nearest joint, y = the cell's own shade,
          // z = -1 to 1 from its lower to its upper side, as if the facet leaned.
          vec3 rockCells(vec2 p) {
            vec2 cell = floor(p);
            float nearest = 8.0;
            float second = 8.0;
            vec2 id = cell;
            vec2 offset = vec2(0.0);
            for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
              vec2 c = cell + vec2(float(i), float(j));
              vec2 d = c + 0.15 + 0.7 * vec2(terrainHash(c), terrainHash(c + 57.0)) - p;
              float r = dot(d, d);
              if (r < nearest) { second = nearest; nearest = r; id = c; offset = d; }
              else if (r < second) second = r;
            }
            float lean = dot(-offset, normalize(vec2(terrainHash(id + 3.0) - 0.5, 0.8)));
            return vec3(sqrt(second) - sqrt(nearest), terrainHash(id + 11.0), clamp(lean * 1.6, -1.0, 1.0));
          }
          float gridLines(vec2 cells) {
            vec2 distance = abs(fract(cells + 0.5) - 0.5) / max(fwidth(cells), vec2(0.0001));
            return 1.0 - min(min(distance.x, distance.y), 1.0);
          }
          void main() {`)
        .replace("#include <map_fragment>", `#include <map_fragment>
          vec2 ground = vTerrainPosition.xz;
          // Jitter the lookup so tile-type borders look hand-painted rather than bilinear.
          vec2 jitter = (vec2(terrainNoise(ground * 0.45), terrainNoise(ground * 0.45 + 17.0)) - 0.5) * ${(GRID_TILE_SIZE * 0.55).toFixed(2)};
          vec4 types = texture2D(terrainTypes, (ground + jitter) / terrainWorldSize + 0.5);
          float patches = terrainNoise(ground * 0.075);
          float flecks = terrainNoise(ground * 1.4);
          vec3 grass = diffuseColor.rgb * vec3(0.84, 1.04, 0.7) * mix(0.84, 1.14, patches);
          grass = mix(grass, vec3(0.16, 0.22, 0.09), (1.0 - flecks) * 0.14);
          vec3 jungle = diffuseColor.rgb * vec3(0.5, 0.74, 0.44) * mix(0.8, 1.1, terrainNoise(ground * 0.3));
          float grains = terrainNoise(ground * 4.5);
          vec3 sand = mix(vec3(0.6, 0.5, 0.31), vec3(0.86, 0.77, 0.53), grains) * mix(0.9, 1.06, terrainNoise(ground * 0.25));
          sand = mix(sand * vec3(0.72, 0.68, 0.6), sand, smoothstep(-0.6, 0.4, vTerrainPosition.y));
          vec3 dirt = mix(vec3(0.34, 0.24, 0.14), vec3(0.47, 0.35, 0.22), terrainNoise(ground * 2.2));
          vec3 facing = normalize(vTerrainNormal);
          vec3 sides = pow(abs(facing), vec3(4.0));
          sides /= sides.x + sides.y + sides.z;
          vec3 rock = mix(vec3(0.3, 0.28, 0.24), vec3(0.46, 0.42, 0.35), wrappedNoise(vTerrainPosition * 1.1 + 3.0, sides));
          rock = mix(rock, rock * 0.72, smoothstep(0.55, 0.8, wrappedNoise(vTerrainPosition * 3.1, sides)));
          float edge = (terrainNoise(ground * 0.9) - 0.5) * 0.35;
          vec3 color = grass;
          color = mix(color, jungle, smoothstep(0.25, 0.75, types.g + edge));
          color = mix(color, dirt, smoothstep(0.25, 0.75, types.b + edge));
          color = mix(color, rock, smoothstep(0.25, 0.75, types.a + edge));
          color = mix(color, sand, smoothstep(0.3, 0.7, types.r + edge));
          // Steep faces are bare cliff whatever the tile is: layered stone, cracks and ledges.
          float cliff = smoothstep(0.13, 0.27, 1.0 - facing.y + (wrappedNoise(vTerrainPosition * 0.6, sides) - 0.5) * 0.1);
          if (cliff > 0.0) {
            // Work across the face: sideways along it, and up.
            vec2 face = vec2(abs(facing.x) > abs(facing.z) ? vTerrainPosition.z : vTerrainPosition.x, vTerrainPosition.y);
            face += (vec2(terrainNoise(face * 0.7), terrainNoise(face * 0.7 + 31.0)) - 0.5) * 1.1;
            // Big weathered blocks, broken into smaller ones; each facet has its own tone and tilt.
            vec3 blocks = rockCells(face * vec2(0.3, 0.42));
            vec3 chips = rockCells(face * vec2(0.95, 1.25) + 13.0);
            float bedding = terrainNoise(vec2(face.x * 0.06, vTerrainPosition.y * 0.9 + terrainNoise(face * 0.15) * 2.0));
            vec3 stone = mix(vec3(0.36, 0.32, 0.26), vec3(0.6, 0.54, 0.43), blocks.y * 0.5 + bedding * 0.5);
            stone *= 0.8 + 0.28 * chips.y;
            stone *= 0.86 + 0.24 * wrappedNoise(vTerrainPosition * 4.5, sides);
            stone *= 1.0 + blocks.z * 0.2 + chips.z * 0.14;
            // Shadow in the joints: deep between blocks, slight between chips, and fading in places.
            float broken = smoothstep(0.25, 0.7, terrainNoise(face * 0.45 + 5.0));
            stone *= mix(1.0, smoothstep(0.0, 0.14, blocks.x) * 0.45 + 0.55, 0.35 + 0.65 * broken);
            stone *= smoothstep(0.0, 0.12, chips.x) * 0.18 + 0.82;
            // Green on the ledges, and a dark wet band where the sea washes the foot.
            float moss = smoothstep(0.55, 0.75, wrappedNoise(vTerrainPosition * 0.5 + 40.0, sides)) * smoothstep(0.35, 0.8, facing.y);
            stone = mix(stone, vec3(0.2, 0.25, 0.11), moss * 0.55);
            stone *= mix(0.5, 1.0, smoothstep(0.1, 1.3, vTerrainPosition.y + (flecks - 0.5) * 0.5));
            color = mix(color, stone, cliff);
          }
          diffuseColor.rgb = color;
          float tileGrid = gridLines(ground / ${GRID_TILE_SIZE.toFixed(1)});
          float macroGrid = gridLines(ground / ${(GRID_TILE_SIZE * 8).toFixed(1)});
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.12, 0.15, 0.1), tileGrid * (gridMode == 1.0 ? 0.45 : 0.05 * (1.0 - cliff)));
          if (gridMode == 2.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.85, 0.25), macroGrid * 0.75);`);
    };
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.receiveShadow = true;
    terrain.onChange((bounds) => this.update(bounds));
  }

  /** 0 = faint tile lines, 1 = full tile grid (G), 2 = macro planning grid (C). */
  setGridMode(mode: 0 | 1 | 2) {
    this.gridMode.value = mode;
  }

  get grid() {
    return this.gridMode.value as 0 | 1 | 2;
  }

  private writeTypes(bounds: CornerBounds) {
    const data = this.typeTexture.image.data as unknown as Uint8Array;
    for (let tz = Math.max(bounds.minZ, -this.terrain.half); tz < Math.min(bounds.maxZ, this.terrain.half); tz++) {
      for (let tx = Math.max(bounds.minX, -this.terrain.half); tx < Math.min(bounds.maxX, this.terrain.half); tx++) {
        data.set(weights[this.terrain.tileType(tx, tz)!], this.terrain.tileIndex(tx, tz) * 4);
      }
    }
    this.typeTexture.needsUpdate = true;
  }

  /** Redraws only the changed corners, so sculpting and grading stay smooth on big islands. */
  private update(bounds: CornerBounds) {
    const { terrain } = this;
    const position = this.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
    const normal = this.mesh.geometry.getAttribute("normal") as THREE.BufferAttribute;
    for (let cz = bounds.minZ; cz <= bounds.maxZ; cz++) {
      for (let cx = bounds.minX; cx <= bounds.maxX; cx++) {
        const index = terrain.cornerIndex(cx, cz);
        position.setY(index, terrain.heights[index]);
      }
      position.addUpdateRange(terrain.cornerIndex(bounds.minX, cz) * 3, (bounds.maxX - bounds.minX + 1) * 3);
    }
    if (bounds.minX <= -terrain.half || bounds.maxX >= terrain.half || bounds.minZ <= -terrain.half || bounds.maxZ >= terrain.half) {
      for (const { vertex, corner } of this.skirtTops) position.setY(vertex, terrain.heights[corner]);
      const first = (terrain.size + 1) ** 2;
      position.addUpdateRange(first * 3, (position.count - first) * 3);
    }
    position.needsUpdate = true;
    // Slopes change one corner beyond the moved ones.
    const minX = Math.max(-terrain.half, bounds.minX - 1);
    const maxX = Math.min(terrain.half, bounds.maxX + 1);
    for (let cz = Math.max(-terrain.half, bounds.minZ - 1); cz <= Math.min(terrain.half, bounds.maxZ + 1); cz++) {
      for (let cx = minX; cx <= maxX; cx++) this.setNormal(normal, cx, cz);
      normal.addUpdateRange(terrain.cornerIndex(minX, cz) * 3, (maxX - minX + 1) * 3);
    }
    normal.needsUpdate = true;
    this.writeTypes(bounds);
  }

  /** The mean slope of the triangles that meet at a corner, as computeVertexNormals finds it. */
  private setNormal(normal: THREE.BufferAttribute, cx: number, cz: number) {
    const { terrain } = this;
    let x = 0;
    let y = 0;
    let z = 0;
    const add = (dx: number, dz: number) => { x -= dx; y += GRID_TILE_SIZE; z -= dz; };
    for (let dz = -1; dz <= 0; dz++) {
      for (let dx = -1; dx <= 0; dx++) {
        if (!terrain.containsTile(cx + dx, cz + dz)) continue;
        const [h00, h10, h01, h11] = terrain.tileCorners(cx + dx, cz + dz);
        // The two triangles of a tile share its (0,0)–(1,1) diagonal.
        if (dx === dz || dx < dz) add(h10 - h00, h11 - h10);
        if (dx === dz || dx > dz) add(h11 - h01, h01 - h00);
      }
    }
    const length = Math.hypot(x, y, z);
    normal.setXYZ(terrain.cornerIndex(cx, cz), x / length, y / length, z / length);
  }
}
