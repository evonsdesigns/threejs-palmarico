import * as THREE from "three";

/** Red ribbons round the trunks of trees marked for the laborers to fell. */
export class TreeMarks {
  private mesh: THREE.InstancedMesh | null = null;
  private readonly ribbon = new THREE.TorusGeometry(0.5, 0.13, 6, 14).rotateX(Math.PI / 2);
  private readonly cloth = new THREE.MeshBasicMaterial({ color: 0xd8342c });

  constructor(private readonly scene: THREE.Scene) {}

  show(spots: readonly { x: number; y: number; z: number }[]) {
    if (!this.mesh || this.mesh.instanceMatrix.count < spots.length) {
      if (this.mesh) { this.scene.remove(this.mesh); this.mesh.dispose(); }
      this.mesh = new THREE.InstancedMesh(this.ribbon, this.cloth, Math.max(32, spots.length * 2));
      this.mesh.frustumCulled = false;
      this.scene.add(this.mesh);
    }
    const matrix = new THREE.Matrix4();
    spots.forEach((spot, index) => this.mesh!.setMatrixAt(index, matrix.makeTranslation(spot.x, spot.y + 1.5, spot.z)));
    this.mesh.count = spots.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
