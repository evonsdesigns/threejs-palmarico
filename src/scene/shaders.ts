import * as THREE from "three";

interface Program { usedTimes: number; getUniforms(): unknown; getAttributes(): unknown }

const shadowSides = { [THREE.FrontSide]: THREE.BackSide, [THREE.BackSide]: THREE.FrontSide, [THREE.DoubleSide]: THREE.DoubleSide };

/**
 * Gets shaders ready in spare moments before anything needs them, and keeps every one that was
 * ever made: making one holds the game up, and they would otherwise be thrown away whenever
 * the last thing drawn with them (the only building site, say) is gone.
 */
export class Shaders {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly camera: THREE.Camera;
  private readonly scene: THREE.Scene;
  private readonly kept = new WeakSet<object>();
  private count = 0;

  constructor(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene) {
    this.renderer = renderer;
    this.camera = camera;
    this.scene = scene;
  }

  /** Holds on to the shaders made since the last call, and returns them. */
  keep(): Program[] {
    const programs = this.renderer.info.programs as unknown as Program[];
    if (programs.length === this.count) return [];
    this.count = programs.length;
    const fresh = programs.filter((program) => !this.kept.has(program));
    for (const program of fresh) { this.kept.add(program); program.usedTimes++; }
    return fresh;
  }

  /** Prepares for things like these, one after another. */
  prepare(kinds: (() => THREE.Object3D[])[], discard: (samples: THREE.Group) => void) {
    const idle = window.requestIdleCallback ?? ((next: () => void) => window.setTimeout(next, 60));
    const waiting = [...kinds];
    const next = async () => {
      const kind = waiting.shift();
      if (!kind) return;
      const samples = new THREE.Group();
      samples.add(...kind());
      try {
        for (const shadows of [false, true]) await this.compile(samples, shadows);
        discard(samples);
      } catch (error) {
        console.warn("Unable to prepare shaders:", error);
      }
      idle(next);
    };
    idle(next);
  }

  private async compile(samples: THREE.Group, shadows: boolean) {
    const idle = () => new Promise<void>((resolve) => { if (window.requestIdleCallback) window.requestIdleCallback(() => resolve()); else setTimeout(resolve, 60); });
    const plain = new THREE.Group();
    const cut = new THREE.Group();
    samples.traverse((part) => {
      if (!(part instanceof THREE.Mesh) || shadows && !part.castShadow) return;
      for (const own of Array.isArray(part.material) ? part.material : [part.material]) {
        const material = shadows ? shadowMaterial(own) : own;
        const group = own.clippingPlanes?.length ? cut : plain;
        if (part instanceof THREE.InstancedMesh) { const many = new THREE.InstancedMesh(part.geometry, material, 1); many.instanceColor = part.instanceColor; group.add(many); }
        else {
          // Buildings alike are drawn together, which takes a shader of its own.
          group.add(new THREE.Mesh(part.geometry, material), new THREE.InstancedMesh(part.geometry, material, 1));
        }
      }
    });
    for (const child of [...plain.children, ...cut.children]) child.receiveShadow = !shadows;
    for (const group of [plain, cut]) {
      if (!group.children.length) continue;
      await idle();
      this.setCutting(group === cut);
      // Shadows are drawn on a surface of their own, for which shaders are written differently.
      if (shadows) this.renderer.setRenderTarget(surface);
      const ready = this.renderer.compileAsync(group, this.camera, this.scene);
      this.renderer.setRenderTarget(null);
      const fresh = this.keep();
      await ready;
      // Even a finished shader holds things up when it is first looked into, so that is done here too.
      for (const program of fresh) {
        await idle();
        program.getUniforms();
        program.getAttributes();
      }
      group.children.forEach((part) => { if (part instanceof THREE.InstancedMesh) part.dispose(); });
    }
  }

  /** The renderer writes shaders for as many cutting planes as the last thing it drew had. */
  private setCutting(cutting: boolean) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(), new THREE.MeshBasicMaterial({ clippingPlanes: cutting ? [new THREE.Plane(new THREE.Vector3(0, 1, 0), 1)] : [] }));
    mesh.frustumCulled = false;
    const scene = new THREE.Scene();
    scene.add(mesh);
    this.renderer.setRenderTarget(surface);
    this.renderer.render(scene, this.camera);
    this.renderer.setRenderTarget(null);
    mesh.geometry.dispose();
    this.keep();
    mesh.material.dispose();
  }
}

const surface = new THREE.WebGLRenderTarget(1, 1);

/** What the renderer draws a thing's shadow with. */
function shadowMaterial(material: THREE.Material) {
  const shadow = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: material.shadowSide ?? shadowSides[material.side] });
  const { map, alphaMap } = material as THREE.MeshStandardMaterial;
  if (material.alphaTest > 0) { shadow.map = map; shadow.alphaMap = alphaMap; shadow.alphaTest = material.alphaTest; }
  shadow.clippingPlanes = material.clippingPlanes;
  shadow.clipShadows = material.clipShadows;
  return shadow;
}
