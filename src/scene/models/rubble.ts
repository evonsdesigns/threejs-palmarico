import type { Kit } from "./kit";
import { rng, shapes } from "./small-homes-parts";

const PLANKS = [0x6a5a48, 0x5f4c3a, 0x7d6d55, 0x74634e, 0x8a6f50, 0x5a4a3b];
const TIN = [0x6f716a, 0x63696a, 0x7a5040];

/**
 * An abandoned shack that has fallen in: a weedy dirt lot with the leaning back wall,
 * a heap of grey, weathered planks, rusted roof sheets sliding off and the old cinder-block piers.
 */
export function buildRubble(kit: Kit) {
  const { box } = kit;
  const sh = shapes(kit);
  const random = rng(29);
  const plank = () => PLANKS[Math.floor(random() * PLANKS.length)];

  // Overgrown yard with the old floor outline still showing.
  box(0x6c5d42, 0, 0.02, 0, 3.92, 0.04, 3.92);
  box(0x5d5039, -0.15, 0.045, -0.4, 2.7, 0.02, 2.2);
  for (let i = 0; i < 34; i++) {
    const x = (random() - 0.5) * 3.7;
    const z = (random() - 0.5) * 3.7;
    const a = random() * Math.PI * 2;
    sh.box(i % 3 ? 0x6f8a3c : 0x587535, x, 0.14, z, 0.08, 0.26 + random() * 0.2, 0.08, (random() - 0.5) * 0.6, a);
  }

  // Cinder-block piers, some knocked over.
  for (const [x, z, tip] of [[-1.33, -1.33, 0], [-0.15, -1.33, 0.9], [1.03, -1.33, 0], [-1.33, 0.53, 0], [1.03, 0.53, 1.4], [-0.15, -0.4, 0]]) {
    sh.box(0x8a8882, x, tip ? 0.12 : 0.15, z, 0.34, 0.3, 0.3, tip, tip * 0.7);
  }

  // The back wall is all that still stands, leaning hard.
  for (let i = 0; i < 9; i++) {
    const x = -1.32 + i * 0.26;
    const h = 1.2 + random() * 0.9 - (i > 5 ? 0.6 : 0);
    sh.box(plank(), x, 0.35 + h / 2 * Math.cos(0.45), -1.48 + h / 2 * Math.sin(0.45), 0.24, h, 0.04, 0.45, 0, (random() - 0.5) * 0.08);
  }
  sh.box(0x4f4033, -0.2, 0.9, -1.25, 2.4, 0.1, 0.06, 0.45);

  // A heap of fallen wall planks and joists.
  for (let i = 0; i < 26; i++) {
    const x = -1.1 + random() * 2.0;
    const z = -0.9 + random() * 1.6;
    const y = 0.08 + random() * 0.35;
    sh.box(plank(), x, y, z, 0.24, 0.04, 1.2 + random() * 1.0, (random() - 0.5) * 0.5, random() * Math.PI, (random() - 0.5) * 0.4);
  }
  for (let i = 0; i < 4; i++) {
    sh.box(0x4f4033, -0.6 + i * 0.45, 0.22 + random() * 0.15, -0.3 + random() * 0.6, 0.1, 0.1, 2.4, (random() - 0.5) * 0.4, 0.3 + random() * 0.4, (random() - 0.5) * 0.3);
  }

  // Rusted roof sheets slid off the pile, one propped on it.
  for (const [x, z, pitch, yaw, color] of [[0.4, 0.2, 0.35, 0.3, TIN[0]], [-0.7, 0.9, 0.08, -0.4, TIN[2]], [1.05, -0.4, 0.5, 1.4, TIN[1]]] as const) {
    sh.box(color, x, 0.3 + pitch * 0.6, z, 1.2, 0.05, 2.0, pitch, yaw);
    for (let dx = -0.48; dx <= 0.49; dx += 0.16) {
      const along = dx * Math.cos(yaw);
      sh.box(0x5a5c56, x + along, 0.34 + pitch * 0.6, z - dx * Math.sin(yaw), 0.04, 0.04, 2.0, pitch, yaw);
    }
  }

  // The stove pipe lying in the weeds and a split, empty barrel.
  sh.cyl(0x3a3a38, -1.4, 0.1, 1.3, 0.1, 0.1, 1.0, 8, Math.PI / 2, 0.6);
  sh.cyl(0x3d5a6e, 1.5, 0.22, 1.35, 0.25, 0.25, 0.7, 10, Math.PI / 2, -0.3);
  for (let i = 0; i < 5; i++) sh.ball(0x77756e, -1.5 + random() * 3, 0.07, 1.0 + random() * 0.8, 0.12, 0.08, 0.12, random() * 3);

  sh.flush();
}
