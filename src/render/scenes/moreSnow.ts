import * as THREE from 'three';
import { bump, clamp01, easeIn, easeOut, lerp, overshoot, ramp, smooth } from '../../game/scenes/core';
import { SNOW as S } from '../../game/scenes/more';
import { VU } from '../characters';
import {
  CREAM, INK, Man, arm, arms, bit, blend, head, hip, idle, lean, legs, newPose, rest, stride, type Bit, type StageLook,
} from '../sceneStage';
import { shade } from '../palette';
import { trimColour } from '../unveilStage';
import { BoxBuilder } from '../voxel';
import type { SceneClub } from './ground';
import { MoreStage, roundBoxes, teamOf, type Lamps } from './moreKit';

/**
 * THE SNOWBALL FIGHT: training is off, there is a foot of snow on it. Two forts, a proper war. The manager walks
 * through the middle of it reading his clipboard. One in the hat, one in the ear, one square in the face, and the whole
 * field goes quiet. He turns round, slowly, all white. He is smiling. And then every one of them notices you.
 */

const DAY: Lamps = { sky: 0xb8dcf6, fog: 0xdcecf8, near: 26, far: 120, hemiSky: 0xf0f7ff, hemiGround: 0xc6d8ec, hemi: 1.75, sun: 0xfff2dc, sunI: 1.95, fill: 0.1, face: 0.35 };
const FORT = 3.05;
const LEFT: readonly [number, number][] = [[-3.35, -1.05], [-3.75, 0.05], [-2.95, 0.95]];
const RIGHT: readonly [number, number][] = [[3.35, -1.05], [3.75, 0.05], [2.95, 0.95]];
/**
 * The splat on the glass: across, up (-1 to 1 over the frame), size (of the frame's half height), and how late it lets go
 * (s). A great lump in the middle, ragged at the edges, drops flung out to the corners.
 */
const SPLATS: readonly (readonly [number, number, number, number])[] = [
  [0.02, 0.05, 1.0, 0.22], [-0.3, 0.12, 0.86, 0.12], [0.32, -0.02, 0.9, 0.3], [-0.12, -0.42, 0.8, 0.02], [0.16, 0.48, 0.78, 0.36], [-0.5, -0.24, 0.66, 0.08], [0.54, 0.3, 0.68, 0.26], [-0.34, 0.58, 0.58, 0.4],
  [0.44, -0.48, 0.62, 0.05], [-0.62, 0.34, 0.46, 0.34], [0.7, -0.14, 0.44, 0.18], [-0.02, 0.82, 0.4, 0.44], [0.06, -0.8, 0.44, 0.0], [-0.74, -0.58, 0.26, 0.5], [0.78, 0.66, 0.24, 0.6], [-0.82, 0.78, 0.2, 0.7],
  [0.86, -0.7, 0.22, 0.45], [-0.9, 0.06, 0.18, 0.62], [0.92, 0.22, 0.16, 0.66], [-0.56, 0.84, 0.16, 0.74], [0.5, 0.86, 0.18, 0.58], [-0.36, -0.86, 0.22, 0.3], [0.62, -0.86, 0.16, 0.5],
];
/** One every so often from each of them, all through the war (seconds in the air, how high it goes). */
const AIR = 0.62;

export class SnowStage extends MoreStage {
  private readonly gang: { m: Man; x: number; z: number; s: number; at: number[]; ball: THREE.Mesh }[] = [];
  private readonly boss_: Man;
  private readonly balls: THREE.Mesh[] = [];
  private readonly throws: { from: [number, number, number]; to: [number, number, number]; t0: number; d: number; up: number }[] = [];
  private readonly board: THREE.Mesh;
  private readonly lumps: THREE.Mesh[] = [];
  private readonly mask_: THREE.Mesh;
  private readonly eyes: THREE.Mesh;
  private readonly smile: THREE.Mesh;
  private readonly big: THREE.Mesh;
  private readonly splat: THREE.Group = new THREE.Group();
  private readonly blobs: THREE.Mesh[] = [];
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();

  constructor(club: SceneClub, look: StageLook) {
    super(look, 'day');
    this.shadowAt(0, -0.4, 6.5);
    const c1 = club.kit.shirt;
    const trim = trimColour(club.kit);
    const W = 0xf6faff, WS = 0xdfeaf6;
    // ---- the training pitch under snow: drifts, a goal with a white bar, cones in white hats, fir trees, a shed
    this.add(this.prop((b) => {
      b.box(0, -0.06, -6, 60, 0.12, 40, W);
      for (let i = 0; i < 26; i++) { const x = -16 + this.rnd() * 32, z = -12 + this.rnd() * 14; b.box(x, 0.012, z, 1.2 + this.rnd() * 2.4, 0.03, 0.6 + this.rnd() * 1.4, i % 2 ? 0xeaf2fb : 0xffffff); }
      for (let i = 0; i < 12; i++) { const k = i / 11; b.box(-0.4 + 0.12 * (i % 2 ? 1 : -1), 0.016, -9 + k * 11, 0.16, 0.02, 0.3, WS); }
      // The two forts.
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) { const z = -1.65 + i * 0.6; const h = 0.72 + 0.14 * (i % 2); b.box(s * (FORT - 0.62 - 0.12 * Math.abs(i - 2.5)), h / 2, z, 0.56, h, 0.58, WS, { top: 0xffffff }); if (i % 2 === 0) b.box(s * (FORT - 0.62 - 0.12 * Math.abs(i - 2.5)), h + 0.09, z, 0.5, 0.2, 0.46, W, { top: 0xffffff }); }
        // A stack of ammunition, and a flag stuck in the wall.
        for (const [dx, y, dz] of [[0, 0.13, 0], [0.24, 0.13, 0.08], [0.1, 0.13, 0.26], [0.11, 0.33, 0.1]] as const) roundBoxes(b, 0.13, 0xffffff, s * (FORT + 0.2 + dx), y, 1.55 + dz, 5);
        b.box(s * (FORT - 0.75), 1.35, -1.95, 0.05, 1.5, 0.05, 0x8a5a36);
        b.box(s * (FORT - 0.75) + 0.36, 1.86, -1.95, 0.7, 0.44, 0.04, s < 0 ? c1 : trim);
      }
      // The goal, up to its ankles.
      for (const s of [-1, 1]) b.box(s * 2.2, 1.1, -8, 0.15, 2.2, 0.15, 0xe8443a);
      b.box(0, 2.25, -8, 4.55, 0.15, 0.15, 0xe8443a); b.box(0, 2.38, -8, 4.6, 0.12, 0.24, 0xffffff);
      for (let i = 0; i < 12; i++) b.box(-2.1 + i * 0.38, 1.1, -8.9, 0.03, 2.2, 0.03, 0xd2dce8);
      for (let i = 0; i < 6; i++) b.box(0, 0.3 + i * 0.36, -8.9, 4.3, 0.03, 0.03, 0xd2dce8);
      for (const [x, z] of [[-1.4, -4.6], [-0.2, -5.0], [1.1, -4.5], [5.4, -3.4], [-5.8, -3.1]] as const) { b.box(x, 0.05, z, 0.4, 0.1, 0.4, 0xff8a2b); b.box(x, 0.22, z, 0.24, 0.26, 0.24, 0xff8a2b); b.box(x, 0.4, z, 0.3, 0.16, 0.3, 0xffffff); }
      // Trees all round, heavy with it.
      for (let i = 0; i < 17; i++) { const x = -20 + i * 2.5 + (i % 2), z = -13.5 - (i % 3) * 2.2, k = 1.25 + 0.25 * (i % 3); fir(b, x, z, k); }
      fir(b, -7.4, -5.6, 1.15); fir(b, 7.8, -6.2, 1.3); fir(b, -8.8, -2.2, 1.0); fir(b, 9.2, -2.6, 1.05);
      // The kit shed, with a light in it.
      b.box(6.0, 1.0, -11, 3.6, 2.0, 2.4, 0xb5653a); b.box(6.0, 2.2, -11, 4.1, 0.36, 2.9, 0xffffff); b.box(5.4, 1.0, -9.78, 0.8, 1.6, 0.06, 0x6e3f24); b.box(6.8, 1.15, -9.78, 0.9, 0.7, 0.06, 0xffe28a);
    }));

    // ---- the two sides in hats and scarves
    const team = teamOf(club, 6);
    team.forEach((p, i) => {
      const s = i % 2 ? 1 : -1;
      const [x, z] = (s < 0 ? LEFT : RIGHT)[i >> 1];
      const m = this.cast(p, club.strip, p.role === 'GK').ready('joy', 'happy', 'shock');
      const hat = [c1, trim, 0x2f7be8, 0xffd23a, 0x3cc15a, 0xff8a2b][i];
      this.wear(m, 'head', (b) => { b.box(0, 9.3 * VU, 0, 10.8 * VU, 2.6 * VU, 10.8 * VU, hat, { top: shade(hat, 1.1) }); b.box(0, 8.2 * VU, 0, 11.4 * VU, 1.2 * VU, 11.4 * VU, CREAM); b.box(0, 11.4 * VU, 0, 3 * VU, 2.2 * VU, 3 * VU, 0xffffff); });
      this.wear(m, 'torso', (b) => { b.box(0, 6.6 * VU, 0, 5.4 * VU, 1.5 * VU, 9.2 * VU, hat); b.box(2.9 * VU, 4.4 * VU, 2.2 * VU, 0.8 * VU, 3.6 * VU, 1.8 * VU, hat); b.box(2.95 * VU, 2.9 * VU, 2.2 * VU, 0.8 * VU, 0.7 * VU, 1.9 * VU, CREAM); });
      // (Each has his own rhythm. One each is kept for the manager, and one each for you.)
      const at = [0.12 + i * 0.13, 0.95 + i * 0.11].filter((q) => q + AIR < S.hit1 + 0.1);
      const ball = this.prop((b) => roundBoxes(b, 0.13, 0xffffff, 0, 0, 0, 5));
      m.hold(ball, true);
      this.gang.push({ m, x, z, s, at, ball });
      for (const t0 of at) this.throws.push({ from: [x - s * 0.3, 1.5, z + 0.1], to: [-s * (FORT - 0.2) + (this.rnd() - 0.5), 0.75 + this.rnd() * 0.6, z + (this.rnd() - 0.5) * 1.4], t0, d: AIR, up: 1.2 + this.rnd() * 0.7 });
    });
    // The three that matter: hat, ear, face.
    const hx = 0.02, hz = -0.55;
    this.throws.push({ from: [-3.1, 1.5, -1.0], to: [hx - 0.36, 1.72, hz], t0: S.hit1 - 0.42, d: 0.42, up: 0.5 });
    this.throws.push({ from: [3.1, 1.5, -1.0], to: [hx + 0.36, 1.45, hz], t0: S.hit2 - 0.42, d: 0.42, up: 0.5 });
    this.throws.push({ from: [2.7, 1.5, 1.2], to: [hx + 0.05, 1.42, hz + 0.42], t0: S.hit3 - 0.4, d: 0.4, up: 0.4 });
    for (let i = 0; i < this.throws.length; i++) this.balls.push(this.add(this.prop((b) => roundBoxes(b, 0.13, 0xffffff, 0, 0, 0, 5))));
    // (And six for you.)
    for (let i = 0; i < 6; i++) this.balls.push(this.add(this.prop((b) => roundBoxes(b, 0.14, 0xffffff, 0, 0, 0, 5))));

    // ---- the manager: a long coat, a woolly hat, and his clipboard
    this.boss_ = this.boss(club, 'happy', 'shock', 'joy', 'worry');
    this.wear(this.boss_, 'torso', (b) => { b.box(0, -0.6 * VU, 0, 5.2 * VU, 4.4 * VU, 9 * VU, 0x4a5168); b.box(0, 6.6 * VU, 0, 5.4 * VU, 1.4 * VU, 9.2 * VU, c1); });
    this.wear(this.boss_, 'head', (b) => { b.box(0, 9.3 * VU, 0, 10.4 * VU, 2.4 * VU, 10.4 * VU, c1, { top: shade(c1, 1.1) }); b.box(0, 8.3 * VU, 0, 11 * VU, 1.0 * VU, 11 * VU, trim); });
    this.board = this.prop((b) => { b.box(0.02, 0.1, 0, 0.04, 0.5, 0.38, 0x9a6a3c); b.box(0.05, 0.1, 0, 0.02, 0.42, 0.32, 0xffffff); b.box(0.06, 0.3, 0, 0.03, 0.06, 0.14, 0x8a8f9c); });
    this.boss_.hold(this.board, false);
    // The snow on him, one lump a hit, and what is left of his face.
    const lump = (build: (b: BoxBuilder) => void): void => { const o = this.wear(this.boss_, 'head', build); o.visible = false; this.lumps.push(o); };
    lump((b) => { b.box(-0.5 * VU, 11.2 * VU, -1.4 * VU, 7.4 * VU, 1.9 * VU, 6.6 * VU, 0xffffff); b.box(0, 12.4 * VU, -1.6 * VU, 4.4 * VU, 1.2 * VU, 3.6 * VU, 0xffffff); b.box(0.5 * VU, 9.4 * VU, 5.4 * VU, 5 * VU, 2.4 * VU, 0.9 * VU, 0xffffff); });
    lump((b) => { b.box(0.4 * VU, 4.8 * VU, -5.0 * VU, 5.4 * VU, 5 * VU, 1.3 * VU, 0xffffff); b.box(0.4 * VU, 4.8 * VU, -5.6 * VU, 3 * VU, 3 * VU, 1 * VU, 0xffffff); b.box(2 * VU, 1.4 * VU, -5 * VU, 2 * VU, 2 * VU, 0.9 * VU, 0xffffff); });
    const P = 0xffffff, Q = 0xe9f2fb;
    this.mask_ = this.mask(this.boss_, [[4.6, 0, 7.4, 6.4, P, 0.25], [4.6, 0, 5.2, 8.8, P, 0.25], [8.3, 1.8, 1.2, 2.2, Q, 0.2], [0.7, -1.6, 1.4, 2, Q, 0.3], [0.2, 1.4, 1.6, 1.4, P, 0.3]]);
    this.eyes = this.mask(this.boss_, [[5.1, -1.55, 2.1, 2.1, 0xf0c49c, 0.42], [5.1, 1.55, 2.1, 2.1, 0xf0c49c, 0.42], [5.1, -1.45, 1.3, 1.2, INK, 0.5], [5.1, 1.45, 1.3, 1.2, INK, 0.5], [5.45, -1.75, 0.5, 0.5, 0xffffff, 0.56], [5.45, 1.15, 0.5, 0.5, 0xffffff, 0.56]]);
    this.smile = this.mask(this.boss_, [[1.9, 0, 0.9, 3.4, 0x3a1620, 0.46], [2.6, -2.0, 0.9, 0.9, 0x3a1620, 0.46], [2.6, 2.0, 0.9, 0.9, 0x3a1620, 0.46], [2.05, 0, 0.45, 3.0, 0xffffff, 0.5]]);
    this.fuse();
    this.big = this.add(this.prop((b) => roundBoxes(b, 0.46, 0xffffff, 0, 0, 0, 9)));

    // ---- what hits the lens: a wall of white, built close up, in lumps that slide off
    const white = [0xffffff, 0xf3f9ff, 0xe3eefa, 0xffffff].map((c) => this.own(new THREE.MeshBasicMaterial({ color: c, fog: false })));
    const shapes = [0, 1, 2].map((k) => { const b = new BoxBuilder(); b.box(0, 0, 0, 0.2, 0.12, 0.004, 0xffffff); b.box(0, 0, 0, 0.13, 0.19, 0.004, 0xffffff); b.box(0.03 * (k - 1), 0.05 * (k - 1), 0, 0.23 - 0.04 * k, 0.05, 0.004, 0xffffff); return this.own(b.build()); });
    for (let i = 0; i < SPLATS.length; i++) {
      const o = new THREE.Mesh(shapes[i % 3], white[i % 4]);
      this.blobs.push(o);
      this.splat.add(o);
    }
    this.add(this.splat);

    // ---- a flurry falling all the while, and a burst wherever one lands
    const bits: Bit[] = [];
    for (let i = 0; i < (this.low ? 50 : 120); i++) bits.push(bit({ t0: -3 + this.rnd() * 9, life: 4.6, x: -7 + this.rnd() * 14, y: 5.4, z: -7 + this.rnd() * 9, vx: 0.25, vy: -1.25, vz: 0, g: 0, size: 0.05 + this.rnd() * 0.04, spin: 1, sway: 0.25, color: 0xffffff, floor: 0.02, stay: true }));
    const burst = (x: number, y: number, z: number, t0: number, n: number, k = 1): void => { for (let i = 0; i < n; i++) bits.push(bit({ t0, life: 0.6 + this.rnd() * 0.3, x, y, z, vx: (this.rnd() - 0.5) * 4 * k, vy: (this.rnd() - 0.2) * 3.4 * k, vz: (this.rnd() - 0.3) * 3 * k, size: 0.06 + this.rnd() * 0.09, color: 0xffffff, floor: 0.03 })); };
    for (const q of this.throws) burst(...q.to, q.t0 + q.d, q.t0 + q.d > S.hit1 - 0.05 ? 16 : 7);
    this.bits(bits);

  }

  protected pose(t: number): void {
    const { a, b, v } = this;
    this.lamps(DAY);
    // ---- the manager: along he comes; hat, ear, face; stock still; and round
    const m = this.boss_;
    const walk = ramp(0, S.hit1 - 0.05, t);
    stride(a, walk * 3.2, 0.3);
    arm(a, false, 1.25, 0, 0.35);
    arm(a, true, 1.35 + 0.06 * Math.sin(t * 20), 0, 0.5);
    head(a, 0.3, 0.1);
    let face = 1.15;
    const k1 = bump(S.hit1, 0.34, t), k2 = bump(S.hit2, 0.34, t), k3 = bump(S.hit3, 0.4, t);
    if (t > S.hit1 - 0.04) {
      rest(b);
      arm(b, false, 0.9, 0.2);
      arm(b, true, 0.7, 0.3);
      head(b, 0.05 + 0.2 * k1 - 0.35 * k3, 0.3 * k1 - 0.35 * k2, 0.5 * k1 - 0.5 * k2);
      lean(b, 0.16 * k1 - 0.3 * k3);
      legs(b, 0.3 * k3, -0.25 * k3, 0.1);
      blend(a, a, b, smooth(S.hit1 - 0.04, S.hit1 + 0.04, t));
      face = lerp(1.15, 0.05, smooth(S.hit1, S.hit3 - 0.06, t));
    }
    if (t > S.hush + 0.3) {
      // Dead still, arms out a little, dripping. Then his head, then the rest of him.
      const q = smooth(S.hush + 0.2, S.hush + 0.4, t);
      rest(b);
      arms(b, 0.35, 0.55);
      head(b, 0, 0.75 * smooth(S.turn - 0.25, S.turn + 0.15, t) * (1 - smooth(S.turn + 0.25, S.grin, t)) - 0.0);
      blend(a, a, b, q);
    }
    const grab = smooth(S.grin + 0.15, S.see, t);
    const thr = smooth(S.wind, S.wind + 0.28, t);
    const let_ = easeOut(S.throw - 0.05, S.throw + 0.1, t);
    if (grab > 0) {
      // Down for a very, very big one.
      const bend = bump(S.grin + 0.1, 0.62, t);
      rest(b);
      // (Up over his head with it, so you can see who is behind it.)
      arms(b, lerp(lerp(1.0, 2.5, grab), lerp(2.9, 1.2, let_), thr), lerp(0.15, 0.42, grab));
      lean(b, 0.75 * bend - 0.28 * thr * (1 - let_) + 0.4 * let_);
      hip(b, -0.12 * bend);
      legs(b, 0.3 * bend, -0.3 * bend, 0.1);
      head(b, 0.1 * bend, 0);
      blend(a, a, b, smooth(S.grin + 0.08, S.grin + 0.24, t));
    }
    m.p.set(a);
    m.put(lerp(-1.9, 0.02, walk), -0.55, face, 0.06 * (k1 + k2 + k3));
    m.face(t < S.hit1 ? null : 'shock');
    m.apply();
    this.board.visible = t < S.hit3 + 0.02;
    this.lumps[0].visible = t >= S.hit1;
    this.lumps[1].visible = t >= S.hit2;
    this.mask_.visible = t >= S.hit3;
    this.eyes.visible = t >= S.hush + 0.55 && !(t > S.turn - 0.3 && t < S.turn - 0.18);
    this.smile.visible = t >= S.grin;
    this.smile.scale.set(1, 1, 0.35 + 0.65 * smooth(S.grin, S.grin + 0.2, t));
    // The big one.
    const roll = smooth(S.grin + 0.3, S.see, t);
    this.big.visible = t > S.grin + 0.3 && t < S.throw;
    if (this.big.visible) {
      this.hands(m, v);
      this.big.position.set(v.x, lerp(v.y + 0.05, v.y + 0.86 + 0.1 * thr, smooth(S.grin + 0.55, S.see, t)), v.z + 0.34 * (1 - smooth(S.grin + 0.4, S.see, t)));
      this.big.scale.setScalar(0.3 + 0.7 * roll);
      this.big.rotation.set(0, t, 0);
    }

    // ---- the two sides: duck, scoop, throw; then nobody did it; then all of them did
    this.gang.forEach(({ m: p, x, z, s, at, ball }, i) => {
      const mf = -s * 1.25;
      idle(a, t, i);
      arm(a, true, 1.0, 0.25);
      let y = 0;
      let fresh = 1;
      for (const t0 of at) {
        const u = t - t0;
        if (u < -0.4 || u > 0.4) continue;
        const wind = smooth(-0.36, -0.08, u), go = easeOut(-0.06, 0.06, u);
        rest(b);
        arm(b, true, lerp(lerp(1.0, 3.6, wind), 1.0, go), 0.3);
        arm(b, false, lerp(1.4 * wind, 0.4, go), 0.4);
        lean(b, lerp(-0.26 * wind, 0.36, go));
        hip(b, 0.04 * wind);
        blend(a, a, b, smooth(-0.4, -0.3, u) * (1 - smooth(0.25, 0.4, u)));
        if (u > -0.02) fresh = 0;
        y = 0.12 * bump(-0.08, 0.22, u);
      }
      // In between, down behind the wall for another.
      const duck = t < S.hit1 ? Math.max(0, Math.sin(t * 5.2 + i * 1.9)) ** 3 * 0.8 : 0;
      if (duck > 0.02) { rest(b); lean(b, 0.55); arms(b, 0.9, 0.05, 0.3); hip(b, -0.14); legs(b, 0.9, -0.5); head(b, -0.2); blend(a, a, b, duck * (fresh ? 1 : 0.4)); }
      const guilt = smooth(S.hush, S.hush + 0.14, t);
      const tease = smooth(S.see - 0.1 + i * 0.04, S.see + 0.22 + i * 0.04, t);
      const thrown = easeOut(S.throw + i * 0.03 - 0.05, S.throw + i * 0.03 + 0.08, t);
      let f = mf;
      let px = x, pz = z;
      if (guilt > 0) {
        // Hands behind backs. Whistling. It was him.
        rest(b);
        if (i % 3 === 0) { arm(b, i % 2 === 0, 1.6, 0.1, 0.0); arm(b, i % 2 !== 0, -0.5, 0.1); }
        else arms(b, i % 3 === 1 ? -0.5 : 2.2, 0.06, i % 3 === 1 ? 0 : 0.4);
        head(b, i % 3 === 2 ? -0.1 : -0.18, i % 3 === 0 ? 0 : 0.35 * s);
        blend(a, a, b, guilt);
        f = lerp(mf, -s * 0.75, guilt);
      }
      if (tease > 0) {
        // They have all just thought of the same thing.
        idle(b, t, i);
        const w2 = smooth(S.wind, S.wind + 0.3, t);
        arm(b, true, lerp(lerp(1.3 + 0.2 * Math.sin(t * 12 + i), 3.5, w2), 1.2, thrown), 0.3);
        arm(b, false, lerp(1.3 * w2, 0.3, thrown), 0.35);
        lean(b, lerp(-0.26 * w2, 0.36, thrown));
        head(b, -0.02, 0);
        blend(a, a, b, tease);
        f = lerp(-s * 0.75, -s * 0.12, tease);
        // (And they have come out from behind the walls to do it.)
        px = lerp(x, s * (1.0 + 0.74 * (i >> 1)), smooth(S.see, S.wind + 0.1, t));
        pz = lerp(z, [0.35, -0.1, 0.75][i >> 1], smooth(S.see, S.wind + 0.1, t));
        const w3 = ramp(S.see, S.wind + 0.1, t);
        if (w3 > 0 && w3 < 1) { stride(b, w3 * 2.4, 0.35); a[20] = b[20]; a[23] = b[23]; }
      }
      const jolly = smooth(S.splat + 0.4, S.splat + 0.7, t);
      if (jolly > 0) {
        rest(b);
        const j = Math.sin(t * 16 + i);
        if (i % 2) { arms(b, 0.95, 0, 0.6); lean(b, 0.14 + 0.1 * j); head(b, -0.2 + 0.1 * j); }
        else { arms(b, 2.5 + 0.2 * j, 0.8); head(b, -0.1); }
        blend(a, a, b, jolly);
        y = 0.18 * Math.abs(Math.sin(t * 7.5 + i)) * jolly * (i % 2 ? 0.3 : 1);
      }
      ball.visible = (fresh === 1 && t < S.hit1 - 0.5) || (tease > 0.2 && t < S.throw + i * 0.03);
      p.p.set(a);
      p.put(px, pz, f, y);
      p.face(guilt > 0.5 && t < S.grin + 0.2 ? 'shock' : t < S.see ? (i % 2 ? 'joy' : 'happy') : 'joy');
      p.apply();
    });

    // ---- everything in the air
    this.throws.forEach((q, i) => {
      const o = this.balls[i];
      const u = (t - q.t0) / q.d;
      o.visible = u > 0 && u < 1;
      if (!o.visible) return;
      o.position.set(lerp(q.from[0], q.to[0], u), lerp(q.from[1], q.to[1], u) + 4 * q.up * u * (1 - u) * 0.5, lerp(q.from[2], q.to[2], u));
      o.rotation.set(t * 9, t * 7, 0);
    });
    const l = this.lens;
    // ---- the lens: across the war; in on the manager; then he, and they, look at you
    const wide = this.aspect > 1.9;
    if (t < S.hit1 - 0.22) {
      const k = smooth(0, S.hit1, t);
      this.look3(lerp(-0.5, 0.1, k), lerp(1.7, 1.55, k), lerp(7.4, 6.4, k), lerp(-0.4, 0, k), 1.15, -0.8, wide ? 36 : 43);
    } else if (t < S.see - 0.12) {
      const k = smooth(S.hit1 - 0.2, S.hush + 0.5, t);
      const k4 = smooth(S.turn, S.grin + 0.1, t);
      this.look3(lerp(0.35, 0.12, k), 1.5, lerp(lerp(4.3, 3.6, k), 3.1, k4), 0.05, lerp(1.22, 1.3, k4), -0.55, wide ? 34 : 40);
      for (const h of [S.hit1, S.hit2, S.hit3]) this.shake(t, h, 0.045);
    } else {
      const k = smooth(S.see - 0.1, S.wind, t);
      this.look3(0.02, lerp(1.35, 1.25, k), lerp(4.9, 5.3, k), 0.02, lerp(1.2, 1.18, k), -0.4, wide ? 35 : 42);
      this.shake(t, S.splat, 0.14);
    }
    // Six of them, coming your way.
    for (let i = 0; i < 6; i++) {
      const o = this.balls[this.throws.length + i];
      const t0 = S.throw + i * 0.03;
      const u = (t - t0) / (S.splat - S.throw - 0.03 * 5 + 0.13);
      o.visible = u > 0 && u < 1;
      if (!o.visible) continue;
      const q = this.gang[i];
      const x0 = q.s * (1.0 + 0.74 * (i >> 1)) - 0.3;
      o.position.set(lerp(x0, l.px + 0.14 * (i - 2.5), u), lerp(1.7, l.py + 0.12 * ((i % 3) - 1), u) + 0.5 * u * (1 - u), lerp([0.35, -0.1, 0.75][i >> 1], l.pz - 0.35, easeIn(0, 1, u)));
      o.rotation.set(t * 8, t * 6, 0);
    }
    // SPLAT: all over the glass; it hangs there, and slides, and there they are behind it, crying with laughter.
    this.splat.visible = t >= S.splat - 0.01;
    if (this.splat.visible) {
      this.splat.position.set(l.px, l.py, l.pz - 0.62);
      // (Square on to the lens, which looks a touch down.)
      this.splat.rotation.x = Math.atan2(l.ty - l.py, l.pz - l.tz);
      const half = 0.62 * Math.tan((l.fov * Math.PI) / 360);
      const hw = half * this.aspect;
      const on = overshoot(S.splat - 0.01, S.splat + 0.1, t, 1.2);
      this.blobs.forEach((o, i) => {
        const [cx, cy, size, late] = SPLATS[i];
        const u = Math.max(0, t - S.wipe - late);
        const s = clamp01(on);
        const k = half * size * 5.2;
        // (Flung out from the middle, a wobble, and then down the glass, slow and then all at once.)
        o.position.set(cx * hw * s, cy * half * s - half * (0.25 * u + 2.6 * u * u) - 0.02 * half * smooth(S.splat + 0.2, S.wipe, t) * (i % 5), 0.0006 * i);
        o.rotation.z = ((i * 1.7) % 0.8) - 0.4 + u * 0.5;
        o.scale.set(s * k * (1 + 0.3 * bump(S.splat, 0.16, t)), s * k * (1 + 0.3 * bump(S.splat, 0.16, t) + 0.5 * Math.min(1, u * 2)), 1);
        o.visible = o.position.y > -half * 2.2;
      });
    }
  }
}

function fir(b: BoxBuilder, x: number, z: number, k: number): void {
  const G = 0x3f7d58;
  b.box(x, 0.4 * k, z, 0.3 * k, 0.8 * k, 0.3 * k, 0x6e4a28);
  for (let i = 0; i < 4; i++) {
    const w = (2.1 - i * 0.5) * k, y = (1.0 + i * 0.72) * k;
    b.box(x, y, z, w, 0.62 * k, w, shade(G, 1 + 0.05 * i));
    b.box(x, y + 0.34 * k, z, w * 0.94, 0.12 * k, w * 0.94, 0xffffff);
  }
  b.box(x, 4.0 * k, z, 0.3 * k, 0.4 * k, 0.3 * k, 0xffffff);
}
