import * as THREE from 'three';
import { mix, shade } from '../palette';
import { Burst, Clay, Shape, hash2, hills, land, litMaterial, type Spark } from '../worldKit';
import type { WorldBuild, WorldDef, WorldLife, WorldMood } from '../worldSite';
import { flag, person, spot, stars } from './props';

/**
 * MOON BASE: grey dust and craters, white domes with their lights on, rovers going about, Earth huge over the far
 * stand in a black sky full of stars. The fans outside are astronauts, and they bounce. A rocket in your colours stands
 * on its pad behind the ground: when you score it goes.
 */
const DUST = [0xb9bccd, 0xaeb1c4, 0xa3a6bb] as const;
const ROCK = 0x8d90a8;
const WHITE = 0xf4f5fb;
const PANEL = 0x2b3f8c;
const ORANGE = 0xff9a3c;
const CYAN = 0x7fe8ff;
/** The rocket's pad: behind the far stand, clear of it. */
const PAD = { x: 66, z: -118 };

const CRATERS: readonly (readonly [number, number, number])[] = [
  [-134, -34, 19], [-72, -146, 25], [14, -152, 24], [150, -34, 24], [134, 72, 20], [-22, 126, 19], [-150, 78, 28], [74, 122, 20], [186, -136, 36], [-196, -140, 42], [-20, -208, 30], [118, -196, 28],
  [-92, 108, 13], [44, -92, 9], [-44, -88, 10], [126, 116, 14], [-176, 12, 16], [186, 30, 20], [96, -152, 11], [-118, -178, 16],
];
/** How far into the nearest crater a point is: 0 its middle, 1 its rim, 9 none. */
function inCrater(x: number, z: number): { t: number; r: number } {
  let t = 9, r = 0;
  for (const [cx, cz, cr] of CRATERS) {
    const q = Math.hypot(x - cx, z - cz) / cr;
    if (q < t) { t = q; r = cr; }
  }
  return { t, r };
}

/** How far outside the ground's own flat a point is. */
const out = (x: number, z: number) => Math.max(0, Math.hypot(x, z + 10) - 116);
function height(x: number, z: number): number {
  const d = out(x, z);
  const { t, r } = inCrater(x, z);
  const bowl = t < 1.4 ? (t < 0.76 ? -r * 0.24 : (1 - Math.abs(t - 1) / 0.4) * r * 0.22) : 0;
  if (d <= 0) return Math.round(bowl / 1.1) * 1.1 - 0.1;
  const k = Math.min(1, d / 50);
  const y = bowl + k * (hills(x, z, 62) * 10 + hills(x, z, 21, 3) * 3 - 3.5) + Math.max(0, d - 90) * 0.16 * (0.4 + hills(x, z, 48, 9) * 1.4);
  if (Math.hypot(x - PAD.x, z - PAD.z) < 22) return -0.1;
  return Math.max(-11, Math.round(y / 1.1) * 1.1) - 0.1;
}

/** Earth, 30 voxels across: seas, land, ice and cloud, its night side falling into the dark. */
function earth(): Clay {
  const N = 30, C = N / 2;
  const g = new Clay(N, N, N);
  return g.ball(C, C, C, C - 0.2, C - 0.2, C - 0.2, (x, y, z) => {
    const a = hills(x * 9 + z * 5, y * 9 + 40, 46, 21) * 0.62 + hills(x * 9 + 90, y * 9 + z * 7, 24, 22) * 0.38;
    const lat = Math.abs(y - C) / C;
    const cl = hills(x * 8 + y * 3, z * 8 + y * 11, 30, 33);
    let c = a > 0.53 ? (a > 0.62 ? 0x4aa84a : 0x6ccf55) : a > 0.5 ? 0xf0dc9a : 0x2f7fe6;
    if (lat > 0.86) c = 0xffffff;
    else if (cl > 0.66) c = 0xf4fbff;
    // (Lit from the left, towards the lens: a soft dark limb the other side.)
    const lit = ((C - x) * 0.55 + (y - C) * 0.35 + (z - C) * 0.75) / C;
    return mix(c, 0x0b1436, Math.max(0, Math.min(0.86, 0.34 - lit * 0.85)));
  });
}

/** The rocket, 38 cells tall: white, banded in the club's colours, a window, four fins. */
function rocketClay(shirt: number, shirt2: number): Clay {
  const g = new Clay(17, 39, 17);
  const C = 8.5;
  for (let y = 3; y < 39; y++) {
    const r = y < 24 ? 4.4 : 4.4 * Math.sqrt(Math.max(0, 1 - ((y - 24) / 15) ** 2));
    const c = y >= 31 ? shirt : y >= 22 && y <= 23 ? shirt2 : y >= 7 && y <= 10 ? shirt : y === 11 ? shirt2 : WHITE;
    for (let x = 0; x < 17; x++) for (let z = 0; z < 17; z++) if (Math.hypot(x + 0.5 - C, z + 0.5 - C) <= r) g.set(x, y, z, c);
  }
  for (let y = 0; y < 3; y++) for (let x = 0; x < 17; x++) for (let z = 0; z < 17; z++) if (Math.hypot(x + 0.5 - C, z + 0.5 - C) <= 2.6 + (2 - y) * 0.5) g.set(x, y, z, 0x4a4f66);
  for (let i = 0; i < 4; i++) for (let y = 1; y < 14; y++) for (let d = 4; d < Math.min(9, 9.6 - (y - 4) * 0.5); d++) {
    const [x, z] = [[C + d, C], [C - 1 - d, C], [C, C + d], [C, C - 1 - d]][i];
    for (let w = -1; w < 1; w++) g.set(Math.floor(i < 2 ? x : x + w), y, Math.floor(i < 2 ? z + w : z), shirt);
  }
  // Its round window, a ring round it, looking at the ground.
  for (let x = 6; x <= 10; x++) for (let y = 16; y <= 20; y++) {
    const d = Math.hypot(x - 8, y - 18);
    if (d < 2.6) g.set(x, y, 12, d < 1.5 ? 0x6fd8ff : 0x8a90a8);
  }
  return g;
}

function build(w: WorldBuild): WorldLife {
  const { still, live, glow, sky } = w.parts;
  const { site, rng, club } = w;
  const H = (x: number, z: number) => height(Math.floor(x / 8) * 8 + 4, Math.floor(z / 8) * 8 + 4);
  land(still, 240, 8, height, (x, z, y) => {
    const q = hash2(Math.floor(x / 12), Math.floor(z / 12), 2);
    const { t } = inCrater(x, z);
    const deep = t < 0.8 ? 0.72 : t < 1.2 ? 1.1 : y < -1.5 ? 0.82 : 1;
    return shade(DUST[q > 0.7 ? 2 : q > 0.35 ? 1 : 0], deep * (out(x, z) <= 0 && Math.floor(z / 8) % 2 ? 0.965 : 1));
  }, (_x, _z, y) => shade(ROCK, y > 12 ? 1.16 : 1.04));
  land(still, 420, 20, (x, z) => Math.round(((Math.hypot(x, z) - 200) * 0.16 * (0.3 + hills(x, z, 90, 7) * 1.5) + 2) / 3) * 3, () => DUST[2], () => shade(ROCK, 0.94), 240);

  // ---- the sky: stars, Earth over the far stand, a ringed planet, a sun with its glare
  stars(sky, 420, [0xffffff, 0xffffff, 0xbfd8ff, 0xffe9b0, 0xffc4e0]);
  sky.at(150, 126, -560, () => sky.clay(earth(), 11.4, [15, 15, 15]), -0.26, 1, 0.12);
  sky.at(-330, 190, -440, () => {
    sky.clay(new Clay(10, 10, 10).ball(5, 5, 5, 4.9, 4.9, 4.9, (_x, y) => (y % 3 ? 0xf0b070 : 0xd98a56)), 4.4, [5, 5, 5]);
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      sky.box(Math.cos(a) * 37, 0, Math.sin(a) * 37, 9.8, 1, 9.8, i % 2 ? 0xffe0a8 : 0xe8c08a, { rotY: -a });
    }
  }, 0, 1, 0.42, 0.3);
  spot(sky, 2.5, 0.62, 600, 34, 0xffffff);
  spot(sky, 2.5, 0.62, 603, 52, 0x8fa8e8);
  spot(sky, 2.5, 0.62, 604, 190, 0x24305e, 5);
  spot(sky, 2.5, 0.62, 604, 5, 0x24305e, 130);
  // A station going over, blinking.
  sky.move('orbit', { speed: 0.045, pivot: [0, 170, 0] }, () => sky.at(300, 170, 0, () => {
    sky.box(0, 0, 0, 5, 5, 16, 0xdfe4f4);
    for (const s of [-1, 1]) for (const k of [0, 1]) sky.box(0, 0, s * (14 + k * 9), 13, 0.8, 7.6, 0x3f63d8);
  }));

  // ---- the base: domes with lit windows, tubes between them, tanks, a dish, solar panels
  const dome = (x: number, z: number, r: number, trim: number) => {
    const y = H(x, z);
    const c = Math.max(6, Math.round(r));
    const g = new Clay(c * 2, c, c * 2).ball(c, 0, c, c, c, c, (_x, yy) => (yy === Math.floor(c * 0.62) ? trim : yy % 4 === 3 ? 0xd9dcea : WHITE));
    still.at(x, y, z, () => still.clay(g, r / c, [c, 0, c]));
    still.box(x, y + 0.4, z, r * 2.16, 0.9, r * 2.16, 0x9a9fb8);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      glow.box(x + Math.cos(a) * r * 0.965, y + r * 0.26, z + Math.sin(a) * r * 0.965, 0.5, r * 0.17, r * 0.25, i % 3 ? 0xffc765 : CYAN, { rotY: -a });
    }
    // (An airlock, its lamp on.)
    still.box(x + r * 0.2, y + r * 0.2, z + r * 1.05, r * 0.5, r * 0.42, r * 0.5, trim);
    glow.box(x + r * 0.2, y + r * 0.18, z + r * 1.31, r * 0.26, r * 0.26, 0.1, CYAN);
  };
  const DOMES: readonly (readonly [number, number, number])[] = [[-116, -78, 15], [-140, -92, 9], [-98, -100, 8], [-28, -112, 14], [4, -100, 8], [118, -90, 13], [136, -72, 8], [-126, 26, 12], [-112, 46, 7], [128, 18, 12], [-52, 116, 10], [24, 126, 12], [92, 88, 9]];
  DOMES.forEach(([x, z, r], i) => { if (site.clear(x, z, r)) dome(x, z, r, i % 3 === 0 ? club.shirt : i % 3 === 1 ? ORANGE : club.shirt2); });
  const tube = (ax: number, az: number, bx: number, bz: number) => {
    const l = Math.hypot(bx - ax, bz - az);
    still.at((ax + bx) / 2, H((ax + bx) / 2, (az + bz) / 2), (az + bz) / 2, () => {
      still.box(0, 1.7, 0, l, 2.6, 2.8, 0xe2e5f0, { top: WHITE });
      for (let t = -l / 2 + 2; t < l / 2; t += 4) still.box(t, 1.7, 0, 0.7, 3, 3.2, 0xa4a9c0);
    }, -Math.atan2(bz - az, bx - ax));
  };
  tube(-116, -78, -140, -92);
  tube(-116, -78, -98, -100);
  tube(-28, -112, 4, -100);
  tube(118, -90, 136, -72);
  tube(-126, 26, -112, 46);
  site.scatter(12, [-170, 170, -190, -76], 15, (x, z, i) => {
    const y = H(x, z);
    if (Math.hypot(x - PAD.x, z - PAD.z) < 30) return;
    if (i % 4 === 3) {
      // A dish on a mast, listening round the sky.
      still.box(x, y + 4, z, 0.8, 8, 0.8, 0xc3c7d8);
      live.move('orbit', { speed: 0.3, phase: i, pivot: [x, y + 8.6, z] }, () => live.at(x, y + 8.6, z, () => {
        live.box(0, 0, 0, 5.6, 5.6, 0.5, WHITE);
        live.box(0, 0, 0.5, 3.6, 3.6, 0.5, 0xd4d8e6);
        live.box(0, 0, 1.6, 0.3, 0.3, 2.4, ORANGE);
      }, 0, 1, -0.6));
    } else for (let k = 0; k < 3; k++) {
      still.box(x + k * 5 - 5, y + 1.2, z, 0.3, 2.4, 0.3, 0x9a9fb8);
      still.box(x + k * 5 - 5, y + 2.7, z, 4.4, 0.25, 3.4, WHITE, { top: PANEL, rotX: 0.5 });
    }
  });

  // ---- rocks, close in where a side of the ground has no stand, and further out
  const rock = (x: number, y: number, z: number, s: number, i: number) => {
    const c = [0x9598ae, 0x888ba2, 0xa6a9bd][i % 3];
    still.box(x, y + s * 0.4, z, s * 1.5, s * 0.9, s * 1.2, c, { rotY: i, top: shade(c, 1.12) });
    still.box(x + s * 0.3, y + s * 0.95, z, s * 0.8, s * 0.6, s * 0.7, shade(c, 1.06), { rotY: i * 1.7, top: shade(c, 1.2) });
  };
  const fan = (x: number, y: number, z: number, i: number, rot = Math.atan2(-x, -z), k = 1.25) => {
    const c = i % 2 ? club.shirt : club.shirt2;
    live.move('jump', { speed: 2.2 + (i % 5) * 0.2, phase: i * 1.3, weight: 2.4, pivot: [x, y, z] }, () => person(live, x, y, z, rot, i % 3 ? WHITE : c, 0xd5d8e4, WHITE, ORANGE, k, i % 4 === 0));
    if (i % 3) live.move('jump', { speed: 2.2 + (i % 5) * 0.2, phase: i * 1.3, weight: 2.4, pivot: [x, y, z] }, () => live.at(x, y, z, () => live.box(0, 1.05, -0.32, 0.6, 0.7, 0.3, c), rot, k));
  };
  site.belt(4.4, 3, (x, z, low, row) => {
    const i = Math.floor(rng.next() * 90);
    const q = rng.next();
    if (q < 0.34) fan(x, -0.1, z, i);
    else if (q < 0.78) rock(x, -0.1, z, (low ? 0.9 : 1.2) + rng.next() * (low ? 1 : 1.6 + row), i);
    else if (q < 0.88) flag(live, x, -0.1, z, low ? 4 : 6.5, 2.6, 1.6, club.shirt, club.shirt2, 0, i);
    else {
      still.box(x, 1, z, 1.7, 2.2, 1.7, WHITE, { top: 0xdfe3f0 });
      glow.move('pulse', { speed: 3, phase: i, weight: 0.8, pivot: [x, 2.5, z] }, () => glow.box(x, 2.5, z, 0.7, 0.7, 0.7, i % 2 ? CYAN : ORANGE));
    }
  });
  site.scatter(46, [-190, 190, -190, 170], 11, (x, z, i) => rock(x, H(x, z), z, 1.4 + rng.next() * 3.6, i));
  site.scatter(26, [-118, 118, -104, 82], 9, (x, z, i) => fan(x, H(x, z), z, i, undefined, 2.3));

  // ---- the strip behind the boards, and lamps along the eaves
  site.verge(5.2, (x, z, rot, i) => {
    if (i % 4 === 0) still.at(x, 0, z, () => { still.box(0, 0.5, 0, 0.9, 1.1, 0.9, WHITE); }, rot);
    if (i % 4 === 0) glow.move('pulse', { speed: 2.4, phase: i, weight: 0.6, pivot: [x, 1.35, z] }, () => glow.box(x, 1.35, z, 0.6, 0.6, 0.6, i % 8 ? CYAN : ORANGE));
    else if (i % 4 === 2) fan(x, 0, z, i, rot);
    else rock(x, 0, z, 0.55 + (i % 3) * 0.16, i);
  });
  site.eaves(6, (x, y, z, rot, i) => {
    still.at(x, y, z, () => still.box(0, -0.18, 0, 5.9, 0.36, 0.5, 0xd4d8e6), rot);
    glow.move('pulse', { speed: 2, phase: i * 0.7, weight: 0.5, pivot: [x, y - 0.5, z] }, () => glow.at(x, y - 0.5, z, () => glow.box(0, 0, 0, 1.6, 0.34, 0.4, i % 2 ? CYAN : 0xffffff), rot));
  });

  // ---- rovers round the ground, and two on their own errands
  const rover = (r: number, y: number, phase: number, speed: number, c: number) => live.move('orbit', { speed, phase, pivot: [0, y, -10] }, () => live.at(r, y, -10, () => {
    live.box(0, 1.5, 0, 2.8, 1, 5, WHITE, { top: 0xdfe3f0 });
    live.box(0, 2.5, -0.8, 2.4, 1.2, 2.2, c, { top: shade(c, 1.12) });
    live.box(0, 2.55, -1.95, 2, 0.8, 0.12, CYAN);
    live.box(0.9, 3.9, 1.6, 0.12, 2.4, 0.12, 0xc3c7d8);
    for (const sx of [-1, 1]) for (const k of [-1.7, 0, 1.7]) live.box(sx * 1.6, 0.75, k, 0.6, 1.5, 1.3, 0x4a4f66);
  }));
  rover(109, -0.1, 0.4, 0.06, club.shirt);
  rover(113, -0.1, 3.3, 0.06, ORANGE);
  rover(109, -0.1, 4.9, 0.06, club.shirt2);

  // ---- the rocket on its pad
  still.box(PAD.x, 0.3, PAD.z, 30, 1, 30, 0x7f84a0, { top: 0x9296b0 });
  still.box(PAD.x, 0.95, PAD.z, 20, 0.5, 20, 0x5c6180, { top: 0x6b7090 });
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    glow.move('pulse', { speed: 5, phase: -i * 0.52, weight: 0.85, pivot: [PAD.x + Math.cos(a) * 13, 1.2, PAD.z + Math.sin(a) * 13] }, () => glow.box(PAD.x + Math.cos(a) * 13, 1.2, PAD.z + Math.sin(a) * 13, 1.2, 0.8, 1.2, i % 2 ? ORANGE : 0xffffff));
  }
  const TX = PAD.x + 13;
  for (const [dx, dz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) still.box(TX + dx, 22, PAD.z + dz, 0.7, 44, 0.7, 0xd8412f);
  for (let y = 3; y < 44; y += 5) {
    still.box(TX, y, PAD.z, 5, 0.6, 5, 0xe8614a);
    still.box(TX, y + 2.5, PAD.z + 2, 5.6, 0.45, 0.45, WHITE, { rotZ: 0.75 });
  }
  for (const y of [15, 29]) still.box(TX - 5.4, y, PAD.z, 7, 0.9, 1.6, 0xe8614a);
  glow.move('blink', { speed: 3, weight: 0.9, pivot: [TX, 45, PAD.z] }, () => glow.box(TX, 45, PAD.z, 1.4, 1.4, 1.4, 0xff4a3a));

  const rs = new Shape();
  rs.clay(rocketClay(club.shirt, club.shirt2), 1);
  const fs = new Shape(true);
  for (const [r, h, c] of [[2.6, 13, 0xff7a1a], [1.8, 17, 0xffc23a], [1, 10, 0xffffff]] as const) for (let k = 0; k < 5; k++) {
    const t = k / 5;
    fs.move('bob', { speed: 38 + k * 9, phase: k * 2, weight: 0.5, pivot: [0, -h * t - h * 0.1, 0] }, () => fs.box(0, -h * t - h * 0.1, 0, r * 2 * (1 - t * 0.75), h * 0.22, r * 2 * (1 - t * 0.75), c));
  }
  const body = litMaterial(w.clock, false);
  const rocket = w.own(new THREE.Mesh(rs.build(), body));
  const fire = new THREE.Mesh(fs.build(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
  rocket.add(fire);
  rocket.position.set(PAD.x, 1.2, PAD.z);
  rocket.frustumCulled = fire.frustumCulled = false;
  fire.visible = false;
  for (const m of [rocket, fire]) {
    w.free(m.geometry);
    w.free(m.material as THREE.Material);
  }
  const sparks: Spark[] = [];
  for (let i = 0; i < 250; i++) {
    const a = (i / 250) * Math.PI * 2 * 7;
    const o = 9 + (i % 7) * 2.9;
    // (Rolling out over the ground, and boiling up over the roof of the stand.)
    sparks.push({ at: [Math.cos(a) * 3, 0.5, Math.sin(a) * 3], v: [Math.cos(a) * o, i % 3 ? 16 + (i % 8) * 5 : 2 + (i % 5) * 2, Math.sin(a) * o], delay: 0.05 + (i % 25) * 0.05, life: 2.2 + (i % 5) * 0.4, size: 2.6 + (i % 4) * 1.35, g: -0.5, drag: 0.95, color: i % 5 === 0 ? 0xffa63a : [0xf4f5fb, 0xd3d6e4, 0xb4b8cc][i % 3] });
  }
  const smoke = w.burst(new Burst(sparks));
  // (Its flight: -1 on the pad; counting down on its flame, then up and away; back down after a while.)
  let t = -1;
  return {
    goal() {
      if (t >= 0 && t < 14) return;
      t = 0;
      smoke.fire(PAD.x, 1, PAD.z);
    },
    update(dt) {
      if (t < 0) return;
      t += dt;
      // Up: a shudder on the pad, then faster and faster, tipping over a little as it goes.
      if (t < 12) {
        const u = Math.max(0, t - 0.2);
        const y = 15 * u * u + 11 * u;
        const shake = t < 0.45 ? Math.sin(t * 90) * 0.24 : 0;
        rocket.position.set(PAD.x + shake + u * u * 0.5, 1.2 + y, PAD.z - u * u * 0.4);
        rocket.rotation.z = -Math.min(0.14, u * 0.03);
        fire.visible = t > 0.1;
        fire.scale.setScalar(t < 0.35 ? 0.5 + t : 1.3);
        rocket.visible = y < 520;
      } else if (t < 17) {
        // Home again on its tail, while nobody is looking.
        const u = (17 - t) / 5;
        rocket.visible = true;
        rocket.rotation.z = 0;
        rocket.position.set(PAD.x, 1.2 + 150 * u * u, PAD.z);
        fire.visible = u > 0.06;
        fire.scale.setScalar(0.5);
      } else {
        t = -1;
        fire.visible = false;
        rocket.position.set(PAD.x, 1.2, PAD.z);
      }
    },
    mood(_tod, g) {
      body.color.setScalar(g > 1.05 ? 0.8 : 1);
    },
  };
}

const day: WorldMood = {
  skyTop: 0x04050f, skyMid: 0x0d1332, skyBottom: 0x2a3a78, fog: 0x2b3563, near: 170, far: 520, hemi: 0xe4e8ff, ground: 0x9a9db4,
  land: [1.12, 1.12, 1.16], glow: 1, lawn: [0.52, 0.68, 2.04], stand: [0.95, 0.96, 1.04],
};
export const MOON: WorldDef = {
  sound: 'rocket',
  moods: {
    day,
    sunset: { ...day, skyTop: 0x0a0618, skyMid: 0x3a1650, skyBottom: 0xd0605a, fog: 0x6e3a62, land: [0.9, 0.92, 1.14], lawn: [0.65, 0.68, 1.29], stand: [0.95, 0.95, 1.05] },
    night: { ...day, skyTop: 0x020309, skyMid: 0x080c24, skyBottom: 0x141f4c, fog: 0x101838, hemi: 0x6a7cc8, land: [0.22, 0.25, 0.42], glow: 1.12, lawn: [0.62, 0.78, 1.87] },
  },
  motes: { n: 44, size: [0.1, 0.2], vy: [0.12, 0.5], drift: [0.35, 0.1], wander: 1.2, colors: [0xaab0cc, 0x9aa2c4, 0xb4b8cc], alpha: 0.55 },
  weather: () => 'clear',
  build,
  arrive: { px: -112, py: 52, pz: 150, tx: 14, ty: 42, tz: -70, fov: 42 },
  goalShot: (_gx, s, o) => { o.px = -22; o.py = 27; o.pz = 74; o.tx = 40 + s; o.ty = 36 + s * s * 7; o.tz = -90; o.fov = 46; },
};
