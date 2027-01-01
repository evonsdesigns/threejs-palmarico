import * as THREE from "three";
import type { Kit } from "./kit";

type Point = THREE.Vector3;
export const at = (x: number, y: number, z: number): Point => new THREE.Vector3(x, y, z);
const up = at(0, 1, 0);

/** Repeatable scatter, so every plant of a kind is drawn the same way. */
export function scatter(seed: number) {
  let value = seed * 7919 + 17;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

export interface LeafShape {
  length: number;
  width: number;
  /** How far the tip sinks, as a share of the length. */
  bend?: number;
  /** How far the edges stand above (or below) the midrib, as a share of the width. */
  cup?: number;
  /** Where along the leaf it is widest: 0.5 in the middle, more towards the tip. */
  widest?: number;
  segments?: number;
  /** Which way the leaf catches the light; by default, upwards. */
  light?: Point;
}

/** Gathers leaves and petals by colour, and hands them over as one shape for each. */
export class Foliage {
  private readonly shapes = new Map<number, { positions: number[]; normals: number[] }>();

  /** A triangle facing `light`, shaded halfway between its own slant and the roundness of the plant. */
  triangle(color: number, a: Point, b: Point, c: Point, light: Point) {
    let shape = this.shapes.get(color);
    if (!shape) this.shapes.set(color, shape = { positions: [], normals: [] });
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
    const turned = normal.dot(light) < 0;
    if (turned) normal.negate();
    normal.multiplyScalar(0.55).add(light).normalize();
    for (const point of turned ? [a, c, b] : [a, b, c]) {
      shape.positions.push(point.x, point.y, point.z);
      shape.normals.push(normal.x, normal.y, normal.z);
    }
  }

  /** A curved, folded leaf or petal growing from `base`; its two halves may differ in shade. */
  leaf(color: number, base: Point, direction: Point, { length, width, bend = 0.25, cup = 0.3, widest = 0.5, segments = 3, light = up }: LeafShape, other = color) {
    const along = direction.clone().normalize();
    const across = along.clone().cross(up);
    if (across.lengthSq() < 1e-4) across.set(1, 0, 0);
    across.normalize();
    const above = across.clone().cross(along);
    const power = Math.log(0.5) / Math.log(widest);
    const spine = Array.from({ length: segments + 1 }, (_, i) => {
      const t = i / segments;
      return base.clone().addScaledVector(along, length * t).add(at(0, -bend * length * t * t, 0));
    });
    const edge = (i: number, side: number) => {
      const reach = i === 0 || i === segments ? 0 : Math.sin(Math.PI * (i / segments) ** power) * width / 2;
      return spine[i].clone().addScaledVector(across, side * reach).addScaledVector(above, cup * reach);
    };
    for (const side of [-1, 1]) for (let i = 0; i < segments; i++) {
      const shade = side < 0 ? color : other;
      if (i < segments - 1) this.triangle(shade, spine[i], spine[i + 1], edge(i + 1, side), light);
      else this.triangle(shade, spine[i], spine[i + 1], edge(i, side), light);
      if (i > 0 && i < segments - 1) this.triangle(shade, spine[i], edge(i + 1, side), edge(i, side), light);
    }
  }

  /** An open flower facing `facing`: a ring of petals round a small bright heart. */
  flower(color: number, heart: number, center: Point, facing: Point, radius: number, petals = 5, spin = 0) {
    const face = facing.clone().normalize();
    const right = face.clone().cross(Math.abs(face.y) > 0.9 ? at(1, 0, 0) : up).normalize();
    const over = right.clone().cross(face);
    for (let i = 0; i < petals; i++) {
      const around = (angle: number, out: number, rise: number) => center.clone()
        .addScaledVector(right, Math.cos(angle) * out).addScaledVector(over, Math.sin(angle) * out).addScaledVector(face, rise);
      const angle = spin + i * Math.PI * 2 / petals;
      const half = Math.PI / petals * 0.92;
      const tip = around(angle, radius, radius * 0.1);
      const left = around(angle - half, radius * 0.78, radius * 0.32);
      const far = around(angle + half, radius * 0.78, radius * 0.32);
      this.triangle(color, center, left, tip, face);
      this.triangle(color, center, tip, far, face);
      this.triangle(heart, around(angle - half, radius * 0.2, radius * 0.16), around(angle + half, radius * 0.2, radius * 0.16), around(angle, 0, radius * 0.55), face);
    }
  }

  /** A rounded tube through `points`, from one thickness to the other. */
  stem(color: number, points: readonly Point[], from: number, to: number, sides = 5) {
    const ring = (i: number) => {
      const along = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(i - 1, 0)]).normalize();
      const right = along.clone().cross(Math.abs(along.y) > 0.9 ? at(1, 0, 0) : up).normalize();
      const over = right.clone().cross(along);
      const radius = from + (to - from) * i / (points.length - 1);
      return Array.from({ length: sides }, (_, side) => {
        const angle = side * Math.PI * 2 / sides;
        const out = right.clone().multiplyScalar(Math.cos(angle)).addScaledVector(over, Math.sin(angle));
        return { out, point: points[i].clone().addScaledVector(out, radius) };
      });
    };
    let below = ring(0);
    for (let i = 1; i < points.length; i++) {
      const above = ring(i);
      for (let side = 0; side < sides; side++) {
        const next = (side + 1) % sides;
        const light = below[side].out.clone().add(below[next].out).normalize();
        this.triangle(color, below[side].point, below[next].point, above[side].point, light);
        this.triangle(color, below[next].point, above[next].point, above[side].point, light);
      }
      below = above;
    }
  }

  /** Leaves all over a rounded mass, standing out from a dark heart that hides the far side. */
  mass(random: () => number, { center, radius, height, count, leaf, shades, heart, low = -0.15 }: {
    center: Point; radius: number; height: number; count: number; leaf: LeafShape; shades: readonly number[]; heart: number;
    /** How far under its middle the leaves go on, from 0 down to -1. */
    low?: number;
  }) {
    this.ball(heart, center, radius * 0.82, height * 0.82);
    for (let i = 0; i < count; i++) {
      // Spread evenly, then nudged, so there are neither gaps nor rows.
      const rise = 1 - (i + 0.5) / count * (1 - low);
      const angle = i * 2.39996 + random() * 0.7;
      const flat = Math.sqrt(Math.max(0, 1 - rise * rise));
      const out = at(Math.cos(angle) * flat, rise, Math.sin(angle) * flat);
      const depth = 0.8 + random() * 0.22;
      const base = center.clone().add(at(out.x * radius * depth, out.y * height * depth, out.z * radius * depth));
      const swing = random() * Math.PI * 2;
      const direction = out.clone().add(at(Math.cos(swing) * 0.9, random() * 0.5 - 0.15, Math.sin(swing) * 0.9));
      const size = 0.75 + random() * 0.5;
      // Young leaves on top are paler than those in the shade below.
      const tone = Math.min(shades.length - 1, Math.floor((rise * 0.5 + 0.35 + random() * 0.45) / 1.3 * shades.length));
      this.leaf(shades[Math.max(0, tone)], base, direction, { ...leaf, length: leaf.length * size, width: leaf.width * size, light: out });
    }
  }

  ball(color: number, center: Point, radius: number, height: number) {
    const rows = 5;
    const sides = 9;
    const spot = (row: number, side: number) => {
      const fall = Math.PI * row / rows;
      const turn = Math.PI * 2 * side / sides;
      return at(Math.sin(fall) * Math.cos(turn), Math.cos(fall), Math.sin(fall) * Math.sin(turn));
    };
    const place = (out: Point) => center.clone().add(at(out.x * radius, out.y * height, out.z * radius));
    for (let row = 0; row < rows; row++) for (let side = 0; side < sides; side++) {
      const [a, b, c, d] = [spot(row, side), spot(row, side + 1), spot(row + 1, side), spot(row + 1, side + 1)];
      const light = a.clone().add(b).add(c).add(d).normalize();
      if (row > 0) this.triangle(color, place(a), place(b), place(c), light);
      if (row < rows - 1) this.triangle(color, place(b), place(d), place(c), light);
    }
  }

  /** Everything in one shape, with the colours painted on. */
  shape(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const paint = new THREE.Color();
    for (const [color, shape] of this.shapes) {
      paint.setHex(color);
      for (const value of shape.positions) positions.push(value);
      for (const value of shape.normals) normals.push(value);
      for (let i = 0; i < shape.positions.length; i += 3) colors.push(paint.r, paint.g, paint.b);
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
    geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    return geometry;
  }

  finish(kit: Kit, size = 1) {
    for (const [color, { positions, normals }] of this.shapes) {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
      geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3));
      if (size !== 1) geometry.scale(size, size, size);
      kit.solid(geometry, color, 0, 0, 0);
    }
  }
}
