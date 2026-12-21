import * as THREE from 'three';
import { bump, clamp01, easeIn, easeOut, lerp, overshoot, ramp, smooth } from '../../game/scenes/core';
import { DRAW as D, type DrawTone } from '../../game/scenes/more';
import { VU } from '../characters';
import {
  CREAM, GOLD, GOLD_L, INK, Man, arm, arms, bit, blend, cheerPose, clapPose, cupBoxes, fitText, head, hip, idle, lean, legs, newPose, person, rest,
  type Bit, type StageLook,
} from '../sceneStage';
import { trimColour } from '../unveilStage';
import type { BoxBuilder } from '../voxel';
import type { SceneClub } from './ground';
import { MoreStage, roundBoxes, type Lamps } from './moreKit';
import { crestOnto } from './paint';

/**
 * THE CUP DRAW: a television stage, a glass bowl of gold balls, and your captain with his fingers crossed. You tap a
 * ball; it hops out of the bowl into his hands, he cracks it open like an egg, and up comes a crest. Then his face:
 * an easy one and he cannot believe his luck, a hard one and his knees go, your rivals and the whole studio goes red.
 * (Who it is was drawn long ago by meta/cup.ts: whichever ball you pick, they are in it.)
 */

export interface DrawnClub { name: string; crest: Int32Array; colour: number; colour2: number }

const BOWL = { x: 0, y: 1.0, z: -0.55, r: 0.62 };
const CAP = { x: 1.62, z: -0.35 };
const HOST = { x: -1.5, z: -0.7 };
const BALL_R = 0.165;

const STUDIO: Lamps = { sky: 0x101a44, fog: 0x101a44, near: 60, far: 200, hemiSky: 0xcfdcff, hemiGround: 0x4a4f86, hemi: 1.55, sun: 0xfff3dc, sunI: 2.0, fill: 0.5, face: 0.4 };
const MOOD: { readonly [t in DrawTone]: Lamps } = {
  easy: { ...STUDIO, hemiSky: 0xfff0c8, hemiGround: 0x8a7a4a, hemi: 1.9, sunI: 2.4 },
  hard: { ...STUDIO, hemiSky: 0x9fc0ff, hemiGround: 0x2a3a72, hemi: 1.25, sun: 0xcfe0ff, sunI: 1.5 },
  rival: { ...STUDIO, hemiSky: 0xff9a86, hemiGround: 0x6a1f2a, hemi: 1.7, sun: 0xffc0a0, sunI: 2.0 },
};

export class CupDrawStage extends MoreStage {
  private readonly cap: Man;
  private readonly host: Man;
  private readonly balls: THREE.Mesh[] = [];
  private readonly spots: { x: number; y: number; z: number }[] = [];
  private readonly halfA: THREE.Mesh;
  private readonly halfB: THREE.Mesh;
  private readonly card: THREE.Group = new THREE.Group();
  private readonly rays: THREE.Mesh;
  private readonly bowl = new THREE.Group();
  private readonly cupProp: THREE.Mesh;
  private readonly sweat: THREE.Mesh[] = [];
  private readonly steam: THREE.InstancedMesh;
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly c = newPose();
  private readonly v = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  /** The ball picked (its place in the bowl), and the clock of the waiting before it. */
  private pick = -1;
  private wait = 0;

  constructor(club: SceneClub, opp: DrawnClub, private readonly tone: DrawTone, round: string, look: StageLook) {
    super(look, 'room');
    this.shadowAt(0, -0.4, 5);
    const c1 = club.kit.shirt;
    const trim = trimColour(club.kit);
    // ---- the studio: a shiny floor with a lit edge, a curtain, gold stars, the round in lights
    this.add(this.prop((b) => {
      for (let x = -8; x < 8; x++) for (let z = -5; z < 7; z++) b.box(x + 0.5, -0.05, z + 0.5, 1, 0.1, 1, (x + z) & 1 ? 0x24306a : 0x2b397c);
      b.box(0, 0.02, -0.4, 6.4, 0.06, 3.3, 0x35479a, { top: 0x4257b4 });
      b.box(0, 0.03, 1.27, 6.4, 0.07, 0.08, GOLD_L);
      for (const s of [-1, 1]) b.box(s * 3.2, 0.03, -0.4, 0.08, 0.07, 3.4, GOLD_L);
      for (let i = 0; i < 34; i++) b.box(-8.25 + i * 0.5, 2.6, -3.7 + (i % 2) * 0.12, 0.52, 5.4, 0.3, i % 2 ? 0x3b2c8a : 0x4a39a4);
      for (const [x, y, k] of [[-3.9, 3.5, 1], [-3.1, 2.5, 0.7], [3.8, 3.55, 0.9], [3.2, 2.6, 0.7], [-4.6, 2.0, 0.6], [4.7, 2.1, 1], [2.75, 3.95, 0.5], [-2.7, 3.9, 0.5]] as const) star(b, x, y, -3.4, 0.17 * k);
      // The table: a drum in the club's colours with a gold lip.
      b.box(BOWL.x, 0.45, BOWL.z, 0.9, 0.9, 0.9, c1);
      b.box(BOWL.x, 0.45, BOWL.z, 1.16, 0.88, 0.62, c1);
      b.box(BOWL.x, 0.45, BOWL.z, 0.62, 0.88, 1.16, c1);
      b.box(BOWL.x, 0.94, BOWL.z, 1.3, 0.1, 1.3, GOLD, { top: GOLD_L });
      b.box(BOWL.x, 0.2, BOWL.z, 1.2, 0.1, 0.66, trim);
      b.box(BOWL.x, 0.2, BOWL.z, 0.66, 0.1, 1.2, trim);
      // The cup's own stand, at the back.
      b.box(-0.02, 0.6, -2.7, 1.0, 1.2, 0.8, 0x26306a, { top: GOLD });
      // Two lamps on stalks.
      for (const s of [-1, 1]) {
        b.box(s * 4.3, 1.4, -2.2, 0.1, 2.8, 0.1, 0x2a2d3a);
        b.box(s * 4.2, 2.85, -2.1, 0.5, 0.4, 0.4, 0x3a3f52);
        b.box(s * 4.05, 2.8, -1.92, 0.36, 0.3, 0.1, 0xfff6cf);
      }
    }));
    const sign = this.picture(4.6, 0.82, 110, (g, w, h) => {
      g.fillStyle = '#26262e';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ffd23a';
      g.lineWidth = 8;
      g.strokeRect(4, 4, w - 8, h - 8);
      fitText(g, round, w / 2, h / 2, w - 44, h * 0.6, 0xffd23a);
    });
    sign.position.set(0, 4.05, -3.32);
    this.add(sign);
    this.cupProp = this.add(this.prop((b) => cupBoxes(b, 0.95)));
    this.cupProp.position.set(-0.02, 1.2, -2.7);

    // ---- the bowl, and the balls in it
    const glass = this.own(new THREE.LatheGeometry([[0.2, 0], [0.42, 0.06], [0.6, 0.26], [0.64, 0.5], [0.58, 0.74], [0.5, 0.84]].map(([x, y]) => new THREE.Vector2(x, y)), 10));
    const glassMat = this.own(new THREE.MeshLambertMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false, flatShading: true, emissive: 0x2a4a66 }));
    const g = new THREE.Mesh(glass, glassMat);
    this.bowl.add(g);
    this.bowl.add(this.prop((b) => {
      for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2; b.box(Math.cos(a) * 0.52, 0.86, Math.sin(a) * 0.52, 0.17, 0.05, 0.05, 0xf2fbff, { rotY: -a + Math.PI / 2 }); }
      b.box(0, 0.02, 0, 0.5, 0.05, 0.5, 0xd8f0ff);
      // (Two glints, so it reads as glass.)
      b.box(-0.44, 0.52, 0.38, 0.05, 0.3, 0.05, 0xffffff, { rotY: 0.8 });
      b.box(-0.36, 0.72, 0.4, 0.05, 0.08, 0.05, 0xffffff, { rotY: 0.8 });
    }, false));
    this.bowl.position.set(BOWL.x, BOWL.y, BOWL.z);
    this.add(this.bowl);
    const put = (n: number, r: number, y: number, a0: number) => { for (let i = 0; i < n; i++) { const a = a0 + (i / n) * Math.PI * 2; this.spots.push({ x: Math.cos(a) * r, y, z: Math.sin(a) * r }); } };
    put(4, 0.33, 0.62, 0.78);
    put(1, 0, 0.76, 0);
    put(6, 0.4, 0.36, 0.2);
    put(4, 0.2, 0.18, 0.5);
    this.spots.forEach(() => this.balls.push(this.add(this.prop((b) => drawBall(b, BALL_R)))));
    const half = (s: number) => this.add(this.prop((b) => {
      const R = 0.23;
      if (s > 0) roundBoxes(b, R, GOLD, 0, 0, 0, 8, 4, 8, GOLD_L);
      else roundBoxes(b, R, GOLD, 0, 0, 0, 8, 0, 4);
      b.box(0, s * 0.02, 0, R * 1.5, 0.05, R * 1.5, 0xfff6d8);
    }));
    this.halfA = half(1);
    this.halfB = half(-1);

    // ---- the card: their crest on a big round edged board, a burst of light behind it
    const board = this.picture(1.12, 1.3, 170, (c, w, h) => {
      c.fillStyle = '#fbfbf4';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#26262e';
      c.lineWidth = 11;
      c.strokeRect(5.5, 5.5, w - 11, h - 11);
      crestOnto(c, opp.crest, 16, 18, w - 32, h - 36);
    });
    this.card.add(board);
    this.card.add(this.prop((b) => b.box(0, 0, -0.035, 1.16, 1.34, 0.05, INK)));
    this.add(this.card);
    const ray = this.own(new THREE.BufferGeometry());
    const pos: number[] = [], col: number[] = [];
    const [ra, rb] = [new THREE.Color(opp.colour), new THREE.Color(0xffe9a0)];
    for (let i = 0; i < 14; i++) {
      const a0 = (i / 14) * Math.PI * 2, a1 = a0 + (Math.PI / 14) * 1.05;
      pos.push(0, 0, 0, Math.cos(a0) * 2.5, Math.sin(a0) * 2.5, 0, Math.cos(a1) * 2.5, Math.sin(a1) * 2.5, 0);
      const c = i % 2 ? ra : rb;
      for (let k = 0; k < 3; k++) col.push(c.r, c.g, c.b);
    }
    ray.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    ray.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.rays = this.add(new THREE.Mesh(ray, this.own(new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }))));

    // ---- the captain, and a host with a very shiny jacket
    this.cap = this.cast(club.captain, club.strip, club.captain.role === 'GK').ready('happy', 'shock', 'worry', 'angry', 'joy');
    const jacket = { shirt: GOLD, shirt2: GOLD_L, pattern: 'stripes' as const, shorts: 0x26262e, socks: 0x26262e, gk: GOLD };
    this.host = this.cast(person('draw-host', { skin: 3, hair: 6, hairColor: 6, beard: 0, boots: 0x111118 }), jacket).ready('happy', 'joy', 'shock');
    this.wear(this.host, 'torso', (b) => {
      b.box(2.6 * VU, 5.1 * VU, 0, 0.4 * VU, 3.4 * VU, 2.8 * VU, CREAM);
      for (const s of [-1, 1]) b.box(2.9 * VU, 6.2 * VU, s * 0.95 * VU, 0.5 * VU, 1.3 * VU, 1.3 * VU, 0xe8443a);
      b.box(3.0 * VU, 6.2 * VU, 0, 0.6 * VU, 0.8 * VU, 0.7 * VU, 0xb52c26);
    });
    for (let i = 0; i < 3; i++) this.sweat.push(this.add(this.prop((b) => { b.box(0, 0, 0, 0.09, 0.11, 0.09, 0x6fd6ff); b.box(0, 0.075, 0, 0.045, 0.06, 0.045, 0xd8f6ff); }, false)));
    this.fuse();
    const bits: Bit[] = [];
    const at = { x: CAP.x - 0.35, y: 1.5, z: CAP.z + 0.6 };
    if (tone === 'easy') bits.push(...this.confetti(90, D.look + 0.1, CAP.x - 0.6, 1.8, CAP.z, 6, [c1, trim, GOLD, 0xffffff], 6));
    for (let i = 0; i < 26; i++) { const a = this.rnd() * 6.28; bits.push(bit({ t0: D.open, life: 0.8, ...at, vx: Math.cos(a) * 2.6, vy: Math.sin(a) * 2.6 + 0.6, vz: this.rnd(), g: 1.4, drag: 2.6, size: 0.07, color: i % 2 ? GOLD_L : 0xffffff, floor: -9 })); }
    this.bits(bits);
    // (Your rivals: steam out of both his ears.)
    const puffs: Bit[] = [];
    if (tone === 'rival') for (let i = 0; i < 40; i++) {
      const s = i % 2 ? 1 : -1;
      puffs.push(bit({ t0: D.look + 0.25 + Math.floor(i / 8) * 0.42 + this.rnd() * 0.12, life: 0.7, x: CAP.x + s * 0.42, y: 1.48, z: CAP.z, vx: s * (1.8 + this.rnd()), vy: 0.4 + this.rnd() * 0.5, vz: (this.rnd() - 0.5) * 0.7, g: -0.8, drag: 2.6, size: 0.17, spin: 2, color: i % 3 ? 0xffffff : 0xffd9cf, floor: -9 }));
    }
    if (tone === 'rival') for (let i = 0; i < 34; i++) puffs.push(bit({ t0: D.look + 0.8, life: 1.1, x: CAP.x - 0.1, y: 1.0, z: CAP.z + 0.55, vx: (this.rnd() - 0.5) * 4.4, vy: 1.2 + this.rnd() * 3, vz: this.rnd() * 2.2, size: 0.09, color: i % 3 ? GOLD : GOLD_L, floor: 0.06 }));
    this.steam = this.bits(puffs);
  }

  /** You have picked: the ball nearest the tap (across and up the picture, -1 to 1), or the one on top. */
  choose(nx?: number, ny?: number): void {
    if (this.pick >= 0) return;
    let best = 4, d = Infinity;
    if (nx !== undefined && ny !== undefined) {
      this.cam.updateMatrixWorld();
      this.spots.forEach((s, i) => {
        this.v.set(BOWL.x + s.x, BOWL.y + s.y, BOWL.z + s.z);
        this.root.localToWorld(this.v).project(this.cam);
        // (Those in front win a tie.)
        const q = Math.hypot((this.v.x - nx) * this.aspect, this.v.y - ny) - s.z * 0.02 - s.y * 0.05;
        if (q < d) { d = q; best = i; }
      });
    }
    this.pick = best;
  }

  protected pose(t: number, dt: number): void {
    const { a, b, v, v2, tone } = this;
    const waiting = t <= 0 && this.pick < 0;
    if (waiting) this.wait += dt;
    else if (this.pick < 0) this.pick = 4;
    const w = this.wait;
    const T = w + Math.max(0, t);
    // ---- the light turns with the news
    this.lamps(STUDIO, MOOD[tone], smooth(D.look - 0.05, D.look + 0.25, t));

    // ---- the bowl and the balls in it: they jostle while they wait, and close up when one goes
    const kick = bump(0, 0.16, t);
    this.bowl.scale.set(1 + 0.06 * kick, 1 - 0.09 * kick, 1 + 0.06 * kick);
    this.balls.forEach((o, i) => {
      const s = this.spots[i];
      const j = t <= 0 ? Math.max(0, Math.sin(w * 2.4 + i * 1.9)) ** 8 : 0;
      o.visible = i !== this.pick || t < D.catch;
      o.position.set(BOWL.x + s.x, BOWL.y + s.y + 0.09 * j + 0.05 * bump(0.02, 0.3, t), BOWL.z + s.z);
      o.rotation.set(i * 1.3 + j * 0.5, i * 2.1, i * 0.7);
    });

    // ---- the captain
    const m = this.cap;
    const face0 = -0.42;
    let face = face0;
    let hop = 0;
    if (t < D.fly) {
      // Fingers crossed, up on his toes, eyes on the bowl.
      idle(a, T, 3);
      arms(a, 1.95 + 0.05 * Math.sin(T * 9), 0, 0.5);
      hip(a, 0.03 * Math.abs(Math.sin(T * 6)));
      head(a, -0.02, -0.55, 0.05 * Math.sin(T * 3));
    } else {
      rest(a);
      arms(a, 1.9, 0, 0.5);
      head(a, -0.02, -0.55);
    }
    // Hands out for it; it lands heavy.
    rest(b);
    const got = bump(D.catch - 0.02, 0.3, t);
    arms(b, 1.42 - 0.35 * got, 0, 0.2);
    lean(b, 0.05 + 0.14 * got);
    legs(b, 0.12 * got, -0.12 * got, 0.1);
    hip(b, -0.05 * got);
    head(b, 0.12 + 0.1 * got, 0);
    blend(a, a, b, smooth(D.fly, D.catch - 0.12, t));
    face = lerp(face0, -0.16, smooth(D.fly, D.catch, t));
    // A wobble with it at his ear, then he cracks it.
    const crack = smooth(D.open - 0.32, D.open - 0.2, t);
    if (crack > 0) {
      const pull = easeOut(D.open - 0.02, D.open + 0.14, t);
      rest(b);
      const strain = Math.sin(t * 60) * 0.03 * (1 - pull);
      arms(b, 1.42 + strain, 0.0 + 0.42 * pull, 0.22 - 0.22 * pull);
      head(b, 0.12 - 0.2 * pull, 0.1 * pull, 0.08 * (1 - pull));
      lean(b, 0.1 - 0.16 * pull);
      blend(a, a, b, crack);
    }
    const see = smooth(D.look - 0.04, D.look + 0.1, t);
    if (see > 0) {
      const u = t - D.look;
      rest(b);
      if (tone === 'easy') {
        // He looks, he looks at you, and he goes off like a firework.
        cheerPose(b, t, 2);
        hop = 0.42 * Math.abs(Math.sin(Math.max(0, u - 0.12) * 7.4)) * smooth(0.1, 0.2, u);
        face = -0.1 + 0.16 * Math.sin(u * 5);
      } else if (tone === 'hard') {
        // His knees knock. The rest of him would like to go home.
        const j = Math.sin(t * 30);
        arms(b, 0.72, 0.42);
        legs(b, 0.1 + 0.1 * j, 0.1 - 0.1 * j, -0.05 * j);
        hip(b, -0.05 + 0.012 * j);
        lean(b, -0.1);
        head(b, 0.02 + 0.13 * bump(0.45, 0.35, u), 0.08 * Math.sin(u * 3));
        // An idea: shut it again, hold it out, and nobody need ever know.
        const shut = smooth(0.95, 1.2, u);
        if (shut > 0) {
          rest(this.c);
          arms(this.c, 1.42, 0, 0.2);
          lean(this.c, 0.08 + 0.12 * bump(1.2, 0.3, u));
          head(this.c, -0.02, 0.1, 0.16 * smooth(1.25, 1.45, u));
          hip(this.c, 0.02 * Math.abs(Math.sin(u * 9)));
          blend(b, b, this.c, shut);
          face = lerp(-0.16, -0.62, smooth(1.2, 1.5, u));
        }
      } else {
        // Slowly, very slowly, round to you.
        const wind = smooth(0.45, 0.72, u) * (1 - smooth(0.76, 0.82, u));
        const crush = smooth(0.76, 0.84, u) * (1 - smooth(1.15, 1.4, u));
        const stamp = Math.max(0, Math.sin((u - 1.35) * 9)) * smooth(1.3, 1.4, u);
        arms(b, lerp(0.62, 1.35, Math.max(wind, crush)), 0.42 + 0.55 * wind - 0.4 * crush, 0.34 * crush);
        lean(b, 0.2 + 0.03 * Math.sin(t * 22) - 0.18 * wind + 0.12 * crush);
        legs(b, 0.75 * stamp, 0, 0.16);
        hip(b, 0.05 * stamp);
        head(b, 0.1 - 0.05 * stamp, 0.02 * Math.sin(t * 24));
      }
      blend(a, a, b, see);
    }
    m.p.set(a);
    m.put(CAP.x, CAP.z, face, hop + 0.05);
    m.face(t < D.fly ? 'worry' : t < D.open - 0.32 ? 'happy' : t < D.open + 0.02 ? 'worry' : t < D.look ? 'shock' : tone === 'easy' ? (t < D.look + 0.2 ? 'happy' : 'joy') : tone === 'hard' ? (t < D.look + 0.4 ? 'shock' : t < D.look + 1.2 ? 'worry' : 'happy') : 'angry');
    m.apply();

    // ---- the ball: out of the bowl, over, and into his hands
    this.hands(m, v);
    v.z += 0.17;
    const p = this.pick < 0 ? null : this.balls[this.pick];
    const inHands = t >= D.catch && t < D.open;
    if (p && t > 0 && t < D.catch) {
      const s = this.spots[this.pick];
      const out = ramp(0.04, D.fly, t);
      const over = ramp(D.fly, D.catch, t);
      const y0 = BOWL.y + s.y;
      if (over <= 0) p.position.set(lerp(BOWL.x + s.x, 0, out), lerp(y0, 2.25, easeOut(0, 1, out)), lerp(BOWL.z + s.z, BOWL.z + 0.35, out));
      else p.position.set(lerp(0, v.x, over), lerp(2.25, v.y, easeIn(0, 1, over)) + 0.12 * bump(0, 1, over), lerp(BOWL.z + 0.35, v.z, over));
      p.rotation.set(t * 9, t * 5, 0);
      const st = bump(0.04, 0.26, t);
      p.scale.set((1 - 0.2 * st) * lerp(1, 1.25, over), (1 + 0.3 * st) * lerp(1, 1.25, over), (1 - 0.2 * st) * lerp(1, 1.25, over));
    }
    const split = easeOut(D.open - 0.02, D.open + 0.14, t) * (tone === 'hard' ? 1 - smooth(D.look + 0.95, D.look + 1.18, t) : 1);
    for (const [o, s] of [[this.halfA, 1], [this.halfB, -1]] as const) {
      o.visible = t >= D.catch;
      if (!o.visible) continue;
      if (inHands) {
        const sh = Math.sin(t * 60) * 0.012 * smooth(D.open - 0.32, D.open - 0.2, t);
        o.position.set(v.x + sh, v.y + 0.02, v.z);
        o.rotation.set(0, 0.2, 0);
      } else {
        // (A half in each hand from here on.)
        this.hand(m, s > 0, v2, 0.14);
        o.position.lerpVectors(v, v2, split);
        o.rotation.set(0, 0.2, s * 1.2 * split);
        const go = tone === 'rival' ? D.look + 0.8 : tone === 'easy' ? D.look + 0.14 : Infinity;
        if (tone === 'rival') o.visible = t < go;
        else if (t > go) {
          // (Thrown over his shoulders: they rock on the floor and lie still.)
          const q = t - go;
          const fall = Math.min(1, q / 1.15);
          const y1 = Math.max(0.2, o.position.y + 4.4 * q - 5.2 * q * q);
          o.position.set(CAP.x + (s > 0 ? -1 : 1) * lerp(0.5, 1.25, fall), y1 + 0.06 * bump(1.15, 0.2, q), CAP.z + lerp(0.2, -0.6, fall));
          o.rotation.set((1 - fall) * 9, 0.4 * s, (s > 0 ? Math.PI : 0) + 0.3 * Math.sin(q * 14) * Math.exp(-q * 2.4));
        }
      }
    }

    // ---- the card
    const up = overshoot(D.open, D.open + 0.34, t, 2.2);
    this.card.visible = t > D.open;
    this.rays.visible = t > D.open + 0.06;
    const cx = CAP.x - 1.12, cy = 1.62, cz = CAP.z + 0.5;
    const slam = 1 + 0.18 * bump(D.look - 0.02, 0.24, t);
    this.card.position.set(lerp(CAP.x - 0.3, cx, up), lerp(1.0, cy, up) + 0.025 * Math.sin(t * 3), cz);
    this.card.rotation.set(0, 0.12, lerp(-0.9, -0.05, up) + 0.02 * Math.sin(t * 2.4));
    this.card.scale.setScalar(Math.max(0.02, lerp(0.1, 1, clamp01(up)) * slam));
    this.rays.position.set(cx - 0.05, cy + 0.1, -1.5);
    this.rays.rotation.set(0, 0.12, t * 0.5);
    this.rays.scale.setScalar(Math.max(0.01, overshoot(D.open + 0.05, D.open + 0.45, t, 1.4) * (this.look.calm ? 0.8 : 1)));

    // ---- the host, always delighted
    const h = this.host;
    idle(a, T, 7);
    arm(a, true, 1.25 + 0.08 * Math.sin(T * 4), 0.1, 0.35);
    arm(a, false, 0.95, 0.5);
    head(a, -0.03, 0.12 * Math.sin(T * 1.6));
    if (t > D.fly) {
      rest(b);
      arms(b, 1.9, 0.75);
      head(b, -0.12, 0.35);
      blend(a, a, b, smooth(D.fly, D.fly + 0.2, t));
    }
    if (t > D.look) {
      if (tone === 'easy') clapPose(b, t, 3, 14);
      else {
        rest(b);
        arms(b, 2.35, 0.12, 0.34);
        // (No. No swaps.)
        head(b, 0.05, 0.4 + (tone === 'hard' ? 0.4 * Math.sin((t - D.look) * 13) * smooth(D.look + 1.4, D.look + 1.5, t) : 0));
      }
      blend(a, a, b, smooth(D.look + 0.05, D.look + 0.3, t));
    }
    h.p.set(a);
    h.put(HOST.x, HOST.z, 0.45, 0.05);
    h.face(t > D.look ? (tone === 'easy' ? 'happy' : 'shock') : t > 0 ? 'joy' : 'happy');
    h.apply();
    // The cup behind them would rather not watch either.
    this.cupProp.position.x = -0.02 + (tone === 'hard' ? 0.02 * Math.sin(t * 34) * smooth(D.look, D.look + 0.2, t) : 0);

    // ---- drops of sweat off a frightened man
    this.sweat.forEach((o, i) => {
      o.visible = tone === 'hard' && t > D.look + 0.2;
      if (!o.visible) return;
      const u = ((t * 1.5 + i * 0.34) % 1 + 1) % 1;
      const s = i % 2 ? 1 : -1;
      o.position.set(CAP.x + s * (0.45 + 0.35 * u), 1.62 + 0.5 * u - 0.95 * u * u, CAP.z + 0.35);
      o.scale.setScalar(1.35 * (1 - 0.5 * u));
    });
    this.steam.visible = tone === 'rival';

    // ---- the lens
    const wide = this.aspect > 1.9;
    if (t < D.fly) {
      const q = smooth(0, 2.4, T) * 0.7 + 0.3 * smooth(0, D.fly, t);
      this.look3(0.05, lerp(1.95, 1.85, q), lerp(5.2, 4.55, q), 0, lerp(1.35, 1.42, q), -0.5, wide ? 33 : 38);
    } else {
      const q = smooth(D.fly, D.catch + 0.05, t);
      const r = smooth(D.open, D.open + 0.4, t);
      const push = ramp(D.look, D.end, t);
      this.look3(lerp(0.05, lerp(1.4, 1.02, r), q), lerp(1.85, 1.5, q), lerp(4.55, lerp(3.35, 4.15 - 0.45 * push, r), q), lerp(0, lerp(1.55, 0.92, r), q), lerp(1.42, lerp(1.3, 1.36, r), q), -0.35, wide ? 33 : 38);
      this.shake(t, D.catch, 0.03);
      this.shake(t, D.look, tone === 'rival' ? 0.1 : 0.05);
      if (tone === 'rival') { this.shake(t, D.look + 0.8, 0.07); for (let i = 0; i < 3; i++) this.shake(t, D.look + 1.35 + 0.35 + i * 0.698, 0.05); }
    }
  }
}

function drawBall(b: BoxBuilder, r: number): void {
  roundBoxes(b, r, GOLD, 0, 0, 0, 6, 0, 6, GOLD_L);
  roundBoxes(b, r * 1.03, 0xfff6d8, 0, 0, 0, 7, 3, 4);
}

function star(b: BoxBuilder, x: number, y: number, z: number, s: number): void {
  b.box(x, y, z, s, s * 3, 0.06, GOLD);
  b.box(x, y, z, s * 3, s, 0.06, GOLD);
  b.box(x, y, z + 0.01, s * 1.9, s * 1.9, 0.06, GOLD_L);
}
