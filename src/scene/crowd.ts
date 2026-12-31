import * as THREE from "three";

/** Layer of figures drawn by a crowd: no camera sees it, but clicks still find it. */
export const crowdLayer = 1;

interface Batch { mesh: THREE.InstancedMesh; count: number }
/** The batch a part was last drawn with, and what it looked like then. */
interface Place { batch: Batch; geometry: THREE.BufferGeometry; material: THREE.Material; castShadow: boolean }

function radiusOf(geometry: THREE.BufferGeometry): number {
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  return geometry.boundingSphere!.radius;
}

/**
 * Draws many jointed figures at once. Each figure is an ordinary group of twenty small meshes that
 * moves, is clicked and changes clothes as usual; every frame the like parts of all of them
 * are drawn together, so four hundred people cost no more draws than two.
 */
export class Crowd {
  private readonly batches = new Map<THREE.BufferGeometry, Map<string, Batch>>();
  private readonly places = new WeakMap<THREE.Object3D, Place>();
  private figures = new Set<THREE.Object3D>();
  private readonly frustum = new THREE.Frustum();
  private readonly body = new THREE.Sphere(new THREE.Vector3(), 6);

  private finest = 0;
  private readonly scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /** Gathers the figures, or with a camera only those it can see. Parts of a smaller radius than `finest` are left out. */
  draw(figures: Iterable<THREE.Object3D>, camera: THREE.Camera | null = null, finest = 0) {
    this.finest = finest;
    if (camera) {
      camera.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    }
    for (const sorts of this.batches.values()) for (const batch of sorts.values()) batch.count = 0;
    const drawn = new Set<THREE.Object3D>();
    for (const figure of figures) {
      drawn.add(figure);
      // The scene need not go over all their joints again.
      figure.matrixWorldAutoUpdate = false;
      if (!figure.visible) continue;
      this.body.center.copy(figure.position);
      if (camera && !this.frustum.intersectsSphere(this.body)) continue;
      this.add(figure, null);
    }
    // Someone who has left the crowd (aboard a ship, say) is drawn on their own again.
    for (const figure of this.figures) if (!drawn.has(figure)) {
      figure.matrixWorldAutoUpdate = true;
      figure.traverse((part) => part.layers.set(0));
    }
    this.figures = drawn;
    for (const sorts of this.batches.values()) for (const { mesh, count } of sorts.values()) {
      mesh.count = count;
      mesh.visible = count > 0;
      if (count) mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Does something with the figures themselves out of the way, so only their gathered parts are gone over. */
  aside(work: () => void) {
    const shown = [...this.figures].filter((figure) => figure.visible);
    for (const figure of shown) figure.visible = false;
    try { work(); } finally { for (const figure of shown) figure.visible = true; }
  }

  private add(object: THREE.Object3D, parent: THREE.Matrix4 | null) {
    // Nobody could make out an eye from across the island.
    if (this.finest && !object.children.length && object instanceof THREE.Mesh && radiusOf(object.geometry) * Math.max(object.scale.x, object.scale.y, object.scale.z) < this.finest) return;
    if (object.matrixAutoUpdate) object.updateMatrix();
    if (parent) object.matrixWorld.multiplyMatrices(parent, object.matrix);
    else object.matrixWorld.copy(object.matrix);
    if (object instanceof THREE.Mesh && !Array.isArray(object.material)) {
      let place = this.places.get(object);
      if (!place || place.geometry !== object.geometry || place.material !== object.material || place.castShadow !== object.castShadow) {
        place = { batch: this.batchFor(object), geometry: object.geometry, material: object.material, castShadow: object.castShadow };
        this.places.set(object, place);
      }
      object.layers.set(crowdLayer);
      const { batch } = place;
      if (batch.count === batch.mesh.instanceMatrix.count) this.enlarge(batch);
      batch.mesh.setMatrixAt(batch.count++, object.matrixWorld);
    }
    for (const child of object.children) if (child.visible) this.add(child, object.matrixWorld);
  }

  private batchFor(part: THREE.Mesh<THREE.BufferGeometry, THREE.Material>): Batch {
    let sorts = this.batches.get(part.geometry);
    if (!sorts) this.batches.set(part.geometry, sorts = new Map());
    const key = part.castShadow ? `${part.material.uuid}+` : part.material.uuid;
    let batch = sorts.get(key);
    if (!batch) sorts.set(key, batch = { mesh: this.instances(part, 32), count: 0 });
    return batch;
  }

  private enlarge(batch: Batch) {
    const old = batch.mesh;
    batch.mesh = this.instances(old, old.instanceMatrix.count * 2);
    batch.mesh.instanceMatrix.array.set(old.instanceMatrix.array);
    this.scene.remove(old);
    old.dispose();
  }

  private instances(part: THREE.Mesh, capacity: number) {
    const mesh = new THREE.InstancedMesh(part.geometry, part.material, capacity);
    mesh.castShadow = part.castShadow;
    mesh.receiveShadow = part.receiveShadow;
    mesh.renderOrder = part.renderOrder;
    // It spans the island, wherever its first people happened to stand.
    mesh.frustumCulled = false;
    mesh.raycast = () => {};
    this.scene.add(mesh);
    return mesh;
  }
}
