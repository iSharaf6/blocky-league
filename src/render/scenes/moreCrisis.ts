import * as THREE from 'three';
import { bump, easeOut, lerp, overshoot, ramp, smooth } from '../../game/scenes/core';
import { CRISIS as X } from '../../game/scenes/more';
import {
  GOLD, INK, Man, arm, arms, bit, blend, cheerPose, fanKit, head, hip, idle, lean, legs, newPose, person, rest, sit, stride, type Bit, type StageLook,
} from '../sceneStage';
import { cssHex, shade } from '../palette';
import { trimColour } from '../unveilStage';
import type { BoxBuilder } from '../voxel';
import type { SceneClub } from './ground';
import { MoreStage, roomBoxes, teamOf, type Lamps } from './moreKit';
import { crestOnto } from './paint';

/**
 * THE CRISIS MEETING: five without a win. A small dark room, rain on the window, the roof dripping into a bucket, and
 * nobody can look at anybody. A small boy comes in out of the rain with a drawing: all of them, holding hands, with the
 * sun out, and he holds it up as high as he can. One by one the faces come up. One hand goes in, then all of them. A last drip,
 * right on the manager's nose. And up they go, and the sun is out.
 */

const GLOOM: Lamps = { sky: 0x1c2430, fog: 0x1c2430, near: 60, far: 200, hemiSky: 0xb4c6e0, hemiGround: 0x5c5f6c, hemi: 1.55, sun: 0xe6eeff, sunI: 1.35, fill: 0.5, face: 0.45 };
/** Looking the other way, at the boy, the lamps are all behind him: the room's own light carries it. */
const FACING: Lamps = { ...GLOOM, hemiSky: 0xfff4e0, hemiGround: 0xb0a08c, hemi: 3.0, face: 0.9 };
const HOPE: Lamps = { sky: 0xffe2a8, fog: 0xffe2a8, near: 60, far: 200, hemiSky: 0xfff2d4, hemiGround: 0xc4a27a, hemi: 1.95, sun: 0xffe6b0, sunI: 2.3, fill: 0.45, face: 0.45 };
const WALL = -2.5;
/** The drawing, held up by the boy with his arms at full stretch. */
const PIC = { w: 1.5, h: 1.08, k: 0.74 };
const BOY = { x: 0.2, z: 0.4 };
/** Where they sit: a row along the back wall; then where they stand for the hands; then where they jump. */
const SEATS: readonly { x: number; f: number }[] = [{ x: -1.9, f: 0.16 }, { x: -0.85, f: 0.06 }, { x: 0.2, f: 0 }, { x: 1.25, f: -0.06 }, { x: 2.3, f: -0.16 }];
const RING: readonly { x: number; z: number; f: number; up: number }[] = [
  // (A horseshoe, open to the lens: every face, every hand and the bucket in one picture, and nobody's back.)
  { x: -1.42, z: -0.42, f: 1.1, up: -2.35 }, { x: -0.68, z: -1.08, f: 0.5, up: -1.45 }, { x: 1.06, z: -1.08, f: -0.5, up: 1.0 }, { x: 1.84, z: -0.5, f: -1.05, up: 1.85 }, { x: 2.16, z: 0.36, f: -1.25, up: 2.7 },
];
const BOSS0 = { x: -2.95, z: -0.35 };
/** Where the manager's hand goes in from: the back of the horseshoe, facing us, right by the leak. */
const BOSS1 = { x: 0.2, z: -1.36 };
const BUCKET = { x: 1.1, z: 0.34 };

export class CrisisStage extends MoreStage {
  private readonly team: Man[] = [];
  private readonly boss_: Man;
  private readonly boy: Man;
  private readonly sheet: THREE.Mesh;
  private readonly drop: THREE.Mesh;
  private readonly bucket: THREE.Mesh;
  private readonly ripple: THREE.Mesh;
  private readonly lamp: THREE.Group = new THREE.Group();
  private readonly outside: { grey: THREE.Mesh; gold: THREE.Mesh };
  private readonly rain: THREE.Mesh[] = [];
  private readonly beam: THREE.Mesh;
  private readonly door: THREE.Mesh;
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();

  constructor(club: SceneClub, look: StageLook) {
    super(look, 'room');
    this.shadowAt(0, -0.5, 4.2);
    const c1 = club.kit.shirt;
    const trim = trimColour(club.kit);
    // ---- the room: peeling paint, a damp patch, a radiator with socks on it, benches, a window with the rain on it
    this.add(this.prop((b) => {
      roomBoxes(b, { w: 9, d: 9, wall: WALL, floor: [0x8d7f6e, 0x9a8b78], paint: 0xbfb8a6, plank: true, h: 3.7 });
      b.box(0, 0.5, WALL + 0.02, 9, 1.0, 0.05, shade(c1, 0.78));
      b.box(0, 1.02, WALL + 0.03, 9, 0.06, 0.06, 0xd8d2c0);
      for (const [x, y, w, h] of [[-3.1, 2.9, 1.1, 0.5], [-2.7, 2.5, 0.6, 0.4], [3.4, 1.5, 0.5, 0.3], [1.2, 3.3, 0.9, 0.24], [1.5, 3.05, 0.4, 0.3]] as const) b.box(x, y, WALL + 0.012, w, h, 0.02, 0xa9a08a);
      b.box(-3.6, 0.5, WALL + 0.2, 1.3, 0.76, 0.2, 0xd9d6cc);
      for (let i = 0; i < 6; i++) b.box(-4.1 + i * 0.2, 0.5, WALL + 0.32, 0.1, 0.72, 0.06, 0xeeebe2);
      for (const x of [-3.85, -3.4]) { b.box(x, 0.8, WALL + 0.38, 0.2, 0.34, 0.05, c1); b.box(x, 0.94, WALL + 0.385, 0.2, 0.06, 0.05, trim); }
      // One bench along the back wall.
      b.box(0.2, 0.4, -2.1, 5.6, 0.1, 0.62, 0x9a6a3c, { top: 0xb98450 });
      for (const x of [-2.4, -1.1, 0.2, 1.5, 2.8]) b.box(x, 0.18, -2.1, 0.12, 0.36, 0.46, 0x6e4a28);
      // The front of the room, behind the lens: seen over the boy's shoulder.
      b.box(0, 1.85, 6.4, 9, 3.7, 0.2, 0xa8a18f); b.box(0, 0.5, 6.28, 9, 1.0, 0.05, shade(c1, 0.7)); b.box(-1.7, 1.9, 6.26, 1.5, 1.0, 0.06, 0x3f7a5c); b.box(2.2, 1.6, 6.26, 1.1, 1.7, 0.06, 0x7a7466);
      // The window frame.
      b.box(2.55, 2.25, WALL + 0.06, 1.7, 0.12, 0.14, 0xf0ece0); b.box(2.55, 1.5, WALL + 0.06, 1.7, 0.1, 0.16, 0xf0ece0); b.box(2.55, 3.0, WALL + 0.06, 1.7, 0.12, 0.14, 0xf0ece0);
      for (const x of [1.75, 2.55, 3.35]) b.box(x, 2.25, WALL + 0.06, 0.1, 1.6, 0.14, 0xf0ece0);
      // The ceiling, with a hole in it.
      b.box(0, 3.72, 1.6, 9, 0.1, 5.6, 0xa39b88); b.box(0, 3.72, -1.9, 9, 0.1, 1.4, 0xa39b88);
      b.box(BUCKET.x, 3.64, BUCKET.z, 0.6, 0.06, 0.5, 0x6d6658);
      // A ball that has gone soft, a boot on its side.
      b.box(-2.9, 0.1, 1.3, 0.34, 0.18, 0.34, 0xe8e6dc); b.box(-2.9, 0.12, 1.475, 0.12, 0.1, 0.02, INK);
      b.box(3.1, 0.07, 1.0, 0.34, 0.12, 0.15, 0x3f6fd0); b.box(2.98, 0.17, 1.0, 0.13, 0.12, 0.15, 0x3f6fd0);
    }, false));
    const pane = (c: number, build?: (b: BoxBuilder) => void): THREE.Mesh => { const m = this.add(this.prop((b) => { b.box(2.55, 2.25, WALL + 0.02, 1.6, 1.5, 0.03, c); build?.(b); }, false)); return m; };
    this.outside = {
      grey: pane(0x8fa3b8, (b) => { b.box(2.2, 2.6, WALL + 0.04, 0.7, 0.26, 0.01, 0x7488a0); b.box(2.9, 2.75, WALL + 0.04, 0.8, 0.22, 0.01, 0x7f93aa); b.box(2.55, 1.66, WALL + 0.04, 1.6, 0.26, 0.01, 0x5f7a5c); }),
      gold: pane(0xffe59a, (b) => { b.box(2.95, 2.6, WALL + 0.04, 0.42, 0.42, 0.01, 0xffffff); b.box(2.95, 2.6, WALL + 0.035, 0.6, 0.6, 0.01, 0xfff6cf); b.box(2.55, 1.66, WALL + 0.04, 1.6, 0.26, 0.01, 0x8fce56); }),
    };
    for (let i = 0; i < 9; i++) this.rain.push(this.add(this.prop((b) => b.box(0, 0, 0, 0.03, 0.2 + 0.06 * (i % 3), 0.02, 0xd8e6f4), false)));
    // The sun through it, once there is one: a slab of light across the floor.
    const g = this.own(new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.Float32BufferAttribute([1.8, 3, WALL + 0.1, 3.3, 3, WALL + 0.1, -0.2, 0.03, -0.9, 3.3, 3, WALL + 0.1, 1.6, 0.03, -0.9, -0.2, 0.03, -0.9], 3));
    const k = [0.24, 0.24, 0.03, 0.24, 0.03, 0.03];
    g.setAttribute('color', new THREE.Float32BufferAttribute(k.flatMap((q) => [q, q * 0.82, q * 0.46]), 3));
    this.beam = this.add(new THREE.Mesh(g, this.own(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }))));
    // The door on the left the boy comes in by.
    this.add(this.prop((b) => { b.box(-4.42, 1.2, 0.6, 0.12, 2.4, 1.2, 0x2a3140); for (const z of [-0.05, 1.25]) b.box(-4.38, 1.25, z, 0.2, 2.5, 0.12, 0xd8d2c0); b.box(-4.38, 2.52, 0.6, 0.2, 0.12, 1.42, 0xd8d2c0); }, false));
    this.door = this.add(this.prop((b) => { b.box(0, 1.2, 0.58, 0.08, 2.4, 1.16, 0x5a7a62); b.box(0.05, 1.2, 0.58, 0.05, 2.0, 0.86, 0x6b8f74); b.box(0.1, 1.15, 1.02, 0.1, 0.1, 0.14, GOLD); }));
    this.door.position.set(-4.3, 0, 0.02);

    // ---- the lamp on its wire, the bucket, the drop
    this.lamp.add(this.prop((b) => { b.box(0, -0.35, 0, 0.03, 0.7, 0.03, INK); b.box(0, -0.74, 0, 0.5, 0.12, 0.5, 0x3f7a5c); b.box(0, -0.66, 0, 0.26, 0.12, 0.26, 0x3f7a5c); b.box(0, -0.84, 0, 0.18, 0.12, 0.18, 0xfff1b8); }, false));
    this.lamp.position.set(0, 3.68, -0.45);
    this.add(this.lamp);
    this.bucket = this.add(this.prop((b) => { b.box(0, 0.18, 0, 0.42, 0.36, 0.42, 0x8a9fb0, { top: 0x6fc4ea }); b.box(0, 0.36, 0, 0.5, 0.05, 0.5, 0xb4c6d4, { top: 0x6fc4ea }); for (const s of [-1, 1]) b.box(s * 0.26, 0.36, 0, 0.05, 0.14, 0.08, 0x5a6270); }));
    this.bucket.position.set(BUCKET.x, 0, BUCKET.z);
    this.ripple = this.add(this.prop((b) => { for (const s of [-1, 1]) { b.box(s * 0.14, 0, 0, 0.03, 0.02, 0.3, 0xe6f8ff); b.box(0, 0, s * 0.14, 0.3, 0.02, 0.03, 0xe6f8ff); } }, false));
    this.drop = this.add(this.prop((b) => { b.box(0, 0, 0, 0.09, 0.12, 0.09, 0x7fd4ff); b.box(0, 0.09, 0, 0.05, 0.08, 0.05, 0xd8f4ff); }, false));

    // ---- the drawing: all of them in felt tip, holding hands, with the sun out
    const men = teamOf(club, 6).map((p) => p);
    this.sheet = this.add(this.picture(PIC.w, PIC.h, 260, (c, w, h) => {
      c.fillStyle = '#fffdf4';
      c.fillRect(0, 0, w, h);
      c.lineCap = 'round';
      const rough = (x: number, y: number, i: number): [number, number] => [x + Math.sin(i * 12.9) * 3, y + Math.cos(i * 7.3) * 3];
      // The sky, scribbled; the grass, scribbled; a very big sun with a face.
      c.strokeStyle = '#9fdcff'; c.lineWidth = 7;
      for (let i = 0; i < 9; i++) { c.beginPath(); c.moveTo(...rough(10, 14 + i * 11, i)); c.lineTo(...rough(w * 0.72, 10 + i * 11, i + 3)); c.stroke(); }
      c.strokeStyle = '#5fbf45'; c.lineWidth = 9;
      for (let i = 0; i < 46; i++) { const x = (i / 45) * w; c.beginPath(); c.moveTo(x, h); c.lineTo(x + 7 * Math.sin(i * 3), h * 0.84 + 9 * Math.sin(i * 1.7)); c.stroke(); }
      c.fillStyle = '#ffd23a'; c.beginPath(); c.arc(w * 0.87, h * 0.2, 36, 0, 7); c.fill();
      c.strokeStyle = '#ffb02e'; c.lineWidth = 7;
      for (let i = 0; i < 10; i++) { const a = (i / 10) * 6.283; c.beginPath(); c.moveTo(w * 0.87 + Math.cos(a) * 44, h * 0.2 + Math.sin(a) * 44); c.lineTo(w * 0.87 + Math.cos(a) * 60, h * 0.2 + Math.sin(a) * 60); c.stroke(); }
      c.strokeStyle = '#26262e'; c.lineWidth = 4;
      c.beginPath(); c.arc(w * 0.87, h * 0.2, 19, 0.5, 2.6); c.stroke();
      c.fillStyle = '#26262e'; for (const s of [-1, 1]) { c.beginPath(); c.arc(w * 0.87 + s * 11, h * 0.17, 4, 0, 7); c.fill(); }
      // The team: round heads, square shirts, stick arms and legs, every one of them smiling.
      const SK = ['#f8dcc0', '#f0c49c', '#dca577', '#b97b4c', '#8c5634', '#5c3721'];
      men.forEach((p, i) => {
        const x = w * (0.11 + i * 0.128), y = h * (0.5 + 0.02 * Math.sin(i * 2.4)), k = i === 5 ? 1.05 : 0.95 + 0.06 * Math.sin(i * 3);
        c.strokeStyle = '#26262e'; c.lineWidth = 5;
        for (const s of [-1, 1]) { c.beginPath(); c.moveTo(x + s * 9, y + 62 * k); c.lineTo(x + s * 13, y + 96 * k); c.stroke(); c.beginPath(); c.moveTo(x + s * 17, y + 28); c.lineTo(x + s * w * 0.064, y + 46 + 4 * Math.sin(i)); c.stroke(); }
        c.fillStyle = p.role === 'GK' ? '#1fb3a6' : cssHex(c1); c.fillRect(x - 19, y + 18, 38, 46 * k);
        c.fillStyle = cssHex(p.role === 'GK' ? 0xffffff : trim); c.fillRect(x - 19, y + 36, 38, 6);
        c.fillStyle = SK[p.look.skin % 6]; c.beginPath(); c.arc(x, y - 2, 22 * k, 0, 7); c.fill();
        c.strokeStyle = '#26262e'; c.lineWidth = 3.5; c.beginPath(); c.arc(x, y - 2, 22 * k, 0, 7); c.stroke();
        c.beginPath(); c.arc(x, y + 1, 11, 0.4, 2.75); c.stroke();
        c.fillStyle = '#26262e'; for (const s of [-1, 1]) { c.beginPath(); c.arc(x + s * 7, y - 6, 3, 0, 7); c.fill(); }
      });
      // And himself, at the end of the line, half the size, with a heart.
      const bx = w * 0.9, by = h * 0.68;
      c.strokeStyle = '#26262e'; c.lineWidth = 4;
      for (const s of [-1, 1]) { c.beginPath(); c.moveTo(bx + s * 5, by + 36); c.lineTo(bx + s * 7, by + 56); c.stroke(); }
      c.beginPath(); c.moveTo(bx - 10, by + 18); c.lineTo(bx - 34, by + 6); c.stroke();
      c.fillStyle = cssHex(c1); c.fillRect(bx - 11, by + 10, 22, 28);
      c.fillStyle = '#f0c49c'; c.beginPath(); c.arc(bx, by, 14, 0, 7); c.fill(); c.stroke();
      c.beginPath(); c.arc(bx, by + 1, 7, 0.4, 2.75); c.stroke();
      c.fillStyle = '#e8443a';
      const hx = w * 0.5, hy = h * 0.2;
      c.beginPath(); c.moveTo(hx, hy + 26); c.bezierCurveTo(hx - 42, hy - 6, hx - 18, hy - 34, hx, hy - 10); c.bezierCurveTo(hx + 18, hy - 34, hx + 42, hy - 6, hx, hy + 26); c.fill();
      crestOnto(c, club.crest, w * 0.06, h * 0.05, 64, 76);
    }));

    // ---- who is in it
    teamOf(club, SEATS.length).forEach((p) => this.team.push(this.cast(p, club.strip, p.role === 'GK').ready('sad', 'happy', 'joy', 'worry')));
    this.boss_ = this.boss(club, 'sad', 'happy', 'joy', 'shock', 'worry');
    this.boy = this.cast(person('drawing-boy', { skin: 2, hair: 6, hairColor: 0, boots: 0xffd23a }), { ...fanKit(club.kit, 0), socks: 0xffd23a }, false, 0.62).ready('worry', 'happy', 'joy');
    this.wear(this.boy, 'head', (b) => { const V = 0.075; b.box(0, 10.4 * V, 0, 10.4 * V, 1.8 * V, 10.4 * V, 0xffd23a, { top: 0xffe27a }); b.box(0, 9.2 * V, 0, 12.6 * V, 0.7 * V, 12.6 * V, 0xf0b81e); });
    this.fuse();
    const bits: Bit[] = [];
    bits.push(...this.confetti(70, X.hup + 0.08, 0, 1.6, -0.2, 5, [c1, trim, GOLD, 0xffffff], 5.2));
    for (let i = 0; i < 10; i++) bits.push(bit({ t0: X.plink, life: 0.45, x: BOSS1.x, y: 1.5, z: BOSS1.z + 0.42, vx: (this.rnd() - 0.5) * 2.4, vy: 0.8 + this.rnd() * 1.4, vz: this.rnd() * 1.6, size: 0.06, color: 0x9fe0ff, floor: 0 }));
    this.bits(bits);
  }

  protected pose(t: number): void {
    const { a, b, v } = this;
    // (From the bench's own side: nobody of theirs in the way of the lens.)
    const theirs = t >= X.cut && t < X.back;
    for (const p of this.team) p.at.visible = !theirs;
    this.boss_.at.visible = !theirs;
    // ---- the light: it starts to turn with the drawing, and comes right out with the hands
    const warm = 0.35 * smooth(X.cut - 0.1, X.back + 0.3, t) + 0.65 * smooth(X.hup - 0.25, X.hup + 0.45, t);
    if (theirs) this.lamps(FACING); else this.lamps(GLOOM, HOPE, warm);
    const sun = smooth(X.hup - 0.25, X.hup + 0.3, t);
    (this.beam.material as THREE.MeshBasicMaterial).opacity = sun;
    this.beam.visible = sun > 0.01;
    this.outside.grey.visible = sun < 0.5;
    this.outside.gold.visible = sun >= 0.5;
    this.rain.forEach((r, i) => {
      const u = ((t * (1.1 + (i % 3) * 0.25) + i * 0.37) % 1 + 1) % 1;
      r.visible = sun < 0.5;
      r.position.set(1.95 + ((i * 0.53) % 1.3), 2.95 - 1.35 * u, WALL + 0.05);
    });
    this.lamp.rotation.set(0.03 * Math.sin(t * 1.3), 0, 0.05 * Math.sin(t * 1.7));
    // ---- the door: a crack, a hat, and in he comes
    const open = smooth(X.door - 0.25, X.door + 0.1, t);
    this.door.rotation.y = 1.45 * open * (1 - 0.8 * smooth(X.pin - 0.1, X.pin + 0.5, t));

    // ---- the drips: one in the bucket, and one on the manager
    const fallS = 0.62;
    // (One more into the bucket as the hands go in, so everybody knows where the next one is going. It is not.)
    const beats: readonly number[] = [X.drip1, X.drip1 + 1.1, X.hands + 0.12];
    let shown = false;
    let rip = 9;
    for (const at of beats) {
      const u = t - (at - fallS);
      if (u > -0.35 && u < fallS) { shown = true; this.drop.position.set(BUCKET.x, u < 0 ? 3.56 : Math.max(0.38, 3.56 - 8.3 * u * u), BUCKET.z); this.drop.scale.setScalar(u < 0 ? 1 + u / 0.35 : 1); }
      if (t >= at) rip = Math.min(rip, t - at);
    }

    // ---- the manager: pacing, stopped by the boy; then the first hand
    const m = this.boss_;
    const stand = smooth(X.lift + 0.1, X.hands - 0.05, t);
    const bx0 = BOSS0.x, bz0 = BOSS0.z;
    idle(a, t, 1);
    arms(a, 0.75, 0.42, 0);
    a[12] = 0.5; a[15] = -0.5;
    lean(a, 0.1);
    head(a, 0.26, 0.2 * Math.sin(t * 1.4));
    let mf = 0.75;
    if (t > X.door + 0.15) { const q = smooth(X.door + 0.15, X.door + 0.4, t); mf = lerp(0.75, 1.15, q); head(a, lerp(0.26, 0.08, q), 0.1 * q); }
    if (t > X.back) {
      // He has seen it. Nothing to say; he puts a hand out.
      idle(b, t, 1);
      head(b, -0.02, 0.1);
      blend(a, a, b, smooth(X.back - 0.2, X.back + 0.2, t));
      const out = overshoot(X.lift + 0.15, X.hands - 0.1, t, 1.4);
      arm(a, true, 1.3 * out, 0.02, 0.12);
      arm(a, false, 0.1, 0.2);
      lean(a, 0.16 * out);
      mf = lerp(1.15, 0.0, smooth(X.lift + 0.3, X.hands, t));
      if (stand > 0 && stand < 1) { stride(b, stand * 2.2, 0.35); arm(b, true, a[17], 0.02, 0.12); blend(a, a, b, 0.8); }
    }
    const nose = X.plink;
    const wet = bump(nose, 0.5, t);
    // (He looks up at the hole over the bucket, waiting for it. Wrong hole.)
    const wait = smooth(X.hands + 0.2, X.hands + 0.4, t) * (1 - smooth(nose - 0.02, nose + 0.05, t));
    if (wait > 0) head(a, -0.12 * wait, 0.32 * wait);
    if (wet > 0) { head(a, 0.12 * wet, 0, 0.12 * Math.sin(t * 40) * wet); }
    const dip = smooth(X.hup - 0.42, X.hup - 0.12, t) * (1 - smooth(X.hup - 0.06, X.hup + 0.05, t));
    const up = easeOut(X.hup - 0.06, X.hup + 0.14, t);
    const huddle = (p: Float32Array, i: number): number => {
      // Down together, a breath, and up.
      if (dip > 0) { hip(p, -0.09 * dip); lean(p, 0.16 + 0.24 * dip); legs(p, 0.3 * dip, -0.3 * dip, 0.05); }
      if (up <= 0) return 0;
      cheerPose(b, t, i);
      blend(p, p, b, up);
      return 0.55 * bump(X.hup - 0.02, 0.5, t) + 0.26 * Math.abs(Math.sin((t - X.hup - 0.48) * 7.4 + i * 0.35)) * smooth(X.hup + 0.48, X.hup + 0.56, t);
    };
    const my = huddle(a, 1);
    m.p.set(a);
    m.put(lerp(lerp(bx0, BOSS1.x, stand), -0.6, up), lerp(bz0, BOSS1.z, stand), lerp(mf, 0.05, up), my);
    m.face(t < X.back ? 'sad' : t < nose ? 'happy' : t < nose + 0.42 ? 'shock' : up > 0 ? 'joy' : 'happy');
    m.apply();
    // (The drip that finds him.)
    const u2 = t - (nose - 0.5);
    if (u2 > -0.5 && u2 < 0.5) {
      this.onHead(m, 4.9, 3.6, 0, v);
      shown = true;
      this.drop.position.set(v.x, u2 < 0 ? 3.56 : Math.max(v.y, 3.56 - (3.56 - v.y) * (u2 / 0.5) ** 2), v.z);
      this.drop.scale.setScalar(u2 < 0 ? 1.7 * (1 + u2 / 0.5) : 1.7);
    }
    this.drop.visible = shown;
    this.ripple.visible = rip < 0.4;
    this.ripple.position.set(BUCKET.x, 0.4, BUCKET.z);
    this.ripple.scale.setScalar(0.4 + rip * 2.2);
    this.bucket.scale.set(1, 1 - 0.05 * bump(0, 0.12, rip), 1);

    // ---- the team: heads down; one looks up, then the next; and in go the hands
    this.team.forEach((p, i) => {
      const s = SEATS[i], r = RING[i];
      const see = smooth(X.back - 0.05 + i * 0.09, X.back + 0.16 + i * 0.09, t);
      const rise = smooth(X.lift + 0.12 + i * 0.05, X.lift + 0.38 + i * 0.05, t);
      const go = smooth(X.lift + 0.25 + i * 0.05, X.hands - 0.02 + i * 0.03, t);
      sit(a, t, i, 0.75);
      arms(a, 1.0, 0.02, 0.18);
      head(a, 0.42 + 0.04 * Math.sin(t * 1.3 + i), 0.1 * Math.sin(t + i * 2), i % 2 ? 0.1 : -0.1);
      if (i === 1) { arms(a, 2.1, 0, 0.4); head(a, 0.34, 0); }
      if (i === 3) { arms(a, 1.5, 0, 0.42); head(a, 0.3, 0, 0.2); }
      if (see > 0) {
        // (Up come their eyes, to the wall behind the manager.)
        sit(b, t, i, 0.1);
        head(b, 0.02, (BOY.x - s.x) * 0.22);
        blend(a, a, b, see);
      }
      if (rise > 0) {
        stride(b, go * 0.9, 0.3);
        if (go >= 1) idle(b, t, i);
        const right = Math.sin(r.f) > 0 ? true : false;
        arm(b, right, 1.62 * smooth(0.5, 1, go) + 0.03 * Math.sin(t * 9 + i), 0.02, 0.05);
        arm(b, !right, 0.15, 0.2);
        lean(b, 0.26 * smooth(0.5, 1, go));
        head(b, 0.0, 0);
        blend(a, a, b, rise);
      }
      // (A grin round the ring when the drip gets him.)
      if (wet > 0 && go >= 1) head(a, -0.06, 0.18 * Math.sin(t * 6 + i));
      const y = huddle(a, i);
      p.p.set(a);
      p.put(lerp(lerp(s.x, r.x, go), r.up, up), lerp(-1.75, r.z, go) + 0.0, lerp(lerp(s.f, r.f, go), r.up * -0.14, up), lerp(0.1, 0, rise) + y);
      p.face(see < 0.5 ? 'sad' : up > 0.3 ? 'joy' : 'happy');
      p.apply();
    });

    // ---- the boy: in out of the rain, right up to them; up on his toes with it; then a small hand in with the rest
    const c = this.boy;
    const walk = ramp(X.door, X.pin - 0.3, t);
    const join = ramp(X.lift + 0.1, X.hands + 0.05, t);
    const hold = smooth(X.pin - 0.28, X.pin - 0.04, t);
    stride(a, walk * 5, 0.45);
    arms(a, 1.35, 0.1, 0.08);
    head(a, -0.1, 0.3 * Math.sin(t * 4));
    let cf = lerp(1.35, 2.7, smooth(0.5, 1, walk));
    let cx = lerp(-4.2, BOY.x, smooth(0, 1, walk)), cz = lerp(0.75, BOY.z, smooth(0.1, 1, walk)), cy = 0;
    if (hold > 0) {
      rest(b);
      arms(b, 1.55, 0.75);
      hip(b, 0.05 + 0.015 * Math.sin(t * 9));
      head(b, -0.12, 0.05 * Math.sin(t * 3));
      blend(a, a, b, hold);
      cf = lerp(2.7, Math.PI, hold);
      cy = 0.05 * hold;
    }
    const down_ = smooth(X.lift - 0.1, X.lift + 0.15, t);
    if (down_ > 0) {
      stride(b, join * 2, 0.4);
      if (join >= 1) idle(b, t, 3);
      arm(b, false, 1.7 * smooth(0.7, 1, join), 0.02, 0.1);
      head(b, -0.24);
      blend(a, a, b, down_);
      cx = lerp(BOY.x, -0.84, smooth(0, 1, join));
      cz = lerp(BOY.z, 0.42, smooth(0, 1, join));
      cy = 0.05 * (1 - down_);
      // (In on the end of the line, side on, so you can see him look up at them all.)
      cf = lerp(Math.PI, Math.PI - 1.75, smooth(0.4, 1, join));
    }
    const y = join >= 1 ? huddle(a, 2) : 0;
    if (up > 0) { cf = lerp(Math.PI - 1.75, 0, up); cx = lerp(-0.84, 0.2, up); }
    c.p.set(a);
    c.put(cx, cz, cf, cy + y * 1.15);
    c.at.visible = t > X.door - 0.2;
    c.face(t < X.pin - 0.2 ? 'worry' : up > 0 ? 'joy' : 'happy');
    c.apply();

    // ---- the drawing: hugged to his chest; held up as high as he can; then pinned over the bench, for good
    const S = this.sheet;
    const pinned = t >= X.lift - 0.02;
    S.visible = t > X.door - 0.1;
    if (!pinned) {
      this.hands(c, v);
      const chest = 1 - hold;
      S.position.set(v.x + 0.1 * chest, lerp(c.at.position.y + 0.47, v.y, chest), v.z + lerp(-0.2, 0.12, chest));
      S.rotation.set(0, lerp(cf * 0.55, Math.PI, hold), 0.05 * Math.sin(t * 11) * chest + 0.02 * Math.sin(t * 5));
      S.scale.setScalar(lerp(0.42, PIC.k, hold));
    } else {
      S.position.set(0.2, 2.42, WALL + 0.1);
      S.rotation.set(0, 0, -0.045);
      S.scale.setScalar(0.95);
    }

    // ---- the lens
    const wide = this.aspect > 1.9;
    if (t < X.cut) {
      const k = smooth(0, X.cut, t);
      this.look3(lerp(-0.35, 0.0, k), lerp(1.75, 1.6, k), lerp(5.6, 5.0, k), lerp(-0.3, 0.05, k), lerp(1.12, 1.18, k), -1.2, wide ? 34 : 40);
    } else if (t < X.back) {
      // From the bench, as they see it: two small eyes over the top of a very big picture.
      const k = smooth(X.cut, X.back, t);
      this.look3(BOY.x + 0.03, 1.02, BOY.z - lerp(2.05, 1.75, k), BOY.x, 0.7, BOY.z, wide ? 40 : 44);
    } else if (t < X.lift + 0.3) {
      // And their faces, one after another.
      const k = smooth(X.back, X.lift + 0.3, t);
      this.look3(lerp(0.35, 0.2, k), 1.42, lerp(3.3, 3.0, k), 0.2, 1.05, -1.8, wide ? 38 : 45);
    } else {
      // Over the open end of the horseshoe for the hands, the leak and his nose; back and low as they go up.
      const k = smooth(X.lift + 0.3, X.hands + 0.5, t);
      const l = smooth(X.hup - 0.3, X.hup + 0.12, t);
      this.look3(lerp(lerp(0.25, 0.3, k), 0.2, l), lerp(lerp(1.7, 2.02, k), 1.05, l), lerp(lerp(4.3, 4.35, k), 5.2, l), lerp(lerp(0.2, 0.32, k), 0.22, l), lerp(lerp(1.15, 1.12, k), 1.36, l), lerp(-0.5, -0.5, l), lerp(wide ? 36 : 42, wide ? 36 : 43, l));
      this.shake(t, X.hup, 0.05);
    }
  }
}
