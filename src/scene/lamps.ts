import * as THREE from "three";

// A lamp out of reach, or unlit by day, is passed over, rather than worked out at every pixel only to add nothing.
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(
  /(getPointLightInfo[\s\S]*?)(RE_Direct\( directLight)/, "$1if ( directLight.visible ) $2");

/**
 * A fixed set of lamps shared by all the ships. Were each ship to bring its own, every surface's
 * shader would have to be built again whenever one came or went, and the game would freeze for it.
 */
export class ShipLamps {
  private readonly lights: THREE.PointLight[];

  constructor(scene: THREE.Scene, count = 4) {
    this.lights = Array.from({ length: count }, () => new THREE.PointLight(0xffffff, 0, 10, 2));
    scene.add(...this.lights);
  }

  /** Hangs the lamps where the ships have places for them, the first ships first. */
  update(ships: readonly THREE.Object3D[], night: number) {
    const places = night > 0 ? ships.flatMap((ship) => ["deck-light", "cabin-light"].map((name) => ship.getObjectByName(name)).filter((place) => place !== undefined)) : [];
    this.lights.forEach((light, index) => {
      const place = places[index];
      light.intensity = 0;
      if (!place) return;
      const { color, strength, reach } = place.userData as { color: number; strength: number; reach: number };
      light.color.setHex(color);
      light.intensity = night * strength;
      light.distance = reach;
      place.getWorldPosition(light.position);
    });
  }
}
