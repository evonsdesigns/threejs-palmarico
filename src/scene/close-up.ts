import * as THREE from "three";

export interface CloseUpSubject { kind: "citizen" | "tourist" | "building"; id: number }
/** What the close-up looks at: the middle of it, how far it reaches, and how many radii in front of it stay in the picture. */
export interface CloseUpView { center: THREE.Vector3; radius: number; clearance: number }

/**
 * The round window's picture. It is drawn into a corner of the main view just before the
 * main view itself, which then paints over it, and copied out in between, so it needs no
 * second renderer.
 */
export class CloseUp {
  private canvas: HTMLCanvasElement | null = null;
  private pen: CanvasRenderingContext2D | null = null;
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 0.5, 900);
  private waited = Infinity;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly scene: THREE.Scene) {}

  attach(canvas: HTMLCanvasElement | null) {
    this.canvas = canvas;
    this.pen = canvas?.getContext("2d", { alpha: false }) ?? null;
    this.waited = Infinity;
  }

  /** About twenty pictures a second is plenty for so small a window. */
  due(delta: number) {
    this.waited += delta;
    if (!this.pen || this.waited < 0.05) return false;
    this.waited = 0;
    return true;
  }

  /** `prepare` is told the camera before the picture is taken. */
  draw(view: CloseUpView, from: THREE.Vector3, prepare?: (camera: THREE.Camera) => void) {
    const { canvas, pen, camera, renderer } = this;
    if (!canvas || !pen) return;
    // Seen from the same side as the island, a little lower down.
    const side = new THREE.Vector3(from.x, 0, from.z).normalize();
    const distance = view.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2));
    camera.position.copy(view.center).addScaledVector(side, distance * 0.93).add(new THREE.Vector3(0, distance * 0.36, 0));
    camera.lookAt(view.center);
    // Whatever stands in the way is cut off, so nobody is lost behind a house.
    camera.near = Math.max(0.5, distance - view.radius * view.clearance);
    camera.updateProjectionMatrix();
    prepare?.(camera);
    const ratio = renderer.getPixelRatio();
    const size = canvas.width / ratio;
    const full = renderer.getSize(new THREE.Vector2());
    renderer.setScissorTest(true);
    renderer.setViewport(0, 0, size, size);
    renderer.setScissor(0, 0, size, size);
    // The main view casts this frame's shadows; here the last ones do.
    const { autoUpdate, needsUpdate } = renderer.shadowMap;
    renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false;
    renderer.render(this.scene, camera);
    Object.assign(renderer.shadowMap, { autoUpdate, needsUpdate });
    pen.drawImage(renderer.domElement, 0, renderer.domElement.height - canvas.width, canvas.width, canvas.width, 0, 0, canvas.width, canvas.width);
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, full.x, full.y);
  }
}
