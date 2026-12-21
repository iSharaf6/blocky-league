import * as THREE from 'three';
import { bump, easeIn, easeOut, lerp, overshoot, ramp, smooth } from '../../game/scenes/core';
import { BEACH as E } from '../../game/scenes/more';
import { VU } from '../characters';
import {
  CREAM, GOLD, INK, Man, arm, arms, bit, blend, cheerPose, head, hip, idle, lean, legs, newPose, rest, sit, stride, tip, type Bit, type StageLook,
} from '../sceneStage';
import { SKIN } from '../palette';
import { trimColour } from '../unveilStage';
import type { BoxBuilder } from '../voxel';
import type { SceneClub } from './ground';
import { MoreStage, ballBoxes, teamOf, type Lamps } from './moreKit';

/**
 * PRE SEASON: the whole club at the seaside. Two flip flops for a goal, a perfect volley, and the ball rolls up to a
 * small hole in the sand. Two eyes come out of it. Then a crab does, and the ball is his now: off he goes, sideways,
 * with half a football team behind him. The manager blows his whistle, and his deckchair closes on him like a book.
 */

const SUN: Lamps = { sky: 0x86d6f7, fog: 0xc8effb, near: 40, far: 170, hemiSky: 0xf2fbff, hemiGround: 0xf0d9a0, hemi: 1.75, sun: 0xfff3cf, sunI: 2.6, fill: 0.05, face: 0.3 };
const HOLE = { x: 1.55, z: 0.75 };
const CHAIR = { x: 3.35, z: -0.55, yaw: -0.5 };
const JUG = { x: -0.35, z: -0.9 };

export class BeachStage extends MoreStage {
  private readonly star: Man;
  private readonly chasers: Man[] = [];
  private readonly boss_: Man;
  private readonly ball: THREE.Mesh;
  private readonly crab = new THREE.Group();
  private readonly claws: THREE.Mesh[] = [];
  private readonly legsL: THREE.Mesh[] = [];
  private readonly eyes: THREE.Mesh;
  private readonly frameA: THREE.Mesh;
  private readonly frameB: THREE.Mesh;
  private readonly seat: THREE.Mesh;
  private readonly waves: THREE.Mesh[] = [];
  private readonly parasol: THREE.Mesh;
  private readonly whistle: THREE.Mesh;
  private readonly flat: THREE.Mesh;
  private readonly gull: THREE.Group = new THREE.Group();
  private readonly wings: THREE.Mesh[] = [];
  private readonly a = newPose();
  private readonly b = newPose();

  constructor(club: SceneClub, look: StageLook) {
    super(look, 'day');
    this.shadowAt(0, -0.4, 6.5);
    const c1 = club.kit.shirt;
    const trim = trimColour(club.kit);
    const S = 0xf6dc9c, SD = 0xe9c983;
    // ---- the beach: sand in ripples, the wet edge, a pier a long way off, palms, a hut in the club's stripes
    this.add(this.prop((b) => {
      b.box(0, -0.06, 1, 60, 0.12, 16.6, S);
      for (let i = 0; i < 34; i++) { const x = -12 + this.rnd() * 24, z = -5.5 + this.rnd() * 11; b.box(x, 0.006, z, 0.6 + this.rnd() * 1.4, 0.02, 0.12, i % 2 ? SD : 0xfbe6b0); }
      b.box(0, -0.05, -7.6, 60, 0.1, 1.2, 0xd9b877);
      b.box(0, -0.1, -40, 160, 0.1, 64, 0x35b4d8);
      b.box(0, -0.085, -13, 160, 0.1, 10, 0x4cc8e2);
      // An island, a little boat, clouds.
      b.box(-14, 0.3, -46, 9, 1.0, 4, 0xf0d9a0); b.box(-14, 1.4, -46, 5.5, 1.6, 3, 0x5fbf45);
      b.box(11, 0.3, -34, 3.2, 0.7, 1.3, 0xffffff); b.box(11, 0.05, -34, 2.8, 0.3, 1.2, 0xe8443a); b.box(11, 2.2, -34, 0.12, 3.4, 0.12, 0x8a5a36); b.box(11.8, 2.4, -34, 1.5, 2.4, 0.08, c1); b.box(10.4, 2.2, -34, 0.9, 1.8, 0.08, 0xffffff);
      for (const [x, y, w] of [[-18, 13, 7], [4, 15, 9], [20, 12, 6]] as const) { b.box(x, y, -70, w, 1.4, 1, 0xffffff); b.box(x + 0.6, y + 1.1, -70, w * 0.6, 1.2, 1, 0xffffff); }
      palm(b, -6.4, -3.6, 1.15, 0.3); palm(b, 7.2, -4.2, 1.3, -0.35); palm(b, 5.7, -5.4, 0.95, 0.2);
      // The hut: stripes, a pointed roof, an ice cream on a pole.
      for (let i = 0; i < 6; i++) b.box(-6.05 + i * 0.4 - 1.6, 1.0, -5.2, 0.4, 2.0, 1.7, i % 2 ? CREAM : c1);
      b.box(-6.65, 2.15, -5.2, 2.7, 0.3, 2.0, trim); b.box(-6.65, 2.42, -5.2, 1.9, 0.3, 2.0, trim); b.box(-6.65, 2.68, -5.2, 1.0, 0.26, 2.0, trim);
      // The goal: two surfboards stood in the sand.
      for (const [x, c] of [[-2.55, 0xff6a5a], [-4.75, 0x3cc1c9]] as const) { b.box(x, 0.95, -3.0, 0.46, 1.9, 0.1, c); b.box(x, 2.0, -3.0, 0.3, 0.3, 0.1, c); b.box(x, 1.0, -2.94, 0.1, 2.1, 0.03, 0xffffff); }
      // A towel, a bucket and spade, a sandcastle with a flag, a cool box, flip flops.
      b.box(-0.9, 0.012, 1.35, 1.5, 0.03, 0.8, 0xff8ab8); for (let i = 0; i < 4; i++) b.box(-1.45 + i * 0.37, 0.03, 1.35, 0.16, 0.01, 0.8, 0xffffff);
      b.box(-3.3, 0.2, 0.2, 1.0, 0.4, 0.8, SD); for (const [x, z] of [[-3.7, -0.1], [-2.9, -0.1], [-3.7, 0.5], [-2.9, 0.5]] as const) { b.box(x, 0.36, z, 0.3, 0.7, 0.3, S); b.box(x, 0.76, z, 0.36, 0.1, 0.36, SD); }
      b.box(-3.3, 0.6, 0.2, 0.4, 0.5, 0.4, S); b.box(-3.3, 1.05, 0.2, 0.03, 0.5, 0.03, 0x8a5a36); b.box(-3.16, 1.2, 0.2, 0.26, 0.18, 0.02, c1);
      b.box(4.6, 0.24, -0.9, 0.7, 0.44, 0.5, 0x3a8fe0); b.box(4.6, 0.5, -0.9, 0.74, 0.1, 0.54, 0xffffff);
      for (const z of [0.95, 1.2]) { b.box(-1.95, 0.03, z, 0.32, 0.05, 0.14, 0xffd23a); b.box(-1.88, 0.07, z, 0.1, 0.05, 0.14, 0xe8443a); }
      // The hole.
      b.box(HOLE.x, 0.008, HOLE.z, 0.5, 0.02, 0.4, 0x8a6a3c); b.box(HOLE.x, 0.012, HOLE.z, 0.36, 0.02, 0.28, 0x4a3420);
      for (let i = 0; i < 7; i++) { const a = i * 0.9; b.box(HOLE.x + Math.cos(a) * 0.36, 0.04, HOLE.z + Math.sin(a) * 0.3, 0.14, 0.09, 0.12, SD); }
    }));
    // The sea coming in, three lines of it.
    for (let i = 0; i < 4; i++) this.waves.push(this.add(this.prop((b) => { for (let k = 0; k < 22; k++) b.box(-22 + k * 2.1, 0.02 + 0.02 * (k % 2), 0.12 * Math.sin(k * 1.7 + i), 2.12, 0.09, 0.42, k % 3 ? 0xf6ffff : 0xe0f8ff); }, false)));
    this.parasol = this.add(this.prop((b) => {
      b.box(0, 1.2, 0, 0.08, 2.4, 0.08, 0xf6f4ec);
      for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; b.box(Math.cos(a) * 0.62, 2.28, Math.sin(a) * 0.62, 0.74, 0.12, 0.52, i % 2 ? CREAM : c1, { rotY: -a }); }
      b.box(0, 2.4, 0, 1.0, 0.12, 1.0, c1); b.box(0, 2.52, 0, 0.5, 0.12, 0.5, CREAM); b.box(0, 2.62, 0, 0.14, 0.14, 0.14, GOLD);
    }));
    this.parasol.position.set(CHAIR.x + 0.62, 0, CHAIR.z - 0.75);
    this.parasol.rotation.set(0.1, 0, 0.12);

    // ---- the deckchair: two frames and a sling that go flat together
    const pole = (b: BoxBuilder, c: number): void => { for (const s of [-1, 1]) b.box(s * 0.42, 0.62, 0, 0.07, 1.24, 0.07, c); b.box(0, 1.22, 0, 0.92, 0.07, 0.07, c); b.box(0, 0.05, 0, 0.92, 0.07, 0.07, c); };
    this.frameA = this.add(this.prop((b) => pole(b, 0xb98450)));
    this.frameB = this.add(this.prop((b) => pole(b, 0x9a6a3c)));
    this.seat = this.add(this.prop((b) => { for (let i = 0; i < 6; i++) b.box(-0.35 + i * 0.14, 0.5, 0, 0.142, 1.0, 0.05, i % 2 ? CREAM : c1); }));
    // (What is left of him in it.)
    this.flat = this.add(this.prop((b) => {
      for (const s of [-1, 1]) { b.box(s * 0.42, 0.62, 0, 0.07, 1.24, 0.12, 0xb98450); }
      b.box(0, 1.24, 0, 0.92, 0.08, 0.14, 0xb98450); b.box(0, 0.05, 0, 0.92, 0.08, 0.14, 0x9a6a3c);
      for (let i = 0; i < 6; i++) b.box(-0.35 + i * 0.14, 0.66, 0.02, 0.142, 1.0, 0.1, i % 2 ? CREAM : c1);
    }));

    // ---- a whistle, shades for everybody, and a hanky with a knot at each corner
    this.boss_ = this.boss(club, 'happy', 'shock', 'shout', 'worry');
    this.wear(this.boss_, 'head', (b) => { b.box(0, 9.7 * VU, 0, 9.8 * VU, 1.0 * VU, 9.8 * VU, 0xffffff); for (const x of [-1, 1]) for (const z of [-1, 1]) b.box(x * 4.8 * VU, 10.1 * VU, z * 4.8 * VU, 1.8 * VU, 1.5 * VU, 1.8 * VU, 0xffffff); });
    this.whistle = this.prop((b) => { b.box(5.4 * VU, 1.6 * VU, 0, 1.8 * VU, 1.0 * VU, 1.0 * VU, 0xe8443a); b.box(6.3 * VU, 1.9 * VU, 0, 1.4 * VU, 1.5 * VU, 1.4 * VU, 0xe8443a); });
    this.boss_.rig.head.add(this.whistle);
    const shades = (m: Man, c: number): void => { this.wear(m, 'head', (b) => { for (const s of [-1, 1]) b.box(4.75 * VU, 5.0 * VU, s * 1.75 * VU, 0.7 * VU, 2.2 * VU, 2.9 * VU, INK, { top: c }); b.box(4.8 * VU, 5.9 * VU, 0, 0.7 * VU, 0.7 * VU, 7.2 * VU, c); for (const s of [-1, 1]) b.box(2.2 * VU, 5.9 * VU, s * 4.75 * VU, 5 * VU, 0.6 * VU, 0.5 * VU, c); }); };
    const trunks = [0xff8a2b, 0x3cc1c9, 0xffd23a, 0xff6aa8, 0x7ad13c];
    const team = teamOf(club, this.low ? 4 : 5, false);
    team.forEach((p, i) => {
      const skin = SKIN[p.look.skin % SKIN.length];
      // (Vests and flowery shorts: their own numbers still on their backs.)
      const m = this.cast({ ...p, id: `${p.id}-beach` }, { ...club.kit, pattern: club.kit.pattern === 'sleeves' ? 'plain' : club.kit.pattern, shorts: trunks[i], socks: skin }).ready('joy', 'happy', 'shock');
      if (i !== 1) shades(m, [0xffffff, 0, 0xffd23a, 0xff6aa8, 0x3cc15a][i] || 0xffffff);
      if (i) this.chasers.push(m);
      if (i === 2) this.wear(m, 'torso', (b) => { for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; b.box(Math.cos(a) * 4.0 * VU, 1.2 * VU, Math.sin(a) * 5.4 * VU, 2.6 * VU, 2.4 * VU, 2.9 * VU, k % 2 ? 0xffffff : 0xff5a4a, { rotY: -a }); } });
    });
    this.star = this.beachStar(team.length);
    this.fuse();

    this.ball = this.add(this.prop((b) => ballBoxes(b, 0.17)));
    // ---- the crab
    const R = 0xf2553a, RD = 0xc93a28;
    this.crab.add(this.prop((b) => {
      b.box(0, 0.2, 0, 0.62, 0.2, 0.4, R, { top: 0xff7458 }); b.box(0, 0.2, 0, 0.5, 0.26, 0.46, R, { top: 0xff7458 }); b.box(0, 0.08, 0, 0.44, 0.08, 0.34, 0xffc09a);
      b.box(0, 0.16, 0.236, 0.2, 0.04, 0.01, 0x5a1a14);
      for (const s of [-1, 1]) b.box(s * 0.16, 0.36, 0.1, 0.05, 0.14, 0.05, RD);
    }));
    this.eyes = this.prop((b) => { for (const s of [-1, 1]) { b.box(s * 0.16, 0.5, 0.1, 0.17, 0.17, 0.15, 0xffffff); b.box(s * 0.16 + 0.02, 0.5, 0.18, 0.08, 0.1, 0.02, INK); } });
    this.crab.add(this.eyes);
    for (const s of [-1, 1]) {
      const c = this.prop((b) => { b.box(s * 0.12, 0.05, 0.04, 0.12, 0.26, 0.12, RD); b.box(s * 0.16, 0.24, 0.05, 0.26, 0.16, 0.18, R, { top: 0xff7458 }); b.box(s * 0.08, 0.38, 0.05, 0.09, 0.16, 0.16, R); b.box(s * 0.25, 0.38, 0.05, 0.09, 0.16, 0.16, R); });
      c.position.set(s * 0.3, 0.2, 0.06);
      this.claws.push(c);
      this.crab.add(c);
      for (let i = 0; i < 3; i++) { const g = this.prop((b) => { b.box(s * 0.12, 0.02, 0, 0.22, 0.06, 0.06, RD); b.box(s * 0.22, -0.07, 0, 0.06, 0.18, 0.06, RD); }); g.position.set(s * 0.26, 0.16, -0.12 + i * 0.12); this.legsL.push(g); this.crab.add(g); }
    }
    this.add(this.crab);
    this.gull.add(this.prop((b) => { b.box(0, 0, 0, 0.5, 0.17, 0.2, 0xffffff); b.box(0.28, 0.08, 0, 0.18, 0.17, 0.17, 0xffffff); b.box(0.42, 0.06, 0, 0.14, 0.05, 0.06, 0xffa22e); b.box(0.32, 0.12, 0.088, 0.04, 0.04, 0.01, INK); b.box(-0.3, 0.02, 0, 0.16, 0.06, 0.16, 0xb9c4cc); }));
    for (const s of [-1, 1]) { const w = this.prop((b) => b.box(0, 0, s * 0.32, 0.26, 0.05, 0.6, 0xc4ced6)); w.position.set(0, 0.06, s * 0.08); this.wings.push(w); this.gull.add(w); }
    this.add(this.gull);

    // ---- sand: a puff off the volley, up out of the hole, off every heel, and under the chair
    const bits: Bit[] = [];
    const puff = (t0: number, x: number, z: number, n: number, k = 1): void => { for (let i = 0; i < (this.low ? n >> 1 : n); i++) bits.push(bit({ t0, life: 0.7 + this.rnd() * 0.3, x: x + (this.rnd() - 0.5) * 0.4, y: 0.05, z: z + (this.rnd() - 0.5) * 0.3, vx: (this.rnd() - 0.5) * 2.6 * k, vy: (1 + this.rnd() * 1.8) * k, vz: (this.rnd() - 0.3) * 1.8 * k, g: 5, drag: 1.2, size: 0.045 + this.rnd() * 0.05, color: i % 2 ? 0xfbe6b0 : SD, floor: 0.02 })); };
    puff(E.volley - 0.02, JUG.x + 0.3, JUG.z, 14);
    puff(E.land, HOLE.x - 0.5, HOLE.z - 0.1, 10, 0.7);
    puff(E.peep - 0.04, HOLE.x, HOLE.z, 12, 0.6);
    puff(E.grab - 0.06, HOLE.x, HOLE.z, 14, 0.8);
    for (let i = 0; i < 16; i++) { const t0 = E.run + 0.15 + i * 0.16; puff(t0, this.crabX(t0) - 1.2 - (i % 3) * 0.7, 0.55 + (i % 4) * 0.25, 4, 0.6); }
    puff(E.snap + 0.36, CHAIR.x - 0.3, CHAIR.z + 0.9, 30, 1.0);
    this.bits(bits);
  }

  /** (The first of the team is the one with the ball: the rest are the chasers.) */
  private beachStar(n: number): Man {
    return this.men[this.men.length - n];
  }

  /** Where the crab has got to: off to the right, out of the picture, and round again behind them all. */
  private crabX(t: number): number {
    return HOLE.x + 0.1 + 2.35 * easeIn(E.run, E.run + 0.7, t) + 6.6 * Math.max(0, t - E.run - 0.7);
  }

  protected pose(t: number): void {
    const { a, b } = this;
    this.lamps(SUN);
    this.waves.forEach((w, i) => {
      const u = ((t * 0.32 + i / 4) % 1 + 1) % 1;
      w.position.set(0.6 * Math.sin(i * 2 + t * 0.4), 0.02, lerp(-13.5, -6.7, easeOut(0, 1, u)));
      w.scale.set(1, 1, lerp(0.7, 1.5, u) * (1 - smooth(0.86, 1, u)));
    });
    this.gull.position.set(-9 + t * 2.2, 3.9 + 0.3 * Math.sin(t * 1.3), -5.2);
    this.wings.forEach((w, i) => { w.rotation.x = (i ? -1 : 1) * 0.55 * Math.sin(t * 9); });

    // ---- the ball: knee, knee, head, and away
    const G = 0.62;
    const beat = E.volley - 0.0;
    const B = this.ball;
    const rollEnd = { x: HOLE.x - 0.34, z: HOLE.z + 0.02 };
    const cx = this.crabX(t);
    const second = smooth(E.crabWin - 0.25, E.crabWin, t);
    let juggle = 0;
    if (t < beat) {
      const u = (t / G) % 1;
      juggle = 4 * u * (1 - u);
      B.position.set(JUG.x + 0.28, 0.78 + 0.95 * juggle, JUG.z + 0.42);
      B.rotation.set(t * 5, 0, 0);
    } else if (t < E.land) {
      const u = ramp(beat, E.land, t);
      B.position.set(lerp(JUG.x + 0.3, rollEnd.x - 0.95, u), 0.78 * (1 - u) + 0.17 * u + 4 * 1.05 * u * (1 - u), lerp(JUG.z + 0.42, rollEnd.z, u));
      B.rotation.set(0, 0, -t * 14);
    } else if (t < E.grab) {
      const u = easeOut(E.land, E.peep + 0.1, t);
      B.position.set(lerp(rollEnd.x - 0.95, rollEnd.x, u), 0.17 + 0.34 * bump(E.land, 0.26, t) + 0.1 * bump(E.land + 0.26, 0.16, t), rollEnd.z);
      B.rotation.set(0, 0, -E.land * 14 - 5 * u);
    }

    // ---- the crab: eyes; more eyes; mine; and away
    const peep = overshoot(E.peep, E.peep + 0.18, t, 2);
    const out = overshoot(E.grab - 0.08, E.grab + 0.12, t, 1.6);
    const show = t > E.peep - 0.02;
    this.crab.visible = show;
    const C = this.crab;
    const runK = smooth(E.run, E.run + 0.15, t);
    if (show) {
      const y = lerp(lerp(-0.62, -0.34, peep), 0.02, Math.max(0, out));
      C.position.set(t < E.run ? HOLE.x : cx, y + 0.07 * Math.abs(Math.sin(t * 24)) * runK, HOLE.z);
      C.rotation.set(0, 0.08 * Math.sin(t * 5), 0.06 * Math.sin(t * 24) * runK);
      // (He looks one way, he looks the other, he looks at you.)
      this.eyes.position.x = 0.03 * Math.sign(Math.sin((t - E.peep) * 8)) * (t < E.grab ? 1 : 0);
      this.eyes.scale.set(1, t > E.grab - 0.24 && t < E.grab - 0.16 ? 0.2 : 1, 1);
      this.eyes.position.y = this.eyes.scale.y < 1 ? 0.4 : 0;
    }
    const hug = smooth(E.grab - 0.02, E.grab + 0.14, t);
    this.claws.forEach((c, i) => { const s = i ? 1 : -1; c.rotation.set(0, 0, s * lerp(-0.15, 0.42, hug) + (t < E.grab ? 0 : 0.08 * Math.sin(t * 24))); c.position.y = lerp(0.2, 0.42, hug); });
    this.legsL.forEach((g, i) => { g.rotation.z = 0.5 * Math.sin(t * 34 + i * 1.9) * runK; });
    if (t >= E.grab) {
      const k = smooth(E.grab, E.grab + 0.14, t);
      B.position.set(lerp(rollEnd.x, C.position.x, k), lerp(0.17, C.position.y + 0.84, k), C.position.z + 0.04);
      B.rotation.set(0, 0, -t * 2);
    }
    // Round he comes again at the end, the other way, on top of the ball, one claw up.
    if (second > 0) {
      const u = easeOut(E.crabWin - 0.25, E.crabWin + 0.5, t);
      const x = lerp(6.6, 0.82, u);
      const s = smooth(E.crabWin + 0.45, E.crabWin + 0.65, t);
      const hop = 0.5 * bump(E.crabWin + 0.42, 0.3, t);
      B.position.set(x, lerp(0.92, 0.27, s), 1.35);
      B.scale.setScalar(lerp(1, 1.5, s));
      B.rotation.set(0, 0.4, 3 - x * 2.2);
      C.position.set(x, lerp(0.08 + 0.05 * Math.abs(Math.sin(t * 24)), 0.5, s) + hop, 1.35);
      this.claws.forEach((c, i) => { c.rotation.z = (i ? 1 : -1) * lerp(0.42, i ? -0.35 + 0.35 * Math.sin(t * 9) : -0.2, s); c.position.y = lerp(0.34, 0.42, s); });
    } else B.scale.setScalar(1);

    // ---- the one with the ball: up, up, up, and through it
    const m = this.star;
    const n = Math.floor(t / G);
    if (t < beat + 0.02) {
      const u = (t / G) % 1;
      const tap = Math.max(0, 1 - Math.min(u, 1 - u) * 6);
      idle(a, t, 1);
      legs(a, n % 2 ? 1.3 * tap : 0.05, n % 2 ? 0.05 : 1.3 * tap);
      arms(a, 0.3, 0.75);
      head(a, -0.25 * juggle + 0.05);
    } else {
      const go = easeOut(beat - 0.02, beat + 0.1, t) * (1 - smooth(beat + 0.3, beat + 0.55, t));
      idle(a, t, 1);
      rest(b);
      legs(b, -0.4, 1.7);
      lean(b, -0.3);
      arm(b, false, 1.4, 0.7);
      arm(b, true, -0.8, 0.6);
      blend(a, a, b, go);
      if (t > beat + 0.4) { cheerPose(b, t, 1); blend(a, a, b, smooth(beat + 0.4, beat + 0.6, t) * (1 - smooth(E.grab - 0.1, E.grab + 0.1, t))); }
    }
    this.chase(a, b, m, 0, t, cx, second, JUG.x, JUG.z, 0.5, 0.35 * bump(beat, 0.36, t));

    // ---- the others: a keeper between the surfboards, one with a rubber ring, one with an ice cream
    const home: readonly [number, number, number][] = [[-3.6, -2.4, 0.5], [0.95, -2.2, 0.1], [-1.75, -1.75, 0.45], [2.0, -1.95, -0.3]];
    this.chasers.forEach((p, i) => {
      idle(a, t, i + 2);
      if (i === 0) { arms(a, 1.2, 0.9); legs(a, 0.05, 0.05, 0.2); hip(a, -0.03 + 0.04 * Math.sin(t * 8)); }
      else if (i === 1) { arms(a, 2.4 + 0.15 * Math.sin(t * 8), 0.8); }
      const [x, z, f] = home[i];
      this.chase(a, b, p, i + 1, t, cx, second, x, z, f, 0);
    });

    // ---- the manager: feet up, eyes shut; one eye; the whistle; and the chair
    const c = this.boss_;
    const wake = smooth(E.run + 0.2, E.run + 0.45, t);
    const blow = smooth(E.whistle - 0.25, E.whistle - 0.05, t) * (1 - smooth(E.snap - 0.02, E.snap + 0.04, t));
    const shut = easeIn(E.snap - 0.05, E.snap + 0.07, t);
    sit(a, t, 0, 0);
    tip(a, 0.55 - 0.35 * wake - 0.12 * blow);
    arms(a, lerp(2.6, 1.0, wake), 0.1, lerp(0.5, 0.2, wake));
    legs(a, 1.25, 1.35, 0.08);
    head(a, lerp(0.1, -0.1, wake), 0.2 * wake);
    if (blow > 0) { rest(b); tip(b, 0.02); legs(b, 1.35, 1.35, 0.1); arm(b, true, 1.8, 0, 0.6); arm(b, false, 1.5, 0.25); head(b, -0.18, 0.15); lean(b, 0.12); blend(a, a, b, blow); }
    // Snap: shut with him inside it; and over it goes, on to his front. There is a turtle on the beach.
    const over = easeIn(E.snap + 0.1, E.snap + 0.36, t);
    if (shut > 0) {
      const wig = Math.sin(t * 13);
      rest(b);
      arms(b, 1.7, 0.95);
      legs(b, 0.1, -0.1, 0.05);
      head(b, -0.1, 0, 0.1 * wig);
      blend(a, a, b, shut);
      if (over > 0) {
        const paddle = smooth(E.snap + 0.6, E.snap + 0.8, t);
        rest(b);
        tip(b, -1.5);
        hip(b, -0.19);
        arm(b, true, 2.25 + 0.4 * wig * paddle, 0.9);
        arm(b, false, 2.25 - 0.4 * wig * paddle, 0.9);
        legs(b, 0.35 * wig * paddle - 0.1, -0.35 * wig * paddle - 0.1, 0.2);
        head(b, -1.05, 0.5 + 0.16 * Math.sin(t * 3.1), 0.12 * Math.sin(t * 4.3));
        blend(a, a, b, over);
      }
    }
    const cf = lerp(CHAIR.yaw, -1.02, over);
    const hx = CHAIR.x - 0.15 * over, hz = CHAIR.z + 0.5 * over;
    c.p.set(a);
    c.put(hx, hz, cf, lerp(0.05, 0, over) + 0.12 * bump(E.snap, 0.2, t) + 0.05 * bump(E.snap + 0.38, 0.18, t));
    c.face(t < E.run + 0.3 ? 'happy' : t < E.snap ? 'shout' : t < E.crabWin + 0.9 ? 'shock' : 'worry');
    c.apply();
    this.whistle.visible = blow > 0.6;
    // The chair: open, then not.
    const open = 1 - shut;
    const cs = Math.cos(CHAIR.yaw), sn = Math.sin(CHAIR.yaw);
    const place = (o: THREE.Object3D, back: number, lean_: number, y = 0): void => { o.position.set(CHAIR.x - sn * back, y, CHAIR.z - cs * back); o.rotation.set(0, CHAIR.yaw, 0); o.rotateX(lean_); };
    place(this.frameA, -0.18, -0.62 * open);
    place(this.frameB, 0.42 * open + 0.1, 0.62 * open);
    place(this.seat, 0.2, -0.5 * open, 0.22);
    this.frameA.visible = this.frameB.visible = this.seat.visible = open > 0.02;
    this.flat.visible = open <= 0.02;
    if (this.flat.visible) {
      // (Its foot stays put; its top comes down along his back.)
      const k = lerp(0.3, 0.62, over);
      this.flat.position.set(hx - Math.sin(cf) * k, 0.53 * over + 0.05 * bump(E.snap + 0.38, 0.18, t), hz - Math.cos(cf) * k);
      this.flat.rotation.set(0, cf, 0);
      this.flat.rotateX(1.57 * over);
      this.flat.rotateY(0.05 * Math.sin(t * 13) * smooth(E.snap + 0.6, E.snap + 0.8, t));
    }
    this.parasol.rotation.z = 0.12 + 0.16 * smooth(E.snap + 0.25, E.snap + 0.5, t) + 0.1 * Math.exp(-Math.max(0, t - E.snap) * 3) * Math.sin(t * 20) * (t > E.snap ? 1 : 0);

    // ---- the lens
    const wide = this.aspect > 1.9;
    if (t < E.peep - 0.12) {
      const k = smooth(0, E.peep, t);
      this.look3(lerp(0.0, 0.35, k), lerp(1.7, 1.45, k), lerp(6.9, 5.9, k), lerp(0.15, 0.55, k), lerp(1.35, 1.1, k), -1.0, wide ? 36 : 43);
      this.shake(t, E.volley, 0.03);
    } else if (t < E.run + 0.12) {
      // Down on the sand, eye to eye with him.
      const k = smooth(E.peep - 0.1, E.run, t);
      this.look3(HOLE.x + 0.75, lerp(0.42, 0.5, k), HOLE.z + lerp(2.35, 2.05, k), HOLE.x - 0.12, lerp(0.34, 0.44, k), HOLE.z - 0.1, wide ? 34 : 40);
    } else if (t < E.whistle - 0.3) {
      // Along with the chase.
      const k = smooth(E.run + 0.1, E.run + 0.6, t);
      const x = lerp(HOLE.x + 0.1, cx - 1.35, k);
      this.look3(x + 0.5, lerp(0.8, 1.1, k), lerp(4.3, 6.4, k), x - 0.3, lerp(0.8, 0.95, k), -0.2, wide ? 36 : 43);
    } else if (t < E.crabWin - 0.22) {
      const k = smooth(E.whistle - 0.3, E.snap, t);
      const l = smooth(E.snap + 0.1, E.snap + 0.5, t);
      this.look3(CHAIR.x - lerp(0.75, 1.0, l), lerp(1.2, 1.5, l), CHAIR.z + lerp(lerp(4.0, 3.7, k), 4.1, l), CHAIR.x - lerp(0.05, 0.3, l), lerp(0.98, 0.5, l), CHAIR.z + 0.2, wide ? 34 : 40);
      this.shake(t, E.snap, 0.05);
      this.shake(t, E.snap + 0.37, 0.07);
    } else {
      const k = smooth(E.crabWin - 0.2, E.end, t);
      this.look3(lerp(0.75, 0.85, k), 1.2, lerp(6.9, 6.2, k), lerp(0.75, 0.9, k), lerp(0.92, 0.86, k), 0.2, wide ? 35 : 42);
    }
  }

  /** One of the team once the crab is off with it: a double take, then after him; and at the end, flat out in a heap. */
  private chase(a: Float32Array, b: Float32Array, m: Man, i: number, t: number, cx: number, second: number, x: number, z: number, f: number, y0: number): void {
    const see = smooth(E.grab - 0.05 + i * 0.03, E.grab + 0.14 + i * 0.03, t);
    if (see > 0) { rest(b); arms(b, 2.3, 0.35, 0.3); head(b, 0.05, 0); blend(a, a, b, see); }
    const run = smooth(E.run + 0.05 + i * 0.04, E.run + 0.35 + i * 0.04, t);
    let px = x, pz = z, face = f, y = y0;
    if (see > 0) face = lerp(f, 0.85 * Math.sign(HOLE.x - x || 1), see);
    if (run > 0) {
      stride(b, t * 2.6 + i * 0.37, 0.9);
      arms(b, 1.55 + 0.25 * Math.sin(t * 17 + i), 0.12);
      lean(b, 0.34);
      head(b, -0.15);
      blend(a, a, b, run);
      const tx = cx - 1.2 - i * 0.84, tz = i % 2 ? 0.98 : 0.34;
      const k = smooth(E.run, E.run + 0.75, t);
      px = lerp(x, tx, k);
      pz = lerp(z, tz, k);
      face = lerp(face, Math.PI / 2, run);
      y = 0;
    }
    if (second > 0) {
      // All in a pile by the chair, tongues out: he can have it.
      const px2 = [-0.62, -1.62, -1.12, -2.55, -0.05][i], pz2 = [-0.35, -0.55, -1.45, -0.75, -1.55][i];
      if (i % 2 === 0) { sit(a, t, i, 0.35); arms(a, 0.5, 0.35); head(a, -0.05 + 0.06 * Math.sin(t * 9 + i)); y = 0.0; hip(a, -0.3); }
      else { rest(a); lean(a, 0.62); arms(a, 0.95, 0.05, 0.1); legs(a, 0.12, -0.05, 0.1); head(a, -0.45 + 0.07 * Math.sin(t * 9 + i)); }
      a[24] = 1 + 0.035 * Math.sin(t * 9 + i);
      px = px2;
      pz = pz2;
      face = 0.15 * Math.sign(0.7 - px2);
    }
    m.p.set(a);
    m.put(px, pz, face, y);
    m.at.visible = second > 0 || px < 14;
    m.face(second > 0 ? (i % 2 ? 'shock' : 'happy') : see > 0.5 ? 'shock' : i % 2 ? 'happy' : 'joy');
    m.apply();
  }
}

function palm(b: BoxBuilder, x: number, z: number, k: number, lean_: number): void {
  for (let i = 0; i < 8; i++) b.box(x + lean_ * i * i * 0.022 * k, (0.22 + i * 0.42) * k, z, (0.34 - i * 0.012) * k, 0.44 * k, 0.34 * k, i % 2 ? 0xa87848 : 0x946638);
  const tx = x + lean_ * 1.2 * k, ty = 3.42 * k;
  // (The crown, and seven leaves out of it: each one step after step, every step as tall as the drop to the next, so no piece hangs by itself.)
  b.box(tx, ty + 0.1 * k, z, 0.56 * k, 0.34 * k, 0.56 * k, 0x4aa83c, { top: 0x6ccb54 });
  const N = 6;
  const out = (s: number): number => 0.16 + s * 0.34, high = (s: number): number => 0.2 + 0.11 * s - 0.062 * s * s;
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    for (let s = 0; s < N; s++) {
      const r = (out(s) + out(s + 1)) / 2, y0 = high(s), y1 = high(s + 1), c = s % 2 ? 0x58b944 : 0x4aa83c;
      b.box(tx + Math.cos(a) * r * k, ty + ((y0 + y1) / 2) * k, z + Math.sin(a) * r * k, 0.4 * k, (Math.abs(y1 - y0) + 0.12) * k, (0.5 - s * 0.055) * k, c, { top: s % 2 ? 0x74d05c : 0x66c250, rotY: -a });
    }
  }
  for (const [dx, dz] of [[0.2, 0.15], [-0.16, 0.18]] as const) b.box(tx + dx * k, ty - 0.12 * k, z + dz * k, 0.24 * k, 0.24 * k, 0.24 * k, 0x7a5230);
}
