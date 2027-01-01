import * as THREE from "three";
import { at, Foliage, scatter } from "./foliage";
import type { Kit } from "./kit";

/** Tropical garden plants, one tile (4 units) each. `kind` picks among plantings of different colours and shapes. */
export const plantKinds = 3;

const soil = 0x5b4632;
const greens = [0x2f5a2b, 0x3d6f31, 0x4f8539, 0x69a045];
const deepGreens = [0x234a29, 0x2f5d31, 0x3f7539, 0x568c43];
const heart = 0x24401f;
const hibiscus = [0xd92f45, 0xf08a2c, 0xf2a3bd];
const turn = (angle: number, rise = 0) => at(Math.cos(angle), rise, Math.sin(angle));

/** A low mound of earth with an uneven edge. */
function bed(plant: Foliage, random: () => number, radius: number) {
  const edge = Array.from({ length: 22 }, (_, i) => turn(i * Math.PI * 2 / 22).multiplyScalar(radius * (0.93 + random() * 0.1)));
  const top = at(0, 0.2, 0);
  edge.forEach((point, i) => {
    const next = edge[(i + 1) % edge.length];
    const inner = [point, next].map((spot) => spot.clone().multiplyScalar(0.86).setY(0.15));
    plant.triangle(soil, top, inner[0], inner[1], at(0, 1, 0));
    const light = point.clone().normalize().setY(0.8).normalize();
    plant.triangle(0x4c3a29, point, next, inner[0], light);
    plant.triangle(0x4c3a29, next, inner[1], inner[0], light);
  });
}

/** Bird of paradise: paddle leaves on long stalks and orange-and-blue crests. */
function birdOfParadise(plant: Foliage, random: () => number, x: number, z: number, size: number) {
  for (let i = 0; i < 11; i++) {
    const angle = i * 2.4 + random() * 0.5;
    const lean = 0.25 + random() * 0.4;
    const base = at(x, 0.15, z).add(turn(angle).multiplyScalar(0.08));
    const head = base.clone().add(turn(angle).multiplyScalar(lean * size)).add(at(0, (0.75 + random() * 0.45) * size, 0));
    plant.stem(0x5d8a40, [base, head], 0.025, 0.018, 3);
    plant.leaf(greens[1 + i % 3], head, turn(angle, 1.1), { length: 0.72 * size, width: 0.3 * size, bend: 0.35, cup: 0.45, segments: 4 }, greens[i % 3]);
  }
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5 + random() * 0.6;
    const base = at(x, 0.15, z);
    const head = base.clone().add(turn(angle).multiplyScalar(0.34 * size)).add(at(0, (1.25 + random() * 0.3) * size, 0));
    plant.stem(0x6b8f45, [base, head], 0.022, 0.02, 3);
    plant.leaf(0x8c3b3a, head, turn(angle, 0.12), { length: 0.42 * size, width: 0.1 * size, bend: -0.1, cup: 0.6 });
    for (let crest = 0; crest < 4; crest++) {
      plant.leaf(crest % 2 ? 0xff9d1e : 0xf57c12, head.clone().addScaledVector(turn(angle), crest * 0.06 * size), turn(angle + (crest - 1.5) * 0.35, 1.7 - crest * 0.25),
        { length: 0.34 * size, width: 0.1 * size, bend: 0.05 });
    }
    plant.leaf(0x2f55c7, head, turn(angle, 0.7), { length: 0.36 * size, width: 0.07 * size, bend: 0 });
  }
}

/** Red ginger: leafy canes topped with a cone of bracts. */
function ginger(plant: Foliage, random: () => number, x: number, z: number, colors: readonly number[], height: number) {
  const lean = turn(random() * Math.PI * 2).multiplyScalar(0.14);
  const base = at(x, 0.12, z);
  const head = base.clone().add(lean).add(at(0, height, 0));
  plant.stem(0x5d8a40, [base, head], 0.022, 0.018, 3);
  for (let i = 0; i < 6; i++) {
    plant.leaf(greens[1 + i % 3], base.clone().lerp(head, 0.15 + i * 0.14), turn(i * 2.6 + x * 5, 0.55), { length: 0.42, width: 0.13, bend: 0.5 });
  }
  for (let ring = 0; ring < 4; ring++) for (let i = 0; i < 4; i++) {
    plant.leaf(colors[(ring + i) % colors.length], head.clone().add(at(0, ring * 0.08, 0)), turn(i * Math.PI / 2 + ring * 0.8, 1.1 + ring * 0.5),
      { length: 0.19 - ring * 0.02, width: 0.11, bend: -0.1, segments: 2 });
  }
}

export function buildFlowers(kit: Kit, kind = 0) {
  const random = scatter(17 + kind);
  const plant = new Foliage();
  bed(plant, random, 1.85);
  // Low blossom round the edge, in drifts of one colour.
  const border = [[0xee4f8b, 0xfbd3e0, 0xffffff], [0xffc425, 0xff8b1f, 0xfff0b8], [0xa558cf, 0xf3e6fb, 0xf0609a]][kind % plantKinds];
  for (let i = 0; i < 92; i++) {
    const angle = i * Math.PI * 2 / 92 * 2 + random() * 0.12;
    const radius = (i % 2 ? 1.52 : 1.24) + (random() - 0.5) * 0.24;
    const spot = turn(angle).multiplyScalar(radius).setY(0.15);
    for (let leaf = 0; leaf < 3; leaf++) {
      plant.leaf(greens[(i + leaf) % 4], spot, turn(random() * Math.PI * 2, 0.5), { length: 0.24, width: 0.12, bend: 0.2, segments: 2 });
    }
    const facing = turn(angle, 1.8).add(at((random() - 0.5) * 0.7, 0, (random() - 0.5) * 0.7));
    plant.flower(border[Math.floor(angle / (Math.PI * 4) * 12) % 3], 0xffe08a, spot.clone().setY(0.33 + random() * 0.12), facing, 0.115 + random() * 0.03, 5, random() * 3);
  }
  const tall = kind % plantKinds === 1 ? [0xf0609a, 0xf7a3c4] : [0xc81f33, 0xe5414a];
  for (let i = 0; i < 11; i++) {
    const angle = i * Math.PI * 2 / 11 + random() * 0.25;
    ginger(plant, random, Math.cos(angle) * 0.88, Math.sin(angle) * 0.88, tall, 0.62 + random() * 0.25);
  }
  birdOfParadise(plant, random, 0, 0, 1);
  plant.finish(kit);
}

/** A clipped hedge, thick with small leaves; bougainvillea climbs through two kinds of it. */
export function buildHedgerow(kit: Kit, kind = 0) {
  const random = scatter(29 + kind);
  const plant = new Foliage();
  const height = 1.22;
  const depth = 0.44;
  // Runs the full width of the tile, so neighbours join into one hedge.
  kit.box(heart, 0, height * 0.47, 0, 3.86, height * 0.9, depth * 1.7);
  const blossom = [[0xd3307f, 0xee5aa3], [0xf3ead7, 0xffffff], [0xf0702c, 0xfca04a]][kind % plantKinds];
  const place = (along: number, around: number) => {
    // Up one side, over the rounded top and down the other.
    const girth = height * 2 + depth * 2;
    const reach = around * girth;
    if (reach < height) return { spot: at(along, reach, depth), out: at(0, 0.15 + 0.5 * (reach / height) ** 4, 1) };
    if (reach < height + depth * 2) return { spot: at(along, height, depth - (reach - height)), out: at(0, 1, (depth - (reach - height)) * 0.8) };
    const fall = girth - reach;
    return { spot: at(along, fall, -depth), out: at(0, 0.15 + 0.5 * (fall / height) ** 4, -1) };
  };
  for (let i = 0; i < 820; i++) {
    const { spot, out } = place(-1.98 + ((i * 0.618034) % 1) * 3.96, (i + random()) / 820);
    out.normalize();
    const swing = random() * Math.PI * 2;
    const direction = out.clone().add(at(Math.cos(swing) * 0.9, 0.35 + Math.sin(swing) * 0.6, Math.sin(swing) * 0.4));
    const tone = Math.min(3, Math.floor((spot.y / height * 0.6 + random() * 0.5) * 3.7));
    plant.leaf(greens[tone], spot.addScaledVector(out, (random() - 0.7) * 0.1), direction, { length: 0.17 + random() * 0.07, width: 0.1, bend: 0.15, segments: 2, light: out });
  }
  // Both ends are leafy too, for a hedge that stops here.
  for (let i = 0; i < 130; i++) {
    const side = i % 2 ? 1 : -1;
    const spot = at(side * 1.93, 0.04 + ((i * 0.618034) % 1) * (height - 0.06), (random() - 0.5) * depth * 1.9);
    plant.leaf(greens[Math.min(3, Math.floor((spot.y / height * 0.6 + random() * 0.5) * 3.7))], spot, at(side * 0.5, random() - 0.2, random() * 2 - 1), { length: 0.18, width: 0.1, bend: 0.15, segments: 2, light: at(side, 0.3, 0).normalize() });
  }
  for (let spray = 0; spray < 13; spray++) {
    const along = -1.8 + spray * 0.3 + (random() - 0.5) * 0.2;
    const around = 0.2 + random() * 0.6;
    for (let i = 0; i < 9; i++) {
      const { spot, out } = place(Math.max(-1.95, Math.min(1.95, along + (random() - 0.5) * 0.42)), Math.max(0.1, Math.min(0.9, around + (random() - 0.5) * 0.13)));
      plant.flower(blossom[i % 2], 0xfff3c4, spot.addScaledVector(out.normalize(), 0.08 + random() * 0.05), out, 0.08 + random() * 0.025, 3, random() * 3);
    }
  }
  plant.finish(kit);
}

/** A rounded hibiscus bush in full flower. */
function hibiscusBush(plant: Foliage, random: () => number, x: number, z: number, radius: number, color: number) {
  const center = at(x, radius * 0.72, z);
  const height = radius * 0.95;
  plant.mass(random, { center, radius, height, count: Math.round(190 * radius), leaf: { length: 0.34, width: 0.21, bend: 0.3, widest: 0.42 }, shades: deepGreens, heart, low: -0.55 });
  const blooms = Math.round(13 * radius);
  for (let i = 0; i < blooms; i++) {
    const rise = 0.92 - i / blooms * 0.85;
    const out = turn(i * 2.39996 + 0.5).multiplyScalar(Math.sqrt(1 - rise * rise)).setY(rise);
    const spot = center.clone().add(at(out.x * radius * 1.06, out.y * height * 1.06, out.z * radius * 1.06));
    plant.flower(color, 0x8f1230, spot, out, 0.17, 5, random() * 3);
    plant.stem(0xffe08a, [spot, spot.clone().addScaledVector(out, 0.17)], 0.014, 0.02, 3);
  }
}

/** Croton: upright tufts of long leaves splashed yellow, orange and crimson. */
function croton(plant: Foliage, random: () => number, x: number, z: number, size: number) {
  const splash = [0x3f6f2f, 0xd9b52f, 0xc8452c, 0x8f2436, 0xe78a2b, 0x5d8a35];
  for (let cane = 0; cane < 6; cane++) {
    const angle = cane * 2.4;
    const head = at(x, 0, z).add(turn(angle).multiplyScalar(cane ? 0.24 * size : 0)).add(at(0, (0.42 + random() * 0.4) * size, 0));
    plant.stem(0x6d5840, [at(x, 0, z), head], 0.035, 0.025, 4);
    for (let i = 0; i < 17; i++) {
      const tier = i / 17;
      plant.leaf(splash[Math.floor(random() * splash.length)], head.clone().add(at(0, tier * 0.28 * size - 0.1, 0)), turn(i * 2.4 + cane, 0.15 + tier * 1.9),
        { length: (0.5 - tier * 0.14) * size, width: 0.14 * size, bend: 0.45 - tier * 0.25, cup: 0.35 }, splash[Math.floor(random() * 3)]);
    }
  }
}

/** Elephant ear: a few huge heart-shaped leaves arching on their stalks. */
function elephantEar(plant: Foliage, random: () => number, x: number, z: number, size: number) {
  for (let i = 0; i < 9; i++) {
    const angle = i * 2.4 + random() * 0.4;
    const tier = i / 9;
    const base = at(x, 0, z);
    const head = base.clone().add(turn(angle).multiplyScalar((0.55 - tier * 0.35) * size)).add(at(0, (0.45 + tier * 0.55) * size, 0));
    plant.stem(0x6a9a4c, [base, base.clone().lerp(head, 0.55).add(at(0, 0.14 * size, 0)), head], 0.03, 0.02, 4);
    plant.leaf(greens[1 + i % 3], head.clone().addScaledVector(turn(angle), -0.16 * size), turn(angle, -0.12), { length: 0.74 * size, width: 0.58 * size, bend: 0.4, cup: 0.14, widest: 0.34, segments: 5 }, greens[2 - i % 2]);
  }
}

/** A fern: arching fronds cut into fine leaflets. */
function fern(plant: Foliage, random: () => number, x: number, z: number, size: number) {
  for (let i = 0; i < 11; i++) {
    const angle = i * Math.PI * 2 / 11 + random() * 0.3;
    frond(plant, at(x, 0.05, z), angle, { length: (0.65 + random() * 0.2) * size, rise: 0.75, fall: 0.85, leaflets: 8, leaflet: 0.17 * size, width: 0.07 * size, droop: 0.2, shades: [greens[2], greens[3]], rib: 0x5d8a40 });
  }
}

/** A feathered leaf: a bowed rib with leaflets down both sides, shorter at either end. */
function frond(plant: Foliage, base: THREE.Vector3, angle: number, { length, rise, fall, leaflets, leaflet, width, droop, shades, rib }: {
  length: number; rise: number; fall: number; leaflets: number; leaflet: number; width: number; droop: number; shades: readonly number[]; rib: number;
}) {
  const point = (t: number) => base.clone().add(turn(angle).multiplyScalar(length * (t - 0.12 * t * t))).add(at(0, length * (rise * t - fall * t * t), 0));
  const across = turn(angle + Math.PI / 2);
  plant.stem(rib, Array.from({ length: 6 }, (_, i) => point(i / 5)), width * 0.45, width * 0.12, 3);
  for (let i = 0; i < leaflets; i++) {
    const t = 0.12 + 0.88 * i / (leaflets - 1);
    const root = point(t);
    const ahead = point(Math.min(1, t + 0.05)).sub(point(t - 0.05)).normalize();
    const reach = leaflet * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.08)) ** 0.7);
    for (const side of [-1, 1]) {
      const direction = ahead.clone().multiplyScalar(0.55 + t * 0.5).addScaledVector(across, side).add(at(0, 0.12, 0));
      plant.leaf(shades[(i + (side > 0 ? 1 : 0)) % shades.length], root, direction, { length: reach, width, bend: droop, cup: 0.2, segments: 2, light: at(0, 1, 0).addScaledVector(across, side * 0.45).normalize() });
    }
  }
}

export function buildShrubs(kit: Kit, kind = 0) {
  const random = scatter(43 + kind);
  const plant = new Foliage();
  // The same plants change places and colours from one planting to the next.
  const places = [[-0.75, -0.65], [0.85, -0.55], [0.55, 0.9], [-0.95, 0.85]];
  const spot = (index: number) => places[(index + kind) % places.length] as [number, number];
  hibiscusBush(plant, random, ...spot(0), 0.88, hibiscus[kind % hibiscus.length]);
  croton(plant, random, ...spot(1), 1.15);
  elephantEar(plant, random, ...spot(2), 1.1);
  fern(plant, random, ...spot(3), 1.05);
  fern(plant, random, 0.05, 0.15, 0.7);
  plant.finish(kit);
}

/** Broad tropical shade trees in flower: a flamboyant, a pink trumpet tree and a golden shower. */
export function buildShadeTree(kit: Kit, kind = 0) {
  const random = scatter(71 + kind);
  const plant = new Foliage();
  const bark = [0x7d6850, 0x86786a, 0x6f5d49][kind % plantKinds];
  const blossom = [[0xd8321f, 0xf0562a, 0xff7f3a], [0xe277ae, 0xf3a5cb, 0xfad0e3], [0xf2b91d, 0xffd447, 0xffe88a]][kind % plantKinds];
  const fork = at(0.1, 1.75, 0.05);
  plant.stem(bark, [at(0, -0.1, 0), at(0.04, 0.35, -0.03), at(-0.03, 1, 0.04), fork], 0.36, 0.2, 9);
  for (let root = 0; root < 6; root++) {
    const angle = root * Math.PI / 3 + random() * 0.4;
    plant.stem(bark, [at(0, 0.5, 0).add(turn(angle).multiplyScalar(0.16)), turn(angle).multiplyScalar(0.36).setY(0.14), turn(angle).multiplyScalar(0.72).setY(-0.04)], 0.11, 0.04, 5);
  }
  const limbs = 7;
  for (let limb = 0; limb <= limbs; limb++) {
    const middle = limb === limbs;
    const angle = limb * Math.PI * 2 / limbs + random() * 0.35;
    const reach = middle ? 0.15 : 1.25 + random() * 0.35;
    const top = middle ? 4.15 : 3.3 + random() * 0.45;
    const end = turn(angle).multiplyScalar(reach).setY(top);
    plant.stem(bark, [fork, fork.clone().lerp(end, 0.45).add(at(0, 0.22, 0)), end], 0.13, 0.05, 6);
    for (let twig = 0; twig < 3; twig++) plant.stem(bark, [fork.clone().lerp(end, 0.6).add(at(0, 0.18, 0)), end.clone().add(turn(angle + (twig - 1) * 1.1).multiplyScalar(0.5)).add(at(0, 0.15, 0))], 0.05, 0.02, 4);
    const radius = middle ? 1.25 : 0.95 + random() * 0.15;
    const center = end.clone().add(at(0, 0.2, 0));
    const height = radius * 0.58;
    plant.mass(random, { center, radius, height, count: 120, leaf: { length: 0.38, width: 0.2, bend: 0.25, segments: 2 }, shades: greens, heart, low: -0.7 });
    for (let cluster = 0; cluster < (middle ? 13 : 9); cluster++) {
      const rise = 0.25 + random() * 0.72;
      const out = turn(cluster * 2.39996 + limb).multiplyScalar(Math.sqrt(1 - rise * rise)).setY(rise);
      const spot = center.clone().add(at(out.x * radius, out.y * height, out.z * radius)).addScaledVector(out, 0.12);
      for (let i = 0; i < 4; i++) {
        plant.flower(blossom[(cluster + i) % 3], blossom[2], spot.clone().add(at((random() - 0.5) * 0.3, random() * 0.1, (random() - 0.5) * 0.3)), out.clone().add(at(random() - 0.5, 0.4, random() - 0.5)), 0.12 + random() * 0.04, 4, random() * 3);
      }
    }
  }
  plant.finish(kit, 0.77);
}

/** A royal palm: a smooth, swelling pale trunk, a green crownshaft and arching feathered fronds. */
export function buildPalmTree(kit: Kit, kind = 0) {
  const random = scatter(97 + kind);
  const plant = new Foliage();
  const height = 4.7 + (kind % plantKinds) * 0.45;
  const profile = [[-0.1, 0.36], [0.12, 0.3], [0.5, 0.24], [height * 0.45, 0.27], [height * 0.8, 0.2], [height, 0.16]];
  const trunk = new THREE.LatheGeometry(profile.map(([y, radius]) => new THREE.Vector2(radius, y)), 14);
  kit.solid(trunk, 0xb9ae98, 0, 0, 0);
  // The scars old fronds leave behind.
  for (let y = 0.45; y < height - 0.1; y += 0.34) {
    const i = profile.findIndex(([top]) => top >= y);
    const [[y0, r0], [y1, r1]] = [profile[i - 1], profile[i]];
    const radius = r0 + (r1 - r0) * (y - y0) / (y1 - y0);
    kit.solid(new THREE.CylinderGeometry(radius + 0.008, radius + 0.012, 0.045, 14, 1, true), 0x93876f, 0, y, 0);
  }
  const shaft = new THREE.LatheGeometry([[0.17, 0], [0.21, 0.12], [0.16, 0.6], [0.09, 1]].map(([radius, y]) => new THREE.Vector2(radius, y)), 12);
  kit.solid(shaft, 0x6f9f4a, 0, height, 0);
  // Sprays of small fruit hang under the crownshaft.
  for (let i = 0; i < 5; i++) {
    const angle = i * Math.PI * 2 / 5;
    for (let strand = 0; strand < 5; strand++) {
      const start = turn(angle).multiplyScalar(0.16).setY(height - 0.02);
      const end = turn(angle + (strand - 2) * 0.22).multiplyScalar(0.42 + random() * 0.14).setY(height - 0.38 - random() * 0.2);
      plant.stem(strand % 2 ? 0xc9b36a : 0xa9583a, [start, start.clone().lerp(end, 0.5).add(at(0, 0.1, 0)), end], 0.02, 0.03, 3);
    }
  }
  const crown = at(0, height + 0.92, 0);
  const shades = [0x3c6a2c, 0x4d7f35, 0x5f9340];
  for (let i = 0; i < 15; i++) {
    const tier = i / 15;
    // The oldest fronds hang lowest, and a young one points straight up.
    frond(plant, crown, i * 2.39996 + random() * 0.15, {
      length: 2.4 - tier * 0.45, rise: 0.25 + tier * 0.95, fall: 0.85 + random() * 0.12, leaflets: 20, leaflet: 0.62, width: 0.1, droop: 0.55,
      shades: [shades[i % 3], shades[(i + 1) % 3]], rib: 0x7d9a4e,
    });
  }
  plant.leaf(0x8fb455, crown, at(0.05, 1, 0), { length: 1.1, width: 0.08, bend: 0, segments: 2 });
  plant.finish(kit);
}
