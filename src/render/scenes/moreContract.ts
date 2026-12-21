import * as THREE from 'three';
import { bump, easeOut, lerp, ramp, smooth } from '../../game/scenes/core';
import { PEN as P } from '../../game/scenes/more';
import type { PlayerDef } from '../../sim/types';
import { VU } from '../characters';
import {
  CREAM, GOLD, GOLD_L, INK, Man, arm, arms, bit, blend, clapPose, fitText, head, hip, idle, lean, legs, newPose, person, rest, type Bit, type StageLook,
} from '../sceneStage';
import { shade } from '../palette';
import { trimColour } from '../unveilStage';
import type { SceneClub } from './ground';
import { MoreStage, hex, roomBoxes, type Lamps } from './moreKit';
import { crestOnto, surname } from './paint';

/**
 * THE NEW CONTRACT: the chairman's office, all wood and gold frames, a contract as big as a door on a stand, and a
 * fountain pen as tall as the man who has to sign with it. He tosses it like a caber, signs with his whole body, and
 * finishes with a flourish. The flourish lands on the chairman. Two eyes blink in the ink. And then a very wide smile.
 */

const OFFICE: Lamps = { sky: 0x3a2a22, fog: 0x3a2a22, near: 60, far: 200, hemiSky: 0xfff0d8, hemiGround: 0xa87c58, hemi: 1.85, sun: 0xfff0cc, sunI: 2.1, fill: 0.45, face: 0.4 };
const BOARD = { x: 0.05, y: 1.42, z: -1.05, w: 2.3, h: 1.9 };
const HIM = { x: -0.72, z: -0.12 };
const BOSS = { x: 1.95, z: -0.72 };


/** His name in one long wobble: the way the nib goes over the paper (across, up; metres from the middle of the board). */
const squiggle = (u: number): [number, number] => {
  const x = -0.82 + 1.3 * u;
  return [x, -0.42 + 0.17 * Math.sin(u * 23) * (1 - 0.55 * u) + 0.05 * Math.sin(u * 51) * (1 - u)];
};
const STEPS = 110, TAIL = 34;

export class ContractStage extends MoreStage {
  private readonly him: Man;
  private readonly chair: Man;
  private readonly snap: Man;
  private readonly pen = new THREE.Group();
  private readonly ink: THREE.Mesh;
  private readonly blot: THREE.Mesh;
  private readonly eyes: THREE.Mesh;
  private readonly lids: THREE.Mesh;
  private readonly grin: THREE.Mesh;
  private readonly paw: THREE.Mesh;
  private readonly flash: THREE.Mesh;
  private readonly glass: THREE.Mesh;
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();
  private readonly n1 = new THREE.Vector3();
  private readonly n2 = new THREE.Vector3();

  constructor(club: SceneClub, who: PlayerDef, years: number, look: StageLook) {
    super(look, 'room');
    this.shadowAt(0.3, -0.5, 4.4);
    const c1 = club.kit.shirt;
    const trim = trimColour(club.kit);
    const wood = 0x8a5230, woodL = 0xa86a40;
    // ---- the office
    this.add(this.prop((b) => {
      roomBoxes(b, { w: 13, d: 10, wall: -2.6, floor: [0x9a5f38, 0xa66a40], paint: 0x6f3f28, plank: true });
      for (let i = 0; i < 9; i++) { const x = -5.6 + i * 1.4; b.box(x, 0.72, -2.54, 1.2, 1.1, 0.08, wood, { top: woodL }); b.box(x, 0.72, -2.49, 0.92, 0.82, 0.05, woodL); }
      b.box(0, 1.42, -2.52, 13, 0.12, 0.16, woodL, { top: 0xc98a58 });
      b.box(0, 0.012, 0.1, 6.4, 0.03, 3.6, c1);
      b.box(0, 0.02, 0.1, 5.9, 0.03, 3.1, shade(c1, 0.86));
      b.box(0, 0.028, 0.1, 5.6, 0.03, 2.8, c1);
      // Trophies on a shelf, a globe, a lamp with a green shade, the big desk pushed aside.
      b.box(-3.55, 2.2, -2.36, 1.9, 0.08, 0.36, woodL);
      for (let i = 0; i < 4; i++) { const x = -4.2 + i * 0.44, k = [1, 0.7, 1.25, 0.8][i]; b.box(x, 2.28, -2.36, 0.2, 0.08, 0.2, INK); b.box(x, 2.32 + 0.12 * k, -2.36, 0.08, 0.2 * k, 0.08, GOLD); b.box(x, 2.32 + 0.32 * k, -2.36, 0.26 * k, 0.24 * k, 0.26 * k, GOLD, { top: GOLD_L }); }
      b.box(-3.9, 0.55, -1.55, 1.8, 0.12, 1.0, woodL, { top: 0xc98a58 });
      b.box(-3.9, 0.26, -1.55, 1.6, 0.5, 0.86, wood);
      b.box(-4.3, 0.68, -1.6, 0.2, 0.06, 0.2, GOLD); b.box(-4.3, 0.86, -1.6, 0.05, 0.36, 0.05, GOLD); b.box(-4.3, 1.08, -1.6, 0.52, 0.18, 0.26, 0x2f8a58, { top: 0x3da86c });
      for (let i = 0; i < 3; i++) b.box(-3.5, 0.64 + i * 0.06, -1.5, 0.46, 0.05, 0.36, i % 2 ? CREAM : 0xe6ddc8, { rotY: 0.12 * i });
      // The stand the contract is on.
      for (const s of [-1, 1]) b.box(BOARD.x + s * 0.95, 0.55, BOARD.z - 0.14, 0.12, 1.1, 0.12, wood, { top: woodL });
      b.box(BOARD.x, 0.46, BOARD.z - 0.04, BOARD.w + 0.1, 0.1, 0.22, woodL);
      b.box(BOARD.x, BOARD.y, BOARD.z - 0.08, BOARD.w + 0.18, BOARD.h + 0.18, 0.1, wood);
    }, false));
    // ---- the contract itself: capitals, small print, and a dotted line with a cross where he signs
    const paper = this.picture(BOARD.w, BOARD.h, 170, (g, w, h) => {
      g.fillStyle = '#fbf6e6';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#c8952c';
      g.lineWidth = 8;
      g.strokeRect(10, 10, w - 20, h - 20);
      crestOnto(g, club.crest, 24, 22, 64, 78);
      fitText(g, 'CONTRACT', w / 2 + 34, h * 0.13, w * 0.62, h * 0.13, INK);
      fitText(g, surname(who.name), w / 2 + 34, h * 0.26, w * 0.6, h * 0.09, hex(shade(c1, 0.85)));
      fitText(g, `${years} ${years === 1 ? 'YEAR' : 'YEARS'}`, w / 2, h * 0.4, w * 0.7, h * 0.1, INK);
      g.fillStyle = '#c9c2ae';
      for (let i = 0; i < 3; i++) g.fillRect(w * 0.12, h * (0.49 + i * 0.045), w * (0.76 - 0.13 * (i % 2)), 6);
      g.fillStyle = '#26262e';
      g.fillRect(w * 0.1, h * 0.86, w * 0.8, 5);
      fitText(g, 'X', w * 0.09, h * 0.79, 40, 34, 0xe8443a);
    });
    paper.position.set(BOARD.x, BOARD.y, BOARD.z);
    this.add(paper);
    this.ink = this.add(this.prop((b) => {
      const put = (x: number, y: number, s: number) => b.box(x, y, 0.014, s, s, 0.02, 0x1d2f8a);
      for (let i = 0; i < STEPS; i++) { const [x, y] = squiggle(i / (STEPS - 1)); put(x, y, 0.045); }
      for (let i = 0; i < TAIL; i++) { const u = i / (TAIL - 1); put(lerp(0.48, -0.75, u), -0.66 + 0.05 * Math.sin(u * 7), 0.05); }
    }, false));
    this.ink.position.set(BOARD.x, BOARD.y, BOARD.z);
    // The old chairmen, in gold frames: the last one has a moustache just like this one's.
    const portrait = this.picture(1.0, 1.2, 80, (g, w, h) => {
      g.fillStyle = '#3f5a4c'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#26262e'; g.fillRect(w * 0.2, h * 0.68, w * 0.6, h * 0.32);
      g.fillStyle = '#f0c49c'; g.fillRect(w * 0.26, h * 0.2, w * 0.48, h * 0.52);
      g.fillStyle = '#e6e2da'; g.fillRect(w * 0.26, h * 0.14, w * 0.48, h * 0.09); g.fillRect(w * 0.3, h * 0.52, w * 0.4, h * 0.08);
      g.fillStyle = '#26262e'; g.fillRect(w * 0.34, h * 0.36, w * 0.1, h * 0.09); g.fillRect(w * 0.56, h * 0.36, w * 0.1, h * 0.09);
    });
    portrait.position.set(2.75, 2.45, -2.42);
    this.add(portrait);
    this.add(this.prop((b) => { for (const s of [-1, 1]) { b.box(2.75 + s * 0.55, 2.45, -2.42, 0.12, 1.4, 0.12, GOLD); b.box(2.75, 2.45 + s * 0.65, -2.42, 1.2, 0.12, 0.12, GOLD, { top: GOLD_L }); } b.box(4.2, 1.5, -2.45, 1.4, 3.0, 0.1, woodL); b.box(4.2, 1.5, -2.38, 1.14, 2.7, 0.06, wood); b.box(3.75, 1.4, -2.3, 0.1, 0.16, 0.1, GOLD); }, false));

    // ---- the pen: a barrel in the club's colour, gold bands, a nib like a spade. Its nib at the origin, up its own +y
    const B = 0x1f3a5c, BL = 0x2c5180;
    this.pen.add(this.prop((b) => {
      b.box(0, 0.05, 0, 0.05, 0.12, 0.05, 0x1d2f8a);
      b.box(0, 0.14, 0, 0.1, 0.12, 0.07, GOLD_L);
      b.box(0, 0.25, 0, 0.17, 0.14, 0.09, GOLD);
      b.box(0, 0.24, 0.048, 0.03, 0.16, 0.01, INK);
      b.box(0, 0.37, 0, 0.2, 0.12, 0.18, INK);
      b.box(0, 0.46, 0, 0.25, 0.06, 0.25, GOLD);
      b.box(0, 0.98, 0, 0.24, 1.0, 0.24, B, { top: BL });
      b.box(0, 0.98, 0, 0.18, 1.0, 0.27, B); b.box(0, 0.98, 0, 0.27, 1.0, 0.18, BL);
      b.box(0, 0.62, 0, 0.29, 0.12, 0.29, c1);
      b.box(0, 1.5, 0, 0.3, 0.08, 0.3, GOLD);
      b.box(0, 1.7, 0, 0.26, 0.36, 0.26, BL);
      b.box(0, 1.9, 0, 0.18, 0.08, 0.18, GOLD_L);
      b.box(0.15, 1.6, 0, 0.05, 0.5, 0.07, GOLD);
      b.box(0, 1.12, 0.138, 0.12, 0.14, 0.01, trim);
    }));
    this.add(this.pen);

    // ---- the player in his kit, the chairman, and a photographer in the corner
    this.him = this.cast(who, club.strip, who.role === 'GK').ready('happy', 'worry', 'shock', 'joy');
    const tweed = { shirt: 0x5b4a70, shirt2: 0x5b4a70, pattern: 'plain' as const, shorts: 0x3d3450, socks: 0x3d3450, gk: 0x5b4a70 };
    this.chair = this.cast(person('the-chairman', { skin: 0, hair: 5, hairColor: 5, beard: 0, boots: 0x1c1c22 }), tweed, false, 1.05).ready('happy', 'shock');
    this.wear(this.chair, 'torso', (b) => {
      // A waistcoat over a good lunch, a gold watch chain, a bow tie.
      b.box(3.0 * VU, 3.0 * VU, 0, 3.2 * VU, 5.0 * VU, 7.4 * VU, 0xf2c14b, { top: 0xffd96a });
      b.box(3.6 * VU, 2.8 * VU, 0, 3.0 * VU, 3.6 * VU, 5.8 * VU, 0xf2c14b, { top: 0xffd96a });
      for (const y of [1.6, 2.8, 4.0]) b.box(5.15 * VU, y * VU, 0, 0.2 * VU, 0.5 * VU, 0.5 * VU, INK);
      b.box(5.2 * VU, 2.1 * VU, 1.6 * VU, 0.2 * VU, 0.35 * VU, 2.6 * VU, 0xfff3c8);
      b.box(2.7 * VU, 6.1 * VU, 0, 0.6 * VU, 1.3 * VU, 3.0 * VU, 0xe8443a);
      b.box(2.95 * VU, 6.1 * VU, 0, 0.6 * VU, 0.8 * VU, 0.8 * VU, 0xb52c26);
    });
    this.wear(this.chair, 'head', (b) => {
      // Side whiskers, and a moustache you could hang a coat on.
      for (const s of [-1, 1]) { b.box(0.4 * VU, 4.6 * VU, s * 4.7 * VU, 3.4 * VU, 5.0 * VU, 0.7 * VU, 0xf2efe6); b.box(4.95 * VU, 2.75 * VU, s * 1.7 * VU, 0.9 * VU, 1.2 * VU, 2.6 * VU, 0xffffff); b.box(4.95 * VU, 3.5 * VU, s * 3.1 * VU, 0.9 * VU, 1.0 * VU, 0.9 * VU, 0xffffff); }
      b.box(-0.6 * VU, 9.1 * VU, 0, 6 * VU, 0.5 * VU, 9.2 * VU, 0xf2efe6);
    });
    this.glass = this.mask(this.chair, [[6.35, 1.5, 0.45, 3.2, GOLD, 0.35], [3.65, 1.5, 0.45, 3.2, GOLD, 0.35], [5, -0.05, 2.4, 0.45, GOLD, 0.35], [5, 3.05, 2.4, 0.45, GOLD, 0.35]]);
    // The ink on him: a great big star of it, and what still shows through.
    const I = 0x1a2352;
    this.blot = this.mask(this.chair, [[5.2, 0, 5.4, 6.2, I, 0.1], [5.6, 0, 3.4, 8.6, I, 0.1], [4.9, 0, 7.8, 3.6, I, 0.1], [8.1, 2.6, 1.2, 1.4, I, 0.1], [7.7, -3.3, 1.4, 1.3, I, 0.1], [2.0, 3.3, 1.5, 1.2, I, 0.1], [1.2, -2.2, 2.2, 0.9, I, 0.1], [0.4, 0.8, 2.0, 0.8, I, 0.14], [9.2, 0.4, 0.9, 0.9, I, 0.1]]);
    this.eyes = this.mask(this.chair, [[5, -1.6, 2.2, 2.2, 0xffffff, 0.3], [5, 1.6, 2.2, 2.2, 0xffffff, 0.3], [4.9, -1.35, 1.1, 1.1, INK, 0.45], [4.9, 1.35, 1.1, 1.1, INK, 0.45]]);
    this.lids = this.mask(this.chair, [[5, -1.6, 0.45, 2.3, 0x5a6aa8, 0.32], [5, 1.6, 0.45, 2.3, 0x5a6aa8, 0.32]]);
    this.grin = this.mask(this.chair, [[1.9, 0, 1.3, 5.0, 0xffffff, 0.35], [2.9, -2.5, 1.2, 1.0, 0xffffff, 0.35], [2.9, 2.5, 1.2, 1.0, 0xffffff, 0.35], [1.9, -1.2, 1.3, 0.16, 0xb9c0d4, 0.4], [1.9, 0, 1.3, 0.16, 0xb9c0d4, 0.4], [1.9, 1.2, 1.3, 0.16, 0xb9c0d4, 0.4]]);
    this.paw = this.prop((b) => b.box(0, -4.5 * VU, 0, 3.4 * VU, 1.6 * VU, 2.5 * VU, I));
    this.him.rig.armL.add(this.paw);
    const press = { shirt: 0xc9b48a, shirt2: 0xc9b48a, pattern: 'plain' as const, shorts: 0x4a4d58, socks: 0x4a4d58, gk: 0xc9b48a };
    this.snap = this.cast(person('snapper', { skin: 4, hair: 3, hairColor: 6, boots: 0x2a2a30 }), press).ready('happy');
    this.fuse();
    this.snap.hold(this.prop((b) => { b.box(0, 0.1, 0, 0.36, 0.24, 0.22, INK); b.box(0.16, 0.1, 0, 0.16, 0.2, 0.18, 0x55606e); b.box(0, 0.28, 0, 0.16, 0.12, 0.16, 0xf6f4ec); }), true);
    this.flash = this.add(new THREE.Mesh(this.own(new THREE.PlaneGeometry(30, 16)), this.own(new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false }))));
    this.flash.renderOrder = 50;

    // ---- the ink in the air, and the drips off a very important nose
    const bits: Bit[] = [];
    for (let i = 0; i < (this.low ? 16 : 34); i++) {
      const u = i / 34;
      bits.push(bit({ t0: P.flick + u * 0.03, life: P.splat - P.flick + 0.03, x: 0.35, y: 1.55, z: 0.1, vx: 8.4 + this.rnd() * 1.6, vy: 0.9 + (this.rnd() - 0.5) * 2.4, vz: -4.6 + (this.rnd() - 0.5) * 2, g: 5, size: 0.06 + this.rnd() * 0.07, color: 0x1a2352, floor: -9, stay: true }));
    }
    for (let i = 0; i < (this.low ? 14 : 30); i++) bits.push(bit({ t0: P.splat, life: 0.55, x: BOSS.x, y: 1.55, z: BOSS.z + 0.45, vx: (this.rnd() - 0.5) * 5, vy: (this.rnd() - 0.2) * 3.6, vz: 0.2 + this.rnd() * 0.9, size: 0.04 + this.rnd() * 0.045, color: 0x1a2352, floor: 0.02 }));
    for (let i = 0; i < 5; i++) bits.push(bit({ t0: P.splat + 0.3 + i * 0.42, life: 0.5, x: BOSS.x - 0.1 + 0.05 * (i % 3), y: 1.14, z: BOSS.z + 0.44, vy: 0, size: 0.07, sy: 1.5, color: 0x1a2352, floor: 0.02 }));
    bits.push(...this.confetti(70, P.shake + 0.15, 0.6, 1.9, 0.1, 6, [c1, trim, GOLD, 0xffffff], 5.4));
    this.bits(bits);
  }

  protected pose(t: number): void {
    const { a, b, v, n1, n2 } = this;
    this.lamps(OFFICE);
    // ---- where the nib is: resting on the floor, over his shoulder, on the paper, and round in a great arc
    const sign = ramp(P.sign, P.signed - 0.42, t);
    const tail = ramp(P.signed - 0.4, P.signed, t);
    const onPaper = smooth(P.up, P.sign, t) * (1 - smooth(P.signed + 0.02, P.wind, t));
    const [sx, sy] = squiggle(sign);
    const wx = tail > 0 ? lerp(0.48, -0.75, tail) : sx;
    const wy = tail > 0 ? -0.66 + 0.05 * Math.sin(tail * 7) : sy;
    this.ink.geometry.setDrawRange(0, Math.round(tail > 0 ? STEPS + tail * TAIL : t < P.sign ? 0 : sign * STEPS) * 36);

    // ---- the player: heave, stagger, and then he signs with his whole body
    const m = this.him;
    const heave = smooth(P.lift, P.up, t);
    const sway = Math.sin(t * 7.5) * 0.12 * heave * (1 - smooth(P.sign - 0.15, P.sign + 0.1, t));
    const wind = smooth(P.wind - 0.12, P.wind + 0.1, t) * (1 - smooth(P.flick - 0.06, P.flick, t));
    const whip = easeOut(P.flick - 0.06, P.flick + 0.12, t);
    const done = smooth(P.splat + 0.16, P.splat + 0.4, t);
    rest(a);
    arms(a, lerp(0.7, 1.45, heave), 0, 0.3);
    lean(a, lerp(0.32, -0.12, heave) + 0.12 * onPaper);
    legs(a, 0.2 * heave * (1 - onPaper) + sway, -0.2 * heave * (1 - onPaper) - sway, 0.1);
    hip(a, -0.08 * bump(P.lift - 0.1, 0.4, t) + 0.02 * Math.abs(Math.sin(t * 15)) * onPaper);
    // (Half way along his name, a look back at us over his shoulder: like this?)
    head(a, 0.05, 0.12 * Math.sin(t * 9) * onPaper - 1.2 * smooth(P.sign + 0.5, P.sign + 0.72, t) * (1 - smooth(P.sign + 1.05, P.sign + 1.25, t)));
    // Along with the pen: he steps with it, side to side.
    let x = HIM.x + sway * 1.2 + onPaper * (0.1 + wx * 0.72);
    let z = HIM.z + 0.3 * onPaper;
    let face = lerp(0.4, 2.3, smooth(P.up - 0.05, P.sign, t));
    if (t > P.signed) {
      // The flourish: right round behind him, and out like a fencer.
      face = lerp(face, 1.45, smooth(P.signed, P.wind + 0.1, t));
      rest(b);
      arms(b, lerp(lerp(1.5, 2.9, wind), 1.35, whip), 0.1, 0.24);
      lean(b, lerp(-0.34 * wind, 0.3, whip));
      legs(b, 0.6 * whip, -0.5 * whip, 0.08);
      hip(b, -0.09 * whip);
      head(b, -0.05);
      blend(a, a, b, smooth(P.signed, P.wind, t));
      x = lerp(x, -0.3, smooth(P.signed, P.wind, t));
    }
    const shake_ = smooth(P.shake - 0.25, P.shake, t);
    if (done > 0) {
      // Oh. The pen goes behind his back.
      rest(b);
      arm(b, true, -0.6, 0.1);
      arm(b, false, 1.95, 0.02, 0.5);
      head(b, 0.02, 0, 0);
      hip(b, -0.03);
      blend(a, a, b, done);
      face = lerp(face, 0.95, done);
    }
    if (shake_ > 0) {
      const pump = 0.22 * Math.sin((t - P.shake) * 19) * smooth(P.shake, P.shake + 0.1, t) * (1 - smooth(P.shake + 0.9, P.shake + 1.2, t));
      rest(b);
      arm(b, false, 1.35 + pump, 0, 0.05);
      arm(b, true, -0.5, 0.1);
      hip(b, 0.06 * pump);
      // (Everybody look this way: round come their heads for the picture, and there they stay.)
      head(b, -0.04, lerp(-0.35, -0.95, smooth(P.flash - 0.28, P.flash - 0.06, t)), 0.1 * pump);
      blend(a, a, b, shake_);
      x = lerp(x, 0.86, shake_);
      z = lerp(z, -0.3, shake_);
      face = lerp(face, 1.12, shake_);
    }
    m.p.set(a);
    m.put(x, z, face, 0);
    m.face(t < P.up ? 'worry' : t < P.splat + 0.02 ? 'happy' : t < P.grin + 0.1 ? 'shock' : 'joy');
    m.apply();
    this.paw.visible = t > P.shake + 0.02;

    // ---- the pen, in both his hands
    this.hands(m, v);
    n1.set(0, 0, 0);
    // Which way it points from his hands to the nib, for each part of it.
    const lay = (nx: number, ny: number, nz: number, k: number): void => { n1.lerp(n2.set(nx, ny, nz), k); };
    n1.set(0.15, -1, 0.3);
    lay(-0.55 + sway, 0.75, -0.35, heave);
    if (t < P.wind) {
      n2.set(BOARD.x + wx - v.x, BOARD.y + wy - v.y, BOARD.z + 0.05 - v.z).normalize();
      n1.lerp(n2, onPaper);
    }
    lay(-0.75, 0.65, 0.1, smooth(P.signed + 0.02, P.wind + 0.1, t));
    lay(0.86, 0.18, -0.48, whip);
        n1.normalize();
    this.pen.quaternion.setFromUnitVectors(this.down, n1);
    // (Held a third of the way up; the nib right on the paper while he writes.)
    const grip = lerp(lerp(0.95, 0.9, onPaper), 0.9, whip);
    this.pen.position.copy(v).addScaledVector(n1, grip);
    if (t >= P.sign && t < P.signed) this.pen.position.lerp(n2.set(BOARD.x + wx, BOARD.y + wy, BOARD.z + 0.03), 1);
    // Let go of it, quick: it drops at his feet, rolls over, and lies there looking innocent.
    const d = t - (P.splat + 0.16);
    if (d > 0) {
      const f = Math.min(1, d / 0.34);
      this.pen.position.lerp(n2.set(-0.15, 0.17 + 0.12 * bump(0.34, 0.2, d), 0.95), f * f);
      n1.lerp(n2.set(-1, 0.02, 0.12), f).normalize();
      this.pen.quaternion.setFromUnitVectors(this.down, n1);
    }

    // ---- the chairman: thumbs in his waistcoat, very pleased; then very blue; then, after all, very pleased
    const c = this.chair;
    idle(a, t, 3);
    arms(a, 1.0, 0.18, 0.42);
    lean(a, -0.14);
    head(a, -0.05 + 0.04 * Math.sin(t * 3), 0.35 * (1 - ramp(P.wind, P.flick, t)) - 0.1, 0);
    const hit = smooth(P.splat - 0.01, P.splat + 0.05, t);
    if (hit > 0) {
      const back = bump(P.splat, 0.42, t);
      rest(b);
      arms(b, lerp(0.35, 1.7, back), 0.5);
      lean(b, -0.42 * back);
      legs(b, 0.5 * back, -0.1 * back);
      hip(b, 0);
      head(b, -0.3 * back, 0);
      blend(a, a, b, hit);
    }
    const jolly = smooth(P.grin, P.grin + 0.2, t);
    if (jolly > 0) {
      const j = Math.sin(t * 16) * (1 - shake_);
      rest(b);
      arms(b, 0.95, 0.5);
      lean(b, -0.2 + 0.07 * j);
      hip(b, 0.03 * Math.abs(j));
      head(b, -0.14 + 0.07 * j);
      blend(a, a, b, jolly);
    }
    if (shake_ > 0) {
      const pump = 0.22 * Math.sin((t - P.shake) * 19) * smooth(P.shake, P.shake + 0.1, t) * (1 - smooth(P.shake + 0.9, P.shake + 1.2, t));
      rest(b);
      arm(b, true, 1.35 + pump, 0, 0.05);
      arm(b, false, 0.9, 0.35, 0.3);
      lean(b, -0.1);
      head(b, -0.05, lerp(0.3, 0.85, smooth(P.flash - 0.28, P.flash - 0.06, t)));
      blend(a, a, b, shake_);
    }
    c.p.set(a);
    c.put(BOSS.x + 0.14 * easeOut(P.splat, P.splat + 0.2, t), BOSS.z + 0.1 * shake_, lerp(-0.55, lerp(-0.2, -1.05, shake_), hit), 0.05 * bump(P.splat + 0.02, 0.24, t));
    c.face(hit > 0 ? null : 'happy');
    c.apply();
    this.glass.visible = true;
    this.blot.visible = t >= P.splat;
    const shut = t < P.blink ? t > P.splat : (t > P.blink + 0.22 && t < P.blink + 0.34) || (t > P.blink + 0.5 && t < P.blink + 0.6);
    this.eyes.visible = t >= P.splat && !shut;
    this.lids.visible = t >= P.splat && shut;
    this.grin.visible = t > P.grin;
    this.grin.scale.set(1, 1, Math.min(1, 0.3 + 0.7 * easeOut(P.grin, P.grin + 0.18, t)));

    // ---- the man with the camera, who got all of it
    const s = this.snap;
    idle(a, t, 5);
    arm(a, true, 1.75, 0, 0.5);
    arm(a, false, 1.75, 0, 0.45);
    if (t > P.splat && t < P.grin) head(a, -0.05, 0.3);
    if (t > P.flash + 0.2) { clapPose(b, t, 1); blend(a, a, b, 0); }
    s.p.set(a);
    s.put(3.55, -1.5, -0.75);
    s.face('happy');
    s.apply();
    const f = this.flash.material as THREE.MeshBasicMaterial;
    f.opacity = this.look.calm ? 0 : 0.85 * (t > P.flash ? Math.exp(-(t - P.flash) * 9) : 0);
    this.flash.visible = f.opacity > 0.01;

    // ---- the lens: the two of them and the paper; in on the name; over to his face; and back for the picture
    const wide = this.aspect > 1.9;
    if (t < P.wind) {
      const k = smooth(0.2, P.sign + 0.2, t);
      this.look3(lerp(0.75, 0.5, k), 1.55, lerp(5.3, 4.3, k), lerp(0.45, 0.4, k), lerp(1.24, 1.28, k), -0.7, wide ? 34 : 40);
    } else if (t < P.splat + 0.02) {
      this.look3(0.75, 1.5, 4.5, 0.62, 1.3, -0.7, wide ? 34 : 40);
    } else if (t < P.grin + 0.32) {
      const k = smooth(P.splat, P.grin, t);
      this.look3(1.55, 1.5, lerp(2.75, 2.2, k), BOSS.x + 0.05, 1.38, BOSS.z, wide ? 33 : 38);
      this.shake(t, P.splat, 0.05);
    } else {
      const k = smooth(P.grin + 0.32, P.end, t);
      this.look3(lerp(1.0, 1.1, k), 1.45, lerp(4.3, 3.8, k), lerp(0.95, 1.05, k), 1.2, -0.6, wide ? 34 : 40);
    }
    this.flash.position.set(this.lens.tx, this.lens.ty, this.lens.pz - 1);

  }

  private readonly down = new THREE.Vector3(0, -1, 0);
}
