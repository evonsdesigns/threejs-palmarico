import * as THREE from "three";
import type { Craving } from "../logic/thoughts";

/** Small drawings on a 64-unit square, one per craving. */
const drawings: Record<Craving, (pen: CanvasRenderingContext2D) => void> = {
  food: (pen) => {
    pen.fillStyle = "#a5602b";
    pen.beginPath(); pen.ellipse(27, 27, 15, 12, -0.7, 0, Math.PI * 2); pen.fill();
    pen.strokeStyle = "#efe2c4"; pen.lineWidth = 6; pen.lineCap = "round";
    pen.beginPath(); pen.moveTo(37, 37); pen.lineTo(49, 49); pen.stroke();
    pen.fillStyle = "#efe2c4";
    for (const [x, y] of [[52, 46], [47, 52]]) { pen.beginPath(); pen.arc(x, y, 4.5, 0, Math.PI * 2); pen.fill(); }
  },
  health: (pen) => {
    pen.fillStyle = "#c8322b";
    pen.fillRect(26, 14, 12, 36); pen.fillRect(14, 26, 36, 12);
  },
  religion: (pen) => {
    pen.fillStyle = "#6b4d8a";
    pen.fillRect(28, 11, 8, 42); pen.fillRect(18, 21, 28, 8);
  },
  entertainment: (pen) => {
    pen.fillStyle = pen.strokeStyle = "#28689c"; pen.lineWidth = 5;
    pen.beginPath(); pen.moveTo(24, 46); pen.lineTo(24, 16); pen.lineTo(46, 12); pen.lineTo(46, 42); pen.stroke();
    for (const [x, y] of [[19, 47], [41, 43]]) { pen.beginPath(); pen.ellipse(x, y, 7, 5.5, -0.3, 0, Math.PI * 2); pen.fill(); }
  },
  rest: (pen) => {
    pen.fillStyle = "#7a4c2a"; pen.fillRect(10, 18, 5, 30); pen.fillRect(50, 28, 5, 20);
    pen.fillStyle = "#4f77a8"; pen.fillRect(15, 32, 35, 10);
    pen.fillStyle = "#efe2c4"; pen.fillRect(16, 25, 12, 8);
  },
  work: (pen) => {
    pen.strokeStyle = "#8a5a32"; pen.lineWidth = 6; pen.lineCap = "round";
    pen.beginPath(); pen.moveTo(18, 50); pen.lineTo(38, 26); pen.stroke();
    pen.save(); pen.translate(40, 22); pen.rotate(0.7); pen.fillStyle = "#5b6067"; pen.fillRect(-13, -7, 26, 13); pen.restore();
  },
  school: (pen) => {
    pen.fillStyle = "#2f7a50";
    pen.beginPath(); pen.moveTo(32, 20); pen.lineTo(12, 14); pen.lineTo(12, 44); pen.lineTo(32, 50); pen.lineTo(52, 44); pen.lineTo(52, 14); pen.closePath(); pen.fill();
    pen.strokeStyle = "#f4eeda"; pen.lineWidth = 3;
    pen.beginPath(); pen.moveTo(32, 20); pen.lineTo(32, 50); pen.stroke();
  },
};

function drawBubble(craving: Craving): THREE.SpriteMaterial {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 128;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#fdfaf0"; pen.strokeStyle = "#5a4a37"; pen.lineWidth = 3;
  for (const [x, y, radius] of [[42, 104, 8], [30, 119, 4.5]]) { pen.beginPath(); pen.arc(x, y, radius, 0, Math.PI * 2); pen.fill(); pen.stroke(); }
  pen.beginPath(); pen.ellipse(64, 49, 58, 45, 0, 0, Math.PI * 2); pen.fill(); pen.stroke();
  pen.translate(32, 17);
  drawings[craving](pen);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.SpriteMaterial({ map, depthWrite: false, toneMapped: false });
}

/** What people crave, in a bubble by the head of whoever is near enough to see. */
export class ThoughtBubbles {
  private readonly materials = new Map<Craving, THREE.SpriteMaterial>();
  private readonly bubbles = new Map<THREE.Object3D, THREE.Sprite>();

  /** Shows a bubble over each of these figures and takes down all others. */
  show(wanted: ReadonlyMap<THREE.Object3D, Craving>) {
    for (const [figure, bubble] of this.bubbles) {
      if (wanted.has(figure)) continue;
      figure.remove(bubble);
      this.bubbles.delete(figure);
    }
    for (const [figure, craving] of wanted) {
      let bubble = this.bubbles.get(figure);
      if (!bubble) {
        bubble = new THREE.Sprite();
        bubble.scale.setScalar(1.15);
        // Clicking through a bubble picks whoever is under it.
        bubble.raycast = () => {};
        this.bubbles.set(figure, bubble);
        figure.add(bubble);
      }
      bubble.position.y = 2.75;
      bubble.material = this.material(craving);
    }
  }

  private material(craving: Craving) {
    let material = this.materials.get(craving);
    if (!material) this.materials.set(craving, material = drawBubble(craving));
    return material;
  }
}

