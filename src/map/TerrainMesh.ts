import * as THREE from "three";
import { GRID_TILE_SIZE, type GridFootprint } from "../logic/grid";
import { Shore } from "./shore";
import { gritTexture } from "../scene/grit";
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
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>;
  private readonly typeTexture: THREE.DataTexture;
  /** How far feet and wheels have worn each tile down to the earth. */
  private readonly wearTexture: THREE.DataTexture;
  private readonly gridMode = { value: 0 };
  private readonly terrain: Terrain;
  private readonly shore: Shore;
  private readonly skirtTops: { vertex: number; corner: number }[];

  constructor(terrain: Terrain) {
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

    this.wearTexture = new THREE.DataTexture(new Uint8Array(terrain.size * terrain.size), terrain.size, terrain.size, THREE.RedFormat);
    this.wearTexture.unpackAlignment = 1;
    this.wearTexture.magFilter = this.wearTexture.minFilter = THREE.LinearFilter;
    this.wearTexture.needsUpdate = true;

    const material = new THREE.MeshLambertMaterial();
    material.onBeforeCompile = (shader) => {
      shader.uniforms.terrainTypes = { value: this.typeTexture };
      shader.uniforms.grit = { value: gritTexture() };
      shader.uniforms.wear = { value: this.wearTexture };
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
          uniform sampler2D grit;
          uniform sampler2D wear;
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
        .replace("#include <map_fragment>", `
          vec2 ground = vTerrainPosition.xz;
          // Jitter the lookup so tile-type borders look hand-painted rather than bilinear.
          vec2 jitter = (texture2D(grit, ground * 0.055).rg - 0.5) * ${(GRID_TILE_SIZE * 0.8).toFixed(2)};
          vec4 types = texture2D(terrainTypes, (ground + jitter) / terrainWorldSize + 0.5);
          // Noise at several sizes, so some of it shows as speckle from any height.
          // Each is turned a different way, and the small ones fade with distance, so no pattern repeats.
          vec2 askew = vec2(ground.x * 0.8 - ground.y * 0.6, ground.x * 0.6 + ground.y * 0.8);
          vec2 across = vec2(ground.x * 0.47 + ground.y * 0.883, ground.y * 0.47 - ground.x * 0.883);
          float close = 1.0 - smoothstep(0.12, 0.34, max(fwidth(ground.x), fwidth(ground.y)));
          vec4 fine = mix(vec4(0.5), texture2D(grit, askew * 0.11), 0.15 + 0.85 * close);
          vec4 coarse = mix(texture2D(grit, across * 0.027 + 0.3), texture2D(grit, askew * 0.0113 + 0.8), 0.5 - 0.3 * close);
          vec4 broad = texture2D(grit, ground * 0.0042 + 0.6);
          float speck = (texture2D(grit, across * 0.043 + 0.1).a - 0.5) * 0.95 + (fine.a - 0.5) * 0.75 + (fine.r - 0.5) * 0.8;
          float flecks = fine.g;
          vec3 season = diffuse;
          // Turf: olive tufts over dry straw, wearing through to bare earth in patches.
          vec3 soil = mix(vec3(0.15, 0.1, 0.055), vec3(0.34, 0.25, 0.145), clamp(0.5 + speck, 0.0, 1.0));
          vec3 straw = mix(vec3(0.17, 0.15, 0.065), vec3(0.42, 0.37, 0.19), clamp(0.5 + speck, 0.0, 1.0));
          vec3 tufts = mix(vec3(0.045, 0.075, 0.02), vec3(0.2, 0.25, 0.085), clamp(0.5 + speck * 1.15, 0.0, 1.0));
          float dry = broad.r * 0.65 + coarse.g * 0.35;
          float worn = texture2D(wear, (ground + jitter * 1.6) / terrainWorldSize + 0.5).r;
          vec3 grass = mix(tufts, straw, smoothstep(0.42, 0.74, dry + speck * 0.3) * 0.8);
          float bare = smoothstep(0.6, 0.78, broad.g * 0.6 + coarse.r * 0.4 + speck * 0.22);
          grass = mix(grass, soil, max(bare * 0.8, smoothstep(0.3, 0.75, worn + (coarse.r - 0.5) * 0.7 + speck * 0.35) * 0.85));
          grass *= season;
          vec3 jungle = mix(vec3(0.025, 0.045, 0.012), vec3(0.115, 0.15, 0.05), clamp(0.5 + speck * 1.1, 0.0, 1.0)) * mix(0.8, 1.2, coarse.g) * season;
          vec3 sand = mix(vec3(0.44, 0.34, 0.19), vec3(0.86, 0.73, 0.47), clamp(0.62 + speck * 0.8, 0.0, 1.0)) * mix(0.85, 1.08, coarse.r);
          sand = mix(sand * vec3(0.6, 0.56, 0.5), sand, smoothstep(-0.5, 0.45, vTerrainPosition.y + speck * 0.5));
          vec3 dirt = soil * mix(0.85, 1.25, coarse.g);
          vec3 facing = normalize(vTerrainNormal);
          vec3 rock = mix(vec3(0.27, 0.25, 0.21), vec3(0.45, 0.41, 0.34), fine.b) * (1.0 + speck * 0.5);
          rock *= 1.0 - 0.28 * smoothstep(0.55, 0.8, coarse.b);
          // Borders crumble into loose grains.
          float edge = (coarse.r - 0.5) * 0.45 + speck * 0.42;
          vec3 color = grass;
          color = mix(color, jungle, smoothstep(0.36, 0.64, types.g + edge));
          color = mix(color, dirt, smoothstep(0.38, 0.62, types.b + edge));
          color = mix(color, rock, smoothstep(0.36, 0.64, types.a + edge));
          color = mix(color, sand, smoothstep(0.38, 0.62, types.r + edge));
          // Wherever grass or jungle comes down to the sea there is a strip of beach, wet and foamy at its edge.
          float tide = vTerrainPosition.y + (coarse.r - 0.5) * 0.7 + speck * 0.35;
          color = mix(color, sand, 1.0 - smoothstep(0.35, 0.8, tide));
          // Steep faces are bare cliff whatever the tile is: layered stone, cracks and ledges.
          float cliff = smoothstep(0.13, 0.27, 1.0 - facing.y + (coarse.r - 0.5) * 0.1);
          if (cliff > 0.0) {
            vec3 sides = pow(abs(facing), vec3(4.0));
            sides /= sides.x + sides.y + sides.z;
            // Work across the face: sideways along it, and up.
            vec2 face = vec2(abs(facing.x) > abs(facing.z) ? vTerrainPosition.z : vTerrainPosition.x, vTerrainPosition.y);
            face += (vec2(terrainNoise(face * 0.7), terrainNoise(face * 0.7 + 31.0)) - 0.5) * 1.1;
            // Big weathered blocks, broken into smaller ones; each facet has its own tone and tilt.
            vec3 blocks = rockCells(face * vec2(0.3, 0.42));
            vec3 chips = rockCells(face * vec2(0.95, 1.25) + 13.0);
            float bedding = terrainNoise(vec2(face.x * 0.06, vTerrainPosition.y * 0.9 + terrainNoise(face * 0.15) * 2.0));
            vec3 stone = mix(vec3(0.36, 0.32, 0.26), vec3(0.6, 0.54, 0.43), blocks.y * 0.5 + bedding * 0.5);
            stone *= 0.8 + 0.28 * chips.y;
            stone *= (0.86 + 0.24 * wrappedNoise(vTerrainPosition * 4.5, sides)) * (1.0 + speck * 0.35);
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
          color = mix(color, vec3(0.62, 0.68, 0.6), (1.0 - smoothstep(0.02, 0.2, abs(vTerrainPosition.y - 0.05 + speck * 0.14))) * 0.55);
          diffuseColor.rgb = color;
          float tileGrid = gridLines(ground / ${GRID_TILE_SIZE.toFixed(1)});
          float macroGrid = gridLines(ground / ${(GRID_TILE_SIZE * 8).toFixed(1)});
          diffuseColor.rgb = mix(diffuseColor.rgb, color.g > 0.3 ? vec3(0.12, 0.1, 0.06) : vec3(0.62, 0.58, 0.38), gridMode == 1.0 ? tileGrid * 0.4 : 0.0);
          if (gridMode == 2.0) diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.95, 0.85, 0.25), macroGrid * 0.75);`);
    };
    this.mesh = new THREE.Mesh(geometry, material);
    this.mesh.receiveShadow = true;
    this.shore = new Shore(terrain, material);
    this.mesh.add(this.shore.mesh);
    // Drawn after trees and buildings, so the ground they hide costs nothing.
    this.mesh.renderOrder = this.shore.mesh.renderOrder = 1;
    this.makeWayForShore({ minX: -terrain.half, maxX: terrain.half, minZ: -terrain.half, maxZ: terrain.half });
    terrain.onChange((bounds) => this.update(bounds));
  }

  /** Wears the turf away on and around these footprints. */
  setWear(footprints: readonly GridFootprint[]) {
    const { size, half } = this.terrain;
    const data = this.wearTexture.image.data as unknown as Uint8Array;
    data.fill(0);
    for (const { minX, minZ, sizeX, sizeZ } of footprints) {
      for (let z = minZ - 1; z <= minZ + sizeZ; z++) for (let x = minX - 1; x <= minX + sizeX; x++) {
        if (Math.abs(x + 0.5) > half || Math.abs(z + 0.5) > half) continue;
        const inside = x >= minX && z >= minZ && x < minX + sizeX && z < minZ + sizeZ;
        const index = (z + half) * size + x + half;
        data[index] = Math.max(data[index], inside ? 255 : 120);
      }
    }
    this.wearTexture.needsUpdate = true;
  }

  /** Leaves out the tiles the finer shore is drawn over, and puts back those it has left. */
  private makeWayForShore(tiles: CornerBounds) {
    const { terrain } = this;
    const index = this.mesh.geometry.index!;
    for (let tz = tiles.minZ; tz < tiles.maxZ; tz++) {
      let changed = false;
      for (let tx = tiles.minX; tx < tiles.maxX; tx++) {
        const first = terrain.tileIndex(tx, tz) * 6;
        const a = terrain.cornerIndex(tx, tz);
        const below = terrain.cornerIndex(tx, tz + 1);
        const hidden = this.shore.has(tx, tz);
        if ((index.getX(first + 1) === a) === hidden) continue;
        changed = true;
        (hidden ? [a, a, a, a, a, a] : [a, below + 1, a + 1, a, below, below + 1]).forEach((vertex, i) => index.setX(first + i, vertex));
      }
      if (changed) index.addUpdateRange(terrain.tileIndex(tiles.minX, tz) * 6, (tiles.maxX - tiles.minX) * 6);
    }
    index.needsUpdate = true;
  }

  /** 0 = no lines, 1 = full tile grid (G), 2 = macro planning grid (C). */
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
      for (let cx = minX; cx <= maxX; cx++) {
        const { x, y, z } = terrain.slopeAt(cx, cz);
        normal.setXYZ(terrain.cornerIndex(cx, cz), x, y, z);
      }
      normal.addUpdateRange(terrain.cornerIndex(minX, cz) * 3, (maxX - minX + 1) * 3);
    }
    normal.needsUpdate = true;
    this.writeTypes(bounds);
    this.makeWayForShore(this.shore.update(bounds));
  }
}
