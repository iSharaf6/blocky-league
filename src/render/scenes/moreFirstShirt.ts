import * as THREE from 'three';
import { bump, clamp01, easeIn, lerp, overshoot, ramp, smooth } from '../../game/scenes/core';
import { SHIRT as S } from '../../game/scenes/more';
import type { PlayerDef } from '../../sim/types';
import { VU } from '../characters';
import {
  GOLD, Man, arm, arms, bit, blend, cheerPose, clapPose, fitText, head, hip, idle, inkOn, lean, legs, newPose, rest, stride, tip, type Bit, type StageLook,
} from '../sceneStage';
import { shade } from '../palette';
import { SHIRT_W, trimColour } from '../unveilStage';
import type { BoxBuilder } from '../voxel';
import type { SceneClub } from './ground';
import { MoreStage, hex, roomBoxes, teamOf, type Lamps } from './moreKit';
import { crestOnto, shirtBack, surname } from './paint';

/**
 * THE FIRST SHIRT: a boy from the academy in front of the whole dressing room. The captain unrolls his shirt, and it
 * keeps on unrolling: it is five sizes too big. Over his head it goes, right down to the floor, with nothing to see but
 * a lump looking for the way out. His head pops up, he takes one proud step, and treads on the hem. Nobody breathes.
 * One long empty sleeve comes up, with a thumb in it somewhere, and the room falls in love with him.
 */

const ROOM: Lamps = { sky: 0x2a2f42, fog: 0x2a2f42, near: 60, far: 200, hemiSky: 0xfff6e4, hemiGround: 0xc4b8a8, hemi: 1.95, sun: 0xfff3dc, sunI: 2.0, fill: 0.5, face: 0.35 };
const WALL = -3.1;
const KID = { x: 0.55, z: -0.55 };
const K = 0.7;

export class FirstShirtStage extends MoreStage {
  private readonly kid: Man;
  private readonly cap: Man;
  private readonly mates: { m: Man; x: number; z: number; face: number }[] = [];
  /** The shirt in the captain's hands, and the same shirt with a boy somewhere in it. */
  private readonly flag: THREE.Group = new THREE.Group();
  private readonly gown: THREE.Group = new THREE.Group();
  private readonly cuffs: THREE.Mesh[] = [];
  private readonly lump: THREE.Mesh;
  private readonly heap: THREE.Mesh;
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();

  constructor(club: SceneClub, who: PlayerDef, look: StageLook) {
    super(look, 'room');
    this.shadowAt(0, -0.8, 4.6);
    const c1 = club.kit.shirt;
    const trim = trimColour(club.kit);
    // ---- the room: lockers with everybody's shirt in, and one new peg with nothing on it yet
    this.add(this.prop((b) => {
      roomBoxes(b, { w: 15, d: 11, wall: WALL, floor: [0xb98a5c, 0xc99a6a], paint: 0xf0e7d6, band: shade(c1, 0.62), plank: true });
      for (let i = 0; i <= 6; i++) b.box(-3.6 + i * 1.2, 1.62, WALL + 0.16, 0.08, 3.24, 0.34, 0x9a6a3c, { top: 0xb98450 });
      b.box(0, 3.24, WALL + 0.18, 7.3, 0.1, 0.4, 0xb98450);
      b.box(0, 0.4, WALL + 0.6, 7.4, 0.1, 0.72, 0xb98450, { top: 0xd29b62 });
      b.box(0.02, 0.006, 0.6, 5.4, 0.014, 2.8, 0x3a4a6a);
      b.box(0.02, 0.012, 0.6, 5.1, 0.014, 2.5, 0xf4efe0);
      b.box(0.02, 0.018, 0.6, 4.7, 0.014, 2.1, 0x4d618c);
      b.box(3.6, 1.15, WALL + 0.16, 0.12, 0.12, 0.3, GOLD);
    }, false));
    const line = teamOf(club, 6).filter((p) => p.id !== who.id);
    const pic = this.picture(7.2, 1.42, 120, (g, w, h) => {
      const cell = w / 6;
      for (let i = 0; i < 6; i++) {
        const p = i === 3 ? who : line[i > 3 ? i - 1 : i];
        if (!p) continue;
        const x = cell * (i + 0.5);
        g.fillStyle = i === 3 ? '#ffd23a' : '#26262e';
        g.fillRect(x - cell * 0.42, 4, cell * 0.84, h * 0.2);
        fitText(g, surname(p.name), x, 4 + h * 0.1, cell * 0.76, h * 0.15, i === 3 ? 0x26262e : 0xffd23a);
        if (i === 3) continue;
        const s = Math.floor((cell * 0.78) / SHIRT_W);
        shirtBack(g, club.kit, p.number, Math.round(x - (SHIRT_W * s) / 2), Math.round(h * 0.27), s);
      }
    }, true);
    pic.position.set(0, 2.5, WALL + 0.19);
    this.add(pic);
    const badge = this.picture(1.2, 1.38, 80, (g, w, h) => crestOnto(g, club.crest, 0, 0, w, h), true);
    badge.position.set(4.7, 2.6, WALL + 0.06);
    this.add(badge);

    // ---- the shirt as the captain holds it up: wide as a door, his name and number on its back
    const W = 1.62, H = 1.62;
    const cloth = this.picture(W, H, 150, (g, w, h) => {
      g.fillStyle = hex(c1);
      g.fillRect(w * 0.16, 0, w * 0.68, h);
      g.fillRect(0, 0, w, h * 0.34);
      if (club.kit.pattern === 'stripes' || club.kit.pattern === 'hoops') {
        g.fillStyle = hex(trim);
        for (let i = 1; i < 7; i += 2) {
          if (club.kit.pattern === 'stripes') g.fillRect(w * (0.16 + i * 0.097), 0, w * 0.097, h);
          else g.fillRect(w * 0.16, h * (i / 7), w * 0.68, h / 7);
        }
        g.fillStyle = hex(c1);
        g.fillRect(w * 0.24, h * 0.06, w * 0.52, h * 0.78);
      }
      g.fillStyle = hex(trim);
      g.fillRect(0, h * 0.29, w * 0.15, h * 0.05);
      g.fillRect(w * 0.85, h * 0.29, w * 0.15, h * 0.05);
      g.fillRect(w * 0.16, h * 0.955, w * 0.68, h * 0.045);
      g.fillStyle = '#26262e';
      g.fillRect(w * 0.4, 0, w * 0.2, h * 0.045);
      fitText(g, surname(who.name), w / 2, h * 0.17, w * 0.56, h * 0.13, inkOn(c1));
      fitText(g, String(who.number), w / 2, h * 0.53, w * 0.5, h * 0.52, inkOn(c1));
    }, true);
    cloth.position.y = -H / 2;
    this.flag.add(cloth);
    this.add(this.flag);

    // ---- the boy, and the shirt round him: a gown to the floor with sleeves twice as long as his arms
    // (In his old training top, until he has it on.)
    const plain = { ...club.kit, shirt: 0xd9dde3, shirt2: 0xb9c0cc, pattern: 'plain' as const, shorts: 0x6b7688, socks: 0xffffff, gk: 0xd9dde3 };
    this.kid = this.cast({ ...who, id: `${who.id}-first`, number: -1 }, plain, false, K).ready('happy', 'shock', 'worry', 'shout');
    const sleeveL = this.prop((b) => sleeve(b, c1, trim));
    const sleeveR = this.prop((b) => sleeve(b, c1, trim));
    this.kid.rig.armL.add(sleeveL);
    this.kid.rig.armR.add(sleeveR);
    this.cuffs.push(sleeveL, sleeveR);
    this.gown.add(this.prop((b) => {
      const R = 12;
      for (let i = 0; i < R; i++) {
        // (Wider towards the hem, in folds.)
        const y = 6.5 - i;
        const w = lerp(8.8, 12.4, i / (R - 1)), d = lerp(4.8, 8.2, i / (R - 1));
        b.box(0, y * VU, 0, d * VU, 1.02 * VU, w * VU, i === R - 1 ? trim : i % 4 === 3 ? shade(c1, 0.93) : c1);
      }
      b.box(0, 7.1 * VU, 0, 3.6 * VU, 0.5 * VU, 5.4 * VU, trim);
      b.box(2.56 * VU, 4.6 * VU, -2.2 * VU, 0.3 * VU, 1.5 * VU, 1.5 * VU, GOLD);
    }));
    const back = this.picture(0.62, 0.8, 170, (g, w, h) => {
      fitText(g, surname(who.name), w / 2, h * 0.13, w * 0.98, h * 0.2, inkOn(c1));
      fitText(g, String(who.number), w / 2, h * 0.62, w, h * 0.76, inkOn(c1));
    }, true);
    back.position.set(-4.35 * VU, 1.1 * VU, 0);
    back.rotation.y = -Math.PI / 2;
    this.gown.add(back);
    this.kid.rig.torso.add(this.gown);
    // (His head, while it is still looking for the neck.)
    this.lump = this.prop((b) => {
      b.box(0, 4.6 * VU, 0, 10.2 * VU, 9.4 * VU, 10.2 * VU, c1, { top: shade(c1, 1.05) });
      b.box(0, 9.6 * VU, 0, 6.6 * VU, 1.0 * VU, 7.4 * VU, trim);
    });
    this.kid.rig.head.add(this.lump);
    // (What is left of him flat on the floor: a puddle of shirt.)
    this.heap = this.add(this.prop((b) => {
      b.box(0, 0.09, 0, 1.3, 0.18, 0.86, c1, { top: shade(c1, 1.05) });
      b.box(-0.55, 0.05, 0.1, 0.5, 0.1, 1.05, c1, { top: shade(c1, 1.05) });
      b.box(-0.82, 0.05, 0.1, 0.08, 0.1, 1.05, trim);
    }));

    this.cap = this.cast(club.captain, club.strip, club.captain.role === 'GK').ready('happy', 'shock', 'shout');
    const spots: readonly [number, number, number][] = [[-2.75, -1.35, 0.72], [2.45, -1.5, -0.7], [3.35, -0.95, -0.95], [-1.95, -2.1, 0.45], [1.45, -2.2, -0.35]];
    teamOf(club, 7).filter((p) => p.id !== who.id && p.id !== club.captain.id).slice(0, this.low ? 4 : 5).forEach((p, i) => {
      this.mates.push({ m: this.cast(p, club.strip, p.role === 'GK').ready('happy', 'shock', 'shout'), x: spots[i][0], z: spots[i][1], face: spots[i][2] });
    });
    this.fuse();
    const bits: Bit[] = [];
    for (let i = 0; i < 14; i++) bits.push(bit({ t0: S.flat, life: 0.7, x: KID.x - 0.4 + (this.rnd() - 0.5), y: 0.06, z: KID.z + 0.8, vx: (this.rnd() - 0.5) * 3.4, vy: 0.5 + this.rnd(), vz: 0.6 + this.rnd() * 1.4, g: 1, drag: 3, size: 0.15, color: 0xf2f4f6 }));
    bits.push(...this.confetti(80, S.up + 0.1, -0.8, 1.7, -0.6, 6, [c1, trim, GOLD, 0xffffff], 5.6));
    this.bits(bits);
  }

  protected pose(t: number): void {
    const { a, b, v } = this;
    this.lamps(ROOM);
    // ---- the captain: hands on hips, the big unrolling, over he goes, and a step back to look
    const c = this.cap;
    const show = smooth(S.unroll - 0.3, S.unroll, t) * (1 - smooth(S.down - 0.02, S.down + 0.2, t));
    const reach = smooth(S.open + 0.15, S.over, t);
    const step = smooth(S.down, S.down + 0.4, t);
    idle(a, t, 1);
    rest(b);
    arms(b, lerp(1.5, 2.35, reach), lerp(0.5, 0.35, reach), 0);
    lean(b, lerp(-0.12, 0.2, smooth(S.over - 0.1, S.down, t)));
    head(b, -0.05, lerp(0.35, 0.1, reach), 0);
    hip(b, 0.05 * bump(S.over - 0.2, 0.3, t));
    blend(a, a, b, show);
    const gasp = smooth(S.trip, S.flat, t) * (1 - smooth(S.thumb, S.thumb + 0.25, t));
    if (gasp > 0) {
      rest(b);
      arms(b, 2.3, 0.15, 0.36);
      lean(b, 0.2);
      head(b, 0.16, 0);
      blend(a, a, b, gasp);
    }
    const joy = smooth(S.up, S.up + 0.2, t);
    if (joy > 0) {
      clapPose(b, t, 0, 15);
      blend(a, a, b, joy);
    }
    c.p.set(a);
    c.put(lerp(-0.62, -1.42, step), lerp(-0.95, -1.05, step), lerp(lerp(0.35, 0.95, reach), 0.72, step), 0.14 * Math.abs(Math.sin(t * 7.5)) * joy);
    c.face(gasp > 0.4 ? 'shock' : t > S.unroll - 0.1 ? 'happy' : null);
    c.apply();

    // ---- the shirt in his hands: rolled up, then down it comes, and down, and down
    const roll = overshoot(S.unroll, S.open, t, 1.1);
    this.flag.visible = t > S.unroll - 0.28 && t < S.down;
    if (this.flag.visible) {
      this.hands(c, v);
      const over = easeIn(S.over - 0.12, S.down, t);
      this.flag.position.set(lerp(v.x, KID.x, smooth(S.open + 0.15, S.over, t)), v.y + 0.06 + 0.35 * reach - 0.95 * over, lerp(v.z + 0.3, KID.z + 0.5 - 0.48 * over, reach));
      this.flag.scale.set(1, Math.max(0.09, roll), 1);
      this.flag.rotation.set(-0.25 * over, 0.12 * (1 - reach), 0.03 * Math.sin(t * 7) + 0.05 * bump(S.open - 0.1, 0.4, t));
    }

    // ---- the boy
    const k = this.kid;
    const inIt = t >= S.down - 0.06;
    const popped = t >= S.pop;
    const walk = ramp(S.walk, S.trip, t);
    const fall = easeIn(S.trip, S.flat, t);
    const rise = smooth(S.up - 0.12, S.up + 0.18, t);
    idle(a, t, 6);
    let face = -0.12;
    let y = 0;
    if (t < S.down) {
      // The bigger it gets, the bigger his eyes.
      arms(a, 0.25 + 0.4 * smooth(S.open - 0.2, S.open + 0.1, t), 0.2);
      head(a, lerp(-0.12, -0.42, smooth(S.unroll, S.open + 0.1, t)), 0.55 * (1 - reach));
      a[1] += 0.1 * bump(S.open - 0.1, 0.28, t);
      face = lerp(-0.5, 0, reach);
    } else {
      const hunt = 1 - smooth(S.pop - 0.1, S.pop, t);
      rest(b);
      arms(b, 0.5 + 0.55 * Math.sin(t * 13) * hunt, 0.5 + 0.35 * Math.sin(t * 9) * hunt);
      head(b, 0.3 * Math.sin(t * 15) * hunt - 0.1 * bump(S.pop, 0.3, t), 0.6 * Math.sin(t * 11) * hunt, 0.3 * Math.sin(t * 8) * hunt);
      hip(b, -0.05 * smooth(S.pop - 0.16, S.pop - 0.03, t) * (1 - smooth(S.pop, S.pop + 0.05, t)) + 0.1 * bump(S.pop, 0.26, t));
      a.set(b);
      if (popped) {
        // Both arms out: look at me.
        rest(b);
        arms(b, 0.9 + 0.08 * Math.sin(t * 9), 1.1);
        head(b, -0.12, 0.1 * Math.sin(t * 5), 0.08);
        blend(a, a, b, smooth(S.pop + 0.12, S.pop + 0.3, t));
      }
    }
    if (walk > 0) {
      stride(b, walk * 1.3, 0.5);
      arms(b, 0.75, 0.75);
      a.set(b);
      face = lerp(-0.12, 0.05, walk);
    }
    if (fall > 0) {
      rest(b);
      tip(b, -1.5 * fall);
      arms(b, lerp(1.7, 2.9, fall), 0.25);
      hip(b, -0.3 * fall);
      head(b, -0.2 + 0.3 * fall);
      legs(b, 0.1, -0.2);
      blend(a, a, b, smooth(S.trip, S.trip + 0.1, t));
      // One arm up out of it, and a thumb in the end of the sleeve, probably.
      const th = overshoot(S.thumb, S.thumb + 0.26, t, 2);
      if (t > S.thumb) {
        arm(a, true, lerp(2.9, 4.62, clamp01(th)), 0.1);
        // (Out to the side, clear of his own head, and waving.)
        a[16] = 0.75 * clamp01(th) + 0.28 * Math.sin((t - S.thumb) * 15) * (1 - rise);
        head(a, 0.1 - 0.75 * clamp01(th));
        legs(a, 0.25 * Math.sin(t * 14) * (1 - rise), -0.25 * Math.sin(t * 14) * (1 - rise));
      }
    }
    if (rise > 0) {
      cheerPose(b, t, 4);
      const spin = smooth(S.turn, S.turn + 0.35, t) * (1 - smooth(S.end - 0.75, S.end - 0.4, t));
      if (spin > 0) { arm(b, false, 1.0, 1.15); arm(b, true, 1.0, 1.15); }
      blend(a, a, b, rise);
      y = 0.4 * Math.abs(Math.sin((t - S.up) * 7.2)) * rise * (1 - spin);
      // (Round he goes, so everyone can read it.)
      face = lerp(0.05, Math.PI + 0.15, spin);
    }
    const x = KID.x - 0.55 * walk - 0.1 * fall;
    const z = KID.z + 0.62 * walk + 0.1 * fall;
    k.p.set(a);
    k.put(x, z, face, y);
    k.face(t < S.open - 0.3 ? 'worry' : t < S.down ? 'shock' : t < S.trip ? 'happy' : rise > 0 ? 'shout' : 'worry');
    k.apply();
    this.gown.visible = inIt;
    for (const s of this.cuffs) s.visible = inIt;
    this.lump.visible = inIt && !popped;
    // The neck stretches as he shoves, and lets go with a pop.
    const shove = smooth(S.pop - 0.18, S.pop - 0.02, t);
    this.lump.scale.set(1 - 0.08 * shove, 1 + 0.18 * shove + 0.05 * Math.sin(t * 21), 1 - 0.08 * shove);
    const settle = bump(S.down - 0.06, 0.3, t);
    this.gown.scale.set(1 + 0.16 * settle, 1, 1 + 0.16 * settle);
    // (The sleeves swing on after his arms have stopped, and drag behind him when he runs.)
    this.cuffs.forEach((o, i) => { o.rotation.z = 0.22 * Math.sin(t * 8.5 + i * 2) * (fall > 0 && rise === 0 ? 0 : 1) + 0.3 * bump(S.pop, 0.4, t); });
    this.heap.visible = fall > 0.8 && rise < 0.5;
    this.heap.position.set(x - 0.05, 0, z + 0.05);
    this.heap.scale.set(1, lerp(1, 0.2, rise), 1);

    // ---- the room: grins, then not a sound, then all of it at once
    this.mates.forEach(({ m, x: mx, z: mz, face: mf }, i) => {
      idle(a, t, i + 3);
      if (i % 2) clapPose(a, t, i, 9);
      const nudge = smooth(S.open, S.open + 0.25, t) * (1 - smooth(S.over, S.down, t));
      if (nudge > 0) { rest(b); arm(b, mf > 0, 1.5, 0.15, 0.1); arm(b, mf <= 0, 1.9, 0, 0.55); lean(b, -0.1); head(b, -0.12, 0, 0.1 * Math.sin(t * 13 + i)); blend(a, a, b, nudge); }
      if (gasp > 0) {
        rest(b);
        if (i % 2) arms(b, 2.35, 0.1, 0.34); else { arms(b, 1.0, 0.5); }
        lean(b, 0.22);
        head(b, 0.14, 0);
        blend(a, a, b, gasp);
      }
      const go = smooth(S.up + i * 0.03, S.up + 0.2 + i * 0.03, t);
      let yy = 0;
      if (go > 0) {
        if (i % 2) clapPose(b, t, i, 15); else cheerPose(b, t, i);
        blend(a, a, b, go);
        yy = 0.24 * Math.abs(Math.sin(t * 8 + i)) * go;
      }
      m.p.set(a);
      m.put(mx, mz, mf, yy);
      m.face(gasp > 0.4 ? 'shock' : go > 0.4 && i % 2 === 0 ? 'shout' : 'happy');
      m.apply();
    });

    // ---- the lens: the two of them; down to his height as he sets off; on the floor with him; back up
    const wide = this.aspect > 1.9;
    if (t < S.down + 0.12) {
      const q = smooth(0, S.down, t);
      this.look3(lerp(0.3, 0.12, q), 1.45, lerp(4.9, 3.9, q), 0.02, lerp(1.2, 1.12, q), -0.8, wide ? 34 : 39);
      this.shake(t, S.open - 0.02, 0.02);
    } else if (t < S.up - 0.02) {
      const q = smooth(S.down + 0.1, S.trip, t);
      const r = smooth(S.trip, S.flat + 0.5, t);
      this.look3(lerp(0.35, 0.1, q), lerp(lerp(1.05, 1.0, q), 1.05, r), lerp(3.3, 4.0, q) + 0.1 * r, lerp(lerp(0.3, 0.1, q), 0.02, r), lerp(lerp(0.92, 0.9, q), 0.66, r), -0.4, wide ? 34 : 39);
      this.shake(t, S.flat, 0.08);
    } else {
      const q = smooth(S.up, S.end, t);
      this.look3(lerp(0.4, 0.15, q), 1.35, lerp(5.0, 4.3, q), lerp(0.05, -0.12, q), 1.12, -0.6, wide ? 34 : 39);
    }
  }
}

/** One sleeve of it, down his arm and as far again past his hand. */
function sleeve(b: BoxBuilder, c: number, trim: number): void {
  b.box(0, -3.6 * VU, 0, 4.1 * VU, 8.4 * VU, 4.1 * VU, c, { top: shade(c, 1.05) });
  b.box(0, -8.1 * VU, 0, 4.4 * VU, 0.9 * VU, 4.4 * VU, trim);
}
