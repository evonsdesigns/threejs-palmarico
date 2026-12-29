import type { Kit } from "./kit";
import { barrel, chicken, crate, laundry, rng, shapes, slope, type Shapes } from "./small-homes-parts";

/** The other shacks: the same one-room hut on piers as `buildShack`, put together from whatever was to hand. */

interface Hut {
  x0: number; x1: number; z0: number; z1: number; floor: number;
  /** Height of the wall top at a depth z. */
  top: (z: number) => number;
  planks: number[]; trim: number;
  door: [number, number]; window: [number, number]; curtain: number; stripe: number;
}

/** Trodden earth with weeds round the edges. */
function yard(kit: Kit, random: () => number, earth: number, worn: number) {
  const { box } = kit;
  box(earth, 0, 0.02, 0, 3.92, 0.04, 3.92);
  box(worn, 0.1, 0.045, 1.4, 2.4, 0.02, 1.0);
  box(worn, 1.5, 0.045, -0.3, 0.6, 0.02, 1.8);
  for (let i = 0; i < 16; i++) {
    const a = random() * Math.PI * 2;
    const x = Math.max(-1.87, Math.min(1.87, Math.cos(a) * 2.1));
    const z = Math.max(-1.87, Math.min(1.87, Math.sin(a) * 2));
    box(i % 2 ? 0x6f8a3c : 0x587535, x, 0.12, z, 0.08, 0.2 + random() * 0.14, 0.08, (random() - 0.5) * 0.5, a);
  }
}

/** Piers, floor, four boarded walls, an open doorway with a curtain, and a shuttered window that glows at night. */
function hut(kit: Kit, random: () => number, o: Hut) {
  const { box } = kit;
  const { x0, x1, z0, z1, floor } = o;
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const plank = () => o.planks[Math.floor(random() * o.planks.length)];
  for (const x of [x0 + 0.14, cx, x1 - 0.14]) for (const z of [z0 + 0.14, z1 - 0.14]) box(0x92908a, x, floor / 2 - 0.05, z, 0.3, floor - 0.1, 0.3);
  box(0x6c5a47, cx, floor - 0.05, cz, x1 - x0 + 0.12, 0.1, z1 - z0 + 0.12);
  const core = Math.min(o.top(z0), o.top(z1)) - 0.02;
  box(0x3f342a, cx, (floor + core) / 2, cz, x1 - x0 - 0.02, core - floor, z1 - z0 - 0.02);

  const [dl, dr] = o.door, [wl, wr] = o.window;
  const lintel = floor + 1.95, sill = floor + 0.9, head = floor + 1.55;
  const count = Math.round((x1 - x0) / 0.25), step = (x1 - x0) / count;
  for (let i = 0; i < count; i++) {
    const x = x0 + step * (i + 0.5);
    const top = o.top(z1);
    const board = (from: number, to: number) => box(plank(), x, (from + to) / 2, z1 + 0.02, step - 0.015, to - from, 0.05);
    if (x > dl && x < dr) board(lintel, top);
    else if (x > wl && x < wr) { board(floor, sill); board(head, top); }
    else board(floor - 0.05, top);
    box(plank(), x, (floor + o.top(z0)) / 2, z0 - 0.02, step - 0.015, o.top(z0) - floor, 0.05);
  }
  const deep = Math.round((z1 - z0) / 0.25), pitch = (z1 - z0) / deep;
  for (let i = 0; i < deep; i++) {
    const z = z0 + pitch * (i + 0.5);
    for (const x of [x0 - 0.02, x1 + 0.02]) box(plank(), x, (floor - 0.05 + o.top(z)) / 2, z, 0.05, o.top(z) - floor + 0.05, pitch - 0.015);
  }
  for (const x of [x0, x1]) for (const z of [z0, z1]) box(o.trim, x, (floor + o.top(z)) / 2, z, 0.13, o.top(z) - floor, 0.13);

  // Doorway and curtain, with a block for a step.
  box(0x1c1915, (dl + dr) / 2, (floor + lintel) / 2, z1 + 0.012, dr - dl, lintel - floor, 0.02);
  box(o.curtain, dl + (dr - dl) * 0.27, (floor + lintel) / 2, z1 + 0.035, (dr - dl) * 0.5, lintel - floor - 0.08, 0.02);
  for (const x of [dl, dr]) box(o.trim, x, (floor + lintel) / 2, z1 + 0.055, 0.09, lintel - floor, 0.06);
  box(o.trim, (dl + dr) / 2, lintel, z1 + 0.055, dr - dl + 0.2, 0.1, 0.06);
  box(0x92908a, (dl + dr) / 2, floor * 0.3, z1 + 0.26, 0.7, floor * 0.6, 0.34);

  // Window, half curtained, with its shutters folded back.
  const wx = (wl + wr) / 2, wy = (sill + head) / 2;
  kit.litBox(0x1c1915, wx, wy, z1 + 0.012, wr - wl, head - sill, 0.02);
  box(o.stripe, wl + (wr - wl) * 0.25, wy, z1 + 0.035, (wr - wl) * 0.4, head - sill, 0.02);
  for (const y of [sill, head]) box(o.trim, wx, y, z1 + 0.06, wr - wl + 0.14, 0.07, 0.08);
  for (const [x, turn] of [[wl - 0.17, 0.25], [wr + 0.17, -0.25]]) box(o.trim, x, wy, z1 + 0.09, 0.32, head - sill, 0.04, 0, turn);
  // A little side window.
  kit.litBox(0x1c1915, x1 + 0.05, wy, cz, 0.02, 0.45, 0.5);
  for (const y of [wy - 0.25, wy + 0.25]) box(o.trim, x1 + 0.065, y, cz, 0.05, 0.06, 0.62);
}

/** Sheets of ribbed tin laid down one slope. */
function tin(sl: ReturnType<typeof slope>, sheets: [number, number, number, number][]) {
  for (const [x, width, color, rib] of sheets) {
    sl.box(color, x, 0.5, 0.06, width, 0.05, sl.len);
    for (let dx = -width / 2 + 0.06; dx < width / 2; dx += 0.14) sl.box(rib, x + dx, 0.5, 0.1, 0.045, 0.04, sl.len);
  }
}

function pot(sh: Shapes, x: number, z: number, leaf: number, flower: number) {
  sh.cyl(0xa4573a, x, 0.15, z, 0.15, 0.1, 0.26, 8);
  sh.ball(leaf, x, 0.38, z, 0.19, 0.17, 0.19, x);
  for (let i = 0; i < 4; i++) sh.ball(flower, x + Math.cos(i * 1.6) * 0.13, 0.46, z + Math.sin(i * 1.6) * 0.13, 0.05);
}

/** Sea-green boards under a shaggy palm thatch. */
export function buildThatchShack(kit: Kit) {
  const sh = shapes(kit);
  const random = rng(23);
  const x0 = -1.3, x1 = 1.3, z0 = -1.45, z1 = 0.55, cz = (z0 + z1) / 2, half = (z1 - z0) / 2, eave = 2.3, rise = 0.95;
  yard(kit, random, 0x7a6847, 0x8b6a42);
  hut(kit, random, {
    x0, x1, z0, z1, floor: 0.36, top: (z) => eave + rise * (1 - Math.abs(z - cz) / half),
    planks: [0x6f9a8c, 0x7aa595, 0x5f8a7e, 0x86a894, 0x9a8967], trim: 0x5e4a38,
    door: [0.2, 1.0], window: [-0.85, -0.1], curtain: 0xc9853a, stripe: 0xe8e2d0,
  });
  // Overlapping courses of palm leaf, ragged at the lower edge.
  const straw = [0xb59a5c, 0xa58a4e, 0x97804a, 0xc0a76a];
  const over = 0.5, low = eave - rise * over / half;
  for (const side of [-1, 1]) {
    const sl = side > 0 ? slope(kit, cz, eave + rise, z1 + over, low) : slope(kit, z0 - over, low, cz, eave + rise);
    const down = (t: number) => side > 0 ? t : 1 - t;
    for (let course = 0; course < 4; course++) {
      const t = 0.88 - course * 0.24;
      sl.box(straw[course], 0, down(t), 0.1 + course * 0.045, x1 - x0 + 0.7, 0.16, sl.len * 0.32);
      for (let x = x0 - 0.3; x <= x1 + 0.31; x += 0.17) {
        sl.box(straw[Math.floor(random() * 4)], x, down(t + 0.15), 0.1 + course * 0.045, 0.14, 0.1, 0.2 + random() * 0.18);
      }
    }
  }
  kit.box(0x8a7340, 0, eave + rise + 0.24, cz, x1 - x0 + 0.75, 0.16, 0.42);
  for (let x = -1.3; x <= 1.31; x += 0.65) kit.box(0x5e4a38, x, eave + rise + 0.33, cz, 0.08, 0.08, 0.6, 0, 0.3);

  // A bench, a boat's oar and net floats by the wall; pots by the step.
  kit.box(0x8e7b60, -0.55, 0.42, 1.0, 1.0, 0.07, 0.3);
  for (const x of [-0.95, -0.15]) kit.box(0x6c5a47, x, 0.2, 1.0, 0.08, 0.4, 0.26);
  sh.box(0xb28b60, -1.45, 1.2, 0.3, 0.07, 2.3, 0.05, -0.1, 0, 0.05);
  sh.box(0x2f6b8f, -1.5, 2.2, 0.2, 0.2, 0.55, 0.05, -0.1, 0, 0.05);
  for (let i = 0; i < 4; i++) sh.ball([0xd2533c, 0xe3c14d][i % 2], 1.42, 1.0 + i * 0.22, 0.2 - (i % 2) * 0.12, 0.1);
  pot(sh, 1.35, 0.95, 0x4f8c3c, 0xd2533c);
  pot(sh, 0.05, 1.5, 0x5f9e45, 0xe3c14d);
  barrel(sh, 1.62, -1.55, 0.25, 0.75, 0x7a5a3c, 0x4b4944);
  crate(kit, -1.55, 0, -1.6, 0.45, 0.3, 0xb28b60, 0x7d6b55);
  chicken(kit, 1.0, 1.75, -1.2);
  chicken(kit, -1.4, 1.6, 0.7, 0x6b4630);
  sh.flush();
}

/** Odd sheets of tin for walls, with a blue tarpaulin roped over the roof. */
export function buildTinShack(kit: Kit) {
  const sh = shapes(kit);
  const random = rng(37);
  const x0 = -1.2, x1 = 1.4, z0 = -1.5, z1 = 0.6;
  const top = (z: number) => 2.25 + (z - z0) * 0.24;
  yard(kit, random, 0x6f5f44, 0x7d5a38);
  hut(kit, random, {
    x0, x1, z0, z1, floor: 0.26, top,
    planks: [0x85908f, 0x737b77, 0x8d5b3e, 0x9aa19a, 0x687a80], trim: 0x6c5a47,
    door: [-0.95, -0.2], window: [0.25, 1.0], curtain: 0x8a3a4a, stripe: 0xd9c27a,
  });
  // Tin slopes to the back, half of it under the tarpaulin.
  const sl = slope(kit, z0 - 0.3, top(z0 - 0.3), z1 + 0.35, top(z1 + 0.35));
  tin(sl, [[-0.95, 0.95, 0x8d5b3e, 0x744631], [0.05, 1.05, 0x85867c, 0x6d6e66], [1.1, 1.05, 0x737b77, 0x5c6462]]);
  sl.box(0x2f6f9f, 0.75, 0.52, 0.15, 1.95, 0.05, sl.len * 0.92);
  for (const t of [0.25, 0.55, 0.82]) sl.box(0x275d86, 0.75, t, 0.185, 1.95, 0.03, 0.06);
  for (const dx of [0.1, 1.35]) sl.box(0xd2c6a1, dx, 0.5, 0.2, 0.035, 0.03, sl.len + 0.06);
  for (const x of [-0.25, 1.72]) kit.box(0x275d86, x, top(z1) - 0.02, z1 + 0.38, 0.05, 0.3, 0.05);
  for (const [x, t] of [[-1.2, 0.2], [-0.8, 0.7]] as const) {
    const [y, z] = sl.point(t, 0.2);
    sh.torus(0x232323, x, y, z, 0.24, 0.09, Math.PI / 2 + sl.theta);
  }
  // Awning of split cane over the door.
  const shade = slope(kit, z1, 2.28, z1 + 1.0, 1.98);
  shade.box(0xb59a5c, -0.55, 0.5, 0, 1.3, 0.05, shade.len);
  for (let x = -1.15; x <= 0.06; x += 0.15) shade.box(0x97804a, x, 0.5, 0.04, 0.04, 0.03, shade.len);
  for (const x of [-1.12, 0.02]) kit.box(0x6c5a47, x, 1.0, z1 + 0.92, 0.08, 2.0, 0.08);

  // Water tank on blocks, drums, a brazier and a plank table.
  for (const x of [-1.72, -1.42]) kit.box(0x92908a, x, 0.25, -1.0, 0.22, 0.5, 0.5);
  barrel(sh, -1.57, -1.0, 0.32, 0.9, 0x3d6b8a, 0x2d4e66, 0.5);
  barrel(sh, 1.7, 0.75, 0.22, 0.7, 0xa8502f, 0x6e3420);
  barrel(sh, 1.68, 1.28, 0.22, 0.7, 0x56705a, 0x3b4e3e);
  kit.box(0x9a8967, 0.8, 0.6, 1.35, 0.95, 0.06, 0.5);
  for (const x of [0.42, 1.18]) for (const z of [1.16, 1.54]) kit.box(0x6c5a47, x, 0.3, z, 0.06, 0.6, 0.06);
  sh.cyl(0x8d9496, 0.65, 0.71, 1.32, 0.13, 0.1, 0.16, 10);
  sh.cyl(0xc0503a, 1.0, 0.7, 1.4, 0.08, 0.06, 0.13, 8);
  crate(kit, -1.55, 0, 0.1, 0.48, 0.15, 0x9a8967, 0x6c5a47);
  chicken(kit, 0.0, 1.75, 1.4, 0xb5622f);
  sh.flush();
}

/** Faded pink boards, a rusty gable roof and a front porch with washing hung across it. */
export function buildPorchShack(kit: Kit) {
  const sh = shapes(kit);
  const random = rng(53);
  const x0 = -1.35, x1 = 1.35, z0 = -1.6, z1 = 0.1, cz = (z0 + z1) / 2, half = (z1 - z0) / 2, eave = 2.4, rise = 0.6, floor = 0.52;
  yard(kit, random, 0x76654a, 0x86643f);
  hut(kit, random, {
    x0, x1, z0, z1, floor, top: (z) => eave + rise * (1 - Math.abs(z - cz) / half),
    planks: [0xc58f80, 0xb98576, 0xcf9d8c, 0xa87c6c, 0xd3b3a0], trim: 0xe0d6bf,
    door: [-0.4, 0.4], window: [0.65, 1.2], curtain: 0x3f7a6a, stripe: 0xe6c34a,
  });
  const rust: [number, number, number, number][] = [[-1.1, 1.05, 0x9a5a3a, 0x7c452c], [0, 1.15, 0x8d5b3e, 0x744631], [1.1, 1.05, 0x85867c, 0x6d6e66]];
  tin(slope(kit, z0 - 0.3, eave - rise * 0.3 / half, cz, eave + rise), rust);
  tin(slope(kit, cz, eave + rise, z1 + 0.12, eave - rise * 0.12 / half), rust);
  kit.box(0x6e4330, 0, eave + rise + 0.09, cz, x1 - x0 + 0.62, 0.1, 0.26);

  // Porch: a raised deck, posts, a rail and its own low tin roof.
  kit.box(0x8e7b60, 0, floor - 0.06, 0.65, x1 - x0 + 0.1, 0.1, 1.1);
  for (let x = x0 + 0.1; x < x1; x += 0.24) kit.box(0x755b43, x, floor, 0.65, 0.02, 0.02, 1.08);
  const roof = slope(kit, z1 + 0.05, 2.36, 1.42, 2.02);
  tin(roof, [[-0.75, 1.5, 0x737b77, 0x5c6462], [0.75, 1.5, 0x9a5a3a, 0x7c452c]]);
  for (const x of [-1.28, -0.45, 0.45, 1.28]) {
    kit.box(0xe0d6bf, x, (floor + 2.04) / 2, 1.13, 0.09, 2.04 - floor, 0.09);
    kit.box(0x92908a, x, 0.21, 1.1, 0.24, 0.42, 0.24);
  }
  for (const x of [-0.865, 0.865]) {
    kit.box(0xe0d6bf, x, floor + 0.62, 1.13, 0.83, 0.07, 0.06);
    for (let dx = -0.28; dx <= 0.29; dx += 0.14) kit.box(0xcfc4aa, x + dx, floor + 0.32, 1.13, 0.04, 0.56, 0.04);
  }
  for (let i = 0; i < 2; i++) kit.box(0x8e7b60, 0, 0.14 + i * 0.17, 1.58 - i * 0.2, 0.8, 0.1, 0.24);
  // A chair on the porch and stove pipe out of the back slope.
  kit.box(0x6c5a47, -0.9, floor + 0.3, 0.6, 0.4, 0.06, 0.38);
  kit.box(0x6c5a47, -0.9, floor + 0.62, 0.42, 0.4, 0.6, 0.05, -0.15);
  for (const x of [-1.07, -0.73]) sh.box(0x5e4a38, x, floor + 0.13, 0.6, 0.05, 0.27, 0.36);
  sh.cyl(0x3a3a38, 0.8, 3.1, -1.2, 0.09, 0.09, 1.0, 8);
  sh.cyl(0x3a3a38, 0.8, 3.66, -1.2, 0.02, 0.2, 0.13, 8);
  // Washing, a rain barrel and rows of greens.
  laundry(kit, -1.8, -1.75, -1.8, 0.4, 1.85, 0x6c5a47, [0xe3c14d, 0xe8e2d0, 0x9a4a6a]);
  barrel(sh, 1.7, -0.2, 0.24, 0.8, 0x7a5a3c, 0x4b4944);
  for (const x of [1.25, 1.65]) {
    kit.box(0x5a4027, x, 0.07, 1.55, 0.26, 0.1, 0.7);
    for (const z of [1.3, 1.55, 1.8]) sh.ball(0x6fa344, x, 0.2, z, 0.12, 0.11, 0.12, z);
  }
  pot(sh, -0.7, 1.55, 0x4f8c3c, 0xd77fa0);
  chicken(kit, -1.4, 1.65, 2.4);
  sh.flush();
}
