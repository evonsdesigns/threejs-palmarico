import * as THREE from "three";

/**
 * Work lights on construction sites: a couple of lamp stands at opposite corners, aimed at
 * the work. After dark each throws a warm pool across part of the lot, so the site reads as
 * lit by two lamps rather than floodlit. The lamps, pools and faint beams share materials,
 * so one call per frame sets every site's brightness; a small fixed pool of real point
 * lights (no shader recompiles) adds light to the scaffolding of the sites nearest the camera.
 */

const metal = new THREE.MeshStandardMaterial({ color: 0x3a3a38, metalness: 0.5, roughness: 0.55 });
const lens = new THREE.MeshStandardMaterial({ color: 0xd8d2bf, emissive: 0xfff0c8, emissiveIntensity: 0, roughness: 0.3 });

function poolTexture() {
  const size = 128;
  const canvas = typeof document !== "undefined" ? document.createElement("canvas") : null;
  if (!canvas) return null;
  canvas.width = canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, "rgba(255,236,190,1)");
  gradient.addColorStop(0.35, "rgba(255,222,160,0.6)");
  gradient.addColorStop(0.75, "rgba(255,205,130,0.15)");
  gradient.addColorStop(1, "rgba(255,200,120,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

const pool = new THREE.MeshBasicMaterial({
  color: 0xffe2a8, map: poolTexture(), transparent: true, opacity: 0, depthWrite: false,
  blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2,
});
const beam = new THREE.MeshBasicMaterial({
  color: 0xfff0c8, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
});

const poleGeometry = new THREE.CylinderGeometry(0.05, 0.06, 1, 6);
const legGeometry = new THREE.CylinderGeometry(0.035, 0.035, 1, 5);
const headGeometry = new THREE.BoxGeometry(0.42, 0.3, 0.2);
const lensGeometry = new THREE.PlaneGeometry(0.34, 0.22);
const poolGeometry = new THREE.CircleGeometry(1, 28);
const beamGeometry = new THREE.ConeGeometry(1, 1, 16, 1, true);

const lampHeight = 2.6;

/**
 * Adds two work lights to a site of `width` × `depth` world units, at opposite corners.
 * Returns the group; lamp heads are listed in `userData.lamps` for the shared point lights.
 */
export function createWorkLights(width: number, depth: number): THREE.Group {
  const group = new THREE.Group();
  group.name = "work-lights";
  const lamps: THREE.Object3D[] = [];
  // Each lamp lights roughly a third of the lot, so the far corners stay dark.
  const reach = THREE.MathUtils.clamp(Math.max(width, depth) * 0.3, 2.6, 6);
  for (const [sx, sz] of [[-1, 1], [1, -1]]) {
    const stand = new THREE.Group();
    stand.position.set(sx * (width / 2 - 0.55), 0, sz * (depth / 2 - 0.55));
    // Face the middle of the site.
    stand.rotation.y = Math.atan2(-stand.position.x, -stand.position.z);
    const pole = new THREE.Mesh(poleGeometry, metal);
    pole.scale.y = lampHeight;
    pole.position.y = lampHeight / 2;
    stand.add(pole);
    for (let i = 0; i < 3; i++) {
      const leg = new THREE.Mesh(legGeometry, metal);
      const angle = (i / 3) * Math.PI * 2;
      leg.scale.y = 0.75;
      leg.position.set(Math.sin(angle) * 0.22, 0.3, Math.cos(angle) * 0.22);
      leg.rotation.set(Math.cos(angle) * 0.6, 0, -Math.sin(angle) * 0.6);
      stand.add(leg);
    }
    // The lamp head tilts down toward the work.
    const head = new THREE.Group();
    head.position.y = lampHeight + 0.1;
    head.rotation.x = 0.6;
    head.add(new THREE.Mesh(headGeometry, metal));
    const face = new THREE.Mesh(lensGeometry, lens);
    face.position.z = 0.101;
    head.add(face);
    stand.add(head);
    lamps.push(head);

    // A warm pool on the ground in front of the lamp, a little oval along its aim.
    const spot = new THREE.Mesh(poolGeometry, pool);
    spot.rotation.x = -Math.PI / 2;
    spot.scale.set(reach * 0.85, reach, 1);
    spot.position.set(0, 0.2, reach * 0.95);
    spot.userData.noShadow = true;
    spot.renderOrder = 2;
    stand.add(spot);

    // A faint cone of light from the lamp to the pool, visible only after dark.
    const target = new THREE.Vector3(0, 0.2, reach * 0.95);
    const origin = new THREE.Vector3(0, lampHeight + 0.05, 0.12);
    const length = origin.distanceTo(target);
    const cone = new THREE.Mesh(beamGeometry, beam);
    cone.scale.set(reach * 0.55, length, reach * 0.55);
    cone.position.copy(origin).lerp(target, 0.5);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), target.clone().sub(origin).normalize());
    cone.userData.noShadow = true;
    cone.renderOrder = 3;
    stand.add(cone);

    group.add(stand);
  }
  group.userData.lamps = lamps;
  return group;
}

/** Lights every site's lamps for the time of day and moves the real lights to the nearest ones. */
export class WorkLights {
  private readonly lights: THREE.PointLight[];

  constructor(scene: THREE.Scene, count = 4) {
    this.lights = Array.from({ length: count }, () => {
      const light = new THREE.PointLight(0xffe2b0, 0, 11, 2);
      scene.add(light);
      return light;
    });
  }

  update(daylight: number, target: THREE.Vector3, sites: Iterable<THREE.Object3D>) {
    // Lamps switch on as dusk falls, not at the first hint of shade.
    const night = THREE.MathUtils.smoothstep(1 - daylight, 0.25, 0.65);
    lens.emissiveIntensity = night * 2.4;
    pool.opacity = night * 0.55;
    beam.opacity = night * 0.07;
    const lamps: { position: THREE.Vector3; distance: number }[] = [];
    if (night > 0) {
      for (const site of sites) {
        const group = site.getObjectByName("work-lights");
        if (!group?.visible || !site.visible) continue;
        for (const lamp of group.userData.lamps as THREE.Object3D[]) {
          const position = lamp.getWorldPosition(new THREE.Vector3());
          // Light from just in front of the lamp, angled down onto the work.
          position.add(new THREE.Vector3(0, -0.6, 0.9).applyQuaternion(lamp.getWorldQuaternion(new THREE.Quaternion())));
          lamps.push({ position, distance: position.distanceToSquared(target) });
        }
      }
      lamps.sort((a, b) => a.distance - b.distance);
    }
    this.lights.forEach((light, index) => {
      const lamp = lamps[index];
      light.intensity = lamp ? night * 18 : 0;
      if (lamp) light.position.copy(lamp.position);
    });
  }
}
