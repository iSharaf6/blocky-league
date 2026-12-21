import { mix, shade, vivid } from './palette';
import type { DecorAnchors } from './stadiumStyle';
import { hash2, type Shape } from './worldKit';
import { BOARD_END, BOARD_FAR, type WorldBuild } from './worldSite';
import { HALF_L, HALF_W } from '../sim/constants';

/**
 * A WORLD's own dressing of the ground's inside (render/worlds.ts), where the match lens looks: along the top of the
 * boards, on the big screen, and VISITORS among the fans, half as tall again as anybody round them, who start the wave.
 * All of it goes into the meshes a world already has: more triangles (TRIM_TRIS at most), never another draw.
 */
export const TRIM_TRIS = 6500;

const CYAN = 0x38f2ff, PINK = 0xff4fd8;

/** Places along the top of the boards the lens sees: the far side, and behind the two goals (`rot` faces the pitch). */
function rail(a: DecorAnchors, gap: number, fn: (x: number, z: number, rot: number, i: number, len: number) => void): void {
  if (a.level < 1) return;
  let i = 0;
  const run = (half: number, put: (t: number, len: number) => void): void => {
    const n = Math.round((half * 2) / gap), len = (half * 2) / n;
    for (let k = 0; k < n; k++) put(-half + (k + 0.5) * len, len);
  };
  run(HALF_L + 3, (t, len) => fn(t, -BOARD_FAR, 0, i++, len));
  for (const s of [-1, 1]) run(HALF_W + 1, (t, len) => fn(s * BOARD_END, t, s < 0 ? Math.PI / 2 : -Math.PI / 2, i++, len));
}
/** The boards' top (m). */
const TOP = 0.95;

type Guest = (s: Shape, arm: (side: number, y: number, fn: (x: number) => void) => void, shirt: number, shirt2: number, i: number) => void;

/** Who comes to watch: feet on (0, 0, 0), looking along +z, about 1.8 m before they are made big. */
const GUESTS: { readonly [world: string]: Guest } = {
  worldmoon(s, arm, shirt) {
    const W = 0xeef0f8, G = 0xb9bed2;
    s.box(0, 0.9, 0, 0.78, 0.8, 0.5, W); s.box(0, 0.95, -0.34, 0.6, 0.66, 0.24, G); s.box(0, 0.95, 0.27, 0.4, 0.26, 0.06, shirt);
    s.box(0, 1.66, 0, 0.86, 0.8, 0.8, W); s.box(0, 1.66, 0.4, 0.62, 0.46, 0.08, 0xffa63a);
    arm(1, 1.2, (x) => s.box(x, -0.32, 0, 0.26, 0.7, 0.3, W));
    arm(-1, 1.2, (x) => s.box(x, -0.32, 0, 0.26, 0.7, 0.3, W));
  },
  worldreef(s, arm, shirt) {
    const R = 0xf4552f, D = 0xd23c1f;
    s.box(0, 0.86, 0, 1.3, 0.66, 0.7, R, { top: 0xff7a52 }); s.box(0, 0.6, 0.2, 1, 0.3, 0.4, 0xffa06a);
    for (const q of [-1, 1]) { s.box(q * 0.26, 1.4, 0.2, 0.1, 0.42, 0.1, D); s.box(q * 0.26, 1.66, 0.22, 0.28, 0.28, 0.24, 0xf6f3ea); s.box(q * 0.26, 1.65, 0.36, 0.13, 0.16, 0.03, 0x1c1a24); }
    s.box(0, 1.24, -0.05, 0.6, 0.16, 0.5, shirt);
    for (const q of [-1, 1]) arm(q, 0.95, (x) => { s.box(x + q * 0.2, -0.3, 0, 0.2, 0.5, 0.2, D); s.box(x + q * 0.2, -0.78, 0, 0.5, 0.52, 0.4, R); });
  },
  worldcandy(s, arm, _shirt, _shirt2, i) {
    const c = [0xff4a6a, 0xffb52e, 0x5fcf4a, 0xa06af4, 0xff8a34][i % 5], h = mix(c, 0xffffff, 0.36);
    s.box(0, 0.8, 0, 0.92, 0.9, 0.66, c, { top: h }); s.box(0, 0.76, 0.35, 0.56, 0.6, 0.06, h);
    s.box(0, 1.6, 0, 0.92, 0.76, 0.74, c, { top: h }); s.box(0, 1.46, 0.4, 0.42, 0.28, 0.12, h);
    for (const q of [-1, 1]) { s.box(q * 0.36, 2.08, 0, 0.34, 0.32, 0.26, c, { top: h }); s.box(q * 0.24, 1.7, 0.38, 0.13, 0.17, 0.04, 0x3a2030); arm(q, 1.14, (x) => s.box(x, -0.26, 0, 0.32, 0.6, 0.32, c)); }
  },
  worlddino(s, arm, shirt, _shirt2, i) {
    const c = [0x54b356, 0x4a9ad0, 0xe08a3a][i % 3], d = shade(c, 0.8);
    s.box(0, 0.84, 0, 0.8, 0.9, 0.7, c); s.box(0, 0.8, 0.36, 0.52, 0.66, 0.06, 0xf0e2a0);
    s.box(0, 1.76, 0.08, 0.86, 0.72, 0.8, c, { top: d }); s.box(0, 1.6, 0.58, 0.72, 0.4, 0.34, mix(c, 0xffffff, 0.16));
    for (const q of [-1, 1]) { s.box(q * 0.44, 1.9, 0.24, 0.06, 0.28, 0.24, 0xfaf6e6); s.box(q * 0.46, 1.88, 0.3, 0.06, 0.18, 0.12, 0x1c1a24); arm(q, 1.16, (x) => s.box(x, -0.2, 0.1, 0.2, 0.46, 0.24, d)); }
    s.box(0, 1.34, 0.04, 0.96, 0.24, 0.84, shirt); s.box(0.26, 1.06, 0.42, 0.24, 0.44, 0.1, shirt);
    s.box(0, 2.18, -0.06, 0.14, 0.24, 0.5, 0xffc23a);
  },
  worldcastle(s, arm, shirt, shirt2, i) {
    const M = 0xd4dae6, D = 0xa4acbe;
    s.box(-0.2, 0.88, 0, 0.4, 0.84, 0.5, shirt); s.box(0.2, 0.88, 0, 0.4, 0.84, 0.5, shirt2);
    s.box(0, 1.68, 0, 0.8, 0.78, 0.78, M, { top: 0xd6dbe4 }); s.box(0, 1.7, 0.4, 0.62, 0.12, 0.06, 0x2a2e3a); s.box(0, 1.5, 0.4, 0.1, 0.34, 0.06, D);
    s.box(0, 2.26, -0.08, 0.18, 0.4, 0.62, i % 2 ? shirt2 : shirt);
    for (const q of [-1, 1]) arm(q, 1.22, (x) => { s.box(x, -0.3, 0, 0.26, 0.66, 0.32, D); s.box(x, 0, 0, 0.36, 0.22, 0.42, M); });
  },
  worldneon(s, arm, shirt, _shirt2, i) {
    const B = [0xd8dcf4, 0xb48cf0, 0x7fd0ea][i % 3], D = 0x2c2e58, L = i % 2 ? CYAN : PINK;
    s.box(0, 0.88, 0, 0.84, 0.8, 0.6, B, { top: mix(B, 0xffffff, 0.2) }); s.box(0, 0.96, 0.32, 0.44, 0.3, 0.05, L); s.box(0, 0.6, 0.32, 0.5, 0.1, 0.05, shirt);
    s.box(0, 1.4, 0, 0.3, 0.16, 0.3, D);
    s.box(0, 1.76, 0, 0.94, 0.6, 0.74, B, { top: mix(B, 0xffffff, 0.2) }); s.box(0, 1.76, 0.38, 0.72, 0.34, 0.05, D);
    for (const q of [-1, 1]) { s.box(q * 0.18, 1.78, 0.42, 0.16, 0.18, 0.04, L); arm(q, 1.2, (x) => { s.box(x, -0.3, 0, 0.2, 0.62, 0.24, D); s.box(x, -0.66, 0, 0.3, 0.2, 0.32, L); }); }
    s.box(0, 2.24, 0, 0.08, 0.36, 0.08, D); s.box(0, 2.46, 0, 0.2, 0.2, 0.2, L);
  },
};
const BIG = 1.42;

/**
 * They sit where fans sat: the seats they fill (and the one in front) are emptied. A visitor's wave runs along the
 * stand, the next one up as the last goes down.
 */
function visitors(world: string, w: WorldBuild): void {
  const { live } = w.parts;
  const a = w.anchors;
  const guest = GUESTS[world];
  const spots: { x: number; y: number; z: number; rot: number; ph: number; i: number }[] = [];
  let i = 0;
  const { stepD, stepH, standZ } = a;
  const standX = a.standX ?? HALF_L + 6.2;
  const at = (side: 'far' | 'left' | 'right', t: number, row: number): void => {
    const d = (side === 'far' ? standZ : standX) + (row + 0.42) * stepD;
    const y = 0.9 + row * stepH;
    if (side === 'far') spots.push({ x: t, y, z: -d, rot: 0, ph: -t * 0.11, i: i++ });
    else spots.push({ x: side === 'left' ? -d : d, y, z: t, rot: side === 'left' ? Math.PI / 2 : -Math.PI / 2, ph: t * 0.11 + 2, i: i++ });
  };
  if (a.far) for (let t = -a.far.span + 4.5; t < a.far.span - 3; t += 8.6) {
    const x = t + (hash2(Math.round(t), 1, 51) - 0.5) * 3;
    if (a.bannerX.some((b) => Math.abs(b - x) < 6.4)) continue;
    at('far', x, 1 + (i % 3));
  }
  for (const side of ['left', 'right'] as const) {
    const s = a[side];
    if (s) for (const t of [-25, -15.5, 14, 24]) if (Math.abs(t) < s.span - 2) at(side, t + (hash2(t, 2, 52) - 0.5) * 2, 2 + (i % 2) * 2);
  }
  for (const q of spots) live.at(q.x, q.y, q.z, () => {
    const m = { speed: 0.92, phase: q.ph, reach: 0.5, pivot: [0, 0, 0] as const };
    live.move('wave', { ...m, weight: 0 }, () => guest(live, () => { /* (arms below) */ }, w.club.shirt, w.club.shirt2, q.i));
    // (The arms again, each about its own shoulder: the first time round they were left out.)
    const only = armsOnly(live);
    guest(only, (side, y, fn) => live.move('wave', { ...m, weight: -side * 2.75, pivot: [side * 0.5, y, 0] }, () => live.at(side * 0.5, y, 0, () => { only.on = true; fn(0); only.on = false; })), w.club.shirt, w.club.shirt2, q.i);
  }, q.rot, BIG);
  empty(a, spots);
}
/** The same shape, drawing only while `on`: a guest is painted once for its body and once for its arms. */
function armsOnly(s: Shape): Shape & { on: boolean } {
  const o = Object.create(s) as Shape & { on: boolean };
  o.on = false;
  o.box = function box(this: Shape & { on: boolean }, ...q: Parameters<Shape['box']>) { if (o.on) s.box(...q); return o; };
  return o;
}

/** Nobody sits where a visitor does: those fans' places are folded away (as the seats mosaic does, render/stadiumStyle.ts). */
function empty(a: DecorAnchors, spots: readonly { x: number; y: number; z: number; rot: number }[]): void {
  for (const im of a.crowd) {
    const m = im.instanceMatrix.array as Float32Array;
    let any = false;
    for (let j = 0; j < im.count; j++) {
      const o = j * 16;
      for (const q of spots) {
        const dx = Math.abs(m[o + 12] - q.x), dz = Math.abs(m[o + 14] - q.z);
        const along = q.rot === 0 ? dx : dz, deep = q.rot === 0 ? dz : dx;
        if (along > 1.05 || deep > 0.95) continue;
        m.fill(0, o, o + 11);
        any = true;
        break;
      }
    }
    if (any) im.instanceMatrix.needsUpdate = true;
  }
}

/** Along the top of the boards. */
const RAILS: { readonly [world: string]: (w: WorldBuild) => void } = {
  worldmoon({ parts: { still, glow }, anchors }) {
    rail(anchors, 6.4, (x, z, rot, i, len) => still.at(x, TOP, z, () => {
      still.box(0, 0.06, 0, len, 0.12, 0.34, 0xc2c7da, { top: 0xd8dcea });
      if (i % 2) {
        still.box(len * 0.2, 0.32, 0, 0.7, 0.4, 0.34, 0x8d90a8, { rotY: i }); still.box(len * 0.2 + 0.4, 0.22, 0, 0.44, 0.22, 0.3, 0xa6a9bd, { rotY: i * 2 });
      } else {
        still.box(0, 0.34, 0, 0.12, 0.44, 0.12, 0x8a90a8);
        glow.at(x, TOP, z, () => glow.move('pulse', { speed: 2.4, phase: i * 0.9, weight: 0.6, pivot: [0, 0.66, 0] }, () => glow.box(0, 0.66, 0, 0.42, 0.24, 0.3, i % 4 ? 0x7fe8ff : 0xff9a3c)), rot);
      }
    }, rot));
  },
  worldreef({ parts: { still, live }, anchors }) {
    const C = [0xff5f7e, 0xff9a3d, 0xb45cf0, 0xffd447, 0xff7ac8, 0x3fd8c0];
    rail(anchors, 3.2, (x, z, rot, i) => {
      const c = C[i % 6], q = i % 4;
      still.at(x + (rot ? 0 : hash2(i, 1, 53) - 0.5), TOP, z, () => {
        if (q === 0) for (const [dx, h] of [[-0.24, 0.5], [0, 0.78], [0.26, 0.42]] as const) still.box(dx, h / 2, 0, 0.16, h, 0.18, c, { top: mix(c, 0xffffff, 0.45) });
        else if (q === 1) { for (let k = 0; k < 5; k++) { const a = (k / 5) * 6.283 + 0.3; still.box(Math.cos(a) * 0.24, 0.28 + Math.sin(a) * 0.24 - 0.3, 0.16, 0.26, 0.2, 0.1, c, { rotZ: a }); } }
        else if (q === 2) { still.box(0, 0.18, 0, 0.74, 0.36, 0.34, c); still.box(0, 0.42, 0, 0.44, 0.16, 0.28, mix(c, 0xffffff, 0.25)); }
      }, rot);
      if (q === 3) for (let k = 0; k < 3; k++) live.move('sway', { speed: 1, phase: i + k, weight: (_x, y) => y * 0.22, pivot: [x, TOP, z] }, () => live.at(x, TOP, z, () => live.box((k - 1) * 0.28, 0.42 + k * 0.08, 0, 0.14, 0.86 + k * 0.16, 0.12, k % 2 ? 0x3fb36c : 0x55bf5e), rot));
    });
  },
  worldcandy({ parts: { still }, anchors }) {
    rail(anchors, 2.6, (x, z, rot, i, len) => still.at(x, TOP, z, () => {
      // Pink icing over the edge, running down in drips, a sweet stuck in it here and there.
      still.box(0, 0.07, 0, len, 0.2, 0.42, 0xff9ccb, { top: 0xffbcdc });
      const l = 0.16 + hash2(i, 1, 54) * 0.26;
      still.box(-len * 0.22, -l / 2, 0.17, 0.5, l, 0.1, 0xff9ccb);
      if (i % 2) still.box(len * 0.2, -0.09, 0.17, 0.4, 0.18, 0.1, 0xff9ccb);
      if (i % 3 === 0) { const c = [0xffc52e, 0x3fc6f0, 0x9b5cf0, 0x5ccc4a, 0xff8a2b][(i / 3) % 5]; still.box(len * 0.12, 0.34, 0, 0.56, 0.36, 0.42, c, { top: mix(c, 0xffffff, 0.4) }); }
    }, rot));
  },
  worlddino({ parts: { still, live }, anchors }) {
    const L = [0x3f9a3a, 0x55b142, 0x2f8640, 0x78c24a];
    rail(anchors, 2.7, (x, z, rot, i, len) => {
      still.at(x, TOP, z, () => {
        still.box(0, 0.06, 0, len, 0.2, 0.36, L[i % 4], { top: L[(i + 3) % 4] });
        still.box(-len * 0.25, -0.12, 0.16, 0.42, 0.36, 0.12, L[(i + 1) % 4]);
        if (i % 3 === 0) { const c = [0xff5f8a, 0xffa03a, 0xc86af0][(i / 3) % 3]; still.box(len * 0.2, 0.3, 0.06, 0.4, 0.28, 0.34, c); still.box(len * 0.2, 0.46, 0.06, 0.16, 0.1, 0.16, 0xffe27a); }
        if (i % 9 === 4) { still.box(0, 0.32, 0, 0.8, 0.26, 0.4, 0x9a6b40); for (const q of [-1, 1]) still.box(q * 0.17, 0.55, 0, 0.28, 0.36, 0.28, q < 0 ? 0xf4ead0 : 0xc8ecd8); }
      }, rot);
      if (i % 2) for (const q of [-1, 1]) live.move('sway', { speed: 1.4, phase: i, weight: (_x, y) => y * 0.16, pivot: [x, TOP, z] }, () => live.at(x, TOP, z, () => live.box(q * 0.26, 0.4, 0, 0.18, 0.66, 0.14, L[(i + 2) % 4], { rotZ: -q * 0.5 }), rot));
    });
  },
  worldcastle({ parts: { still }, anchors }) {
    // The boards are its curtain wall: battlements all along it.
    rail(anchors, 1.7, (x, z, rot, i, len) => still.at(x, TOP, z, () => {
      const c = [0xc9c3b6, 0xb9b2a3, 0xd4cec0][Math.floor(hash2(i, 2, 55) * 3)];
      if (i % 2) still.box(0, 0.06, 0, len, 0.14, 0.44, 0xaea797);
      still.box(0, 0.28, 0, len * 0.52, 0.56, 0.44, c, { top: 0xe2ddd0 });
    }, rot));
  },
  worldneon({ parts: { still, glow }, anchors }) {
    rail(anchors, 3.4, (x, z, rot, i, len) => {
      still.at(x, TOP, z, () => still.box(0, 0.05, 0, len, 0.12, 0.34, 0x2a2c50), rot);
      glow.at(x, TOP, z, () => {
        glow.move('pulse', { speed: 5, phase: -i * 0.6, weight: 0.62, pivot: [0, 0.18, 0] }, () => glow.box(0, 0.18, 0.06, len * 0.94, 0.12, 0.12, PINK));
        glow.move('pulse', { speed: 5, phase: -i * 0.6 + 3, weight: 0.62, pivot: [0, 0.4, 0] }, () => glow.box(0, 0.38, 0.06, len * 0.94, 0.12, 0.12, CYAN));
      }, rot);
    });
  },
};

/** Round the big screen's face (it looks down the pitch from the right). */
function screenFrame(world: string, w: WorldBuild): void {
  const q = w.anchors.screen;
  if (!q) return;
  const { still, glow } = w.parts;
  const s = world === 'worldneon' ? glow : still;
  const [c, d] = ({ worldmoon: [0xd8dcea, 0xff9a3c], worldreef: [0xff7a6a, 0xffd447], worldcandy: [0xff9ccb, 0xfffaf4], worlddino: [0x55b142, 0x9a6b40], worldcastle: [0xc9c3b6, 0xaea797], worldneon: [PINK, CYAN] } as { [k: string]: [number, number] })[world];
  s.at(q.x + 0.1, q.y, q.z, () => {
    const W = q.w + 1.6, H = q.h + 1.6;
    for (const k of [-1, 1]) { s.box(0, k * (H / 2 - 0.3), 0, 0.9, 0.7, W, k > 0 ? c : d); s.box(0, 0, k * (W / 2 - 0.3), 0.9, H - 1.2, 0.7, c); }
    // What sits along the top of it.
    for (let i = 0; i < 9; i++) {
      const z = -W / 2 + 1 + (i * (W - 2)) / 8;
      if (world === 'worldcastle') s.box(0, H / 2 + 0.5, z, 1, 1.1, 1, c);
      else if (world === 'worldcandy') s.box(0.02, -H / 2 - 0.2 - (i % 3) * 0.3, z, 0.8, 0.8 + (i % 3) * 0.5, 0.9, c);
      else if (world === 'worldreef') { const h = 0.9 + hash2(i, 4, 56) * 1.4; s.box(0, H / 2 + h / 2, z, 0.5, h, 0.6, [0xff5f7e, 0xb45cf0, 0x3fd8c0][i % 3]); }
      else if (world === 'worlddino') s.box(-0.1, H / 2 - (i % 2) * 0.6, z, 1, 0.8 + (i % 3) * 0.7, 1.1, [0x3f9a3a, 0x78c24a, 0x2f8640][i % 3]);
      else if (i % 2 === 0) glow.at(q.x, q.y, q.z, () => glow.box(0, H / 2 + 0.3, z, 0.7, 0.4, 0.9, i % 4 ? d : c));
    }
  });
}

/** Neon City's: your crest, made of light, over the front of the main stand. */
function holograms(w: WorldBuild): void {
  const { beam, glow } = w.parts;
  const a = w.anchors;
  if (!a.far) return;
  const px = 0.15;
  for (const x of a.far.span > 40 ? [-37, -17, 9, 32] : [-14, 14]) {
    const z = -(a.standZ + 0.9);
    const y = 3.4;
    beam.move('bob', { speed: 1.3, phase: x, weight: 0.16, pivot: [x, y, z] }, () => beam.at(x, y, z, () => {
      // Line art: every edge between two of its colours (26 x 30 cells) drawn bright, what is inside only just there.
      const at = (r: number, c: number) => (r < 0 || c < 0 || r > 29 || c > 25 ? -1 : w.club.crest[r * 26 + c]);
      const kind = (r: number, c: number) => (at(r, c) < 0 ? 0 : at(r, c) !== at(r - 1, c) || at(r, c) !== at(r + 1, c) || at(r, c) !== at(r, c - 1) || at(r, c) !== at(r, c + 1) ? 2 : 1);
      for (let r = 0; r < 30; r++) for (let c = 0; c < 26;) {
        const k = kind(r, c), v = at(r, c);
        let n = 1;
        while (c + n < 26 && kind(r, c + n) === k && (k !== 1 || at(r, c + n) === v)) n++;
        if (k) {
          const al = k === 2 ? 0.85 : 0.16;
          const x0 = (c - 13) * px, x1 = (c + n - 13) * px, y0 = (29 - r) * px;
          beam.quad([[x0, y0, 0], [x1, y0, 0], [x1, y0 + px, 0], [x0, y0 + px, 0]], k === 2 ? (r < 15 ? CYAN : mix(CYAN, PINK, (r - 15) / 15)) : vivid(v), [al, al, al, al]);
        }
        c += n;
      }
      // The light it stands in.
      beam.quad([[-0.5, -1.7, 0], [0.5, -1.7, 0], [2.2, 0, 0], [-2.2, 0, 0]], CYAN, [0.5, 0.5, 0.05, 0.05]);
    }));
    glow.box(x, y - 1.9, z + 0.2, 1.3, 0.24, 0.5, CYAN);
  }
}

/** All of it for `world`, into the meshes it already has. */
export function dressInside(world: string, w: WorldBuild): void {
  RAILS[world]?.(w);
  if (GUESTS[world]) visitors(world, w);
  screenFrame(world, w);
  if (world === 'worldneon') holograms(w);
}
