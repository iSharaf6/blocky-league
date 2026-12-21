import * as THREE from 'three';
import { bump, easeIn, easeOut, lerp, ramp, smooth } from '../../game/scenes/core';
import { TALK } from '../../game/scenes/scripts';
import type { TalkMood, TalkStyle } from '../../game/scenes/talk';
import { VU } from '../characters';
import {
  CREAM, Man, SceneStage, arm, arms, bit, blend, cheerPose, clapPose, fitText, head, hip, idle, lean, legs, newPose, person, rest, sit, stride, tip,
  type Mood, type StageLook,
} from '../sceneStage';
import { SHIRT_W } from '../unveilStage';
import type { BoxBuilder } from '../voxel';
import { crestOnto, shirtBack, surname } from './paint';
import type { SceneClub } from './ground';

/**
 * THE TEAM TALK: your dressing room. Five of your eleven on the bench under their own named shirts, the manager with
 * his board, and how they feel all over their faces (asleep, shaking, or down in the dumps). Then what you picked,
 * acted: he boots a water bottle and they storm out while he nurses his toe; he draws the plan and it is a smile; or
 * he marches into the mop bucket and they fall off the bench laughing.
 */

const SEATS = 5;
const GAP = 1.12;
const X0 = -1.55;
const WALL = -2.75;
const BENCH_Z = -2.05;
/** Bench top, and how high a seated man's hips are over the floor for it (his legs are straight out in front). */
const BENCH_Y = 0.42;
const SIT_Y = 0.12;
const BOSS = { x: -3.05, z: -0.75 };
const BOARD = { x: -4.55, z: -1.75, w: 2.0, h: 1.35, y: 1.62, yaw: 0.42 };
const BUCKET = { x: -1.95, z: -0.62 };
const MOOD_FACE: { readonly [m in TalkMood]: Mood } = { sleepy: 'sleep', nervous: 'worry', sad: 'sad' };

export class TalkStage extends SceneStage {
  private readonly team: Man[] = [];
  private readonly boss: Man;
  private readonly bottle: THREE.Mesh;
  private readonly bucket: THREE.Mesh;
  private readonly ink: THREE.Mesh;
  private readonly inkBoxes: number;
  private readonly water: THREE.InstancedMesh;
  private readonly signs: { o: THREE.Object3D; seat: number; k: number }[] = [];
  private act: TalkStyle | null = null;
  /** The clock of the waiting, and of the act once one is picked. */
  private wait = 0;
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();

  constructor(club: SceneClub, private readonly mood: TalkMood, look: StageLook) {
    super(look, 'room');
    const kit = club.strip;
    const c1 = club.kit.shirt;
    const wall = 0xf0e7d6;
    // The room: a tiled floor, a cream wall over a band in the club's colour, lockers in wood, the bench, strip lamps.
    this.add(this.prop((b) => {
      for (let x = -9; x < 9; x++) for (let z = -3; z < 8; z++) b.box(x + 0.5, -0.05, z + 0.5, 1, 0.1, 1, (x + z) & 1 ? 0xcfd6dc : 0xe6ebee);
      b.box(0, 2.1, WALL - 0.1, 18, 4.2, 0.2, wall);
      b.box(0, 0.55, WALL + 0.02, 18, 1.1, 0.06, c1);
      b.box(0, 1.13, WALL + 0.03, 18, 0.08, 0.08, CREAM);
      b.box(-9, 2.1, 1, 0.2, 4.2, 8, 0xe2d8c6);
      b.box(9, 2.1, 1, 0.2, 4.2, 8, 0xe2d8c6);
      for (let i = 0; i <= SEATS; i++) b.box(X0 + (i - 0.5) * GAP, 1.62, WALL + 0.16, 0.08, 3.24, 0.34, 0x9a6a3c, { top: 0xb98450 });
      b.box(X0 + ((SEATS - 1) / 2) * GAP, 3.24, WALL + 0.18, SEATS * GAP + 0.12, 0.1, 0.4, 0xb98450);
      b.box(X0 + ((SEATS - 1) / 2) * GAP, BENCH_Y - 0.05, BENCH_Z - 0.05, SEATS * GAP + 0.2, 0.1, 0.72, 0xb98450, { top: 0xd29b62 });
      for (let i = 0; i <= SEATS; i++) b.box(X0 + (i - 0.5) * GAP, BENCH_Y / 2 - 0.05, BENCH_Z, 0.12, BENCH_Y - 0.1, 0.5, 0x6e4a28);
      // The way out: a green door with a lit sign, over on the right.
      b.box(5.5, 1.3, WALL + 0.04, 1.5, 2.6, 0.12, 0x3c9a5f);
      b.box(5.5, 1.3, WALL + 0.11, 1.18, 2.24, 0.06, 0x2f7d4c);
      b.box(6.0, 1.25, WALL + 0.18, 0.1, 0.22, 0.1, 0xf2c14b);
      b.box(5.5, 2.86, WALL + 0.06, 1.0, 0.32, 0.12, 0x2fbf62);
      // A radiator and a kit skip fill the left.
      b.box(-7, 0.45, -1.7, 1.5, 0.9, 1.0, 0x3a4152, { top: 0x4d566b });
      b.box(-7, 0.95, -1.7, 1.2, 0.2, 0.8, CREAM);
    }, false));
    // The shirts on their hooks, each man's name over his own.
    const five = [club.captain, ...club.squad.filter((p) => p.id !== club.captain.id && p.role !== 'GK')].slice(0, SEATS - 1);
    const gk = club.squad.find((p) => p.role === 'GK');
    if (gk) five.push(gk);
    while (five.length < SEATS && club.squad.length > five.length) five.push(club.squad[five.length]);
    const W = SEATS * GAP;
    const wallPic = this.picture(W, 1.42, 150, (g, cw, ch) => {
      const cell = cw / SEATS;
      five.forEach((p, i) => {
        const x = cell * (i + 0.5);
        g.fillStyle = '#26262e';
        g.fillRect(x - cell * 0.42, 4, cell * 0.84, ch * 0.2);
        fitText(g, surname(p.name), x, 4 + ch * 0.1, cell * 0.76, ch * 0.15, 0xffd23a);
        const s = Math.floor((cell * 0.78) / SHIRT_W);
        shirtBack(g, club.kit, p.number, Math.round(x - (SHIRT_W * s) / 2), Math.round(ch * 0.27), s);
      });
    }, true);
    wallPic.position.set(X0 + ((SEATS - 1) / 2) * GAP, 2.5, WALL + 0.18);
    this.add(wallPic);
    const badge = this.picture(1.1, 1.27, 90, (g, w, h) => crestOnto(g, club.crest, 0, 0, w, h), true);
    badge.position.set(BOARD.x + 0.1, 3.15, WALL + 0.1);
    this.add(badge);

    five.forEach((p, i) => {
      const m = this.cast(p, kit, p.role === 'GK').ready('sleep', 'worry', 'sad', 'shout', 'happy', 'shock');
      m.put(X0 + i * GAP, BENCH_Z, 0, SIT_Y);
      this.team.push(m);
    });
    // The manager: a grey head, a dark suit, the club's tie.
    const suit = { shirt: 0x2e3446, shirt2: c1, pattern: 'sash' as const, shorts: 0x2e3446, socks: 0x2e3446, gk: 0x2e3446 };
    this.boss = this.cast(person('the-boss', { skin: 1, hair: 0, hairColor: 5, beard: 1, boots: 0x1c1c22 }), suit).ready('angry', 'shout', 'cry', 'happy', 'shock');
    this.boss.rig.torso.add(this.prop((b) => {
      b.box(2.58 * VU, 5.4 * VU, 0, 0.3 * VU, 3 * VU, 3 * VU, CREAM);
      b.box(2.76 * VU, 5 * VU, 0, 0.3 * VU, 3.6 * VU, 1.1 * VU, c1);
    }));
    this.fuse();

    // His board: a pitch on an easel, and the plan as he draws it (a box at a time).
    const easel = this.prop((b) => {
      b.box(0, 0, 0, BOARD.w + 0.16, BOARD.h + 0.16, 0.07, 0x6b7280);
      b.box(0, 0, 0.04, BOARD.w, BOARD.h, 0.03, 0x4fae5a);
      b.box(0, 0, 0.06, BOARD.w * 0.94, 0.02, 0.012, 0xdff3dc);
      for (const s of [-1, 1]) {
        b.box(0, s * BOARD.h * 0.465, 0.06, BOARD.w * 0.94, 0.02, 0.012, 0xdff3dc);
        b.box(s * BOARD.w * 0.47, 0, 0.06, 0.02, BOARD.h * 0.93, 0.012, 0xdff3dc);
        b.box(s * 0.62, -BOARD.h / 2 - 0.45, -0.08, 0.08, 0.95, 0.08, 0x8a5a36, { rotY: 0 });
      }
    });
    easel.position.set(BOARD.x, BOARD.y, BOARD.z);
    easel.rotation.y = BOARD.yaw;
    this.add(easel);
    let boxes = 0;
    this.ink = this.prop((b) => {
      const dot = (x: number, y: number, c: number, s = 0.075) => { b.box(x, y, 0.085, s, s, 0.02, c); boxes++; };
      // Two men (rings), and the run between them: a smile.
      for (const cx of [-0.42, 0.42]) for (let i = 0; i < 14; i++) dot(cx + Math.cos((i / 14) * 6.283 + 1.57) * 0.17, 0.26 + Math.sin((i / 14) * 6.283 + 1.57) * 0.17, 0xfff6d8);
      for (let i = 0; i <= 24; i++) { const u = -1 + (i / 24) * 2; dot(u * 0.66, -0.36 + 0.34 * u * u - 0.02, 0xffd23a, 0.09); }
      for (const [x, y] of [[0.52, 0.0], [0.58, 0.03], [0.76, -0.12], [0.75, -0.06]] as const) dot(x, y, 0xffd23a, 0.09);
    }, false);
    this.inkBoxes = boxes;
    easel.add(this.ink);

    // The bottle he will kick, and the bucket he will not see.
    this.bottle = this.add(this.prop((b) => {
      b.box(0, 0.16, 0, 0.17, 0.32, 0.17, 0x57c8f5, { top: 0xbdeaff });
      b.box(0, 0.17, 0, 0.18, 0.12, 0.18, CREAM);
      b.box(0, 0.36, 0, 0.1, 0.09, 0.1, 0xff8a2b);
    }));
    this.bucket = this.add(this.prop((b) => {
      b.box(0, 0.2, 0, 0.5, 0.4, 0.5, 0xffc52e, { top: 0x7a5a10 });
      b.box(0, 0.4, 0, 0.58, 0.07, 0.58, 0xe0a21a, { top: 0x7a5a10 });
      for (const s of [-1, 1]) b.box(s * 0.3, 0.38, 0, 0.05, 0.14, 0.1, 0x8a8f9c);
    }));
    this.moodSigns();
    // Water off the bottle where it hits the wall.
    this.water = this.bits(Array.from({ length: this.low ? 14 : 30 }, (_, i) => bit({
      t0: TALK.fire.wall, life: 0.9, x: 1.2, y: 2.35, z: WALL + 0.5, vx: (this.rnd() - 0.5) * 5, vy: 1 + this.rnd() * 3, vz: 1 + this.rnd() * 3, size: 0.07 + this.rnd() * 0.06,
      color: i % 3 ? 0x8fdcff : 0xffffff,
    })));
  }

  /** What they feel, over their heads as well: Z Z Z, drops of sweat, a small black cloud. */
  private moodSigns(): void {
    const put = (seat: number, k: number, build: (b: BoxBuilder) => void) => {
      const o = this.add(this.prop(build, false));
      this.signs.push({ o, seat, k });
    };
    for (const seat of [0, 2, 4]) {
      if (this.mood === 'sleepy') {
        for (let k = 0; k < 2; k++) put(seat, k, (b) => {
          const s = 0.075 + k * 0.03, C = k ? 0x5a6fd6 : 0x7f95ee;
          b.box(0, 2 * s, 0, 4 * s, s, s, C);
          b.box(s, s, 0, s, s, s, C);
          b.box(0, 0, 0, s, s, s, C);
          b.box(-s, -s, 0, s, s, s, C);
          b.box(0, -2 * s, 0, 4 * s, s, s, C);
        });
      } else if (this.mood === 'nervous') {
        for (let k = 0; k < 3; k++) put(seat, k, (b) => {
          b.box(0, 0, 0, 0.12, 0.14, 0.12, 0x6fd6ff, { top: 0xd8f6ff });
          b.box(0, 0.1, 0, 0.06, 0.08, 0.06, 0xd8f6ff);
        });
      } else {
        put(seat, 0, (b) => {
          b.box(0, 0, 0, 0.72, 0.2, 0.36, 0x6e7686, { top: 0x8b94a6 });
          b.box(-0.08, 0.16, 0, 0.42, 0.18, 0.3, 0x7d8698, { top: 0x9aa3b5 });
        });
        for (let k = 1; k < 4; k++) put(seat, k, (b) => b.box(0, 0, 0, 0.045, 0.13, 0.045, 0x57c8f5));
      }
    }
  }

  /** Say it: from here the clock the runner sends is the act's. */
  pick(style: TalkStyle): void {
    this.act = style;
  }

  private signAt(t: number, on: boolean): void {
    for (const s of this.signs) {
      s.o.visible = on;
      if (!on) continue;
      const m = this.team[s.seat];
      const x = m.at.position.x;
      const y = 1.72;
      if (this.mood === 'sleepy') {
        const u = ((t * 0.55 + s.k * 0.5 + s.seat * 0.13) % 1 + 1) % 1;
        s.o.position.set(x + 0.42 + u * 0.3 + Math.sin(u * 7) * 0.05, y + 0.1 + u * 0.75, BENCH_Z + 0.5);
        s.o.scale.setScalar(0.4 + bump(0, 1, u) * 0.75);
      } else if (this.mood === 'nervous') {
        const u = ((t * 1.5 + s.k * 0.34 + s.seat * 0.2) % 1 + 1) % 1;
        const side = s.k % 2 ? 1 : -1;
        s.o.position.set(x + side * (0.42 + u * 0.32), y - 0.05 + u * 0.5 - u * u * 0.75, BENCH_Z + 0.45);
        s.o.scale.setScalar(1.25 * (1 - u * 0.5));
      } else if (s.k === 0) s.o.position.set(x + Math.sin(t * 1.3 + s.seat) * 0.05, y + 0.36, BENCH_Z + 0.42);
      else {
        const u = ((t * 1.7 + s.k * 0.33) % 1 + 1) % 1;
        s.o.position.set(x + (s.k - 2) * 0.22, y + 0.22 - u * 0.42, BENCH_Z + 0.55);
      }
    }
  }

  /** How they sit while they feel like this. */
  private moodPose(m: Man, i: number, t: number): void {
    const p = m.p;
    if (this.mood === 'sleepy') {
      sit(p, t, i, 0.35);
      const nod = 0.35 + 0.3 * Math.sin(t * 1.25 + i * 1.7);
      head(p, nod, 0, i % 2 ? 0.34 : -0.3);
      arms(p, 0.55, 0.05);
      tip(p, 0.12, (i % 2 ? 1 : -1) * 0.1);
    } else if (this.mood === 'nervous') {
      sit(p, t, i, 0.45);
      const j = Math.sin(t * 34 + i * 2);
      legs(p, 1.42 + 0.1 * j, 1.42 - 0.1 * j, 0.05);
      arms(p, 1.75, 0, 0.42);
      p[1] += 0.008 * j;
      head(p, 0.08, 0.4 * Math.sin(t * 3.3 + i * 2.1));
    } else {
      // (Down, but not so far that all you see is hair.)
      sit(p, t, i, 0.55);
      head(p, 0.16 + 0.06 * Math.sin(t * 1.5 + i), 0.12 * Math.sin(t * 0.9 + i * 2), i % 2 ? 0.16 : -0.14);
      arms(p, 0.85, 0.02, 0.12);
    }
    m.face(MOOD_FACE[this.mood]);
  }

  protected pose(t: number, dt: number): void {
    if (!this.act) this.wait += dt;
    const w = this.wait;
    this.ink.geometry.setDrawRange(0, 0);
    this.bottle.position.set(BOSS.x + 0.62, 0, BOSS.z + 0.12);
    this.bottle.rotation.set(0, 0, 0);
    this.bucket.position.set(BUCKET.x, 0, BUCKET.z);
    this.bucket.rotation.set(0, 0, 0);
    this.bucket.scale.setScalar(1);
    this.water.visible = this.act === 'fire';
    if (!this.act) {
      this.signAt(w, true);
      this.team.forEach((m, i) => {
        m.put(X0 + i * GAP, BENCH_Z, 0, SIT_Y);
        this.moodPose(m, i, w);
        m.apply();
      });
      // The boss weighs them up: hand on his chin, looking along the bench.
      const b = this.boss;
      b.put(BOSS.x, BOSS.z, 1.0);
      idle(b.p, w, 1);
      arm(b.p, true, 2.05, 0, 0.5);
      arm(b.p, false, 0.9, 0, 0.7);
      head(b.p, 0.05, 0.28 * Math.sin(w * 0.9), 0.1);
      b.face(null);
      b.apply();
      const k = smooth(0, 1.2, w);
      // (Low enough that the three buttons sit under their boots.)
      this.look3(lerp(-0.2, 0.05, k), 1.55, lerp(6.9, 6.3, k), 0.05 - 0.25, 1.02, BENCH_Z, this.aspect > 1.9 ? 29 : 32);
      return;
    }
    this.signAt(t, t < 0.6);
    if (this.act === 'fire') this.fire(t);
    else if (this.act === 'calm') this.calm(t);
    else this.laugh(t);
  }

  private fire(t: number): void {
    const F = TALK.fire;
    const b = this.boss;
    // ---- the boss: a big swing at the bottle, then hopping about on the other foot
    const swing = smooth(F.wind, F.kick - 0.12, t);
    const hit = easeIn(F.kick - 0.12, F.kick, t);
    const back = smooth(F.kick + 0.1, F.kick + 0.35, t);
    const hop = smooth(F.toe - 0.15, F.toe + 0.1, t);
    b.put(BOSS.x + 0.1 * hit, BOSS.z, Math.PI / 2 - 0.35 - 0.5 * hop);
    rest(this.a);
    legs(this.a, 0.1, lerp(lerp(0, -1.25, swing), 1.5, hit) * (1 - back));
    lean(this.a, lerp(0, -0.25, swing) + 0.2 * hit);
    arm(this.a, false, lerp(0.1, 1.7, swing), 0.6);
    arm(this.a, true, lerp(0.1, -0.9, swing) + 1.6 * hit, 0.5);
    head(this.a, 0.1);
    // (One boot in both hands, bouncing on the other.)
    rest(this.b);
    legs(this.b, 0, 1.5);
    arms(this.b, 1.05, 0, 0.3);
    lean(this.b, 0.35);
    head(this.b, -0.25, 0, 0.12 * Math.sin(t * 16));
    const up = Math.abs(Math.sin((t - F.toe) * 9)) * 0.26 * hop;
    blend(b.p, this.a, this.b, hop);
    b.p[1] += up;
    b.at.position.x += hop * 0.3 * Math.sin(t * 2.2);
    b.face(t < F.kick + 0.1 ? 'angry' : t < F.toe - 0.1 ? 'shout' : 'cry');
    b.apply();
    // ---- the bottle: off the wall over their heads, and down
    if (t > F.kick) {
      const u = ramp(F.kick, F.wall, t);
      const d = t - F.wall;
      if (d < 0) this.bottle.position.set(lerp(BOSS.x + 0.7, 1.2, u), lerp(0.2, 2.4, easeOut(0, 1, u)), lerp(BOSS.z, WALL + 0.4, u));
      else this.bottle.position.set(1.2 + d * 0.9, Math.max(0.1, 2.4 + 1.2 * d - 6 * d * d), WALL + 0.4 + Math.min(1.6, d * 2.4));
      this.bottle.rotation.set(t * 17, 0, t * 23);
    }
    // ---- the team: jolted awake, up with a roar, and out past you
    this.team.forEach((m, i) => {
      const jolt = smooth(F.kick, F.kick + 0.12, t);
      const rise = smooth(F.up - 0.12 + i * 0.03, F.up + 0.16 + i * 0.03, t);
      const go = F.out + (SEATS - 1 - i) * 0.17;
      this.moodPose(m, i, 0.4);
      blend(this.a, m.p, sit(this.b, t, i, 0), jolt);
      cheerPose(this.b, t, i);
      const wild = Math.abs(Math.sin(t * 9 + i)) * 0.22;
      blend(m.p, this.a, this.b, rise);
      m.p[1] += wild * rise;
      let x = X0 + i * GAP;
      let z = BENCH_Z;
      let face = 0;
      if (t > go) {
        const d = t - go;
        // Off the bench and away to the right, arms still going.
        const run = 6.2 * d + 1.2 * d * d;
        x += run;
        z += Math.min(1.5 + (i % 2) * 0.6, d * 4);
        face = smooth(0, 0.18, d) * (Math.PI / 2);
        stride(this.b, t * 2.4 + i * 0.3, 1);
        arm(this.b, i % 2 === 0, 2.6 + 0.2 * Math.sin(t * 20), 0.35);
        blend(m.p, m.p, this.b, smooth(0, 0.15, d));
      }
      m.put(x, z, face, lerp(SIT_Y, 0, rise));
      m.face(t < F.kick ? MOOD_FACE[this.mood] : t < F.up - 0.1 ? 'shock' : 'shout');
      m.at.visible = x < 9;
      m.apply();
    });
    // ---- the lens: on his boot, then the whole bench, then low as they go and he hops
    if (t < F.wall - 0.02) {
      const k = smooth(0, F.kick, t);
      this.look3(BOSS.x + 1.15, 0.85, 3.0 - 0.35 * k, BOSS.x + 0.28, 0.98, BOSS.z, 31);
    } else if (t < F.out + 0.35) {
      // (Wide enough for him as well, hopping: never half a manager at the edge of it.)
      this.look3(-0.35, 1.3, lerp(5.0, 4.6, ramp(F.wall, F.out, t)), -0.1, 1.2, BENCH_Z, 34);
      this.shake(t, F.wall, 0.07);
      this.shake(t, F.up, 0.05);
    } else {
      const k = smooth(F.out + 0.3, F.end, t);
      // (He ends up on the right: the plate has the left.)
      this.look3(lerp(-0.4, -3.0, k), 0.95, lerp(4.6, 4.1, k), lerp(-0.9, -4.1, k), lerp(1.0, 0.92, k), -1.1, 35);
    }
  }

  private calm(t: number): void {
    const C = TALK.calm;
    const draw = ramp(C.draw, C.done, t);
    this.ink.geometry.setDrawRange(0, Math.floor(draw * this.inkBoxes) * 36);
    const b = this.boss;
    const aside = smooth(C.step, C.step + 0.35, t);
    // He draws with his back half turned, then steps off and holds out both hands: there.
    b.put(BOARD.x + 1.25 + 0.75 * aside, BOARD.z + 0.72 + 0.3 * aside, lerp(Math.PI + 0.75, 0.55, aside));
    rest(this.a);
    arm(this.a, true, 1.75 + 0.22 * Math.sin(t * 13), 0.1, 0.12 + 0.2 * Math.sin(t * 7));
    arm(this.a, false, 0.1, 0.35);
    head(this.a, -0.05, 0.15 * Math.sin(t * 4));
    rest(this.b);
    arm(this.b, true, 1.35, 0, -0.75);
    arm(this.b, false, 0.6, 0.6);
    head(this.b, -0.08, 0, 0.1);
    blend(b.p, this.a, this.b, aside);
    b.face(aside > 0.6 ? 'happy' : null);
    b.apply();
    // The bench: they lift their heads one after another, and nod it through together.
    this.team.forEach((m, i) => {
      const see = smooth(C.done - 0.2 + i * 0.07, C.done + 0.15 + i * 0.07, t);
      this.moodPose(m, i, t);
      sit(this.b, t, i, 0.05);
      const n = t > C.nod ? Math.max(0, Math.sin((t - C.nod) * 8.2)) * 0.5 * (1 - smooth(C.nod + 1.15, C.nod + 1.3, t)) : 0;
      head(this.b, n, -0.45 * (1 - smooth(C.nod - 0.05, C.nod + 0.1, t)));
      blend(m.p, m.p, this.b, see);
      // Then a clap, and the keeper on the end is still nodding.
      const clap = smooth(C.nod + 1.2, C.nod + 1.35, t);
      if (clap > 0 && i < SEATS - 1) {
        clapPose(this.a, t, i);
        legs(this.a, 1.42, 1.42, 0.12);
        blend(m.p, m.p, this.a, clap);
      } else if (clap > 0) head(m.p, Math.max(0, Math.sin((t - C.nod) * 8.2)) * 0.6);
      m.put(X0 + i * GAP, BENCH_Z, 0, SIT_Y);
      m.face(see > 0.5 ? 'happy' : MOOD_FACE[this.mood]);
      m.apply();
    });
    if (t < C.nod - 0.1) {
      const k = smooth(0, C.nod, t);
      this.look3(BOARD.x + 1.6, 1.55, lerp(3.2, 2.7, k), BOARD.x + 0.42, 1.5, BOARD.z, 34);
    } else this.look3(-0.5, 1.35, lerp(5.1, 4.6, ramp(C.nod, C.end, t)), -0.32, 1.14, BENCH_Z, 34);
  }

  private laugh(t: number): void {
    const L = TALK.laugh;
    const b = this.boss;
    const walk = ramp(L.walk, L.trip, t);
    const fall = easeIn(L.trip, L.floor, t);
    const up = smooth(L.up - 0.3, L.up, t);
    const x = lerp(BOSS.x - 0.75, BUCKET.x - 0.25, walk) + 0.55 * fall * (1 - up);
    // Marching up and down with a finger in the air, one boot into the bucket, flat out, and up again wearing it.
    stride(this.a, walk * 1.5, 0.55);
    arm(this.a, true, 2.7, 0.15);
    head(this.a, -0.1, 0.35);
    rest(this.b);
    tip(this.b, -1.52 * fall);
    hip(this.b, -0.26 * fall);
    arms(this.b, lerp(1.6, 3.0, fall) + 0.5 * Math.sin(t * 22) * (1 - fall), 0.5);
    legs(this.b, 0.35 * Math.sin(t * 15) * (1 - ramp(L.floor, L.floor + 0.25, t)), -0.2);
    head(this.b, -0.55 * fall);
    blend(b.p, this.a, this.b, smooth(L.trip - 0.05, L.trip + 0.08, t));
    if (up > 0) {
      rest(this.a);
      arms(this.a, 1.0 + 0.55 * bump(L.up + 0.1, 0.9, t), 1.15);
      lean(this.a, 0.55 * bump(L.up + 0.45, 0.8, t));
      blend(b.p, b.p, this.a, up);
    }
    b.put(x, BOSS.z + 0.1, lerp(Math.PI / 2, 0.1, up));
    b.face(t < L.trip ? null : 'shock');
    b.apply();
    // The bucket: on his foot, up in the air end over end, and down on his head.
    const B = this.bucket;
    if (t > L.trip - 0.08) {
      const fly = ramp(L.trip + 0.12, L.bucket, t);
      B.position.set(lerp(BUCKET.x, x + 1.35, fly), 0.05 + 4 * 2.1 * fly * (1 - fly) + 0.25 * fly, lerp(BUCKET.z, BOSS.z + 0.1, fly));
      B.rotation.set(0, 0, Math.PI * 3 * fly);
      if (t >= L.bucket) {
        // (Upside down over his head, wherever it is now.)
        b.at.updateMatrixWorld(true);
        const h = b.rig.head;
        this.v.set(0, 12.2 * VU, 0);
        h.localToWorld(this.v);
        this.root.worldToLocal(this.v);
        B.position.copy(this.v);
        const lie = (1 - up) * 1;
        B.rotation.set(0, 0, Math.PI - 1.5 * lie * 0.9);
        B.scale.setScalar(1.9);
      }
    }
    // The bench falls about.
    this.team.forEach((m, i) => {
      const go = smooth(L.floor + 0.05 + i * 0.05, L.floor + 0.3 + i * 0.05, t);
      this.moodPose(m, i, t);
      const roll = i === 1 || i === 3 ? smooth(L.roll + i * 0.1, L.roll + 0.4 + i * 0.1, t) : 0;
      const j = Math.sin(t * 17 + i * 2);
      if (i === 0 || i === 4) {
        // Pointing at him, the other arm across his ribs.
        sit(this.b, t, i, 0.1);
        arm(this.b, i === 4, 1.65, 0, i === 4 ? 0.6 : -0.75);
        arm(this.b, i !== 4, 1.0, 0, 0.7);
        tip(this.b, 0.12 + 0.07 * j);
        head(this.b, -0.25 + 0.1 * j, -0.3);
      } else if (i === 2) {
        // Slapping his knees.
        sit(this.b, t, i, 0.5);
        arms(this.b, 1.15 + 0.4 * Math.max(0, j), 0.05);
        head(this.b, 0.2 + 0.15 * j);
      } else {
        // On his back on the floor, boots going.
        sit(this.b, t, i, 0);
        head(this.b, -0.3, 0, 0.1 * j);
      }
      blend(m.p, m.p, this.b, go);
      if (roll > 0) {
        rest(this.a);
        tip(this.a, 1.5, 0.15 * Math.sin(t * 6 + i));
        hip(this.a, -0.16);
        legs(this.a, 1.1 + 0.5 * j, 1.1 - 0.5 * j, 0.1);
        arms(this.a, 1.0, 0, 0.6);
        head(this.a, 0.2 + 0.1 * j);
        blend(m.p, m.p, this.a, roll);
      }
      m.put(X0 + i * GAP, BENCH_Z + 1.35 * roll, (i % 2 ? -0.5 : 0.5) * roll, lerp(SIT_Y, 0, roll) + 0.45 * bump(L.roll + i * 0.1, 0.35, t));
      m.face(t < L.trip ? MOOD_FACE[this.mood] : t < L.floor + 0.1 ? 'shock' : 'happy');
      m.apply();
    });
    if (t < L.roll) this.look3(-1.3, 1.05, 3.7, lerp(-2.3, -1.5, smooth(0, L.floor, t)), 0.95, BOSS.z, 38);
    // (Him in the bucket just left of the middle, the two on the floor right of him, and the plate in the corner nobody is in.)
    else this.look3(lerp(-1.1, -1.5, ramp(L.roll, L.end, t)), 1.3, lerp(5.0, 4.5, smooth(L.roll, L.end, t)), lerp(-0.9, -1.3, ramp(L.roll, L.end, t)), 1.0, -1.4, 37);
    this.shake(t, L.floor, 0.06);
  }
}
