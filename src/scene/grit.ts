import * as THREE from "three";

const size = 256;
let noise: THREE.DataTexture | null = null;

/**
 * Seamless noise shared by the ground, buildings and trees: soft clouds in red and green, blotches
 * in blue and loose grains in alpha. Being a texture, it fades evenly into the distance.
 */
export function gritTexture(): THREE.DataTexture {
  if (noise) return noise;
  let seed = 1950;
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
  const clouds = (first: number, octaves: number) => {
    const sum = new Float32Array(size * size);
    let weight = 1;
    for (let octave = 0, cells = first; octave < octaves; octave++, cells *= 2, weight *= 0.62) {
      const lattice = Float32Array.from({ length: cells * cells }, random);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const [u, v] = [x / size * cells, y / size * cells];
        const [i, j] = [Math.floor(u), Math.floor(v)];
        const [s, t] = [(u - i) ** 2 * (3 - 2 * (u - i)), (v - j) ** 2 * (3 - 2 * (v - j))];
        const at = (a: number, b: number) => lattice[(b % cells) * cells + a % cells];
        sum[y * size + x] += weight * ((at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t);
      }
    }
    // Stretched so the middle of the range is well used.
    const mean = sum.reduce((total, value) => total + value, 0) / sum.length;
    const spread = Math.sqrt(sum.reduce((total, value) => total + (value - mean) ** 2, 0) / sum.length);
    return sum.map((value) => THREE.MathUtils.clamp(0.5 + (value - mean) / spread * 0.21, 0, 1));
  };
  const layers = [clouds(8, 5), clouds(8, 5), clouds(16, 2), Float32Array.from({ length: size * size }, random)];
  const data = new Uint8Array(size * size * 4);
  layers.forEach((layer, channel) => layer.forEach((value, i) => { data[i * 4 + channel] = Math.round(value * 255); }));
  noise = new THREE.DataTexture(data, size, size);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.magFilter = THREE.LinearFilter;
  noise.minFilter = THREE.LinearMipmapLinearFilter;
  noise.generateMipmaps = true;
  noise.needsUpdate = true;
  return noise;
}

/** Years of sun, rain and mud: mottled paint, runs down the walls, rust and lichen on roofs, dirt splashed up from the ground. */
function weather(shader: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }) {
  shader.uniforms.grit = { value: gritTexture() };
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float vAbove;")
    .replace("#include <begin_vertex>", "#include <begin_vertex>\nvAbove = position.y;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform sampler2D grit;\nvarying float vAbove;")
    .replace("#include <normal_fragment_maps>", `#include <normal_fragment_maps>
      {
        mat3 toWorld = transpose(mat3(viewMatrix));
        vec3 spot = toWorld * -vViewPosition + cameraPosition;
        vec3 facing = toWorld * normal;
        float flat_ = smoothstep(0.35, 0.7, abs(facing.y));
        vec2 face = abs(facing.y) > 0.5 ? spot.xz : vec2(abs(facing.x) > abs(facing.z) ? spot.z : spot.x, spot.y);
        vec4 grain = texture2D(grit, face * 0.31);
        vec4 stain = texture2D(grit, face * 0.037 + 0.37);
        float runs = texture2D(grit, vec2(face.x * 0.23, face.y * 0.018)).r;
        vec3 paint = diffuseColor.rgb;
        float light = dot(paint, vec3(0.3, 0.59, 0.11));
        // Paint worn unevenly, with a little grit in it.
        paint *= 0.72 + 0.34 * grain.r + 0.22 * stain.g;
        paint *= 0.93 + 0.14 * grain.a;
        // Rain runs down the walls; roofs gather rust and lichen.
        paint *= 1.0 - (1.0 - flat_) * 0.3 * smoothstep(0.5, 0.85, runs);
        float rust = flat_ * smoothstep(0.52, 0.8, stain.r + (grain.g - 0.5) * 0.35);
        paint = mix(paint, vec3(0.2, 0.12, 0.065) * (0.5 + light * 1.6), rust * 0.5);
        #ifdef USE_COLOR
          // Mud splashed up from the ground.
          float mud = (1.0 - smoothstep(0.1, 1.5, vAbove + (grain.g - 0.5) * 1.3)) * (1.0 - flat_ * 0.6);
          paint = mix(paint, vec3(0.2, 0.145, 0.085), mud * 0.5);
        #endif
        diffuseColor.rgb = paint;
        normal = normalize(normal + (grain.rgb - 0.5) * 0.22);
      }`);
}

/** One short name for all weathered surfaces, instead of the whole of `weather`. */
const weathered = () => "weathered";

export const isWeathered = (material: THREE.Material) => material.onBeforeCompile === weather;

/** Weathers a building's solid surfaces; glass that lights up at night and anything see-through stays clean. */
export function weatherBuilding<T extends THREE.Object3D>(root: T): T {
  root.traverse((child) => {
    if (!(child instanceof THREE.Mesh)) return;
    for (const material of Array.isArray(child.material) ? child.material : [child.material]) {
      if (material.type !== "MeshStandardMaterial" || material.transparent || material.alphaTest || material.flatShading
        || material.userData.nightLight || material.emissive.getHex() || Object.hasOwn(material, "onBeforeCompile")) continue;
      material.onBeforeCompile = weather;
      material.customProgramCacheKey = weathered;
    }
  });
  return root;
}
