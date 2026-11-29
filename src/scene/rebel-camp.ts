import * as THREE from "three";

/** A jungle hideout: one tent per two rebels (up to six) around a campfire. Hidden with no rebels. */
export class RebelCamp {
  readonly group = new THREE.Group();
  private shown = -1;
  private placed = false;
  private readonly tent = new THREE.ConeGeometry(1.1, 1.4, 4);
  private readonly canvas = new THREE.MeshStandardMaterial({ color: 0x5f6a3e, roughness: 1 });
  private readonly fire = new THREE.MeshBasicMaterial({ color: 0xff8a3d });
  private readonly logs = new THREE.MeshStandardMaterial({ color: 0x4a3524 });
  private readonly locate: () => THREE.Vector3 | null;

  constructor(scene: THREE.Scene, locate: () => THREE.Vector3 | null) {
    this.locate = locate;
    this.group.visible = false;
    scene.add(this.group);
  }

  sync(rebels: number) {
    const tents = rebels > 0 ? Math.min(6, Math.ceil(rebels / 2)) : 0;
    if (tents === this.shown) return;
    this.shown = tents;
    this.group.clear();
    this.group.visible = tents > 0;
    if (!tents) return;
    if (!this.placed) {
      const site = this.locate();
      if (!site) { this.group.visible = false; return; }
      this.group.position.copy(site);
      this.placed = true;
    }
    for (let index = 0; index < tents; index++) {
      const angle = index / tents * Math.PI * 2;
      const tent = new THREE.Mesh(this.tent, this.canvas);
      tent.position.set(Math.cos(angle) * 3, 0.7, Math.sin(angle) * 3);
      tent.rotation.y = angle + Math.PI / 4;
      tent.castShadow = true;
      this.group.add(tent);
    }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.7, 6), this.fire);
    flame.position.y = 0.45;
    const firewood = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.15, 8), this.logs);
    firewood.position.y = 0.08;
    this.group.add(flame, firewood);
  }

  /** Forget the location (for example after loading another island). */
  reset() {
    this.placed = false;
    this.shown = -1;
  }
}
