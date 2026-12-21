import * as THREE from 'three';
import { bounce, bump, easeIn, easeOut, lerp, ramp, smooth } from '../../game/scenes/core';
import { SOLD as S, type Farewell } from '../../game/scenes/scripts';
import type { PlayerDef } from '../../sim/types';
import {
  CREAM, GOLD, GOLD_L, INK, Man, SceneStage, arm, arms, bit, blend, cheerPose, clapPose, despairPose, fanKit, fanLook, fitText, head, hip, idle, inkOn, lean, legs, newPose, person,
  rest, sackBoxes, stride, wavePose, type Bit, type StageLook,
} from '../sceneStage';
import { VU } from '../characters';
import { shade } from '../palette';
import { trimColour } from '../unveilStage';
import type { BoxBuilder } from '../voxel';
import { crestOnto, surname } from './paint';
import type { SceneClub } from './ground';
import { treeBoxes } from './moreKit';
import { houses } from './town';

/**
 * SOLD: he comes out of the ground's gates with his suitcase, turns for a last look and a wave, and a sack of coins
 * lands beside him hard enough to spring the case open. Who is there depends on what he did for you (game/scenes/scripts.ts
 * farewell). A reserve: the kit man, half way through a sandwich, and a pigeon with plans for it. A regular: four of the
 * people who watched him every week, and a clap. A star, or the captain: the street full, a banner with his name, fountains
 * of tears, and a small boy who will not let go of his leg. The gates are your own: an old brick wall and green planks until
 * the first stand goes up.
 */

const GATE_Z = -4.4;
const STOP = { x: -0.25, z: -0.35 };
const SACK = { x: 1.72, z: 0.05 };

export class SoldStage extends SceneStage {
  private readonly him: Man;
  private readonly bag: THREE.Mesh;
  private readonly lid: THREE.Mesh;
  private readonly loot: THREE.Mesh[] = [];
  private readonly sack: THREE.Mesh;
  private readonly doors: THREE.Mesh[] = [];
  private readonly crowd: { m: Man; act: 'clap' | 'cry' | 'wave' | 'banner' | 'lunch'; x: number; z: number; face: number }[] = [];
  private readonly banner: THREE.Mesh | null = null;
  private readonly boy: Man | null = null;
  private readonly pigeon: THREE.Mesh | null = null;
  private readonly sandwich: THREE.Mesh | null = null;
  private readonly star: boolean;
  private readonly v = new THREE.Vector3();
  private readonly a = newPose();
  private readonly b = newPose();

  constructor(club: SceneClub, who: PlayerDef, size: Farewell, look: StageLook) {
    super(look, 'dusk');
    const star = (this.star = size === 'star');
    const park = club.parts ? !club.parts.main : club.level < 1;
    this.shadowAt(0, -1.5, 7);
    const kit = club.kit;
    const c1 = kit.shirt;
    const trim = trimColour(kit);
    const brick = 0xe9dfcc;
    // ---- the street outside the ground: its wall, its gate, its name over it
    this.add(this.prop((b) => {
      b.box(0, -0.06, -1.2, 40, 0.12, 8.4, 0xcfc8ba);
      for (let x = -14; x <= 14; x += 1.6) b.box(x, 0.003, -1.2, 0.04, 0.012, 8.4, 0xb7b0a2);
      for (let z = -5; z <= 3; z += 1.6) b.box(0, 0.003, z, 40, 0.012, 0.04, 0xb7b0a2);
      b.box(0, -0.12, 7, 40, 0.12, 8, 0x5b5e66);
      for (let x = -15; x <= 15; x += 3) b.box(x, -0.05, 7, 1.5, 0.02, 0.18, 0xf2efe2);
      b.box(0, -0.06, 12.4, 40, 0.12, 2.8, 0xcfc8ba);
      b.box(0, -0.03, 3.05, 40, 0.14, 0.26, 0x9b958a);
      if (park) oldGate(b, c1, () => this.rnd()); else front(b, c1, trim, brick);
    }));
    const sign = this.picture(6.4, 0.95, 90, (g, w, h) => {
      g.fillStyle = hex(c1);
      g.fillRect(0, 0, w, h);
      g.fillStyle = hex(trim);
      g.fillRect(0, 0, w, 7);
      g.fillRect(0, h - 7, w, 7);
      crestOnto(g, club.crest, 8, 6, 74, h - 12);
      fitText(g, club.name.toUpperCase(), w / 2 + 38, h / 2, w - 110, h * 0.6, inkOn(c1));
    });
    if (park) sign.scale.setScalar(0.72);
    sign.position.set(0, park ? 3.98 : 4.0, GATE_Z + (park ? 0.36 : 0.46));
    sign.rotation.z = park ? -0.02 : 0;
    this.add(sign);
    for (const s of [-1, 1]) {
      const d = this.prop((b) => {
        if (park) {
          for (let i = 0; i < 5; i++) b.box(s * -(0.14 + i * 0.28), 1.25 - 0.05 * (i % 2), 0, 0.27, 2.5 - 0.1 * (i % 2), 0.09, i % 2 ? 0x4f8560 : 0x589269, { top: 0x86b893 });
          for (const y of [0.5, 2.0]) b.box(s * -0.7, y, 0.07, 1.3, 0.18, 0.06, 0x3f6e4e);
          return;
        }
        b.box(s * -0.7, 1.25, 0, 1.4, 2.5, 0.1, 0x3b4356);
        for (const y of [0.5, 1.25, 2.0]) b.box(s * -0.7, y, 0.06, 1.16, 0.56, 0.05, 0x55607a);
      });
      d.position.set(s * 1.44, 0, GATE_Z + 0.16);
      this.doors.push(this.add(d));
    }
    // The other side of the road, for the look back at him from the gate.
    const town = this.prop((b) => houses(b, -16, 8, 1, [c1, trim]), false);
    town.position.set(0, 0, 13.5);
    town.rotation.y = Math.PI;
    this.add(town);
    // Two lamps and a pair of flags on the wall.
    this.add(this.prop((b) => {
      for (const s of [-1, 1]) {
        b.box(s * 4.6, 1.8, 2.2, 0.12, 3.6, 0.12, 0x2f3442);
        b.box(s * 4.6, 3.7, 2.2, 0.42, 0.34, 0.42, 0xfff1b8, { top: 0x2f3442 });
        const up = park ? 4.2 : 5.4;
        b.box(s * 3.95, up, GATE_Z - 0.2, 0.07, 1.5, 0.07, 0xe6e6e6);
        b.box(s * 3.95 + 0.62, up + 0.4, GATE_Z - 0.2, 1.2, 0.66, 0.04, c1);
        b.box(s * 3.95 + 0.62, up + 0.4, GATE_Z - 0.17, 1.2, 0.18, 0.05, trim);
      }
    }));

    // ---- him: his own shirt and number, and his suitcase
    this.him = this.cast(who, club.strip, who.role === 'GK').ready('sad', 'shock', 'happy', 'cry');
    const leather = 0xa8642c;
    this.bag = this.add(this.prop((b) => {
      b.box(0, 0.23, 0, 0.78, 0.46, 0.3, leather, { top: 0x6e3f1a });
      for (const x of [-0.24, 0.24]) b.box(x, 0.23, 0, 0.07, 0.475, 0.32, 0xe8c25a);
      b.box(0.02, 0.28, 0.16, 0.2, 0.2, 0.02, c1);
    }));
    this.lid = this.prop((b) => {
      b.box(0, 0.06, 0.15, 0.8, 0.12, 0.32, 0xb97236, { top: 0xc98246 });
      b.box(0, 0.16, 0.15, 0.26, 0.07, 0.06, INK);
      for (const x of [-0.24, 0.24]) b.box(x, 0.065, 0.15, 0.07, 0.135, 0.34, 0xe8c25a);
    });
    this.lid.position.set(0, 0.46, -0.15);
    this.bag.add(this.lid);
    // (What was in it: a boot, the other one, a ball, a rubber duck.)
    this.loot.push(
      this.add(this.prop((b) => { b.box(0, 0.08, 0, 0.34, 0.12, 0.16, 0xe8443a); b.box(-0.09, 0.2, 0, 0.16, 0.14, 0.16, 0xe8443a); b.box(0, 0.01, 0, 0.36, 0.04, 0.17, 0xffffff); })),
      this.add(this.prop((b) => { b.box(0, 0.08, 0, 0.34, 0.12, 0.16, 0xe8443a); b.box(-0.09, 0.2, 0, 0.16, 0.14, 0.16, 0xe8443a); b.box(0, 0.01, 0, 0.36, 0.04, 0.17, 0xffffff); })),
      this.add(this.prop((b) => { b.box(0, 0.17, 0, 0.34, 0.24, 0.24, 0xffffff); b.box(0, 0.17, 0, 0.24, 0.34, 0.24, 0xffffff); b.box(0, 0.17, 0, 0.24, 0.24, 0.34, 0xffffff); b.box(0, 0.17, 0.165, 0.1, 0.1, 0.02, INK); b.box(0.165, 0.17, 0, 0.02, 0.1, 0.1, INK); b.box(0, 0.335, 0, 0.1, 0.02, 0.1, INK); })),
      this.add(this.prop((b) => { b.box(0, 0.1, 0, 0.34, 0.18, 0.24, 0xffd23a, { top: 0xffe27a }); b.box(0.1, 0.28, 0, 0.2, 0.2, 0.2, 0xffd23a, { top: 0xffe27a }); b.box(0.24, 0.26, 0, 0.1, 0.06, 0.14, 0xff8a2b); b.box(0.15, 0.31, 0.105, 0.05, 0.05, 0.02, INK); b.box(-0.2, 0.2, 0, 0.1, 0.1, 0.12, 0xffd23a); })),
    );
    this.sack = this.add(this.prop((b) => sackBoxes(b, star ? 0.94 : size === 'regular' ? 0.74 : 0.6)));

    // ---- who came to see him off
    const put = (i: number, act: 'clap' | 'cry' | 'wave' | 'banner', x: number, z: number, face: number, kitI = i): Man => {
      const m = this.cast(person(`goodbye-${i}`, fanLook(i + 2)), fanKit(kit, kitI)).ready('cry', 'sad', 'happy');
      this.crowd.push({ m, act, x, z, face });
      return m;
    };
    if (star) {
      put(0, 'cry', -2.75, -1.1, 0.95);
      put(1, 'wave', -3.7, -2.0, 0.85);
      put(2, 'cry', 3.15, -1.35, -0.9);
      put(3, 'clap', 4.2, -2.1, -0.85);
      put(4, 'banner', -2.2, -2.75, 0.1);
      put(5, 'banner', 2.2, -2.75, -0.1);
      if (!this.low) { put(6, 'wave', -4.7, -3.1, 0.7); put(7, 'cry', 5.2, -3.2, -0.7); }
      const name = surname(who.name);
      this.banner = this.add(this.picture(4.5, 0.92, 120, (g, w, h) => {
        g.fillStyle = '#fbfbf4';
        g.fillRect(0, 0, w, h);
        g.fillStyle = hex(c1);
        g.fillRect(0, 0, w, 9);
        g.fillRect(0, h - 9, w, 9);
        fitText(g, `THANK YOU ${name}`, w / 2, h / 2, w - 40, h * 0.6, INK);
      }));
      // (On two poles, a fan to each.)
      this.banner.add(this.prop((b) => { for (const s of [-1, 1]) b.box(s * 2.2, -0.62, -0.05, 0.07, 2.2, 0.07, 0x8a5a36); }));
      this.boy = this.cast(person('leg-boy', { skin: 3, hair: 0, hairColor: 0, boots: 0xf6f4ec }), fanKit(kit, 0), false, 0.62).ready('cry');
    } else if (size === 'regular') {
      // (The four who are always there. A clap, a wave, and home for tea.)
      put(0, 'clap', 2.75, -1.55, -0.8);
      put(1, 'wave', 3.85, -2.3, -0.75);
      put(2, 'clap', -2.7, -1.95, 0.75);
      if (!this.low) put(3, 'clap', -3.75, -2.6, 0.7);
    } else {
      // (The kit man came out for some air. He has a sandwich.)
      const coat = { shirt: 0x9a7b52, shirt2: 0x9a7b52, pattern: 'plain' as const, shorts: 0x9a7b52, socks: 0x4a4d58, gk: 0x9a7b52 };
      const m = this.cast(person('kit-man', { skin: 1, hair: 5, hairColor: 5, beard: 1, boots: 0x3a2c20 }), coat, false, 0.88).ready('happy', 'shock', 'worry');
      m.rig.head.add(this.prop((b) => {
        b.box(0.2 * VU, 9.4 * VU, 0, 10 * VU, 1.6 * VU, 10 * VU, 0x6b6f58, { top: 0x7d8268 });
        b.box(5.2 * VU, 8.9 * VU, 0, 2.6 * VU, 0.8 * VU, 7.6 * VU, 0x5b5f4a);
        b.box(4.9 * VU, 2.9 * VU, 0, 0.7 * VU, 1 * VU, 4.4 * VU, 0xf2efe6);
      }));
      this.crowd.push({ m, act: 'lunch', x: 2.75, z: -1.2, face: -0.62 });
      this.sandwich = this.add(this.prop((b) => {
        b.box(0, 0.05, 0, 0.42, 0.07, 0.3, 0xf3dfb2, { top: 0xfff0cc }); b.box(0, 0.105, 0, 0.45, 0.04, 0.33, 0x6fbf4a); b.box(0, 0.145, 0, 0.43, 0.04, 0.31, 0xf08a7a); b.box(0, 0.18, 0, 0.44, 0.03, 0.32, 0xffd23a); b.box(0, 0.23, 0, 0.42, 0.07, 0.3, 0xe8c98c, { top: 0xf3dfb2 });
      }));
      this.pigeon = this.add(this.prop((b) => {
        b.box(0, 0.16, 0, 0.3, 0.17, 0.17, 0x9aa3b5, { top: 0xb4bccb });
        b.box(0.15, 0.29, 0, 0.12, 0.14, 0.12, 0x6b7689);
        b.box(0.24, 0.28, 0, 0.07, 0.04, 0.05, 0xffb43a);
        b.box(0.18, 0.31, 0.065, 0.03, 0.04, 0.01, INK);
        b.box(-0.2, 0.18, 0, 0.14, 0.06, 0.13, 0x6b7689);
        for (const z of [-0.05, 0.05]) b.box(0.02, 0.04, z, 0.03, 0.09, 0.03, 0xff8a2b);
      }));
    }
    this.fuse();

    // ---- the tears, the coins out of the sack's mouth, dust off the pavement
    const bits: Bit[] = [];
    if (star) for (const { x, z, act, face } of this.crowd) {
      if (act !== 'cry') continue;
      for (let i = 0; i < (this.low ? 14 : 34); i++) {
        const side = i % 2 ? 1 : -1;
        const out = 1.0 + this.rnd() * 0.5;
        // (Out of each eye, up and over, the way he is facing turned out to the side.)
        const dx = Math.sin(face + side * 0.95), dz = Math.cos(face + side * 0.95);
        bits.push(bit({ t0: 0.25 + i * 0.14, life: 0.95, x: x + Math.sin(face) * 0.4 + dx * 0.12, y: 1.42, z: z + Math.cos(face) * 0.4 + dz * 0.12, vx: dx * out, vy: 2.1, vz: dz * out, g: 6.5, size: 0.085, color: i % 3 ? 0xa8ecff : 0xffffff, spin: 2 }));
      }
    }
    const n = star ? (this.low ? 22 : 46) : size === 'regular' ? 24 : 14;
    for (let i = 0; i < n; i++) bits.push(bit({
      t0: S.land + this.rnd() * 0.05, life: 1.9, x: SACK.x, y: star ? 1.25 : 0.7, z: SACK.z, vx: (this.rnd() - 0.5) * 4.6, vy: 2.6 + this.rnd() * 3.4, vz: (this.rnd() - 0.35) * 3.6,
      size: 0.17, sz: 0.3, spin: 9, color: i % 3 ? GOLD : GOLD_L, floor: 0.03, stay: true,
    }));
    for (let i = 0; i < 14; i++) bits.push(bit({
      t0: S.land, life: 0.6, x: SACK.x + (this.rnd() - 0.5), y: 0.08, z: SACK.z + 0.3, vx: (this.rnd() - 0.5) * 4, vy: 0.6 + this.rnd(), vz: (this.rnd() - 0.2) * 3, g: 1, drag: 3, size: 0.2, color: 0xe9e1d2,
    }));
    this.bits(bits);
  }

  protected pose(t: number): void {
    const open = smooth(S.out, S.out + 0.4, t);
    this.doors.forEach((d, i) => { d.rotation.y = (i ? 1 : -1) * 1.75 * open; });
    // ---- him
    const h = this.him;
    const walk = ramp(S.out + 0.15, S.turn, t);
    const back = smooth(S.turn, S.turn + 0.28, t) * (1 - smooth(S.sack - 0.25, S.sack, t));
    const x = STOP.x;
    const z = lerp(GATE_Z - 0.6, STOP.z, walk);
    stride(this.a, walk * 3.1, this.star ? 0.2 : 0.35);
    // (With a boy on it, that leg drags.)
    if (this.boy) { this.a[18 + 2] *= 0.35; lean(this.a, 0.16); }
    head(this.a, this.star ? 0.2 : 0.05, 0.25 * Math.sin(t * 2.2));
    arm(this.a, true, 0.05, 0.14);
    idle(this.b, t, 1);
    blend(h.p, this.a, this.b, smooth(S.turn - 0.05, S.turn + 0.12, t));
    // The wave, with the hand the case is not in.
    wavePose(this.b, t, false);
    arm(this.b, true, 0.05, 0.14);
    blend(h.p, h.p, this.b, smooth(S.wave - 0.12, S.wave + 0.12, t) * (1 - smooth(S.sack - 0.05, S.sack + 0.12, t)));
    // The sack lands: off his feet, arms up; then he looks at it, and shrugs.
    const jump = bump(S.land, 0.42, t);
    if (t > S.land - 0.08) {
      rest(this.b);
      arms(this.b, 2.2, 0.75);
      legs(this.b, 0.35, -0.35, 0.25);
      head(this.b, -0.1, 0.5);
      blend(h.p, h.p, this.b, smooth(S.land - 0.06, S.land + 0.05, t));
      rest(this.b);
      arms(this.b, 0.75, 0.75);
      p24(this.b, t);
      head(this.b, 0.1, 0.55, 0.12);
      blend(h.p, h.p, this.b, smooth(S.land + 0.42, S.land + 0.62, t));
    }
    h.put(x, z, Math.PI * back, 0.42 * jump);
    h.face(t < S.land - 0.05 ? (this.star ? 'sad' : null) : t < S.land + 0.5 ? 'shock' : this.star ? 'cry' : 'happy');
    h.apply();
    // ---- the case: in his hand, then down beside him, then sprung open
    const down = smooth(S.turn - 0.1, S.turn + 0.12, t);
    const popped = t >= S.pop;
    const f = Math.PI * back;
    const hx = x - Math.cos(f) * 0.62, hz = z + Math.sin(f) * 0.62;
    this.bag.position.set(lerp(hx, STOP.x - 0.95, down), lerp(0.16 + 0.03 * Math.sin(t * 14), 0, down) + 0.35 * bump(S.land, 0.3, t), lerp(hz, STOP.z + 0.35, down));
    this.bag.rotation.y = lerp(Math.PI / 2 - f, 0.25, down);
    this.lid.rotation.x = popped ? -2.0 * easeOut(S.pop, S.pop + 0.16, t) - 0.12 * Math.sin((t - S.pop) * 20) * Math.exp(-(t - S.pop) * 5) : 0;
    this.loot.forEach((o, i) => {
      const s = t - S.pop;
      o.visible = s > 0;
      if (s <= 0) return;
      const u = Math.min(1, s / (0.55 + i * 0.06));
      const to = [[-1.9, 0.75], [-0.35, 1.05], [-1.35, 1.35], [-2.45, 0.35]][i];
      o.position.set(lerp(STOP.x - 0.95, to[0], u), 0.35 * (1 - u) + 4.4 * u * (1 - u) * (1.05 - i * 0.12) + 0.22 * bump(S.pop + 0.55 + i * 0.06, 0.24, t), lerp(STOP.z + 0.35, to[1], u));
      o.rotation.set((1 - u) * (6 + i), [0.6, -0.4, 0.3, 0.45][i], (1 - u) * 7);
    });
    // ---- the money
    const fall = easeIn(S.sack - 0.05, S.land, t);
    const sq = bump(S.land, 0.2, t);
    this.sack.visible = t > S.sack - 0.05;
    this.sack.position.set(SACK.x, 7 * (1 - fall) + (this.star ? 0.12 : 0.2) * bump(S.land + 0.16, 0.26, t), SACK.z);
    this.sack.scale.set(1 + 0.32 * sq, 1 - 0.34 * sq, 1 + 0.32 * sq);
    this.sack.rotation.y = -0.25;
    // ---- the ones who came
    for (const { m, act, x: fx, z: fz, face } of this.crowd) {
      const hop = 0.3 * bump(S.land + 0.03, 0.34, t);
      if (act === 'clap') {
        // (A clap you can count. In a crowd it is quicker.)
        clapPose(m.p, t, fx, this.star ? 11 : 7.5);
        m.face(this.star ? 'sad' : 'happy');
      } else if (act === 'cry') {
        despairPose(this.a, t, fx);
        cheerPose(this.b, t, fx);
        arms(this.b, 0.5, 0.35);
        head(this.b, -0.42, 0, 0.12 * Math.sin(t * 5 + fx));
        lean(this.b, -0.14);
        blend(m.p, this.b, this.a, smooth(S.land + 0.5, S.land + 0.9, t));
        m.face('cry');
      } else if (act === 'wave') {
        wavePose(m.p, t + fx, fx < 0);
        m.face(this.star ? 'sad' : 'happy');
      } else if (act === 'lunch') {
        this.lunch(m, t);
      } else {
        rest(m.p);
        arms(m.p, 1.75, 0.05, 0.3);
        hip(m.p, 0.03 * Math.sin(t * 5 + fx));
        m.face('sad');
      }
      m.put(fx, fz, face, hop + (act === 'wave' ? 0.12 * Math.abs(Math.sin(t * 8 + fx)) : 0));
      m.apply();
    }
    if (this.banner) {
      const up = easeOut(0.1, 0.6, t);
      this.banner.position.set(0, lerp(1.75, 2.62, up) + 0.05 * Math.sin(t * 5) + 0.3 * bump(S.land + 0.03, 0.34, t), -2.3);
      this.banner.rotation.z = 0.025 * Math.sin(t * 3.1);
    }
    if (this.boy) {
      // Both arms round the leg, sat on the boot, along for the ride.
      const b = this.boy;
      rest(b.p);
      legs(b.p, 1.45, 1.45, 0.35);
      arms(b.p, 1.5, 0, 0.55);
      lean(b.p, 0.25);
      head(b.p, -0.32, 0, 0.14 * Math.sin(t * 5));
      // (On his left side, turned half out so you can see who it is.)
      head(b.p, -0.2, -0.55, 0.14 * Math.sin(t * 5));
      b.put(x + 0.62 * Math.cos(f) + 0.12 * Math.sin(f), z - 0.62 * Math.sin(f) + 0.12 * Math.cos(f), f - 1.05, 0.06 + 0.42 * jump);
      b.face('cry');
      b.apply();
    }
    // ---- the cuts
    if (t < S.turn) {
      const k = smooth(0, S.turn, t);
      this.faceLight(0.35);
      this.look3(lerp(0.9, 0.5, k), 1.35, lerp(7.9, 6.4, k), 0, lerp(1.95, 1.7, k), -2.4, this.aspect > 1.9 ? 32 : 36);
    } else if (t < S.sack - 0.14) {
      // (From just inside the gate, looking out past him: his face, the number, the wave.)
      const k = ramp(S.turn, S.sack, t);
      this.faceLight(1.5);
      this.look3(0.75 - 0.2 * k, 1.45, -3.25, -0.42, 1.12, STOP.z, 42);
    } else {
      const k = smooth(S.sack, S.sack + 1.4, t);
      this.faceLight(0.35);
      // (He is just right of the middle: the plate has the bottom left, and the case springs open clear of it.)
      this.look3(0.35, 1.15, lerp(5.7, 5.25, k), lerp(0.05, -0.3, k), 1.14, -0.7, this.aspect > 1.9 ? 34 : 39);
      this.shake(t, S.land, this.star ? 0.12 : 0.05);
    }
    void bounce; void CREAM;
  }

  /**
   * The kit man and his lunch: a bite, another bite; the sack lands; the sandwich goes up; and the one who has been watching
   * it all along goes up too, and is not seen again. A look at his hand. A shrug.
   */
  private lunch(m: Man, t: number): void {
    const p = m.p, bird = this.pigeon!, food = this.sandwich!;
    const go = S.land + 0.04, got = S.land + 0.62;
    const bite = Math.max(0, Math.sin(t * 4.6));
    const lost = smooth(go, go + 0.14, t);
    const shrug = smooth(got + 0.2, got + 0.42, t);
    idle(p, t, 4);
    arm(p, true, lerp(lerp(1.15, 1.72, bite), 2.5, lost), 0.05, 0.42 * (1 - lost));
    arm(p, false, 0.25, 0.2);
    head(p, 0.06 + 0.1 * bite - 0.42 * lost, 0.12 * Math.sin(t * 1.7), 0);
    if (shrug > 0) {
      rest(this.b);
      arms(this.b, 0.95, 0.95);
      hip(this.b, 0.03);
      head(this.b, 0.04, 0.25, 0.2);
      blend(p, p, this.b, shrug);
    }
    m.face(t < go ? null : t < got + 0.3 ? 'shock' : 'worry');
    // ---- the sandwich: in his fist; up in the air; and then in somebody's beak
    m.at.updateMatrixWorld(true);
    m.rig.armR.localToWorld(this.v.set(0.08, -0.42, 0));
    this.root.worldToLocal(this.v);
    const u = ramp(go, got, t);
    const top = { x: 1.55, y: 1.98, z: -0.25 };
    if (u <= 0) {
      food.position.copy(this.v);
      food.rotation.set(0, -0.6, 0.25);
    } else if (u < 1) {
      food.position.set(lerp(this.v.x, top.x, u), lerp(1.35, top.y, u) + 1.9 * u * (1 - u), lerp(this.v.z, top.z, u));
      food.rotation.set(u * 8, -0.6, 0.25 + u * 5);
    }
    // ---- the pigeon: along the pavement with one eye on it; up; and away over his head with the lot
    const walk = smooth(0.2, S.land - 0.3, t);
    if (t < go) {
      bird.position.set(lerp(0.75, 1.55, walk), 0.03 * Math.abs(Math.sin(t * 9)), 0.95);
      bird.rotation.set(0, lerp(0.15, 0.75, walk), 0.42 * smooth(1.2, 1.5, t) - 0.3 * Math.max(0, Math.sin(t * 5)) * (1 - smooth(1.2, 1.5, t)));
    } else if (u < 1) {
      bird.position.set(lerp(1.55, top.x, u), lerp(0.05, top.y - 0.1, u * u), lerp(0.95, top.z, u));
      bird.rotation.set(0.25 * Math.sin(t * 52), 0.9, 0.7);
    } else {
      // (It is a big sandwich for a small bird: he sags, and goes off with it in swoops.)
      const w = t - got;
      bird.position.set(top.x - 2.1 * w, top.y + 0.1 + 0.06 * Math.sin(w * 11), top.z - 0.5 * w);
      bird.rotation.set(0.3 * Math.sin(t * 52), Math.PI + 0.25, 0.12);
      food.position.set(bird.position.x - 0.36, bird.position.y - 0.02, bird.position.z + 0.04);
      food.rotation.set(0, 0.2, 0.18 * Math.sin(w * 11));
    }
  }
}

/** The front of a ground with a stand behind it: a wall either side of the gate, the club's colour below, a cap along the top. */
function front(b: BoxBuilder, c1: number, trim: number, brick: number): void {
  for (const s of [-1, 1]) {
    b.box(s * 8.1, 2.3, GATE_Z - 0.5, 13, 4.6, 1, brick);
    b.box(s * 8.1, 0.6, GATE_Z + 0.03, 13, 1.2, 0.1, c1);
    b.box(s * 8.1, 1.24, GATE_Z + 0.05, 13, 0.1, 0.14, trim);
    for (const x of [2.6, 5.4, 8.2]) {
      b.box(s * x, 2.6, GATE_Z + 0.04, 1.5, 1.7, 0.12, shade(c1, 0.8));
      b.box(s * x, 2.6, GATE_Z + 0.09, 1.28, 1.48, 0.06, 0x3a4152);
    }
    b.box(s * 1.72, 2.05, GATE_Z + 0.12, 0.5, 4.1, 0.6, shade(c1, 0.92), { top: trim });
  }
  b.box(0, 4.75, GATE_Z - 0.4, 40, 0.3, 1.3, shade(brick, 0.86), { top: 0xf8f1e2 });
  b.box(0, 3.55, GATE_Z - 0.4, 3.6, 2.1, 0.9, brick);
  b.box(0, 2.66, GATE_Z + 0.08, 3.6, 0.32, 0.2, shade(c1, 0.8));
  // (What you see through the gate: the dark, and a green glow at the end of it.)
  b.box(0, 1.25, GATE_Z - 1.6, 3, 2.6, 0.1, 0x23303a);
  b.box(0, 1.0, GATE_Z - 1.5, 1.3, 1.6, 0.06, 0x7fce5a);
  b.box(0, 0.02, GATE_Z - 0.6, 2.9, 0.03, 2, 0x8f8878);
}

/** ...and before there is one: the old brick wall and its gate (the first day's), a pitch, a goal and some trees through it. */
function oldGate(b: BoxBuilder, c1: number, rnd: () => number): void {
  const brick = 0xc98b6b, dark = 0xb67a5c, cap = 0xe6ddca;
  for (const s of [-1, 1]) {
    b.box(s * 8.5, 1.7, GATE_Z - 0.3, 13, 3.4, 0.6, brick);
    for (let i = 0; i < 36; i++) b.box(s * 8.5 - 6.2 + rnd() * 12.4, 0.25 + Math.floor(rnd() * 11) * 0.27, GATE_Z + 0.004, 0.5, 0.2, 0.02, rnd() < 0.5 ? dark : shade(brick, 1.08));
    b.box(s * 8.5, 3.46, GATE_Z - 0.3, 13.1, 0.14, 0.76, cap);
    for (let i = 0; i < 9; i++) if ((i * 7 + (s > 0 ? 3 : 0)) % 5 !== 1) b.box(s * 8.5 - 5.78 + i * 1.44, 0.5, GATE_Z + 0.02, 1.44, 1.0 - 0.14 * (i % 3), 0.04, c1);
    for (let i = 0; i < 12; i++) b.box(s * 8.5 - 5.9 + i * 1.03, 0.09 + 0.05 * (i % 3), GATE_Z + 0.12, 0.2, 0.2 + 0.1 * (i % 3), 0.12, i % 2 ? 0x6fae48 : 0x86c455);
    b.box(s * 1.74, 2.2, GATE_Z - 0.2, 0.56, 4.4, 0.8, dark, { top: cap });
    b.box(s * 1.74, 4.48, GATE_Z - 0.2, 0.72, 0.16, 0.96, cap);
  }
  b.box(0, 3.98, GATE_Z + 0.28, 4.75, 0.82, 0.12, 0x6e4a28);
  for (let i = 0; i < 12; i++) b.box(0, -0.05, GATE_Z - 0.65 - 2.4 * (i + 0.5), 60, 0.1, 2.4, i % 2 ? 0x8fce56 : 0x7dbd47);
  b.box(0, 0.006, GATE_Z - 3, 46, 0.012, 0.14, 0xfbfbf4);
  for (const s of [-1, 1]) b.box(s * 1.9, 1.05, GATE_Z - 20, 0.14, 2.1, 0.14, 0xffffff);
  b.box(0, 2.12, GATE_Z - 20, 3.94, 0.14, 0.14, 0xffffff);
  b.box(0, 0.8, GATE_Z - 24, 50, 0.1, 0.08, 0xf6f4ec); b.box(0, 0.4, GATE_Z - 24, 50, 0.1, 0.08, 0xf6f4ec);
  for (const [x, z, k] of [[-13, -26, 1.7], [-8, -28, 2], [-3, -27, 1.6], [2.5, -28, 2.1], [8, -26, 1.7], [13, -28, 2.1], [-18, -27, 2.2], [18, -26, 1.8]] as const) treeBoxes(b, x, GATE_Z + z, k, 0x5fbf45);
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
function p24(p: Float32Array, t: number): void {
  p[24] = 1 + Math.sin(t * 2.6) * 0.012;
}
