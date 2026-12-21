import * as THREE from 'three';
import { bounce, bump, clamp01, easeIn, easeOut, lerp, overshoot, ramp, ring, smooth } from '../../game/scenes/core';
import { FIRST as F } from '../../game/scenes/more';
import { VU } from '../characters';
import {
  GOLD, GOLD_L, INK, Man, arm, arms, bit, blend, cheerPose, clapPose, fitText, head, hip, idle, inkOn, lean, legs, newPose, person, rest, stride, wavePose,
  type Bit, type StageLook,
} from '../sceneStage';
import { shade } from '../palette';
import { trimColour } from '../unveilStage';
import { BoxBuilder } from '../voxel';
import type { SceneClub } from './ground';
import { MoreStage, hex, roundBoxes, teamOf, treeBoxes, type Lamps } from './moreKit';
import { crestOnto } from './paint';
import { houses } from './town';

/**
 * FIRST DAY: a grey morning outside a small old ground. A van that has seen better days rattles up and backfires, you
 * climb out in your best suit, and the kit man drops a ring of keys on you that nearly takes you to the floor. The
 * first key snaps in the padlock. Nobody knows where to look; and then the gates, which were never really locked, fall
 * flat on their own and the sun comes up over the pitch behind them. Yours.
 */

const WALL = -4.4;
const GATE = { w: 3.4, h: 3.0 };
/** Where the van stops (its middle), how long and wide it is. */
const VAN = { x: -4.35, z: -0.5 };
const MEET = { x: -0.86, z: -0.9 };
const LOCK = { x: 0, y: 1.22, z: WALL + 0.24 };

const GREY: Lamps = { sky: 0xb9cfdc, fog: 0xc9dbe4, near: 24, far: 130, hemiSky: 0xdfe9f2, hemiGround: 0x9a9486, hemi: 1.75, sun: 0xfdf3e4, sunI: 1.25, fill: 0.1, face: 0.35 };
const GLOW: Lamps = { sky: 0xffdf9c, fog: 0xffeab8, near: 34, far: 190, hemiSky: 0xfff3dc, hemiGround: 0xa8a070, hemi: 1.75, sun: 0xffe7b0, sunI: 2.7, fill: 0.15, face: 0.5 };

export class FirstDayStage extends MoreStage {
  private readonly boss_: Man;
  private readonly kitMan: Man;
  private readonly team: { m: Man; x: number; z: number; face: number }[] = [];
  private readonly van = new THREE.Group();
  private readonly vanBody: THREE.Mesh;
  private readonly door: THREE.Mesh;
  private readonly wheels: THREE.Mesh[] = [];
  private readonly cap: THREE.Mesh;
  private readonly keys: THREE.Mesh;
  private readonly key: THREE.Mesh;
  private readonly stub: THREE.Mesh;
  private readonly lock: THREE.Mesh;
  private readonly gates: THREE.Mesh[] = [];
  private readonly sheet: THREE.Mesh;
  private readonly sunny: THREE.Mesh;
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();

  constructor(club: SceneClub, look: StageLook) {
    super(look, 'day');
    this.shadowAt(-0.4, -1.6, 7.5);
    const c1 = club.kit.shirt;
    const trim = trimColour(club.kit);
    const brick = 0xc98b6b, brickD = 0xb67a5c;
    // ---- the street and the old wall
    this.add(this.prop((b) => {
      b.box(0, -0.06, -1.6, 44, 0.12, 7.4, 0xbdb6a8);
      for (let x = -14; x <= 14; x += 1.4) b.box(x, 0.003, -1.6, 0.04, 0.012, 7.4, 0xa49d8f);
      for (let z = -5; z <= 2; z += 1.4) b.box(0, 0.003, z, 44, 0.012, 0.04, 0xa49d8f);
      b.box(0, -0.12, 6, 44, 0.12, 8, 0x5b5e66);
      b.box(0, -0.03, 2.2, 44, 0.14, 0.26, 0x8d877b);
      // (Puddles, a crack, tufts of grass at the foot of the wall: nobody has looked after it for years.)
      b.box(-1.6, 0.008, 1.1, 1.5, 0.014, 0.6, 0x8fb0c4);
      b.box(-1.2, 0.009, 1.35, 0.9, 0.014, 0.5, 0x8fb0c4);
      b.box(3.7, 0.008, 0.6, 1.0, 0.014, 0.44, 0x8fb0c4);
      for (const s of [-1, 1]) {
        const w = 13;
        const cx = s * (GATE.w / 2 + 0.55 + w / 2);
        b.box(cx, 1.75, WALL - 0.3, w, 3.5, 0.6, brick);
        for (let i = 0; i < 40; i++) {
          const x = cx - w / 2 + 0.3 + this.rnd() * (w - 0.6), y = 0.25 + Math.floor(this.rnd() * 12) * 0.27;
          b.box(x, y, WALL + 0.004, 0.5, 0.2, 0.02, this.rnd() < 0.5 ? brickD : shade(brick, 1.08));
        }
        b.box(cx, 3.56, WALL - 0.3, w + 0.1, 0.14, 0.76, 0xe6ddca);
        // (The club's colour in a band along the bottom, half of it flaked away.)
        for (let i = 0; i < 9; i++) if ((i * 7 + (s > 0 ? 3 : 0)) % 5 !== 1) b.box(cx - w / 2 + 0.72 + i * 1.44, 0.5, WALL + 0.02, 1.44, 1.0 - 0.14 * (i % 3), 0.04, c1);
        for (let i = 0; i < 12; i++) b.box(cx - w / 2 + 0.6 + i * 1.03, 0.09 + 0.05 * (i % 3), WALL + 0.12, 0.2, 0.2 + 0.1 * (i % 3), 0.12, i % 2 ? 0x6fae48 : 0x86c455);
        // The gate posts.
        b.box(s * (GATE.w / 2 + 0.28), 1.95, WALL - 0.2, 0.56, 3.9, 0.9, brickD, { top: 0xe6ddca });
        b.box(s * (GATE.w / 2 + 0.28), 3.98, WALL - 0.2, 0.72, 0.16, 1.06, 0xe6ddca);
      }
    }));
    // ---- the name over the gate, hung a little crooked
    const sign = this.picture(4.5, 0.86, 100, (g, w, h) => {
      g.fillStyle = hex(shade(c1, 0.94));
      g.fillRect(0, 0, w, h);
      g.fillStyle = hex(trim);
      g.fillRect(0, 0, w, 8);
      g.fillRect(0, h - 8, w, 8);
      crestOnto(g, club.crest, 8, 8, 70, h - 16);
      fitText(g, club.name.toUpperCase(), w / 2 + 36, h / 2, w - 110, h * 0.56, inkOn(c1));
    });
    const board = this.prop((b) => { b.box(0, 0, -0.06, 4.6, 0.96, 0.1, 0x6e4a28); for (const s of [-1, 1]) b.box(s * 1.9, 0.62, -0.06, 0.06, 0.4, 0.06, 0x55555f); });
    board.add(sign);
    board.position.set(0, 4.2, WALL + 0.1);
    board.rotation.z = -0.025;
    this.add(board);
    this.add(this.prop((b) => b.box(0, 4.92, WALL - 0.2, 5, 0.12, 0.2, 0x55555f)));
    // ---- the two gates, old green planks, and a padlock where they meet
    for (const s of [-1, 1]) {
      const w = GATE.w / 2;
      const d = this.prop((b) => {
        for (let i = 0; i < 5; i++) {
          const x = -s * ((i + 0.5) * (w / 5)) + s * w;
          b.box(x, GATE.h / 2 + 0.05 - 0.05 * (i % 2), 0, w / 5 - 0.02, GATE.h - 0.1 * (i % 2), 0.09, i % 2 ? 0x4f8560 : 0x589269, { top: 0x86b893 });
        }
        for (const y of [0.55, 2.35]) b.box((s * w) / 2, y, 0.07, w - 0.06, 0.2, 0.07, 0x3f6e4e);
        b.box((s * w) / 2, 1.45, 0.07, w * 1.5, 0.16, 0.06, 0x3f6e4e, { rotY: 0 });
        b.box(s * 0.16, LOCK.y + 0.1, 0.08, 0.16, 0.3, 0.09, 0x6b7280);
      });
      d.position.set(0, 0.02, WALL + 0.05);
      this.gates.push(this.add(d));
    }
    this.lock = this.add(this.prop((b) => {
      b.box(0, 0, 0.05, 0.4, 0.34, 0.16, GOLD, { top: GOLD_L });
      b.box(0, 0.24, 0.05, 0.3, 0.07, 0.08, 0xb9c0cc);
      for (const s of [-1, 1]) b.box(s * 0.13, 0.19, 0.05, 0.07, 0.12, 0.08, 0xb9c0cc);
      b.box(0, 0.02, 0.14, 0.09, 0.09, 0.02, INK);
      b.box(0, -0.05, 0.14, 0.05, 0.12, 0.02, INK);
    }));
    // ---- what is behind them: a pitch, a goal, a small stand, trees, the morning
    this.add(this.prop((b) => {
      for (let i = 0; i < 14; i++) b.box(0, -0.05, WALL - 0.65 - 2.4 * (i + 0.5), 60, 0.1, 2.4, i % 2 ? 0x8fce56 : 0x7dbd47);
      b.box(0, 0.006, WALL - 3.2, 46, 0.012, 0.14, 0xfbfbf4);
      b.box(0, 0.006, WALL - 26, 46, 0.012, 0.14, 0xfbfbf4);
      for (const s of [-1, 1]) b.box(s * 4.4, 0.006, WALL - 23.6, 0.14, 0.012, 4.8, 0xfbfbf4);
      b.box(0, 0.006, WALL - 21.2, 8.8, 0.012, 0.14, 0xfbfbf4);
      // The goal.
      for (const s of [-1, 1]) b.box(s * 1.9, 1.05, WALL - 26, 0.14, 2.1, 0.14, 0xffffff);
      b.box(0, 2.12, WALL - 26, 3.94, 0.14, 0.14, 0xffffff);
      for (let i = 0; i < 11; i++) b.box(-1.8 + i * 0.36, 1.05, WALL - 26.9, 0.03, 2.1, 0.03, 0xeef2f4);
      for (let i = 0; i < 6; i++) b.box(0, 0.2 + i * 0.38, WALL - 26.9, 3.7, 0.03, 0.03, 0xeef2f4);
      // Nothing round it yet but the white rail, a tea hut, bunting on its poles, and a lot of trees: the ground you start with.
      const rail = WALL - 30;
      for (const y of [0.38, 0.78]) b.box(0, y, rail, 46, 0.1, 0.08, 0xf6f4ec, { top: 0xffffff });
      for (let i = 0; i <= 18; i++) b.box(-21.6 + i * 2.4, 0.45, rail, 0.16, 0.9, 0.16, 0xf6f4ec, { top: 0xffffff });
      b.box(-5.2, 1.3, rail - 2.6, 3.8, 2.6, 1.8, 0xe2d5b4); b.box(-5.2, 1.7, rail - 1.68, 3.2, 1.0, 0.06, 0x6e5238); b.box(-5.2, 2.7, rail - 2.6, 4.3, 0.24, 2.4, shade(c1, 0.8), { top: c1 }); b.box(-5.2, 1.13, rail - 1.6, 3.9, 0.12, 0.5, 0xd29b62);
      for (let i = 0; i < 8; i++) b.box(-7.02 + i * 0.52, 2.45, rail - 1.3, 0.52, 0.12, 0.9, i % 2 ? 0xfbfbf4 : c1);
      for (let i = 0; i < 6; i++) {
        const x = -17.5 + i * 7;
        b.box(x, 1.75, rail - 0.2, 0.14, 3.5, 0.14, 0xf6f4ec);
        if (i < 5) for (let q = 0; q < 14; q++) { const u = (q + 0.5) / 14; b.box(x + u * 7, 3.24 - 0.62 * Math.sin(u * Math.PI), rail - 0.2, 0.36, 0.34, 0.04, [c1, trim, GOLD][q % 3]); }
      }
      for (const [x, z, k] of [[-12, -36, 2], [-1, -37, 2.2], [4, -35, 1.7], [10, -37, 2.1], [14, -34, 1.6]] as const) treeBoxes(b, x, WALL + z, k, 0x66c44c);
      for (const [x, z, k] of [[-19, -30, 1.6], [-23, -24, 1.9], [19, -31, 1.7], [24, -25, 2], [-17, -36, 2.2], [18, -38, 2.2]] as const) treeBoxes(b, x, WALL + z, k, 0x5fbf45);
    }, false));
    // (The sun itself, just over the roof: no haze in front of it.)
    const disc = new BoxBuilder();
    roundBoxes(disc, 6.4, 0xfff2b8, 0, 0, -1, 9);
    roundBoxes(disc, 5.0, 0xffffff, 0, 0, 1.8, 9);
    const sunny = this.add(new THREE.Mesh(this.own(disc.build()), this.own(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }))));
    sunny.scale.z = 0.1;
    sunny.position.set(7.5, 11.2, WALL - 62);
    this.sunny = sunny;
    // The houses over the road, seen as he turns round.
    const town = this.prop((b) => houses(b, -16, 8, 2, [c1, trim]), false);
    town.position.set(0, 0, 13);
    town.rotation.y = Math.PI;
    this.add(town);

    // ---- the van: two tone, a door that does not match, and a hub cap that is not staying
    const cream = 0xf0e6cc, teal = 0x4aa3a0, rust = 0xb5652f;
    this.vanBody = this.prop((b) => {
      b.box(-0.2, 1.42, 0, 3.0, 1.24, 1.64, cream, { top: 0xfffaf0 });
      b.box(0, 0.68, 0, 3.7, 0.72, 1.7, teal, { top: shade(teal, 1.1) });
      b.box(1.56, 0.9, 0, 0.6, 0.5, 1.6, teal, { top: shade(teal, 1.14) });
      b.box(-0.2, 1.08, 0, 3.06, 0.08, 1.7, 0xf8f8f0);
      // Windscreen, side windows, a rack with a mattress tied on it, lamps, a bent bumper.
      b.box(1.31, 1.52, 0, 0.06, 0.7, 1.36, 0x6b90a8);
      for (const x of [-1.15, -0.25]) for (const s of [-1, 1]) b.box(x, 1.55, s * 0.83, 0.7, 0.5, 0.03, 0x6b90a8);
      b.box(-0.4, 2.1, 0, 2.2, 0.06, 1.3, 0x8a5a36);
      b.box(-0.45, 2.24, 0, 1.9, 0.22, 1.1, 0xf6f4ec, { top: 0xdfe7f2 });
      for (const x of [-1, 0.1]) b.box(x, 2.25, 0, 0.07, 0.27, 1.16, 0xe8443a);
      for (const s of [-1, 1]) { b.box(1.88, 0.86, s * 0.56, 0.08, 0.26, 0.28, 0xfff1b8); b.box(1.86, 0.6, s * 0.56, 0.08, 0.1, 0.24, 0xff9a3a); }
      b.box(1.92, 0.42, 0.06, 0.14, 0.16, 1.74, 0xc9ccd4);
      b.box(-1.9, 0.44, 0, 0.12, 0.16, 1.7, 0xc9ccd4);
      b.box(-1.98, 0.28, -0.5, 0.34, 0.12, 0.12, 0x3a3a46);
      for (const [x, y, w, h] of [[-1.3, 0.52, 0.42, 0.2], [-0.7, 0.86, 0.2, 0.14], [1.5, 0.74, 0.26, 0.22]] as const) b.box(x, y, 0.857, w, h, 0.02, rust);
      b.box(-1.0, 0.72, 0.862, 0.5, 0.36, 0.02, shade(c1, 1));
    });
    this.van.add(this.vanBody);
    this.door = this.prop((b) => {
      b.box(-0.42, 0.98, 0.02, 0.84, 1.2, 0.07, 0xf2c14b);
      b.box(-0.42, 1.5, 0.05, 0.62, 0.5, 0.05, 0x6b90a8);
      b.box(-0.72, 1.06, 0.07, 0.14, 0.06, 0.05, 0x55555f);
    });
    this.door.position.set(1.28, 0, 0.84);
    this.vanBody.add(this.door);
    for (const x of [-1.15, 1.2]) for (const s of [-1, 1]) {
      const w = this.prop((b) => {
        b.box(0, 0, 0, 0.5, 0.74, 0.26, INK);
        b.box(0, 0, 0, 0.74, 0.5, 0.25, INK);
        b.box(0, 0, s * 0.13, 0.3, 0.3, 0.04, 0x8a8f9c);
      });
      w.position.set(x, 0.37, s * 0.78);
      this.wheels.push(w);
      this.van.add(w);
    }
    this.add(this.van);
    this.cap = this.add(this.prop((b) => {
      b.box(0, 0, 0, 0.24, 0.42, 0.05, 0xdfe3ea);
      b.box(0, 0, 0, 0.42, 0.24, 0.05, 0xdfe3ea);
      b.box(0, 0, 0.03, 0.16, 0.16, 0.04, 0xf6f8fb);
    }));

    // ---- you, the kit man, and the team in a row
    this.boss_ = this.boss(club, 'happy', 'worry', 'shock', 'joy');
    const coat = { shirt: 0x9a7b52, shirt2: 0x9a7b52, pattern: 'plain' as const, shorts: 0x9a7b52, socks: 0x4a4d58, gk: 0x9a7b52 };
    this.kitMan = this.cast(person('kit-man', { skin: 1, hair: 5, hairColor: 5, beard: 1, boots: 0x3a2c20 }), coat, false, 0.88).ready('happy', 'worry', 'shock');
    this.wear(this.kitMan, 'head', (b) => {
      // A flat cap, tipped forward, and a white moustache.
      b.box(0.2 * VU, 9.4 * VU, 0, 10 * VU, 1.6 * VU, 10 * VU, 0x6b6f58, { top: 0x7d8268 });
      b.box(5.2 * VU, 8.9 * VU, 0, 2.6 * VU, 0.8 * VU, 7.6 * VU, 0x5b5f4a);
      b.box(4.9 * VU, 2.9 * VU, 0, 0.7 * VU, 1 * VU, 4.4 * VU, 0xf2efe6);
    });
    const line = teamOf(club, this.low ? 5 : 6);
    const spots: readonly [number, number, number][] = [[2.35, -2.55, -0.32], [-2.3, -3.1, 0.3], [3.4, -2.75, -0.42], [4.5, -2.6, -0.5], [-3.35, -3.25, 0.4], [5.55, -2.85, -0.55]];
    line.forEach((p, i) => {
      const m = this.cast(p, club.strip, p.role === 'GK').ready('happy', 'shock', 'worry', 'joy');
      this.team.push({ m, x: spots[i][0], z: spots[i][1], face: spots[i][2] });
    });
    this.fuse();

    // ---- their bed sheet: WELCOME BOSS, in paint that ran
    this.sheet = this.add(this.picture(3.5, 0.92, 110, (g, w, h) => {
      g.fillStyle = '#fbfbf4';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#e4e2d6';
      for (let i = 0; i < 6; i++) g.fillRect(w * (0.08 + i * 0.17), 0, 5, h);
      fitText(g, 'WELCOME BOSS', w / 2, h * 0.5, w - 44, h * 0.62, 0xe8443a);
      g.fillStyle = '#e8443a';
      for (const [x, l] of [[0.12, 0.2], [0.33, 0.13], [0.62, 0.22], [0.85, 0.12]]) g.fillRect(w * x, h * 0.7, 6, h * l);
    }));
    // (Hung by its left corner: the right one comes down with the bang.)
    this.sheet.geometry.translate(1.75, -0.46, 0);

    // ---- the keys: a ring as big as a steering wheel, nine of them on it, and the one that is meant to fit
    this.keys = this.add(this.prop((b) => {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        b.box(Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0, 0.17, 0.17, 0.09, 0xc9ccd4);
      }
      for (let i = 0; i < 9; i++) {
        const a = Math.PI + ((i + 0.5) / 9) * Math.PI;
        const x = Math.cos(a) * 0.42, y = Math.sin(a) * 0.42;
        keyBoxes(b, x * 1.1, y * 1.1, 0.02 * (i % 3) - 0.02, 0.62 + 0.14 * (i % 3), [GOLD, 0xb9c0cc, 0xb5652f][i % 3]);
      }
    }));
    this.key = this.add(this.prop((b) => keyBoxes(b, 0, 0, 0, 1.25, GOLD_L)));
    this.stub = this.add(this.prop((b) => { b.box(0, 0, 0, 0.1, 0.24, 0.07, GOLD_L); b.box(0.09, -0.08, 0, 0.1, 0.07, 0.07, GOLD_L); }));

    const bits: Bit[] = [];
    // Smoke out of the back all the way in, then the bang.
    for (let i = 0; i < (this.low ? 9 : 18); i++) {
      const t0 = i * (F.stop / 18) * (this.low ? 2 : 1);
      bits.push(bit({ t0, life: 0.9, x: this.vanX(t0) - 2.1, y: 0.3, z: VAN.z - 0.5, vx: -0.7, vy: 0.5 + this.rnd() * 0.4, vz: (this.rnd() - 0.5) * 0.5, g: -0.5, drag: 1.2, size: 0.24 + this.rnd() * 0.16, spin: 1.5, color: i % 2 ? 0xdfe3e6 : 0xc4cacf, floor: -9 }));
    }
    for (let i = 0; i < (this.low ? 14 : 30); i++) bits.push(bit({
      t0: F.bang, life: 1.3 + this.rnd() * 0.7, x: VAN.x - 2.0, y: 0.4 + this.rnd() * 0.3, z: VAN.z - 0.5, vx: -2.6 + this.rnd() * 3.2, vy: 1.2 + this.rnd() * 2.6, vz: (this.rnd() - 0.3) * 2.6, g: -0.7, drag: 2.4,
      size: 0.32 + this.rnd() * 0.34, spin: 1.6, color: [0x55555f, 0x7a7d86, 0x3f414a][i % 3], floor: -9,
    }));
    // Sparks where the key goes, dust and leaves as the gates land.
    for (let i = 0; i < 12; i++) bits.push(bit({ t0: F.snap, life: 0.5, x: LOCK.x - 0.1, y: LOCK.y, z: LOCK.z + 0.2, vx: (this.rnd() - 0.5) * 3, vy: 0.8 + this.rnd() * 2, vz: 0.6 + this.rnd() * 1.6, size: 0.06, color: i % 2 ? GOLD_L : 0xffffff }));
    for (let i = 0; i < (this.low ? 18 : 44); i++) bits.push(bit({
      t0: F.fall, life: 1.1 + this.rnd() * 0.6, x: (this.rnd() - 0.5) * 3.6, y: 0.1, z: WALL - 0.4 - this.rnd() * 2.6, vx: (this.rnd() - 0.5) * 4.4, vy: 0.8 + this.rnd() * 1.6, vz: 0.4 + this.rnd() * 2.6, g: 0.2, drag: 2.6,
      size: 0.2 + this.rnd() * 0.26, spin: 1.4, color: [0xf6e6bf, 0xe9d8ad, 0xfff3d2][i % 3], floor: -9,
    }));
    const paper = [c1, trim, GOLD, 0xffffff];
    bits.push(...this.confetti(60, F.cheer, 3.4, 1.7, -2.4, 5, paper, 6), ...this.confetti(50, F.cheer + 0.08, -2.8, 1.7, -2.8, 5, paper, 6));
    this.bits(bits);
  }

  /** The van rolls in and pulls up short, nose down. */
  private vanX(t: number): number {
    return lerp(-17, VAN.x, easeOut(-0.3, F.stop, t));
  }

  protected pose(t: number): void {
    const { a, b, v } = this;
    // ---- the light: grey, until the gates go
    const dawn = smooth(F.fall - 0.1, F.fall + 0.9, t);
    this.lamps(GREY, GLOW, dawn);
    this.sunny.visible = dawn > 0.02;
    this.sunny.position.y = lerp(4, 11.2, easeOut(F.fall, F.end - 0.6, t));
    // ---- the van
    const x = this.vanX(t);
    const roll = 1 - ramp(F.stop - 0.3, F.stop, t);
    const dip = 0.06 * ring(F.stop - 0.16, t, 2.4, 3.2);
    const bang = ring(F.bang, t, 6, 6);
    this.van.position.set(x, 0, VAN.z);
    this.vanBody.position.y = 0.035 * Math.abs(Math.sin(t * 17)) * roll + 0.1 * Math.max(0, bang) + (t > F.stop && t < F.out ? 0.012 * Math.sin(t * 60) : 0);
    this.vanBody.rotation.set(0.02 * Math.sin(t * 13) * roll, 0, -dip + 0.05 * bang);
    for (const w of this.wheels) w.rotation.z = -x / 0.37;
    const swing = overshoot(F.out - 0.14, F.out + 0.12, t, 2.4) * (1 - smooth(F.out + 0.62, F.out + 0.8, t));
    this.door.rotation.y = 1.3 * swing;
    // The hub cap: off the front wheel with the bang, a lap of its own, and down on its face.
    const u = ramp(F.bang, F.bang + 1.25, t);
    if (u <= 0) {
      this.cap.position.set(x + 1.2, 0.37, VAN.z + 0.96);
      this.cap.rotation.set(0, 0, -x / 0.37);
    } else {
      const flat = smooth(0.72, 1, u);
      this.cap.position.set(VAN.x + 1.2 + 2.1 * easeOut(0, 1, u), lerp(0.21 + 0.16 * (1 - Math.min(1, u * 5)), 0.03, flat), VAN.z + 0.96 + 0.85 * u);
      this.cap.rotation.set(0, 0.5 * u, -u * 11);
      this.cap.rotation.x = -1.57 * flat + 0.3 * Math.sin(t * 34) * bump(0.72, 0.28, u);
    }
    // ---- the sheet lets go of its right corner
    const drop = bounce(F.bang + 0.05, F.bang + 0.75, t);
    this.sheet.position.set(-1.72, 3.55, WALL + 0.5);
    this.sheet.rotation.z = -1.32 * drop + 0.02 * Math.sin(t * 2.3);
    this.sheet.position.x = -1.72 - 0.35 * drop;

    // ---- you
    const m = this.boss_;
    const seatX = VAN.x + 0.85, seatZ = VAN.z + 0.5;
    const down = smooth(F.out + 0.05, F.out + 0.3, t);
    const walk = ramp(F.out + 0.45, F.meet, t);
    const toLock = ramp(F.key - 0.72, F.key - 0.16, t);
    let bx = lerp(seatX, seatX + 0.15, down), bz = lerp(seatZ, 1.15, down), by = lerp(0.42, 0, easeIn(F.out + 0.05, F.out + 0.3, t));
    let face = lerp(0.6, 0.2, down);
    if (walk > 0) {
      // (Round the nose of the van and across to the gate.)
      const k = walk;
      bx = lerp(seatX + 0.15, MEET.x, k);
      bz = lerp(1.15, MEET.z, smooth(0.35, 1, k));
      face = lerp(lerp(0.2, 1.75, smooth(0, 0.2, k)), 0.78, smooth(0.8, 1, k));
    }
    if (toLock > 0) {
      bx = lerp(MEET.x, -0.98, smooth(0, 1, toLock));
      bz = lerp(MEET.z, WALL + 0.98, smooth(0, 1, toLock));
      face = lerp(lerp(0.78, 2.6, smooth(0, 0.3, toLock)), 2.05, smooth(0.7, 1, toLock));
    }
    rest(a);
    idle(a, t, 2);
    if (t < F.out + 0.45) {
      // Off the step, a tug at his tie, chin up.
      const tug = smooth(F.out + 0.26, F.out + 0.36, t);
      arm(a, true, 1.7 * tug, 0, 0.62 * tug);
      arm(a, false, 0.1, 0.2);
      hip(a, -0.08 * bump(F.out + 0.26, 0.2, t));
      head(a, -0.06, 0.25);
    }
    if (walk > 0 && walk < 1) {
      stride(b, walk * 2.6, 0.45);
      head(b, -0.05, 0.1);
      blend(a, a, b, smooth(0, 0.08, walk) * (1 - smooth(0.92, 1, walk)));
    }
    if (toLock > 0 && toLock < 1) {
      stride(b, toLock * 1.8, 0.3);
      blend(a, a, b, smooth(0, 0.1, toLock) * (1 - smooth(0.9, 1, toLock)));
    }
    // The keys land in his arms and take him down with them; then he has got them, just.
    const held = t >= F.drop;
    const sag = held ? 1 - smooth(F.drop + 0.35, F.drop + 0.7, t) * 0.62 : 0;
    const give = bump(F.drop - 0.02, 0.5, t);
    const carry = smooth(F.drop - 0.2, F.drop - 0.05, t) * (1 - smooth(F.fall + 0.35, F.fall + 0.6, t));
    if (carry > 0) {
      rest(b);
      if (walk >= 1 && toLock > 0 && toLock < 1) stride(b, toLock * 1.8, 0.3);
      arms(b, lerp(1.25, 0.62, sag), 0.02, 0.16);
      lean(b, 0.4 * sag * (held ? 1 : 0) + 0.2 * give);
      hip(b, -0.16 * give - 0.05 * sag);
      legs(b, 0.3 * give, -0.3 * give, 0.3 * sag);
      head(b, held ? 0.12 * sag - 0.1 : 0.15, 0);
      blend(a, a, b, carry);
    }
    // At the lock: the big key in his right hand, a push, a turn, and it is gone.
    const reach = smooth(F.key - 0.1, F.key + 0.14, t) * (1 - smooth(F.fall + 0.3, F.fall + 0.6, t));
    const twist = smooth(F.key + 0.2, F.snap, t);
    if (reach > 0) {
      const off = smooth(F.snap, F.snap + 0.06, t);
      arm(a, true, lerp(a[17], lerp(1.36, 1.75, off), reach), 0.02, lerp(0.1, -0.12, off) * reach);
      a[15 + 1] = lerp(a[15 + 1], 0.12, reach);
      lean(a, lerp(-a[8], 0.12 + 0.12 * twist * (1 - off) - 0.1 * off, reach));
      head(a, 0.05 - 0.05 * off, 0.1 * (1 - off), 0.14 * twist * (1 - off));
      if (t > F.snap && t < F.creak) a[12] += 0;
    }
    if (t > F.snap + 0.35) {
      // Slowly round to us, with half a key in his hand.
      const look_ = smooth(F.snap + 0.35, F.snap + 0.7, t) * (1 - smooth(F.creak + 0.1, F.creak + 0.3, t));
      face -= 1.75 * look_;
      head(a, 0.02, lerp(0, -0.2, look_));
    }
    if (t > F.fall + 0.25) {
      // He takes in what is behind it; then both arms go up.
      const turn = smooth(F.cheer - 0.05, F.cheer + 0.35, t);
      const up = smooth(F.cheer + 0.25, F.cheer + 0.5, t);
      face = lerp(face, 0.0, turn);
      bx = lerp(bx, 0, smooth(F.fall + 0.25, F.cheer + 0.3, t));
      rest(b);
      arms(b, 0.35, 0.3);
      head(b, -0.1);
      blend(a, a, b, smooth(F.fall + 0.25, F.fall + 0.5, t));
      cheerPose(b, t, 1);
      blend(a, a, b, up);
      a[1] += 0.12 * Math.abs(Math.sin(t * 8)) * up;
    }
    m.at.visible = t > F.out - 0.05;
    m.p.set(a);
    m.put(bx, bz, face, by);
    m.face(t < F.drop - 0.02 ? (t > F.out + 0.3 ? 'happy' : null) : t < F.drop + 0.55 ? 'shock' : t < F.snap ? 'happy' : t < F.fall + 0.35 ? 'shock' : t < F.cheer + 0.2 ? 'happy' : 'joy');
    m.apply();

    // ---- the kit man: over with the keys, both arms full, and then a shrug
    const k = this.kitMan;
    const come = ramp(F.out + 0.2, F.meet, t);
    const back = smooth(F.drop + 0.02, F.drop + 0.3, t);
    const kx = lerp(3.0, 0.36, come) + 0.42 * back, kz = lerp(-1.9, MEET.z + 0.05, come);
    const aside = smooth(F.key - 0.62, F.key - 0.12, t);
    rest(a);
    if (come < 1) stride(a, come * 4.2, 0.22);
    else idle(a, t, 4);
    const load = 1 - smooth(F.drop - 0.03, F.drop + 0.05, t);
    rest(b);
    legs(b, a[20], a[23]);
    hip(b, a[1]);
    arms(b, 1.3 + 0.25 * bump(F.drop - 0.34, 0.34, t), 0.02, 0.16);
    lean(b, -0.22 + 0.4 * bump(F.drop - 0.12, 0.3, t));
    blend(k.p, a, b, load);
    if (t > F.snap + 0.1) {
      const s = smooth(F.snap + 0.35, F.snap + 0.5, t) * (1 - smooth(F.creak + 0.15, F.creak + 0.3, t));
      rest(b);
      arms(b, 0.95, 0.95);
      hip(b, 0.02 * s);
      head(b, 0.05, 0, 0.24);
      blend(k.p, k.p, b, s);
    }
    if (t > F.cheer) {
      clapPose(b, t, 2, 15);
      blend(k.p, k.p, b, smooth(F.cheer, F.cheer + 0.2, t));
    }
    const hop = 0.28 * bump(F.bang + 0.02, 0.32, t);
    const off = smooth(F.fall + 0.1, F.cheer, t);
    k.put(lerp(lerp(kx, 1.12, aside), 1.5, off), lerp(lerp(kz, WALL + 0.98, aside), WALL + 1.5, off), lerp(lerp(-1.25, -0.8, come), lerp(-1.02, -0.32, smooth(F.snap + 0.3, F.snap + 0.55, t)), aside), hop);
    k.face(t < F.bang ? 'happy' : t < F.bang + 0.5 ? 'shock' : t < F.snap ? 'happy' : t < F.fall + 0.3 ? 'worry' : 'happy');
    k.apply();

    // ---- the ring of keys: his, then yours
    if (t < F.drop) {
      const toss = ramp(F.drop - 0.16, F.drop, t);
      this.hands(k, v);
      this.keys.position.set(v.x, v.y + 0.1, v.z + 0.12);
      if (toss > 0) {
        const hx = this.keys.position.x;
        this.hands(m, v);
        this.keys.position.x = lerp(hx, v.x, toss);
        this.keys.position.y += 0.3 * bump(0, 1, toss);
      }
    } else {
      this.hands(m, v);
      this.keys.position.set(v.x, v.y - 0.02, v.z + 0.1);
      if (reach > 0) {
        // (On his left arm while he works the lock.)
        this.hand(m, false, this.v2);
        this.keys.position.lerp(this.v2.add(this.v3.set(-0.06, -0.2, 0.08)), reach);
      }
    }
    const lift_ = smooth(F.cheer + 0.1, F.cheer + 0.45, t);
    if (lift_ > 0) {
      this.hand(m, true, v, 0.02);
      this.keys.position.lerp(this.v2.set(v.x - 0.1, v.y - 0.34, v.z + 0.14), lift_);
    }
    const jingle = Math.exp(-Math.max(0, t - F.drop) * 2.4) * Math.sin(t * 24);
    this.keys.rotation.set(0, 0.35, 0.12 * Math.sin(t * 9) * (come < 1 ? 1 : 0) + 0.3 * jingle * (held ? 1 : 0));
    // ---- the one key
    const inLock = t > F.key - 0.05 && t < F.snap;
    this.key.visible = t > F.key - 0.35 && t < F.fall + 0.35;
    this.stub.visible = t >= F.snap && t < F.fall + 0.6;
    if (this.key.visible) {
      this.hand(m, true, v, 0.02);
      this.key.position.copy(v);
      this.key.rotation.set(0, 0, 0);
      if (inLock) {
        this.key.position.lerp(this.v2.set(LOCK.x, LOCK.y, LOCK.z + 0.42), smooth(F.key - 0.05, F.key + 0.12, t));
        this.key.rotation.set(-Math.PI / 2, 0, 0);
        this.key.rotateY(1.2 * twist);
      } else if (t >= F.snap) {
        // (Bent, and half as long.)
        this.key.rotation.set(0.2, 0.4, 2.5);
        this.key.scale.set(1, 0.62, 1);
      } else this.key.rotation.set(-0.8, 0, 0);
      if (t < F.snap) this.key.scale.set(1, 1, 1);
    }
    const f = t - F.snap;
    this.stub.position.set(LOCK.x + 0.55 * Math.min(1, f * 1.4), Math.max(0.05, LOCK.y + 1.7 * f - 5.4 * f * f), LOCK.z + 0.2 + 0.9 * Math.min(1, f * 1.4));
    this.stub.rotation.set(0, f * 7 * (f < 0.6 ? 1 : 0), Math.min(1.57, f * 16));
    // ---- the gates: a groan, a wobble, and flat on their backs
    const fall = easeIn(F.creak + 0.15, F.fall, t);
    const wob = 0.05 * Math.sin((t - F.creak) * 20) * bump(F.creak - 0.1, 0.45, t);
    this.gates.forEach((g, i) => {
      const own = i ? clamp01(fall * 1.0) : easeIn(F.creak + 0.15, F.fall + 0.06, t);
      g.rotation.x = -(Math.PI / 2 - 0.03) * own - wob + 0.09 * bump(F.fall + 0.06 * (1 - i), 0.2, t);
      g.position.y = 0.02 + 0.05 * own;
    });
    this.lock.position.set(LOCK.x, LOCK.y, LOCK.z);
    this.lock.rotation.set(0, 0, 0.14 * twist * (t < F.snap ? 1 : 0) + 0.3 * ring(F.snap, t, 5, 4));
    if (t > F.creak + 0.12) {
      const q = t - F.creak - 0.12;
      this.lock.position.y = Math.max(0.14, LOCK.y - 4.9 * q * q);
      this.lock.position.z = LOCK.z + 0.25 * Math.min(1, q * 3);
      this.lock.rotation.x = Math.min(1.57, q * 5);
    }

    // ---- the team: waving, jumping out of their skins, not looking, then going wild
    this.team.forEach(({ m: p, x: px, z: pz, face: pf }, i) => {
      wavePose(a, t + i * 0.21, i % 2 === 0);
      let y = 0.1 * Math.abs(Math.sin(t * 6.5 + i));
      const scare = smooth(F.bang, F.bang + 0.06, t) * (1 - smooth(F.bang + 0.5, F.bang + 0.75, t));
      if (scare > 0) {
        rest(b);
        arms(b, 2.0, 0.95);
        legs(b, 0.3, -0.3, 0.3);
        head(b, -0.1);
        blend(a, a, b, scare);
        y = lerp(y, 0.42 * bump(F.bang, 0.36, t), scare);
      }
      const still = smooth(F.bang + 0.7, F.bang + 1.0, t);
      if (still > 0) {
        if (i % 3 === 1) clapPose(b, t, i, 8);
        else idle(b, t, i);
        blend(a, a, b, still);
        y *= 1 - still;
      }
      const hush = smooth(F.snap + 0.12, F.snap + 0.3, t);
      let ff = pf;
      if (hush > 0) {
        // (One finds the sky very interesting. One finds his boots.)
        idle(b, t, i);
        if (i % 3 === 0) { arms(b, 0.5, 0, 0.5); head(b, -0.42, 0.4); }
        else if (i % 3 === 1) head(b, 0.42, -0.2);
        else { arm(b, true, 2.2, 0.05, 0.42); head(b, 0.1, 0.3); }
        blend(a, a, b, hush);
      }
      const wild = smooth(F.cheer - 0.1 + i * 0.03, F.cheer + 0.12 + i * 0.03, t);
      if (wild > 0) {
        cheerPose(b, t, i);
        blend(a, a, b, wild);
        y = 0.34 * Math.abs(Math.sin((t - F.cheer) * 7.6 + i * 0.7)) * wild;
        ff = lerp(pf, pf * 0.6, wild);
      }
      p.p.set(a);
      p.put(px, pz, ff, y);
      p.face(t < F.bang ? 'happy' : t < F.bang + 0.75 ? 'shock' : t < F.snap + 0.1 ? 'happy' : t < F.fall + 0.05 ? 'worry' : i % 2 ? 'happy' : 'joy');
      p.apply();
    });

    // ---- the lens
    const wide = this.aspect > 1.9;
    if (t < F.meet - 0.45) {
      const q = smooth(0, F.meet - 0.4, t);
      this.look3(lerp(0.4, -0.5, q), lerp(1.75, 1.5, q), lerp(9.6, 7.9, q), lerp(-0.9, -1.2, q), lerp(1.75, 1.42, q), -2.4, wide ? 35 : 41);
      this.shake(t, F.bang, 0.09);
    } else if (t < F.key - 0.2) {
      const q = smooth(F.meet - 0.45, F.key - 0.2, t);
      this.look3(lerp(0.15, 0.0, q), 1.35, lerp(3.9, 3.45, q), -0.05, lerp(1.12, 1.02, q), MEET.z, wide ? 34 : 38);
      this.shake(t, F.drop, 0.05);
    } else if (t < F.creak + 0.06) {
      const q = smooth(F.key - 0.2, F.snap, t);
      this.look3(lerp(0.12, 0.05, q), 1.5, lerp(0.55, 0.1, q), 0.02, 1.26, WALL + 0.6, wide ? 34 : 39);
      this.shake(t, F.snap, 0.04);
    } else {
      // Low in front of the gates as they go; then up to him, with the whole pitch behind his head.
      const q = smooth(F.fall + 0.1, F.end - 0.4, t);
      this.look3(lerp(0.0, 0.2, q), lerp(0.8, 1.35, q), lerp(3.6, 1.35, q), lerp(0, 0.12, q), lerp(1.65, 1.56, q), WALL, wide ? 37 : 43);
      this.shake(t, F.fall, 0.12);
    }
  }

  private readonly v2 = new THREE.Vector3();
  private readonly v3 = new THREE.Vector3();
}

/** A key hanging from its bow at (x, y): the blade down, two teeth. */
function keyBoxes(b: BoxBuilder, x: number, y: number, z: number, k: number, c: number): void {
  b.box(x, y - 0.06 * k, z, 0.17 * k, 0.05 * k, 0.05, c);
  b.box(x, y + 0.06 * k, z, 0.17 * k, 0.05 * k, 0.05, c);
  for (const s of [-1, 1]) b.box(x + s * 0.07 * k, y, z, 0.05 * k, 0.15 * k, 0.05, c);
  b.box(x, y - 0.23 * k, z, 0.055 * k, 0.32 * k, 0.05, shade(c, 0.94));
  b.box(x + 0.06 * k, y - 0.32 * k, z, 0.08 * k, 0.045 * k, 0.05, c);
  b.box(x + 0.05 * k, y - 0.24 * k, z, 0.06 * k, 0.045 * k, 0.05, c);
}
