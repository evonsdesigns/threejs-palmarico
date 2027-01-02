import * as THREE from "three";
import { gritTexture } from "./grit";

export class WaterScene {
  private readonly time = { value: 0 };
  private readonly daylight = { value: 1 };
  /** 0 calm to 1 hurricane: whitecaps. */
  private readonly chop = { value: 0 };

  private readonly pixels: Uint8Array;
  private readonly depth: THREE.DataTexture;
  private static readonly resolution = 257;

  constructor(scene: THREE.Scene, private readonly heightAt: (x: number, z: number) => number | null, private readonly terrainSize: number, extent = 2048) {
    const resolution = WaterScene.resolution;
    this.pixels = new Uint8Array(resolution * resolution * 4);
    this.depth = new THREE.DataTexture(this.pixels, resolution, resolution, THREE.RGBAFormat);
    this.depth.magFilter = this.depth.minFilter = THREE.LinearFilter;
    this.refreshDepth();
    const depth = this.depth;

    const material = new THREE.MeshBasicMaterial();
    material.onBeforeCompile = (shader) => {
      shader.uniforms.grit = { value: gritTexture() };
      shader.uniforms.waterTime = this.time;
      shader.uniforms.daylight = this.daylight;
      shader.uniforms.chop = this.chop;
      shader.uniforms.terrainDepth = { value: depth };
      shader.uniforms.terrainSize = { value: terrainSize };
      shader.uniforms.shallowColor = { value: new THREE.Color(0x2c9a8c) };
      shader.uniforms.deepColor = { value: new THREE.Color(0x0d6570) };
      shader.vertexShader = shader.vertexShader
        .replace("void main() {", "varying vec2 vWaterPosition;\nvoid main() {")
        .replace("#include <worldpos_vertex>", "#include <worldpos_vertex>\nvWaterPosition = (modelMatrix * vec4(transformed, 1.0)).xz;");
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", `
          varying vec2 vWaterPosition;
          uniform sampler2D terrainDepth;
          uniform sampler2D grit;
          uniform float terrainSize;
          uniform float waterTime;
          uniform float daylight;
          uniform float chop;
          uniform vec3 shallowColor;
          uniform vec3 deepColor;
          float waterHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
          }
          float waterNoise(vec2 p) {
            vec2 cell = floor(p);
            vec2 f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(waterHash(cell), waterHash(cell + vec2(1.0, 0.0)), f.x),
              mix(waterHash(cell + vec2(0.0, 1.0)), waterHash(cell + vec2(1.0, 1.0)), f.x), f.y
            );
          }
          void main() {`)
        .replace("#include <color_fragment>", `#include <color_fragment>
          vec2 depthUv = clamp(vWaterPosition / terrainSize + 0.5, 0.0, 1.0);
          float depth = texture2D(terrainDepth, depthUv).r;
          // Land cut off by the map edge does not trail its shallows out to sea.
          depth = mix(depth, 1.0, smoothstep(0.0, 0.03, distance(depthUv, vWaterPosition / terrainSize + 0.5)));
          float variation = waterNoise(vWaterPosition * 0.035);
          float ripples = waterNoise(vWaterPosition * 0.8 + vec2(waterTime * 0.08, waterTime * 0.05));
          diffuseColor.rgb = mix(shallowColor, deepColor, smoothstep(0.05, 0.85, depth));
          diffuseColor.rgb *= mix(0.92, 1.08, variation) * mix(0.96, 1.04, ripples);
          // Small broken wavelets, drifting two ways.
          float chopped = texture2D(grit, vWaterPosition * 0.045 + waterTime * 0.004).r + texture2D(grit, vWaterPosition * 0.07 - waterTime * 0.005).g - 1.0;
          diffuseColor.rgb *= 1.0 + chopped * 0.32;
          // Whitecaps: ragged streaks of foam along the swell, which break up and re-form.
          vec2 along = vec2(vWaterPosition.x + vWaterPosition.y, vWaterPosition.y - vWaterPosition.x) * 0.7071;
          along.y += waterNoise(vWaterPosition * 0.12) * 5.0 + waterTime * 1.2;
          float crest = waterNoise(along * vec2(0.13, 0.85)) * 0.7 + waterNoise(along * vec2(0.5, 1.9) + 17.0) * 0.3;
          float broken = waterNoise(vWaterPosition * 0.18 - waterTime * 0.2) * 0.12 + waterNoise(vWaterPosition * 2.6) * 0.1;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.7, 0.82, 0.83), chop * smoothstep(0.76, 0.95, crest + broken) * 0.7);
          diffuseColor.rgb *= mix(vec3(0.4, 0.52, 0.65), vec3(1.0), daylight);`);
    };
    const water = new THREE.Mesh(new THREE.PlaneGeometry(extent, extent), material);
    water.rotation.x = -Math.PI / 2;
    scene.add(water);
  }

  /** Re-samples the seabed, for when the terrain is replaced wholesale (loading a save from another map). */
  refreshDepth() {
    const resolution = WaterScene.resolution;
    for (let z = 0; z < resolution; z++) {
      for (let x = 0; x < resolution; x++) {
        const height = this.heightAt((x / (resolution - 1) - 0.5) * this.terrainSize, (z / (resolution - 1) - 0.5) * this.terrainSize);
        if (height === null) throw new Error("Unable to sample island terrain for the water.");
        const offset = (z * resolution + x) * 4;
        this.pixels[offset] = Math.round(THREE.MathUtils.clamp(-height / 3, 0, 1) * 255);
        this.pixels[offset + 3] = 255;
      }
    }
    this.depth.needsUpdate = true;
  }

  update(delta: number) {
    this.time.value += delta;
  }

  setChop(chop: number) {
    this.chop.value = chop;
  }

  setDaylight(daylight: number) {
    this.daylight.value = daylight;
  }
}
