import { MapControls } from 'three/examples/jsm/controls/MapControls.js';
import { Camera, MathUtils, OrthographicCamera, Renderer, Vector3 } from 'three';
import { typingTarget } from '../hud/shortcuts';

export function createMapControls(camera: Camera, renderer: Renderer) {
    const controls = new MapControls(camera, renderer.domElement);
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.target.set(0, 5, 0);
    controls.maxZoom = 10.0;
    controls.minZoom = 0.2;
    controls.enableRotate = false;

    window.addEventListener('keydown', (event) => {
        if (typingTarget(event.target)) return;
        const panAmount = 5;
        const right = new Vector3();
        const up = new Vector3();
        camera.matrix.extractBasis(right, up, new Vector3());

        let panOffset = new Vector3();

        switch (event.key) {
            case 'ArrowLeft':
                panOffset.copy(right).multiplyScalar(-panAmount);
                break;
            case 'ArrowRight':
                panOffset.copy(right).multiplyScalar(panAmount);
                break;
            case 'ArrowUp':
                panOffset.copy(up).multiplyScalar(panAmount);
                break;
            case 'ArrowDown':
                panOffset.copy(up).multiplyScalar(-panAmount);
                break;
            default:
                return; // Don't update controls if no pan
        }

        camera.position.add(panOffset);
        controls.target.add(panOffset);
        controls.update();
    });

    controls.update();

    return controls;
}

/** Glides to each new zoom rather than jumping there with every notch of the wheel. */
export class SmoothZoom {
    private goal: number | null = null;
    private readonly camera: OrthographicCamera;
    private readonly controls: MapControls;

    constructor(camera: OrthographicCamera, controls: MapControls, element: HTMLElement) {
        this.camera = camera;
        this.controls = controls;
        element.addEventListener('wheel', (event) => {
            if (!controls.enabled) return;
            event.preventDefault();
            event.stopImmediatePropagation();
            // Lines and pages count as the pixels they stand for; pinches come as small turns of the wheel with Ctrl down.
            const turn = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1) * (event.ctrlKey ? 10 : 1);
            this.by(0.95 ** (turn / 100));
        }, { capture: true, passive: false });
    }

    by(factor: number) {
        this.goal = MathUtils.clamp((this.goal ?? this.camera.zoom) * factor, this.controls.minZoom, this.controls.maxZoom);
    }

    /** Stays at the zoom the camera has now. */
    stop() {
        this.goal = null;
    }

    update(delta: number) {
        if (this.goal === null) return;
        const ratio = this.goal / this.camera.zoom;
        const there = Math.abs(ratio - 1) < 0.002;
        this.camera.zoom = there ? this.goal : this.camera.zoom * ratio ** (1 - Math.exp(-delta * 14));
        if (there) this.goal = null;
        this.camera.updateProjectionMatrix();
        this.controls.dispatchEvent({ type: 'change' });
    }
}
