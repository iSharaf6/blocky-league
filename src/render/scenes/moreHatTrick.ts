import * as THREE from 'three';
import { bump, easeOut, lerp, overshoot, ramp, smooth } from '../../game/scenes/core';
import { HAT as H } from '../../game/scenes/more';
import type { PlayerDef } from '../../sim/types';
import { VU } from '../characters';
import {
  CREAM, FanLine, GOLD, INK, Man, arm, arms, blend, fitText, head, hip, idle, lean, legs, newPose, person, rest, stride, tip, type StageLook,
} from '../sceneStage';
import { SKIN, shade } from '../palette';
import { SHIRT_W, trimColour } from '../unveilStage';
import type { SceneClub } from './ground';
import { MoreStage, ballBoxes, roomBoxes, type Lamps } from './moreKit';
import { crestOnto, shirtBack, surname } from './paint';

/**
 * THE HAT TRICK BALL: he scored three, so the ball is his. He looks left, he looks right, and it goes up his shirt; he
 * strolls past the referee with a stomach he did not have at half time. In the dressing room everybody signs it. And
 * that night it is tucked up in bed beside him, on its own pillow, and he scores a fourth in his sleep.
 *
 * Three little sets a long way apart (the touchline, the dressing room, his bedroom), and the lens cuts between them.
 */

const B = 60, C = 120;
const DAY: Lamps = { sky: 0x8ed2f5, fog: 0xd8f1ff, near: 60, far: 260, hemiSky: 0xe2efff, hemiGround: 0x8aa86c, hemi: 1.55, sun: 0xfff3dc, sunI: 2.5, fill: 0.1, face: 0.35 };
const ROOM: Lamps = { sky: 0x2a2f42, fog: 0x2a2f42, near: 60, far: 200, hemiSky: 0xfffaf0, hemiGround: 0xc4b8a8, hemi: 2.0, sun: 0xfff6e6, sunI: 1.9, fill: 0.5, face: 0.35 };
const NIGHT: Lamps = { sky: 0x141d42, fog: 0x141d42, near: 60, far: 200, hemiSky: 0x9fb2f2, hemiGround: 0x4a4478, hemi: 1.75, sun: 0xd4e0ff, sunI: 1.9, fill: 0.5, face: 0.75 };

const BED = { x: C, z: -0.55, y: 0.52 };

export class HatTrickStage extends MoreStage {
  private readonly him: Man;
  private readonly ref: Man;
  private readonly mates: Man[] = [];
  private readonly fans: FanLine;
  private readonly ball: THREE.Mesh;
  private readonly belly: THREE.Mesh;
  private readonly ink: THREE.Mesh;
  private readonly inkAt: number[] = [];
  private readonly pens: THREE.Mesh[] = [];
  private readonly blanket: THREE.Mesh;
  private readonly bump_: THREE.Mesh;
  private readonly zeds: THREE.Mesh[] = [];
  private readonly teddy: THREE.Mesh;
  private readonly dream: THREE.Mesh;
  private readonly cap: THREE.Mesh;
  private readonly bigBall: THREE.Group = new THREE.Group();
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();
  private set = -1;

  constructor(club: SceneClub, who: PlayerDef, look: StageLook) {
    super(look, 'day');
    const c1 = club.kit.shirt;
    const trim = trimColour(club.kit);
    // ================================================= the touchline
    this.add(this.prop((b) => {
      for (let i = 0; i < 9; i++) b.box(-14 + i * 3.4, -0.05, 0, 3.4, 0.1, 9, i % 2 ? 0x8fce56 : 0x7dbd47);
      b.box(0, 0.006, -2.3, 34, 0.012, 0.13, 0xfbfbf4);
      b.box(0, -0.02, -4.4, 34, 0.08, 3.2, 0xc98b6b);
      // The boards, and the stand behind them.
      for (let i = 0; i < 9; i++) b.box(-14 + i * 3.5, 0.5, -3.6, 3.44, 0.96, 0.12, i % 3 === 1 ? CREAM : i % 3 ? c1 : 0x2b3245, { top: 0xf6f4ec });
      for (let r = 0; r < 6; r++) b.box(0, 0.3 + r * 0.45, -5.6 - r * 0.85, 34, 0.9 + r * 0.9, 0.85, 0xb9b5aa, { top: 0xd2cec3 });
      // A corner flag, a stray water bottle.
      b.box(4.4, 0.75, -2.25, 0.06, 1.5, 0.06, 0xf6f4ec);
      b.box(4.64, 1.32, -2.25, 0.46, 0.32, 0.04, c1);
      b.box(-3.7, 0.13, -1.9, 0.13, 0.26, 0.13, 0x57c8f5, { top: 0xff8a2b });
    }));
    const spots = [];
    for (let r = 0; r < 6; r++) for (let i = 0; i < (this.low ? 12 : 24); i++) spots.push({ x: -13 + (i + (r % 2) * 0.5) * (this.low ? 2.2 : 1.1), y: 0.75 + r * 0.9, z: -5.55 - r * 0.85, rot: 0 });
    this.fans = new FanLine(this, spots, club.kit, false, () => this.rnd());
    this.add(this.fans.group);

    // ================================================= the dressing room
    this.add(this.at(B, this.prop((b) => {
      roomBoxes(b, { w: 14, d: 10, wall: -2.9, floor: [0xcfd6dc, 0xe6ebee], paint: 0xf0e7d6, band: c1 });
      for (let i = 0; i <= 5; i++) b.box(-2.9 + i * 1.16, 1.62, -2.74, 0.08, 3.24, 0.34, 0x9a6a3c, { top: 0xb98450 });
      b.box(0, 3.24, -2.72, 5.92, 0.1, 0.4, 0xb98450);
      b.box(0, 0.4, -2.3, 6.1, 0.1, 0.72, 0xb98450, { top: 0xd29b62 });
    }, false)));
    const five = [who, ...club.squad.filter((p) => p.id !== who.id && p.role !== 'GK')].slice(0, 5);
    const pic = this.picture(5.8, 1.4, 130, (g, w, h) => five.forEach((p, i) => {
      const cell = w / 5;
      const x = cell * (((i + 2) % 5) + 0.5);
      g.fillStyle = '#26262e';
      g.fillRect(x - cell * 0.42, 4, cell * 0.84, h * 0.2);
      fitText(g, surname(p.name), x, 4 + h * 0.1, cell * 0.76, h * 0.15, 0xffd23a);
      const s = Math.floor((cell * 0.78) / SHIRT_W);
      shirtBack(g, club.kit, p.number, Math.round(x - (SHIRT_W * s) / 2), Math.round(h * 0.27), s);
    }), true);
    pic.position.set(B, 2.5, -2.72);
    this.add(pic);

    // ================================================= his bedroom, at night
    this.add(this.at(C, this.prop((b) => {
      roomBoxes(b, { w: 9, d: 9, wall: -1.75, floor: [0x7a5a44, 0x8a6850], paint: 0x6f7fc4, plank: true });
      // A window with the moon in it, curtains, a shelf of small cups, a lamp that is off.
      b.box(1.95, 2.35, -1.72, 1.7, 1.6, 0.08, 0xf6f4ec);
      b.box(1.95, 2.35, -1.68, 1.5, 1.4, 0.05, 0x1c2a66);
      for (const [x, y] of [[1.5, 2.85], [1.75, 2.1], [2.45, 2.0], [2.2, 2.92], [1.42, 1.95]] as const) b.box(x, y, -1.65, 0.05, 0.05, 0.02, 0xffffff);
      b.box(2.3, 2.6, -1.65, 0.34, 0.34, 0.03, 0xfff6cf);
      b.box(2.3, 2.6, -1.65, 0.24, 0.44, 0.03, 0xfff6cf);
      b.box(2.3, 2.6, -1.65, 0.44, 0.24, 0.03, 0xfff6cf);
      b.box(1.95, 2.35, -1.64, 0.07, 1.4, 0.04, 0xf6f4ec);
      b.box(1.95, 2.35, -1.64, 1.5, 0.07, 0.04, 0xf6f4ec);
      for (const s of [-1, 1]) { b.box(1.95 + s * 0.98, 2.3, -1.62, 0.34, 1.9, 0.12, c1); b.box(1.95 + s * 0.88, 2.3, -1.58, 0.1, 1.9, 0.1, trim); }
      b.box(1.95, 3.28, -1.6, 2.5, 0.07, 0.07, 0xf2c14b);
      b.box(-2.35, 2.35, -1.6, 1.3, 0.07, 0.34, 0xb98450);
      for (let i = 0; i < 3; i++) { const x = -2.75 + i * 0.4; b.box(x, 2.44, -1.6, 0.16, 0.08, 0.16, 0x26262e); b.box(x, 2.56, -1.6, 0.07, 0.14, 0.07, GOLD); b.box(x, 2.7, -1.6, 0.2, 0.16, 0.2, GOLD, { top: 0xffe08a }); }
      // The bed: a headboard at the left, a mattress, two pillows, a rug and his slippers.
      b.box(-1.52, 0.85, BED.z, 0.14, 1.5, 1.86, 0xb98450, { top: 0xd29b62 });
      b.box(1.62, 0.5, BED.z, 0.12, 0.8, 1.86, 0xb98450, { top: 0xd29b62 });
      b.box(0.05, 0.26, BED.z, 3.1, 0.28, 1.76, 0x9a6a3c);
      b.box(0.05, 0.47, BED.z, 3.02, 0.18, 1.7, 0xf6f4ec);
      b.box(-1.08, 0.66, BED.z - 0.38, 0.72, 0.22, 0.84, 0xffffff);
      b.box(0.3, 0.004, 1.35, 2.5, 0.02, 1.2, shade(c1, 0.9));
      b.box(0.3, 0.012, 1.35, 2.2, 0.02, 0.9, trim);
      for (const z of [1.1, 1.36]) { b.box(-0.35, 0.07, z, 0.34, 0.1, 0.16, 0xff8ab8); b.box(-0.27, 0.13, z, 0.18, 0.08, 0.16, 0xffb4d2); }
      // The bedside table: a clock and a glass of water.
      b.box(-2.15, 0.36, -0.95, 0.7, 0.72, 0.66, 0x9a6a3c, { top: 0xb98450 });
      b.box(-2.02, 0.84, -0.9, 0.24, 0.24, 0.14, 0xe8443a);
      b.box(-2.02, 0.84, -0.82, 0.17, 0.17, 0.02, 0xfbfbf4);
      b.box(-2.32, 0.83, -0.85, 0.13, 0.22, 0.13, 0xbfe6ff);
      // Three goals scratched on the wall over the bed, five bar gate style, with a fourth to come.
      for (let i = 0; i < 3; i++) b.box(-0.62 + i * 0.2, 2.15, -1.73, 0.07, 0.52, 0.03, 0xffd23a);
    })));
    const poster = this.picture(0.9, 1.05, 90, (g, w, h) => { g.fillStyle = '#fbfbf4'; g.fillRect(0, 0, w, h); crestOnto(g, club.crest, 6, 6, w - 12, h - 12); });
    poster.position.set(C + 0.55, 2.5, -1.72);
    poster.rotation.z = 0.04;
    this.add(poster);
    // (Moonlight on the floor and over the bed.)
    this.blanket = this.add(this.at(C, this.prop((b) => {
      b.box(0.62, 0.63, BED.z, 1.86, 0.22, 1.82, c1, { top: shade(c1, 1.08) });
      b.box(0.62, 0.42, BED.z + 0.91, 1.86, 0.5, 0.06, c1);
      for (const x of [0.0, 0.62, 1.24]) { b.box(x, 0.745, BED.z, 0.2, 0.014, 1.82, trim); b.box(x, 0.42, BED.z + 0.945, 0.2, 0.5, 0.014, trim); }
      b.box(-0.26, 0.65, BED.z, 0.2, 0.25, 1.84, 0xffffff);
    })));
    this.bump_ = this.add(this.prop((b) => {
      b.box(0, 0.1, 0, 1.36, 0.24, 0.62, c1, { top: shade(c1, 1.08) });
      b.box(0, 0.2, 0, 1.1, 0.14, 0.46, c1, { top: shade(c1, 1.08) });
    }));
    this.teddy = this.add(this.prop((b) => {
      const T = 0xb5793f, L = 0xe0b878;
      b.box(0, 0.2, 0, 0.3, 0.32, 0.24, T); b.box(0, 0.2, 0.125, 0.18, 0.2, 0.02, L);
      b.box(0, 0.48, 0.02, 0.32, 0.28, 0.28, T); b.box(0, 0.43, 0.17, 0.16, 0.12, 0.06, L); b.box(0, 0.46, 0.205, 0.05, 0.04, 0.02, INK);
      for (const s of [-1, 1]) { b.box(s * 0.13, 0.65, 0, 0.1, 0.1, 0.08, T); b.box(s * 0.07, 0.53, 0.165, 0.035, 0.045, 0.02, INK); b.box(s * 0.2, 0.24, 0.05, 0.1, 0.24, 0.12, T); b.box(s * 0.09, 0.05, 0.12, 0.12, 0.11, 0.28, T); }
    }));

    // ================================================= the ball, its writing, and what it wears to bed
    this.ball = this.prop((b) => ballBoxes(b, 0.2, 0, 0, 0, true));
    this.bigBall.add(this.ball);
    let n = 0;
    this.ink = this.prop((b) => {
      const dot = (x: number, y: number, c: number, s = 0.021): void => { b.box(x, y, 0.206, s, s, 0.012, c); n++; };
      const sign = (x0: number, y0: number, c: number, k: number, f: (u: number) => number): void => {
        for (let i = 0; i <= 13; i++) { const u = i / 13; dot(x0 + (u - 0.5) * 0.17 * k, y0 + f(u) * 0.034 * k, c); }
        this.inkAt.push(n);
      };
      sign(-0.075, 0.085, 0x2f6fe0, 0.72, (u) => Math.sin(u * 14));
      sign(0.08, 0.075, 0xe8443a, 0.7, (u) => Math.sin(u * 9) * (1.3 - u));
      sign(-0.08, -0.06, 0x2fa84f, 0.72, (u) => (Math.abs((u * 3) % 1 - 0.5) - 0.25) * 4.6);
      // (And the keeper draws a face.)
      for (const x of [0.055, 0.115]) { dot(x, -0.03, 0x8a4be0, 0.026); dot(x, -0.052, 0x8a4be0, 0.026); }
      for (let i = 0; i <= 8; i++) { const u = i / 8 - 0.5; dot(0.085 + u * 0.13, -0.115 + u * u * 0.17, 0x8a4be0); }
      this.inkAt.push(n);
    }, false);
    this.bigBall.add(this.ink);
    this.cap = this.prop((b) => {
      b.box(0, 0.19, 0, 0.3, 0.07, 0.3, 0xffffff);
      b.box(0, 0.25, 0, 0.24, 0.08, 0.24, 0x6f9bff);
      b.box(0.05, 0.32, 0, 0.17, 0.08, 0.17, 0x6f9bff);
      b.box(0.13, 0.36, 0, 0.11, 0.07, 0.11, 0x5b86ea);
      b.box(0.21, 0.33, 0, 0.09, 0.09, 0.09, 0xffffff);
    });
    this.bigBall.add(this.cap);
    this.add(this.bigBall);

    // ================================================= who is in it
    this.him = this.cast(who, club.strip, who.role === 'GK').ready('happy', 'shock', 'sleep', 'worry');
    this.belly = this.wear(this.him, 'torso', (b) => {
      const s = club.kit.shirt;
      const at = (y0: number, y1: number, d: number, w: number, c = s) => b.box((2.4 + d / 2) * VU, ((y0 + y1) / 2) * VU, 0, d * VU, (y1 - y0) * VU, w * VU, c, { top: shade(s, 1.08) });
      at(0.2, 1.0, 1.6, 4.2, shade(s, 0.82));
      at(1.0, 2.0, 2.7, 5.8, shade(s, 0.93));
      at(2.0, 4.2, 3.3, 6.6);
      at(4.2, 5.2, 2.7, 5.8);
      at(5.2, 6.0, 1.6, 4.2);
      // (The patches of the ball press through the cloth.)
      b.box(5.75 * VU, 3.1 * VU, 0, 0.1 * VU, 1.6 * VU, 1.6 * VU, shade(s, 0.8));
      for (const k of [-1, 1]) b.box(5.05 * VU, 4.5 * VU, k * 2.2 * VU, 0.2 * VU, 0.9 * VU, 0.9 * VU, shade(s, 0.8));
      b.box(3.4 * VU, 0.1 * VU, 0, 1.8 * VU, 0.4 * VU, 4.6 * VU, trim);
    });
    const refKit = { shirt: 0x2a2b33, shirt2: 0xffd23a, pattern: 'sleeves' as const, shorts: 0x1c1c22, socks: 0x1c1c22, gk: 0x2a2b33 };
    this.ref = this.cast(person('hat-ref', { skin: 2, hair: 1, hairColor: 6, boots: 0x111118 }), refKit).ready('worry', 'shock');
    const book = this.prop((b) => { b.box(0, 0.02, 0, 0.3, 0.05, 0.24, 0xffd23a); b.box(0, 0.05, 0, 0.26, 0.03, 0.2, 0xffffff); });
    this.ref.hold(book, false);
    const sign = [club.captain.id === who.id ? null : club.captain, ...club.squad.filter((p) => p.id !== who.id && p.id !== club.captain.id && p.role !== 'GK')].filter((p): p is PlayerDef => !!p).slice(0, 3);
    const gk = club.squad.find((p) => p.role === 'GK' && p.id !== who.id);
    if (gk) sign.push(gk);
    sign.forEach((p, i) => {
      const m = this.cast(p, club.strip, p.role === 'GK').ready('happy', 'shout');
      const pen = this.prop((b) => { b.box(0, 0.1, 0, 0.09, 0.3, 0.09, [0x2f6fe0, 0xe8443a, 0x2fa84f, 0x8a4be0][i]); b.box(0, 0.28, 0, 0.05, 0.08, 0.05, INK); });
      m.hold(pen, i % 2 === 0);
      this.pens.push(pen);
      this.mates.push(m);
    });
    // (A smile in his sleep, once it has gone in.)
    const skin = SKIN[who.look.skin % SKIN.length];
    this.dream = this.mask(this.him, [[1.4, 0.6, 1.5, 1.9, skin], [1.5, 0, 0.55, 2.2, 0x3a1620, 0.06], [2.0, -1.35, 0.6, 0.7, 0x3a1620, 0.06], [2.0, 1.35, 0.6, 0.7, 0x3a1620, 0.06]]);
    this.fuse();
    for (let i = 0; i < 3; i++) this.zeds.push(this.add(this.prop((b) => {
      const s = 0.07 + i * 0.022, c = [0xdfe6ff, 0xf0f4ff, 0xffffff][i];
      b.box(0, 2 * s, 0, 4 * s, s, s, c); b.box(s, s, 0, s, s, s, c); b.box(0, 0, 0, s, s, s, c); b.box(-s, -s, 0, s, s, s, c); b.box(0, -2 * s, 0, 4 * s, s, s, c);
    }, false)));
  }

  private at<T extends THREE.Object3D>(x: number, o: T): T {
    o.position.x = x;
    return o;
  }

  /** Move the lamps and their shadow to the set that is on. */
  private scene_(i: number): void {
    if (i === this.set) return;
    this.set = i;
    this.shadowAt([0, B, C][i], [-1, -1, -0.4][i], [6, 4.5, 4.5][i]);
    this.lamps([DAY, ROOM, NIGHT][i]);
  }

  protected pose(t: number): void {
    const part = t < H.cutB ? 0 : t < H.cutC ? 1 : 2;
    this.scene_(part);
    this.fans.at(t, 0.9, 0, 0, 1, 0);
    this.ref.at.visible = part === 0;
    for (const m of this.mates) m.at.visible = part === 1;
    for (const z of this.zeds) z.visible = part === 2;
    this.teddy.visible = this.blanket.visible = this.bump_.visible = part === 2;
    this.cap.visible = part === 2;
    this.ink.visible = part > 0;
    this.dream.visible = false;
    if (part === 0) this.smuggle(t);
    else if (part === 1) this.signed(t);
    else this.asleep(t);
  }

  private smuggle(t: number): void {
    const { a, b, v } = this;
    const m = this.him;
    const wide = this.aspect > 1.9;
    // ---- left, right, up it goes; then the most innocent walk in football
    const w = ramp(H.walk, H.cutB + 0.5, t);
    const x = lerp(-2.3, 2.55, w);
    const inn = smooth(H.stuff - 0.12, H.stuff + 0.06, t);
    idle(a, t, 1);
    const shifty = Math.sin(ramp(H.look, H.stuff - 0.15, t) * Math.PI * 2);
    arms(a, 1.12, 0, 0.32);
    lean(a, 0.16);
    head(a, 0.08, 0.75 * shifty);
    rest(b);
    const shove = bump(H.stuff - 0.12, 0.3, t);
    arms(b, 0.62 + 0.3 * shove, 0, 0.42);
    lean(b, 0.1 + 0.34 * shove);
    head(b, 0.3 * shove, 0);
    legs(b, 0, 0, 0.12 * shove);
    blend(a, a, b, inn);
    const walk = smooth(H.walk - 0.05, H.walk + 0.12, t);
    if (walk > 0) {
      stride(b, w * 4.6, 0.3);
      arm(b, false, -b[20] * 0.7, 0.42);
      arm(b, true, b[20] * 0.7, 0.42);
      lean(b, -0.17);
      // (Whistling at the sky.)
      head(b, -0.2, 0.12 * Math.sin(t * 5), 0.06 * Math.sin(t * 7));
      blend(a, a, b, walk);
    }
    // A pat on it as he goes by, and a grin for you.
    const pat = smooth(H.pat - 0.1, H.pat + 0.05, t);
    if (pat > 0) {
      arm(a, true, lerp(a[17], 0.95 + 0.18 * Math.sin(t * 20), pat), 0, 0.5 * pat);
      head(a, 0.02, -0.75 * pat);
    }
    m.p.set(a);
    m.put(x, -0.75, lerp(0.15, Math.PI / 2 - 0.42, walk));
    m.face(t < H.stuff - 0.1 ? 'worry' : t < H.walk ? 'happy' : pat > 0.4 ? 'happy' : null);
    m.apply();
    const fat = overshoot(H.stuff, H.stuff + 0.22, t, 2.6);
    this.belly.visible = t > H.stuff;
    this.belly.scale.setScalar(Math.max(0.05, fat));
    this.belly.position.y = (0.02 * Math.sin(t * 18) * walk) * 1;
    this.bigBall.visible = t < H.stuff + 0.04;
    if (this.bigBall.visible) {
      this.hands(m, v);
      this.bigBall.position.set(v.x, v.y + 0.08, v.z + 0.16 - 0.1 * inn);
      this.bigBall.rotation.set(0.3, 0.4, 0);
      this.bigBall.scale.setScalar(1.12);
    }
    // ---- the referee: writing, then looking, then looking again
    const r = this.ref;
    const past = smooth(0.34, 0.62, w);
    idle(b, t, 5);
    arm(b, false, 1.2, 0, 0.35);
    arm(b, true, 1.25 + 0.06 * Math.sin(t * 24) * (1 - past), 0, 0.42);
    head(b, lerp(0.3, 0.12, smooth(0.12, 0.24, w)), lerp(0, lerp(0.75, -0.85, past), smooth(0.08, 0.22, w)), 0.2 * smooth(0.5, 0.7, w));
    r.p.set(b);
    r.put(-0.25, -1.85, 0.05);
    r.face(w > 0.62 ? 'shock' : w > 0.12 ? 'worry' : null);
    r.apply();
    const q = smooth(H.stuff, H.cutB, t);
    this.look3(lerp(-1.7, 0.95, q), 1.22, lerp(3.7, 4.3, q), lerp(-1.95, 0.75, q), 1.1, -1, wide ? 33 : 38);
  }

  private signed(t: number): void {
    const { a, b, v } = this;
    const m = this.him;
    // ---- he holds it out like a cake; they queue up either side of him
    const u = t - H.cutB;
    const proud = 0.03 * Math.sin(t * 6);
    idle(a, t, 1);
    arms(a, 1.34 + proud, 0, 0.26);
    head(a, 0.02, 0.2 * Math.sin(t * 2.4), 0.05 * Math.sin(t * 3));
    hip(a, 0.03 * Math.abs(Math.sin(t * 6)));
    m.p.set(a);
    m.put(B, -1.05, 0);
    m.face('happy');
    m.apply();
    this.belly.visible = false;
    this.bigBall.visible = true;
    this.hands(m, v);
    const jab = this.inkAt.reduce((s, _, i) => s + bump(H.sign + i * 0.34 + 0.2, 0.1, t), 0);
    this.bigBall.position.set(v.x, v.y + 0.14, v.z + 0.22 - 0.03 * jab);
    this.bigBall.rotation.set(-0.12, 0.12 * Math.sin(t * 2), 0);
    this.bigBall.scale.setScalar(1.5);
    // The names go on one at a time, as each of them scribbles.
    let shown = 0;
    this.inkAt.forEach((end, i) => {
      const from = i ? this.inkAt[i - 1] : 0;
      const k = ramp(H.sign + i * 0.34, H.sign + i * 0.34 + (i === 3 ? 0.36 : 0.28), t);
      if (k > 0) shown = Math.round(lerp(from, end, k));
    });
    this.ink.geometry.setDrawRange(0, shown * 36);
    const at: readonly [number, number, number][] = [[-0.98, -0.42, 1.12], [1.0, -0.36, -1.12], [-1.72, -1.15, 0.8], [1.68, -1.2, -0.8]];
    this.mates.forEach((p, i) => {
      const s = H.sign + i * 0.34;
      const on = smooth(s - 0.16, s, t) * (1 - smooth(s + 0.34, s + 0.5, t));
      const right = i % 2 === 0;
      idle(a, t, i + 2);
      arm(a, right, 0.5, 0.2);
      head(a, 0, at[i][2] > 0 ? 0.2 : -0.2);
      rest(b);
      arm(b, right, 1.5 + 0.12 * Math.sin(t * 44), 0, 0.16 + 0.1 * Math.sin(t * 31));
      arm(b, !right, 0.2, 0.3);
      lean(b, 0.24);
      head(b, 0.16, 0);
      blend(a, a, b, on);
      const near = i < 2 ? 0 : on;
      const [px, pz, pf] = at[i];
      p.p.set(a);
      p.put(B + px + (px < 0 ? 0.62 : -0.62) * near, pz + 0.75 * near, pf, 0.05 * Math.abs(Math.sin(t * 7 + i)) * (1 - on));
      p.face(on > 0.5 ? null : 'happy');
      p.apply();
    });
    const wide = this.aspect > 1.9;
    const q = smooth(0, H.cutC - H.cutB, u);
    const r = smooth(H.last - 0.55, H.last + 0.05, t);
    this.look3(B + 0.1, lerp(1.5, 1.22, r), lerp(lerp(3.3, 2.9, q), 2.0, r), B, lerp(1.22, 1.02, r), -0.7, wide ? 35 : 40);
  }

  private asleep(t: number): void {
    const { a } = this;
    const m = this.him;
    // ---- flat out, both arms round it, breathing. And then the winner, from thirty yards, in his sleep
    const breath = Math.sin(t * 2.6);
    const wind = smooth(H.kick - 0.55, H.kick - 0.14, t) * (1 - smooth(H.kick - 0.06, H.kick, t));
    const hit = easeOut(H.kick - 0.06, H.kick + 0.06, t) * (1 - smooth(H.kick + 0.3, H.kick + 0.75, t));
    const snug = smooth(H.kick + 0.75, H.kick + 1.05, t);
    rest(a);
    tip(a, 1.22);
    head(a, 0.34 + 0.03 * breath, -0.95 - 0.1 * snug, 0.05);
    arm(a, true, 1.0, 0.05, 0.1 - 0.1 * snug);
    arm(a, false, 0.85, 0, 0.55 + 0.1 * snug);
    legs(a, 0.1 - 0.35 * wind + 0.75 * hit, 0.1);
    m.p.set(a);
    m.put(BED.x - 0.12, BED.z - 0.36, Math.PI / 2, BED.y - 0.23);
    m.face('sleep');
    m.apply();
    this.dream.visible = t > H.kick + 0.05;
    this.belly.visible = false;
    // The shape of him under the blanket, up and down; the kick goes through it like a wave.
    this.bump_.position.set(BED.x + 0.62, 0.69 + 0.018 * breath, BED.z - 0.36);
    this.bump_.scale.set(1, 1 + 0.12 * breath + 1.5 * hit, 1);
    this.bump_.rotation.z = 0.2 * hit - 0.06 * wind;
    // ---- the ball: in his arms, in its own hat
    this.bigBall.visible = true;
    this.bigBall.scale.setScalar(1.15);
    this.bigBall.position.set(BED.x - 0.24 - 0.05 * snug, 0.99 + 0.012 * breath + 0.03 * bump(H.kick, 0.3, t), BED.z + 0.12);
    this.bigBall.rotation.set(-0.3, -0.12, 0.1 - 0.12 * snug);
    // ---- the bear at the foot of the bed, who used to have that place, and what a volley it is
    const d = t - H.kick;
    const T = this.teddy;
    if (d < 0) {
      T.position.set(BED.x + 1.16, 0.73 + 0.03 * wind + 0.01 * breath, BED.z - 0.2);
      T.rotation.set(0, -0.75, 0.05 * Math.sin(t * 2));
    } else {
      T.position.set(BED.x + 1.16 + 0.9 * d, 0.78 + 5.2 * d - 4.6 * d * d, BED.z - 0.2 + 0.7 * d);
      T.rotation.set(d * 6, -0.75, -d * 11);
      T.visible = T.position.y > -0.4;
    }
    this.zeds.forEach((z, i) => {
      const u = ((t * 0.42 + i / 3) % 1 + 1) % 1;
      z.position.set(BED.x - 0.62 + u * 0.55 + 0.05 * Math.sin(u * 8), 1.45 + u * 1.05, BED.z - 0.1);
      z.scale.setScalar((0.45 + 0.75 * u) * smooth(0, 0.12, u) * (1 - smooth(0.85, 1, u)) * (hit > 0.3 ? 0 : 1));
      z.rotation.z = 0.15 * Math.sin(u * 9);
    });
    const wide = this.aspect > 1.9;
    const q = smooth(H.cutC, H.end, t);
    this.look3(BED.x + lerp(0.5, 0.05, q), lerp(2.15, 1.8, q), lerp(3.5, 2.55, q), BED.x + lerp(0.05, -0.42, q), lerp(1.12, 1.14, q), -0.6, wide ? 35 : 41);
    this.shake(t, H.kick, 0.03);
  }
}
