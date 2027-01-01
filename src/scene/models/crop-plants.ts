import * as THREE from "three";
import type { FarmCrop } from "../../logic/game";
import { at, Foliage, scatter } from "./foliage";

/**
 * The crops themselves, each plant standing on y = 0 at its full height. A few differently
 * grown plants of each kind are shaped once and then repeated over every field.
 */
export const plantKinds = 4;

type Random = () => number;
const around = (angle: number, out: number, y: number) => at(Math.cos(angle) * out, y, Math.sin(angle) * out);

/** A fruit, pod or cob: a closed, swelling tube. */
function fruit(foliage: Foliage, color: number, from: THREE.Vector3, to: THREE.Vector3, girth: number, sides = 6, widest = 0.6) {
  const middle = from.clone().lerp(to, widest);
  foliage.stem(color, [from, middle], girth * 0.35, girth, sides);
  foliage.stem(color, [middle, to], girth, girth * 0.12, sides);
}

/** A hand of bananas: fingers side by side round a stalk, curving up towards their tips. */
export function bananaHand(foliage: Foliage, shades: readonly number[], center: THREE.Vector3, reach: number, count: number, from: number, sweep: number, girth = 0.035) {
  for (let i = 0; i < count; i++) {
    const angle = from + sweep * (i / Math.max(1, count - 1) - 0.5);
    const points = [around(angle, 0.04, 0), around(angle, reach * 0.7, -reach * 0.12), around(angle, reach, reach * 0.55)].map((point) => point.add(center));
    foliage.stem(shades[i % shades.length], points.slice(0, 2), girth * 0.6, girth, 4);
    foliage.stem(shades[i % shades.length], points.slice(1), girth, girth * 0.3, 4);
  }
}

export function pineappleFruit(foliage: Foliage, ripe: boolean, base: THREE.Vector3, height: number, girth: number, leaves = 7) {
  const skin = ripe ? [0xc98a2c, 0xdba23c] : [0x8a9440, 0xa09c44];
  // Bands of scales, in and out, give it its knobbly outline.
  for (let band = 0; band < 4; band++) {
    const low = base.clone().add(at(0, height * band / 4, 0));
    const shape = [0.8, 1, 0.98, 0.78, 0.5];
    foliage.stem(skin[band % 2], [low, base.clone().add(at(0, height * (band + 1) / 4, 0))], girth * shape[band], girth * shape[band + 1], 7);
  }
  for (let i = 0; i < leaves; i++) {
    const angle = i * 2.4;
    const spread = 0.25 + 0.5 * (1 - i / leaves);
    foliage.leaf(i % 2 ? 0x5d8a45 : 0x77a257, base.clone().add(at(0, height * 0.95, 0)), around(angle, spread, 1), { length: height * 0.62, width: girth * 0.55, bend: 0.1 + spread * 0.2, cup: 0.2, widest: 0.3, segments: 2 });
  }
}

const banana = (foliage: Foliage, random: Random, bearing: boolean) => {
  const height = 2.1 + random() * 0.5;
  const lean = around(random() * 6.3, 0.14, 0);
  const top = lean.clone().add(at(0, height, 0));
  const middle = lean.clone().multiplyScalar(0.3).add(at(0, height * 0.5, 0));
  foliage.stem(0x7c8f4c, [at(0, 0, 0), middle], 0.19, 0.15, 7);
  foliage.stem(0x93a75a, [middle, top], 0.15, 0.085, 7);
  // Old sheaths peeling from the foot of the stem.
  for (let i = 0; i < 3; i++) {
    const angle = random() * 6.3;
    foliage.leaf(0x8a6f45, around(angle, 0.14, height * (0.25 + i * 0.16)), around(angle, 0.25, -1), { length: 0.55, width: 0.16, bend: 0, cup: -0.5, segments: 2 });
  }
  const turn = random() * 6.3;
  for (let i = 0; i < 8; i++) {
    const angle = turn + i * 2.4;
    const young = i / 7;
    const rise = 0.55 + young * 1.5;
    const length = 1.55 + random() * 0.35 - young * 0.25;
    const start = top.clone().add(at(0, young * 0.12 - 0.06, 0));
    const direction = around(angle, 1, rise).normalize();
    const stalk = start.clone().addScaledVector(direction, 0.24);
    foliage.stem(0xa9b76a, [start, stalk], 0.045, 0.028, 4);
    foliage.leaf([0x4f8a35, 0x5b9a3c, 0x6caa47, 0x80b955][Math.min(3, Math.floor(young * 4))], stalk, direction,
      { length, width: 0.5 - young * 0.08, bend: 0.72 - young * 0.25, cup: -0.35, widest: 0.48, segments: 6 }, [0x5a973c, 0x67a645, 0x79b552, 0x8dc462][Math.min(3, Math.floor(young * 4))]);
  }
  const dead = random() * 6.3;
  foliage.leaf(0x9a8048, top.clone().add(at(0, -0.15, 0)), around(dead, 0.5, -0.5), { length: 1.05, width: 0.24, bend: 0.5, cup: -0.6, segments: 4 }, 0x86693a);
  // A sucker coming up beside its parent.
  const sucker = around(random() * 6.3, 0.34, 0);
  foliage.stem(0x8aa055, [sucker, sucker.clone().add(at(0, 0.45, 0))], 0.06, 0.03, 5);
  for (let i = 0; i < 3; i++) foliage.leaf(0x7ab04e, sucker.clone().add(at(0, 0.42, 0)), around(i * 2.1, 0.5, 1), { length: 0.55, width: 0.17, bend: 0.4, cup: 0.3, segments: 3 }, 0x8cc05e);
  if (!bearing) return;
  const out = around(random() * 6.3, 1, 0);
  const bend = top.clone().addScaledVector(out, 0.28).add(at(0, 0.02, 0));
  const end = top.clone().addScaledVector(out, 0.42).add(at(0, -1.12, 0));
  const drop = top.clone().addScaledVector(out, 0.4).add(at(0, -0.22, 0));
  foliage.stem(0x8f9a55, [top, bend, drop, end], 0.045, 0.02, 4);
  const shades = random() > 0.4 ? [0x93ad3f, 0xa4bb4a, 0x87a238] : [0xdcc23e, 0xe8d055, 0xc9b53a];
  for (let hand = 0; hand < 4; hand++) bananaHand(foliage, shades, drop.clone().lerp(end, 0.05 + hand * 0.17), 0.2 - hand * 0.022, 7, hand * 0.45, Math.PI * 1.72);
  foliage.stem(0x7a2a46, [end, end.clone().add(at(0, -0.09, 0))], 0.02, 0.07, 6);
  foliage.stem(0x8d3553, [end.clone().add(at(0, -0.09, 0)), end.clone().add(at(0, -0.26, 0))], 0.07, 0.008, 6);
};

const papaya = (foliage: Foliage, random: Random, bearing: boolean) => {
  const height = 2.3 + random() * 0.6;
  const lean = around(random() * 6.3, 0.12, 0);
  const top = lean.clone().add(at(0, height, 0));
  foliage.stem(0x9b8b68, [at(0, 0, 0), lean.clone().multiplyScalar(0.25).add(at(0, height * 0.5, 0))], 0.13, 0.1, 7);
  foliage.stem(0xa99b72, [lean.clone().multiplyScalar(0.25).add(at(0, height * 0.5, 0)), top], 0.1, 0.06, 7);
  // Scars where old leaves fell.
  for (let i = 0; i < 5; i++) {
    const y = height * (0.2 + i * 0.13);
    const on = lean.clone().multiplyScalar(y / height * 0.7).add(at(0, y, 0));
    foliage.stem(0x7d6f4e, [on, on.clone().add(at(0, 0.035, 0))], 0.125 - i * 0.01, 0.12 - i * 0.01, 7);
  }
  const turn = random() * 6.3;
  for (let i = 0; i < 11; i++) {
    const angle = turn + i * 2.4;
    const young = i / 10;
    const start = top.clone().add(at(0, young * 0.14 - 0.16, 0));
    const reach = 0.78 - young * 0.34 + random() * 0.1;
    const hand = start.clone().add(around(angle, reach, 0.05 + young * 0.62));
    foliage.stem(0xb0bd78, [start, hand], 0.022, 0.014, 3);
    // Seven deep lobes spread like fingers, each drooping a little.
    const shade = [0x3f7d38, 0x4f8f3f, 0x69a64c][Math.min(2, Math.floor(young * 3))];
    for (let lobe = -3; lobe <= 3; lobe++) {
      const way = angle + lobe * 0.62;
      foliage.leaf(shade, hand, around(way, 1, 0.12), { length: (0.52 - Math.abs(lobe) * 0.055) * (1 - young * 0.25), width: 0.2, bend: 0.38, cup: 0.12, widest: 0.56, segments: 3 }, lobe % 2 ? shade : 0x5b9a47);
    }
  }
  if (!bearing) {
    for (let i = 0; i < 4; i++) foliage.flower(0xf0ead0, 0xe2cf7a, top.clone().add(around(i * 1.6, 0.1, -0.24)), around(i * 1.6, 1, 0.3), 0.06, 5);
    return;
  }
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4;
    const row = Math.floor(i / 3);
    const hang = top.clone().add(around(angle, 0.07, -0.22 - row * 0.19));
    const ripe = row === 2 ? [0xe59a35, 0xe8b043, 0xd98a33][i % 3] : row === 1 ? [0xb9ae45, 0x94a845, 0xcfa942][i % 3] : 0x6f9a40;
    fruit(foliage, ripe, hang, hang.clone().add(around(angle, 0.13, -0.29)), 0.088 + row * 0.008, 7, 0.62);
  }
};

const pineapple = (foliage: Foliage, random: Random, bearing: boolean) => {
  for (let i = 0; i < 14; i++) {
    const angle = i * 2.4 + random() * 0.3;
    const inner = i / 13;
    foliage.leaf([0x56794a, 0x678c54, 0x7c9d60][i % 3], around(angle, 0.05, 0.03 + inner * 0.07), around(angle, 1, 0.45 + inner * 1.5),
      { length: 0.58 - inner * 0.14 + random() * 0.1, width: 0.085, bend: 0.3 - inner * 0.16, cup: 0.45, widest: 0.25, segments: 3 }, i % 4 ? 0x6f9458 : 0x93865a);
  }
  if (!bearing || random() < 0.15) return;
  foliage.stem(0x7f9455, [at(0, 0, 0), at(0, 0.34, 0)], 0.04, 0.035, 5);
  pineappleFruit(foliage, random() > 0.35, at(0, 0.34, 0), 0.34, 0.135);
};

const corn = (foliage: Foliage, random: Random, bearing: boolean) => {
  const height = 1.9 + random() * 0.45;
  foliage.stem(0x86a04a, [at(0, 0, 0), at(0, height, 0)], 0.045, 0.022, 5);
  const plane = random() * 6.3;
  for (let i = 0; i < 9; i++) {
    const angle = plane + i * Math.PI + (random() - 0.5) * 0.7;
    const y = 0.25 + i * (height - 0.5) / 9;
    const dry = i < 2;
    foliage.leaf(dry ? 0xb5a25c : i % 2 ? 0x5f953a : 0x6fa644, at(0, y, 0), around(angle, 0.75, 1), { length: 0.82 - Math.abs(i - 4) * 0.05, width: 0.14, bend: 0.85, cup: 0.35, widest: 0.35, segments: 5 }, dry ? 0xa08c4c : 0x83b653);
  }
  if (bearing) for (const side of random() > 0.5 ? [0, 1] : [0]) {
    const angle = plane + 1.2 + side * Math.PI;
    const from = around(angle, 0.03, height * (0.5 - side * 0.1));
    const to = from.clone().add(around(angle, 0.15, 0.34));
    fruit(foliage, 0xe6c04a, from, to, 0.055, 6, 0.55);
    for (const turn of [-0.9, 0.9, 2.6]) foliage.leaf(0x9dbd62, from, around(angle + turn * 0.5, 0.35, 0.9), { length: 0.3, width: 0.13, bend: 0.05, cup: 0.5, segments: 2 });
    foliage.leaf(0x8a5230, to, around(angle, 0.8, 0.5), { length: 0.13, width: 0.06, bend: 0.8, segments: 2 });
  }
  for (let i = 0; i < 6; i++) foliage.leaf(0xd6bd72, at(0, height - 0.03, 0), i ? around(i * 1.26, 0.5, 1) : at(0, 1, 0), { length: 0.34, width: 0.03, bend: 0.25, segments: 2 });
};

const coffee = (foliage: Foliage, random: Random, bearing: boolean) => {
  foliage.stem(0x6d573d, [at(0, 0, 0), at(0, 0.5, 0)], 0.05, 0.04, 5);
  const size = 0.92 + random() * 0.16;
  for (const [y, radius, height, count] of [[0.72, 0.5, 0.42, 26], [1.2, 0.35, 0.42, 16]] as const) foliage.mass(random, {
    center: at(0, y * size, 0), radius: radius * size, height: height * size, count, low: -0.5,
    leaf: { length: 0.27, width: 0.14, bend: 0.3, cup: 0.3, segments: 2 }, shades: [0x376c34, 0x447d3a, 0x549043, 0x6fa955], heart: 0x2c5226,
  });
  for (let i = 0; i < (bearing ? 15 : 0); i++) {
    const angle = i * 2.4;
    const y = 0.5 + (i % 11) * 0.085;
    const out = (y < 0.95 ? 0.5 : 0.36) * size;
    const spot = around(angle, out, y * size);
    foliage.stem([0xc22f26, 0xa82a22, 0xd9512f, 0xc22f26, 0xb9a03c][i % 5], [spot.clone().add(at(0, -0.045, 0)), spot, spot.clone().add(at(0, 0.045, 0))], 0.05, 0.03, 3);
  }
};

const sugar = (foliage: Foliage, random: Random) => {
  for (let cane = 0; cane < 3; cane++) {
    const angle = cane * 2.1 + random();
    const height = 1.75 + random() * 0.65;
    const foot = around(angle, 0.09, 0);
    const tip = foot.clone().add(around(angle, 0.1 + random() * 0.14, height));
    const shade = [0xa9ab58, 0x9a8a5c, 0xb3b060, 0x8f7560][Math.floor(random() * 4)];
    foliage.stem(shade, [foot, foot.clone().lerp(tip, 0.5)], 0.042, 0.038, 4);
    foliage.stem(0xa3b35c, [foot.clone().lerp(tip, 0.5), tip], 0.038, 0.026, 4);
    for (const t of [0.3, 0.6]) {
      const joint = foot.clone().lerp(tip, t);
      foliage.stem(0x776f42, [joint, joint.clone().add(at(0, 0.03, 0))], 0.046, 0.046, 4);
    }
    for (let i = 0; i < 4; i++) {
      const way = angle + i * 2.4 + random();
      foliage.leaf(i % 2 ? 0x74a344 : 0x86b452, tip.clone().add(at(0, -0.12 + i * 0.05, 0)), around(way, 0.5 - i * 0.07, 1), { length: 0.95 + random() * 0.2, width: 0.075, bend: 0.75 - i * 0.07, cup: 0.35, widest: 0.3, segments: 3 }, i === 0 ? 0xb9a863 : 0x94c05e);
    }
  }
};

const tobacco = (foliage: Foliage, random: Random, bearing: boolean) => {
  const height = 1.15 + random() * 0.3;
  foliage.stem(0x8dab58, [at(0, 0, 0), at(0, height, 0)], 0.045, 0.025, 5);
  const turn = random() * 6.3;
  for (let i = 0; i < 12; i++) {
    const up = i / 11;
    const angle = turn + i * 2.4;
    const length = 0.66 - up * 0.36;
    const shade = i < 2 ? 0xb9b25c : [0x6a9a40, 0x78a84a, 0x8cba5a][Math.min(2, Math.floor(up * 3))];
    foliage.leaf(shade, at(0, 0.12 + up * (height - 0.2), 0), around(angle, 1, 0.45 + up * 0.5), { length, width: length * 0.5, bend: 0.5, cup: 0.22, widest: 0.45, segments: 4 }, i < 2 ? 0xa39a4c : 0x83b254);
  }
  if (bearing) for (let i = 0; i < 7; i++) {
    const way = i ? around(i * 1.05, 0.6, 1) : at(0, 1, 0);
    const head = at(0, height - 0.02, 0).addScaledVector(way.clone().normalize(), 0.16);
    foliage.stem(0xd9dba6, [at(0, height - 0.02, 0), head], 0.01, 0.018, 3);
    foliage.flower(i % 2 ? 0xe89ab2 : 0xf2bccb, 0xf7e9ee, head, way, 0.06, 5);
  }
};

const growers: Record<FarmCrop, (foliage: Foliage, random: Random, bearing: boolean) => void> = { bananas: banana, papaya, pineapple, corn, coffee, sugar, tobacco };
const shaped = new Map<string, THREE.BufferGeometry>();

/** One of the few shapes a crop comes in; `bearing` once it is fully grown and in fruit. */
export function cropPlant(crop: FarmCrop, kind: number, bearing: boolean): THREE.BufferGeometry {
  const key = `${crop}:${kind}:${bearing}`;
  let geometry = shaped.get(key);
  if (!geometry) {
    const foliage = new Foliage();
    growers[crop](foliage, scatter(kind + 11), bearing);
    shaped.set(key, geometry = foliage.shape());
  }
  return geometry;
}
