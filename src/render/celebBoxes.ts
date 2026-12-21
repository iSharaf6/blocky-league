import * as THREE from 'three';
import { BoxBuilder } from './voxel';

/**
 * What the showpiece celebrations' props are made of (render/celebProps.ts, celebProps2.ts): coloured boxes in a man's
 * own model metres, forward +x, up +y, his left -z; and the round, hollow and lettered things made out of them.
 */

/** A box of a prop: its middle, its size, its colour and (where it glows or glints) its kit material (characters.ts). */
export type Box = readonly [x: number, y: number, z: number, sx: number, sy: number, sz: number, color: number, fx?: number];

export const GOLD = 0xffbe22;
export const GOLD_LIT = 0xffe07a;
export const GOLD_DARK = 0xc98512;
export const VELVET = 0xc4142c;
export const WOOD = 0x7a4a24;
export const INK = 0x20202a;
export const STEEL = 0x5a5f70;
export const PALE = 0xf4f1e6;
/** The kit materials used here: gold foil, always lit, flames. */
export const FOIL = 1;
export const LIT = 4;
export const FLAME = 6;

/** The lights of the party, a colour a beam. */
export const PARTY = [0xff3d8a, 0x28c8ff, 0xffd23a, 0x5bf06a, 0xb06cff, 0xff8a2b] as const;

/** Boxes as one shape (the kit material's channel on it when any of them, or `fx`, asks for it). */
export function boxes(list: readonly Box[], fx = list.some((b) => !!b[7])): THREE.BufferGeometry {
  const b = new BoxBuilder();
  for (const q of list) b.box(q[0], q[1], q[2], q[3], q[4], q[5], q[6]);
  const g = b.build();
  if (fx) {
    const a = new Float32Array(list.length * 24);
    list.forEach((q, i) => a.fill(q[7] ?? 0, i * 24, i * 24 + 24));
    g.setAttribute('aFx', new THREE.BufferAttribute(a, 1));
  }
  return g;
}

/** Each box and its twin on the other side (z mirrored). */
export const pair = (list: readonly Box[]): Box[] => list.flatMap((q): Box[] => [q, [q[0], q[1], -q[2], q[3], q[4], q[5], q[6], q[7]]]);

/** A chunky round plate as rows of boxes: `r` its radius, `n` rows (odd), standing (facing +x) or lying (facing up). */
export function plate(x: number, y: number, z: number, r: number, n: number, depth: number, color: number, lying = false, fx = 0): Box[] {
  const out: Box[] = [];
  const cell = (2 * r) / n;
  for (let i = 0; i < n; i++) {
    const v = (i - (n - 1) / 2) * cell;
    const w = 2 * Math.max(1, Math.round((Math.sqrt(Math.max(0, r * r - v * v)) / cell) * 2) / 2) * cell;
    out.push(lying ? [x + v, y, z, cell, depth, w, color, fx] : [x, y + v, z, depth, cell, w, color, fx]);
  }
  return out;
}

/** Letters a man reads from in front of the desk (3 x 5 pixels a letter), as lit boxes standing proud of x. */
const FONT: { readonly [c: string]: string } = {
  A: '010101111101101', B: '110101110101110', C: '011100100100011', D: '110101101101110', E: '111100110100111', F: '111100110100100',
  G: '011100101101011', H: '101101111101101', I: '111010010010111', J: '001001001101010', K: '101101110101101', L: '100100100100111',
  M: '101111111101101', N: '110101101101101', O: '010101101101010', P: '110101110100100', Q: '010101101110011', R: '110101110101101',
  S: '011100010001110', T: '111010010010010', U: '101101101101111', V: '101101101101010', W: '101101111111101', X: '101101010101101',
  Y: '101101010010010', Z: '111001010100111', 0: '111101101101111', 1: '010110010010111', 2: '110001010100111', 3: '110001010001110',
  4: '101101111001001', 5: '111100110001110', 6: '011100110101010', 7: '111001010010010', 8: '010101010101010', 9: '010101011001110',
};
export function letters(word: string, x: number, y: number, px: number, color: number): Box[] {
  const w = [...word.toUpperCase()].filter((c) => FONT[c]).slice(0, 4);
  const out: Box[] = [];
  const cols = w.length * 4 - 1;
  w.forEach((c, i) => {
    for (let j = 0; j < 15; j++) {
      if (FONT[c][j] !== '1') continue;
      // (Read from in front, left to right is from his left to his right: +z to -z.)
      out.push([x, y + (2 - Math.floor(j / 3)) * px, ((cols - 1) / 2 - (i * 4 + (j % 3))) * px, 0.03, px, px, color, LIT]);
    }
  });
  return out;
}

export const lum = (c: number): number => (((c >> 16) & 255) * 0.299 + ((c >> 8) & 255) * 0.587 + (c & 255) * 0.114) / 255;

/** The same plate on edge the other way: a wheel (its axle along z). */
export function wheel(x: number, y: number, z: number, r: number, n: number, depth: number, color: number, fx = 0): Box[] {
  const out: Box[] = [];
  const cell = (2 * r) / n;
  for (let i = 0; i < n; i++) {
    const v = (i - (n - 1) / 2) * cell;
    out.push([x, y + v, z, 2 * Math.max(1, Math.round((Math.sqrt(Math.max(0, r * r - v * v)) / cell) * 2) / 2) * cell, cell, depth, color, fx]);
  }
  return out;
}

/** A hollow round thing from `a` to `b` along x (a barrel, a hoop) or, `up`, along y (a rubber ring): `n` rows across, `color(row)`. */
export function tube(a: number, b: number, rIn: number, rOut: number, n: number, color: (row: number, side: number) => number, up = false, fx = 0): Box[] {
  const out: Box[] = [];
  const cell = (2 * rOut) / n;
  const m = (a + b) / 2;
  const l = b - a;
  const row = (v: number, z: number, w: number, c: number): void => {
    out.push(up ? [v, m, z, cell, l, w, c, fx] : [m, v, z, l, cell, w, c, fx]);
  };
  for (let i = 0; i < n; i++) {
    const v = (i - (n - 1) / 2) * cell;
    const o = Math.max(1, Math.round((Math.sqrt(Math.max(0, rOut * rOut - v * v)) / cell) * 2) / 2) * cell;
    const h = Math.abs(v) < rIn ? Math.min(o - cell / 2, Math.round((Math.sqrt(rIn * rIn - v * v) / cell) * 2) * 0.5 * cell) : 0;
    if (h <= 0) row(v, 0, 2 * o, color(i, 0));
    else for (const s of [-1, 1]) row(v, (s * (o + h)) / 2, o - h, color(i, s));
  }
  return out;
}
