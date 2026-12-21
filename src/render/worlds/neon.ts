import * as THREE from 'three';
import { mix, shade, vivid } from '../palette';
import { Burst, Clay, Shape, hash2, land, towerMaterial, type Spark } from '../worldKit';
import type { WorldBuild, WorldDef, WorldLife, WorldMood } from '../worldSite';
import { person, stars } from './props';

/**
 * NEON CITY: the ground in the middle of a city that never goes dark. Towers of lit windows edged in neon, streets
 * shining wet under them, lanes of flying cars over the roof, a train on a rail in the air, and giant screens: your
 * crest in blocks of light, the score as it stands. Score, and the fireworks go up between the towers and every screen
 * and sign flashes your colours.
 */
const CYAN = 0x38f2ff, PINK = 0xff4fd8, VIOLET = 0x9d6bff, YELLOW = 0xffe14a, LIME = 0x7dff6a, ORANGE = 0xff9a3d;
const NEONS = [CYAN, PINK, VIOLET, YELLOW, CYAN, PINK, LIME, ORANGE] as const;
const BODY = [0x27305e, 0x332a62, 0x22365c, 0x3a2f6a, 0x2a2550] as const;
const ROAD = 0x2a2d4a, PAVE = 0x4a4c78;

/** The streets: every 44 m both ways, twelve wide, round the ground's own block. */
const BLOCK = 46;
const road = (v: number) => { const m = ((v % BLOCK) + BLOCK) % BLOCK; return m < 13; };

/** Sprites for the signs, in rows of light. */
const SIGNS: readonly (readonly string[])[] = [
  ['..XX..', '.XXXX.', 'XX..XX', 'XX..XX', '.XXXX.', '..XX..'],
  ['X....X', 'XX..XX', '.XXXX.', '.XXXX.', 'XX..XX', 'X....X'],
  ['..X...', '..XX..', 'XXXXX.', 'XXXXXX', 'XXXXX.', '..XX..'],
  ['.X..X.', 'XXXXXX', 'XXXXXX', 'XXXXXX', '.XXXX.', '..XX..'],
  ['XXXXXX', 'X....X', 'X.XX.X', 'X.XX.X', 'X....X', 'XXXXXX'],
  ['..X...', '.XX...', 'XXXXX.', '..XXXX', '..XX..', '..X...'],
];

function build(w: WorldBuild): WorldLife {
  const { still, live, glow, sky, beam } = w.parts;
  const { site, rng, club } = w;
  // ---- streets and squares
  land(still, 240, 8, () => -0.1, (x, z) => {
    if (Math.max(Math.abs(x) - 90, Math.abs(z + 8) - 74) < 0) return (Math.floor((x + 400) / 8) + Math.floor((z + 400) / 8)) % 2 ? 0x3d3f68 : 0x444672;
    return road(x) || road(z) ? ROAD : PAVE;
  });
  land(still, 460, 20, () => -0.1, () => 0x2a2b4e, undefined, 240);

  // ---- towers: boxes with windows of the shader's own, neon up their edges and round their tops
  const blocks = new Shape();
  const tower = (x: number, z: number, bw: number, bd: number, h: number, i: number) => {
    const c = BODY[i % BODY.length];
    const n = NEONS[i % NEONS.length];
    let y = -0.1;
    const tiers = h > 60 ? 3 : h > 34 ? 2 : 1;
    let ww = bw, dd = bd;
    for (let t = 0; t < tiers; t++) {
      const hh = tiers === 1 ? h : tiers === 2 ? h * [0.66, 0.34][t] : h * [0.52, 0.3, 0.18][t];
      blocks.box(x, y + hh / 2, z, ww, hh, dd, shade(c, 1 + t * 0.12), { top: shade(c, 0.8), skipBottom: true });
      // (A band of light round the top of each tier, and up the two edges nearest the ground.)
      const lit = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number) => glow.box(cx, cy, cz, sx, sy, sz, n);
      const sx = x > 0 ? -1 : 1, sz = z > 0 ? -1 : 1;
      lit(x, y + hh, z + sz * dd / 2, ww + 0.7, 0.7, 0.7);
      lit(x + sx * ww / 2, y + hh, z, 0.7, 0.7, dd + 0.7);
      if (t === 0 || i % 3 === 0) lit(x + sx * ww / 2, y + hh / 2, z + sz * dd / 2, 0.8, hh, 0.8);
      y += hh;
      ww *= 0.72;
      dd *= 0.72;
    }
    if (i % 2) {
      still.box(x, y + h * 0.09, z, 0.7, h * 0.18, 0.7, 0x5a5c88);
      glow.move('blink', { speed: 2.4, phase: i, weight: 0.85, pivot: [x, y + h * 0.18, z] }, () => glow.box(x, y + h * 0.18, z, 1.3, 1.3, 1.3, 0xff4a5a));
    } else if (i % 4 === 0) {
      still.box(x - bw * 0.1, y + 1.6, z, bw * 0.24, 3.2, bd * 0.24, 0x5a5c88);
    }
    // Its light lying in the wet street in front of it, long streaks and short.
    for (let q = 0; q < 3; q++) {
      const dirZ = z > 0 ? -1 : 1;
      const xx = x + (q - 1) * bw * 0.34, z0 = z + dirZ * (bd / 2 + 0.4), l = (9 + (i % 4) * 4) * (q === 1 ? 1.4 : 1);
      if (Math.abs(xx) > 88 || Math.abs(z0 + dirZ * l + 8) > 72) beam.move('pulse', { speed: 1.2 + q * 0.4, phase: i + q, weight: 0.4, pivot: [xx, 0.06, z0] }, () => beam.quad([[xx - 1.3, 0.06, z0], [xx + 1.3, 0.06, z0], [xx + 1.7, 0.06, z0 + dirZ * l], [xx - 1.7, 0.06, z0 + dirZ * l]], n, [0.6, 0.6, 0, 0]));
    }
  };
  const taken: number[] = [];
  let count = 0;
  const lot = (x: number, z: number, h: number) => {
    const bw = 15 + hash2(x, z, 1) * 10, bd = 14 + hash2(x, z, 2) * 9;
    if (!site.clear(x, z, Math.max(bw, bd) / 2 + 6)) return;
    tower(x, z, bw, bd, h, count++);
    taken.push(x, z);
  };
  // Far side in rows, lowest in front; the ends; the near side low close in (the match lens flies over it), tall behind.
  for (let i = -5; i <= 5; i++) {
    const x = i * BLOCK * 0.62 + 6;
    if (!(Math.abs(x + 40) < 16 || Math.abs(x - 34) < 18)) lot(x, -98, 42 + hash2(i, 1, 5) * 26);
    lot(x + 12, -134, 62 + hash2(i, 2, 5) * 46);
    lot(x - 4, -176, 84 + hash2(i, 3, 5) * 66);
    lot(x + 8, -216, 100 + hash2(i, 4, 5) * 70);
  }
  for (const s of [-1, 1]) for (let k = -2; k <= 2; k++) {
    lot(s * 108, k * 27 - 8, 34 + hash2(k, s + 3, 6) * 28);
    lot(s * 146, k * 29 - 2, 56 + hash2(k, s + 5, 6) * 50);
    lot(s * 190, k * 33 + 4, 80 + hash2(k, s + 7, 6) * 60);
  }
  for (let i = -5; i <= 5; i++) {
    lot(i * 27 + 4, 134, 24 + hash2(i, 5, 7) * 18);
    lot(i * 31 - 4, 176, 56 + hash2(i, 6, 7) * 60);
  }

  // ---- the two great screens over the far stand: your crest, and the match's own scoreboard
  const frame = (x: number, y: number, z: number, sw: number, sh: number, c: number) => {
    still.box(x, y / 2 - sh * 0.25, z - 2.6, sw * 0.72, y - sh * 0.5, 6, 0x343866);
    still.box(x, y, z - 1.6, sw + 3, sh + 3, 3, 0x1a1c36);
    for (const s of [-1, 1]) {
      glow.box(x, y + s * (sh / 2 + 1.2), z, sw + 3.4, 0.9, 0.9, c);
      glow.box(x + s * (sw / 2 + 1.2), y, z, 0.9, sh + 3.4, 0.9, c);
    }
  };
  const top = site.far ? 48 : 32;
  const CX = -40, CZ = -94;
  frame(CX, top, CZ, 30, 34, club.shirt === 0xfbfbf4 ? CYAN : mix(club.shirt, 0xffffff, 0.25));
  // The crest, a cube to a pixel, rows of it swelling and fading as a wave of light goes down.
  const PX = 1.08;
  glow.box(CX, top, CZ - 0.05, 30, 34, 0.2, 0x10122a);
  for (let cy = 0; cy < 30; cy++) glow.move('pulse', { speed: 2.6, phase: cy * 0.24, weight: 0.34, pivot: [CX, top + (14.5 - cy) * PX, CZ + 0.5] }, () => {
    for (let cx = 0; cx < 26; cx++) {
      const c = club.crest[cy * 26 + cx];
      if (c < 0) continue;
      let run = 1;
      while (cx + run < 26 && club.crest[cy * 26 + cx + run] === c) run++;
      glow.box(CX + (cx + run / 2 - 13) * PX, top + (14.5 - cy) * PX, CZ + 0.5, run * PX - 0.1, PX - 0.12, 0.7, mix(c, 0xffffff, 0.12));
      cx += run - 1;
    }
  });
  const SX = 34, SW = 48, SH = 15;
  frame(SX, top + 3, CZ, SW, SH, PINK);
  if (w.anchors.board) {
    const m = new THREE.MeshBasicMaterial({ map: w.anchors.board, fog: false });
    const screen = w.own(new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), m));
    screen.position.set(SX, top + 3, CZ + 0.3);
    w.free(screen.geometry);
    w.free(m);
  }
  // Smaller signs on the towers nearest: arrows, hearts, stars in lights.
  for (let i = 0; i < 16; i++) {
    const k = (i * 5) % (taken.length / 2);
    const x = taken[k * 2], z = taken[k * 2 + 1];
    if (Math.hypot(x, z) > 170) continue;
    const s = SIGNS[i % SIGNS.length], c = NEONS[(i * 3 + 1) % NEONS.length];
    const side = Math.abs(x) > 96;
    const y = 15 + (i % 3) * 7;
    const at = () => s.forEach((row, ry) => [...row].forEach((ch, rx) => { if (ch === 'X') glow.box((rx - 2.5) * 1.25, (2.5 - ry) * 1.25, 0, 1.1, 1.1, 0.5, c); }));
    const px = side ? x - Math.sign(x) * 13.4 : x, pz = side ? z : z - Math.sign(z) * 12.8;
    glow.move(i % 3 ? 'pulse' : 'blink', { speed: 1.5 + (i % 4) * 0.5, phase: i, weight: 0.55, pivot: [px, y, pz] }, () => glow.at(px, y, pz, at, side ? -Math.sign(x) * Math.PI / 2 : z > 0 ? Math.PI : 0));
  }

  // ---- a hologram turning over the city: a football of light, a ring round it
  const HX = site.far ? 104 : 96, HZ = -116, HY = site.far ? 92 : 70;
  const ball = new Clay(15, 15, 15).ball(7.5, 7.5, 7.5, 7.3, 7.3, 7.3, 1);
  beam.move('orbit', { speed: 0.5, reach: 0.9, weight: 0, pivot: [HX, HY, HZ] }, () => {
    const s = 2.3;
    for (let x = 0; x < 15; x++) for (let y = 0; y < 15; y++) for (let z = 0; z < 15; z++) {
      if (!ball.filled(x, y, z)) continue;
      if (Math.hypot(x - 7, y - 7, z - 7) < 6.5) continue;
      const a = Math.atan2(z - 7, x - 7), e = Math.asin(Math.max(-1, Math.min(1, (y - 7) / 7.3)));
      const patch = Math.sin(a * 2.5 + 0.4) * Math.cos(e * 2.6) > 0.62 || Math.abs(e) > 1.2;
      beam.box(HX + (x - 7) * s, HY + (y - 7) * s, HZ + (z - 7) * s, s * 0.8, s * 0.8, s * 0.8, patch ? PINK : CYAN, { alpha: patch ? 0.5 : 0.13 });
    }
  });
  beam.move('orbit', { speed: -0.8, pivot: [HX, HY, HZ] }, () => { for (let i = 0; i < 26; i++) { const a = (i / 26) * 6.283; beam.box(HX + Math.cos(a) * 24, HY + Math.sin(a * 2) * 2, HZ + Math.sin(a) * 24, 3.8, 1.1, 1.1, YELLOW, { alpha: 0.7, rotY: -a + Math.PI / 2 }); } });
  still.box(HX, 12, HZ, 20, 24, 20, 0x343866);
  for (let q = 0; q < 4; q++) beam.quad([[HX - 6, 24, HZ + (q - 1.5) * 3], [HX + 6, 24, HZ + (q - 1.5) * 3], [HX + 16, HY - 14, HZ + (q - 1.5) * 8], [HX - 16, HY - 14, HZ + (q - 1.5) * 8]], CYAN, [0.24, 0.24, 0, 0]);

  // ---- flying cars, nose to tail in their lanes, over the roof and past both ends
  const car = (c: number, dir: number) => {
    live.box(0, 0, 0, 5.4, 1.2, 2.5, c, { top: shade(c, 1.15) });
    live.box(-0.5 * dir, 0.95, 0, 2.7, 0.9, 2.1, 0x9fe8ff, { top: shade(c, 1.1) });
    live.box(-2 * dir, 0.85, 1.05, 1.1, 0.7, 0.2, c);
    live.box(-2 * dir, 0.85, -1.05, 1.1, 0.7, 0.2, c);
  };
  const lamps = (dir: number) => {
    glow.box(2.75 * dir, 0.05, 0, 0.2, 0.5, 2, 0xfff6c8);
    glow.box(-2.75 * dir, 0.1, 0, 0.2, 0.45, 2.2, 0xff3a5a);
    glow.box(0, -0.72, 0, 4.4, 0.24, 1.7, dir > 0 ? CYAN : PINK);
  };
  const y1 = site.far ? 34 : 22;
  const LANES: readonly (readonly [number, number, number, number])[] = [[-82, y1, 20, 9], [-88, y1 + 7, -24, 9], [-118, y1 + 26, 30, 8], [114, 24, -21, 7], [122, 32, 26, 7]];
  LANES.forEach(([z, y, v, n], l) => {
    for (let i = 0; i < n; i++) {
      const x = -240 + ((i + hash2(i, l) * 0.55) * 480) / n;
      const c = [vivid(club.shirt), 0xff5a6a, 0xffc93a, vivid(club.shirt2), 0x6fe08a, 0xf2f4ff, 0x9d6bff][(i + l) % 7];
      const dir = Math.sign(v);
      const o = { speed: v, reach: 240, phase: i, weight: 0.05, pivot: [x, y + (i % 3) * 0.7, z] as const };
      live.move('slide', o, () => live.at(x, y + (i % 3) * 0.7, z, () => car(c, dir), 0, 1.25));
      glow.move('slide', o, () => glow.at(x, y + (i % 3) * 0.7, z, () => lamps(dir), 0, 1.25));
    }
  });
  // The sky train: three coaches on a rail along the far side.
  const RY = site.far ? 27.5 : 14;
  for (let x = -230; x < 230; x += 36) still.box(x, RY / 2 - 1, -74, 2, RY - 2, 2, 0x5a5c88);
  still.box(0, RY - 1.6, -74, 470, 1.1, 2.4, 0x6a6ca0);
  glow.box(0, RY - 2.4, -72.8, 470, 0.35, 0.35, VIOLET);
  for (let i = 0; i < 3; i++) {
    const o = { speed: 34, reach: 330, weight: 0, pivot: [-i * 17.5, RY + 1.8, -74] as const };
    live.move('slide', o, () => live.at(-i * 17.5, RY + 1.8, -74, () => { live.box(0, 0, 0, 16.6, 4.4, 4, 0xf2f4ff, { top: club.shirt }); live.box(0, -1.4, 0, 16.7, 0.8, 4.1, club.shirt); }));
    glow.move('slide', o, () => glow.at(-i * 17.5, RY + 1.8, -74, () => { for (let q = -2; q <= 2; q++) glow.box(q * 3.1, 0.5, 2.04, 2.1, 1.5, 0.1, 0xffe9a8); if (i === 0) glow.box(8.4, -0.4, 0, 0.1, 1, 3, 0xfff6c8); }));
  }

  // ---- close in at a small ground: food stalls, neon palms, people with glowing brollies
  const stall = (x: number, z: number, k: number, i: number) => {
    const c = NEONS[i % NEONS.length];
    const rot = Math.atan2(-x, -z);
    still.at(x, -0.1, z, () => glow.at(x, -0.1, z, () => {
      still.box(0, 1, 0, 3.4, 2, 1.8, 0x3a3c6a, { top: 0x6a6ca0 });
      still.box(0, 3.1, -0.3, 3.8, 0.4, 2.6, club.shirt);
      for (const s of [-1, 1]) still.box(s * 1.6, 2.5, 0.8, 0.14, 1.2, 0.14, 0x9a9cc8);
      glow.box(0, 3.5, 1, 3.6, 0.7, 0.2, c);
      glow.box(0, 2.2, 0.1, 2.8, 0.5, 0.5, 0xffd98a);
      for (let q = 0; q < 3; q++) glow.box(-1.2 + q * 1.2, 2.85, 1.1, 0.4, 0.5, 0.4, q % 2 ? 0xff5a5a : ORANGE);
    }, rot, k), rot, k);
  };
  const neonPalm = (x: number, z: number, k: number, i: number) => {
    const c = i % 2 ? PINK : CYAN;
    glow.at(x, -0.1, z, () => {
      for (let q = 0; q < 5; q++) glow.box(Math.sin(q * 0.5) * 0.4, 0.55 + q * 1.1, 0, 0.36, 0.9, 0.36, q % 2 ? YELLOW : ORANGE);
      for (let q = 0; q < 6; q++) {
        const a = (q / 6) * 6.283;
        glow.box(0.4 + Math.cos(a) * 1, 5.9, Math.sin(a) * 1, 1.7, 0.26, 0.4, c, { rotY: -a, rotZ: 0.25 });
        glow.box(0.4 + Math.cos(a) * 2.1, 5.5, Math.sin(a) * 2.1, 1.1, 0.26, 0.34, c, { rotY: -a, rotZ: -0.8 });
      }
    }, i, k);
  };
  const walker = (x: number, y: number, z: number, i: number, rot = Math.atan2(-x, -z), k = 1.1) => {
    live.move('jump', { speed: 6 + (i % 3), phase: i, weight: 0.8, pivot: [x, y, z] }, () => person(live, x, y, z, rot, [0x3a3c7a, club.shirt, 0xf2f4ff, 0x9d6bff][i % 4], 0x23254a, [0xffd0a0, 0xc08050, 0x8c5634][i % 3], i % 2 ? 0x1c1e3a : 0xffe0c0, k, i % 3 === 0));
    if (i % 2) glow.at(x, y, z, () => glow.box(0.1, 1.66, 0.4, 0.5, 0.2, 0.08, NEONS[i % 8]), rot, k);
    if (i % 3 === 1) glow.at(x, y, z, () => { glow.box(0.5, 2.9, 0, 2.2, 0.16, 2.2, NEONS[(i + 2) % 8]); glow.box(0.5, 3.1, 0, 1.2, 0.24, 1.2, NEONS[(i + 2) % 8]); glow.box(0.5, 2, 0, 0.09, 1.7, 0.09, 0xd8daf4); }, rot, k);
  };
  site.belt(5, 3, (x, z, low, row) => {
    const i = Math.floor(rng.next() * 96);
    const q = rng.next();
    if (q < 0.3) stall(x, z, low ? 0.9 : 1.15, i);
    else if (q < 0.55) neonPalm(x, z, low ? 0.62 : 0.9 + row * 0.12, i);
    else if (q < 0.85) walker(x, -0.1, z, i);
    else {
      still.box(x, 2.6, z, 0.3, 5.4, 0.3, 0x5a5c88);
      glow.box(x, low ? 4.6 : 5.6, z, 1.4, 0.6, 1.4, NEONS[i % 8]);
    }
  });
  site.scatter(26, [-100, 100, 56, 112], 8, (x, z, i) => (i % 3 ? walker(x, -0.1, z, i, undefined, 2) : stall(x, z, 1.7, i)));

  // ---- along the boards, and tubes of light along the eaves
  site.verge(3, (x, z, rot, i) => {
    if (i % 3 === 2) walker(x, 0, z, i, rot, 0.72);
    else {
      const c = NEONS[i % 8];
      still.box(x, 0.28, z, 0.9, 0.56, 0.9, 0x2a2c50);
      glow.move('pulse', { speed: 2, phase: i, weight: 0.45, pivot: [x, 1, z] }, () => glow.box(x, 1, z, 0.52, 0.9, 0.52, c));
    }
  });
  site.eaves(5, (x, y, z, rot, i) => glow.move('pulse', { speed: 4, phase: -i * 0.7, weight: 0.8, pivot: [x, y, z] }, () => glow.at(x, y - 0.15, z, () => { glow.box(0, 0, 0, 4.7, 0.3, 0.3, i % 2 ? PINK : CYAN); glow.box(0, -0.55, 0, 4.7, 0.18, 0.3, i % 2 ? CYAN : VIOLET); }, rot)));

  // ---- the sky: a striped sun, a few stars, searchlights
  for (let i = 0; i < 15; i++) {
    const y = -1 + (i / 14) * 2;
    const hw = Math.sqrt(1 - y * y) * 96;
    if (i > 7 || i % 2 === 0) sky.box(-150, 92 + y * 96, -560, hw * 2, i > 7 ? 13.8 : 7, 2, mix(0xff3f9a, 0xffd23a, i / 14));
  }
  stars(sky, 90, [0xffffff, 0xffc4f0, 0xbff4ff], 0.9, 0.35);
  for (let i = 0; i < 5; i++) {
    const x = -160 + i * 84, z = -190 - (i % 2) * 30;
    beam.quad([[x - 1.6, 60, z], [x + 1.6, 60, z], [x + 40 + (i % 3) * 24, 300, z - 40], [x + 10 + (i % 3) * 24, 300, z - 40]], i % 2 ? PINK : CYAN, [0.34, 0.34, 0, 0]);
  }

  // ---- the blocks in their own material, and the fireworks between them
  const lamp = { value: 1 };
  let base = 0.7;
  const mat = towerMaterial(w.clock, lamp);
  const city = w.own(new THREE.Mesh(blocks.build(), mat));
  city.matrixAutoUpdate = false;
  city.frustumCulled = false;
  w.free(city.geometry);
  w.free(mat);
  const works: Spark[] = [];
  const cols = [vivid(club.shirt), vivid(club.shirt2), PINK, YELLOW, CYAN, 0xffffff];
  for (let b = 0; b < 7; b++) {
    const x = [-8, -72, 74, 14, -48, 108, -100][b], y = (site.far ? 78 : 58) + (b % 3) * 13, z = -86 - (b % 2) * 5, d = 0.12 + b * 0.27;
    for (let i = 0; i < 6; i++) works.push({ at: [x, y - 40, z], v: [0, 62 - i * 3, 0], delay: Math.max(0, d - 0.5), life: 0.62, size: 1.5, g: 0, drag: 0.4, color: 0xffe9a8 });
    for (let i = 0; i < 74; i++) {
      const u = 1 - (2 * (i + 0.5)) / 74, a = i * 2.399, r = Math.sqrt(1 - u * u);
      const v = (36 + (b % 3) * 8) * (i % 3 ? 1 : 0.62);
      works.push({ at: [x, y, z], v: [Math.cos(a) * r * v, u * v, Math.sin(a) * r * v], delay: d, life: 1.9 + (i % 4) * 0.2, size: 1.7 + (i % 3) * 0.5, g: 9, drag: 1.5, color: cols[(b + (i % 3 === 0 ? 1 : 0)) % 6] });
    }
  }
  const fire = w.burst(new Burst(works, false));
  return {
    goal: () => fire.fire(),
    update(_dt, t, party) {
      // (The whole city flashes with it.)
      lamp.value = base * (1 + party * (0.35 + 0.35 * Math.sin(t * 9)));
    },
    mood(tod) {
      base = tod === 'day' ? 0.62 : tod === 'sunset' ? 0.72 : 0.8;
      mat.color.setScalar(tod === 'day' ? 0.95 : tod === 'sunset' ? 0.72 : 0.2);
    },
  };
}

const day: WorldMood = {
  skyTop: 0x3a2a9a, skyMid: 0x9a4fd0, skyBottom: 0xff9ac0, fog: 0xa45cc4, near: 170, far: 560, hemi: 0xd8ccff, ground: 0x6a5a9a,
  land: [0.82, 0.8, 1], glow: 1, lawn: [0.52, 0.69, 1.4], stand: [0.92, 0.9, 1.08],
};
export const NEON: WorldDef = {
  sound: 'fireworks',
  moods: {
    day,
    sunset: { ...day, skyTop: 0x2a1a70, skyMid: 0xe04a9a, skyBottom: 0xffb05a, fog: 0xc0487a, land: [0.68, 0.62, 0.9], lawn: [0.59, 0.7, 1.33], stand: [0.9, 0.88, 1.08] },
    night: { ...day, skyTop: 0x080620, skyMid: 0x1c1050, skyBottom: 0x5a2a8a, fog: 0x1e1450, hemi: 0x8a7ae8, ground: 0x2a2050, land: [0.24, 0.24, 0.44], glow: 1.12, lawn: [0.55, 0.76, 1.14] },
  },
  motes: { n: 40, size: [0.09, 0.15], vy: [0.2, 0.7], drift: [0.4, 0.2], wander: 1.4, colors: [0x22c8dc, 0xf048c8, VIOLET, 0xdcb63a], alpha: 0.85, glint: true },
  weather: (k) => (k === 'snow' || k === 'blizzard' ? 'overcast' : k),
  build,
  arrive: { px: 42, py: 52, pz: 158, tx: -2, ty: 46, tz: -74, fov: 46 },
  goalShot: (_gx, s, o) => { o.px = 6 - s * 2; o.py = 26; o.pz = 78; o.tx = 0; o.ty = 44 + s * 2; o.tz = -88; o.fov = 56; },
};
