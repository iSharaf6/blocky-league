import * as THREE from 'three';
import { bump, easeIn, lerp, overshoot, ramp, smooth } from '../../game/scenes/core';
import { LAST as D } from '../../game/scenes/more';
import { VU } from '../characters';
import {
  GOLD, INK, Man, arm, arms, bit, blend, head, hip, idle, lean, legs, newPose, person, rest, type Bit, type StageLook,
} from '../sceneStage';
import { shade } from '../palette';
import { trimColour } from '../unveilStage';
import type { SceneClub } from './ground';
import { MoreStage, clockBoxes, handsetBoxes, phoneBoxes, roomBoxes, type Lamps } from './moreKit';
import { crestOnto } from './paint';

/**
 * DEADLINE DAY: every phone in the building at once. The manager has one at each ear and a third on the way, his two
 * scouts are shouting at two more, there is paper from wall to wall, and the fax machine takes hold of his tie. It wins.
 * It sends the tie to somebody, and a very nice copy of it comes out of the other end. Then the clock on the wall, two
 * minutes to go, and he looks at you: well?
 */

const OFFICE: Lamps = { sky: 0x22324a, fog: 0x22324a, near: 60, far: 200, hemiSky: 0xfff4e0, hemiGround: 0xb09a84, hemi: 1.9, sun: 0xfff0d2, sunI: 1.9, fill: 0.45, face: 0.38 };
const TOP = 0.66;
const DESK = { x: 0, z: -0.62 };
const FAX = { x: 1.02, z: -0.44 };
const BOSS = { x: 0, z: -1.42 };
const CLOCK = { x: 0, y: 3.12, z: -2.72, r: 0.66 };

export class DeadlineStage extends MoreStage {
  private readonly boss_: Man;
  private readonly scouts: { m: Man; x: number; z: number; f: number; c: number }[] = [];
  private readonly bases: THREE.Mesh[] = [];
  private readonly sets: THREE.Mesh[] = [];
  private readonly rings: THREE.Mesh[] = [];
  private readonly ear: THREE.Mesh[] = [];
  private readonly fax: THREE.Mesh;
  private readonly roll: THREE.Mesh;
  private readonly copy: THREE.Mesh;
  private readonly strap: THREE.Mesh;
  private readonly stub: THREE.Mesh;
  private readonly lamp: THREE.Mesh;
  private readonly hourHand: THREE.Mesh;
  private readonly minHand: THREE.Mesh;
  private readonly secHand: THREE.Mesh;
  private readonly cord: THREE.Mesh[] = [];
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly v3 = new THREE.Vector3();
  private readonly yUp = new THREE.Vector3(0, 1, 0);
  /** Waiting for your answer: the clock goes on ticking (s). */
  private wait = 0;

  constructor(club: SceneClub, look: StageLook) {
    super(look, 'room');
    this.shadowAt(0, -0.8, 4.4);
    const c1 = club.kit.shirt;
    const trim = trimColour(club.kit);
    // ---- the office: maps with pins in, filing cabinets that will not shut, blinds, night outside
    this.add(this.prop((b) => {
      roomBoxes(b, { w: 13, d: 10, wall: -2.8, floor: [0x7f8fa3, 0x8b9bb0], paint: 0xf1e2c4, band: 0x35506e });
      b.box(-3.4, 2.45, -2.74, 2.3, 1.4, 0.06, 0x8a5a36); b.box(-3.4, 2.45, -2.7, 2.16, 1.26, 0.04, 0xc8ecff);
      for (const [x, y, w, h] of [[-3.95, 2.62, 0.5, 0.5], [-3.7, 2.3, 0.4, 0.3], [-3.0, 2.5, 0.7, 0.44], [-2.75, 2.15, 0.36, 0.3], [-3.3, 2.88, 0.4, 0.2]] as const) b.box(x, y, -2.675, w, h, 0.02, 0x7cc968);
      for (const [x, y] of [[-3.9, 2.7], [-3.1, 2.55], [-2.8, 2.2], [-3.3, 2.9]] as const) { b.box(x, y, -2.62, 0.07, 0.07, 0.1, 0xe8443a); }
      b.box(3.35, 2.45, -2.74, 1.9, 1.5, 0.06, 0xffffff); b.box(3.35, 2.45, -2.7, 1.74, 1.34, 0.04, 0x26335c);
      for (let i = 0; i < 6; i++) b.box(3.35, 3.05 - i * 0.12, -2.66, 1.74, 0.03, 0.05, 0xf6f4ec);
      for (const [x, y] of [[2.8, 2.1], [3.3, 2.0], [3.9, 2.2], [3.6, 1.95]] as const) b.box(x, y, -2.67, 0.1, 0.1, 0.02, 0xffe28a);
      for (const [x, c] of [[-4.9, 0x7b8798], [4.95, 0x6f7b8c]] as const) for (let i = 0; i < 3; i++) { const o = i === 1 ? 0.3 : 0; b.box(x, 0.32 + i * 0.6, -2.3 + o, 0.9, 0.56, 0.8, c, { top: shade(c, 1.12) }); b.box(x, 0.36 + i * 0.6, -1.88 + o, 0.3, 0.06, 0.05, 0xdfe3ea); if (o) for (let k = 0; k < 5; k++) b.box(x - 0.3 + k * 0.15, 0.62 + i * 0.6, -2.05 + o, 0.1, 0.16, 0.3, 0xffffff); }
      // Three desks: his in the middle, one each side turned in.
      const at = (x: number, z: number, w: number, c: number): void => { b.box(x, TOP - 0.05, z, w, 0.1, 0.92, c, { top: shade(c, 1.18) }); b.box(x, TOP / 2 - 0.05, z + 0.38, w - 0.16, TOP - 0.12, 0.06, shade(c, 0.86)); for (const s of [-1, 1]) b.box(x + s * (w / 2 - 0.1), TOP / 2 - 0.05, z, 0.16, TOP - 0.1, 0.8, shade(c, 0.92)); };
      at(DESK.x, DESK.z, 2.7, 0xa8683c);
      at(-2.75, -0.95, 1.5, 0x9a6a4a); at(2.85, -0.95, 1.5, 0x9a6a4a);
      // Towers of paper, mugs, a cactus.
      for (const [x, z, n] of [[-1.16, -0.9, 7], [1.2, -0.95, 4], [-3.2, -1.1, 6], [3.35, -1.15, 11]] as const) for (let i = 0; i < n; i++) b.box(x + 0.02 * ((i * 7) % 5 - 2), TOP + 0.025 + i * 0.05, z, 0.36, 0.046, 0.28, i % 3 === 1 ? 0xe6ddc8 : 0xffffff, { rotY: 0.12 * ((i * 5) % 4 - 1.5) });
      b.box(0.5, TOP + 0.08, -0.26, 0.13, 0.16, 0.13, c1); b.box(0.5, TOP + 0.165, -0.26, 0.1, 0.01, 0.1, 0x4a2e1c);
      b.box(-2.3, TOP + 0.08, -0.7, 0.13, 0.16, 0.13, trim);
      b.box(2.35, TOP + 0.07, -0.72, 0.18, 0.14, 0.18, 0xc9704a); b.box(2.35, TOP + 0.25, -0.72, 0.12, 0.26, 0.12, 0x4fa05a); b.box(2.44, TOP + 0.28, -0.72, 0.1, 0.07, 0.07, 0x4fa05a);
    }, false));
    const crest = this.picture(0.86, 1.0, 90, (g, w, h) => crestOnto(g, club.crest, 0, 0, w, h), true);
    crest.position.set(1.55, 2.75, -2.7);
    this.add(crest);
    const plan = this.picture(0.95, 1.1, 90, (g, w, h) => {
      g.fillStyle = '#fbfbf4'; g.fillRect(0, 0, w, h); g.fillStyle = '#e8443a'; g.fillRect(0, 0, w, h * 0.16);
      for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) { g.fillStyle = y * 6 + x < 27 ? '#c9c2ae' : '#ffd23a'; g.fillRect(8 + x * (w - 12) / 6, h * 0.24 + y * h * 0.15, (w - 12) / 6 - 4, h * 0.11); }
      g.strokeStyle = '#e8443a'; g.lineWidth = 6; g.beginPath(); g.arc(8 + 3.4 * (w - 12) / 6, h * 0.24 + 4.35 * h * 0.15, 12, 0, 7); g.stroke();
    });
    plan.position.set(-1.6, 2.7, -2.7);
    plan.rotation.z = 0.03;
    this.add(plan);

    // ---- the clock, and its three hands
    const face = this.add(this.prop((b) => clockBoxes(b, CLOCK.r, c1), false));
    face.position.set(CLOCK.x, CLOCK.y, CLOCK.z);
    const hand = (w: number, l: number, c: number): THREE.Mesh => { const o = this.add(this.prop((b) => { b.box(0, l / 2 - 0.04, 0, w, l, 0.03, c); }, false)); o.position.set(CLOCK.x, CLOCK.y, CLOCK.z + 0.09); return o; };
    this.hourHand = hand(0.075, 0.3, INK);
    this.minHand = hand(0.055, 0.44, INK);
    this.secHand = hand(0.03, 0.48, 0xe8443a);
    this.minHand.position.z += 0.02;
    this.secHand.position.z += 0.04;
    this.add(this.prop((b) => b.box(CLOCK.x, CLOCK.y, CLOCK.z + 0.14, 0.1, 0.1, 0.04, GOLD), false));

    // ---- the phones: three on his desk, one on each of theirs
    const PH: readonly [number, number, number][] = [[-0.98, -0.5, 0xe8443a], [-0.45, -0.36, 0x2f7be8], [0.12, -0.28, 0xffc52e], [-2.75, -0.75, 0x3cc15a], [2.85, -0.75, 0x8a5cf6]];
    PH.forEach(([x, z, c], i) => {
      const base = this.add(this.prop((b) => phoneBoxes(b, c)));
      base.position.set(x, TOP, z);
      this.bases.push(base);
      const set = this.add(this.prop((b) => handsetBoxes(b, c)));
      this.sets.push(set);
      // (Two arcs over it while it rings.)
      const r = this.add(this.prop((b) => { for (const s of [-1, 1]) { b.box(s * 0.32, 0.34, 0, 0.05, 0.14, 0.03, 0xffd23a); b.box(s * 0.42, 0.42, 0, 0.05, 0.22, 0.03, 0xffd23a); b.box(s * 0.28, 0.44, 0, 0.07, 0.05, 0.03, 0xffd23a); } }, false));
      r.position.set(x, TOP, z);
      this.rings.push(r);
      if (i < 2) { const e = this.prop((b) => handsetBoxes(b, c)); this.ear.push(e); }
    });
    for (let i = 0; i < 2; i++) this.cord.push(this.add(this.prop((b) => { for (let k = 0; k < 10; k++) b.box(0.02 * (k % 2 ? 1 : -1), (k + 0.5) / 10, 0, 0.04, 0.09, 0.04, INK); }, false)));

    // ---- the fax machine, and what goes in one end and comes out of the other
    this.fax = this.add(this.prop((b) => {
      b.box(0, 0.13, 0, 0.72, 0.26, 0.56, 0xd9d6cc, { top: 0xeeece4 });
      b.box(0, 0.36, -0.06, 0.62, 0.22, 0.3, 0xc4c0b2, { top: 0xd9d6cc });
      b.box(0, 0.475, -0.04, 0.5, 0.02, 0.1, INK);
      b.box(-0.315, 0.38, -0.04, 0.02, 0.12, 0.16, INK);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) b.box(0.16 + i * 0.075, 0.262, 0.17 + j * 0.03 - 0.02, 0.05, 0.02, 0.02, 0x6b7688);
      b.box(-0.26, 0.17, 0.285, 0.08, 0.06, 0.02, 0x3cff7a);
      b.box(0, 0.08, 0.285, 0.5, 0.05, 0.02, INK);
    }));
    this.fax.position.set(FAX.x, TOP, FAX.z);
    this.roll = this.add(this.prop((b) => b.box(0, 0.008, 0.5, 0.46, 0.012, 1.0, 0xffffff), false));
    this.copy = this.add(this.picture(0.46, 0.86, 120, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = '#26262e';
      g.fillRect(w * 0.41, h * 0.06, w * 0.18, h * 0.08); g.fillRect(w * 0.37, h * 0.15, w * 0.26, h * 0.6);
      g.beginPath(); g.moveTo(w * 0.37, h * 0.75); g.lineTo(w * 0.5, h * 0.92); g.lineTo(w * 0.63, h * 0.75); g.fill();
      g.fillStyle = '#ffffff'; for (let i = 0; i < 4; i++) g.fillRect(w * 0.37, h * (0.26 + i * 0.13), w * 0.26, h * 0.04);
    }));
    this.strap = this.add(this.prop((b) => { for (let i = 0; i < 6; i++) b.box(0, (i + 0.5) / 6, 0, 0.17, 1 / 6 + 0.004, 0.05, i % 2 ? trim : c1); }));
    this.lamp = this.add(this.prop((b) => { b.box(0, 0, 0, 0.09, 0.09, 0.05, 0xff5a3a); }, false));
    this.lamp.position.set(FAX.x + 0.27, TOP + 0.5, FAX.z);

    // ---- him, and two scouts with their sleeves rolled up
    this.boss_ = this.boss(club, 'worry', 'shock', 'shout', 'happy');
    this.stub = this.wear(this.boss_, 'torso', (b) => { b.box(2.8 * VU, 6.2 * VU, 0, 0.35 * VU, 1.2 * VU, 1.2 * VU, c1); b.box(2.82 * VU, 5.5 * VU, 0.3 * VU, 0.35 * VU, 0.5 * VU, 0.5 * VU, shade(c1, 0.8)); });
    this.ear.forEach((e, i) => { e.position.set((-0.4) * VU, 4.6 * VU, (i ? 1 : -1) * 5.35 * VU); e.rotation.set(Math.PI / 2 * (i ? 1 : -1), 0, Math.PI / 2 - 0.35); this.boss_.rig.head.add(e); });
    const shirts = [0xf6f4ec, 0xcfe3ff];
    ([[-2.75, -1.75, 0.45, 0], [2.85, -1.75, -0.45, 1]] as const).forEach(([x, z, f, c]) => {
      const k = { shirt: shirts[c], shirt2: shirts[c], pattern: 'plain' as const, shorts: 0x3a4152, socks: 0x3a4152, gk: shirts[c] };
      const m = this.cast(person(`scout-${c}`, c ? { skin: 4, hair: 7, hairColor: 6, boots: 0x2a2a30 } : { skin: 0, hair: 0, hairColor: 4, beard: 2, boots: 0x2a2a30 }), k).ready('shout', 'worry', 'shock', 'happy');
      this.wear(m, 'torso', (b) => { for (const s of [-1, 1]) b.box(0, 3.5 * VU, s * 1.9 * VU, 5.3 * VU, 7.1 * VU, 0.8 * VU, c ? 0xe8443a : 0x3cc15a); });
      const e = this.prop((b) => handsetBoxes(b, c ? 0x8a5cf6 : 0x3cc15a));
      e.position.set(-0.4 * VU, 4.6 * VU, (c ? 1 : -1) * 5.35 * VU);
      e.rotation.set(Math.PI / 2 * (c ? 1 : -1), 0, Math.PI / 2 - 0.35);
      m.rig.head.add(e);
      this.scouts.push({ m, x, z, f, c });
    });
    this.fuse();

    // ---- paper: off the desks, off the ceiling fan, everywhere
    const bits: Bit[] = [];
    const n = this.low ? 40 : 90;
    for (let i = 0; i < n; i++) bits.push(bit({ t0: -1 + this.rnd() * 7, life: 2.6, x: -4 + this.rnd() * 8, y: 3.6 + this.rnd() * 0.6, z: -2.2 + this.rnd() * 3.4, vx: (this.rnd() - 0.5) * 1.6, vy: -0.3, vz: (this.rnd() - 0.5), g: 1.6, drag: 1.4, size: 0.24, sx: 1, sy: 0.04, sz: 0.76, spin: 2.6, sway: 0.28, color: i % 7 === 0 ? 0xfff0a8 : i % 11 === 0 ? 0xffc9d8 : 0xffffff, floor: 0.02, stay: true }));
    for (let i = 0; i < (this.low ? 14 : 30); i++) bits.push(bit({ t0: D.slam, life: 1.9, x: 3.2, y: 1.2, z: -1.1, vx: -1 + (this.rnd() - 0.6) * 5, vy: 2.4 + this.rnd() * 3, vz: this.rnd() * 3, g: 4.4, drag: 1.7, size: 0.24, sx: 1, sy: 0.04, sz: 0.76, spin: 5, sway: 0.2, color: 0xffffff, floor: 0.02 }));
    for (let i = 0; i < 12; i++) bits.push(bit({ t0: D.snip, life: 0.7, x: FAX.x - 0.1, y: TOP + 0.4, z: FAX.z + 0.2, vx: (this.rnd() - 0.5) * 3, vy: 1.4 + this.rnd() * 1.6, vz: this.rnd() * 1.6, size: 0.07, sy: 0.3, color: c1, floor: 0.02 }));
    this.bits(bits);

  }

  protected pose(t: number, dt: number): void {
    const { a, b, v, v2 } = this;
    this.lamps(OFFICE);
    if (t >= D.ask) this.wait += dt;
    const T = t + (t >= D.ask ? this.wait : 0);
    // ---- the clock: two minutes to twelve, and it does tick
    const sec = Math.floor(T) + overshoot(0, 0.16, T % 1, 2.4) - 1;
    this.secHand.rotation.z = -((sec + 8) / 60) * Math.PI * 2;
    this.minHand.rotation.z = -((58 + (sec + 8) / 60) / 60) * Math.PI * 2;
    this.hourHand.rotation.z = 0.035;

    // ---- the phones on the desk: the two he answers, and the one that will not stop
    const pick = [D.rings + 0.42, D.rings + 0.82];
    const buzz = (i: number): number => (((t * 1.6 + i * 0.37) % 1) < 0.62 ? 1 : 0);
    this.sets.forEach((s, i) => {
      const up = i < 2 ? smooth(pick[i] - 0.1, pick[i] + 0.12, t) : i === 2 ? 0 : 1;
      const ring_ = up < 0.02 && t < D.cut + 2 ? buzz(i) : 0;
      const q = ring_ * Math.abs(Math.sin(t * 40 + i));
      const o = this.bases[i];
      o.rotation.z = 0.05 * ring_ * Math.sin(t * 46 + i);
      o.position.y = TOP + 0.03 * q;
      s.visible = i < 3 && up < 0.6;
      s.position.set(o.position.x, TOP + 0.19 + 0.1 * q, o.position.z - 0.02);
      s.rotation.z = 0.2 * ring_ * Math.sin(t * 40 + i);
      this.rings[i].visible = ring_ > 0;
      this.rings[i].scale.setScalar(0.9 + 0.2 * Math.sin(t * 30));
    });
    this.ear.forEach((e, i) => { e.visible = t > pick[i] + 0.02 && (i === 0 ? t < D.tie - 0.02 || t > D.cut : true); });

    // ---- the manager: left ear, right ear, no hands left; then the fax has him
    const m = this.boss_;
    idle(a, t, 0);
    const l = smooth(pick[0] - 0.24, pick[0] + 0.1, t), r = smooth(pick[1] - 0.24, pick[1] + 0.1, t);
    arm(a, false, lerp(1.2, 2.1, l), lerp(0.1, 0.62, l), 0);
    arm(a, true, lerp(1.2, 2.1, r), lerp(0.1, 0.62, r), 0);
    const yak = Math.sin(t * 6.4) > 0 ? 1 : -1;
    head(a, 0.04 * Math.sin(t * 15), 0.42 * yak * smooth(D.rings + 1.1, D.rings + 1.3, t) * (1 - smooth(D.tie - 0.3, D.tie, t)), 0.12 * yak);
    lean(a, 0.1);
    hip(a, 0.02 * Math.abs(Math.sin(t * 13)));
    let x = BOSS.x, face = 0.05 * yak;
    // It has the end of his tie. He pulls; it pulls.
    const caught = smooth(D.tie - 0.12, D.tie + 0.02, t) * (1 - smooth(D.snip - 0.01, D.snip + 0.04, t));
    const tug = Math.sin((t - D.tug) * 15) * smooth(D.tug - 0.1, D.tug + 0.1, t);
    const lost = 0.5 + 0.5 * ramp(D.tie, D.snip, t);
    if (caught > 0) {
      rest(b);
      // (Side on to it, heels in, the tie as tight as a clothes line between them.)
      arm(b, true, 1.7, 0.75);
      arm(b, false, 1.95, 0.55);
      lean(b, lerp(-0.1, 0.34, lost) + 0.13 * tug);
      head(b, -0.12 + 0.1 * tug, -0.42, 0.14 * tug);
      legs(b, 0, 0, 0.1);
      blend(a, a, b, caught);
      x = lerp(BOSS.x, lerp(-0.42, -0.2, lost) + 0.05 * tug, caught);
      face = lerp(face, 0.95, caught);
    }
    // Snip: and over backwards he nearly goes.
    const free = smooth(D.snip - 0.01, D.snip + 0.06, t);
    if (free > 0) {
      const back = bump(D.snip, 0.55, t);
      rest(b);
      arms(b, 0.8 + 1.2 * back, 0.85);
      lean(b, -0.5 * back);
      head(b, -0.2 * back + 0.3 * smooth(D.snip + 0.5, D.snip + 0.64, t) * (1 - smooth(D.cut - 0.1, D.cut + 0.05, t)), 0);
      blend(a, a, b, free);
      x = lerp(-0.2, 0, smooth(D.snip, D.cut, t)) - 0.16 * back;
      face = lerp(0.95, 0, smooth(D.snip, D.snip + 0.3, t));
    }
    // Then two empty hands, and a look at you: well?
    const well = smooth(D.cut, D.cut + 0.25, t);
    if (well > 0) {
      rest(b);
      const tw = overshoot(D.cut + 0.2, D.cut + 0.45, t, 2);
      arms(b, 0.55 + 0.42 * tw, 0.62 + 0.4 * tw);
      head(b, -0.06, 0.06 * Math.sin(T * 1.7), 0.12 * tw);
      hip(b, 0.02 * tw);
      b[24] = 1 + 0.012 * Math.sin(T * 2.6);
      blend(a, a, b, well);
    }
    m.p.set(a);
    m.put(x, BOSS.z, face, 0);
    m.face(t < D.rings + 1.0 ? 'worry' : t < D.tie - 0.02 ? 'shout' : t < D.snip + 0.55 ? 'shock' : t < D.cut + 0.1 ? 'worry' : 'happy');
    m.apply();
    if (this.tie) this.tie.visible = t < D.tie - 0.12;
    this.stub.visible = t >= D.tie - 0.12;
    // The tie: neck to slot, tight as a string, and then all of it down the hatch.
    m.at.updateMatrixWorld(true);
    m.rig.torso.localToWorld(v.set(2.9 * VU, 6.2 * VU, 0));
    this.root.worldToLocal(v);
    v2.set(FAX.x - 0.33, TOP + 0.38, FAX.z - 0.04);
    this.strap.visible = t > D.tie - 0.14 && t < D.snip + 0.2;
    if (this.strap.visible) {
      const reach = smooth(D.tie - 0.14, D.tie, t);
      const gone = easeIn(D.snip, D.snip + 0.2, t);
      this.v3.lerpVectors(v, v2, gone);
      if (reach < 1) v2.lerpVectors(v, v2, reach);
      this.span(this.strap, this.v3, v2);
    }
    // ---- the fax: it shakes, it hums, its little lamp goes mad, and out comes the copy
    const busy = t > D.tie - 0.1 && t < D.cut + 0.2 ? 1 : 0.15;
    this.fax.position.set(FAX.x + 0.008 * busy * Math.sin(t * 62), TOP + 0.012 * busy * Math.abs(Math.sin(t * 47)), FAX.z);
    this.fax.rotation.z = 0.03 * tug * caught;
    this.lamp.visible = Math.sin(t * (busy > 0.5 ? 34 : 9)) > 0;
    const feed = ramp(D.slam, D.snip, t);
    const lead = ramp(D.snip + 0.12, D.cut + 0.1, t);
    this.roll.position.set(FAX.x, TOP + 0.03, FAX.z + 0.28);
    // (Down over the front of the desk.)
    this.roll.rotation.x = 1.25;
    this.roll.scale.set(1, 1, 0.12 + 0.4 * feed + 0.0);
    this.copy.visible = lead > 0;
    this.copy.position.set(FAX.x, TOP + 0.1 - 0.62 * lead + 0.12, FAX.z + 0.44 + 0.08 * lead);
    this.copy.rotation.set(-0.22 + 0.06 * Math.sin(T * 3), 0, 0.02 * Math.sin(T * 2));
    this.copy.scale.set(1, Math.max(0.05, lead), 1);

    // ---- the cords from his ears to the desk
    this.cord.forEach((c, i) => {
      const e = this.ear[i];
      c.visible = e.visible && t > pick[i] + 0.1;
      if (!c.visible) return;
      this.onHead(m, 0.6, 1.6, (i ? 1 : -1) * 5.6, v);
      const o = this.bases[i].position;
      this.span(c, v2.set(o.x, o.y + 0.16, o.z), v);
    });

    // ---- the scouts: one arguing, one who has had enough and slams the lot down
    for (const { m: p, x: sx, z, f, c } of this.scouts) {
      idle(a, t, c + 3);
      arm(a, c === 1, 2.1, 0.62);
      const wag = Math.sin(t * (c ? 9 : 7.4));
      arm(a, c !== 1, 1.35 + 0.42 * wag, 0.35, 0.1);
      lean(a, 0.12 + 0.05 * wag);
      head(a, 0.06 * wag, 0.2 * (c ? 1 : -1));
      if (c) {
        const w = smooth(D.slam - 0.34, D.slam - 0.08, t) * (1 - smooth(D.slam - 0.05, D.slam + 0.02, t));
        const h = smooth(D.slam - 0.05, D.slam + 0.02, t) * (1 - smooth(D.slam + 0.5, D.slam + 0.8, t));
        if (w > 0) { arm(a, false, lerp(a[14], 3.1, w), 0.35); hip(a, 0.08 * w); }
        if (h > 0) { arm(a, false, lerp(a[14], 0.95, h), 0.3); lean(a, 0.42 * h); }
      }
      if (t > D.tie + 0.1 && t < D.cut) { head(a, 0, (c ? 1 : -1) * -0.65); }
      p.p.set(a);
      p.put(sx, z, f, 0.02 * Math.abs(wag));
      p.face(t > D.tie + 0.1 && t < D.cut ? 'shock' : t > D.cut ? 'worry' : 'shout');
      p.apply();
    }

    // ---- the lens: the whole mess; in on the tie; and back, with the clock over his head
    const wide = this.aspect > 1.9;
    if (t < D.tie - 0.34) {
      const k = smooth(0, D.tie, t);
      this.look3(lerp(-0.5, 0.25, k), lerp(1.75, 1.6, k), lerp(4.9, 4.2, k), lerp(-0.15, 0.1, k), lerp(1.42, 1.38, k), -1.2, wide ? 37 : 44);
      this.shake(t, D.slam, 0.07);
    } else if (t < D.cut) {
      const k = smooth(D.tie - 0.3, D.snip, t);
      this.look3(lerp(0.75, 0.62, k), 1.45, lerp(2.95, 2.5, k), lerp(0.34, 0.4, k), lerp(1.12, 1.08, k), -0.85, wide ? 36 : 42);
      this.shake(t, D.snip, 0.05);
    } else {
      const k = smooth(D.cut, D.ask + 0.4, t);
      this.look3(0, lerp(1.7, 1.75, k), lerp(3.9, 3.5, k), 0, lerp(2.0, 1.86, k), -2.0, wide ? 38 : 44);
    }
  }

  /** Stretch a unit prop (its own +y) from one point to another. */
  private span(o: THREE.Mesh, from: THREE.Vector3, to: THREE.Vector3): void {
    o.position.copy(from);
    const d = this.d.subVectors(to, from);
    const l = Math.max(0.01, d.length());
    o.quaternion.setFromUnitVectors(this.yUp, d.multiplyScalar(1 / l));
    o.scale.set(1, l, 1);
  }
  private readonly d = new THREE.Vector3();

  /** (For the runner: the second the choice is put to you.) */
  static readonly ASK = D.ask;
}
